import fs from 'node:fs';
import path from 'node:path';
import { launcherState } from './links.mjs';

export const MANIFEST = 'install.json';

const records = (list, required, optional = []) =>
  Array.isArray(list) &&
  list.every((record) => record && typeof record === 'object' && required.every((key) => typeof record[key] === 'string') && optional.every((key) => record[key] === undefined || typeof record[key] === 'string'));

// What an install wrote down, or null when there is no record or it is damaged: not JSON, or not lists of records with paths.
export function readManifest(home) {
  let parsed;
  try {
    const file = path.join(home, MANIFEST);
    if (!fs.lstatSync(file).isFile()) return null;
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const manifest = { links: [], files: [], dirs: [], ...parsed };
  const sound = records(manifest.links, ['path', 'target'], ['replaced']) && records(manifest.files, ['path'], ['sha256']) && Array.isArray(manifest.dirs) && manifest.dirs.every((dir) => typeof dir === 'string') && (manifest.package === undefined || typeof manifest.package === 'string') && (manifest.repo === undefined || typeof manifest.repo === 'string') && (manifest.copies === undefined || records(manifest.copies, ['path', 'target'], ['hash']));
  return sound ? manifest : null;
}

const windows = process.platform === 'win32';

export function pathDirs(env = process.env) {
  const key = Object.keys(env).find((name) => name.toUpperCase() === 'PATH');
  return key ? env[key].split(path.delimiter).map((dir) => path.resolve(windows ? dir.replace(/^"(.*)"$/, '$1') : dir)) : [];
}

export function pathPrograms(name, env = process.env) {
  const extensions = windows ? [...(env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean), ''] : [''];
  return pathDirs(env).flatMap((dir) => extensions.map((extension) => path.join(dir, name + extension))).filter((file) => {
    try {
      if (!fs.statSync(file).isFile()) return false;
      if (!windows) fs.accessSync(file, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

const sameFile = (a, b) => fs.realpathSync.native(a) === fs.realpathSync.native(b);

export function programTargets(file, target) {
  try {
    if (sameFile(file, target)) return true;
  } catch {}
  if (!windows) return false;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > 16384) return false;
    if (launcherState(file, target).state === 'ok') return true;
    const shim = /(?:%~?dp0%?|%dp0%|\$basedir)[\\/](?<script>(?:\.\.[\\/]|node_modules[\\/])100x-engineer-skill[\\/]bin[\\/]100x\.mjs)\b/i;
    const script = shim.exec(fs.readFileSync(file, 'utf8'))?.groups.script;
    return Boolean(script) && sameFile(path.resolve(path.dirname(file), script), target);
  } catch {
    return false;
  }
}

// The links an older install made to a skill that this repository no longer ships. Each one is recorded in install.json with a
// target under skills/ or vendor/ here, that target is gone, and the link is still in the skills folder pointing at it.
// A link recorded twice is one link, and it keeps the record that can give the owner's link back, whichever came first.
const restorable = (record) => typeof record.replaced === 'string' && fs.existsSync(record.replaced);

export function staleLinks(manifest, repo, from = repo) {
  const shipped = ['skills', 'vendor'].map((dir) => path.join(repo, dir) + path.sep);
  const byPath = new Map();
  for (const record of manifest?.links ?? []) {
    const target = path.resolve(record.target);
    if (!shipped.some((dir) => target.startsWith(dir)) || fs.existsSync(path.join(from, path.relative(repo, target)))) continue;
    try {
      if (!fs.lstatSync(record.path).isSymbolicLink() || path.resolve(path.dirname(record.path), fs.readlinkSync(record.path)) !== target) continue;
    } catch {
      continue;
    }
    const kept = byPath.get(record.path);
    if (!kept || (!restorable(kept) && restorable(record))) byPath.set(record.path, record);
  }
  return [...byPath.values()];
}
