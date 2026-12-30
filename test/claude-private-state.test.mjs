import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { cli, sandbox } from './helpers.mjs';

const TRACKED = /Git already tracks files in \.100x/;

function fixture(t) {
  const box = sandbox();
  t.after(box.cleanup);
  const env = { ...box.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const at = (...parts) => path.join(box.project, ...parts);
  const state = (...parts) => at('.100x', ...parts);
  const standalone = (...args) => cli(args, { cwd: box.project, env });
  const run = (...args) => standalone('claude', ...args);
  const git = (...args) => execFileSync('git', args, { cwd: box.project, env, encoding: 'utf8' }).trim();
  git('init', '-q');
  return { at, state, standalone, run, git };
}

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function succeeds(result) {
  assert.equal(result.code, 0, result.err + result.out);
  return result.out.trim();
}

function refuses(result, reason, args = []) {
  assert.equal(result.code, 1, [args.join(' '), result.err, result.out].join('\n'));
  assert.match(result.err, reason, args.join(' '));
}

test('Claude leaves tracked project notes intact when init was skipped', (t) => {
  const { at, state, standalone, run, git } = fixture(t);
  const decisions = 'ts\tphase\tdecision\twhy\tevidence\tresult\n';
  const facts = '{"mode":"solo"}\n';
  write(state('project.md'), '# Project\n\n## Goal\nTest a local counter.\n');
  write(state('decisions.tsv'), decisions);
  write(state('run.json'), facts);
  git('add', '--', '.100x/decisions.tsv', '.100x/run.json');
  const index = fs.readFileSync(at('.git', 'index'));

  for (const args of [
    ['config', 'set', 'polish.passes', '1', '--local'], ['config', 'unset', 'polish.passes', '--local'],
    ['config', 'preset', '--local', 'full'], ['log', '--start', 'session'],
    ['log', '--', 'build', 'An edit', 'A reason', '--tail=1'], ['run', 'set', 'polishPasses', '1'],
    ['run', 'unset', 'mode'], ['clock', '--json', 'set', '+2h'], ['clock', 'clear'],
    ['handoff', '--note', 'status', 'request'], ['handoff', 'check'], ['handoff', 'done'],
    ['handoff', '--confirmed', 'resume'], ['brief'], ['triage'], ['solo', '--json', 'new', 'core'],
    ['shots', 'http://127.0.0.1:1234', '--matrix', 'phone'], ['finish'], ['report', '--print'],
  ]) {
    refuses(run(...args), TRACKED, args);
  }

  // Read-only forms and malformed commands reach their usual handlers.
  succeeds(run('prepare'));
  assert.match(succeeds(run('brief', '--print')), /Project evidence for Claude/);
  assert.equal(succeeds(run('log', '--tail=1')), '(no rows yet)');
  assert.equal(JSON.parse(succeeds(run('run', 'show'))).mode, 'solo');
  assert.equal(JSON.parse(succeeds(run('clock', '--json'))).state, 'none');
  assert.equal(JSON.parse(succeeds(run('handoff', '--json', 'status'))).status, 'none');
  assert.match(succeeds(run('config', 'preset', '--local')), /Current preset/);
  assert.match(succeeds(run('status', '--json')), /"stage"/);
  refuses(run('handoff', 'resume'), /Confirm the project and next step/);
  refuses(run('config', 'set', 'polish.passes', '1'), /Use --local/);
  refuses(run('run', 'set', 'polishPasses'), /Usage: 100x claude run set/);
  refuses(run('finish', '--stage', 'must-not-break'), /--stage names the stage a --check stops at/);

  assert.deepEqual(fs.readdirSync(state()).sort(), ['decisions.tsv', 'project.md', 'run.json']);
  assert.equal(fs.readFileSync(state('decisions.tsv'), 'utf8'), decisions);
  assert.equal(fs.readFileSync(state('run.json'), 'utf8'), facts);
  assert.deepEqual(fs.readFileSync(at('.git', 'index')), index);
  assert.match(succeeds(standalone('run', 'set', 'polishPasses', '1')), /set polishPasses/);
});

test('post-start proof writes stop before a check can run when state becomes tracked', (t) => {
  const { at, state, run, git } = fixture(t);
  write(at('check.mjs'), 'import fs from "node:fs"; fs.writeFileSync("check-ran", "unexpected");\n');
  git('add', '--', 'check.mjs');
  succeeds(run('prepare'));
  succeeds(run('proof', 'start', 'feature', 'Local counter'));
  const record = state('claude-proof', 'feature-local-counter', 'proof.json');
  git('add', '-f', '--', path.relative(at(), record));
  const before = fs.readFileSync(record);
  const tracked = [
    ['try', 'Use the counter', '--argv', '["node","check.mjs"]'],
    ['review', '--native'], ['done', '--not-checked', 'nothing'], ['drop', 'Changed scope'],
  ];
  for (const args of tracked) refuses(run('proof', ...args), TRACKED, args);
  assert.match(succeeds(run('proof', 'show')), /open +feature-local-counter/);
  assert.equal(fs.existsSync(at('check-ran')), false);
  assert.deepEqual(fs.readFileSync(record), before);
});

test('Claude can read a tracked proof receipt even when a project plan is present', (t) => {
  const { at, state, run, git } = fixture(t);
  write(at('app.mjs'), 'console.log("total 25");\n');
  git('add', '--', 'app.mjs');
  succeeds(run('prepare'));
  succeeds(run('proof', 'start', 'feature', 'Discount'));
  write(at('app.mjs'), 'console.log("total 15");\n');
  succeeds(run('proof', 'try', 'Apply the discount', '--argv', '["node","app.mjs"]', '--expect', 'total 15'));
  succeeds(run('proof', 'done', '--not-checked', 'nothing', '--no-review', 'No separate review requested'));
  write(state('project.md'), '# Local cart\n');
  const receipt = '.100x/claude-proof/feature-discount/RECEIPT.md';
  git('add', '-f', '--', receipt);
  assert.equal(succeeds(run('report')), receipt);
  assert.equal(succeeds(run('report', '--print')), fs.readFileSync(at(receipt), 'utf8').trim());
  assert.equal(fs.existsSync(state('REPORT.md')), false);
  assert.equal(fs.existsSync(state('REPORT.html')), false);
});

test('Claude allows project writes with a tracked verification ledger and adds no ignore rule', (t) => {
  const { at, state, run, git } = fixture(t);
  write(at('app.mjs'), 'console.log("total 15");\n');
  git('add', '--', 'app.mjs');
  write(state('project.md'), '# Local counter\n');
  const argv = '["node","app.mjs"]';
  succeeds(run('verify', 'add', 'cart-total', '--kind', 'invariant', '--property', 'The cart has a total.', '--covers', 'app.mjs', '--level', 'exhaustive', '--argv', argv));
  git('add', '--', 'verify');
  succeeds(run('verify', 'run', 'cart-total', '--argv', argv));
  succeeds(run('config', 'set', 'polish.passes', '1', '--local'));
  assert.equal(succeeds(run('config', 'get', 'polish.passes')), '1');
  assert.equal(fs.existsSync(state('.gitignore')), false);
  git('add', '--', '.100x/project.md');
  refuses(run('verify', 'run', 'cart-total', '--argv', argv), TRACKED);
  succeeds(run('verify', 'waive', 'app.mjs', '--why', 'Run through the local smoke check.'));
});

test('Claude refuses writes when Git tracking cannot be checked', (t) => {
  const { at, state, run, git } = fixture(t);
  write(state('decisions.tsv'), 'ts\tphase\tdecision\twhy\tevidence\tresult\n');
  write(at('app.txt'), 'fixture\n');
  git('add', '--', 'app.txt');
  write(at('.git', 'index'), 'broken index');
  refuses(run('log', '--start', 'session'), /Cannot verify whether Git tracks private project state/);
  assert.equal(succeeds(run('log', '--tail', '1')), '(no rows yet)');
  assert.deepEqual(fs.readdirSync(state()), ['decisions.tsv']);
  assert.equal(fs.readFileSync(at('.git', 'index'), 'utf8'), 'broken index');
});

test('Claude init leaves the state directory absent when a tracked note is missing', (t) => {
  const { state, run, git } = fixture(t);
  write(state('notes.md'), 'Private note.\n');
  git('add', '--', '.100x/notes.md');
  fs.rmSync(state(), { recursive: true });
  refuses(run('init', '--no-git'), TRACKED);
  assert.equal(fs.existsSync(state()), false);
  assert.equal(git('ls-files', '--', '.100x'), '.100x/notes.md');
});
