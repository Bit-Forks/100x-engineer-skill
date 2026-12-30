import { createHash } from 'node:crypto';
import {
  closeSync, constants, fchmodSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync,
  readdirSync, readSync, realpathSync, rmdirSync, rmSync, writeFileSync, writeSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const statOptions = { bigint: true };
const noFollow = constants.O_NOFOLLOW ?? 0;
const readFlags = constants.O_RDONLY | noFollow | (constants.O_NONBLOCK ?? 0);
const writeFlags = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | noFollow;
const byName = (a, b) => a < b ? -1 : Number(a !== b);
const directoryExclusions = new Map([
  ...['.100x', '.codex', '.agent-state', '.dsh'].map((name) => [name, 'agent-state']),
  ...['node_modules', 'bower_components', '.venv', 'venv'].map((name) => [name, 'dependencies']),
  ...['.cache', '.gradle', '.parcel-cache', '.pnpm-store', '.pytest_cache', '.ruff_cache',
    '.mypy_cache', '.turbo', '.vite', '__pycache__'].map((name) => [name, 'cache']),
  ...['.expo', '.next', '.nuxt', '.output', '.svelte-kit', 'build', 'coverage', 'deriveddata',
    'dist', 'out', 'target'].map((name) => [name, 'build-output']),
  ...['log', 'logs'].map((name) => [name, 'logs']),
]);

function hash(data) {
  return createHash('sha256').update(data).digest('hex');
}

function statIfPresent(path) {
  try {
    return lstatSync(path, statOptions);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function sameIdentity(before, after) {
  return before.dev === after.dev && before.ino === after.ino;
}

function sameVersion(before, after) {
  return sameIdentity(before, after) && before.mode === after.mode && before.size === after.size &&
    before.mtimeNs === after.mtimeNs && before.ctimeNs === after.ctimeNs;
}

function rootDirectory(input) {
  const absolute = resolve(input);
  const stat = lstatSync(absolute, statOptions);
  if (!stat.isDirectory()) throw new Error(`Expected a real directory at ${absolute}`);
  const path = realpathSync(absolute);
  if (!sameIdentity(stat, lstatSync(path, statOptions))) throw new Error(`Directory changed at ${path}`);
  return { path, stat };
}

function assertDirectory(directory) {
  if (directory.parent) {
    assertDirectory(directory.parent);
  } else if (realpathSync(directory.path) !== directory.path) {
    throw new Error(`Directory path changed at ${directory.path}`);
  }
  const actual = lstatSync(directory.path, statOptions);
  if (!actual.isDirectory() || !sameIdentity(actual, directory.stat)) {
    throw new Error(`Directory changed at ${directory.path}`);
  }
}

function assertVersion(entry, actual) {
  if (!sameVersion(entry.stat, actual)) throw new Error(`File or directory changed at ${entry.path}`);
}

function filesystemNames(directory) {
  assertDirectory(directory);
  const names = readdirSync(directory.path, { encoding: 'buffer' }).map((bytes) => {
    const name = bytes.toString('utf8');
    if (!Buffer.from(name).equals(bytes)) throw new Error(`Filename is not valid UTF-8 in ${directory.path}`);
    return name;
  });
  assertDirectory(directory);
  return names.sort(byName);
}

function childEntry(parent, name) {
  assertDirectory(parent);
  const path = join(parent.path, name);
  return { path, parent, stat: lstatSync(path, statOptions) };
}

function inside(root, path) {
  const rel = relative(root, path);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function hasAncestor(directory, ancestor) {
  let path = directory.path;
  for (;;) {
    if (sameIdentity(ancestor.stat, lstatSync(path, statOptions))) return true;
    const parent = dirname(path);
    if (parent === path) return false;
    path = parent;
  }
}

function validateRelativePath(path) {
  if (typeof path !== 'string' || path.includes('\0') ||
      path.split('/').some((name) => !name || name === '.' || name === '..' ||
        (sep === '\\' && /[\\:]/.test(name)))) {
    throw new Error('Invalid relative path');
  }
}

function exclusion(name, stat) {
  const normalized = name.toLowerCase();
  if (normalized === '.git') return 'git-metadata';
  if (stat.isSymbolicLink()) return 'symbolic-link';
  if (stat.isDirectory()) return directoryExclusions.get(normalized);
  if (!stat.isFile()) return 'special-file';
  if (normalized.endsWith('.log') || /\.log\.\d+$/.test(normalized)) return 'logs';
  if (['.ds_store', 'thumbs.db'].includes(normalized)) return 'os-metadata';
}

function sensitiveName(name) {
  const lower = name.toLowerCase();
  return (/^\.env(?:\.|$)/.test(lower) && !/\.(?:example|sample|template)$/.test(lower)) ||
    ['.netrc', '.npmrc', '.pypirc', '.git-credentials', 'id_rsa', 'id_ed25519', 'id_ecdsa'].includes(lower) ||
    /(?:credentials|secrets)(?:\.|$)/.test(lower) || /\.(?:pem|key|p12|pfx|keystore)$/.test(lower);
}

function scanProject(root) {
  const entries = [];
  const excluded = [];
  const suspicious = [];
  function scan(directory, prefix) {
    for (const name of filesystemNames(directory)) {
      const entry = childEntry(directory, name);
      entry.relative = prefix + name;
      validateRelativePath(entry.relative);
      entries.push(entry);
      const reason = exclusion(name, entry.stat);
      if (reason) excluded.push({ path: entry.relative, reason });
      if (entry.stat.isSymbolicLink() || reason === 'special-file') {
        suspicious.push({ path: entry.relative, reason: entry.stat.isSymbolicLink() ? 'symbolic-link' : reason });
      } else if (!reason && entry.stat.isFile() && sensitiveName(name)) {
        suspicious.push({ path: entry.relative, reason: 'possible-credential-material' });
      }
      if (!reason && entry.stat.isDirectory()) scan(entry, `${entry.relative}/`);
      entry.excluded = Boolean(reason);
    }
    assertVersion(directory, lstatSync(directory.path, statOptions));
  }
  scan(root, '');
  return { entries, excluded, suspicious };
}

function readRegular(entry, read) {
  assertDirectory(entry.parent);
  if (!entry.stat.isFile()) throw new Error(`Expected a regular file at ${entry.path}`);
  const fd = openSync(entry.path, readFlags);
  try {
    assertVersion(entry, fstatSync(fd, statOptions));
    assertDirectory(entry.parent);
    assertVersion(entry, lstatSync(entry.path, statOptions));
    const value = read(fd);
    assertVersion(entry, fstatSync(fd, statOptions));
    assertDirectory(entry.parent);
    assertVersion(entry, lstatSync(entry.path, statOptions));
    return value;
  } finally {
    closeSync(fd);
  }
}

function makeDirectory(parent, name) {
  assertDirectory(parent);
  const path = join(parent.path, name);
  mkdirSync(path, { mode: 0o700 });
  const directory = childEntry(parent, name);
  assertDirectory(directory);
  if ((directory.stat.mode & 0o077n) !== 0n) {
    rmdirSync(path);
    throw new Error(`Filesystem cannot create a private directory at ${path}`);
  }
  return directory;
}

function writeNewFile(parent, name, write) {
  assertDirectory(parent);
  const path = join(parent.path, name);
  const fd = openSync(path, writeFlags, 0o600);
  try {
    assertDirectory(parent);
    write(fd);
    fchmodSync(fd, 0o400);
    assertPrivate({ path, stat: fstatSync(fd, statOptions) });
  } finally {
    closeSync(fd);
  }
}

function setDirectoryMode(directory, mode) {
  assertDirectory(directory);
  const fd = openSync(directory.path, readFlags | (constants.O_DIRECTORY ?? 0));
  try {
    if (!sameIdentity(directory.stat, fstatSync(fd, statOptions))) {
      throw new Error(`Directory changed at ${directory.path}`);
    }
    fchmodSync(fd, mode);
    if (mode === 0o500) assertPrivate({ path: directory.path, stat: fstatSync(fd, statOptions) });
  } finally {
    closeSync(fd);
  }
}

function digestFile(entry, buffer, output, algorithm) {
  const digest = createHash('sha256');
  const gitDigest = algorithm && createHash(algorithm).update(`blob ${entry.stat.size}\0`);
  const expectedSize = Number(entry.stat.size);
  if (!Number.isSafeInteger(expectedSize)) throw new Error(`File is too large at ${entry.path}`);
  const size = readRegular(entry, (fd) => {
    let total = 0;
    while (total < expectedSize) {
      const count = readSync(fd, buffer, 0, Math.min(buffer.length, expectedSize - total), null);
      if (count === 0) break;
      const chunk = buffer.subarray(0, count);
      digest.update(chunk);
      gitDigest?.update(chunk);
      if (output !== undefined) {
        let written = 0;
        while (written < count) written += writeSync(output, chunk, written, count - written);
      }
      total += count;
    }
    return total;
  });
  if (size !== expectedSize) throw new Error(`File size changed at ${entry.path}`);
  return { sha256: digest.digest('hex'), gitBlob: gitDigest?.digest('hex'), size };
}

function gitFile(root, path) {
  let parent = root;
  const parts = path.split('/');
  for (const name of parts.slice(0, -1)) {
    if (!statIfPresent(join(parent.path, name))) return null;
    parent = childEntry(parent, name);
    assertDirectory(parent);
  }
  const name = parts.at(-1);
  assertDirectory(parent);
  if (!statIfPresent(join(parent.path, name))) return null;
  return readRegular(childEntry(parent, name), (fd) => readFileSync(fd));
}

function gitHead(root) {
  const head = gitFile(root, 'HEAD')?.toString('utf8').trim();
  if (!head) throw new Error('missing HEAD');
  const objectName = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/;
  if (objectName.test(head)) return { ref: null, commit: head };
  if (!head.startsWith('ref: refs/')) throw new Error('invalid HEAD');
  const ref = head.slice(5);
  validateRelativePath(ref);
  if (ref.includes('..') || [...ref].some((char) =>
    char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127 || '~^:?*[\\'.includes(char))) {
    throw new Error('invalid HEAD ref');
  }
  const loose = gitFile(root, ref)?.toString('utf8').trim();
  const packed = loose === undefined && gitFile(root, 'packed-refs')?.toString('utf8').split('\n')
    .find((line) => line.endsWith(` ${ref}`))?.split(' ')[0];
  const commit = loose ?? (packed || null);
  if (commit !== null && !objectName.test(commit)) throw new Error('invalid HEAD object name');
  return { ref, commit };
}

function parseGitIndex(index, head) {
  const formats = [['sha1', 20], ['sha256', 32]];
  if (!index) return { algorithm: head.commit?.length === 64 ? 'sha256' : 'sha1', entries: [] };
  const version = index.length >= 12 ? index.readUInt32BE(4) : 0;
  if (index.subarray(0, 4).toString() !== 'DIRC' || ![2, 3, 4].includes(version)) {
    throw new Error('unsupported index version');
  }
  const format = formats.find(([algorithm, bytes]) => {
    if (index.length < 12 + bytes || (head.commit && head.commit.length !== 2 * bytes)) return false;
    const checksum = index.subarray(-bytes);
    return createHash(algorithm).update(index.subarray(0, -bytes)).digest().equals(checksum);
  });
  if (!format) throw new Error('unsupported or invalid index checksum');
  const [algorithm, objectBytes] = format;
  const end = index.length - objectBytes;
  const count = index.readUInt32BE(8);
  const entries = [];
  let pos = 12;
  let previousPath = Buffer.alloc(0);
  for (let i = 0; i < count; i++) {
    const start = pos;
    const flagsPos = pos + 40 + objectBytes;
    if (flagsPos + 2 >= end) throw new Error('truncated index entry');
    const flags = index.readUInt16BE(flagsPos);
    const mode = index.readUInt32BE(pos + 24);
    const object = index.subarray(pos + 40, flagsPos).toString('hex');
    pos = flagsPos + 2 + ((flags & 0x4000) ? 2 : 0);
    let keep = 0;
    if (version === 4) {
      let trim = 0;
      let byte;
      do {
        if (pos >= end) throw new Error('truncated index path');
        byte = index[pos++];
        trim = trim * 128 + (byte & 0x7f) + (byte >> 7);
        if (trim > previousPath.length) throw new Error('invalid index path prefix');
      } while (byte & 0x80);
      keep = previousPath.length - trim;
    }
    const nul = index.indexOf(0, pos);
    if (nul < 0 || nul >= end) throw new Error('unterminated index path');
    const bytes = Buffer.concat([previousPath.subarray(0, keep), index.subarray(pos, nul)]);
    const path = bytes.toString('utf8');
    if (!Buffer.from(path).equals(bytes)) throw new Error('index path is not valid UTF-8');
    validateRelativePath(path);
    if (mode === 0o040000) throw new Error('sparse index');
    entries.push({ path, mode, object, stage: (flags >> 12) & 3 });
    previousPath = bytes;
    pos = version === 4 ? nul + 1 : start + 8 * Math.ceil((nul + 1 - start) / 8);
  }
  while (pos < end) {
    if (end - pos < 8) throw new Error('invalid index extension');
    if (!/^[A-Z]/.test(index.subarray(pos, pos + 4).toString('ascii'))) {
      throw new Error('unsupported required index extension');
    }
    pos += 8 + index.readUInt32BE(pos + 4);
  }
  if (pos !== end) throw new Error('invalid index length');
  return { algorithm, entries };
}

function gitState(project) {
  const path = join(project.path, '.git');
  const stat = statIfPresent(path);
  if (!stat) return { repository: false };
  if (!stat.isDirectory()) return { repository: true, reason: 'Git metadata uses an indirect directory' };
  const root = { path, stat, parent: project };
  try {
    const head = gitHead(root);
    const index = gitFile(root, 'index');
    return { repository: true, head, indexSha256: index ? hash(index) : null, ...parseGitIndex(index, head) };
  } catch (error) {
    return { repository: true, reason: `Git status unavailable (${error.message})` };
  }
}

function gitStatus(state, files, excluded) {
  if (!state.entries) return state;
  const { entries, algorithm, ...metadata } = state;
  const tracked = new Set(entries.map(({ path }) => path));
  const ignored = new Set(excluded.map(({ path }) => path));
  const working = new Map(files.map((file) => [file.path, file]));
  const modified = [];
  const deleted = [];
  const unmerged = new Set();
  for (const { path, object, mode, stage } of entries) {
    if (stage !== 0) {
      unmerged.add(path);
      continue;
    }
    if (mode === 0o160000) continue;
    const current = working.get(path);
    if (current) {
      const executable = (current.mode & 0o100) !== 0;
      if (object !== current.gitBlob || (mode & 0o170000) !== 0o100000 || executable !== ((mode & 0o100) !== 0)) {
        modified.push(path);
      }
      continue;
    }
    let candidate = path;
    while (candidate !== '.' && !ignored.has(candidate)) candidate = posix.dirname(candidate);
    if (!ignored.has(candidate)) deleted.push(path);
  }
  return {
    ...metadata,
    basis: 'raw-worktree-versus-index',
    modified: modified.sort(byName),
    deleted: deleted.sort(byName),
    untracked: files.filter(({ path }) => !tracked.has(path)).map(({ path }) => path),
    unmerged: [...unmerged].sort(byName),
  };
}

function fileOrder(a, b) {
  return byName(a.path, b.path);
}

function snapshotId(files) {
  return hash(JSON.stringify(files.map(({ path, sha256 }) => [path, sha256])));
}

export function takeSnapshot(projectPath, destinationPath) {
  if (process.platform === 'win32') throw new Error('Use an operator host with POSIX private permissions');
  const project = rootDirectory(projectPath);
  const requested = resolve(destinationPath);
  const destinationParent = rootDirectory(dirname(requested));
  const destination = join(destinationParent.path, basename(requested));
  if (inside(destination, project.path) || hasAncestor(destinationParent, project)) {
    throw new Error('Project and snapshot directories must not overlap');
  }
  const inventory = scanProject(project);
  const git = gitState(project);
  const snapshot = makeDirectory(destinationParent, basename(destination));
  const directories = [snapshot];
  try {
    const storage = makeDirectory(snapshot, 'files');
    directories.push(storage);
    const outputDirectories = new Map([[project.path, storage]]);
    const files = [];
    const buffer = Buffer.alloc(64 * 1024);
    for (const entry of inventory.entries) {
      if (entry.excluded) continue;
      const parent = outputDirectories.get(entry.parent.path);
      const name = basename(entry.path);
      if (entry.stat.isDirectory()) {
        const output = makeDirectory(parent, name);
        outputDirectories.set(entry.path, output);
        directories.push(output);
      } else {
        let digest;
        writeNewFile(parent, name, (fd) => {
          digest = digestFile(entry, buffer, fd, git.algorithm);
        });
        files.push({
          path: entry.relative,
          mode: Number(entry.stat.mode & 0o7777n),
          mtimeNs: entry.stat.mtimeNs.toString(),
          ...digest,
        });
      }
    }
    if (JSON.stringify(gitState(project)) !== JSON.stringify(git)) throw new Error('Git state changed during capture');
    const finalInventory = scanProject(project);
    if (inventory.entries.length !== finalInventory.entries.length || inventory.entries.some((entry, i) => {
      const current = finalInventory.entries[i];
      return entry.relative !== current.relative || !sameVersion(entry.stat, current.stat);
    })) throw new Error('Project files changed during capture');
    files.sort(fileOrder);
    const authoredFiles = files.map(({ gitBlob, ...file }) => file);
    const manifest = {
      version: 1,
      id: snapshotId(authoredFiles),
      timestamp: new Date().toISOString(),
      git: gitStatus(git, files, inventory.excluded),
      files: authoredFiles,
      excluded: inventory.excluded.sort(fileOrder),
      suspicious: inventory.suspicious.sort(fileOrder),
    };
    writeNewFile(snapshot, 'manifest.json', (fd) => writeFileSync(fd, `${JSON.stringify(manifest, null, 2)}\n`));
    for (const directory of [...directories].reverse()) setDirectoryMode(directory, 0o500);
    return manifest;
  } catch (error) {
    try {
      for (const directory of directories) setDirectoryMode(directory, 0o700);
      assertDirectory(snapshot);
      rmSync(snapshot.path, { recursive: true });
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError],
        `${error.message}. Partial snapshot cleanup failed (${cleanupError.message})`, { cause: cleanupError });
    }
    throw error;
  }
}

function assertPrivate(entry) {
  if ((entry.stat.mode & 0o277n) !== 0n) {
    throw new Error(`Snapshot must be private and read-only at ${entry.path}`);
  }
}

export function verifySnapshot(input) {
  const root = rootDirectory(input);
  assertPrivate(root);
  if (filesystemNames(root).join('/') !== 'files/manifest.json') throw new Error('Invalid snapshot layout');
  const manifestFile = childEntry(root, 'manifest.json');
  assertPrivate(manifestFile);
  const manifest = JSON.parse(readRegular(manifestFile, (fd) => readFileSync(fd, 'utf8')));
  if (manifest?.version !== 1 || !Array.isArray(manifest.files)) throw new Error('Invalid snapshot manifest');
  const expected = new Map();
  let prior = '';
  for (const file of manifest.files) {
    validateRelativePath(file?.path);
    if (file.path <= prior || !/^[a-f0-9]{64}$/.test(file.sha256) ||
        !Number.isSafeInteger(file.size) || file.size < 0) throw new Error('Invalid snapshot file record');
    expected.set(file.path, file);
    prior = file.path;
  }
  if (manifest.id !== snapshotId(manifest.files)) throw new Error('Snapshot ID does not match its manifest');
  const buffer = Buffer.alloc(64 * 1024);
  function verify(directory, prefix) {
    assertPrivate(directory);
    for (const name of filesystemNames(directory)) {
      const entry = childEntry(directory, name);
      const path = prefix + name;
      assertPrivate(entry);
      if (entry.stat.isDirectory()) {
        verify(entry, `${path}/`);
        continue;
      }
      const file = expected.get(path);
      if (!file) throw new Error(`Unexpected snapshot file at ${path}`);
      const { sha256, size } = digestFile(entry, buffer);
      if (sha256 !== file.sha256 || size !== file.size) throw new Error(`Snapshot file does not match its manifest at ${path}`);
      expected.delete(path);
    }
    assertVersion(directory, lstatSync(directory.path, statOptions));
  }
  verify(childEntry(root, 'files'), '');
  assertVersion(root, lstatSync(root.path, statOptions));
  assertVersion(manifestFile, lstatSync(manifestFile.path, statOptions));
  if (expected.size) throw new Error(`Snapshot file missing at ${expected.keys().next().value}`);
  return manifest;
}

export function compareSnapshots(beforeDirectory, afterDirectory) {
  const before = verifySnapshot(beforeDirectory);
  const after = verifySnapshot(afterDirectory);
  const oldFiles = new Map(before.files.map(({ path, sha256 }) => [path, sha256]));
  const newFiles = new Map(after.files.map(({ path, sha256 }) => [path, sha256]));
  const added = [...newFiles.keys()].filter((path) => !oldFiles.has(path));
  const removed = [...oldFiles.keys()].filter((path) => !newFiles.has(path));
  const modified = [...newFiles.keys()].filter((path) => oldFiles.has(path) && oldFiles.get(path) !== newFiles.get(path));
  return { before: before.id, after: after.id, changed: before.id !== after.id, added, removed, modified };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [command, first, second] = process.argv.slice(2);
    if (process.argv.length !== 5 || !['take', 'compare'].includes(command)) {
      throw new Error('Usage: snapshot.mjs take <project> <new-private-directory> or snapshot.mjs compare <first-snapshot-directory> <second-snapshot-directory>');
    }
    const result = command === 'take' ? takeSnapshot(first, second) : compareSnapshots(first, second);
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    process.stderr.write(`snapshot: ${error.message}\n`);
    process.exitCode = 1;
  }
}
