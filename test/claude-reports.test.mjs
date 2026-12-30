import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { claudeCaptureContext, sealClaudeCapture } from '../lib/claude-capture.mjs';
import { withClaude } from '../lib/claude-scope.mjs';
import { appendRow, startRow } from '../lib/decisions.mjs';
import { summarize, viewportsFor } from '../lib/matrix.mjs';
import { cli, noFileLinks, sandbox, write } from './helpers.mjs';
import { gradientPng } from './png.mjs';
import { matrixJson, PNG, PROMPT_MD, runJson, seal, writeShot } from './projects.mjs';

const state = (box, ...parts) => path.join(box.project, '.100x', ...parts);
const read = (box, name) => fs.readFileSync(state(box, name), 'utf8');
const claude = (box, ...args) => cli(['claude', ...args], { cwd: box.project, env: box.env });
const saveRun = (box, run) => write(state(box, 'run.json'), JSON.stringify(run));
const stage = (box) => claude(box, 'finish', '--check', '--stage', 'must-not-break');
const finishCheck = (box) => claude(box, 'finish', '--check');

function succeeds(result) {
  assert.equal(result.code, 0, result.err + result.out);
  return result.out;
}

function refuses(result, reason) {
  assert.equal(result.code, 1, result.err + result.out);
  assert.match(result.err + result.out, reason);
}

function capture(box, label, {
  checks = true, target = 'http://127.0.0.1:5999/', matrix = 'custom', sheetPng,
} = {}) {
  const dir = state(box, 'shots', label);
  const sizes = matrix === 'all-rotate' ? viewportsFor(matrix) : [{ name: 'custom', w: 400, h: 300, dpr: 1 }];
  const viewports = sizes.map(({ name, w, h, dpr }) => {
    const id = `${name}-${w}x${h}-${dpr}x`;
    const names = matrix === 'all-rotate' ? ['initial', `rotated-${h}x${w}`] : ['initial'];
    const states = names.map((stateName) => {
      const shot = `${id}__${stateName}.png`;
      write(path.join(dir, shot), PNG);
      return { name: stateName, shot, counts: { broken: 0, weak: 0, info: 0 }, findings: [], examined: checks ? { elements: 6 } : {} };
    });
    return { id, name, width: w, height: h, dpr, states };
  });
  const result = { tool: '100x shots', target, matrix, viewports, startedAt: new Date().toISOString() };
  result.summary = summarize(result);
  if (sheetPng !== undefined) {
    result.sheetPng = sheetPng;
    write(path.join(dir, 'contact-sheet.html'), `<img src="${viewports[0].states[0].shot}" alt="Initial state">\n`);
    if (sheetPng) write(path.join(dir, 'contact-sheet.png'), PNG);
  }
  write(path.join(dir, 'matrix.json'), JSON.stringify(result));
  const key = fs.readFileSync(path.join(box.home, '.100x', 'audit.key'), 'utf8').trim();
  const previous = process.cwd();
  try {
    process.chdir(box.project);
    withClaude(() => sealClaudeCapture(dir, claudeCaptureContext(box.project), label, checks, key));
  } finally {
    process.chdir(previous);
  }
  return path.join(dir, viewports[0].states[0].shot);
}

function fixture(t, changes = {}) {
  const box = sandbox();
  t.after(box.cleanup);
  succeeds(claude(box, 'init', '--no-git'));
  write(state(box, 'project.md'), PROMPT_MD);
  write(path.join(box.project, 'package.json'), '{"scripts":{"dev":"node server.mjs"}}');
  write(path.join(box.project, 'README.md'), '# Glow\n');
  succeeds(claude(box, 'verify', 'waive', 'README.md', '--why', 'This documentation describes the app.'));
  write(state(box, 'shots', 'final', 'hero-src.png'), PNG);
  writeShot(box.project, 'pass-1');
  write(state(box, 'must-not-break', 'numbers.txt'), '4 passing checks out of 4 for integer totals\n');
  const run = runJson({
    polishPasses: 1,
    matrixSkipped: 'This example checks command-line behavior.',
    mustNotBreak: { kind: 'numbers', status: 'pass', summary: '4 passing checks out of 4' },
    review: { status: 'unreviewed', note: 'No independent review was requested.' },
    ...changes,
  });
  saveRun(box, run);
  return { box, run };
}

test('Claude checks and closes only the current run, with no companion, registry or scheduler action', (t) => {
  const { box, run } = fixture(t);
  saveRun(box, { ...run, id: 'legacy-id' });
  const registry = path.join(box.home, '.100x', 'runs.jsonl');
  const otherProject = path.join(box.dir, 'other');
  const registryRecord = JSON.stringify({ id: 'legacy-id', title: 'Unrelated run', path: otherProject }) + '\n';
  write(registry, registryRecord);
  const watchdog = state(box, 'watchdog.json');
  const task = '{"scheduledTaskId":"scheduled-by-someone-else"}';
  write(watchdog, task);
  const sentinel = path.join(box.dir, 'lint-started');
  const linter = path.join(box.dir, 'linter.mjs');
  write(linter, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(sentinel)}, 'started');`);
  write(path.join(box.home, '.100x', 'config.json'), JSON.stringify({ review: { command: `"${process.execPath}" "${linter}"`, model: 'Other provider' } }));
  box.env.X100_UNSLOP_TEXT_CLI = linter;

  const before = JSON.parse(succeeds(claude(box, 'status', '--json')));
  assert.equal(before.finished, false);
  assert.equal(before.halfFinished, false, 'a matching registry row is irrelevant in Claude scope');
  assert.equal(before.watchdog, undefined);
  assert.equal(before.reviewStatus, 'unreviewed');
  assert.match(succeeds(claude(box, 'finish', '--check', '--stage', 'must-not-break')), /must-not-break gate passed/);
  assert.match(succeeds(claude(box, 'finish', '--check')), /ready to finish/);
  assert.equal(fs.existsSync(sentinel), false);

  const done = succeeds(claude(box, 'finish'));
  assert.match(done, /Review: UNREVIEWED/);
  assert.match(done, /Report: file:\/\/.*\/project\/\.100x\/REPORT\.html/);
  assert.doesNotMatch(done, /watchdog|scheduled-by-someone-else|gallery|100x-report|100x-judge|Open:/);
  assert.ok(fs.existsSync(state(box, 'finished.json')));
  const finished = succeeds(claude(box, 'status'));
  assert.match(finished, /FINISHED .*Report in \.100x\/REPORT\.html/);
  assert.doesNotMatch(finished, /watchdog|100x-report/i);
  assert.match(succeeds(claude(box, 'finish', '--show')), /Review: UNREVIEWED/);
  assert.equal(fs.readFileSync(registry, 'utf8'), registryRecord);
  assert.equal(fs.readFileSync(watchdog, 'utf8'), task);
  assert.equal(fs.existsSync(path.join(box.home, '.100x', 'morning')), false);
  assert.equal(fs.existsSync(otherProject), false);
});

test('only a local origin, a plain start instruction and a delivery note can enter the scoped run', (t) => {
  const { box, run } = fixture(t);
  const previous = read(box, 'run.json');
  for (const [key, value] of [
    ['url', 'https://other.invalid/private'], ['url', 'http://127.0.0.1:8080/?token=PRIVATE'],
    ['url', 'http://127.0.0.1:65536'], ['url', 'http://127.0.0.1:80'],
    ['runCmd', 'TOKEN=PRIVATE npm run dev'], ['runCmd', 'node app.mjs && echo PRIVATE'],
    ['runCmd', 'node start.mjs --api-key PRIVATE'], ['ship.preview', 'https://example.invalid/PRIVATE'],
    ['ship', '{"note":"Local","command":"PRIVATE"}'], ['review.command', 'PRIVATE'],
  ]) {
    const result = claude(box, 'run', 'set', key, value);
    assert.equal(result.code, 1, key);
    assert.doesNotMatch(result.err + result.out, /PRIVATE/);
    assert.equal(read(box, 'run.json'), previous);
  }
  succeeds(claude(box, 'run', 'set', 'url', 'http://127.0.0.1:8080'));
  succeeds(claude(box, 'run', 'set', 'runCmd', 'npm run dev'));
  succeeds(claude(box, 'run', 'set', 'ship', '{"note":"For local use"}'));
  assert.match(succeeds(claude(box, 'report', '--print')), /For local use/);
  saveRun(box, { ...run, url: 'https://example.invalid/PRIVATE', runCmd: 'AUTH=PRIVATE npm run dev', ship: { preview: 'https://example.invalid/PRIVATE' } });
  assert.doesNotMatch(succeeds(claude(box, 'run', 'show', '--json')), /PRIVATE/);
  assert.doesNotMatch(succeeds(claude(box, 'report', '--print')) + read(box, 'REPORT.html'), /PRIVATE/);
  const finish = claude(box, 'finish', '--check');
  assert.equal(finish.code, 1);
  assert.doesNotMatch(finish.out + finish.err, /PRIVATE/);
  assert.match(finish.out, /approved local origin/);
});

test('a project with settings alone reports no update time or completed run', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  write(state(box, 'claude-config.json'), '{}');
  assert.equal(JSON.parse(succeeds(claude(box, 'status', '--json'))).updatedAt, null);
  assert.match(succeeds(claude(box, 'status')), /Updated\s+unknown/);
  assert.equal(claude(box, 'report').code, 1);
  assert.deepEqual(fs.readdirSync(state(box)), ['claude-config.json']);
});

test('a Claude Solo challenge asks for a file and an approved check without changing history', (t) => {
  const { box } = fixture(t, { mode: 'solo' });
  succeeds(claude(box, 'solo', 'new', 'plan'));
  const form = read(box, 'solo/plan.md');
  assert.match(form, /project file path and the approved check/);
  assert.doesNotMatch(form, /commit|git |100x review-call/i);
});

test('Claude Solo reports a damaged run before checking its mode', (t) => {
  const { box } = fixture(t, { mode: 'prototype' });
  refuses(claude(box, 'solo', 'check'), /This is not a Solo run/);
  const damaged = '{"mode":';
  write(state(box, 'run.json'), damaged);
  refuses(claude(box, 'solo', 'check'), /Cannot read \.100x\/run\.json/);
  refuses(claude(box, 'solo', 'new', 'plan'), /Cannot read \.100x\/run\.json/);
  assert.equal(read(box, 'run.json'), damaged);
  assert.equal(fs.existsSync(state(box, 'solo', 'plan.md')), false);
});

test('Claude produces readable static reports with local picture data and inert project text', (t) => {
  const { box } = fixture(t, {
    title: 'Glow <example>',
    pitch: 'Read ![example](https://fixture.invalid/a.png) or <img src="https://fixture.invalid/b.png">.',
    url: 'javascript:void(0)',
    review: { status: 'reviewed', model: 'Legacy provider' },
    heroRel: '.100x/hero.png',
  });
  write(state(box, 'hero.png'), PNG);
  write(state(box, 'review', 'findings.md'), 'No findings.\n## Verdict\nReady to ship: yes\n');
  const markdown = succeeds(claude(box, 'report', '--print'));
  assert.match(markdown, /# Glow &#60;example&#62;/);
  assert.match(markdown, /Review: UNREVIEWED/);
  assert.doesNotMatch(markdown, /https:\/\/fixture\.invalid|<img|!\[example\]|Legacy provider|javascript:/);
  const html = read(box, 'REPORT.html');
  assert.match(html, /<h1>Glow &lt;example&gt;<\/h1>/);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; img-src data:/);
  assert.match(html, /<img src="data:image\/png;base64,/);
  assert.match(html, /&lt;img src=&quot;https:\/\/fixture\.invalid/);
  assert.match(html, /UNREVIEWED/);
  assert.doesNotMatch(html, /<script\b|\bhref=|data-copy|All finished runs|Legacy provider|javascript:/);
  const refused = claude(box, 'finish', '--check');
  assert.equal(refused.code, 1);
  assert.match(refused.out, /no current Claude subagent review evidence/);
});

test('Claude finish keeps the stage, signed matrix and open-ask gates', (t) => {
  const { box, run } = fixture(t, {
    matrixSkipped: undefined,
    mustNotBreak: { kind: 'screen-sizes', status: 'pass', summary: '0 broken across 15 viewports' },
  });
  const passPicture = state(box, 'shots', 'pass-1', 'custom-400x300-1x__initial.png');
  fs.rmSync(passPicture);
  refuses(stage(box), /pass-1 has no pictures/);
  writeShot(box.project, 'pass-1');
  refuses(stage(box), /pass-1 has no pictures/);
  const matrix = state(box, 'shots', 'final', 'matrix.json');
  write(matrix, JSON.stringify(matrixJson({ target: run.url })));
  refuses(finishCheck(box), /was not written by `100x claude shots`/);

  succeeds(claude(box, 'prepare'));
  seal(box, matrix);
  refuses(finishCheck(box), /was not written by `100x claude shots`/);
  assert.match(succeeds(claude(box, 'report', '--print')), /screen sizes unverified/i);
  const report = read(box, 'REPORT.html');
  capture(box, 'pass-1', { checks: false });
  const hero = capture(box, 'final', { matrix: 'all-rotate' });
  saveRun(box, { ...run, hero: path.relative(box.project, hero) });
  // An ordinary note can come after the first capture without starting a new run.
  appendRow(state(box, 'decisions.tsv'), { phase: 'build', decision: 'Caption revised', why: 'Proofread' }, { now: new Date(Date.now() + 2000) });
  assert.match(succeeds(stage(box)), /must-not-break gate passed/);
  assert.match(succeeds(finishCheck(box)), /ready to finish/);
  write(state(box, 'project.md'), PROMPT_MD.replace('- [x] 1.', '- [ ] 1.'));
  const blocked = claude(box, 'finish');
  assert.equal(blocked.code, 1);
  assert.match(blocked.err, /1 of 4 asks are still open/);
  assert.equal(fs.existsSync(state(box, 'finished.json')), false);
  assert.equal(read(box, 'REPORT.html'), report);
});

test('Claude rejects substituted PNGs, another label, and later runs with the same project and origin', (t) => {
  const { box, run } = fixture(t, { matrixSkipped: undefined, mustNotBreak: runJson().mustNotBreak });
  succeeds(claude(box, 'prepare'));
  const pass = capture(box, 'pass-1');
  const hero = capture(box, 'final', { matrix: 'all-rotate' });
  const facts = { ...run, hero: path.relative(box.project, hero) };
  saveRun(box, facts);
  write(pass, gradientPng(401, 300));
  refuses(stage(box), /pass-1 has no pictures/);
  write(pass, PNG);
  fs.cpSync(state(box, 'shots', 'pass-1'), state(box, 'shots', 'pass-2'), { recursive: true });
  saveRun(box, { ...facts, polishPasses: 2 });
  refuses(stage(box), /pass-2 has no pictures/);
  fs.rmSync(state(box, 'shots', 'pass-2'), { recursive: true });
  saveRun(box, facts);
  const rotated = path.join(path.dirname(hero), 'phone-se-320x568-2x__rotated-568x320.png');
  fs.rmSync(rotated);
  refuses(finishCheck(box), /its pictures or seal changed/);
  write(rotated, PNG);
  saveRun(box, { ...facts, hero: '.100x/shots/final/hero-src.png' });
  refuses(finishCheck(box), /hero .* needs an intact screenshot from this run/);
  saveRun(box, facts);
  const done = succeeds(claude(box, 'finish'));
  assert.match(done, /Screen sizes: 0 broken, 0 weak, 15 sizes/);
  assert.match(read(box, 'REPORT.html'), /<img src="data:image\/png;base64,/);
  write(state(box, 'hero.png'), gradientPng(401, 300));
  succeeds(claude(box, 'report'));
  assert.doesNotMatch(read(box, 'REPORT.html'), /<img src="data:image\/png;base64,/);
  write(hero, gradientPng(401, 300));
  const show = succeeds(claude(box, 'finish', '--show'));
  assert.match(show, /screen sizes unverified/i);
  assert.doesNotMatch(show, /Screen sizes: 0 broken|green light/i);
  write(hero, PNG);
  const now = new Date();
  startRow(state(box, 'decisions.tsv'), 'second-run', { now });
  refuses(stage(box), /pass-1 has no pictures/);
  refuses(finishCheck(box), /was not written by `100x claude shots` for this project and run/);
  capture(box, 'pass-1');
  assert.match(succeeds(stage(box)), /must-not-break gate passed/);
  startRow(state(box, 'decisions.tsv'), 'second-run', { now });
  refuses(stage(box), /pass-1 has no pictures/);
});

test('Claude rejects a same-origin capture copied between projects using the same evidence key', (t) => {
  const { box, run } = fixture(t, { matrixSkipped: undefined, mustNotBreak: runJson().mustNotBreak });
  succeeds(claude(box, 'prepare'));
  capture(box, 'pass-1');
  const hero = capture(box, 'final', { matrix: 'all-rotate' });
  const other = { ...box, project: path.join(box.dir, 'other') };
  fs.mkdirSync(other.project);
  succeeds(claude(other, 'init', '--no-git'));
  fs.cpSync(state(box), state(other), { recursive: true });
  fs.cpSync(path.join(box.project, 'verify'), path.join(other.project, 'verify'), { recursive: true });
  write(path.join(other.project, 'package.json'), '{"scripts":{"dev":"node server.mjs"}}');
  saveRun(other, { ...run, hero: path.relative(box.project, hero) });
  refuses(stage(other), /pass-1 has no pictures/);
  refuses(finishCheck(other), /was not written by `100x claude shots` for this project and run/);
  assert.match(succeeds(claude(other, 'report', '--print')), /screen sizes unverified/i);
});

test('Claude keeps screenshots-only captures separate from checked matrix and screen-size evidence', (t) => {
  const { box, run } = fixture(t, { matrixSkipped: undefined, mustNotBreak: runJson().mustNotBreak });
  succeeds(claude(box, 'prepare'));
  capture(box, 'pass-1', { checks: false });
  const hero = capture(box, 'final', { matrix: 'all-rotate', checks: false });
  saveRun(box, { ...run, hero: path.relative(box.project, hero) });
  assert.match(succeeds(stage(box)), /must-not-break gate passed/);
  const attempt = finishCheck(box);
  refuses(attempt, /final matrix skipped page checks/);
  assert.match(attempt.out, /signed all-rotate capture with page checks is required/);
  const draft = succeeds(claude(box, 'report', '--print'));
  assert.match(draft, /Screen sizes: not run/);
  assert.match(draft, /screen sizes unverified/i);
  assert.doesNotMatch(draft + read(box, 'REPORT.html'), /screen sizes passed|0 broken across 12 viewports/i);
  capture(box, 'must-not-break', { matrix: 'all-rotate' });
  refuses(finishCheck(box), /final matrix skipped page checks/);
  assert.match(succeeds(claude(box, 'report', '--print')), /screen sizes passed/i);
});

test('Claude reports keep current non-screen evidence and withdraw a stale passing claim', (t) => {
  const { box } = fixture(t);
  assert.match(succeeds(claude(box, 'report', '--print')), /numbers passed \(4 passing checks out of 4\)/i);
  appendRow(state(box, 'decisions.tsv'), { phase: 'start', decision: 'Run newer began.', why: 'Fixture start' }, { now: new Date(Date.now() + 2000) });
  const draft = succeeds(claude(box, 'report', '--print'));
  assert.match(draft, /numbers unverified/i);
  assert.doesNotMatch(draft, /numbers passed|4 passing checks out of 4/i);
});

test('Claude finish refuses a screenshot path through a link outside the project', { skip: noFileLinks }, (t) => {
  const { box, run } = fixture(t);
  const outside = path.join(box.dir, 'other.png');
  write(outside, PNG);
  fs.symlinkSync(outside, path.join(box.project, 'linked.png'));
  saveRun(box, { ...run, hero: 'linked.png' });
  const result = claude(box, 'finish', '--check');
  assert.equal(result.code, 1);
  assert.match(result.out, /hero must be a screenshot inside the project/);
  assert.equal(fs.existsSync(state(box, 'hero.png')), false);
});

test('Claude records a completed native review as session-reported and retains the actual verdict', (t) => {
  const { box, run } = fixture(t);
  succeeds(claude(box, 'prepare'));
  capture(box, 'with-png', { sheetPng: true });
  capture(box, 'html-only', { sheetPng: false });
  write(state(box, 'shots', 'html-only', 'contact-sheet.png'), PNG);
  capture(box, 'altered-html', { sheetPng: false });
  fs.appendFileSync(state(box, 'shots', 'altered-html', 'contact-sheet.html'), '<p>Changed after sealing.</p>\n');
  succeeds(claude(box, 'config', 'set', 'review.rounds', '1', '--local'));
  succeeds(claude(box, 'log', 'review', 'Claude review requested in this session', 'Check the main flow', 'Project-local findings'));
  succeeds(claude(box, 'brief', '--native'));
  const brief = read(box, 'review/brief.md');
  assert.match(brief, /^# Project evidence for Claude\n/);
  assert.doesNotMatch(brief, /contact-sheet\.(?:png|html)|custom-400x300-1x__initial\.png/);
  write(state(box, 'review', 'findings.md'), '## F1 [major] The result needs a heading\nWhere: terminal output\nEvidence: local test fixture\n\n## Verdict\nReady to ship: no\n');
  write(state(box, 'review', 'triage.md'), 'F1 accept. Added a heading in README.md line 1.\n');
  succeeds(claude(box, 'triage', '--native'));
  saveRun(box, { ...run, review: { status: 'reviewed', model: 'Owner-supplied model name', flags: 0, rounds: { lastReady: true } } });
  assert.match(succeeds(claude(box, 'report', '--print')), /The judge said NOT ready to ship/);

  const done = succeeds(claude(box, 'finish'));
  assert.match(done, /Claude subagent \(session-reported, identity unverified\)/);
  assert.match(done, /Why not ready to ship:[\s\S]*The result needs a heading/);
  assert.doesNotMatch(done, /Owner-supplied model name|green light/);
  assert.match(succeeds(claude(box, 'finish', '--show')), /Claude subagent \(session-reported, identity unverified\)/);
  assert.match(read(box, 'REPORT.html'), /Claude subagent \(session-reported, identity unverified\)/);
  assert.equal(JSON.parse(succeeds(claude(box, 'status', '--json'))).reviewStatus, 'reviewed');
  fs.appendFileSync(state(box, 'review', 'findings.md'), 'Edited after the review was recorded.\n');
  assert.match(succeeds(claude(box, 'report', '--print')), /Review: UNREVIEWED/);
  assert.equal(JSON.parse(succeeds(claude(box, 'status', '--json'))).reviewStatus, 'unreviewed');
});
