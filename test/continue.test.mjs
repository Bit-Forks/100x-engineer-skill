import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { roundStatus } from '../lib/rounds.mjs';
import { cli, sandbox, write } from './helpers.mjs';

const skill = fs.readFileSync(new URL('../skills/100x-continue/SKILL.md', import.meta.url), 'utf8');
const cook = skill.indexOf('A cook (`Mode: cook`');
const grind = skill.indexOf('Any other grind (`Grind: yes`)');
const cookRule = skill.slice(cook, grind);

function fixture(t) {
  const box = sandbox();
  t.after(box.cleanup);
  const run = (...args) => {
    const result = cli(args, { cwd: box.project, env: box.env });
    assert.equal(result.code, 0, result.err);
    return result.out;
  };
  const stateFile = (name) => path.join(box.project, '.100x', name);
  const state = (stage, next) => write(stateFile('STATE.md'), `Stage: ${stage}\nNext: ${next}\nOpen risks: none\n`);
  const ask = (closed) => write(stateFile('project.md'), '# Cook fixture\n\n## Modifiers\nMode: cook\nGrind: yes\n\n## Asks\n' +
    (closed ? '- [x] a receipt (evidence: tests passed)\n' : '- [ ] a receipt\n'));
  run('init');
  ask(false);
  return { box, run, state, stateFile, ask, status: () => JSON.parse(run('status', '--json')) };
}

test('Cook resumes the build and fresh-copy check before the first judge, then resumes the round in progress', (t) => {
  const { box, run, state, stateFile, ask, status } = fixture(t);
  assert.ok(cook > 0 && cook < grind, 'Cook takes precedence over ordinary grind');
  state('3 Build', 'add the receipt');
  assert.equal(status().asks.open, 1);
  assert.equal(status().next, 'add the receipt');
  assert.match(cookRule, /while an ask in `project\.md` is open, go on building at `Next:`/);

  ask(true);
  state('5 Must not break', 'try a fresh copy');
  assert.equal(status().asks.open, 0);
  assert.equal(status().next, 'try a fresh copy');
  assert.match(cookRule, /Do the fresh-copy stranger test in step 7 if the run has no evidence of it\. Go to the first judge in step 8 after those checks are done/);

  run('config', 'set', 'review.grind', 'true', '--local');
  state('6 Review', 'read the current judge findings');
  assert.match(run('brief'), /Round 1 of/);
  write(stateFile('review/findings.md'), '# Findings\n\n## F1 [major] The receipt wraps off-screen\n');
  assert.equal(roundStatus(box.project, 2).inProgress, true);
  assert.equal(status().next, 'read the current judge findings');
  assert.match(cookRule, /When judge rounds have begun, pick up the first unfinished action in step 8/);
  assert.match(cookRule, /When a judge is already running, wait for that judge/);
});

test('a Cook handoff keeps the checkpoint and existing deadline', (t) => {
  const { box, run, state, stateFile, status } = fixture(t);
  state('3 Build', 'add the receipt');
  write(path.join(box.project, 'README.md'), '# Cook fixture\n');
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: box.project, env: { ...process.env, ...box.env } });
  git('add', 'README.md');
  git('commit', '-qm', 'prepare fixture');
  const firstAction = 'Run `git status --short` before editing the receipt.';
  write(stateFile('HANDOFF.md'), fs.readFileSync(stateFile('STATE.md'), 'utf8') +
    '\n## What changed\nAdded the readme.\n\n## First action\n' + firstAction +
    '\n\n## Read first\nREADME.md\n\n## Tried and failed\nThe cart has no receipt.\n\n## Evidence\nThe saved README.md.\n');
  run('clock', 'set', '+2h');
  const before = status();
  assert.equal(before.clock.state, 'running');
  assert.equal(before.clock.fill, undefined);
  run('handoff', 'request');
  run('handoff', 'check');
  run('handoff', 'done');
  assert.ok(status().handoff.pending);
  assert.ok(run('handoff', 'resume').includes(firstAction));
  assert.match(run('handoff', 'resume'), /No pending handoff/);
  const after = status();
  assert.equal(after.next, before.next);
  assert.equal(after.clock.deadline, before.clock.deadline);
  assert.equal(after.watchdog, null);
  const decisions = fs.readFileSync(stateFile('decisions.tsv'), 'utf8');
  assert.equal([...decisions.matchAll(/\tresume\tResumed handoff/g)].length, 1);
  assert.match(skill, /Skip this when step 1 ran `100x handoff resume`/);
  assert.match(skill, /after a handoff, at the note's `Next:` and its First action/);
  assert.match(cookRule, /keep the existing deadline\. When the owner's time limit is still running and `\.100x\/watchdog\.json` is missing, arm it again as `100x ref watchdog` says/);
});

test('a completed Cook with the grind off reports the verdict', (t) => {
  const { run, stateFile, ask, status } = fixture(t);
  ask(true);
  const finishedAt = new Date().toISOString();
  write(stateFile('run.json'), JSON.stringify({ id: 'cook-fixture', finishedAt, verdict: 'ship' }));
  write(stateFile('finished.json'), JSON.stringify({ runId: 'cook-fixture', finishedAt, verdict: 'ship' }));
  run('config', 'set', 'review.grind', 'false', '--local');
  assert.equal(status().finished, true);
  assert.equal(status().verdict, 'ship');
  assert.equal(status().handoff.pending, null);
  assert.equal(run('config', 'get', 'review.grind').trim(), 'false');
  assert.match(skill.slice(0, cook), /says FINISHED, step 1 resumed no handoff, and no grind is still going.*point to `100x-report`\. Start no work/);
});
