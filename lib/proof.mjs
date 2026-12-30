import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { evidenceHash, readClaudeEvidence } from './claude-evidence.mjs';
import { changedClaudeFiles, claudeArgvKey, runClaudeArgv, takeClaudeSnapshot } from './claude-proof.mjs';
import { readClaudeProofReview, writeClaudeProofReview } from './claude-proof-review.mjs';
import { checkProjectPath, claudeRoot, inClaude } from './claude-scope.mjs';
import { load } from './config.mjs';
import { CliError } from './errors.mjs';
import { git } from './git.mjs';
import { inspectImage, inspectImageBytes } from './image.mjs';
import { ignoreState } from './init.mjs';
import { findProjectRoot, globalDir, posix } from './paths.mjs';
import { groupAlive, isWindows, killTree, spawnShell } from './proc.mjs';
import { stateFile } from './project.mjs';
import { loopAnswersFile, loopAskFile, loopDir, loopFindingsFile, loopTask } from './review.mjs';
import { sealFile, sealState } from './seal.mjs';
import { writeJson } from './write-json.mjs';

// The proof of one small task, a fix or a feature in a project that exists. The tool runs the commands itself and keeps what they did, so
// "it works" in the receipt is something that happened and not something the agent remembers. A screenshot is the agent's own, and the
// receipt says so. A full run has its own record (run.json and 100x finish), and a proof never touches it.

export const KINDS = ['fix', 'feature'];
export const TRY_SECONDS = 600;
const SAID = 160;
const GRACE = 2000;
const DID_NOT_RUN = new Set([126, 127]);
const RESTORE_GIT = 'Restore access to the Git repository and index';
const proofDir = (root, ...parts) => inClaude() ? checkProjectPath(stateFile(root, 'claude-proof', ...parts)) : stateFile(root, 'proof', ...parts);
const proofFile = (root, id) => proofDir(root, id, 'proof.json');
export const receiptFile = (root, id) => proofDir(root, id, 'RECEIPT.md');
const proofId = /^(?:fix|feature)-[a-z0-9][a-z0-9-]{0,80}$/;
const pictureLimit = 16 * 1024 * 1024;
const projectId = (root) => evidenceHash(JSON.stringify([root, fs.statSync(stateFile(root)).birthtimeMs]));
const commandName = () => inClaude() ? '100x claude proof' : '100x proof';
const commandOption = () => inClaude() ? '--argv \'["node","example.mjs"]\'' : '--run "<command>"';
const repeatTry = () => inClaude() ? 'Repeat 100x claude proof try with the same arguments' : 'Run 100x proof again';
const plural = (count, one, many = one + 's') => count + ' ' + (count === 1 ? one : many);
const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
const cut = (text, size = SAID) => (text.length > size ? text.slice(0, size - 3).trimEnd() + '...' : text);

// The folder whose .100x holds the proof: the 100x project this is in, unless that one lies outside this git repository.
export function proofRoot(from = process.cwd()) {
  if (inClaude()) return claudeRoot();
  const here = fs.realpathSync(from);
  const top = git(here, ['rev-parse', '--show-toplevel']);
  const found = findProjectRoot(here);
  const repo = top ? fs.realpathSync(top) : null;
  const root = found && (!repo || found === repo || found.startsWith(repo + path.sep)) ? found : (repo ?? here);
  if (root === fs.realpathSync(os.homedir()) || root === path.parse(root).root || path.join(root, '.100x') === globalDir()) throw new CliError('Refusing to keep a proof in ' + root + '. Run this inside the project folder.');
  return root;
}

// What the project's files are right now, as one git tree id. It is made in a copy of the index with an object folder of its own, so the
// owner's index and object store stay as they are. Commits do not change it, only content does. null when git cannot say.
function treeTools(root) {
  const real = git(root, ['rev-parse', '--git-path', 'objects']);
  if (!real) return null;
  const objects = proofDir(root, 'objects');
  fs.mkdirSync(objects, { recursive: true });
  const env = { ...process.env, GIT_OBJECT_DIRECTORY: objects, GIT_ALTERNATE_OBJECT_DIRECTORIES: [path.resolve(root, real), process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES].filter(Boolean).join(path.delimiter) };
  return (args, extra = {}) => execFileSync('git', args, { cwd: root, env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }).toString(); // NOSONAR: git comes from the PATH the user runs the tool with.
}

export function snapshot(root) {
  if (inClaude()) return takeClaudeSnapshot(root);
  try {
    const run = treeTools(root);
    if (!run) return null;
    const indexPath = git(root, ['rev-parse', '--git-path', 'index']);
    if (!indexPath) return null;
    const own = path.resolve(root, indexPath);
    // A new repository can have no index yet. An index that exists has to be readable as a file.
    const stat = fs.lstatSync(own, { throwIfNoEntry: false }) && fs.statSync(own);
    if (stat && !stat.isFile()) return null;
    const temp = fs.mkdtempSync(proofDir(root, 'index.'));
    try {
      const index = path.join(temp, 'index');
      if (stat) {
        fs.copyFileSync(own, index);
        // A restored index can be newer than its cached stat entries. Give the copy the earliest
        // nonzero mtime so Git checks content even when the cached file size and time match.
        fs.utimesSync(index, 1, 1);
      }
      const env = { GIT_INDEX_FILE: index };
      run(['add', '-A', '--', '.'], env);
      run(['rm', '-r', '-q', '--cached', '--ignore-unmatch', '--', '.100x'], env);
      return run(['write-tree'], env).trim() || null;
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  } catch {
    return null;
  }
}

// The files that differ between two snapshots, or null when either one is not known.
export function changedFiles(root, from, to) {
  if (inClaude()) return changedClaudeFiles(root, from, to);
  if (!from || !to) return null;
  if (from === to) return [];
  try {
    return treeTools(root)(['diff-tree', '-r', '--name-only', '--no-renames', '-z', from, to]).split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

function save(root, proof) {
  const file = proofFile(root, proof.id);
  if (inClaude()) {
    checkProjectPath(`${file}.seal`);
    checkProjectPath(`${file}.${process.pid}.tmp`);
  }
  writeJson(file, proof);
  sealFile(file);
}

function read(root, id) {
  if (inClaude() && !proofId.test(id)) throw new CliError('Use a proof ID from 100x claude proof list.');
  const file = proofFile(root, id);
  if (!fs.existsSync(file)) throw new CliError('No proof called ' + id + ' here. ' + commandName() + ' list shows them.');
  if (inClaude()) checkProjectPath(file + '.seal');
  if (sealState(file) !== 'ok') throw new CliError(file + ' was changed by hand, or it comes from another machine, so it proves nothing. Start again with ' + commandName() + ' start.');
  const proof = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (inClaude()) {
    if (proof.id !== id || proof.scope !== 'claude' || proof.project !== projectId(root)) throw new CliError('This record does not belong to the selected Claude proof and project.');
    for (const entry of proof.tries) {
      if (!entry.shot) continue;
      if (!Number.isSafeInteger(entry.n) || entry.n < 1 || entry.shot !== 'try-' + entry.n + '.png') throw new CliError('The proof contains an invalid picture reference.');
      const file = proofDir(root, proof.id, entry.shot);
      if (!fs.existsSync(file) || entry.imageHash !== evidenceHash(readClaudeEvidence(file, pictureLimit))) {
        throw new CliError(proof.reviewRequest ? 'The review prompt, files or try evidence changed. Check the original picture.' : 'The proof picture is missing or changed. Check the original evidence.');
      }
    }
  }
  return proof;
}

export function listProofs(root) {
  const dir = proofDir(root);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((id) => {
    if (inClaude() && !proofId.test(id)) return false;
    const file = proofFile(root, id);
    if (inClaude()) checkProjectPath(file + '.seal');
    if (inClaude()) return fs.existsSync(file); // read verifies the seal. Never silently fall back to an older receipt.
    return sealState(file) === 'ok';
  }).map((id) => read(root, id)).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

export const stateOf = (proof) => (proof.dropped ? 'dropped' : proof.finishedAt ? 'proven' : 'open');

// The proof a command means: the one named, or the only open one. Two agents can work in one folder, so with two open the id is needed.
export function pick(root, id) {
  if (id) return read(root, id);
  const open = listProofs(root).filter((proof) => stateOf(proof) === 'open');
  if (!open.length) throw new CliError('No proof is open here. Begin with ' + commandName() + ' start fix "<what is wrong>" or ' + commandName() + ' start feature "<what to add>".');
  if (open.length > 1) throw new CliError('More than one proof is open: ' + open.map((proof) => proof.id).join(', ') + '. Add --id <id>, or close one with ' + commandName() + ' drop "<why>" --id <id>.');
  return open[0];
}

const mustBeOpen = (proof) => {
  if (stateOf(proof) !== 'open') throw new CliError('The proof ' + proof.id + ' is already ' + stateOf(proof) + '. Start another with ' + commandName() + ' start.');
  return proof;
};

const gitAtStart = (proof) => Boolean(proof.start || proof.inGit || proof.commit);
const isGitProject = (root) => inClaude() ? fs.existsSync(path.join(root, '.git')) : Boolean(git(root, ['rev-parse', '--git-dir']));
const expectsGit = (root, proof) => gitAtStart(proof) || proof.tries.some((entry) => entry.tree || entry.comparisonUnavailable) || isGitProject(root);

export function startProof(root, { kind, ask, now = new Date() }) {
  if (!KINDS.includes(kind) || !oneLine(ask)) throw new CliError('Usage: ' + commandName() + ' start <fix|feature> "<what the owner asked, in their words>"');
  const slug = oneLine(ask).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').split('-').filter(Boolean).slice(0, 4).join('-').slice(0, 40) || 'task';
  const base = kind + '-' + slug;
  let id = base;
  for (let n = 2; fs.existsSync(proofDir(root, id)); n += 1) id = base + '-' + n;
  const inGit = ignoreState(root);
  const proof = { version: 1, ...(inClaude() ? { scope: 'claude', project: projectId(root) } : {}), id, kind, ask: oneLine(ask), startedAt: now.toISOString(), inGit, commit: git(root, ['rev-parse', 'HEAD']), start: snapshot(root), tries: [] };
  if (!proof.start && expectsGit(root, proof)) throw new CliError('Git comparison unavailable at the start. ' + RESTORE_GIT + ', then run ' + commandName() + ' start again.');
  fs.mkdirSync(proofDir(root, id), { recursive: true });
  save(root, proof);
  return proof;
}

// Runs one command the way the owner would type it and waits. Past the limit the whole process tree is asked to stop,
// and whatever is still there after the grace period is killed.
function runCommand(command, { cwd, seconds }) {
  return new Promise((resolve) => {
    const child = spawnShell(command, { cwd, detached: !isWindows, stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = [];
    let timedOut = false;
    let settled = false;
    let force;
    const stop = (signal) => killTree(child.pid, { signal, groupOnly: true });
    const end = (exit) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(force);
      child.stdout.destroy();
      child.stderr.destroy();
      resolve({ exit, timedOut, output: Buffer.concat(chunks).toString('utf8') });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stop('SIGTERM');
      force = setTimeout(() => {
        stop('SIGKILL');
        end(null);
      }, GRACE);
    }, seconds * 1000);
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.stderr.on('data', (chunk) => chunks.push(chunk));
    child.on('error', () => end(127));
    child.on('close', (code) => {
      // The shell can be gone while a program it started ignores the signal. Then the timer above still has to kill that one.
      if (timedOut && groupAlive(child.pid)) return;
      end(timedOut ? null : code);
    });
  });
}

const ESCAPES = new RegExp(String.fromCharCode(27) + '\\[[0-9;?]*[A-Za-z]', 'g');
const lastLine = (output) => cut(oneLine(output.replace(ESCAPES, '').split(/\r?\n/).filter((line) => line.trim()).at(-1) ?? ''));

async function tryCommand(root, proof, entry, seconds, { argv, expect, expectBefore = null } = {}) {
  // The files the command began with. When they are not the same at its end, nobody can say which version it used.
  const tree = snapshot(root);
  const gitBefore = Boolean(tree) || expectsGit(root, proof);
  const scoped = inClaude();
  const result = scoped ? await runClaudeArgv(root, argv, { seconds, expect, expectBefore }) : await runCommand(entry.run, { cwd: path.resolve(root, entry.cwd), seconds });
  if (scoped && result.outputLimit) throw new CliError('The Node check exceeded 8 MiB of output. No proof was recorded.');
  if (DID_NOT_RUN.has(result.exit)) {
    if (scoped) throw new CliError('The Node check did not start (exit ' + result.exit + '). No proof was recorded.');
    throw new CliError('"' + entry.run + '" did not start (exit ' + result.exit + '), so it shows nothing and nothing was recorded. ' + (lastLine(result.output) || 'Check the command.'));
  }
  if (scoped && expectBefore !== null && (result.exit !== 0 || !result.observedBefore || !result.missing)) {
    throw new CliError('The check did not confirm the exact old result with the expected new result absent. No proof was recorded.');
  }
  if (scoped && JSON.stringify(read(root, proof.id)) !== JSON.stringify(proof)) throw new CliError('The proof was updated while the check ran. Repeat the try with the same arguments.');
  const ended = snapshot(root);
  const files = changedFiles(root, tree, ended);
  const comparisonUnavailable = files === null && (gitBefore || Boolean(ended) || expectsGit(root, proof));
  const moved = tree !== ended ? files : null;
  const number = proof.tries.length + 1;
  let transcript = {};
  if (!scoped) {
    const output = 'try-' + number + '.txt';
    fs.writeFileSync(proofDir(root, proof.id, output), '$ ' + entry.run + '\n' + result.output + '\n[' + (result.timedOut ? 'stopped after ' + seconds + ' seconds' : 'exit ' + result.exit) + ']\n');
    transcript = { said: lastLine(result.output), output };
  }
  const missing = scoped ? result.missing : Boolean(entry.expect) && !result.output.includes(entry.expect);
  const recorded = {
    ...entry, n: number, at: new Date().toISOString(), tree: comparisonUnavailable ? null : tree,
    ...(moved ? { moved } : {}), ...(comparisonUnavailable ? { comparisonUnavailable } : {}),
    exit: result.exit, timedOut: result.timedOut, missing, passed: result.exit === 0 && !missing && !moved && !comparisonUnavailable,
    ...(result.observedBefore ? { observedBefore: true } : {}), ...transcript,
  };
  proof.tries.push(recorded);
  save(root, proof);
  return recorded;
}

export async function addTry(root, id, { what, run, argv, expect = null, expectBefore = null, shot, before = false, check = false, seconds = TRY_SECONDS, cwd = process.cwd() }) {
  const proof = mustBeOpen(pick(root, id));
  const scoped = inClaude();
  const command = scoped ? argv : run;
  if (!oneLine(what)) throw new CliError('Say what you tried, in words the owner would use: ' + commandName() + ' try "apply SAVE10 to a 20.00 cart" ' + commandOption());
  if ((scoped ? Boolean(run) : Boolean(argv)) || Boolean(command) === Boolean(shot)) throw new CliError('A try takes ' + commandOption() + ' or --shot <picture.png>, one of the two.');
  if (expect && !command) throw new CliError('--expect goes with ' + (scoped ? '--argv' : '--run') + '. It is text the output has to hold.');
  if (scoped && expect !== null && !expect.trim()) throw new CliError('Give nonempty text with --expect.');
  if (expectBefore !== null && (!scoped || !argv || !before || check || proof.kind !== 'fix' || !expect || !expectBefore.trim() || expectBefore.trim() !== expectBefore)) {
    throw new CliError('Use --expect-before with the old result on a fix try with --before, --argv and --expect.');
  }
  if (scoped && argv) {
    const entry = { what: oneLine(what), before, check, commandKey: claudeArgvKey(argv, expect) };
    return { proof, entry: await tryCommand(root, proof, entry, seconds, { argv, expect, expectBefore }) };
  }
  if (run) return { proof, entry: await tryCommand(root, proof, { what: oneLine(what), before, check, run, expect, cwd: posix(path.relative(root, fs.realpathSync(cwd))) || '.' }, seconds) };
  const source = scoped ? checkProjectPath(shot) : path.resolve(cwd, shot);
  if (scoped && !fs.lstatSync(source, { throwIfNoEntry: false })?.isFile()) throw new CliError('Give a regular PNG file inside the selected project.');
  const imageBytes = scoped ? readClaudeEvidence(source, pictureLimit) : null;
  const image = scoped ? inspectImageBytes(imageBytes) : inspectImage(source);
  if (image.problems.length) throw new CliError('The picture ' + shot + ' ' + image.problems.join(', and it ') + '.');
  if (image.type !== 'png') throw new CliError('The picture ' + shot + ' is a ' + image.type.toUpperCase() + '. Use a PNG, because only a PNG can be checked for a blank page.');
  if (scoped && image.dominantShare === undefined) throw new CliError('Use a PNG with pixel data that 100x can check for blankness.');
  if (fs.statSync(source).mtimeMs < Date.parse(proof.startedAt) - 1000) throw new CliError('The picture ' + shot + ' is older than this task. Take a new one.');
  const number = proof.tries.length + 1;
  const name = 'try-' + number + '.png';
  if (scoped) fs.writeFileSync(proofDir(root, proof.id, name), imageBytes, { flag: 'wx' });
  else fs.copyFileSync(source, proofDir(root, proof.id, name));
  const tree = snapshot(root);
  const comparisonUnavailable = !tree && expectsGit(root, proof);
  const entry = { what: oneLine(what), before, check: false, shot: name, n: number, at: new Date().toISOString(), tree, ...(comparisonUnavailable ? { comparisonUnavailable } : {}), passed: !comparisonUnavailable };
  if (scoped) entry.imageHash = evidenceHash(imageBytes);
  proof.tries.push(entry);
  save(root, proof);
  return { proof, entry };
}

const someFiles = (files) => files.slice(0, 5).join(', ') + (files.length > 5 ? ' and ' + (files.length - 5) + ' more' : '');

const keyOf = (entry) => entry.commandKey ?? (entry.run ? JSON.stringify([entry.run, entry.expect, entry.cwd]) : JSON.stringify(['shot', entry.what.toLowerCase()]));
// The last time each thing was tried, on one side of the change.
function latest(proof, before) {
  const found = new Map();
  for (const entry of proof.tries.filter((item) => item.before === before)) found.set(keyOf(entry), entry);
  return found;
}

// Runs every command again on the code as it is now. Pictures cannot be taken by the tool, so the ones that are out of date are named.
export async function tryAgain(root, id, { seconds = TRY_SECONDS } = {}) {
  if (inClaude()) throw new CliError('Give the arguments for each Claude proof try explicitly.');
  const proof = mustBeOpen(pick(root, id));
  const now = latest(proof, false);
  const commands = [...now.values()].filter((entry) => entry.run);
  const done = [];
  for (const { what, before, check, run, expect, cwd } of commands) done.push(await tryCommand(root, proof, { what, before, check, run, expect, cwd }, seconds));
  const shots = [...now.values()].filter((entry) => entry.shot);
  const tree = shots.length ? snapshot(root) : null;
  const requiresGit = shots.length > 0 && (Boolean(tree) || expectsGit(root, proof));
  const pictures = shots.filter((entry) => tree && entry.tree && entry.tree !== tree).map((entry) => entry.what);
  const unverifiedPictures = requiresGit ? shots.filter((entry) => !entry.tree || !tree) : [];
  return { proof, done, pictures, unverifiedPictures };
}

const loopFiles = (root, id) => ({ ask: loopAskFile(root, id), judge: loopFindingsFile(root, id), answers: loopAnswersFile(root, id) });
const filled = (file) => fs.existsSync(file) && fs.readFileSync(file, 'utf8').trim().length > 0;
const nativeReviewAllowed = (root) => load({ cwd: root }).local.review?.enabled !== false;
const nativeReviewDisabled = 'The project settings disable native Claude proof review';

function reviewAttempts(proof) {
  const entries = [...latest(proof, true).values(), ...latest(proof, false).values()];
  return entries
    .sort((a, b) => Number(b.check) - Number(a.check) || a.n - b.n)
    .map((entry) => ({ entry, result: outcome(entry) }));
}

export function writeClaudeReview(root, id) {
  if (!inClaude()) throw new CliError('Use 100x claude proof review --native in the selected Claude project.');
  if (!nativeReviewAllowed(root)) throw new CliError(nativeReviewDisabled + '.');
  const proof = mustBeOpen(pick(root, id));
  const tree = snapshot(root);
  const changed = changedFiles(root, proof.start, tree);
  if (expectsGit(root, proof) && (!tree || changed === null)) throw new CliError('Git comparison unavailable. ' + RESTORE_GIT + ' before requesting a review.');
  if (![...latest(proof, false).values()].some((entry) => !entry.check && entry.passed && entry.tree === tree)) {
    throw new CliError('Use the current change first and record a passing try with 100x claude proof try.');
  }
  const { prompt, result, request } = writeClaudeProofReview(root, proof, { tree, attempts: reviewAttempts(proof), changed });
  if (JSON.stringify(read(root, proof.id)) !== JSON.stringify(proof)) throw new CliError('The proof changed while the review was prepared. Run 100x claude proof review --native again.');
  proof.reviewRequest = request;
  save(root, proof);
  return { prompt, result };
}

// The ask of the one second look a feature gets. The judge starts the way every loop judge does, with 100x review-call --loop <id>.
export function writeAsk(root, id, how) {
  if (inClaude()) throw new CliError('Claude proof receipts record their review status at finalization.');
  const proof = mustBeOpen(pick(root, id));
  if (!oneLine(how)) throw new CliError('Say how to run the product, so the judge can use it: 100x proof review "npm run dev, then open /cart"');
  const after = [...latest(proof, false).values()];
  if (!after.length) throw new CliError('Try the change yourself first, with 100x proof try. A judge is not the first one to use it.');
  const files = changedFiles(root, proof.start, snapshot(root));
  const { ask, judge, answers } = loopFiles(root, proof.id);
  fs.mkdirSync(path.dirname(ask), { recursive: true });
  for (const old of [judge, answers]) fs.rmSync(old, { force: true });
  const line = (entry) => '- ' + entry.what + (entry.run ? '. Command: ' + entry.run + ' (in ' + entry.cwd + '). Output: ' : '. Picture: ') + proofDir(root, proof.id, entry.output ?? entry.shot);
  fs.writeFileSync(ask, [
    '# ' + (proof.kind === 'fix' ? 'A fix' : 'A feature') + ' in a project that exists',
    '',
    'What the owner asked, word for word: ' + proof.ask,
    '',
    'How to run it: ' + oneLine(how),
    '',
    '## What the builder tried',
    '',
    ...after.map(line),
    '',
    '## What changed',
    '',
    ...(files === null ? ['Git comparison unavailable. 100x cannot tell which files differ from the start.'] : files.length ? files.map((file) => '- ' + file) : ['No file differs from the start.']),
    ...(proof.commit ? ['', 'Read the change with: git diff ' + proof.commit + ' -- <file>. Files that are new and not committed show up in git status. Work the owner had not committed can be in that diff too.'] : []),
    '',
    '## What to judge',
    '',
    '- Does it do what was asked, when you use it the way a user would? Try inputs the builder did not.',
    '- Does something beside it no longer work?',
    '- Does the change follow how this project already does things, and is it no bigger than the ask? For this question do read the diff.',
    '- Better means the project is better with this change than without it. Drifting means it does something the owner did not ask for.',
    '',
  ].join('\n'));
  // The same task every loop judge gets, as a file, so an app with no judge chosen can hand it to a fresh subagent.
  const task = path.join(loopDir(root, proof.id), 'task.md');
  fs.writeFileSync(task, loopTask(root, proof.id) + '\n');
  return { proof, ask, task, judge, answers };
}

function secondLook(root, proof, { skip, by }) {
  const { judge, answers } = loopFiles(root, proof.id);
  if (filled(judge)) {
    const text = fs.readFileSync(judge, 'utf8');
    if (!/^Judged by:/im.test(text) || !/^Drifting: (yes|no)\s*$/im.test(text) || !/^Better: (yes|no)\s*$/im.test(text)) return { error: 'The second look is not finished. ' + judge + ' has to start with "Judged by:" and end with the Drifting and Better lines' };
    if (!filled(answers)) return { error: 'The second look has no answers. Write what you did about each finding in ' + answers };
    return { looked: true, by: oneLine(by) || null, better: /^Better: yes\s*$/im.test(text), drifting: /^Drifting: yes\s*$/im.test(text) };
  }
  if (oneLine(skip)) return { looked: false, why: oneLine(skip) };
  if (proof.kind === 'fix') return null;
  if (!load({ cwd: root }).effective.review.enabled) return { looked: false, why: 'the review is switched off in the settings' };
  return { error: 'A feature gets one second look. Run 100x proof review "<how to run it>" and start the judge it names. When no judge can start, say why with --no-review "<why>"' };
}

function claudeSecondLook(root, proof, { skip, native, tree }) {
  if (native) {
    if (skip !== null) return { error: 'Choose either --native or --no-review "<why>"' };
    if (!nativeReviewAllowed(root)) return { error: nativeReviewDisabled };
    return readClaudeProofReview(root, proof, { tree, attempts: reviewAttempts(proof) });
  }
  const why = oneLine(skip);
  if (why || proof.kind === 'fix') return { looked: false, why: why || 'unreviewed' };
  return { error: 'A feature needs a second look with 100x claude proof review --native, or an explicit reason with --no-review "<why>"' };
}

function writeClaudeReceipt(file, receipt) {
  try {
    fs.writeFileSync(file, receipt, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const stat = fs.lstatSync(checkProjectPath(file));
    if (!stat.isFile() || stat.size !== Buffer.byteLength(receipt) || fs.readFileSync(file, 'utf8') !== receipt) {
      throw new CliError('This proof already has a different receipt. Set the existing file aside before finishing.');
    }
  }
}

export function finishProof(root, id, { notChecked = [], noReview = null, judge = null, native = false, now = new Date() } = {}) {
  const proof = mustBeOpen(pick(root, id));
  const scoped = inClaude();
  const errors = [];
  const tree = snapshot(root);
  const requiresGit = Boolean(tree) || expectsGit(root, proof);
  const hasRequiredComparison = (entry) => !entry.comparisonUnavailable && (!requiresGit || Boolean(entry.tree));
  const before = latest(proof, true);
  const after = latest(proof, false);
  const used = [...after.values()].filter((entry) => !entry.check);
  if (!used.length) errors.push('Nothing shows it works yet. Use the result the way the owner would and record it with ' + commandName() + ' try. The project\'s own checks (--check) do not count as using it');
  for (const entry of after.values()) {
    if (!hasRequiredComparison(entry)) errors.push('Git comparison unavailable for "' + entry.what + '". ' + retryComparison(entry));
    else if (entry.moved) errors.push('Files changed while "' + entry.what + '" ran' + (entry.moved.length ? ' (' + someFiles(entry.moved) + ')' : '') + '. ' + repeatTry() + ' on files that stay the same from start to finish');
    else if (!entry.passed) errors.push('"' + entry.what + '" still fails (' + outcome(entry) + ')');
  }
  const stale = [...after.values()].filter((entry) => entry.tree && !entry.moved && entry.tree !== tree);
  if (tree && stale.length) {
    const files = changedFiles(root, stale[0].tree, tree);
    errors.push('The files changed after ' + plural(stale.length, 'try', 'tries') + (files?.length ? ' (' + someFiles(files) + ')' : '') + '. ' + repeatTry() + ', and take each picture again');
  }
  if (proof.kind === 'fix') {
    const pairs = [...after].filter(([key, entry]) => {
      const red = before.get(key);
      if (scoped && red && (red.check || red.timedOut || red.exit === null)) return false;
      // A command that failed and then passed on the very same files is flaky, not fixed.
      return red && hasRequiredComparison(red) && hasRequiredComparison(entry) && !red.moved && !entry.moved && !entry.check && !(red.tree && red.tree === entry.tree) && (red.shot ? !samePicture(root, proof, red, entry) : !red.passed);
    });
    if (!pairs.length) errors.push('Nothing shows the bug and then shows it gone. Record the same steps twice: ' + commandName() + ' try "<steps>" --before ' + commandOption() + ' on the old code, where it has to fail, and the same command without --before on the new code. For a screen, use the same words with --shot, before and after');
  }
  const changed = changedFiles(root, proof.start, tree);
  if (requiresGit && (!tree || (gitAtStart(proof) && changed === null))) {
    if (tree && !proof.start) errors.push('Git comparison unavailable from the start of this proof. Run ' + commandName() + ' start again with Git available');
    else errors.push('Git comparison unavailable at finalization. ' + RESTORE_GIT + ', then run ' + commandName() + ' done again');
  }
  if (changed && !changed.length) errors.push('No file differs from when this task began, so there is no change to prove');
  const review = scoped ? claudeSecondLook(root, proof, { skip: noReview, native, tree }) : secondLook(root, proof, { skip: noReview, by: judge });
  if (review?.error) errors.push(review.error);
  const gaps = notChecked.map(oneLine).filter(Boolean);
  if (!gaps.length) errors.push('Say what you did not check with --not-checked "<what>", once for each. When nothing is left, --not-checked nothing');
  if (errors.length) throw new CliError('Not proven yet. ' + plural(errors.length, 'problem') + '.\n' + errors.map((error) => '- ' + error + '.').join('\n'));
  if (scoped && JSON.stringify(read(root, proof.id)) !== JSON.stringify(proof)) throw new CliError('The proof changed during finalization. Run 100x claude proof done again.');
  Object.assign(proof, { finishedAt: now.toISOString(), changed, review, notChecked: gaps.length === 1 && gaps[0].toLowerCase() === 'nothing' ? [] : gaps });
  const file = receiptFile(root, proof.id);
  const full = buildReceipt(proof, { full: true });
  if (scoped) {
    writeClaudeReceipt(file, full);
    save(root, proof);
  } else {
    save(root, proof);
    fs.writeFileSync(file, full);
  }
  return { proof, receipt: buildReceipt(proof) };
}

function samePicture(root, proof, a, b) {
  if (inClaude()) return a.imageHash === b.imageHash;
  return fs.readFileSync(proofDir(root, proof.id, a.shot)).equals(fs.readFileSync(proofDir(root, proof.id, b.shot)));
}

export function dropProof(root, id, why, now = new Date()) {
  const proof = mustBeOpen(pick(root, id));
  if (!oneLine(why)) throw new CliError('Say why: ' + commandName() + ' drop "<why>"');
  proof.dropped = { at: now.toISOString(), why: oneLine(why) };
  save(root, proof);
  return proof;
}

export function retryComparison(entry) {
  if (entry?.shot) return RESTORE_GIT + ', then take the picture again with the same words' + (entry.before ? ' and --before' : '');
  if (entry?.before) return RESTORE_GIT + ', then repeat ' + commandName() + ' try with --before on the old files';
  return RESTORE_GIT + (inClaude() ? ', then repeat 100x claude proof try with the same arguments' : ', then run 100x proof again');
}

export function outcome(entry) {
  if (entry.comparisonUnavailable) return 'Git comparison unavailable';
  let result;
  if (entry.shot) result = 'seen';
  else if (entry.timedOut) result = 'never ended';
  else if (entry.commandKey && entry.exit === null) result = 'interrupted before it returned a result';
  else if (entry.moved) result = 'files changed while it ran' + (entry.moved.length ? ' (' + someFiles(entry.moved) + ')' : '');
  else if (entry.passed) result = entry.commandKey ? 'works (exit 0)' : 'works';
  else if (entry.observedBefore) result = 'the exact old result matched and the expected output was missing';
  else if (entry.commandKey) result = (entry.exit === 0 ? 'exit 0' : 'fails, exit ' + entry.exit) + (entry.missing ? ' and the expected output was missing' : '');
  else result = entry.exit === 0 ? 'the output lacks "' + cut(entry.expect, 40) + '"' : 'fails, exit ' + entry.exit;
  return result + (entry.tree === null ? ' (Git comparison unavailable)' : '');
}

// Text for one table cell or one line of Markdown. What a command printed is somebody else's text, so nothing in it may end the cell or start markup.
const cell = (text) => oneLine(text).replace(/[\\|<>*_[\]]/g, (mark) => '\\' + mark);
const code = (text) => {
  const flat = oneLine(text).replaceAll('|', '\\|');
  const fence = '`'.repeat(Math.max(0, ...[...flat.matchAll(/`+/g)].map((hit) => hit[0].length)) + 1);
  return fence.length > 1 ? fence + ' ' + flat + ' ' + fence : fence + flat + fence;
};

// Short enough to paste into a pull request or a chat, and plain Markdown, because a chat may show a tag as text. The saved file (full) also
// links the pictures and lists the whole commands, which only make sense beside it.
export function buildReceipt(proof, { full = false } = {}) {
  const before = latest(proof, true);
  const after = [...latest(proof, false)];
  const used = after.filter(([, entry]) => !entry.check);
  const checks = after.filter(([, entry]) => entry.check);
  const was = (entry) => (!entry ? 'not tried' : entry.shot && !entry.comparisonUnavailable ? (full ? '[picture](' + entry.shot + ')' : 'seen in a picture') : cell(outcome(entry)) + (entry.said ? ', ' + code(cut(entry.said, 70)) : ''));
  const lines = ['**' + (proof.kind === 'fix' ? 'Fixed' : 'Built') + ', and here is the proof**', '', '**Asked:** ' + cell(proof.ask), ''];
  const anyBefore = used.some(([key]) => before.has(key));
  lines.push(anyBefore ? '| Tried | Before | After |' : '| Tried | Result |', anyBefore ? '|---|---|---|' : '|---|---|');
  for (const [key, entry] of used) lines.push('| ' + [cell(entry.what), ...(anyBefore ? [was(before.get(key))] : []), was(entry)].join(' | ') + ' |');
  lines.push('');
  if (checks.length) lines.push('**The project\'s own checks:** ' + checks.map(([, entry]) => (entry.commandKey ? cell(entry.what) : code(cut(entry.run, 120))) + ' passes').join(', '), '');
  if (proof.changed) lines.push('**Changed:** ' + plural(proof.changed.length, 'file') + ', ' + proof.changed.slice(0, 6).map(code).join(', ') + (proof.changed.length > 6 ? ' and ' + (proof.changed.length - 6) + ' more' : ''), '');
  else lines.push('**Changed:** not known. Git comparison unavailable' + (after.some(([, entry]) => entry.tree) ? ' at the start of this proof.' : ', including after the last try.'), '');
  if (proof.review?.native) {
    const verdict = (proof.review.better ? 'found the project better with the change' : 'did not find the project better with the change')
      + (proof.review.drifting ? ' and said it exceeded the request' : '');
    lines.push('**Second look:** The Claude session reported a read-only native subagent review. The reviewer ' + verdict + '. Findings answered: ' + proof.review.findings + '.', '');
  } else if (proof.review?.looked) lines.push('**Second look:** a separate judge' + (proof.review.by ? ' (' + cell(proof.review.by) + ')' : '') + ' used it and ' + (proof.review.better ? 'found the project better with it' : 'did NOT find the project better with it') + (proof.review.drifting ? ', and said it does more than was asked' : '') + '. Its findings are answered', '');
  else if (proof.scope === 'claude') lines.push('**Second look:** UNREVIEWED' + (proof.review?.why && proof.review.why !== 'unreviewed' ? ', ' + cell(proof.review.why) : ''), '');
  else if (proof.review) lines.push('**Second look:** none, ' + cell(proof.review.why), '');
  lines.push('**Not checked:** ' + (proof.notChecked.length ? proof.notChecked.map(cell).join('; ') : 'the agent named nothing'), '');
  const pictures = used.some(([, entry]) => entry.shot);
  if (proof.scope === 'claude') {
    if (after.some(([, entry]) => entry.commandKey)) lines.push('100x recorded the results of explicit local Node checks.', '');
    if (pictures) lines.push('100x checked the supplied pictures for recency and blankness.', '');
  } else lines.push('100x ran each command and recorded the result.' + (pictures ? ' The pictures were taken by the agent, and 100x checked only that they are new and not blank.' : ''), '');
  const commands = used.filter(([, entry]) => entry.run);
  if (full && proof.scope !== 'claude' && commands.length) {
    lines.push('## The commands', '');
    for (const [, entry] of commands) lines.push('- ' + cell(entry.what) + (entry.cwd === '.' ? '' : ', in ' + code(entry.cwd)), '', ...entry.run.split('\n').map((line) => '      ' + line), '');
  }
  return lines.join('\n');
}
