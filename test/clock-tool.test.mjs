import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, linkSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readClock } from '../scripts/benchmark/clock.mjs';

const script = fileURLToPath(new URL('../scripts/benchmark/clock.mjs', import.meta.url));
const minute = 60_000;
const limit = 120 * minute;
const epoch = Date.parse('2026-01-01T00:00:00.000Z');
const at = (minutes) => new Date(epoch + minutes * minute);
const event = (name, minutes, fields) => ({ event: name, at: at(minutes).toISOString(), ...fields });
const start = event('start', 0, { limitMs: limit });
const quota = { idle: true, reason: 'Provider quota resets at 00:50 UTC' };

function clockFile(t) {
  const dir = mkdtempSync(join(tmpdir(), 'clock-tool-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'clock log.jsonl');
}

function writeLog(file, events) {
  writeFileSync(file, events.map((entry) => JSON.stringify(entry)).join('\n') + '\n', { mode: 0o600 });
}

function run(...args) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 5_000 });
  if (result.error) throw result.error;
  return result;
}

test('clock totals preserve pauses and time spent past the cap', (t) => {
  const file = clockFile(t);
  const pause = event('pause', 20, quota);
  const resume = event('resume', 50);
  const stop = event('stop', 151);
  writeLog(file, [start, pause]);
  assert.deepEqual(readClock(file, at(32)), {
    startedAt: start.at,
    stoppedAt: null,
    state: 'paused',
    activeMs: 20 * minute,
    elapsedMs: 32 * minute,
    pauses: [{ startedAt: pause.at, endedAt: null, reason: quota.reason, durationMs: 12 * minute }],
    pausedMs: 12 * minute,
    limitMs: limit,
    remainingMs: 100 * minute,
    overrunMs: 0,
  });

  writeLog(file, [start, pause, resume]);
  const capped = readClock(file, at(150));
  assert.equal(capped.state, 'running');
  assert.equal(capped.activeMs, limit);
  assert.equal(capped.remainingMs, 0);
  assert.equal(capped.overrunMs, 0);

  writeLog(file, [start, pause, resume, stop]);
  assert.deepEqual(readClock(file, at(200)), {
    startedAt: start.at,
    stoppedAt: stop.at,
    state: 'stopped',
    activeMs: 121 * minute,
    elapsedMs: 151 * minute,
    pauses: [{ startedAt: pause.at, endedAt: resume.at, reason: quota.reason, durationMs: 30 * minute }],
    pausedMs: 30 * minute,
    limitMs: limit,
    remainingMs: 0,
    overrunMs: minute,
  });
});

test('stopping while paused closes the pause at the stop timestamp', (t) => {
  const file = clockFile(t);
  const pause = event('pause', 5, quota);
  const stop = event('stop', 10);
  writeLog(file, [start, pause, stop]);
  const clock = readClock(file, at(60));
  assert.equal(clock.state, 'stopped');
  assert.equal(clock.activeMs, 5 * minute);
  assert.equal(clock.elapsedMs, 10 * minute);
  assert.deepEqual(clock.pauses, [
    { startedAt: pause.at, endedAt: stop.at, reason: quota.reason, durationMs: 5 * minute },
  ]);
});

test('invalid logs and backwards wall times fail closed', (t) => {
  const file = clockFile(t);
  const cases = [
    [[event('start', 0, { limitMs: 1 })], /120 active minutes/],
    [[event('stop', 0)], /Cannot stop/],
    [[start, event('resume', 1)], /Cannot resume/],
    [[start, event('pause', 1, { reason: quota.reason })], /requires --idle/],
    [[start, event('pause', 1, { idle: true })], /quota lockout reason/],
    [[start, event(['stop'], 1)], /Invalid clock event/],
    [[start, event('stop', 1, { at: '2026-02-31T00:00:00.000Z' })], /Invalid timestamp/],
    [[start, event('stop', -1)], /goes backwards/],
    [[start, event('stop', 1), event('start', 2)], /Cannot start/],
  ];
  for (const [entries, message] of cases) {
    writeLog(file, entries);
    assert.throws(() => readClock(file, at(2)), message);
  }
  writeLog(file, [start, event('pause', 5, quota)]);
  assert.throws(() => readClock(file, at(4)), /precedes the last clock event/);
  assert.throws(() => readClock(file, new Date(NaN)), /time is invalid/);
  writeFileSync(file, '{\n');
  assert.throws(() => readClock(file, at(2)), /Invalid JSON on clock log line 1/);
});

test('CLI starts privately, requires documented idle pauses, resumes, and stops', (t) => {
  const file = clockFile(t);
  const started = run('start', file);
  assert.equal(started.status, 0, started.stderr);
  assert.match(started.stdout, /running.*02:00:00 remaining/);
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600);
  const original = readFileSync(file, 'utf8');

  const duplicate = run('start', file);
  assert.equal(duplicate.status, 1);
  assert.match(duplicate.stderr, /already exists/);
  for (const args of [[quota.reason], ['--idle'], ['--idle', '  ']]) {
    const rejected = run('pause', file, ...args);
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /requires --idle/);
  }
  assert.equal(readFileSync(file, 'utf8'), original);

  const paused = run('pause', file, '--idle', quota.reason);
  assert.equal(paused.status, 0, paused.stderr);
  assert.match(paused.stdout, /paused/);
  assert.equal(readClock(file).pauses[0].reason, quota.reason);
  const status = run('status', file);
  assert.equal(status.status, 0, status.stderr);
  assert.match(status.stdout, /paused/);
  const resumed = run('resume', file);
  assert.equal(resumed.status, 0, resumed.stderr);
  assert.match(resumed.stdout, /running/);
  const stopped = run('stop', file);
  assert.equal(stopped.status, 0, stopped.stderr);
  assert.match(stopped.stdout, /stopped/);
  assert.equal(readClock(file).state, 'stopped');
  assert.equal(run('watch', file).status, 0);
  assert.equal(run('resume', file).status, 1);
});

test('watch stops displaying at the cap and leaves the clock running for a manual stop', (t) => {
  const file = clockFile(t);
  const at = new Date(Date.now() - limit - minute).toISOString();
  writeLog(file, [{ ...start, at }]);
  const original = readFileSync(file, 'utf8');
  const watch = run('watch', file);
  assert.equal(watch.status, 0, watch.stderr);
  assert.match(watch.stdout, /00:00:00 remaining/);
  assert.match(watch.stdout, /Stop work manually/);
  assert.equal(readFileSync(file, 'utf8'), original);
  assert.equal(readClock(file).state, 'running');
  const stopped = run('stop', file);
  assert.equal(stopped.status, 0, stopped.stderr);
  assert.ok(readClock(file).overrunMs >= minute);
});

test('a separate watcher picks up a manual stop from the file', async (t) => {
  const file = clockFile(t);
  writeLog(file, [{ ...start, at: new Date().toISOString() }]);
  const watcher = spawn(process.execPath, [script, 'watch', file], { timeout: 5_000 });
  const output = [];
  watcher.stdout.setEncoding('utf8').on('data', (chunk) => output.push(chunk));
  const closed = once(watcher, 'close');
  await Promise.race([once(watcher.stdout, 'data'), closed]);
  assert.match(output.join(''), /running/);

  const stopped = run('stop', file);
  assert.equal(stopped.status, 0, stopped.stderr);
  const [code] = await closed;
  assert.equal(code, 0);
  assert.match(output.join(''), /stopped/);
});

test('clock paths reject links and shared files', { skip: process.platform === 'win32' }, (t) => {
  const file = clockFile(t);
  writeLog(file, [start]);
  const symlink = `${file}.symlink`;
  symlinkSync(file, symlink);
  assert.equal(run('start', symlink).status, 1);
  assert.throws(() => readClock(symlink), /regular file/);

  const hardlink = `${file}.hardlink`;
  linkSync(file, hardlink);
  assert.throws(() => readClock(hardlink), /without hard links/);
  rmSync(hardlink);
  chmodSync(file, 0o644);
  assert.equal(run('stop', file).status, 1);
  assert.throws(() => readClock(file), /must be private/);
  chmodSync(file, 0o600);
  assert.equal(readClock(file).state, 'running');
});
