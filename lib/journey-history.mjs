import { randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { evidenceHash as hash } from './claude-evidence.mjs';
import { CliError } from './errors.mjs';
import { sign, signingKey } from './seal.mjs';

const MATRIX_LIMIT = 32 * 1024 * 1024;
// Inline previews take up to 24 MiB. Leave room for the rest of the report.
const REPORT_LIMIT = 32 * 1024 * 1024;
const DIGEST = /^[a-f0-9]{64}$/;
const RUN = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const SHOT = /^[a-z0-9.+-]+__[a-z0-9-]+\.png$/i;
const STATUSES = ['passed', 'failed', 'unreached'];
const KINDS = ['text', 'value', 'checked', 'visible', 'download'];
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isDigest = (value) => typeof value === 'string' && DIGEST.test(value);
const hasCounts = (value) => isCount(value?.broken) && isCount(value?.weak);

const canonical = (value) => JSON.stringify(value, (key, entry) => isRecord(entry)
  ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a < b ? -1 : Number(a !== b))) : entry);

function referencedShots({ viewports }) {
  return new Set(viewports.flatMap(({ checks, states }) => checks.map(({ state }) => states[state]?.shot).filter(Boolean)));
}

export function bindJourney(result, options, html, images) {
  const { title, steps } = options.journey;
  const shots = [];
  for (const name of referencedShots(result)) {
    const uri = images.get(name);
    if (uri) shots.push([name, hash(uri)]);
  }
  return {
    version: 1,
    run: randomUUID(),
    taskSha256: hash(canonical({ title, steps })),
    htmlSha256: hash(html),
    fullPage: options.fullPage === true,
    sound: options.sound === true,
    shots: Object.fromEntries(shots),
  };
}

const rerun = (side, reason) => new CliError(`${side} run ${reason}. Rerun it with 100x shots <target> --journey <file.json>.`);

const sameFile = (expected, actual) => actual.isFile() && actual.dev === expected.dev && actual.ino === expected.ino
  && actual.size === expected.size && actual.ctimeMs === expected.ctimeMs;

function readRegularFile(file, limit) {
  const expected = fs.lstatSync(file);
  if (!expected.isFile() || expected.size > limit) return null;
  const { O_RDONLY, O_NOFOLLOW = 0, O_NONBLOCK = 0 } = fs.constants;
  const fd = fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    if (!sameFile(expected, fs.fstatSync(fd))) return null;
    const data = Buffer.allocUnsafe(expected.size);
    for (let offset = 0; offset < data.length;) {
      const length = fs.readSync(fd, data, offset, data.length - offset, offset);
      if (!length) return null;
      offset += length;
    }
    return sameFile(expected, fs.lstatSync(file)) ? data : null;
  } finally {
    fs.closeSync(fd);
  }
}

function readFile(dir, name, limit, side) {
  try {
    const data = readRegularFile(path.join(dir, name), limit);
    if (data) return data;
  } catch {
    // Archive paths and contents can be private.
  }
  throw rerun(side, `has a missing, oversized or unreadable ${name}`);
}

function validCheck(check, definition, states) {
  if (check?.step !== definition.step || !STATUSES.includes(check.status)) return false;
  if (check.detail !== undefined && typeof check.detail !== 'string') return false;
  if (check.precededBy !== undefined && (!Array.isArray(check.precededBy)
    || !check.precededBy.every((action) => action === 'reload' || action === 'restore'))) return false;
  if (check.state === undefined) return check.status === 'unreached';
  return isCount(check.state) && check.state < states.length;
}

function screenKeys(views, definitions, side) {
  if (!Array.isArray(views) || !views.length) throw rerun(side, 'has no recorded screens');
  const keys = new Set();
  for (const view of views) {
    if (!view || !Number.isSafeInteger(view.width) || view.width < 1 || !Number.isSafeInteger(view.height) || view.height < 1
      || !Number.isFinite(view.dpr) || view.dpr <= 0 || typeof view.touch !== 'boolean') {
      throw rerun(side, 'has invalid screen settings');
    }
    const key = JSON.stringify([view.width, view.height, view.dpr, view.touch]);
    if (keys.has(key)) throw rerun(side, 'has duplicate screens');
    keys.add(key);
    const { states, checks } = view;
    if (!Array.isArray(states) || !states.length || !states.every((state) => hasCounts(state?.counts)
      && (state.shot === null || (typeof state.shot === 'string' && SHOT.test(state.shot))))
      || !Array.isArray(checks) || checks.length !== definitions.length
      || !checks.every((check, i) => validCheck(check, definitions[i], states))) {
      throw rerun(side, 'has invalid results for a screen');
    }
  }
  return keys;
}

function readImages(result, history, html, side) {
  const shots = new Map(Object.entries(history.shots));
  const referenced = referencedShots(result);
  const invalid = () => rerun(side, 'has missing or invalid bound previews');
  for (const [name, digest] of shots) {
    if (!referenced.has(name) || !isDigest(digest)) throw invalid();
  }
  const expected = new Set(shots.values());
  const seen = new Map();
  // The writer uses this exact source attribute. Only copy complete data URLs
  // whose digests occur in the sealed binding.
  const sources = / src="(data:image\/(?:png|webp);base64,([A-Za-z0-9+/]+={0,2}))"/g;
  for (const [, uri, payload] of html.matchAll(sources)) {
    const digest = hash(uri);
    if (payload.length % 4 !== 0 || !expected.has(digest)) throw invalid();
    seen.set(digest, uri);
  }
  if (seen.size !== expected.size) throw invalid();
  return new Map([...shots].map(([name, digest]) => [name, seen.get(digest)]));
}

function readArchive(dir, side, key) {
  const matrix = readFile(dir, 'matrix.json', MATRIX_LIMIT, side);
  const seal = readFile(dir, 'matrix.json.seal', 128, side).toString('utf8').trim();
  if (!DIGEST.test(seal) || !timingSafeEqual(Buffer.from(seal, 'hex'), Buffer.from(sign(matrix, key), 'hex'))) {
    throw rerun(side, 'has a matrix seal that does not match the local evidence key');
  }
  let result;
  try {
    result = JSON.parse(matrix.toString('utf8'));
  } catch {
    throw rerun(side, 'has invalid matrix.json');
  }
  const { history, title, checks, passed, total } = result?.journey ?? {};
  if (history?.version !== 1) throw rerun(side, 'has no supported journey comparison data');
  if (typeof history.run !== 'string' || !RUN.test(history.run) || !isDigest(history.taskSha256) || !isDigest(history.htmlSha256)
    || typeof history.fullPage !== 'boolean' || typeof history.sound !== 'boolean' || !isRecord(history.shots)) {
    throw rerun(side, 'has invalid journey comparison data');
  }
  const started = typeof result.startedAt === 'string' ? Date.parse(result.startedAt) : Number.NaN;
  if (result.tool !== '100x shots' || result.claudeCapture !== undefined || typeof result.target !== 'string' || !result.target
    || !Number.isFinite(started) || new Date(started).toISOString() !== result.startedAt || !hasCounts(result.summary?.totals)
    || typeof title !== 'string' || !title || !Array.isArray(checks) || !checks.length
    || !checks.every((check, i) => check && isCount(check.step) && check.step > (checks[i - 1]?.step ?? 0)
      && typeof check.label === 'string' && check.label && KINDS.includes(check.kind))) {
    throw rerun(side, 'has invalid journey results in matrix.json');
  }
  const screens = screenKeys(result.viewports, checks, side);
  if (total !== screens.size * checks.length || passed !== result.viewports.reduce((sum, view) =>
    sum + view.checks.filter(({ status }) => status === 'passed').length, 0)) {
    throw rerun(side, 'has inconsistent journey counts in matrix.json');
  }
  const html = readFile(dir, 'journey.html', REPORT_LIMIT, side);
  if (hash(html) !== history.htmlSha256) throw rerun(side, 'has a changed journey.html');
  const images = readImages(result, history, html.toString('utf8'), side);
  return { result, images, screens, started, history };
}

export function readPair(earlierDir, laterDir) {
  const key = signingKey({ create: false });
  if (!key) throw rerun('Earlier', 'cannot be verified without the local evidence key');
  const earlier = readArchive(earlierDir, 'Earlier', key);
  const later = readArchive(laterDir, 'Later', key);
  if (earlier.history.run === later.history.run) throw new CliError('These directories contain the same run. Choose two separate captures.');
  if (later.started < earlier.started) throw new CliError('The later run started before the earlier run. Pass the directories in capture order.');
  if (earlier.history.taskSha256 !== later.history.taskSha256) throw new CliError('The runs used different journey steps or titles.');
  if (earlier.history.fullPage !== later.history.fullPage || earlier.history.sound !== later.history.sound) {
    throw new CliError('The runs used different full-page or audio settings.');
  }
  if (earlier.screens.size !== later.screens.size || [...earlier.screens].some((screen) => !later.screens.has(screen))) {
    throw new CliError('The runs used different screens. Use matching sizes, pixel ratios and touch settings.');
  }
  return {
    earlier: { result: earlier.result, images: earlier.images },
    later: { result: later.result, images: later.images },
    sameTarget: earlier.result.target === later.result.target,
  };
}
