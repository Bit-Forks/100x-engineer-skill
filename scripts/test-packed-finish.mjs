import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ROOT, sandbox } from '../test/helpers.mjs';
import { makeProject, PNG, runJson, writeShot } from '../test/projects.mjs';

const [entry, ...extra] = process.argv.slice(2);
assert.ok(entry && path.isAbsolute(entry) && path.basename(entry) === '100x.mjs' && path.basename(path.dirname(entry)) === 'bin' && !extra.length,
  'Usage: node scripts/test-packed-finish.mjs <absolute installed package bin/100x.mjs>');
const bin = fs.realpathSync.native(entry);
const checkout = fs.realpathSync.native(ROOT);
function outsideCheckout(file) {
  const relative = path.relative(checkout, file);
  return relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative);
}
assert.ok(outsideCheckout(bin) && fs.statSync(bin).isFile(), 'Use a package installed outside the checkout');
assert.ok(outsideCheckout(fs.realpathSync.native(os.tmpdir())), 'Use a temporary directory outside the checkout');

const cleanPath = (process.env.PATH ?? '').split(path.delimiter).filter((dir) =>
  path.isAbsolute(dir) && !['100x', '100x.cmd', '100x.exe', '100x.bat'].some((name) => fs.existsSync(path.join(dir, name)))).join(path.delimiter);
assert.ok(cleanPath, 'Git must be available on PATH without a preinstalled 100x');

function run(box, file, args, { status = 0, env, input } = {}) {
  const result = spawnSync(file, args, {
    cwd: box.project, env: { ...box.env, ...env }, input, encoding: 'utf8', timeout: 15_000, windowsHide: true,
  });
  assert.ifError(result.error);
  assert.equal(result.status, status, `${file} ${args.map((arg) => JSON.stringify(arg)).join(' ')}\n${result.stdout}${result.stderr}`);
  return result;
}

const cli = (box, args, options) => run(box, process.execPath, [bin, ...args], options);
const git = (box, ...args) => run(box, 'git', args).stdout.trim();
const stage = ['finish', '--check', '--stage', 'must-not-break'];
const check = ['finish', '--check'];

function checks(box, options) {
  return [stage, check].map((args) => {
    const result = cli(box, args, options);
    assert.equal(result.stderr, '', result.stderr);
    return result.stdout;
  });
}

function project(t, options = {}) {
  const box = sandbox();
  t.after(box.cleanup);
  const { HOME, USERPROFILE, X100_HOME, X100_SKILLS_DIR } = box.env;
  box.env = {
    ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot, ComSpec: process.env.ComSpec, PATHEXT: '.EXE;.CMD' } : {}),
    HOME, USERPROFILE, X100_HOME, X100_SKILLS_DIR, PATH: cleanPath,
    APPDATA: path.join(box.home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(box.home, 'AppData', 'Local'),
    XDG_CONFIG_HOME: path.join(box.home, '.config'), TMP: box.dir, TEMP: box.dir, TMPDIR: box.dir,
    GIT_CONFIG_NOSYSTEM: '1', GIT_CEILING_DIRECTORIES: box.dir, GIT_ALLOW_PROTOCOL: '', GIT_OPTIONAL_LOCKS: '0',
  };
  git(box, 'init', '-q', '--template=', '-b', 'main');
  if (options) {
    // The fixture helper merges the parent environment into its setup commands. Drop it before seeding the run.
    const cleared = Object.fromEntries(Object.keys(process.env).map((name) => [name, undefined]));
    makeProject({ ...box, env: { ...cleared, ...box.env } }, options);
  }
  return box;
}

function snapshot({ dir }) {
  return Object.fromEntries(fs.readdirSync(dir, { recursive: true, withFileTypes: true }).map((entry) => {
    const file = path.join(entry.parentPath, entry.name);
    const { mode, mtimeMs } = fs.lstatSync(file);
    const value = entry.isFile() ? createHash('sha256').update(fs.readFileSync(file)).digest('hex') : entry.isSymbolicLink() ? fs.readlinkSync(file) : '';
    return [path.relative(dir, file), { mode, mtimeMs, value }];
  }));
}

test('omitted stage and must-not-break succeed while empty stages are read-only refusals', (t) => {
  const box = project(t);
  const before = snapshot(box);
  assert.match(cli(box, stage).stdout, /^ready for the review$/m);
  assert.match(cli(box, check).stdout, /^ready to finish$/m);
  for (const flags of [[], ['--check'], ['--show']]) {
    const result = cli(box, ['finish', ...flags, '--stage='], { status: 1 });
    assert.match(result.stderr, /--stage (?:names|takes)|--show .*takes no other flag/);
    assert.equal(result.stdout, '');
    assert.deepEqual(snapshot(box), before);
  }
  assert.match(cli(box, ['finish']).stdout, /^Glow: ready to ship\./);
  for (const name of ['finished.json', 'REPORT.md', 'REPORT.html']) assert.ok(fs.existsSync(path.join(box.project, '.100x', name)), name);
  assert.ok(fs.existsSync(path.join(box.env.X100_HOME, 'runs.jsonl')), 'the finished run is registered');
  const closed = snapshot(box);
  assert.match(cli(box, ['finish', '--show', '--stage='], { status: 1 }).stderr, /--show .*takes no other flag/);
  assert.deepEqual(snapshot(box), closed);
});

test('only tags owned by this run count toward polish passes', (t) => {
  const box = project(t, { run: runJson({ tagPrefix: '100x/second' }) });
  // Tag names are what the checks count; an object gives these real tags a target in the disposable repository.
  const target = run(box, 'git', ['hash-object', '-w', '--stdin'], { input: 'packaged finish fixture\n' }).stdout.trim();
  for (const pass of [1, 2, 3]) git(box, 'tag', `100x/glow/polish-${pass}`, target);
  git(box, 'tag', '100x/second/child/polish-2', target);
  for (const out of checks(box)) assert.match(out, /3 polish passes but git has 0 polish tags/);
  for (const pass of [1, 2, 3]) git(box, 'tag', `100x/second/polish-${pass}`, target);
  for (const out of checks(box)) assert.doesNotMatch(out, /polish tags/);
  cli(box, ['run', 'unset', 'tagPrefix']);
  for (const out of checks(box)) assert.match(out, /0 polish tags.*(?:ownership|prefix)/i);
});

test('unavailable Git discovery warns once and a successful empty discovery is quiet', (t) => {
  const box = project(t);
  const warning = /changed-code coverage could not be established/g;
  for (const out of checks(box)) assert.doesNotMatch(out, warning);
  for (const out of checks(box, { env: { PATH: box.home } })) assert.equal((out.match(warning) ?? []).length, 1, out);
  const brokenIndex = path.join(box.home, 'broken-index');
  fs.writeFileSync(brokenIndex, 'broken');
  for (const out of checks(box, { env: { GIT_INDEX_FILE: brokenIndex } })) assert.equal((out.match(warning) ?? []).length, 1, out);
});

test('missing and invalid polishPasses are validation errors', (t) => {
  const box = project(t);
  const file = path.join(box.project, '.100x', 'run.json');
  cli(box, ['run', 'unset', 'polishPasses']);
  for (const value of [undefined, -1, 1.25, '3', null]) {
    if (value !== undefined) fs.writeFileSync(file, JSON.stringify(runJson({ polishPasses: value })));
    for (const out of checks(box, { status: 1 })) {
      assert.match(out, /^error polishPasses must be a whole number/m);
      assert.doesNotMatch(out, /^ready /m);
    }
  }
  fs.writeFileSync(file, JSON.stringify(runJson({ polishPasses: 2 ** 40 })));
  assert.match(cli(box, stage, { status: 1 }).stdout, /1099511627776 polish passes but \.100x holds 3 passes/);
});

test('a polish pass needs a readable screenshot', (t) => {
  const box = project(t);
  const shot = writeShot(box.project, 'pass-2');
  const dir = path.dirname(shot);
  fs.rmSync(dir, { recursive: true });
  fs.mkdirSync(dir);
  for (const out of checks(box, { status: 1 })) assert.match(out, /^error polish pass-2 has .*no pictures/m);
  fs.writeFileSync(shot, '');
  fs.writeFileSync(path.join(dir, 'contact-sheet.png'), PNG);
  for (const out of checks(box, { status: 1 })) assert.match(out, /^error polish pass-2 has .*no pictures/m);
  writeShot(box.project, 'pass-2');
  const [gate, final] = checks(box);
  assert.match(gate, /^ready for the review$/m);
  assert.match(final, /^ready to finish$/m);
});

test('init and init --fresh leave missing run.json as a clean validation error', (t) => {
  const box = project(t, null);
  for (const flags of [[], ['--fresh']]) {
    cli(box, ['init', '--no-git', ...flags]);
    const before = snapshot(box);
    for (const out of checks(box, { status: 1 })) {
      assert.match(out, /^error \.100x\/run\.json does not exist\. Create it with .*100x run set title/m);
      assert.doesNotMatch(out, /(?:^ready )|TypeError|at checkStage/m);
      assert.deepEqual(snapshot(box), before);
    }
    if (!flags.length) cli(box, ['run', 'set', 'title', 'test']);
  }
});
