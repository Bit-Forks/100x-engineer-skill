import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CliError, plainMessage } from './errors.mjs';
import { MANIFEST, readManifest } from './install-record.mjs';
import { posix, REPO_ROOT } from './paths.mjs';

// `npx` unpacks a package into <npm cache>/_npx/<hash>/node_modules/<name> for one run. That folder is npm's private cache. `rm -rf ~/.npm`,
// a cleaner app or a fresh container removes it, and every link into it dangles. A clone and `npm install -g` are not there, and `pnpm dlx`
// runs the code from pnpm's own store, so those keep linking to where they are and `--copy` covers the other launchers.
const LAUNCHER_CACHE = /[\\/]_npx[\\/][^\\/]+[\\/]node_modules[\\/]/;
export const inLauncherCache = (root = REPO_ROOT) => LAUNCHER_CACHE.test(root);

// Where the copy lives: in the 100x home folder, which `X100_HOME` moves.
export const copyDir = (home) => path.join(home, 'pkg');

const SKIP = new Set(['.DS_Store', 'node_modules', '.git']);

const lstat = (p) => {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
};

function walk(root, rel, out) {
  if (!fs.statSync(path.join(root, rel)).isDirectory()) {
    out.push(rel);
    return;
  }
  for (const name of fs.readdirSync(path.join(root, rel)).sort()) if (!SKIP.has(name)) walk(root, path.join(rel, name), out);
}

// What npm would publish from this folder: package.json, the README, the LICENSE and each path of `files`. The same list is copied and hashed,
// so a copy from a clone is the package and not the clone's tests, benchmarks and pictures.
export function packageFiles(root) {
  const { files = [] } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const found = [];
  for (const entry of ['package.json', 'README.md', 'LICENSE', ...files]) if (fs.existsSync(path.join(root, entry))) walk(root, entry, found);
  return [...new Set(found)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function packageHash(root) {
  const hash = crypto.createHash('sha256');
  for (const rel of packageFiles(root)) hash.update(`${posix(rel)}\0`).update(fs.readFileSync(path.join(root, rel))).update('\0');
  return hash.digest('hex');
}

function sameFolder(a, b) {
  try {
    return fs.realpathSync.native(a) === fs.realpathSync.native(b);
  } catch {
    return false;
  }
}

// True when this code is the copy in that home folder, so there is nothing to copy and the install can run as it is.
export const runsFromCopy = (home, root = REPO_ROOT) => sameFolder(copyDir(home), root);

function sameFiles(a, b) {
  try {
    return packageHash(a) === packageHash(b);
  } catch {
    return false;
  }
}

const SWAP_PREFIX = 'pkg.swap-';
const SWAP_MARKER = '100x.swap';
const FIRST_COPY = '100x.first-install';
const discard = (dir) => fs.rmSync(dir, { recursive: true, force: true });

function markedSwap(stage, name) {
  const marker = path.join(stage, SWAP_MARKER);
  const state = lstat(marker);
  if (!state?.isFile() || state.size !== name.length) return false;
  try {
    return fs.readFileSync(marker, 'utf8') === name;
  } catch {
    return false;
  }
}

function copyIdentity(dir) {
  const stat = (file) => fs.lstatSync(file, { throwIfNoEntry: false, bigint: true });
  const root = stat(dir);
  if (!root?.isDirectory() || !stat(path.join(dir, 'bin'))?.isDirectory()) return null;
  const files = [stat(path.join(dir, 'package.json')), stat(path.join(dir, 'bin', '100x.mjs'))];
  if (!files.every((entry) => entry?.isFile())) return null;
  return [root.dev, root.ino, ...files.flatMap(({ dev, ino, size, mtimeNs }) => [dev, ino, size, mtimeNs])].join(':');
}

function pendingCopies(home) {
  const dir = copyDir(home);
  if (!lstat(dir)?.isDirectory()) return [];
  return fs.readdirSync(home, { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name.startsWith(SWAP_PREFIX))
    .map(({ name }) => path.join(home, name))
    .filter((stage) => lstat(path.join(stage, FIRST_COPY))?.isFile() && !lstat(path.join(stage, 'old')) && !lstat(path.join(stage, 'new')));
}

export const hasPendingCopy = (home) => pendingCopies(home).length > 0;

// After publishing the first copy, its swap is the ownership record until install.json exists.
// Promote it under the install lock, before copy recovery can remove the swap.
export function recoverFirstCopy(home) {
  const dir = copyDir(home);
  const stages = pendingCopies(home);
  if (!stages.length) return;
  const manifest = path.join(home, MANIFEST);
  const previous = readManifest(home);
  const recorded = previous?.package;
  if (lstat(manifest) && (!previous || (recorded !== undefined && recorded !== dir))) return;
  const proof = copyIdentity(dir);
  const stage = stages.find((candidate) => {
    const marker = path.join(candidate, FIRST_COPY);
    const state = lstat(candidate);
    if (!proof || !state?.isDirectory() || (process.platform !== 'win32' && state.mode & 0o077) ||
        !markedSwap(candidate, path.basename(candidate)) || fs.readdirSync(candidate).some((name) => name !== SWAP_MARKER && name !== FIRST_COPY)) return false;
    try {
      const record = JSON.parse(fs.readFileSync(marker, 'utf8'));
      return record?.version === 1 && record.repo === dir && record.package === dir && record.copyIdentity === proof &&
        Array.isArray(record.links) && !record.links.length && Array.isArray(record.files) && !record.files.length &&
        Array.isArray(record.dirs) && record.dirs.every((item) => item === home) && record.copies === undefined;
    } catch {
      return false;
    }
  });
  if (!stage) return;
  if (previous && !recorded) {
    // The clone still owns the links. Undo only the proven, unpublished
    // conversion so a retry can start from its intact install record.
    fs.renameSync(dir, path.join(stage, 'new'));
  } else if (!recorded) fs.linkSync(path.join(stage, FIRST_COPY), manifest);
  discard(stage);
}

// The install lock covers recovery. If publication stopped after moving the old copy, put it back before clearing the staging folder.
function recoverSwap(stage, name, dir) {
  if (!markedSwap(stage, name)) return;
  if (fs.readdirSync(stage).some((entry) => ![SWAP_MARKER, FIRST_COPY, 'old', 'new'].includes(entry))) return;
  const old = path.join(stage, 'old');
  const current = lstat(dir);
  const backup = lstat(old);
  const fresh = lstat(path.join(stage, 'new'));
  if ([current, backup, fresh].some((state) => state && !state.isDirectory())) return;
  if (current && backup && fresh) return;
  if (!current && backup) fs.renameSync(old, dir);
  discard(stage);
}

function is100xCopy(dir) {
  const manifest = path.join(dir, 'package.json');
  const bin = path.join(dir, 'bin');
  if (!lstat(manifest)?.isFile() || !lstat(bin)?.isDirectory() || !lstat(path.join(bin, '100x.mjs'))?.isFile()) return false;
  try {
    return JSON.parse(fs.readFileSync(manifest, 'utf8'))?.name === '100x-engineer-skill';
  } catch {
    return false;
  }
}

// Older installers used PID names with no marker. Only a paired swap of a recorded package can account for a missing `pkg`.
function recoverLegacy(home, dir, folders) {
  if (lstat(dir)) return;
  const recorded = readManifest(home)?.package;
  if (!recorded || path.resolve(recorded) !== path.resolve(dir)) return;
  let pair;
  for (const name of folders) {
    const pid = /^pkg\.old-([1-9]\d*)$/.exec(name)?.[1];
    if (!pid) continue;
    const old = path.join(home, name);
    const fresh = `${dir}.new-${pid}`;
    if (!lstat(old)?.isDirectory() || !lstat(fresh)?.isDirectory() || !is100xCopy(old)) continue;
    if (pair) return;
    pair = { old, fresh };
  }
  if (!pair) return;
  fs.renameSync(pair.old, dir);
  discard(pair.fresh);
}

function recover(home, dir) {
  const folders = fs.readdirSync(home, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  for (const name of folders) if (name.startsWith(SWAP_PREFIX)) recoverSwap(path.join(home, name), name, dir);
  recoverLegacy(home, dir, folders);
}

// The hash folder of npm's cache says nothing to the person reading the line, so it is not printed.
const named = (from) => (inLauncherCache(from) ? "the package in npm's npx cache" : from);

// Where the 100x home folder is meant to be must not be a file.
function assertHome(home) {
  if (lstat(home) && !fs.statSync(home).isDirectory()) throw new CliError(`${home} is a file, so the 100x home folder cannot be made there. Move it aside, or name another folder with --home.`);
}

const failure = (dir, error) => new CliError(`could not copy the package to ${dir}: ${plainMessage(error).replace(/\.?$/, '.')} The install that was there is untouched.`);

// Copies the package into <home>/pkg, as a new folder that is swapped in so `pkg` is the old package or the new one and never half of either.
// Returns the event to show and the folders this made, which the install record keeps so that uninstall gives them back.
export function copyPackage({ home, from = REPO_ROOT, dryRun = false, made: madeBefore = [], deferCommit = false }) {
  const dir = copyDir(home);
  const event = (status, detail) => ({ kind: 'copy', status, path: dir, detail });
  assertHome(home);
  if (!dryRun && fs.existsSync(home)) recover(home, dir);
  const state = lstat(dir);
  if (state?.isSymbolicLink()) throw new CliError(`${dir} is a symbolic link, so the package would be copied through it. Remove the link and run again.`);
  if (state && !state.isDirectory()) throw new CliError(`${dir} is a file, so the package cannot be copied there. Move it aside and run again.`);
  if (state && sameFolder(dir, from)) return { event: event('unchanged', 'this is the copy that is running'), made: madeBefore };
  if (state && sameFiles(dir, from)) return { event: event('unchanged', `the same files as ${named(from)}`), made: madeBefore };
  if (dryRun) return { event: event(state ? 'would update' : 'would create', `a copy of ${named(from)}, so the links do not depend on it`), made: [] };

  const made = [...madeBefore];
  if (!fs.existsSync(home)) {
    fs.mkdirSync(home, { recursive: true });
    made.push(home);
  }
  const replacing = Boolean(state);
  let stage;
  let fresh;
  let old;
  let backedUp = false;
  try {
    stage = fs.mkdtempSync(path.join(home, SWAP_PREFIX));
    fresh = path.join(stage, 'new');
    old = path.join(stage, 'old');
    fs.writeFileSync(path.join(stage, SWAP_MARKER), path.basename(stage), { flag: 'wx' });
    fs.mkdirSync(fresh);
    for (const rel of packageFiles(from)) {
      fs.mkdirSync(path.dirname(path.join(fresh, rel)), { recursive: true });
      fs.copyFileSync(path.join(from, rel), path.join(fresh, rel));
    }
    if (deferCommit && !replacing && !readManifest(home)?.package) {
      const record = { version: 1, repo: dir, package: dir, links: [], files: [], dirs: made, installedAt: new Date().toISOString(), copyIdentity: copyIdentity(fresh) };
      fs.writeFileSync(path.join(stage, FIRST_COPY), `${JSON.stringify(record)}\n`, { flag: 'wx', mode: 0o600, flush: true });
    }
    if (replacing) {
      fs.renameSync(dir, old);
      backedUp = true;
    }
    try {
      fs.renameSync(fresh, dir);
    } catch (error) {
      if (backedUp) {
        fs.renameSync(old, dir);
        backedUp = false;
      }
      throw error;
    }
  } catch (error) {
    if (backedUp) throw new CliError(`could not restore the package to ${dir}: ${plainMessage(error).replace(/\.?$/, '.')} The previous package is in ${old}.`);
    if (stage) discard(stage);
    throw failure(dir, error);
  }
  const settle = (commit) => {
    if (!commit) {
      fs.renameSync(dir, fresh);
      if (replacing) {
        try {
          fs.renameSync(old, dir);
        } catch (error) {
          fs.renameSync(fresh, dir);
          throw error;
        }
      }
    }
    discard(stage);
  };
  if (!deferCommit) settle(true);
  return { event: event(replacing ? 'updated' : 'created', `a copy of ${named(from)}, so the links do not depend on it`), made, ...(deferCommit ? { settle } : {}) };
}

const LOCK = 'install.lock';
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Who holds the lock, and whether that is over: its process is gone, or it never wrote its number and has been there for ten seconds.
// Only a missing number says that the holder has not written it yet. A number that cannot be read says nothing, so that lock is waited for and not taken.
function holder(lock) {
  let pid = null;
  let unreadable;
  let empty = false;
  try {
    const value = fs.readFileSync(path.join(lock, 'pid'), 'utf8');
    empty = value.length === 0;
    pid = Number.parseInt(value, 10) || null;
    unreadable = !empty && !pid;
  } catch (error) {
    // ENOENT: made a moment ago and not written yet, or left by a crash before it was
    unreadable = error.code !== 'ENOENT';
  }
  // Creating a recovery claim changes the directory timestamp. An empty
  // owner file has its own timestamp, unchanged by other waiters.
  const source = empty ? path.join(lock, 'pid') : lock;
  const age = Date.now() - (lstat(source)?.mtimeMs ?? Date.now());
  return { pid, empty, stale: pid ? !alive(pid) : !unreadable && age > 10_000 };
}

// A claim lives inside the exact lock we inspected. If that directory is
// replaced, the destination of the rename disappears with it. Never rename
// the shared lock itself or recursively delete a successor's directory.
function removeClaim(dir) {
  if (!lstat(dir)?.isDirectory()) return;
  fs.rmSync(path.join(dir, 'pid'), { force: true });
  removeEmpty(dir);
}

function reclaim(lock, owner) {
  try {
    if (!lstat(lock)?.isDirectory()) return false;
    if (owner.pid || owner.empty) {
      const claim = path.join(lock, `reclaim-${process.pid}-${crypto.randomUUID()}`);
      fs.mkdirSync(claim);
      try {
        const current = holder(lock);
        if (!current.stale || current.pid !== owner.pid || current.empty !== owner.empty) return false;
        fs.renameSync(path.join(lock, 'pid'), path.join(claim, 'pid'));
      } finally {
        removeClaim(claim);
      }
    }
    // A publisher or reclaimer can itself crash while holding a claim.
    for (const entry of fs.readdirSync(lock)) {
      const match = /^(?:publish|reclaim)-([1-9]\d*)-[a-f0-9-]{36}$/.exec(entry);
      if (match && !alive(Number(match[1]))) removeClaim(path.join(lock, entry));
    }
    fs.rmdirSync(lock);
    return true;
  } catch {
    // Another waiter may have removed it, or a new owner has filled it.
    return false;
  }
}

function removeEmpty(dir) {
  try {
    fs.rmdirSync(dir);
  } catch {
    // A competing installer or the owner's files can still occupy it.
  }
}

export function lockInstall(home, { waitMs = 120_000 } = {}) {
  assertHome(home);
  const made = [];
  const lock = path.join(home, LOCK);
  const pidFile = path.join(lock, 'pid');
  const started = Date.now();
  let said = false;
  for (;;) {
    try {
      // Uninstall can remove an empty home while we wait.
      if (!fs.existsSync(home)) {
        const created = fs.mkdirSync(home, { recursive: true });
        if (created && !made.includes(home)) made.push(home);
      }
      fs.mkdirSync(lock);
      // Never expose an empty pid to another waiter. A paused writer
      // pins this directory with its own claim until publication finishes.
      const claim = path.join(lock, `publish-${process.pid}-${crypto.randomUUID()}`);
      const staged = path.join(claim, 'pid');
      try {
        fs.mkdirSync(claim);
        try {
          const fd = fs.openSync(staged, 'wx');
          try {
            fs.writeFileSync(fd, String(process.pid));
          } finally {
            fs.closeSync(fd);
          }
          fs.linkSync(staged, pidFile);
        } finally {
          removeClaim(claim);
        }
      } catch (error) {
        removeEmpty(lock);
        throw error;
      }
      return {
        made,
        path: lock,
        release: () => {
          fs.unlinkSync(pidFile);
          removeEmpty(lock);
          made.forEach(removeEmpty);
        },
      };
    } catch (error) {
      if (error.code === 'ENOENT' && Date.now() - started < waitMs) continue;
      if (error.code !== 'EEXIST') {
        made.forEach(removeEmpty);
        throw new CliError(`could not start the install in ${home}: ${plainMessage(error).replace(/\.?$/, '.')} Nothing was changed. Name another folder with --home.`);
      }
    }
    const owner = holder(lock);
    if (owner.stale && reclaim(lock, owner)) continue;
    if (Date.now() - started > waitMs) throw new CliError(`another 100x install has held ${lock} for ${Math.round(waitMs / 1000)} seconds (process ${owner.pid ?? 'unknown'}). If none is running, remove that folder and run again.`);
    if (!said) {
      console.error(`Another 100x install is running${owner.pid ? ` (process ${owner.pid})` : ''}. Waiting for it to finish.`);
      said = true;
    }
    sleep(200);
  }
}

// Uninstall takes the copy away when this install made it. The record is a file the owner can edit, so it is only believed for the one path this makes.
export function removeCopy({ recorded, home, dryRun = false }) {
  const dir = copyDir(home);
  const event = (status, detail = '') => ({ kind: 'copy', status, path: recorded, detail });
  if (path.resolve(recorded) !== path.resolve(dir)) return event('kept', `the record names it, but this install only makes ${dir}`);
  // A stopped replacement may have moved the recorded package into
  // its marked swap. Recover it before uninstall drops the manifest.
  if (!dryRun && lstat(home)?.isDirectory()) recover(home, dir);
  const state = lstat(dir);
  if (!state) return event('gone');
  if (state.isSymbolicLink() || !state.isDirectory()) return event('kept', 'is not a folder this install made');
  if (!dryRun) fs.rmSync(dir, { recursive: true, force: true });
  return event(dryRun ? 'would remove' : 'removed');
}
