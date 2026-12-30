import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { checkProjectPath, checkTree, claudeRoot, inClaude } from './claude-scope.mjs';
import { windowsSystemDirectory } from './proc.mjs';
import { CliError } from './errors.mjs';

// Git for Windows maps /dev/null itself. The Win32 device path from
// os.devNull fails when Git opens its global configuration.
const devNull = '/dev/null';
const GIT_IO = { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 16 * 1024 * 1024 };
const METADATA_LIMIT = 4 * 1024 * 1024;
const SCOPED_COMMANDS = new Set(['ls-files', 'tag', 'log', 'symbolic-ref', 'cat-file', 'rev-parse', 'diff', 'status', 'merge-base']);
const isWindows = process.platform === 'win32';

function outsideProject(root, file) {
  const rel = path.relative(root, file);
  return rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel);
}

// Git for Windows ships several hard-linked launchers. Check every name
// for the same file, including those outside the directories on PATH.
function externalWindowsLinks(root, candidate) {
  const system = windowsSystemDirectory();
  if (!system || !outsideProject(root, system) || !/^[A-Za-z]:\\/.test(candidate)) return false;
  const stat = fs.lstatSync(candidate, { bigint: true });
  const volume = path.parse(candidate).root;
  const output = execFileSync(path.join(system, 'fsutil.exe'), ['hardlink', 'list', candidate], {
    ...GIT_IO, cwd: system, windowsHide: true, timeout: 5000, encoding: 'utf8',
  });
  const links = new Set(output.trimEnd().split(/\r?\n/).map(line => line.toLowerCase()));
  if (stat.ino === 0n || BigInt(links.size) !== stat.nlink) return false;
  for (const link of links) {
    if (!/^\\[^\\]/.test(link)) return false;
    const file = fs.realpathSync.native(path.join(volume, link));
    const other = fs.lstatSync(file, { bigint: true });
    if (!outsideProject(root, file) || other.dev !== stat.dev || other.ino !== stat.ino) return false;
  }
  return true;
}

function claudeGitProcess(root) {
  const canonicalRoot = fs.realpathSync.native(root);
  const search = [];
  const filename = isWindows ? 'git.exe' : 'git';
  let executable;
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!path.isAbsolute(dir) || (isWindows && path.parse(dir).root.length === 1) || !outsideProject(canonicalRoot, dir)) continue;
    try {
      const canonical = fs.realpathSync.native(dir);
      if (!outsideProject(canonicalRoot, canonical) || canonical.includes(path.delimiter)) continue;
      if (!fs.statSync(canonical).isDirectory()) continue;
      const file = path.join(canonical, filename);
      if (fs.lstatSync(file, { throwIfNoEntry: false })) {
        if (isWindows && executable) continue;
        const candidate = fs.realpathSync.native(file);
        if (!outsideProject(canonicalRoot, candidate)) continue;
        const stat = fs.lstatSync(candidate);
        if (!stat.isFile()) continue;
        // Some system installations hard-link the root-owned /usr/bin/git executable.
        if (stat.nlink !== 1 && !(isWindows && externalWindowsLinks(canonicalRoot, candidate)) && !(candidate === '/usr/bin/git' && stat.uid === 0 && !(stat.mode & 0o022))) continue;
        fs.accessSync(candidate, fs.constants.X_OK);
        executable ??= candidate;
      }
      search.push(canonical);
    } catch {
      // A missing or unreadable PATH entry cannot supply the trusted executable.
    }
  }
  if (!executable) throw new CliError('Git needs a trusted PATH with an executable outside this project.');

  const env = Object.fromEntries(['SystemRoot', 'WINDIR', 'PATHEXT', 'TMPDIR', 'TEMP', 'TMP'].filter((key) => process.env[key]).map((key) => [key, process.env[key]]));
  return {
    executable,
    options: {
      ...GIT_IO, cwd: path.dirname(executable), windowsHide: true,
      env: {
        ...env, PATH: search.join(path.delimiter), GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1',
        GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: '', GIT_ATTR_NOSYSTEM: '1',
      },
    },
  };
}

const localMetadata = (file) => new CliError('Claude project checks require local Git metadata. Check ' + file);

function readMetadataList(file) {
  if (!fs.lstatSync(file, { throwIfNoEntry: false })) return null;
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > METADATA_LIMIT) throw localMetadata(file);
    const buffer = Buffer.allocUnsafe(stat.size + 1);
    let length = 0;
    for (let size; length < buffer.length && (size = fs.readSync(fd, buffer, length, buffer.length - length, null)) > 0;) length += size;
    if (length !== stat.size) throw localMetadata(file);
    return buffer.toString('utf8', 0, length);
  } finally {
    fs.closeSync(fd);
  }
}

function checkReftable(dir) {
  const stack = path.join(dir, 'reftable');
  if (!fs.lstatSync(stack, { throwIfNoEntry: false })?.isDirectory()) return;
  const file = path.join(stack, 'tables.list');
  const tables = readMetadataList(file);
  if (tables?.split('\n').some((name) => name && !/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.(?:ref|log)$/.test(name))) {
    throw localMetadata(file);
  }
}

function checkGitConfig(root, file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return;
  const invalid = new CliError('The project uses Git configuration that may read outside this folder or run a helper. Check it before continuing in a separate local checkout.');
  if (!stat.isFile() || stat.size > METADATA_LIMIT) throw invalid;

  const { executable, options } = claudeGitProcess(root);
  // The parser reads one named file, with neither repository discovery nor includes.
  options.env.GIT_DIR = path.join(executable, 'config-only');
  let keys;
  try {
    keys = execFileSync(executable, ['--no-pager', 'config', '--file', file, '--no-includes', '--null', '--name-only', '--list'], options).toString();
  } catch {
    throw invalid;
  }
  const outsideConfig = /^(?:include(?:if)?\.|filter\.|core\.(?:worktree|attributesfile|excludesfile)$|extensions\.partialclone$|remote\.[\s\S]*\.promisor$)/i;
  if (keys.split('\0').some((key) => outsideConfig.test(key))) throw invalid;
}

export function checkClaudeGit() {
  const root = claudeRoot();
  const dot = checkProjectPath('.git');
  const stat = fs.lstatSync(dot, { throwIfNoEntry: false });
  if (!stat) {
    // A project nested inside somebody else's checkout should never take its history or its .git/info.
    let dir = root;
    do {
      dir = path.dirname(dir);
      if (fs.lstatSync(path.join(dir, '.git'), { throwIfNoEntry: false })) throw new CliError('Select the Git project root before using 100x claude.');
    } while (dir !== path.dirname(dir));
    return;
  }
  if (!stat.isDirectory()) throw new CliError('This checkout uses external Git metadata. Use a project with its own .git directory.');

  // Git can open loose objects, packs, shared indexes and per-worktree refs. Walk the
  // metadata once before the command's Git queries, checking entries without reading file contents.
  checkTree(dot);
  for (const rel of ['commondir', 'config.worktree', 'objects/info/alternates', 'objects/info/http-alternates']) {
    const file = path.join(dot, rel);
    if (fs.lstatSync(file, { throwIfNoEntry: false })) throw localMetadata(file);
  }
  checkReftable(dot);
  const worktrees = path.join(dot, 'worktrees');
  if (fs.lstatSync(worktrees, { throwIfNoEntry: false })?.isDirectory()) {
    for (const entry of fs.readdirSync(worktrees, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(worktrees, entry.name);
      const file = path.join(dir, 'commondir');
      const common = readMetadataList(file)?.replace(/\r?\n$/, '');
      if (common !== undefined && common !== '../..' && common !== dot) throw localMetadata(file);
      checkReftable(dir);
    }
  }
  checkGitConfig(root, path.join(dot, 'config'));
}

export function git(root, args, { trim = true } = {}) {
  try {
    let executable = 'git'; // NOSONAR: standalone Git uses the owner's PATH, including Homebrew, Xcode and Git for Windows.
    let options = { ...GIT_IO, cwd: root };
    if (inClaude()) {
      if (root !== claudeRoot() || !SCOPED_COMMANDS.has(args[0])) return null;
      const dot = checkProjectPath('.git');
      if (!fs.lstatSync(dot, { throwIfNoEntry: false })?.isDirectory()) return null;
      ({ executable, options } = claudeGitProcess(root));
      Object.assign(options.env, { GIT_DIR: dot, GIT_WORK_TREE: root });
      // Git starts outside the project, even on Windows, where process startup can search the current directory.
      // The builtins below need neither project-configured helpers nor path lists stored in the pack index.
      if (args[0] === 'log') args = ['log', '--no-notes', '--no-use-mailmap', ...args.slice(1)];
      if (args[0] === 'tag') args = ['tag', '--no-column', '--no-sort', ...args.slice(1)];
      if (args[0] === 'status') args = ['status', '--ignore-submodules=all', ...args.slice(1)];
      if (args[0] === 'diff') args = ['diff', '--ignore-submodules=all', '--no-ext-diff', '--no-textconv', '-O' + devNull, ...args.slice(1)];
      args = [
        '--no-pager', '-C', root, '-c', 'core.fsmonitor=false', '-c', `core.hooksPath=${devNull}`,
        '-c', `core.attributesFile=${devNull}`, '-c', `core.excludesFile=${devNull}`, '-c', 'core.multiPackIndex=false',
        '-c', 'log.showSignature=false', '-c', 'diff.ignoreSubmodules=all', '-c', 'submodule.recurse=false', ...args,
      ];
    }
    const text = execFileSync(executable, args, options).toString();
    return trim ? text.trim() : text;
  } catch {
    return null;
  }
}

// A run tags each stage 100x/core, 100x/build and so on. The tags of an earlier run in the same project live under this prefix, so a
// second run finds its own names free, and the report of a run lists only that run's tags.
const EARLIER = '100x/archive/';

// Only an explicit prefix identifies a concurrent run. A title, directory or branch can be shared or renamed.
export const validTagPrefix = (value) => typeof value === 'string' && /^100x\/[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(value) && value !== '100x/archive';

export function tagsForRun(tags, prefix) {
  if (prefix !== undefined && !validTagPrefix(prefix)) return [];
  const start = (prefix ?? '100x') + '/';
  return tags.filter((tag) => tag.startsWith(start) && !tag.slice(start.length).includes('/'));
}

export function stageTags(root) {
  const out = git(root, ['tag', '-l', '100x/*']);
  return (out ? out.split('\n').filter(Boolean) : []).filter((tag) => !tag.startsWith(EARLIER));
}

// Moves the tags of the run that is being put aside to 100x/archive/<stamp>/<name>. The commits they name do not move. Returns the old names.
export function archiveStageTags(root, stamp, prefix) {
  const moved = [];
  for (const tag of tagsForRun(stageTags(root), prefix)) {
    const to = `refs/tags/${EARLIER}${stamp}/${tag.slice('100x/'.length)}`;
    if (git(root, ['update-ref', to, `refs/tags/${tag}`]) === null) continue;
    git(root, ['update-ref', '-d', `refs/tags/${tag}`]);
    moved.push(tag);
  }
  return moved;
}

export function recentCommits(root, count = 30) {
  return git(root, ['log', `-${count}`, '--pretty=format:%h %s']) ?? '';
}

export const headCommit = (root) => git(root, ['rev-parse', 'HEAD']);

export const commitsAfter = (root, hash) => git(root, ['log', `${hash}..HEAD`, '--pretty=format:%h %s']) ?? '';

export function commitsSince(root, iso) {
  return git(root, ['log', `--since=${iso}`, '--pretty=format:%h %s']) ?? '';
}
