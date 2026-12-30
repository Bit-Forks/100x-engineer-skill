import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compareSnapshots, takeSnapshot } from '../scripts/benchmark/snapshot.mjs';

const command = fileURLToPath(new URL('../scripts/benchmark/snapshot.mjs', import.meta.url));
const {
  chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  rmSync, symlinkSync, utimesSync, writeFileSync,
} = fs;

const posixTest = (title, check) => test(title, { skip: process.platform === 'win32' && 'Snapshot sealing requires POSIX private permissions' }, check);

function temporaryProject(t) {
  const root = mkdtempSync(join(tmpdir(), 'benchmark-snapshot-'));
  const project = join(root, 'project');
  mkdirSync(project);
  function restorePermissions(directory) {
    chmodSync(directory, 0o700);
    for (const name of readdirSync(directory)) {
      const path = join(directory, name);
      if (lstatSync(path).isDirectory()) restorePermissions(path);
    }
  }
  t.after(() => {
    restorePermissions(root);
    rmSync(root, { recursive: true });
  });
  return { root, project };
}

function put(project, path, data, options) {
  const absolute = join(project, path);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, data, options);
}

function paths(records) {
  return records.map(({ path }) => path);
}

function indexEntry(name, contents) {
  const nameBuffer = Buffer.from(name);
  const entry = Buffer.alloc(8 * Math.ceil((63 + nameBuffer.length) / 8));
  const oid = createHash('sha1').update(`blob ${Buffer.byteLength(contents)}\0`).update(contents).digest();
  entry.writeUInt32BE(0o100644, 24);
  oid.copy(entry, 40);
  entry.writeUInt16BE(nameBuffer.length, 60);
  nameBuffer.copy(entry, 62);
  return entry;
}

function gitIndex(entries) {
  const header = Buffer.alloc(12);
  header.write('DIRC');
  header.writeUInt32BE(2, 4);
  header.writeUInt32BE(entries.length, 8);
  const body = Buffer.concat([header, ...entries]);
  return Buffer.concat([body, createHash('sha1').update(body).digest()]);
}

posixTest('captures authored bytes and metadata locally, and identifies added, removed and modified paths', (t) => {
  const { root, project } = temporaryProject(t);
  const before = join(root, 'first');
  const after = join(root, 'second');
  const image = Buffer.from([0, 255, 195, 40, 10]);
  put(project, '.env.local', 'TOKEN=synthetic');
  put(project, '.github/settings.yml', 'enabled: true\n');
  put(project, 'assets/icon.bin', image);
  put(project, 'docs/Notes.md', '# Notes\n');
  put(project, 'package-lock.json', '{}\n');
  put(project, 'scripts/run.sh', '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  chmodSync(join(project, 'scripts/run.sh'), 0o755);
  put(project, 'test/example.test.mjs', 'export {};\n');
  for (const path of ['.100x/session', '.cache/tmp', '.codex/state', 'dist/index.html', 'node_modules/pkg/a.js', 'test.log']) {
    put(project, path, 'excluded');
  }
  const sourceBefore = lstatSync(join(project, 'scripts/run.sh'), { bigint: true });
  const first = takeSnapshot(project, before);
  assert.deepEqual(paths(first.files), [
    '.env.local', '.github/settings.yml', 'assets/icon.bin', 'docs/Notes.md', 'package-lock.json',
    'scripts/run.sh', 'test/example.test.mjs',
  ]);
  assert.deepEqual(paths(first.excluded), ['.100x', '.cache', '.codex', 'dist', 'node_modules', 'test.log']);
  assert.deepEqual(first.suspicious, [{ path: '.env.local', reason: 'possible-credential-material' }]);
  assert.equal(first.timestamp, new Date(first.timestamp).toISOString());
  assert.match(first.id, /^[a-f0-9]{64}$/);
  assert.deepEqual(readFileSync(join(before, 'files/assets/icon.bin')), image);
  assert.equal(first.files.find(({ path }) => path === 'scripts/run.sh').mode, 0o755);
  assert.equal(first.files.find(({ path }) => path === 'scripts/run.sh').mtimeNs, sourceBefore.mtimeNs.toString());
  assert.equal(lstatSync(join(before, 'files/.env.local')).mode & 0o777, 0o400);
  assert.equal(lstatSync(before).mode & 0o777, 0o500);
  assert.equal(lstatSync(join(project, 'scripts/run.sh'), { bigint: true }).mode, sourceBefore.mode);
  assert.deepEqual(JSON.parse(readFileSync(join(before, 'manifest.json'), 'utf8')), first);

  rmSync(join(project, 'test/example.test.mjs'));
  put(project, 'docs/Notes.md', '# Updated notes\n');
  put(project, '.new-dotfile', 'new\n');
  chmodSync(join(project, 'scripts/run.sh'), 0o644);
  utimesSync(join(project, 'assets/icon.bin'), new Date(0), new Date(0));
  const second = takeSnapshot(project, after);
  assert.deepEqual(compareSnapshots(before, after), {
    before: first.id, after: second.id, changed: true,
    added: ['.new-dotfile'], removed: ['test/example.test.mjs'], modified: ['docs/Notes.md'],
  });
  assert.deepEqual(readFileSync(join(before, 'files/docs/Notes.md'), 'utf8'), '# Notes\n');
});

posixTest('identity ignores timestamps, modes and directory placement', (t) => {
  const { root, project } = temporaryProject(t);
  const first = join(root, 'first');
  const second = join(root, 'second');
  const other = join(root, 'other-project');
  put(project, 'same.txt', 'same', { mode: 0o755 });
  put(other, 'same.txt', 'same');
  utimesSync(join(other, 'same.txt'), new Date(0), new Date(0));
  const { id } = takeSnapshot(project, first);
  assert.equal(takeSnapshot(other, second).id, id);
  assert.deepEqual(compareSnapshots(first, second), {
    before: id, after: id, changed: false, added: [], removed: [], modified: [],
  });
});

posixTest('reads Git HEAD and index metadata without running project hooks or filters', (t) => {
  const { root, project } = temporaryProject(t);
  const commit = 'a'.repeat(40);
  const index = gitIndex([
    indexEntry('changed.txt', 'old'), indexEntry('deleted.txt', 'old'), indexEntry('tracked.txt', 'same'),
  ]);
  put(project, '.git/HEAD', 'ref: refs/heads/main\n');
  put(project, '.git/refs/heads/main', `${commit}\n`);
  put(project, '.git/index', index);
  put(project, '.git/hooks/post-index-change', '#!/bin/sh\nexit 88\n', { mode: 0o755 });
  put(project, '.git/config', '[core]\n\tfsmonitor = deliberate-invalid-command\n[filter "custom"]\n\tclean = deliberate-invalid-command\n');
  put(project, '.gitattributes', '*.txt filter=custom\n');
  put(project, 'changed.txt', 'new');
  put(project, 'tracked.txt', 'same');
  put(project, 'untracked.txt', 'new');
  const snapshot = takeSnapshot(project, join(root, 'snapshot'));
  assert.deepEqual(snapshot.git, {
    repository: true,
    head: { ref: 'refs/heads/main', commit },
    indexSha256: createHash('sha256').update(index).digest('hex'),
    basis: 'raw-worktree-versus-index', modified: ['changed.txt'], deleted: ['deleted.txt'],
    untracked: ['.gitattributes', 'untracked.txt'], unmerged: [],
  });
  assert.deepEqual(snapshot.excluded, [{ path: '.git', reason: 'git-metadata' }]);
  assert.deepEqual(readFileSync(join(project, '.git/index')), index);
});

posixTest('refuses existing and overlapping destinations and skips links outside the project', (t) => {
  const { root, project } = temporaryProject(t);
  const outside = join(root, 'outside');
  const existing = join(root, 'existing');
  const before = join(root, 'snapshot');
  put(outside, 'private.txt', 'outside data');
  put(existing, 'sentinel', 'do not overwrite');
  symlinkSync(outside, join(project, 'link-dir'));
  symlinkSync(join(outside, 'private.txt'), join(project, 'link-file'));
  symlinkSync(outside, join(root, 'outer-link'));
  symlinkSync(project, join(root, 'source-link'));
  assert.throws(() => takeSnapshot(project, existing), /EEXIST/);
  assert.throws(() => takeSnapshot(project, join(root, 'outer-link')), /EEXIST/);
  assert.throws(() => takeSnapshot(project, join(root, 'outer-link', 'snapshot')), /real directory/);
  assert.throws(() => takeSnapshot(project, join(project, 'snapshot')), /overlap/);
  assert.throws(() => takeSnapshot(project, root), /overlap/);
  assert.throws(() => takeSnapshot(join(root, 'source-link'), before), /real directory/);
  const alias = join(root, 'PROJECT');
  if (existsSync(alias)) assert.throws(() => takeSnapshot(project, join(alias, 'snapshot')), /overlap/);
  const snapshot = takeSnapshot(project, before);
  assert.deepEqual(snapshot.files, []);
  assert.deepEqual(paths(snapshot.excluded), ['link-dir', 'link-file']);
  assert.deepEqual(paths(snapshot.suspicious), ['link-dir', 'link-file']);
  assert.deepEqual(readdirSync(join(before, 'files')), []);
  assert.equal(readFileSync(join(existing, 'sentinel'), 'utf8'), 'do not overwrite');
});

posixTest('rejects altered snapshot contents and paths', (t) => {
  const { root, project } = temporaryProject(t);
  const before = join(root, 'before');
  const after = join(root, 'after');
  put(project, 'original.txt', 'before');
  takeSnapshot(project, before);
  takeSnapshot(project, after);

  const file = join(after, 'files/original.txt');
  chmodSync(file, 0o600);
  assert.throws(() => compareSnapshots(before, after), /private and read-only/);
  writeFileSync(file, 'after!');
  chmodSync(file, 0o400);
  assert.throws(() => compareSnapshots(before, after), /file does not match/);

  const manifestPath = join(after, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  manifest.files[0].path = '../outside.txt';
  chmodSync(manifestPath, 0o600);
  writeFileSync(manifestPath, JSON.stringify(manifest));
  chmodSync(manifestPath, 0o400);
  assert.throws(() => compareSnapshots(before, after), /Invalid relative path/);
});

posixTest('aborts capture after an editor changes an open file and removes its partial snapshot', (t) => {
  const { root, project } = temporaryProject(t);
  const source = join(project, 'same.txt');
  const destination = join(root, 'snapshot');
  put(project, 'same.txt', 'old');
  const originalRead = fs.readSync;
  let edited = false;
  fs.readSync = (...args) => {
    if (!edited) {
      edited = true;
      writeFileSync(source, 'new contents');
    }
    return originalRead(...args);
  };
  syncBuiltinESMExports();
  try {
    assert.throws(() => takeSnapshot(project, destination), /changed at/);
  } finally {
    fs.readSync = originalRead;
    syncBuiltinESMExports();
  }
  assert.equal(existsSync(destination), false);
  assert.equal(readFileSync(source, 'utf8'), 'new contents');
});

posixTest('take and compare CLI commands emit JSON, and failures leave stdout empty', (t) => {
  const { root, project } = temporaryProject(t);
  const first = join(root, 'first');
  const second = join(root, 'second');
  function cli(...args) {
    return spawnSync(process.execPath, [command, ...args], { encoding: 'utf8' });
  }
  put(project, 'sample.txt', 'original');
  const taken = cli('take', project, first);
  assert.equal(taken.status, 0, taken.stderr);
  const { id } = JSON.parse(taken.stdout);
  assert.equal(taken.stderr, '');
  takeSnapshot(project, second);
  const compared = cli('compare', first, second);
  assert.equal(compared.status, 0, compared.stderr);
  assert.deepEqual(JSON.parse(compared.stdout), {
    before: id, after: id, changed: false, added: [], removed: [], modified: [],
  });
  assert.equal(compared.stderr, '');
  const failed = cli('take', project, first);
  assert.equal(failed.status, 1);
  assert.equal(failed.stdout, '');
  assert.match(failed.stderr, /EEXIST/);
});
