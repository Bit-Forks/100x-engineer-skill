import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { cli, sandbox } from './helpers.mjs';

const PRIVATE_TEXT = /private (?:first action|next step|request note|clock reason|record)/i;
const STATE = 'Stage: 2 Build\nNext: private next step\nOpen risks: none\n';
const NOTE = `${STATE}
## What changed
Tested the fixture.

## First action
Run \`private first action\`.

## Read first
Read the fixture state.

## Tried and failed
None.

## Evidence
The fixture commit.
`;

function succeeds(result) {
  assert.equal(result.code, 0, result.err + result.out);
  assert.doesNotMatch(result.out, PRIVATE_TEXT);
  return result.out;
}

function refuses(result, reason) {
  assert.equal(result.code, 1, result.err + result.out);
  assert.equal(result.out, '');
  assert.match(result.err, reason);
  assert.doesNotMatch(result.err, PRIVATE_TEXT);
}

function checkpoint(t) {
  const box = sandbox();
  t.after(box.cleanup);
  const state = (...parts) => path.join(box.project, '.100x', ...parts);
  const write = (name, value) => fs.writeFileSync(state(name), value);
  const snapshot = () => fs.readdirSync(state(), { recursive: true }).sort().map((name) => {
    const file = state(name);
    const stat = fs.statSync(file);
    return [name, stat.mtimeMs, stat.isFile() ? fs.readFileSync(file, 'utf8') : null];
  });
  const gitEnv = {
    SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR,
    ...box.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  };
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=Handoff fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args,
  ], { cwd: box.project, env: gitEnv, encoding: 'utf8' }).trim();
  const claude = (...args) => cli(['claude', ...args], { cwd: box.project, env: box.env });
  const run = (...args) => claude('handoff', ...args);
  const status = () => JSON.parse(succeeds(run('status', '--json')));
  const resume = () => run('resume', '--confirmed');

  git('init', '-q');
  git('commit', '-qm', 'Fixture', '--allow-empty');
  succeeds(claude('init', '--no-git'));
  write('STATE.md', STATE);
  write('HANDOFF.md', NOTE);
  succeeds(run('check'));
  succeeds(run('done'));
  return { state, write, snapshot, git, claude, run, status, resume };
}

test('scoped resume checks HEAD again after a read-only preview', (t) => {
  const box = checkpoint(t);
  box.write('handoff-request.json', JSON.stringify({ at: '2000-01-01', note: 'private request note' }));
  const current = box.snapshot();
  assert.equal(box.status().status, 'pending');
  assert.match(succeeds(box.run('status')), /pending at current HEAD/);
  assert.deepEqual(box.snapshot(), current);

  box.git('commit', '-qm', 'Later work', '--allow-empty');
  refuses(box.resume(), /handoff is stale.*HEAD/);
  assert.deepEqual(box.status().blockers, ['stale']);
  assert.match(succeeds(box.run('status')), /handoff is stale.*HEAD/);
  assert.deepEqual(box.snapshot(), current);
});

test('a missing note blocks scoped resume until the original checkpoint is restored', (t) => {
  const box = checkpoint(t);
  fs.unlinkSync(box.state('HANDOFF.md'));
  const missing = box.snapshot();
  assert.deepEqual(box.status().blockers, ['missing-note']);
  refuses(box.resume(), /handoff note .* is missing/);
  assert.deepEqual(box.snapshot(), missing);

  box.write('HANDOFF.md', NOTE);
  const restored = box.snapshot();
  assert.equal(box.status().status, 'pending');
  refuses(box.run('resume'), /confirm.*owner.*--confirmed/i);
  assert.deepEqual(box.snapshot(), restored);
  const { archive } = JSON.parse(succeeds(box.run('resume', '--confirmed', '--json')));
  assert.equal(fs.readFileSync(path.resolve(box.state('..'), archive), 'utf8'), NOTE);
  assert.equal(fs.existsSync(box.state('HANDOFF.md')), false);
  assert.equal(fs.existsSync(box.state('handoff.json')), false);
});

test('scoped preview and confirmed resume refuse damaged records and incorrect notes without printing their contents', (t) => {
  const box = checkpoint(t);
  const record = fs.readFileSync(box.state('handoff.json'), 'utf8');
  box.write('HANDOFF.md', '## First action\n\x60private first action\x60\n');
  const damagedNote = box.snapshot();
  assert.deepEqual(box.status().blockers, ['damaged-note']);
  refuses(box.resume(), /handoff note is unreadable, incomplete or disagrees/);
  assert.deepEqual(box.snapshot(), damagedNote);

  box.write('HANDOFF.md', NOTE);
  box.write('STATE.md', STATE.replace('private next step', 'private next step changed'));
  const changedState = box.snapshot();
  assert.deepEqual(box.status().blockers, ['damaged-note']);
  refuses(box.resume(), /handoff note is unreadable, incomplete or disagrees/);
  assert.deepEqual(box.snapshot(), changedState);

  box.write('STATE.md', STATE);
  box.write('handoff.json', '{"private record":');
  const damagedRecord = box.snapshot();
  assert.deepEqual(box.status(), { status: 'damaged', blockers: ['damaged-record'] });
  refuses(box.resume(), /handoff record .* is damaged/);
  assert.deepEqual(box.snapshot(), damagedRecord);

  box.write('handoff.json', record);
  assert.equal(box.status().status, 'pending');
});

test('scoped resume rechecks the deadline and retains the pause until the recorded deadline changes', (t) => {
  const box = checkpoint(t);
  const setAt = '1999-01-01T00:00:00.000Z';
  const running = '2100-01-01T00:00:00.000Z';
  const passed = '2000-01-01T00:00:00.000Z';
  const clock = (deadline) => JSON.stringify({ setAt, deadline, fill: true, stopped: { reason: 'private clock reason' } });
  box.write('clock.json', clock(running));
  assert.deepEqual(box.status().clock, { state: 'running', deadline: running });

  box.write('clock.json', clock(passed));
  const expired = box.snapshot();
  refuses(box.resume(), /deadline has passed.*owner/);
  assert.deepEqual(box.status(), { status: 'pending', blockers: ['deadline-passed'], clock: { state: 'passed', deadline: passed } });
  assert.match(succeeds(box.run('status')), /deadline has passed/i);
  assert.deepEqual(box.snapshot(), expired);

  box.write('clock.json', clock(running));
  assert.match(succeeds(box.resume()), /Archived handoff/);
  assert.equal(fs.readFileSync(box.state('clock.json'), 'utf8'), clock(running));
});

test('scoped status reports concurrent blockers without consuming a record', (t) => {
  const box = checkpoint(t);
  const { id } = JSON.parse(fs.readFileSync(box.state('handoff.json'), 'utf8'));
  fs.mkdirSync(box.state('handoffs'));
  fs.renameSync(box.state('HANDOFF.md'), box.state('handoffs', `${id}.md`));
  box.write('clock.json', '{"setAt":"1999-01-01","deadline":{"toString":"private clock reason"}}');
  const blocked = box.snapshot();
  assert.deepEqual(box.status(), {
    status: 'pending',
    blockers: ['missing-note', 'archive-conflict', 'clock-unreadable'],
    clock: { state: 'unreadable' },
  });
  refuses(box.resume(), /archive conflicts.*\n.*clock .* cannot be read/);
  assert.deepEqual(box.snapshot(), blocked);
});

test('scoped project status omits untrusted handoff fields', (t) => {
  const box = checkpoint(t);
  const record = JSON.parse(fs.readFileSync(box.state('handoff.json'), 'utf8'));
  box.write('handoff.json', JSON.stringify({ ...record, stage: 'private handoff stage', reason: 'private handoff reason', at: 'private handoff time' }));
  box.write('handoff-request.json', JSON.stringify({ at: 'private request time', note: 'private request note' }));
  box.write('handoff-ledger.jsonl', JSON.stringify({ kind: 'check', at: 'private ledger time', verdict: 'private ledger content' }) + '\n');

  const result = box.claude('status', '--json');
  assert.equal(result.code, 0, result.err);
  assert.doesNotMatch(result.out, /private (?:handoff|request|ledger)/);
  assert.deepEqual(JSON.parse(result.out).handoff, { pending: true, request: true, damaged: false });
});
