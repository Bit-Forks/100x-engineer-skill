import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APPS, appsHere as tableAppsHere, canonical as tableId, ownDir } from './apps.mjs';
import { vendorDir } from './companions.mjs';
import { repoSkills } from './doctor.mjs';
import { CliError, plainMessage } from './errors.mjs';
import { launcherState, launcherText, makeLink, usesLauncher } from './links.mjs';
import { globalDir, REPO_ROOT, skillsDir } from './paths.mjs';
import { isWindows } from './proc.mjs';
import { skillHash } from './skill-hash.mjs';
import { MANIFEST, pathDirs, pathPrograms, programTargets, readManifest, staleLinks } from './install-record.mjs';
import { copyDir, hasPendingCopy, inLauncherCache, lockInstall, recoverFirstCopy, removeCopy } from './package-copy.mjs';

export const UNSLOP_SKILLS = ['unslop-text'];

// The app table lives in lib/apps.mjs, one row per harness. These four names are the shape earlier versions of this file
// exported, and the doctor, the closing lines and the tests still read them, so they are derived here and not copied: a
// second copy of the folder table is how the installer and the documentation drift apart.
export const APP_SKILL_DIRS = Object.fromEntries(Object.entries(APPS).filter(([, app]) => app.own).map(([id, app]) => [id, app.own]));
export const APP_NAMES = Object.fromEntries(Object.entries(APPS).map(([id, app]) => [id, app.name]));
export const READS_AGENTS_SKILLS = new Set(Object.keys(APPS).filter((id) => APPS[id].agents));
export const appsHere = (home = os.homedir()) => tableAppsHere(home);

// The folder a repo copy goes into. One name, used by the copy, the record and the page that teaches it.
export const PROJECT_SKILLS = ['.agents', 'skills'];
export const projectSkillsDir = (dir = process.cwd()) => path.join(path.resolve(dir), ...PROJECT_SKILLS);
// The folder an app reads inside a repository, when it is not the shared one. `--project-apps` copies into these, because a
// Claude Code session opened on a checkout reads .claude/skills and never the home folder.
export const inRepoDir = (id, dir = process.cwd()) => {
  const repo = APPS[id]?.inRepo;
  return repo ? path.join(path.resolve(dir), ...repo) : null;
};
// The apps whose repository folder is not .agents/skills, which is every app a plain --project would miss.
export const inRepoElsewhere = () => Object.keys(APPS).filter((id) => APPS[id].inRepo && APPS[id].inRepo.join('/') !== PROJECT_SKILLS.join('/'));

// Windows paths differ by case and by a closing backslash that a junction keeps, and both name the same folder.
const sameFolderPath = (a, b) => (isWindows ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b));

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
// The real path, and for a folder that is not there yet the real path of its nearest folder that is, so a plan names what the install will make.
const canonical = (p) => {
  if (fs.existsSync(p)) return fs.realpathSync.native(p);
  const parent = path.dirname(path.resolve(p));
  return parent === path.resolve(p) ? parent : path.join(canonical(parent), path.basename(p));
};
// What is at a recorded path: its stat, null when nothing is (missing, or a file stands above it), and undefined when it
// cannot be read (permissions), which is not the same as gone and must not drop a record.
const probe = (p) => {
  try {
    return fs.lstatSync(p);
  } catch (error) {
    return error.code === 'ENOENT' || error.code === 'ENOTDIR' ? null : undefined;
  }
};
const lstat = (p) => {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
};

// `view` is where the files of `target` can be read now. They are the same place, except in a dry run before the copy exists.
// Every entry under a copy, nothing skipped: a metadata.json, a .git folder or a link someone added is an edit, and an edited copy is kept.
// Links are hashed by where they point, so a broken or looping one is counted rather than followed.
export function copyHash(dir) {
  const hash = crypto.createHash('sha256');
  const walk = (at, rel) => {
    for (const name of fs.readdirSync(at).sort()) {
      const full = path.join(at, name);
      const key = rel ? rel + '/' + name : name;
      const stat = fs.lstatSync(full);
      if (stat.isSymbolicLink()) hash.update('link\0' + key + '\0' + fs.readlinkSync(full) + '\0');
      else if (stat.isDirectory()) {
        hash.update('dir\0' + key + '\0');
        walk(full, key);
      } else if (stat.isFile()) {
        hash.update('file\0' + key + '\0' + stat.size + '\0');
        hash.update(fs.readFileSync(full));
      } else {
        // A pipe, socket or device is counted by its kind, never read: opening a pipe with no writer would hang.
        hash.update('other\0' + key + '\0' + stat.mode + '\0');
      }
    }
  };
  walk(dir, '');
  return 'sha256:' + hash.digest('hex');
}

export function linkStatus(linkPath, target, view = target) {
  // On Windows the 100x program is a launcher file, not a link, because only an .exe, .cmd or script is run by its name.
  if (usesLauncher(target)) return launcherState(linkPath, target);
  const stat = lstat(linkPath);
  if (!stat) return { state: 'missing' };
  if (!stat.isSymbolicLink()) {
    // `npx skills add` (skills.sh) installs a skill as a copy of its folder. That is an install, not something in the way.
    if (stat.isDirectory() && fs.existsSync(path.join(linkPath, 'SKILL.md')) && fs.existsSync(path.join(view, 'SKILL.md'))) return { state: 'copy', same: skillHash(linkPath) === skillHash(view) };
    return { state: 'blocked', current: stat.isDirectory() ? 'a real folder' : 'a real file' };
  }
  const current = fs.readlinkSync(linkPath);
  const resolved = path.resolve(path.dirname(linkPath), current);
  const same = canonical(linkPath) === canonical(target) || sameFolderPath(resolved, target);
  return { state: same ? 'ok' : 'elsewhere', current: resolved };
}

// Every id in the table, every folder given with --also-dir, and the shared folder. An app the table does not know is still
// reachable by naming its folder, and an id it does not know is refused with the ids that work.
function resolveAlso(also, home) {
  const targets = new Map();
  for (const spelled of also) {
    const app = tableId(spelled.trim().toLowerCase());
    if (app === 'all') {
      for (const id of tableAppsHere(home)) if (!targets.has(id)) targets.set(id, false);
      continue;
    }
    if (!Object.hasOwn(APPS, app)) throw new CliError(`Unknown app "${app}". Name one of the ${Object.keys(APPS).length} apps in docs/harnesses.md (such as ${Object.keys(APPS).slice(0, 4).join(', ')}), pass --also all for every app whose folder is here, or name the folder itself with --also-dir.`);
    if (!APPS[app].own) throw new CliError(`"${app}" has no skills folder of its own; it reads ~/.agents/skills, which every install writes. Nothing to add with --also.`);
    targets.set(app, true);
  }
  return [...targets].map(([app, required]) => ({ dir: ownDir(app, home), app, required }));
}

// The apps whose repository folder a --project copy also fills. Any app with a folder inside a repo is allowed, whether or not
// it has a home folder of its own, because eve and promptscript are project-only.
function resolveProjectApps(ids) {
  const out = [];
  const list = (ids ?? []).includes('all') ? inRepoElsewhere() : ids ?? [];
  for (const spelled of list) {
    const app = tableId(String(spelled).trim().toLowerCase());
    if (!Object.hasOwn(APPS, app)) throw new CliError(`Unknown app "${app}". Name one of the ${Object.keys(APPS).length} apps in docs/harnesses.md, or use --also-dir.`);
    if (!APPS[app].inRepo) throw new CliError(`"${app}" names no folder inside a repository, so --project-apps cannot copy into it. Use --also-dir for a folder it reads.`);
    out.push(app);
  }
  return out;
}

function resolveOptions(options) {
  const repo = canonical(options.repo ?? REPO_ROOT);
  const home = path.resolve(options.home ?? globalDir());
  // Where the agent apps keep their folders. It is the user's home in every real run, and a test's sandbox home when the
  // command is given one, so a check never writes into the machine that runs it.
  const appHome = path.resolve(options.appHome ?? os.homedir());
  // --project-apps without --project still means the current repository, because a folder inside a checkout is only useful there.
  const wanted = options.project === undefined || options.project === false ? (options.projectApps?.length ? true : false) : options.project;
  const project = wanted === false ? null : path.resolve(wanted === true ? process.cwd() : wanted);
  // A path to a file where a folder was meant is a mistake a person makes with a shell completion. Say so in words
  // instead of letting mkdir fail on it after part of the install is already written.
  if (project && fs.existsSync(project) && !fs.statSync(project).isDirectory()) {
    throw new CliError(`--project ${project} is a file, not a folder. Name the checkout to copy the skills into.`);
  }
  return {
    repo,
    // Where to read the package's files while making the plan, when the folder the links will point at is not there yet (a dry run of a copy).
    from: options.from ? canonical(options.from) : repo,
    env: options.env ?? process.env,
    madeDirs: options.madeDirs ?? [],
    ownsCopy: options.ownsCopy,
    copying: options.copying,
    home,
    appHome,
    skills: path.resolve(options.skills ?? skillsDir()),
    also: resolveAlso(options.also ?? [], appHome),
    alsoDirs: (options.alsoDirs ?? []).map((dir) => path.resolve(dir)),
    project,
    projectApps: resolveProjectApps(options.projectApps),
    binDir: options.binDir === false ? null : path.resolve(options.binDir ?? path.join(appHome, '.local', 'bin')),
    unslop: options.unslop === false ? null : { 'unslop-text': options.unslopText },
    force: Boolean(options.force),
    dryRun: Boolean(options.dryRun),
  };
}

const location = (file) => {
  const resolved = path.join(canonical(path.dirname(file)), path.basename(file));
  return isWindows ? resolved.toLowerCase() : resolved;
};
const programName = (file) => isWindows ? /^100x(?:\.cmd)?$/i.test(path.basename(file)) : path.basename(file) === '100x';
const npmPackage = (repo) => path.basename(repo) === '100x-engineer-skill' && path.basename(path.dirname(repo)) === 'node_modules' && !inLauncherCache(repo);
const linkTarget = (file) => lstat(file)?.isSymbolicLink() ? path.resolve(path.dirname(file), fs.readlinkSync(file)) : null;

function existingFolder(dir) {
  for (let at = dir; ; at = path.dirname(at)) {
    const stat = probe(at);
    if (stat === undefined) throw new CliError(`cannot inspect ${at}. Check its permissions`);
    if (!stat) {
      if (path.dirname(at) === at) throw new CliError(`cannot reach ${at}`);
      continue;
    }
    if (stat.isDirectory() || (stat.isSymbolicLink() && fs.statSync(at, { throwIfNoEntry: false })?.isDirectory())) return at;
    const reason = stat.isSymbolicLink() ? 'is a symlink that does not reach a folder' : 'is a file';
    throw new CliError(`${at === dir ? '' : at + ' '}${reason}, so the skills cannot be linked or copied into it. Move it aside and run again`);
  }
}

function sameEntry(a, b) {
  if (a === null || b === null) return a === b;
  return Boolean(a && b) && a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mode === b.mode && a.mtimeMs === b.mtimeMs;
}

const pendingPath = (home) => path.join(home, 'install.pending');
export const hasPendingInstall = (home) => probe(pendingPath(home)) !== null;

// Renames preserve this identity. A directory can gain and lose children while the install runs.
function identity(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false, bigint: true });
  if (!stat) return null;
  return stat.isDirectory() ? `${stat.dev}:${stat.ino}:dir` : `${stat.dev}:${stat.ino}:${stat.mode}:${stat.size}:${stat.mtimeNs}`;
}

const stageMarker = (file, temp) => JSON.stringify([file, identity(temp)]);

function recoverStage({ file, temp, ready }, committed) {
  const stage = probe(temp);
  if (stage === null) return;
  const marker = path.join(temp, 'target');
  const review = () => new CliError(`Review the contents of ${temp} before retrying the interrupted install`);
  if (!stage?.isDirectory() || (!isWindows && stage.mode & 0o077) ||
      !sameFolderPath(fs.realpathSync.native(path.dirname(file)), path.dirname(file))) throw review();
  const members = fs.readdirSync(temp);
  if (!members.length && (committed || !ready || identity(file) === ready.before)) {
    fs.rmdirSync(temp);
    return;
  }
  if (!probe(marker)?.isFile() || members.some((name) => !['target', 'old', 'new'].includes(name))) {
    throw review();
  }
  const mark = fs.readFileSync(marker, 'utf8');
  if (mark !== stageMarker(file, temp) && mark !== file) throw review();
  const old = path.join(temp, 'old');
  const fresh = path.join(temp, 'new');
  const saved = identity(old);
  const staged = identity(fresh);
  // Before the ready entry, nothing has been moved out of the destination. Only the private build output can exist.
  if (!ready && (saved !== null || committed)) throw review();
  if (ready && ((saved !== null && saved !== ready.before) || (staged !== null && staged !== ready.after) ||
      (staged !== null && ready.directory && fs.readdirSync(fresh).length) ||
      (staged !== null && ready.hash && copyHash(fresh) !== ready.hash))) {
    throw review();
  }
  if (!committed && ready) {
    const current = identity(file);
    const changed = () => new CliError(`${file} changed after the interrupted install. Review it and the backup in ${temp} before retrying`);
    if (current !== ready.before) {
      if (saved !== ready.before || (current !== null && current !== ready.after)) throw changed();
      if (current !== null) {
        if (probe(fresh) !== null || (ready.directory && fs.readdirSync(file).length) ||
            (ready.hash && copyHash(file) !== ready.hash)) throw changed();
        fs.renameSync(file, fresh);
      }
      if (saved !== null) fs.renameSync(old, file);
    } else if (saved !== null) throw changed();
  }
  fs.rmSync(old, { recursive: true, force: true });
  fs.rmSync(fresh, { recursive: true, force: true });
  fs.unlinkSync(marker);
  fs.rmdirSync(temp);
}

// A terminated process leaves the record and its staging folders. The install lock covers recovery and a retry.
export function recoverInstall(home, { keepPackage = true } = {}) {
  const record = pendingPath(home);
  const stat = probe(record);
  if (stat === null) return [];
  const review = () => new CliError(`Review ${record} before retrying the interrupted install`);
  if (!stat?.isFile() || (!isWindows && stat.mode & 0o077)) throw review();
  const lines = fs.readFileSync(record, 'utf8').split('\n');
  lines.pop(); // A partial final line could only have been written before its edit.
  if (!lines.length) {
    fs.unlinkSync(record);
    return [];
  }
  let journal;
  try {
    journal = lines.map((line) => JSON.parse(line));
  } catch {
    throw review();
  }
  const [header, ...steps] = journal;
  if (header?.version !== 1 || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(header.id) || !Array.isArray(header.madeDirs) ||
      header.madeDirs.some((dir) => dir !== home)) throw review();
  const stages = [];
  for (const step of steps) {
    if (step?.kind === 'stage' && typeof step.file === 'string' && path.isAbsolute(step.file) && path.normalize(step.file) === step.file) {
      stages.push({ file: step.file, temp: path.join(path.dirname(step.file), `.100x.install-${header.id}-${stages.length}`) });
    } else if (step?.kind === 'ready' && stages.length && !stages.at(-1).ready &&
               [step.before, step.after].every((identity) => identity === null || typeof identity === 'string')) stages.at(-1).ready = step;
    else if (step?.kind !== 'commit' || step !== steps.at(-1)) throw review();
  }
  const committed = steps.at(-1)?.kind === 'commit';
  for (const stage of stages.reverse()) recoverStage(stage, committed);
  const pkg = copyDir(home);
  if (!committed && keepPackage && header.package && identity(pkg) === header.package) {
    const previous = readManifest(home);
    const file = path.join(home, MANIFEST);
    if (!previous?.package) {
      if (probe(file) !== null && !previous) throw review();
      const info = { version: 1, repo: pkg, installedAt: header.started, ...previous, package: pkg, dirs: [...new Set([...(previous?.dirs ?? []), ...header.madeDirs])] };
      const temp = path.join(home, `.100x.install-${header.id}-manifest`);
      const contents = `${JSON.stringify(info, null, 2)}\n`;
      if (probe(temp) === null) fs.writeFileSync(temp, contents, { flag: 'wx', mode: 0o600 });
      else if (!probe(temp)?.isFile() || fs.readFileSync(temp, 'utf8') !== contents) throw new CliError(`Review ${temp} before retrying the interrupted install`);
      fs.renameSync(temp, file);
    }
  }
  fs.unlinkSync(record);
  return header.madeDirs;
}

function applyEdits(edits, events, o) {
  if (!edits.length) return true;
  const record = pendingPath(o.home);
  const id = crypto.randomUUID();
  let descriptor;
  let createdHome = false;
  let count = 0;
  let current = edits[0];
  const log = (entry) => {
    fs.writeFileSync(descriptor, `${JSON.stringify(entry)}\n`);
    if (entry.kind !== 'commit') fs.fsyncSync(descriptor);
  };
  const mkdir = (dir) => {
    if (fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return;
    mkdir(path.dirname(dir));
    publish(dir, null, (fresh) => fs.mkdirSync(fresh), true);
  };
  // Stage each replacement beside its destination and record both entries before the first rename.
  const publish = (file, before, build, directory = false) => {
    file = path.join(fs.realpathSync.native(path.dirname(file)), path.basename(file));
    const temp = path.join(path.dirname(file), `.100x.install-${id}-${count++}`);
    const fresh = path.join(temp, 'new');
    const old = path.join(temp, 'old');
    log({ kind: 'stage', file });
    fs.mkdirSync(temp, { mode: 0o700 });
    try {
      fs.writeFileSync(path.join(temp, 'target'), stageMarker(file, temp), { flag: 'wx', mode: 0o600 });
      const hash = build?.(fresh);
      if (!sameEntry(probe(file), before)) throw new CliError(`the destination changed during install. Run again with --dry-run`);
      log({ kind: 'ready', before: identity(file), after: identity(fresh), directory, ...(typeof hash === 'string' ? { hash } : {}) });
    } catch (error) {
      fs.rmSync(temp, { recursive: true });
      throw error;
    }
    if (before) fs.renameSync(file, old);
    if (build) fs.renameSync(fresh, file);
  };

  try {
    if (probe(o.home) === null) {
      fs.mkdirSync(o.home, { recursive: true });
      createdHome = true;
    }
    descriptor = fs.openSync(record, 'wx', 0o600);
    log({ version: 1, id, started: new Date().toISOString(), madeDirs: createdHome ? [o.home] : o.madeDirs, package: o.ownsCopy ? identity(copyDir(o.home)) : null });
    for (current of edits) current.run({ mkdir, publish });
    log({ kind: 'commit' });
  } catch (error) {
    events.push({ kind: current.event.kind, status: 'failed', path: current.event.path, detail: plainMessage(error) });
    try {
      if (descriptor !== undefined) {
        fs.closeSync(descriptor);
        recoverInstall(o.home, { keepPackage: false });
      }
      if (createdHome) fs.rmdirSync(o.home);
    } catch (failure) {
      events.push({ kind: 'install', status: 'rollback error', path: failure.path ?? current.event.path, detail: plainMessage(failure) });
    }
    return false;
  }
  fs.closeSync(descriptor);
  for (const { event, status } of edits) event.status = status;
  try {
    recoverInstall(o.home);
  } catch (error) {
    events.push({ kind: 'install', status: 'cleanup error', path: error.path ?? current.event.path, detail: plainMessage(error) });
  }
  return true;
}

export function install(options = {}) {
  const o = resolveOptions(options);
  const manifestFile = path.join(o.home, MANIFEST);
  const recordState = probe(manifestFile);
  const previous = readManifest(o.home);
  const events = [];
  const result = { ok: false, applied: false, blocked: true, dryRun: o.dryRun, home: o.home, skills: o.skills, repo: o.repo, appHome: o.appHome, project: o.project, also: [], projectApps: o.projectApps, events };
  if (!o.dryRun && options.madeDirs === undefined && (hasPendingInstall(o.home) || hasPendingCopy(o.home))) {
    const lock = lockInstall(o.home);
    try {
      const madeDirs = [...lock.made, ...recoverInstall(o.home)];
      recoverFirstCopy(o.home);
      return install({ ...options, madeDirs });
    } finally {
      lock.release();
    }
  }
  if (hasPendingInstall(o.home)) {
    events.push({ kind: 'install', status: 'blocked', path: pendingPath(o.home), detail: 'has an interrupted install. Run the install again without --dry-run to recover it' });
    return result;
  }
  if (recordState !== null && !previous) {
    events.push({ kind: 'manifest', status: 'blocked', path: manifestFile, detail: recordState?.isSymbolicLink() ? 'is a symlink. Review its target and move the link aside' : 'cannot be read as an install record. Review it and move it aside before trying again' });
    return result;
  }
  const manifest = { version: 1, repo: o.repo, installedAt: previous?.installedAt ?? new Date().toISOString(), links: [], files: [], dirs: [...new Set([...(previous?.dirs ?? []), ...o.madeDirs])], copies: [] };
  // The copy of the package that npx or --copy made, kept in the record so that uninstall takes it away. A later install from somewhere else keeps the record.
  const copyPath = copyDir(o.home);
  const copied = o.ownsCopy ? copyPath : previous?.package;
  if (copied) manifest.package = copied;
  const edits = [];
  const planned = new Map();
  const checkedLinks = new Set();
  const priorLinks = new Map((previous?.links ?? []).map((link) => [location(link.path), link]));
  const foreign = new Map();
  for (const home of new Set([path.join(o.appHome, '.100x'), path.resolve(globalDir())])) {
    if (sameFolderPath(canonical(home), canonical(o.home))) continue;
    for (const link of readManifest(home)?.links ?? []) {
      if (linkStatus(link.path, link.target).state === 'ok') foreign.set(location(link.path), home);
    }
  }
  let ok = true;

  const note = (kind, status, target, detail = '') => {
    const event = { kind, status, path: target, detail };
    events.push(event);
    return event;
  };
  const fail = (kind, status, target, detail, required = true) => {
    note(kind, status, target, detail);
    if (required) ok = false;
    return false;
  };
  const edit = (kind, status, actual, target, detail, run) => {
    const event = note(kind, status, target, detail);
    edits.push({ event, status: actual, run: (effects) => run(effects, event) });
  };
  const writable = (dir, kind, file, required) => {
    try {
      const parent = existingFolder(dir);
      fs.accessSync(parent, fs.constants.W_OK | fs.constants.X_OK);
      return true;
    } catch (error) {
      return fail(kind, 'blocked', file, plainMessage(error), required);
    }
  };
  const reserve = (kind, file, required) => {
    const here = location(file);
    for (const [other, otherKind] of planned) {
      if (other === here || (otherKind !== 'dir' && here.startsWith(other + path.sep)) || (kind !== 'dir' && other.startsWith(here + path.sep))) {
        return fail(kind, 'blocked', file, `overlaps the installation destination ${other}. Choose separate folders`, required);
      }
    }
    planned.set(here, kind);
    return true;
  };
  if (o.copying && probe(copyPath) && !(previous?.package && sameFolderPath(previous.package, copyPath)) && !o.ownsCopy) {
    fail('copy', 'blocked', copyPath, 'an existing package folder is not recorded for this install. Move it aside before installing here');
    return result;
  }
  if (previous?.repo && !sameFolderPath(canonical(previous.repo), o.repo) && npmPackage(previous.repo) && npmPackage(o.repo)) {
    fail('install', 'conflict', manifestFile, `records ${previous.repo}, and this command is from ${o.repo}. Use the original npm prefix or uninstall its links before changing prefixes`);
  }

  // Returns false when a file stands where the folder, or a folder above it, should be.
  function ensureDir(dir, required = true) {
    try {
      if (existingFolder(dir) === dir || planned.get(location(dir)) === 'dir') return true;
    } catch (error) {
      return fail('dir', 'blocked', dir, plainMessage(error), required);
    }
    if (!writable(dir, 'dir', dir, required) || !reserve('dir', dir, required)) return false;
    if (!manifest.dirs.includes(dir)) manifest.dirs.push(dir);
    edit('dir', 'would create', 'created', dir, '', ({ mkdir }) => mkdir(dir));
    return true;
  }

  const bin = path.join(o.home, 'bin');
  const entry = path.join(o.repo, 'bin', '100x.mjs');
  const sourceEntry = path.join(o.from, 'bin', '100x.mjs');
  const repoFile = path.join(o.home, 'repo');

  function otherHome(linkPath) {
    const target = linkTarget(linkPath);
    if (!target || !programName(target) || path.basename(path.dirname(target)) !== 'bin' || sameFolderPath(canonical(path.dirname(target)), canonical(bin))) return null;
    const home = path.dirname(path.dirname(target));
    return lstat(path.join(home, MANIFEST)) || path.basename(home) === '.100x' ? home : null;
  }

  function link(linkPath, target, { core = true, strict = false, view = target, program: isProgram = false, external = false } = {}) {
    const before = probe(linkPath);
    if (core) checkedLinks.add(location(linkPath));
    if (before === undefined) return fail('link', 'blocked', linkPath, 'cannot be read. Check its permissions', core);
    const owner = foreign.get(location(linkPath)) ?? (isProgram ? otherHome(linkPath) : null);
    if (owner) return fail('link', 'conflict', linkPath, `belongs to the installation in ${owner}. Use that home or uninstall its links first`, core);
    const previousRecord = priorLinks.get(location(linkPath));
    if (external && !previousRecord && (programTargets(linkPath, entry) || (!o.copying && programTargets(linkPath, sourceEntry)))) {
      note('link', 'present', linkPath, `an existing executable for ${entry}`);
      return true;
    }
    if (isProgram && before?.isSymbolicLink() && usesLauncher(target)) {
      return fail('link', 'blocked', linkPath, 'a symbolic link is already there. Move it aside before writing the launcher', core);
    }
    const status = linkStatus(linkPath, target, view);
    if (status.state === 'ok') {
      if (previousRecord) manifest.links.push({ path: linkPath, target, ...(previousRecord.replaced ? { replaced: previousRecord.replaced } : {}) });
      note('link', 'unchanged', linkPath, target);
      return true;
    }
    if (status.state === 'copy') {
      const detail = status.same ? 'a copy of this skill, such as `npx skills add` makes, with the same files as this checkout' : 'a copy that differs from this checkout. Refresh it with `npx skills update -g`, or move it aside and run again';
      if (strict && !status.same) return fail('link', 'conflict', linkPath, detail, core);
      note('link', 'present', linkPath, detail);
      return status.same;
    }
    if (status.state === 'blocked') {
      return fail('link', 'blocked', linkPath, `${status.current} is already there. Move it aside or choose a separate folder`, core);
    }
    if (status.state === 'elsewhere' && isProgram && npmPackage(path.dirname(path.dirname(status.current))) && npmPackage(o.repo)) {
      return fail('link', 'conflict', linkPath, `already points to ${status.current}. Use its npm prefix or uninstall its links before changing prefixes`, core);
    }
    if (status.state === 'elsewhere' && !o.force) {
      return fail('link', 'conflict', linkPath, `already points to ${status.current}. Review the dry run before using --force to replace this link`, core);
    }
    if (!writable(path.dirname(linkPath), 'link', linkPath, core) || !reserve('link', linkPath, core)) return false;
    const launcher = usesLauncher(target);
    // A launcher that ran another 100x is overwritten, and there is no earlier link to give back on uninstall.
    // A link into npm's cache is an older npx install's, and giving it back on uninstall would give back a link that dangles once the cache is emptied.
    const ownOldLink = previousRecord && status.state === 'elsewhere' && sameFolderPath(previousRecord.target, status.current);
    const replaced = status.state === 'elsewhere' && !launcher && !inLauncherCache(status.current) ? (ownOldLink && previousRecord.replaced ? previousRecord.replaced : status.current) : undefined;
    manifest.links.push({ path: linkPath, target, ...(replaced ? { replaced } : {}) });
    edit('link', 'would link', status.state === 'elsewhere' ? 'replaced' : 'created', linkPath, target, ({ publish }, event) => {
      publish(linkPath, before, (fresh) => {
        if (launcher) fs.writeFileSync(fresh, launcherText(linkPath, target));
        const how = launcher ? 'launcher' : makeLink(target, fresh);
        if (how !== 'symlink') {
          event.how = how;
          event.detail = `${target}  (${how})`;
        }
      });
    });
    return true;
  }

  // The 100x program. On Windows that is two launchers, 100x.cmd for cmd and PowerShell and 100x for Git Bash, each running node on the CLI entry.
  function program(linkPath, unixTarget, opts) {
    const options = { ...opts, program: true };
    if (!isWindows) return link(linkPath, unixTarget, options);
    link(linkPath, entry, options);
    return link(`${linkPath}.cmd`, entry, options);
  }

  function file(filePath, content, { overwrite }) {
    const before = probe(filePath);
    if (before !== null && !before?.isFile()) {
      const detail = before?.isSymbolicLink() ? 'is a symlink, so nothing is written through it' : 'is not a readable regular file';
      return overwrite ? fail('file', 'blocked', filePath, detail) : note('file', 'kept', filePath, detail);
    }
    const wanted = sha256(content);
    const previousRecord = previous?.files.find((f) => f.path === filePath);
    if (before) {
      let current;
      try {
        current = fs.readFileSync(filePath, 'utf8');
      } catch (error) {
        return overwrite ? fail('file', 'blocked', filePath, plainMessage(error)) : note('file', 'kept', filePath, plainMessage(error));
      }
      if (current === content) {
        if (previousRecord) manifest.files.push({ ...previousRecord, sha256: wanted });
        return note('file', 'unchanged', filePath);
      }
      if (!overwrite) {
        if (previousRecord) manifest.files.push(previousRecord);
        return note('file', 'kept', filePath, 'already exists and was left alone');
      }
      if (!previousRecord || sha256(current) !== previousRecord.sha256) {
        return fail('file', 'conflict', filePath, 'has existing content and could not be matched to the install record. Review it before changing installations');
      }
    }
    if (!writable(path.dirname(filePath), 'file', filePath, true) || !reserve('file', filePath, true)) return;
    manifest.files.push({ path: filePath, sha256: wanted });
    edit('file', 'would write', before ? 'updated' : 'created', filePath, '', ({ publish }) => publish(filePath, before, (fresh) => fs.writeFileSync(fresh, content, { mode: before?.mode })));
  }

  // A copy inside a repository, for the agents that read the checkout and not the home folder. It is a copy and not a link
  // because a repository is committed and opened on another machine, where a link into this one would dangle.
  // `view` is where the files can be read now: a dry run of a copy plans from this checkout, before ~/.100x/pkg exists.
  function copySkill(linkPath, target, view = target) {
    const status = linkStatus(linkPath, target, view);
    if (status.state === 'copy' && status.same) {
      // Only a copy this install made is recorded. An identical folder someone else put there (npx skills add, a teammate's commit)
      // is theirs, and recording it would let uninstall delete it.
      const mine = previous?.copies?.find((c) => c.path === linkPath);
      if (mine && mine.hash === copyHash(linkPath)) {
        manifest.copies.push({ ...mine, target });
        return note('copy', 'unchanged', linkPath, 'the same files as this checkout');
      }
      return note('copy', 'present', linkPath, 'the same files as this checkout, put there by something else, so uninstall leaves it');
    }
    if (status.state === 'copy' || status.state === 'blocked') {
      return fail('copy', 'conflict', linkPath, 'has different contents. Review them and move the folder aside before copying the package skill');
    }
    if (status.state !== 'missing') return fail('copy', 'conflict', linkPath, 'is a link, and a repository needs the files themselves');
    if (!writable(path.dirname(linkPath), 'copy', linkPath, true) || !reserve('copy', linkPath, true)) return;
    // Hash the staged copy so uninstall can tell an untouched copy from an edited one.
    const record = { path: linkPath, target };
    manifest.copies.push(record);
    edit('copy', 'would copy', 'copied', linkPath, target, ({ publish }) => publish(linkPath, null, (fresh) => {
      fs.cpSync(view, fresh, { recursive: true, dereference: true });
      record.hash = copyHash(fresh);
      return record.hash;
    }));
  }

  try {
    if (!fs.statSync(sourceEntry).isFile()) throw new CliError('is not a regular file');
    if (!isWindows) fs.accessSync(sourceEntry, fs.constants.X_OK);
  } catch (error) {
    fail('link', 'blocked', sourceEntry, `the 100x executable cannot be used. ${plainMessage(error)}`);
  }

  const homeAvailable = ensureDir(o.home);
  if (homeAvailable && ensureDir(bin)) program(path.join(bin, '100x'), entry);
  if (o.binDir && !sameFolderPath(canonical(o.binDir), canonical(bin)) && ensureDir(o.binDir)) {
    program(path.join(o.binDir, '100x'), path.join(bin, '100x'), { external: true });
  }
  const dirsOnPath = pathDirs(o.env);
  const executables = pathPrograms('100x', o.env);
  for (const dir of dirsOnPath) {
    const at = canonical(dir);
    const current = executables.find((candidate) => sameFolderPath(canonical(path.dirname(candidate)), at));
    const plannedProgramDir = sameFolderPath(at, canonical(bin)) || (o.binDir && sameFolderPath(at, canonical(o.binDir)));
    if (plannedProgramDir && (!current || programName(current))) break;
    if (!current) continue;
    if (o.copying && inLauncherCache(current) && programTargets(current, sourceEntry)) continue;
    if (!otherHome(current) && programTargets(current, entry)) break;
    fail('path', 'conflict', current, `is the first 100x on PATH and points to a different executable than ${entry}. Use its npm prefix or correct PATH before installing here`);
    break;
  }
  if (o.binDir && !dirsOnPath.some((dir) => sameFolderPath(canonical(dir), canonical(o.binDir)))) {
    note('path', 'hint', o.binDir, isWindows ? `is not on PATH. Add it in Windows Settings (search for "environment variables"), or call ${path.join(bin, '100x.cmd')}` : `is not on PATH. Add it, or call ${path.join(bin, '100x')}`);
  }

  if (homeAvailable) {
    file(repoFile, `${o.repo}\n`, { overwrite: true });
    file(path.join(o.home, 'config.json'), '{}\n', { overwrite: false });
    const profileDefault = path.join(o.from, 'skills', '100x', 'references', 'profile.default.md');
    if (fs.existsSync(profileDefault)) file(path.join(o.home, 'profile.md'), fs.readFileSync(profileDefault, 'utf8'), { overwrite: false });
  }

  // Keep the first spelling of a folder while combining requirements from every app that named it.
  const byFolder = new Map();
  for (const { dir, required, app, strict = Boolean(app) } of [
    { dir: o.skills, required: true },
    ...o.also,
    ...o.alsoDirs.map((dir) => ({ dir, required: true, strict: true })),
  ]) {
    const key = canonical(dir);
    const folder = byFolder.get(key) ?? { dir, required: false, strict: false, apps: [] };
    folder.required ||= required;
    folder.strict ||= strict;
    if (app) folder.apps.push(app);
    byFolder.set(key, folder);
  }
  const linkDirs = [];
  const skills = repoSkills(o.from);
  for (const name of ['100x', '100x-setup', '100x-cook']) {
    const file = path.join(o.from, 'skills', name, 'SKILL.md');
    try {
      if (!skills.includes(name) || !fs.statSync(file).isFile() || !fs.readFileSync(file, 'utf8').trim()) throw new Error();
    } catch {
      fail('link', 'blocked', file, 'the ' + name + ' skill is missing or unreadable in this package');
    }
  }
  for (const { dir, required, strict, apps } of byFolder.values()) {
    if (!ensureDir(dir, required)) continue;
    linkDirs.push(dir);
    let complete = true;
    for (const name of skills) {
      if (!link(path.join(dir, name), path.join(o.repo, 'skills', name), { core: required, strict, view: path.join(o.from, 'skills', name) })) complete = false;
    }
    if (complete) result.also.push(...apps);
  }

  if (o.project) {
    // The shared repository folder first, then the app folders that differ from it, so one command fills a checkout for
    // every agent that opens it.
    const dirs = [projectSkillsDir(o.project), ...o.projectApps.map((id) => inRepoDir(id, o.project))];
    for (const dir of [...new Set(dirs)]) {
      if (!ensureDir(dir)) continue;
      for (const name of skills) copySkill(path.join(dir, name), path.join(o.repo, 'skills', name), path.join(o.from, 'skills', name));
      // The pinned unslop-text is a skill too, and a cloud agent has no home folder to link it from. A checkout that is not
      // here yet (a dry run of a copy) has no vendor/ to read either, so the copy waits for the real run.
      if (o.unslop) {
        for (const name of UNSLOP_SKILLS) {
          const source = o.unslop[name] ? path.join(path.resolve(o.unslop[name]), 'skills', name) : vendorDir(name, o.repo);
          const view = o.unslop[name] ? source : vendorDir(name, o.from);
          if (fs.existsSync(path.join(view, 'SKILL.md'))) copySkill(path.join(dir, name), source, view);
        }
      }
    }
  }

  // unslop-text comes pinned inside this repository (vendor/). A checkout you point at wins, and a link
  // you already made to your own copy is left alone unless --force asks for the pinned one.
  if (o.unslop) {
    for (const name of UNSLOP_SKILLS) {
      const explicit = o.unslop[name];
      const source = explicit ? path.join(path.resolve(explicit), 'skills', name) : vendorDir(name, o.repo);
      const view = explicit ? source : vendorDir(name, o.from);
      if (!fs.existsSync(path.join(view, 'SKILL.md'))) {
        note('link', 'missing', path.join(o.skills, name), explicit ? `${path.resolve(explicit)} has no skills/${name}/SKILL.md` : `vendor/${name} is missing from this checkout. Run node scripts/vendor-companions.mjs`);
        continue;
      }
      for (const dir of linkDirs) {
        const linkPath = path.join(dir, name);
        const status = linkStatus(linkPath, source, view);
        if (!explicit && !o.force && status.state === 'elsewhere' && fs.existsSync(path.join(status.current, 'SKILL.md'))) {
          note('link', 'kept', linkPath, `points to ${status.current}, a copy of ${name} you chose. Run again with --force to use the pinned one in vendor/`);
          continue;
        }
        link(linkPath, source, { core: false, view });
      }
    }
  }

  // A skill this repo no longer has (it was renamed, or it left vendor/) leaves a link that points at a folder which is gone. Take that
  // link out, and give back the link the owner had made before 100x replaced it.
  const currentLinks = new Set(manifest.links.map((link) => location(link.path)));
  const stale = staleLinks(previous, o.repo, o.from).filter((old) => !currentLinks.has(location(old.path)));
  const removedLinks = new Set(stale.map((old) => location(old.path)));
  for (const old of stale) {
    const target = path.resolve(old.target);
    if (!writable(path.dirname(old.path), 'link', old.path, true)) continue;
    const restore = old.replaced && fs.existsSync(old.replaced) ? old.replaced : null;
    const before = probe(old.path);
    const detail = `the skill it pointed at, ${target}, is no longer in this repo${restore ? `. Restored the link you had made, to ${restore}` : ''}`;
    edit('link', 'would remove', 'removed', old.path, detail, ({ publish }) => publish(old.path, before, restore ? (fresh) => makeLink(restore, fresh) : null));
  }

  // A copy this install made last time and the run did not ask for again stays recorded, so uninstall can still take it away.
  for (const old of previous?.copies ?? []) {
    if (manifest.copies.some((c) => c.path === old.path)) continue;
    // Kept while the folder is there, even when the skill it copied has left this checkout: the copy is still this install's to remove.
    const stat = probe(old.path);
    if (stat === undefined || stat?.isDirectory()) manifest.copies.push(old);
  }

  for (const [here, old] of priorLinks) {
    if (currentLinks.has(here) || removedLinks.has(here) || linkStatus(old.path, old.target).state !== 'ok') continue;
    if (!checkedLinks.has(here) && previous.repo && !sameFolderPath(canonical(previous.repo), o.repo) && old.target.startsWith(path.join(previous.repo, 'skills') + path.sep)) {
      fail('link', 'conflict', old.path, `still points to ${old.target}. Include its destination when moving the install or uninstall the old links first`);
    }
    manifest.links.push(old);
  }
  const recordedFiles = new Set(manifest.files.map(({ path: file }) => location(file)));
  for (const old of previous?.files ?? []) if (!recordedFiles.has(location(old.path))) manifest.files.push(old);
  const recordContent = () => `${JSON.stringify(manifest, null, 2)}\n`;
  if ((!previous || fs.readFileSync(manifestFile, 'utf8') !== recordContent()) && writable(o.home, 'manifest', manifestFile, true) && reserve('manifest', manifestFile, true)) {
    edit('manifest', 'would write', recordState ? 'updated' : 'created', manifestFile, '', ({ publish }) => publish(manifestFile, recordState, (fresh) => fs.writeFileSync(fresh, recordContent(), { mode: recordState?.mode })));
  }

  result.blocked = !ok;
  if (ok && !o.dryRun) result.applied = applyEdits(edits, events, o);
  result.ok = ok && (o.dryRun || result.applied);
  if (!ok || (!o.dryRun && !result.applied)) result.also = [];
  return result;
}

function nothingToRemove(o) {
  return { ok: true, dryRun: o.dryRun, home: o.home, events: [{ kind: 'manifest', status: 'none', path: path.join(o.home, MANIFEST), detail: 'nothing to remove, this install is not recorded' }] };
}

export function uninstall(options = {}) {
  const o = resolveOptions(options);
  if (probe(o.home) === null) return nothingToRemove(o);
  // An uninstall must wait for the installer to finish checking its copy.
  const lock = o.dryRun ? null : lockInstall(o.home);
  try {
    return removeInstall(o, lock);
  } finally {
    lock?.release();
  }
}

function removeInstall(o, lock) {
  if (hasPendingInstall(o.home) || hasPendingCopy(o.home)) {
    if (o.dryRun) return { ok: false, dryRun: true, home: o.home, events: [{ kind: 'install', status: 'blocked', path: pendingPath(o.home), detail: 'has an interrupted install. Run without --dry-run to recover it' }] };
    const made = recoverInstall(o.home);
    recoverFirstCopy(o.home);
    if (made.includes(o.home) && !readManifest(o.home)) lock.made.push(o.home);
  }
  const manifest = readManifest(o.home);
  const events = [];
  if (!manifest) return nothingToRemove(o);
  const note = (kind, status, target, detail = '') => events.push({ kind, status, path: target, detail });
  const removed = new Set();

  for (const record of [...manifest.links].reverse()) {
    const status = linkStatus(record.path, record.target);
    if (status.state === 'missing') {
      note('link', 'gone', record.path);
    } else if (status.state !== 'ok') {
      note('link', 'kept', record.path, 'was changed after the install and was left alone');
    } else {
      if (!o.dryRun) {
        fs.unlinkSync(record.path);
        if (record.replaced) makeLink(record.replaced, record.path);
      }
      if (!record.replaced) removed.add(record.path);
      note('link', o.dryRun ? 'would remove' : 'removed', record.path, record.replaced ? `restored the link to ${record.replaced}` : '');
    }
  }
  for (const record of (manifest.copies ?? []).reverse()) {
    const stat = probe(record.path);
    if (stat === undefined) {
      note('copy', 'kept', record.path, 'cannot be read, so it stays. Check its permissions and remove it by hand');
      continue;
    }
    if (!stat) {
      note('copy', 'gone', record.path);
      continue;
    }
    if (!stat.isDirectory()) {
      note('copy', 'kept', record.path, 'is no longer the folder this install copied, so it stays');
      continue;
    }
    if (record.hash && copyHash(record.path) !== record.hash) {
      note('copy', 'kept', record.path, 'you edited it after the install, so it stays. Remove the folder by hand when you no longer want it');
      continue;
    }
    if (!o.dryRun) fs.rmSync(record.path, { recursive: true, force: true });
    removed.add(record.path);
    note('copy', o.dryRun ? 'would remove' : 'removed', record.path, 'a copy this install made inside a repository');
  }
  for (const record of manifest.files) {
    const stat = probe(record.path);
    if (stat === null) {
      note('file', 'gone', record.path);
    } else if (!stat?.isFile() || sha256(fs.readFileSync(record.path, 'utf8')) !== record.sha256) {
      note('file', 'kept', record.path, 'you edited it, so it stays');
    } else {
      if (!o.dryRun) fs.unlinkSync(record.path);
      removed.add(record.path);
      note('file', o.dryRun ? 'would remove' : 'removed', record.path);
    }
  }
  if (manifest.package) {
    const copy = removeCopy({ recorded: manifest.package, home: o.home, dryRun: o.dryRun });
    events.push(copy);
    if (copy.status === 'removed' || copy.status === 'would remove') removed.add(copy.path);
  }
  if (!o.dryRun) fs.unlinkSync(path.join(o.home, MANIFEST));
  removed.add(path.join(o.home, MANIFEST));
  if (lock) removed.add(lock.path);
  for (const dir of [...manifest.dirs].reverse()) {
    // Gone, or no longer a folder (a file stands there or above it): nothing of this install's to remove.
    if (!lstat(dir)?.isDirectory()) continue;
    const remaining = fs.readdirSync(dir).filter((name) => !removed.has(path.join(dir, name)));
    if (remaining.length) {
      note('dir', 'kept', dir, 'still holds your data or other tools');
      continue;
    }
    // The lock directory goes away at release. Defer empty ancestors until then too.
    if (lock && (dir === o.home || o.home.startsWith(dir + path.sep))) lock.made.push(dir);
    else if (!o.dryRun) fs.rmdirSync(dir);
    removed.add(dir);
    note('dir', o.dryRun ? 'would remove' : 'removed', dir);
  }
  return { ok: true, dryRun: o.dryRun, home: o.home, events };
}
