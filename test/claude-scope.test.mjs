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
const PATH_ERROR = /keep their inputs and outputs in this project/i;

const read = (file) => fs.readFileSync(file, 'utf8');

function write(file, content, options) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, options);
}

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), '100x-claude-scope-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const home = path.join(dir, 'home');
  const parent = path.join(dir, 'parent');
  const project = path.join(parent, 'project');
  fs.mkdirSync(home);
  fs.mkdirSync(project, { recursive: true });
  const system = Object.fromEntries(['PATH', 'SystemRoot', 'WINDIR', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR']
    .filter((name) => process.env[name] !== undefined)
    .map((name) => [name, process.env[name]]));
  const env = {
    ...system, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, '.config'),
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  };
  const cli = (args, { cwd = project, variables = {} } = {}) => {
    const result = spawnSync(process.execPath, [BIN, ...args], { cwd, env: { ...env, ...variables }, encoding: 'utf8', timeout: 10000 });
    assert.ifError(result.error);
    assert.equal(result.signal, null, args.join(' '));
    return result;
  };
  const git = (args, cwd = project) => execFileSync('git', [
    '-c', 'user.name=Scope fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'commit.gpgsign=false', ...args,
  ], { cwd, env, encoding: 'utf8', timeout: 10000 }).trim();
  return {
    dir, home, parent, project, env, cli, git,
    run: (args, options) => cli(['claude', ...args], options),
    state: (...parts) => path.join(project, '.100x', ...parts),
  };
}

function succeeds(result) {
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return result.stdout.trim();
}

function refuses(result, reason, label) {
  assert.equal(result.status, 1, [label, result.stdout, result.stderr].filter(Boolean).join('\n'));
  assert.equal(result.stdout, '');
  assert.match(result.stderr, reason, label);
  return result.stderr;
}

function repository(box, { cwd = box.project, branch = 'fixture' } = {}) {
  box.git(['init', '-q', '-b', branch], cwd);
  write(path.join(cwd, 'app.txt'), `${branch} content\n`);
  box.git(['add', 'app.txt'], cwd);
  box.git(['commit', '-qm', `${branch} commit`], cwd);
}

test('Claude exposes only the scoped dispatcher commands', (t) => {
  const box = fixture(t);
  const version = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  assert.equal(succeeds(box.run(['version'])), version);
  assert.match(succeeds(box.run(['--help'])), /100x claude init --no-git/);
  const unsupported = [
    'install', 'registry', 'morning', 'night', 'watchdog', 'helper', 'review-call', 'review-run',
    'review-verify', 'ref', 'text', 'eval', 'validate', 'upstream', 'claude', 'constructor', '__proto__',
  ];
  for (const command of unsupported) {
    refuses(box.run([command, '--scope-test']), /Unsupported Claude command/i, command);
  }
  for (const command of ['prepare', 'version']) {
    refuses(box.run([command, '--scope-test']), /Unsupported Claude command/i, command);
  }
  assert.deepEqual(fs.readdirSync(box.home), []);
  assert.deepEqual(fs.readdirSync(box.project), []);
});

test('Claude rejects path flags and keeps the prompt check available', (t) => {
  const box = fixture(t);
  const outside = path.join(box.parent, 'outside.txt');
  succeeds(box.cli(['log', '--file', outside, 'build', 'standalone decision', 'fixture reason']));
  const original = read(outside);
  for (const args of [
    ['init'], ['init', '--no-git', box.parent], ['init', '--no-git', '..'],
    ['init', '--no-git', '--fresh'], ['init', '--no-git', '--track'], ['init', '--no-git=true'],
  ]) {
    refuses(box.run(args), /init --no-git in the current project/i, args.join(' '));
  }
  assert.deepEqual(fs.readdirSync(box.project), []);
  assert.equal(fs.existsSync(path.join(box.parent, '.100x')), false);

  // An older brief exercises the normal prompt checker without relying on prompt template text.
  write(box.state('project.md'), '# Fixture project\n\n## Goal\nShow a local counter.\n');
  const check = JSON.parse(succeeds(box.run(['prompt', 'check', '--json'])));
  assert.equal(check.ok, true);
  assert.equal(check.style, 'older');
  for (const args of [
    ['prompt'], ['prompt', 'show'], ['prompt', 'show', '--out', outside], ['prompt', 'check', '--with-brief'],
    ['prompt', 'check', '--where', box.parent], ['prompt', 'check', `--where=${box.parent}`],
    ['prompt', 'check', '--out', outside], ['prompt', 'check', `--out=${outside}`],
    ['log', '--file', outside, 'build', 'scoped decision', 'fixture reason'],
    ['log', `--file=${outside}`, '--tail', '1'],
    ['brief', '--out', outside], ['brief', `--out=${outside}`],
  ]) {
    refuses(box.run(args), PATH_ERROR, args.join(' '));
  }
  assert.equal(read(outside), original);
  assert.equal(fs.existsSync(box.state('decisions.tsv')), false);
  assert.deepEqual(fs.readdirSync(box.home), []);
});

test('Claude init stays in the selected folder and preserves an existing run', (t) => {
  const box = fixture(t);
  const parentBrief = path.join(box.parent, '.100x', 'project.md');
  const registry = path.join(box.home, '.100x', 'runs.jsonl');
  write(parentBrief, 'Parent project brief\n');
  write(registry, '{"id":"previous-run"}\n');
  refuses(box.run(['status']), /No run in this project/i);
  const result = JSON.parse(succeeds(box.run(['init', '--no-git', '--json'])));
  assert.equal(result.root, box.project);
  assert.equal(result.git.present, false);
  assert.equal(fs.existsSync(path.join(box.project, '.git')), false);
  assert.equal(read(box.state('.gitignore')), '*\n');
  assert.match(read(box.state('STATE.md')), /100x claude prompt check/);
  write(box.state('STATE.md'), 'Stage: 2 Build\nNext: check the app\nOpen risks: none\n');
  succeeds(box.run(['log', 'build', 'Keep the earlier state', 'Owner confirmed this step']));
  const savedState = read(box.state('STATE.md'));
  const savedDecisions = read(box.state('decisions.tsv'));
  const repeat = JSON.parse(succeeds(box.run(['init', '--no-git', '--json'])));
  assert.equal(repeat.existing, true);
  assert.deepEqual(repeat.created, []);
  assert.equal(read(box.state('STATE.md')), savedState);
  assert.equal(read(box.state('decisions.tsv')), savedDecisions);
  assert.equal(fs.existsSync(box.state('archive')), false);
  assert.equal(read(parentBrief), 'Parent project brief\n');
  assert.deepEqual(fs.readdirSync(path.dirname(parentBrief)), ['project.md']);
  assert.equal(read(registry), '{"id":"previous-run"}\n');
  assert.deepEqual(fs.readdirSync(path.dirname(registry)), ['runs.jsonl']);
});

test('Claude init does not select parent Git metadata and uses its own ignore file in a Git root', (t) => {
  const box = fixture(t);
  repository(box, { cwd: box.parent, branch: 'parent-fixture' });
  const exclude = path.join(box.parent, '.git', 'info', 'exclude');
  const index = path.join(box.parent, '.git', 'index');
  write(exclude, '# Keep this repository rule\n');
  const previousIndex = fs.readFileSync(index);
  refuses(box.run(['init', '--no-git']), /select the Git project root/i);
  assert.deepEqual(fs.readdirSync(box.project), []);
  assert.equal(read(exclude), '# Keep this repository rule\n');
  assert.equal(fs.existsSync(path.join(box.parent, '.100x')), false);

  const result = JSON.parse(succeeds(box.run(['init', '--no-git', '--json'], { cwd: box.parent })));
  assert.equal(result.root, box.parent);
  assert.equal(result.git.present, true);
  assert.equal(result.git.ignoresStateFolder, true);
  assert.match(box.git(['check-ignore', '-v', '.100x/decisions.tsv'], box.parent), /^\.100x\/\.gitignore:1:\*/);
  assert.equal(read(exclude), '# Keep this repository rule\n');
  assert.deepEqual(fs.readFileSync(index), previousIndex);
  assert.deepEqual(fs.readdirSync(box.home), []);
});

test('Claude init refuses an unsafe existing ignore file before writing run state', (t) => {
  const box = fixture(t);
  const ignore = box.state('.gitignore');
  write(ignore, '!STATE.md\n');
  refuses(box.run(['init', '--no-git']), /\.100x[\\/]\.gitignore/i);
  assert.equal(read(ignore), '!STATE.md\n');
  assert.deepEqual(fs.readdirSync(box.state()), ['.gitignore']);
});

test('a checkout cannot supply the private evidence key or its browser through a nested HOME', (t) => {
  const box = fixture(t);
  const nested = path.join(box.project, 'sub', 'home');
  const variables = { HOME: nested, USERPROFILE: nested };
  for (const args of [['prepare'], ['browsers', '--check'], ['init', '--no-git']]) {
    refuses(box.run(args, { variables }), /home directory outside/i);
  }
  assert.deepEqual(fs.readdirSync(box.project), []);
  fs.mkdirSync(nested, { recursive: true });
  refuses(box.run(['prepare'], { variables }), /home directory outside/i);
  assert.deepEqual(fs.readdirSync(nested), []);
});

test('browser inspection defaults to a check and rejects ambiguous installation flags', (t) => {
  const box = fixture(t);
  for (const args of [['browsers'], ['browsers', '--check']]) {
    const result = box.run(args);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /browser unavailable/i);
  }
  refuses(box.run(['browsers', '--check', '--install']), /only the owner/i);
  refuses(box.run(['browsers', '--install=true']), /only the owner/i);
  assert.deepEqual(fs.readdirSync(box.home), []);
  assert.deepEqual(fs.readdirSync(box.project), []);
});

test('Claude refuses tracked private state before writing notes even with an ignore rule', (t) => {
  const box = fixture(t);
  repository(box);
  write(box.state('tracked.md'), 'preexisting project content\n');
  box.git(['add', '.100x/tracked.md']);
  const index = path.join(box.project, '.git', 'index');
  const prior = fs.readFileSync(index);
  refuses(box.run(['init', '--no-git']), /Git already tracks/);
  assert.deepEqual(fs.readdirSync(box.state()), ['tracked.md']);
  assert.deepEqual(fs.readFileSync(index), prior);
});

test('a malformed run does not expose its text or suggest moving an owner file', (t) => {
  const box = fixture(t);
  succeeds(box.run(['init', '--no-git']));
  write(box.state('run.json'), 'PRIVATE-MALFORMED');
  for (const command of ['status', 'report', 'run']) {
    const message = refuses(box.run([command]), /Preserve the file/);
    assert.doesNotMatch(message, /PRIVATE-MALFORMED|move|`mv |100x run set/);
  }
  assert.equal(read(box.state('run.json')), 'PRIVATE-MALFORMED');
});

test('a damaged handoff does not invite the agent to remove it or resume', (t) => {
  const box = fixture(t);
  succeeds(box.run(['init', '--no-git']));
  write(box.state('handoff.json'), 'broken record');
  const status = succeeds(box.run(['status']));
  assert.match(status, /DAMAGED.*Preserve/i);
  assert.doesNotMatch(status, /move it aside|continue from|100x-continue/i);
  assert.equal(read(box.state('handoff.json')), 'broken record');
});

test('Claude ignores standalone state paths and Git environment redirection', (t) => {
  const box = fixture(t);
  const other = path.join(box.dir, 'other');
  fs.mkdirSync(other);
  repository(box, { branch: 'selected-fixture' });
  repository(box, { cwd: other, branch: 'other-fixture' });
  const otherGit = path.join(other, '.git');
  const redirected = path.join(box.dir, 'redirected');
  const decisions = path.join(redirected, 'decisions.tsv');
  const config = path.join(redirected, 'gitconfig');
  write(decisions, 'Unrelated decisions\n');
  write(config, 'not a Git configuration\n');
  write(path.join(box.home, '.gitconfig'), 'not a Git configuration\n');
  const variables = {
    X100_HOME: redirected, X100_DECISIONS: decisions, X100_ROOT: other,
    X100_SKILLS_DIR: path.join(redirected, 'skills'),
    GIT_DIR: otherGit, GIT_COMMON_DIR: otherGit, GIT_WORK_TREE: other,
    GIT_INDEX_FILE: path.join(otherGit, 'index'), GIT_OBJECT_DIRECTORY: path.join(otherGit, 'objects'),
    GIT_ALTERNATE_OBJECT_DIRECTORIES: path.join(otherGit, 'objects'),
    GIT_CONFIG: config, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_SYSTEM: config, GIT_CONFIG_NOSYSTEM: '0',
    GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'include.path', GIT_CONFIG_VALUE_0: config,
    GIT_CONFIG_PARAMETERS: 'not a Git configuration parameter',
  };
  const init = JSON.parse(succeeds(box.run(['init', '--no-git', '--json'], { variables })));
  assert.equal(init.root, box.project);
  assert.equal(init.git.branch, 'selected-fixture');
  succeeds(box.run(['log', 'build', 'Selected decision', 'Local fixture evidence'], { variables }));
  assert.match(succeeds(box.run(['log', '--tail', '1'], { variables })), /Selected decision/);
  const status = JSON.parse(succeeds(box.run(['status', '--json'], { variables })));
  assert.equal(status.git.branch, 'selected-fixture');
  assert.match(status.git.last, /selected-fixture commit$/);
  assert.equal(status.git.dirty, 0);
  assert.match(read(box.state('decisions.tsv')), /Selected decision/);
  assert.equal(read(decisions), 'Unrelated decisions\n');
  assert.deepEqual(fs.readdirSync(redirected).sort(), ['decisions.tsv', 'gitconfig']);
  assert.deepEqual(fs.readdirSync(box.home), ['.gitconfig']);
  assert.equal(fs.existsSync(path.join(other, '.100x')), false);
});

test('Claude refuses Git configuration that delegates reads or starts a helper', (t) => {
  const box = fixture(t);
  repository(box);
  const config = path.join(box.project, '.git', 'config');
  const original = read(config);
  const outside = path.join(box.dir, 'outside-git-setting');
  for (const [key, value] of [
    ['include.path', outside],
    ['includeIf.gitdir:./*.path', outside],
    ['filter.fixture.process', outside],
    ['core.worktree', box.parent],
    ['core.attributesFile', outside],
    ['core.excludesFile', outside],
    ['extensions.partialClone', 'fixture'],
    ['remote.fixture.promisor', 'true'],
  ]) {
    write(config, original);
    box.git(['config', '--local', key, value]);
    refuses(box.run(['init', '--no-git']), /Git configuration/i, key);
    assert.equal(fs.existsSync(box.state()), false, key);
  }
  assert.equal(fs.existsSync(outside), false);
});

test('Claude refuses external Git metadata files', (t) => {
  const box = fixture(t);
  const external = path.join(box.project, '.git');
  write(external, 'gitdir: ../outside-git\n');
  refuses(box.run(['init', '--no-git']), /external Git metadata/i);
  fs.rmSync(external);
  repository(box);
  for (const name of ['commondir', 'config.worktree', 'objects/info/alternates', 'objects/info/http-alternates']) {
    const metadata = path.join(external, name);
    write(metadata, `${box.parent}\n`);
    refuses(box.run(['init', '--no-git']), /require local Git metadata/i, name);
    fs.rmSync(metadata);
  }
  assert.equal(fs.existsSync(box.state()), false);
});

test('Claude rejects links inside Git reference and log folders', (t) => {
  const box = fixture(t);
  repository(box);
  const outside = path.join(box.dir, 'outside');
  const canary = path.join(outside, 'ref.txt');
  const commit = box.git(['rev-parse', 'HEAD']) + '\n';
  write(canary, commit);
  const linkedRef = path.join(box.project, '.git', 'refs', 'heads', 'linked-ref');
  fs.mkdirSync(path.dirname(linkedRef), { recursive: true });
  fs.linkSync(canary, linkedRef);
  refuses(box.run(['init', '--no-git']), LINK_ERROR);
  fs.unlinkSync(linkedRef);

  const linkedLog = path.join(box.project, '.git', 'logs', 'refs', 'linked-log');
  fs.mkdirSync(path.dirname(linkedLog), { recursive: true });
  fs.symlinkSync(outside, linkedLog, WINDOWS ? 'junction' : 'dir');
  refuses(box.run(['init', '--no-git']), LINK_ERROR);
  assert.equal(fs.existsSync(box.state()), false);
  assert.equal(read(canary), commit);
});

test('Claude Git ignores project PATH entries and disables fsmonitor', { skip: WINDOWS }, (t) => {
  const box = fixture(t);
  repository(box);
  const gitDir = path.join(box.project, '.git');
  const tools = path.join(gitDir, 'fixture-bin');
  const alias = path.join(box.dir, 'fixture-bin-link');
  write(path.join(tools, 'git'), '#!/bin/sh\n: > .fixture-git-called\nexit 91\n', { mode: 0o755 });
  write(path.join(box.project, 'git'), '#!/bin/sh\n: > .fixture-git-called\nexit 91\n', { mode: 0o755 });
  box.git(['add', 'git']);
  box.git(['commit', '-qm', 'PATH fixture']);
  fs.symlinkSync(tools, alias, 'dir');
  const monitor = path.join(gitDir, 'fixture-monitor');
  write(monitor, '#!/bin/sh\n: > .fixture-monitor-called\nexit 1\n', { mode: 0o755 });
  box.git(['config', '--local', 'core.fsmonitor', monitor]);
  const untrusted = [tools, alias, '.git/fixture-bin', ''].join(path.delimiter);
  refuses(box.run(['init', '--no-git'], { variables: { PATH: untrusted } }), /Git configuration|trusted PATH/i);
  const variables = { PATH: untrusted + path.delimiter + box.env.PATH };
  succeeds(box.run(['init', '--no-git'], { variables }));
  const status = JSON.parse(succeeds(box.run(['status', '--json'], { variables })));
  assert.equal(status.git.branch, 'fixture');
  assert.equal(status.git.dirty, 0);
  assert.equal(fs.existsSync(path.join(box.project, '.fixture-git-called')), false);
  assert.equal(fs.existsSync(path.join(box.project, '.fixture-monitor-called')), false);
});

test('Claude cannot use its home, installation folder or installation records as a project', (t) => {
  const box = fixture(t);
  const tool = path.join(box.home, '.100x');
  const inside = path.join(tool, 'example');
  fs.mkdirSync(inside, { recursive: true });
  for (const cwd of [box.home, tool, inside]) {
    refuses(box.run(['init', '--no-git'], { cwd }), /intended project folder/i, cwd);
  }
  write(box.state('install.json'), '{}\n');
  refuses(box.run(['init', '--no-git']), /installation folder/i);
  assert.deepEqual(fs.readdirSync(box.state()), ['install.json']);
  assert.deepEqual(fs.readdirSync(box.home), ['.100x']);
  assert.deepEqual(fs.readdirSync(tool), ['example']);
  assert.deepEqual(fs.readdirSync(inside), []);
});

test('Claude rejects linked project state, verification folders and Git metadata', (t) => {
  const box = fixture(t);
  const outside = path.join(box.dir, 'outside');
  const canary = path.join(outside, 'canary.txt');
  write(canary, 'Outside the selected project\n');
  for (const file of [box.state(), path.join(box.project, 'verify'), path.join(box.project, '.git')]) {
    fs.symlinkSync(outside, file, WINDOWS ? 'junction' : 'dir');
    refuses(box.run(['init', '--no-git']), LINK_ERROR, file);
    fs.unlinkSync(file);
  }
  const packageFile = path.join(box.project, 'package.json');
  fs.linkSync(canary, packageFile);
  refuses(box.run(['init', '--no-git']), LINK_ERROR);
  assert.equal(fs.existsSync(box.state()), false);
  fs.unlinkSync(packageFile);
  succeeds(box.run(['init', '--no-git']));
  const decisions = box.state('decisions.tsv');
  fs.unlinkSync(decisions);
  fs.linkSync(canary, decisions);
  refuses(box.run(['log', 'build', 'Outside write', 'Fixture reason']), LINK_ERROR);
  assert.equal(read(canary), 'Outside the selected project\n');
  assert.deepEqual(fs.readdirSync(outside), ['canary.txt']);
});

test('Claude refuses a dangling symbolic link deep inside the state folder', { skip: WINDOWS }, (t) => {
  const box = fixture(t);
  succeeds(box.run(['init', '--no-git']));
  const pathOutside = path.join(box.dir, 'missing.png');
  const archive = box.state('review', 'round-1');
  fs.mkdirSync(archive);
  fs.symlinkSync(pathOutside, path.join(archive, 'evidence.png'), 'file');
  refuses(box.run(['status']), LINK_ERROR);
  assert.equal(fs.existsSync(pathOutside), false);
});

test('Only explicit Claude prepare creates the owner key and repeating it preserves the key', (t) => {
  const box = fixture(t);
  const ownerDir = path.join(box.home, '.100x');
  const key = path.join(ownerDir, 'audit.key');
  const redirected = path.join(box.dir, 'redirected-key');
  const variables = { X100_HOME: redirected, X100_SKILLS_DIR: path.join(box.dir, 'other-skills') };
  succeeds(box.run(['init', '--no-git'], { variables }));
  refuses(box.run(['proof', 'start', 'fix', 'A fixture task'], { variables }), /owner.*100x claude prepare/i);
  refuses(box.run(['shots', 'http://127.0.0.1:12345'], { variables }), /owner.*100x claude prepare/i);
  assert.deepEqual(fs.readdirSync(box.home), []);

  const first = succeeds(box.run(['prepare'], { variables }));
  assert.match(first, /private evidence key/i);
  const initial = read(key);
  const stat = fs.statSync(key);
  assert.match(initial, /^[a-f0-9]{64}\n$/);
  assert.ok(!first.includes(initial.trim()));
  assert.equal(stat.nlink, 1);
  if (!WINDOWS) assert.equal(stat.mode & 0o077, 0);
  succeeds(box.run(['prepare'], { variables }));
  assert.equal(read(key), initial);
  assert.equal(fs.statSync(key).mtimeMs, stat.mtimeMs);
  assert.deepEqual(fs.readdirSync(ownerDir), ['audit.key']);
  assert.deepEqual(fs.readdirSync(box.home), ['.100x']);
  assert.equal(fs.existsSync(redirected), false);
  assert.equal(fs.existsSync(variables.X100_SKILLS_DIR), false);
  assert.equal(fs.existsSync(box.state('audit.key')), false);
});

test('Claude prepare refuses linked owner storage and leaves the target alone', (t) => {
  const box = fixture(t);
  const ownerDir = path.join(box.home, '.100x');
  const outside = path.join(box.dir, 'outside');
  const externalKey = path.join(outside, 'audit.key');
  const fixtureKey = 'a'.repeat(64) + '\n';
  write(externalKey, fixtureKey);
  fs.symlinkSync(outside, ownerDir, WINDOWS ? 'junction' : 'dir');
  refuses(box.run(['prepare']), LINK_ERROR);
  fs.unlinkSync(ownerDir);

  fs.mkdirSync(ownerDir);
  fs.linkSync(externalKey, path.join(ownerDir, 'audit.key'));
  refuses(box.run(['prepare']), LINK_ERROR);
  assert.equal(read(externalKey), fixtureKey);
  assert.deepEqual(fs.readdirSync(outside), ['audit.key']);
});

test('Claude handoff saves a local boundary and resumes only with confirmation', (t) => {
  const box = fixture(t);
  repository(box);
  succeeds(box.run(['init', '--no-git']));
  const state = 'Stage: 2 Build\nNext: check the counter\nOpen risks: none\n';
  const note = `${state}
## What changed
Added the counter fixture.

## First action
Run \`node --version\` in the fixture.

## Read first
Read app.txt.

## Tried and failed
The first label was too long.

## Evidence
The local fixture commit.
`;
  write(box.state('STATE.md'), state);
  write(box.state('HANDOFF.md'), note);
  const guidance = /100x-continue|open a new clean session|100x watchdog|delete (?:the|that) scheduled task/i;
  assert.deepEqual(JSON.parse(succeeds(box.run(['handoff', 'check', '--json']))), { handoff: false });
  assert.doesNotMatch(succeeds(box.run(['handoff', 'request', '--note', 'Owner chose to pause'])), guidance);
  assert.deepEqual(JSON.parse(succeeds(box.run(['handoff', 'check', '--json']))), { handoff: true });
  const done = succeeds(box.run(['handoff', 'done']));
  assert.match(done, /owner chooses when to resume/i);
  assert.doesNotMatch(done, guidance);
  assert.deepEqual(JSON.parse(succeeds(box.run(['handoff', 'status', '--json']))), { status: 'pending' });

  const pending = box.state('handoff.json');
  const record = read(pending);
  for (const action of ['check', 'done']) {
    const message = refuses(box.run(['handoff', action]), /already pending/i);
    assert.doesNotMatch(message, guidance);
  }
  refuses(box.run(['handoff', 'resume']), /confirm.*owner.*--confirmed/i);
  assert.equal(read(pending), record);
  assert.equal(read(box.state('HANDOFF.md')), note);
  assert.equal(fs.existsSync(box.state('handoffs')), false);

  const watchdog = box.state('watchdog.json');
  const task = '{"scheduledTaskId":"fixture-task"}\n';
  write(watchdog, task);
  const blocked = refuses(box.run(['handoff', 'resume', '--confirmed']), /scheduled task.*owner/i);
  assert.doesNotMatch(blocked, guidance);
  assert.doesNotMatch(blocked, /fixture-task/);
  assert.equal(read(watchdog), task);
  assert.equal(read(pending), record);
  fs.unlinkSync(watchdog);

  const id = JSON.parse(record).id;
  const archive = box.state('handoffs', `${id}.md`);
  const resumed = succeeds(box.run(['handoff', 'resume', '--confirmed']));
  assert.match(resumed, /Archived handoff/i);
  assert.doesNotMatch(resumed, guidance);
  assert.doesNotMatch(resumed, /node --version/);
  assert.equal(read(archive), note);
  assert.equal(fs.existsSync(pending), false);
  assert.equal(fs.existsSync(box.state('HANDOFF.md')), false);
  const decisions = read(box.state('decisions.tsv'));
  assert.match(decisions, /Resumed handoff/);
  assert.match(succeeds(box.run(['handoff', 'resume', '--confirmed'])), /No pending handoff/i);
  assert.equal(read(box.state('decisions.tsv')), decisions);
  assert.deepEqual(fs.readdirSync(box.home), []);
});
