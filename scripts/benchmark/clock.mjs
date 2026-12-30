import {
  closeSync, constants, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync,
  openSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { basename, dirname, join, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const LIMIT_MS = 120 * 60_000;
const transitions = {
  start: { ready: 'running' },
  pause: { running: 'paused' },
  resume: { paused: 'running' },
  stop: { running: 'stopped', paused: 'stopped' },
};
const usage = [
  'node clock.mjs <start|resume|stop> <file> [reason]',
  'node clock.mjs pause <file> --idle <provider quota lockout reason>',
  'node clock.mjs <status|watch> <file>',
].join('\n');

function clockPath(file) {
  const name = typeof file === 'string' ? basename(file) : '';
  if (!name.trim() || name === '.' || name === '..' || file.includes('\0') ||
      file.endsWith('/') || file.endsWith(sep)) {
    throw new Error('Provide a clock file path.');
  }
  return join(realpathSync(dirname(file)), name);
}

function checkPrivateFile(stat) {
  if (!stat.isFile() || stat.nlink > 1n) {
    throw new Error('The clock must be a regular file without hard links.');
  }
  if (process.platform !== 'win32' &&
      ((stat.mode & 0o077n) !== 0n || stat.uid !== BigInt(process.geteuid()))) {
    throw new Error('The clock file must be private and owned by the operator.');
  }
}

function readLog(file) {
  checkPrivateFile(lstatSync(file, { bigint: true }));
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const fd = openSync(file, flags);
  let contents;
  let stat;
  try {
    stat = fstatSync(fd, { bigint: true });
    checkPrivateFile(stat);
    contents = readFileSync(fd, 'utf8');
  } finally {
    closeSync(fd);
  }
  const lines = contents.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const events = lines.map((line, index) => {
    try {
      return JSON.parse(line);
    } catch (error) {
      throw new Error(`Invalid JSON on clock log line ${index + 1}.`, { cause: error });
    }
  });
  return { events, stat };
}

function summarize(events, now = new Date()) {
  if (!events.length) throw new Error('The clock log must begin with a start event.');
  let state = 'ready';
  let startedAt;
  let startMs;
  let stoppedAt = null;
  let lastMs = -Infinity;
  const pauses = [];

  for (const [index, entry] of events.entries()) {
    const line = index + 1;
    if (typeof entry?.event !== 'string' || !Object.hasOwn(transitions, entry.event)) {
      throw new Error(`Invalid clock event on line ${line}.`);
    }
    const { event, at, reason, idle, limitMs } = entry;
    if (!Object.hasOwn(transitions[event], state)) {
      throw new Error(`Cannot ${event} a clock in state ${state}.`);
    }
    const atMs = typeof at === 'string' ? Date.parse(at) : Number.NaN;
    if (!Number.isFinite(atMs) || new Date(atMs).toISOString() !== at) {
      throw new Error(`Invalid timestamp on clock log line ${line}.`);
    }
    if (atMs < lastMs) throw new Error(`Timestamp goes backwards on clock log line ${line}.`);
    if (reason !== undefined && (typeof reason !== 'string' || !reason.trim())) {
      throw new Error(`Invalid reason on clock log line ${line}.`);
    }
    if (event === 'start') {
      if (limitMs !== LIMIT_MS) throw new Error('The clock limit must be 120 active minutes.');
      startedAt = at;
      startMs = atMs;
    }
    if (state === 'paused') {
      const pause = pauses.at(-1);
      pause.endedAt = at;
      pause.durationMs = atMs - lastMs;
    }
    if (event === 'pause') {
      if (idle !== true || !reason) {
        throw new Error('Pausing requires --idle and a documented provider quota lockout reason.');
      }
      pauses.push({ startedAt: at, endedAt: null, reason, durationMs: 0 });
    }
    if (event === 'stop') stoppedAt = at;
    lastMs = atMs;
    state = transitions[event][state];
  }

  const endMs = stoppedAt ? lastMs : (now instanceof Date ? now.getTime() : Number.NaN);
  if (!Number.isFinite(endMs) || endMs < lastMs) {
    throw new Error('The current time is invalid or precedes the last clock event.');
  }
  if (state === 'paused') pauses.at(-1).durationMs = endMs - lastMs;
  const elapsedMs = endMs - startMs;
  if (!Number.isSafeInteger(elapsedMs)) throw new Error('Clock duration is out of range.');
  const pausedMs = pauses.reduce((total, pause) => total + pause.durationMs, 0);
  const activeMs = elapsedMs - pausedMs;
  return {
    startedAt, stoppedAt, state, activeMs, elapsedMs, pauses, pausedMs, limitMs: LIMIT_MS,
    remainingMs: Math.max(0, LIMIT_MS - activeMs), overrunMs: Math.max(0, activeMs - LIMIT_MS),
  };
}

export function readClock(file, now) {
  return summarize(readLog(clockPath(file)).events, now);
}

function updateClock(file, event, reason) {
  const path = clockPath(file);
  const lock = `${path}.lock`;
  try {
    mkdirSync(lock, { mode: 0o700 });
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`Clock update is locked at ${lock}.`, { cause: error });
    throw error;
  }
  const pending = join(lock, 'events');
  try {
    const starting = event === 'start';
    const existing = starting ? lstatSync(path, { throwIfNoEntry: false }) : readLog(path);
    if (starting && existing) throw new Error('The clock file already exists.');
    const now = new Date();
    const entry = { event, at: now.toISOString() };
    if (starting) entry.limitMs = LIMIT_MS;
    if (event === 'pause') entry.idle = true;
    if (reason) entry.reason = reason;
    const events = [...(existing?.events ?? []), entry];
    const result = summarize(events, now);

    // Publish a complete log so a separate watcher can read during updates.
    const fd = openSync(pending, 'wx', 0o600);
    try {
      writeFileSync(fd, events.map((item) => JSON.stringify(item)).join('\n') + '\n');
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    if (starting) {
      linkSync(pending, path);
    } else {
      const current = lstatSync(path, { bigint: true });
      checkPrivateFile(current);
      const previous = existing.stat;
      if (current.dev !== previous.dev || current.ino !== previous.ino ||
          current.ctimeNs !== previous.ctimeNs || current.size !== previous.size) {
        throw new Error('The clock file changed during the update.');
      }
      renameSync(pending, path);
    }
    return result;
  } finally {
    rmSync(pending, { force: true });
    rmdirSync(lock);
  }
}

function formatDuration(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':');
}

function printStatus(clock) {
  const active = formatDuration(Math.floor(clock.activeMs / 1000));
  const elapsed = formatDuration(Math.floor(clock.elapsedMs / 1000));
  const remaining = formatDuration(Math.ceil(clock.remainingMs / 1000));
  console.log(`${clock.state} | ${active} active | ${elapsed} elapsed | ${remaining} remaining`);
  if (clock.overrunMs > 0) {
    console.log(`${formatDuration(Math.ceil(clock.overrunMs / 1000))} overrun`);
  }
  if (clock.remainingMs === 0 && clock.state !== 'stopped') {
    console.log('The 120 active minute limit has been reached. Stop work manually.');
  }
}

async function main(args) {
  const [command, file, ...details] = args;
  if (args.length === 1 && (command === '--help' || command === '-h')) {
    console.log(usage);
    return;
  }
  if (!file) throw new Error(usage);
  if (command === 'status' || command === 'watch') {
    if (details.length) throw new Error(usage);
    while (true) {
      const clock = readClock(file);
      printStatus(clock);
      if (command === 'status' || clock.state === 'stopped' || clock.remainingMs === 0) return;
      await delay(clock.state === 'running' ? Math.min(1_000, clock.remainingMs) : 1_000);
    }
  }
  if (!Object.hasOwn(transitions, command)) throw new Error(usage);
  if (command === 'pause' && details.shift() !== '--idle') {
    throw new Error('Pausing requires --idle and a documented provider quota lockout reason.');
  }
  printStatus(updateClock(file, command, details.join(' ').trim()));
}

function isMain() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isMain()) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
