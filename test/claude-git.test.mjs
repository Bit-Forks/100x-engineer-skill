import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/100x.mjs', import.meta.url));
const WINDOWS = process.platform === 'win32';
const LINK_ERROR = /ordinary files or folders without links/i;

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), '100x-claude-git-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const project = path.join(dir, 'project');
  const home = path.join(dir, 'home');
  fs.mkdirSync(project);
  fs.mkdirSync(home);
  const system = Object.fromEntries(['PATH', 'SystemRoot', 'WINDIR', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR']
    .filter((name) => process.env[name] !== undefined)
    .map((name) => [name, process.env[name]]));
  const env = { ...system, HOME: home, USERPROFILE: home, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const options = { cwd: project, env, encoding: 'utf8', timeout: 10000 };
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=Git fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args,
  ], options).trim();
  const run = (args, variables = {}) => {
    const result = spawnSync(process.execPath, [BIN, 'claude', ...args], { ...options, env: { ...env, ...variables } });
    assert.ifError(result.error);
    return result;
  };
  return {
    dir, project, options, git, run,
    metadata: (...parts) => path.join(project, '.git', ...parts),
    addCommit() {
      fs.writeFileSync(path.join(project, 'app.js'), 'export const count = 1;\n');
      git('add', 'app.js');
      git('commit', '-qm', 'Fixture commit');
    },
  };
}

function succeeds(result) {
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return JSON.parse(result.stdout);
}

function refuses(result, reason, label) {
  assert.equal(result.status, 1, [label, result.stdout, result.stderr].filter(Boolean).join('\n'));
  assert.equal(result.stdout, '');
  assert.match(result.stderr, reason, label);
}

test('Claude resolves Git from an outside PATH and refuses executable links into the project', (t) => {
  const box = fixture(t);
  box.git('init', '-q', '-b', 'main');
  box.addCommit();
  const filename = WINDOWS ? 'git.exe' : 'git';
  const selected = path.join(box.project, filename);
  const outsideBin = path.join(box.dir, 'bin');
  const linked = path.join(outsideBin, filename);
  fs.mkdirSync(outsideBin);
  fs.writeFileSync(selected, 'Git placeholder\n', { mode: 0o755 });
  fs.linkSync(selected, linked);
  refuses(box.run(['init', '--no-git'], { PATH: outsideBin }), /trusted PATH/i);
  fs.unlinkSync(linked);
  if (!WINDOWS) {
    fs.symlinkSync(selected, linked, 'file');
    refuses(box.run(['init', '--no-git'], { PATH: outsideBin }), /trusted PATH/i);
  }
  assert.equal(fs.existsSync(path.join(box.project, '.100x')), false);

  const PATH = [box.project, outsideBin, box.options.env.PATH].join(path.delimiter);
  const init = succeeds(box.run(['init', '--no-git', '--json'], { PATH }));
  assert.equal(init.git.branch, 'main');
  assert.ok(init.git.head);
});

test('Claude rejects links in loose objects, packs, grafts, shared indexes and reftables', (t) => {
  const box = fixture(t);
  box.git('init', '-q', '-b', 'main');
  box.addCommit();
  const outside = path.join(box.dir, 'external-metadata');
  fs.mkdirSync(outside);
  const canary = path.join(outside, 'canary');
  fs.writeFileSync(canary, 'Outside the project\n');
  const hash = 'f'.repeat(40);
  for (const parts of [
    ['objects', hash.slice(0, 2), hash.slice(2)], ['objects', 'pack', `pack-${hash}.idx`], ['info', 'grafts'],
    [`sharedindex.${hash}`], ['reftable', 'tables.list'], ['reftable', '0x1-0x2-test.ref'], ['ORIG_HEAD'],
  ]) {
    const file = box.metadata(...parts);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.linkSync(canary, file);
    refuses(box.run(['init', '--no-git']), LINK_ERROR, file);
    fs.unlinkSync(file);
  }
  const packs = box.metadata('objects', 'pack');
  fs.rmdirSync(packs);
  fs.symlinkSync(outside, packs, WINDOWS ? 'junction' : 'dir');
  refuses(box.run(['init', '--no-git']), LINK_ERROR, packs);
  assert.equal(fs.existsSync(path.join(box.project, '.100x')), false);
  assert.equal(fs.readFileSync(canary, 'utf8'), 'Outside the project\n');
});

test('Claude reads a packed repository with a shared index and a registered worktree', (t) => {
  const box = fixture(t);
  box.git('init', '-q', '-b', 'main');
  box.addCommit();
  box.git('tag', '100x/build');
  box.git('tag', '100x/core');
  box.git('config', '--local', 'column.tag', 'always');
  box.git('worktree', 'add', '-q', '--detach', path.join(box.dir, 'other-tree'));
  box.git('update-index', '--split-index');
  box.git('repack', '-adq');
  box.git('pack-refs', '--all');
  assert.ok(fs.readdirSync(box.metadata()).some((name) => name.startsWith('sharedindex.')));
  assert.ok(fs.readdirSync(box.metadata('objects', 'pack')).some((name) => name.endsWith('.pack')));
  const init = succeeds(box.run(['init', '--no-git', '--json']));
  assert.equal(init.git.clean, true);
  const { git } = succeeds(box.run(['status', '--json']));
  assert.equal(git.branch, 'main');
  assert.match(git.last, /Fixture commit$/);
  assert.deepEqual(git.tags, ['100x/build', '100x/core']);

  const common = box.metadata('worktrees', 'other-tree', 'commondir');
  fs.writeFileSync(common, path.join(box.dir, 'unused-metadata') + '\n');
  refuses(box.run(['status', '--json']), /require local Git metadata/i);
});

test('Claude reads local reftables and checks their table names before using Git', (t) => {
  const box = fixture(t);
  const init = spawnSync('git', ['init', '-q', '--ref-format=reftable', '-b', 'main'], box.options);
  assert.ifError(init.error);
  if (init.status !== 0 && /unknown option .*ref-format/i.test(init.stderr)) return t.skip('Installed Git lacks reftable support');
  assert.equal(init.status, 0, init.stderr);
  box.addCommit();
  box.git('tag', '100x/build');
  succeeds(box.run(['init', '--no-git', '--json']));
  const { git } = succeeds(box.run(['status', '--json']));
  assert.equal(git.branch, 'main');
  assert.deepEqual(git.tags, ['100x/build']);

  const list = box.metadata('reftable', 'tables.list');
  fs.appendFileSync(list, '../external.ref\n');
  refuses(box.run(['status', '--json']), /require local Git metadata/i);
});

test('Scoped changed-code checks ignore the project’s diff order file', (t) => {
  const box = fixture(t);
  box.git('init', '-q', '-b', 'main');
  box.addCommit();
  box.git('config', '--local', 'diff.orderFile', path.join(box.dir, 'missing-order-file'));
  fs.appendFileSync(path.join(box.project, 'app.js'), 'export const next = 2;\n');
  box.git('add', 'app.js');
  const result = box.run(['verify', 'gaps', '--base', 'HEAD']);
  assert.equal(result.status, 1, result.stderr + result.stdout);
  assert.match(result.stdout, /NO RULE +app\.js/);
  assert.doesNotMatch(result.stdout + result.stderr, /coverage could not be established/i);
});
