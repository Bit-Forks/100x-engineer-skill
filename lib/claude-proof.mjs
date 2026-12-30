import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { checkProjectPath, claudeRoot } from './claude-scope.mjs';
import { CliError } from './errors.mjs';
import { checkClaudeGit, git } from './git.mjs';
import { groupAlive, isWindows, killTree } from './proc.mjs';

const OUTPUT_LIMIT = 8 * 1024 * 1024;
const GRACE = 2000;
const byName = (a, b) => a < b ? -1 : Number(a !== b);
const hash = (value) => createHash('sha256').update(value).digest('hex');
const validArgv = (argv) => Array.isArray(argv) && argv.length > 0 && argv.every((arg) => typeof arg === 'string' && !arg.includes('\0'));
const ARGV_USAGE = '--argv takes a JSON array, such as ["node","--test"] or ["node","cart.mjs","20","5"].';

export function parseClaudeArgv(raw) {
  let argv;
  try {
    argv = JSON.parse(raw);
  } catch {
    throw new CliError(ARGV_USAGE);
  }
  if (!validArgv(argv)) throw new CliError(ARGV_USAGE);
  return argv;
}

export const claudeArgvKey = (argv, expect = null) => hash(JSON.stringify([argv, expect]));

function assertRoot(root) {
  if (root !== claudeRoot() || root !== fs.realpathSync(process.cwd())) throw new CliError('Run the check from the selected project root.');
}

function localScript(root, arg) {
  if (!arg || arg.startsWith('-')) throw new CliError(ARGV_USAGE);
  const file = checkProjectPath(path.resolve(root, arg));
  const first = path.relative(root, file).split(path.sep)[0].toLowerCase();
  if (['.git', '.100x'].includes(first) || !fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
    throw new CliError('Give a regular project script or test file for the Node check.');
  }
  return file;
}

function nodeTests(root, selected) {
  const extensions = process.features.typescript ? 'js,mjs,cjs,ts,mts,cts' : 'js,mjs,cjs';
  const files = selected.length ? selected : fs.globSync(`**/{test,test/**/*,test-*,*[._-]test}.{${extensions}}`, {
    cwd: root, exclude: (file) => path.basename(file) === 'node_modules',
  }).sort(byName);
  if (!files.length) throw new CliError('No local Node tests were found. Give the project test files explicitly.');
  return files.map((name) => {
    const relative = path.relative(root, localScript(root, name)).split(path.sep).join('/');
    // Node's test runner interprets these arguments as glob patterns in newer versions.
    if (/[?*[\]{}\\]|[+@!]\(/.test(relative)) throw new CliError('Use ordinary Node test filenames without glob characters.');
    return './' + relative;
  });
}

export function validateClaudeArgv(root, argv) {
  assertRoot(root);
  if (!validArgv(argv) || argv[0] !== 'node' || argv.length < 2) throw new CliError(ARGV_USAGE);
  const [, entry, ...args] = argv;
  if (entry === '--test') return [entry, ...nodeTests(root, args)];
  return [localScript(root, entry), ...args];
}

function checkEnvironment(home) {
  const search = [path.dirname(process.execPath)];
  const env = { HOME: home, USERPROFILE: home, TMPDIR: home, TMP: home, TEMP: home };
  if (isWindows) {
    env.SystemRoot = process.env.SystemRoot;
    if (env.SystemRoot) search.push(path.join(env.SystemRoot, 'System32'));
  } else search.push('/usr/bin', '/bin');
  env.PATH = search.join(path.delimiter);
  return env;
}

export async function runClaudeArgv(root, argv, { seconds, expect = null, expectBefore = null }) {
  const args = validateClaudeArgv(root, argv);
  const state = checkProjectPath(path.join(root, '.100x'));
  fs.mkdirSync(state, { recursive: true });
  const home = fs.mkdtempSync(path.join(state, 'check-'));
  try {
    const child = spawn(process.execPath, args, {
      cwd: root, env: checkEnvironment(home), shell: false, windowsHide: true,
      detached: !isWindows, stdio: ['ignore', 'pipe', 'pipe'],
    });
    return await collectResult(child, { seconds, expect, expectBefore });
  } finally {
    fs.rmSync(checkProjectPath(home), { recursive: true, force: true });
  }
}

function collectResult(child, { seconds, expect, expectBefore }) {
  return new Promise((resolve) => {
    const stdout = [];
    const stderr = [];
    let bytes = 0;
    let timedOut = false;
    let outputLimit = false;
    let settled = false;
    let force;
    const end = (exit) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(force);
      child.stdout.destroy();
      child.stderr.destroy();
      if (groupAlive(child.pid)) killTree(child.pid, { signal: 'SIGKILL', groupOnly: true });
      const printed = Buffer.concat(stdout).toString('utf8');
      const output = printed + '\n' + Buffer.concat(stderr).toString('utf8');
      resolve({
        exit, timedOut, outputLimit, missing: Boolean(expect) && !printed.includes(expect),
        observedBefore: expectBefore !== null && printed.trim() === expectBefore,
        reportedFailure: /^FAIL\s+\S/m.test(output), reportedBounded: /^BOUNDED\b/m.test(output),
      });
    };
    const stop = (exit) => {
      killTree(child.pid, { groupOnly: true });
      force = setTimeout(() => end(exit), GRACE);
    };
    const timer = setTimeout(() => {
      if (outputLimit) return;
      timedOut = true;
      stop(null);
    }, seconds * 1000);
    const collect = (stream, buffers) => stream.on('data', (chunk) => {
      if (outputLimit) return;
      bytes += chunk.length;
      if (bytes <= OUTPUT_LIMIT) buffers.push(chunk);
      else {
        outputLimit = true;
        if (!timedOut) stop(125);
      }
    });
    collect(child.stdout, stdout);
    collect(child.stderr, stderr);
    child.on('error', () => end(127));
    child.on('close', (code) => {
      if ((timedOut || outputLimit) && groupAlive(child.pid)) return;
      end(timedOut ? null : outputLimit ? 125 : code);
    });
  });
}

const snapshotDir = (root) => checkProjectPath(path.join(root, '.100x', 'claude-proof', 'snapshots'));

// Use Git only to identify tracked and unignored paths. Hash the working files as they are,
// without running Git filters or writing file contents into an index or object store.
export function takeClaudeSnapshot(root) {
  try {
    assertRoot(root);
    if (!fs.existsSync(path.join(root, '.git'))) return null;
    checkClaudeGit();
    const args = ['ls-files', '-z', '--cached', '--others', '--exclude-per-directory=.gitignore', '--exclude=/.100x/'];
    const exclude = checkProjectPath(path.join(root, '.git', 'info', 'exclude'));
    if (fs.existsSync(exclude)) args.push('--exclude-from=' + exclude);
    const listed = git(root, args, { trim: false });
    if (listed === null) return null;
    const names = [...new Set(listed.split('\0').filter((name) => name && name !== '.100x' && !name.startsWith('.100x/')))].sort(byName);
    const files = [];
    for (const name of names) {
      const digest = workingFile(root, name);
      if (digest !== null) files.push([name, digest]);
    }
    const data = JSON.stringify(files);
    const id = hash(data);
    const dir = snapshotDir(root);
    fs.mkdirSync(dir, { recursive: true });
    const file = checkProjectPath(path.join(dir, id + '.json'));
    try {
      fs.writeFileSync(file, data, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error.code !== 'EEXIST' || fs.readFileSync(file, 'utf8') !== data) return null;
    }
    return id;
  } catch {
    return null;
  }
}

function workingFile(root, name) {
  const parts = name.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || part === '.git' || part.includes('\ufffd') || (isWindows && part.includes('\\')))) {
    throw new CliError('Git returned an unsupported project path.');
  }
  let file = root;
  for (const part of parts.slice(0, -1)) {
    file = path.join(file, part);
    if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isDirectory()) return null;
  }
  file = path.join(file, parts.at(-1));
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (stat.isSymbolicLink()) return 'link:' + hash(fs.readlinkSync(file, { encoding: 'buffer' }));
  const checked = checkProjectPath(file);
  if (!stat.isFile()) throw new CliError('Git comparison requires regular project files.');
  const fd = fs.openSync(checked, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const info = fs.fstatSync(fd);
    if (!info.isFile() || info.nlink !== 1) throw new CliError('Git comparison requires regular project files.');
    const contents = createHash('sha256');
    const buffer = Buffer.allocUnsafe(64 * 1024);
    for (let size; (size = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0;) contents.update(buffer.subarray(0, size));
    return (info.mode & 0o111 ? 'executable:' : 'file:') + contents.digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

export function changedClaudeFiles(root, from, to) {
  if (!from || !to) return null;
  try {
    const read = (id) => {
      if (!/^[a-f0-9]{64}$/.test(id)) throw new CliError('Invalid Git comparison.');
      const data = fs.readFileSync(checkProjectPath(path.join(snapshotDir(root), id + '.json')), 'utf8');
      if (hash(data) !== id) throw new CliError('Invalid Git comparison.');
      return new Map(JSON.parse(data));
    };
    const old = read(from);
    if (from === to) return [];
    const current = read(to);
    return [...new Set([...old.keys(), ...current.keys()])].filter((file) => old.get(file) !== current.get(file)).sort(byName);
  } catch {
    return null;
  }
}
