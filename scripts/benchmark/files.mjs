import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const json = (value) => JSON.stringify(value, null, 2) + '\n';
export const read = (file) => fs.readFileSync(file, 'utf8');
export const readJson = (file) => JSON.parse(read(file));
export const hashFile = (file) => {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    assert.ok(fs.fstatSync(fd).isFile(), 'Expected a regular file');
    const hash = createHash('sha256');
    const chunk = Buffer.alloc(65536);
    for (;;) {
      const n = fs.readSync(fd, chunk, 0, chunk.length, null);
      if (!n) return hash.digest('hex');
      hash.update(chunk.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }
};

export function freshDirectory(directory) {
  fs.mkdirSync(directory, { mode: 0o700 });
  const stat = fs.lstatSync(directory);
  assert.ok(stat.isDirectory() && !(stat.mode & 0o077), 'Use a private directory with POSIX permissions');
  return directory;
}

export function newKitDirectory(target) {
  const parent = fs.realpathSync(path.dirname(path.resolve(target)));
  for (let dir = parent; ; dir = path.dirname(dir)) {
    assert.ok(!fs.lstatSync(path.join(dir, '.git'), { throwIfNoEntry: false }), 'Keep operator data outside Git');
    if (path.dirname(dir) === dir) break;
  }
  return freshDirectory(path.join(parent, path.basename(path.resolve(target))));
}

export function fromRoot(root, relative) {
  assert.ok(typeof relative === 'string' && !/[\\\0\r\n]/.test(relative), 'Use a relative path');
  let file = root;
  for (const part of relative.split('/')) {
    assert.ok(part && part !== '.' && part !== '..' && !path.isAbsolute(part), 'Use a path inside the kit');
    file = path.join(file, part);
    assert.ok(!fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink(), 'No symlinks in the evidence store');
  }
  return file;
}

export function put(root, relative, bytes, editable = false) {
  const file = fromRoot(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, bytes, { flag: 'wx', mode: editable ? 0o600 : 0o400 });
}

export function inventory(root, dir = '', emptyDirectories) {
  const result = {};
  const visit = (prefix) => {
    const folder = prefix ? fromRoot(root, prefix) : root;
    const names = fs.readdirSync(folder).sort();
    if (prefix && names.length === 0) emptyDirectories?.push(prefix);
    for (const name of names) {
      const rel = prefix ? prefix + '/' + name : name;
      const file = fromRoot(root, rel);
      const stat = fs.lstatSync(file);
      if (stat.isDirectory()) visit(rel);
      else {
        assert.ok(stat.isFile() && stat.nlink === 1, 'Evidence must be regular files without hard links');
        Object.defineProperty(result, rel, { value: hashFile(file), enumerable: true, configurable: true });
      }
    }
  };
  visit(dir);
  return result;
}

export function sealDirectory(dir) {
  for (const item of fs.readdirSync(dir)) {
    const file = fromRoot(dir, item);
    const stat = fs.lstatSync(file);
    if (stat.isDirectory()) sealDirectory(file);
    else {
      assert.ok(stat.isFile() && stat.nlink === 1);
      fs.chmodSync(file, 0o400);
    }
  }
  fs.chmodSync(dir, 0o500);
}

// A failed copy remains private for inspection. No existing score or attempt is ever replaced.
export function sealRecord(folder, record, evidenceRoot, files, emptyDirectories = []) {
  freshDirectory(folder);
  put(folder, 'record.json', json(record));
  for (const relative of emptyDirectories) {
    fs.mkdirSync(fromRoot(folder, 'evidence/' + relative), { recursive: true, mode: 0o700 });
  }
  for (const [rel, digest] of Object.entries(files)) {
    const copy = fromRoot(folder, 'evidence/' + rel);
    fs.mkdirSync(path.dirname(copy), { recursive: true, mode: 0o700 });
    fs.copyFileSync(fromRoot(evidenceRoot, rel), copy, fs.constants.COPYFILE_EXCL);
    assert.equal(hashFile(copy), digest, 'Evidence changed while being copied');
  }
  const manifest = inventory(folder);
  put(folder, 'manifest.json', json(manifest));
  sealDirectory(folder);
  return sha(json(manifest));
}

export function sealedRecord(folder) {
  const manifest = inventory(folder);
  const digest = manifest['manifest.json'];
  delete manifest['manifest.json'];
  assert.equal(digest, sha(json(manifest)), 'An approved file changed');
  return { record: readJson(path.join(folder, 'record.json')), digest };
}
