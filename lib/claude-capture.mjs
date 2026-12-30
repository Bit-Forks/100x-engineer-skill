import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { evidenceHash as hash, readBoundedFile, readClaudeEvidence } from './claude-evidence.mjs';
import { checkProjectPath } from './claude-scope.mjs';
import { isRunStart } from './decisions.mjs';
import { CliError } from './errors.mjs';
import { sign } from './seal.mjs';

const MATRIX_LIMIT = 16 * 1024 * 1024;
const LOG_LIMIT = 8 * 1024 * 1024;
export const CAPTURE_FILE_LIMIT = 256 * 1024 * 1024;
const DIGEST = /^[a-f0-9]{64}$/;
const LABEL = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const SHOT = /^[a-z0-9.-]+__[a-z0-9-]+\.png$/i;
const EXTRAS = ['matrix.md', 'texts.txt', 'contact-sheet.html', 'contact-sheet.png'];

export function claudeCaptureContext(root) {
  const state = checkProjectPath(path.join(root, '.100x'));
  const born = fs.statSync(state).birthtimeMs;
  const log = checkProjectPath(path.join(state, 'decisions.tsv'));
  let latest;
  let starts = 0;
  if (fs.existsSync(log)) {
    for (const line of readClaudeEvidence(log, LOG_LIMIT).toString('utf8').split('\n').slice(1)) {
      const [ts, phase, decision] = line.split('\t', 3);
      if (isRunStart({ phase, decision })) {
        latest = { ts, decision };
        starts += 1;
      }
    }
  }
  // Regular log rows may be added after a capture. Only an explicit start changes the run.
  return {
    project: hash(JSON.stringify([root, born])),
    run: hash(JSON.stringify([starts, latest ?? null])),
    started: latest ? Date.parse(latest.ts) : born,
  };
}

function shotsIn(result) {
  const shots = new Map();
  for (const { states } of result.viewports) {
    for (const { shot, findings } of states) {
      if (shot === null) continue;
      if (typeof shot !== 'string' || !SHOT.test(shot) || shots.has(shot)) throw new CliError('The screenshot matrix contains an invalid picture name.');
      shots.set(shot, !findings.some(({ check }) => ['navigation', 'stepFailed', 'viewportFailed'].includes(check)));
    }
  }
  return shots;
}

const artifactDigest = (file, bytes = fs.lstatSync(file).size) => readBoundedFile(file, CAPTURE_FILE_LIMIT, { bytes });

export function matchesCaptureArtifact(file, expected) {
  try {
    return artifactDigest(checkProjectPath(file), expected.bytes).sha256 === expected.sha256;
  } catch {
    return false;
  }
}

export function sealClaudeCapture(dir, { project, run }, label, checks, key) {
  const file = path.join(dir, 'matrix.json');
  // The trusted worker wrote here, outside the project. Its own temporary folder
  // is never the source of a path read back from project state.
  const result = JSON.parse(readBoundedFile(file, MATRIX_LIMIT));
  const shots = shotsIn(result);
  const names = [...shots.keys(), ...EXTRAS.filter((name) => fs.existsSync(path.join(dir, name)))];
  const artifacts = Object.fromEntries(names.map((name) => [name, artifactDigest(path.join(dir, name))]));
  result.claudeCapture = { version: 1, project, run, label, checks, artifacts };
  const data = Buffer.from(`${JSON.stringify(result, null, 2)}\n`);
  if (data.length > MATRIX_LIMIT) throw new CliError('The screenshot matrix is too large. Capture fewer states at a time.');
  fs.writeFileSync(file, data);
  fs.writeFileSync(`${file}.seal`, `${sign(data, key)}\n`);
  return result;
}

function readManifest(dir, result, data, project, key) {
  const capture = result.claudeCapture;
  if (!key || capture?.version !== 1 || capture.project !== project || !DIGEST.test(capture.run) || capture.label !== path.basename(dir) || typeof capture.checks !== 'boolean') return null;
  const seal = readClaudeEvidence(checkProjectPath(path.join(dir, 'matrix.json.seal')), 128).toString('utf8').trim();
  if (!DIGEST.test(seal) || !timingSafeEqual(Buffer.from(seal, 'hex'), Buffer.from(sign(data, key), 'hex'))) return null;
  const shots = shotsIn(result);
  const artifacts = new Map(Object.entries(capture.artifacts));
  if ([...shots.keys()].some((name) => !artifacts.has(name))) return null;
  for (const [name, digest] of artifacts) {
    if ((!shots.has(name) && !EXTRAS.includes(name)) || !Number.isSafeInteger(digest?.bytes) || digest.bytes < 0 || digest.bytes > CAPTURE_FILE_LIMIT || !DIGEST.test(digest.sha256)) return null;
  }
  return { ...capture, artifacts, shots };
}

export function readClaudeCapture(dir, project, key) {
  if (!LABEL.test(path.basename(dir))) return null;
  const file = checkProjectPath(path.join(dir, 'matrix.json'));
  if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) return null;
  const data = readClaudeEvidence(file, MATRIX_LIMIT);
  const result = JSON.parse(data);
  let manifest;
  try {
    manifest = readManifest(dir, result, data, project, key);
  } catch {
    manifest = null;
  }
  return { result, manifest, mtime: fs.statSync(file).mtimeMs };
}

export function currentClaudeCapture(dir, record, context) {
  const { manifest, result } = record;
  if (!manifest || manifest.run !== context.run || !(Date.parse(result.startedAt) >= context.started)) return null;
  for (const [name, expected] of manifest.artifacts) {
    if (name.endsWith('.png') && !matchesCaptureArtifact(path.join(dir, name), expected)) return null;
  }
  const pictures = [...manifest.shots.entries()].filter(([, usable]) => usable).map(([name]) => name);
  return { checks: manifest.checks, pictures };
}
