import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runProgram } from '../lib/proc.mjs';

const ROOT = fs.realpathSync.native(fileURLToPath(new URL('..', import.meta.url)));
const WINDOWS = process.platform === 'win32';
const PACKAGE = '100x-engineer-skill';
const CORE = ['100x', '100x-setup', '100x-cook'];
const CLAUDE_CALL = /`\/100x` in Claude Code/;
const CLAUDE_FIX = /`100x install --also claude`/;
const npmName = WINDOWS ? 'npm.cmd' : 'npm';
const npm = [path.dirname(process.execPath), ...(process.env.PATH ?? '').split(path.delimiter)].filter((dir) => path.isAbsolute(dir))
  .map((dir) => path.join(dir, npmName)).find((file) => fs.existsSync(file));

function run(file, args, options, status = 0) {
  const result = runProgram(file, args, { ...options, encoding: 'utf8', timeout: 60_000 });
  assert.ifError(result.error);
  assert.equal(result.status, status, `${path.basename(file)} ${args.join(' ')}\n${result.stdout}${result.stderr}`);
  return result.stdout;
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

const readJSON = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const skillFile = (dir, name) => path.join(dir, name, 'SKILL.md');
const absent = (file) => assert.equal(fs.lstatSync(file, { throwIfNoEntry: false }), undefined, `${file} should be absent`);

// Inspect the home without following its links into the package. npm's cache and logs live outside this tree.
function snapshot(dir) {
  const entries = {};
  function walk(at) {
    for (const name of fs.readdirSync(at)) {
      const file = path.join(at, name);
      const stat = fs.lstatSync(file);
      const rel = path.relative(dir, file);
      if (stat.isSymbolicLink()) entries[rel] = `link ${fs.readlinkSync(file)}`;
      else if (stat.isDirectory()) {
        entries[rel] = 'directory';
        walk(file);
      } else entries[rel] = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    }
  }
  walk(dir);
  return entries;
}

function checkSkills(dir, pkg, { copies = [] } = {}) {
  for (const [name, source] of pkg.skills) {
    const skill = path.join(dir, name);
    assert.deepEqual(fs.readFileSync(skillFile(dir, name)), fs.readFileSync(path.join(source, 'SKILL.md')), `${skill} matches the package`);
    if (copies.includes(name)) assert.ok(fs.lstatSync(skill).isDirectory(), `${skill} stays a copy`);
    else {
      assert.ok(fs.lstatSync(skill).isSymbolicLink(), `${skill} is linked`);
      assert.equal(fs.realpathSync.native(skill), fs.realpathSync.native(source), `${skill} points into the npm package`);
    }
  }
}

function doctor(box, pkg) {
  const checks = JSON.parse(box.cli(pkg, ['doctor', '--json']));
  assert.equal(checks.find((row) => row.name === 'on PATH')?.status, 'ok', 'doctor sees the npm launcher on PATH');
  return checks;
}

function warnClaude(box, pkg) {
  const row = doctor(box, pkg).find((check) => check.name === 'app folders');
  assert.equal(row?.status, 'warn', 'doctor warns about the missing direct Claude skills');
  assert.match(row.detail, /Claude Code/);
  assert.match(row.fix, CLAUDE_FIX);
}

function readyClaude(box, pkg, options) {
  checkSkills(box.claude, pkg, options);
  const checks = doctor(box, pkg);
  assert.deepEqual(checks.filter((row) => row.status !== 'ok' && ['app folders', 'app links'].includes(row.name)), []);
}

async function verify(archive) {
  assert.ok(npm, 'npm is required to verify a packed install');
  const temp = fs.realpathSync.native(os.tmpdir());
  const relative = path.relative(ROOT, temp);
  assert.ok(relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative), 'the temporary directory must be outside the checkout');
  const scratch = fs.mkdtempSync(path.join(temp, '100x packed '));
  try {
    const cwd = path.join(scratch, 'outside checkout');
    const tools = path.join(scratch, 'tools');
    const configs = path.join(scratch, 'npm configs');
    const userconfig = path.join(configs, 'user.npmrc');
    const globalconfig = path.join(configs, 'global.npmrc');
    fs.mkdirSync(cwd);
    fs.mkdirSync(tools);
    write(userconfig, '');
    write(globalconfig, '');
    // Expose only Node and the tested prefix to the CLI. A host 100x may be beside the host Node.
    if (WINDOWS) fs.copyFileSync(process.execPath, path.join(tools, 'node.exe'));
    else fs.symlinkSync(process.execPath, path.join(tools, 'node'));

    function box(label) {
      const home = path.join(scratch, label);
      const state = path.join(home, '.100x');
      const shared = path.join(home, '.agents', 'skills');
      const claude = path.join(home, '.claude', 'skills');
      fs.mkdirSync(home);
      const env = {
        ...(WINDOWS ? { SystemRoot: process.env.SystemRoot, ComSpec: process.env.ComSpec, PATHEXT: '.EXE;.CMD' } : {}),
        HOME: home, USERPROFILE: home,
        APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
        X100_HOME: state, X100_SKILLS_DIR: shared,
        TMP: scratch, TEMP: scratch, TMPDIR: scratch,
      };
      return {
        home, state, shared, claude, env,
        cli: (pkg, args, status) => run(pkg.launcher, args, { cwd, env: { ...env, PATH: [pkg.bin, tools].join(path.delimiter) } }, status),
      };
    }

    const npmHome = box('npm home');
    function npmRun(prefix, ...args) {
      return run(npm, args, { cwd, env: {
        ...npmHome.env,
        PATH: (WINDOWS ? [tools] : [tools, '/usr/bin', '/bin']).join(path.delimiter),
        npm_config_prefix: prefix, npm_config_cache: path.join(scratch, 'npm cache'),
        npm_config_userconfig: userconfig, npm_config_globalconfig: globalconfig,
        npm_config_update_notifier: 'false', npm_config_audit: 'false', npm_config_fund: 'false',
      } });
    }

    function pack(from) {
      const packed = JSON.parse(npmRun(path.join(scratch, 'pack prefix'), 'pack', from, '--offline', '--ignore-scripts', '--json', '--pack-destination', scratch));
      const [info] = Array.isArray(packed) ? packed : Object.values(packed);
      assert.equal(typeof info?.filename, 'string', 'npm reports the packed archive filename');
      return path.join(scratch, info.filename);
    }

    function npmInstall(label, tarball) {
      const prefix = path.join(scratch, label);
      npmRun(prefix, 'install', '-g', '--offline', '--ignore-scripts', tarball);
      const bin = WINDOWS ? prefix : path.join(prefix, 'bin');
      const launcher = path.join(bin, WINDOWS ? '100x.cmd' : '100x');
      const dir = path.join(prefix, ...(WINDOWS ? [] : ['lib']), 'node_modules', PACKAGE);
      const { name, version } = readJSON(path.join(dir, 'package.json'));
      assert.equal(name, PACKAGE);
      const skills = new Map(fs.readdirSync(path.join(dir, 'skills'), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => [entry.name, path.join(dir, 'skills', entry.name)]));
      for (const skill of CORE) assert.ok(skills.has(skill), `${skill} is in the package`);
      skills.set('unslop-text', path.join(dir, 'vendor', 'unslop-text'));
      assert.ok(fs.statSync(launcher).isFile(), `${launcher} was installed by npm`);
      return { bin, launcher, dir, version, skills };
    }

    let tarball;
    if (archive) {
      tarball = path.join(scratch, 'candidate.tgz');
      fs.copyFileSync(archive, tarball);
    } else tarball = pack(ROOT);
    const pkg = npmInstall('main prefix', tarball);
    const installClaude = ['install', '--also', 'claude'];

    await test('plain install reaches shared skills and names the fix for an empty Claude folder', () => {
      const user = box('empty Claude');
      fs.mkdirSync(path.dirname(user.claude));
      assert.equal(user.cli(pkg, ['version']).trim(), pkg.version);
      const output = user.cli(pkg, ['install']);
      assert.match(output, CLAUDE_FIX);
      assert.doesNotMatch(output, CLAUDE_CALL);
      checkSkills(user.shared, pkg);
      absent(user.claude);
      warnClaude(user, pkg);

      assert.match(user.cli(pkg, installClaude), CLAUDE_CALL);
      readyClaude(user, pkg);
    });

    await test('--also all leaves an absent Claude folder alone', () => {
      const user = box('all without Claude');
      const args = ['install', '--also', 'all'];
      assert.doesNotMatch(user.cli(pkg, args), CLAUDE_CALL);
      assert.deepEqual(JSON.parse(user.cli(pkg, [...args, '--json'])).also, []);
      absent(path.dirname(user.claude));
      checkSkills(user.shared, pkg);
      assert.equal(doctor(user, pkg).find((row) => row.name === 'app folders'), undefined);
    });

    await test('explicit Claude is planned without changes, works from an absent folder, and repairs a lost link', () => {
      const user = box('explicit Claude');
      const before = snapshot(user.home);
      const plan = JSON.parse(user.cli(pkg, [...installClaude, '--dry-run', '--json']));
      assert.equal(plan.dryRun, true);
      for (const name of CORE) assert.ok(plan.events.some((event) => event.path === path.join(user.claude, name) && event.status === 'would link'), `plans ${name} for Claude`);
      assert.deepEqual(snapshot(user.home), before);

      assert.match(user.cli(pkg, installClaude), CLAUDE_CALL);
      readyClaude(user, pkg);
      const repeated = JSON.parse(user.cli(pkg, [...installClaude, '--json']));
      assert.ok(repeated.events.length >= pkg.skills.size);
      assert.deepEqual([...new Set(repeated.events.filter((event) => event.kind !== 'path').map((event) => event.status))], ['unchanged']);

      fs.rmSync(path.join(user.claude, '100x-cook'), { recursive: true, force: true });
      const checks = doctor(user, pkg);
      const lost = checks.find((row) => row.name === 'app links');
      assert.equal(lost?.status, 'warn');
      assert.match(lost.detail, /100x-cook/);
      assert.ok(!checks.some((row) => row.name === 'app folders' && row.status === 'warn'));
      assert.match(user.cli(pkg, installClaude), CLAUDE_CALL);
      readyClaude(user, pkg);
    });

    await test('partial or stale Claude copies do not count as ready, and matching copies are accepted', () => {
      const user = box('Claude copies');
      const router = path.join(user.claude, '100x');
      fs.mkdirSync(user.claude, { recursive: true });
      fs.cpSync(pkg.skills.get('100x'), router, { recursive: true });
      assert.doesNotMatch(user.cli(pkg, ['install']), CLAUDE_CALL);
      warnClaude(user, pkg);

      for (const name of CORE.slice(1)) fs.cpSync(pkg.skills.get(name), path.join(user.claude, name), { recursive: true });
      assert.ok(!doctor(user, pkg).some((row) => row.name === 'app folders' && row.status === 'warn'));
      const file = skillFile(user.claude, '100x');
      const original = fs.readFileSync(file);
      fs.appendFileSync(file, '\nOlder skill.\n');
      warnClaude(user, pkg);
      const before = snapshot(user.home);
      const refused = JSON.parse(user.cli(pkg, [...installClaude, '--json'], 1));
      assert.equal(refused.ok, false);
      assert.ok(refused.events.some((event) => event.path === router));
      assert.deepEqual(snapshot(user.home), before);

      fs.writeFileSync(file, original);
      assert.match(user.cli(pkg, installClaude), CLAUDE_CALL);
      readyClaude(user, pkg, { copies: CORE });
    });

    await test('a real folder blocks explicit Claude setup and keeps its files even with --force', () => {
      const user = box('Claude has a real folder');
      const conflict = path.join(user.claude, '100x-cook');
      write(path.join(conflict, 'mine.txt'), 'My own skill notes.\n');
      const before = snapshot(user.home);
      const refused = JSON.parse(user.cli(pkg, [...installClaude, '--force', '--json'], 1));
      assert.equal(refused.ok, false);
      assert.ok(refused.events.some((event) => event.path === conflict));
      assert.deepEqual(snapshot(user.home), before);
    });

    await test('doctor warns about direct Claude skills when only a Claude plugin is installed', () => {
      const user = box('Claude plugin only');
      const plugins = path.join(user.home, '.claude', 'plugins');
      const plugin = path.join(plugins, 'cache', PACKAGE, '100x-engineer', pkg.version);
      write(path.join(plugin, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: '100x-engineer', version: pkg.version }));
      for (const name of CORE) fs.cpSync(pkg.skills.get(name), path.join(plugin, 'skills', name), { recursive: true });
      write(path.join(plugins, 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { '100x-engineer@100x-engineer-skill': [{ scope: 'user', installPath: plugin, version: pkg.version }] } }));
      const output = user.cli(pkg, ['install']);
      assert.doesNotMatch(output, CLAUDE_CALL);
      assert.match(output, CLAUDE_FIX);
      absent(user.claude);
      warnClaude(user, pkg);
    });

    await test('npm upgrades in place and the CLI refuses another prefix', () => {
      // Build an older fixture from the installed archive. This tests an actual npm upgrade without reaching the registry.
      const older = path.join(scratch, 'older package');
      fs.cpSync(pkg.dir, older, { recursive: true });
      const manifestFile = path.join(older, 'package.json');
      const manifest = readJSON(manifestFile);
      const oldVersion = '0.0.0-older';
      assert.notEqual(oldVersion, pkg.version);
      fs.writeFileSync(manifestFile, JSON.stringify({ ...manifest, version: oldVersion }));
      const marker = '\nThis line belongs to the older package.\n';
      fs.appendFileSync(skillFile(path.join(older, 'skills'), '100x-cook'), marker);
      const old = npmInstall('upgrade prefix', pack(older));
      const user = box('upgraded user');
      assert.equal(user.cli(old, ['version']).trim(), oldVersion);
      assert.match(user.cli(old, installClaude), CLAUDE_CALL);
      const cook = skillFile(user.claude, '100x-cook');
      assert.ok(fs.readFileSync(cook, 'utf8').endsWith(marker));

      const updated = npmInstall('upgrade prefix', tarball);
      assert.equal(user.cli(updated, ['version']).trim(), pkg.version);
      readyClaude(user, updated);
      assert.deepEqual(fs.readFileSync(cook), fs.readFileSync(skillFile(path.join(pkg.dir, 'skills'), '100x-cook')));
      assert.match(user.cli(updated, installClaude), CLAUDE_CALL);
      readyClaude(user, updated);

      const before = snapshot(user.home);
      assert.equal(user.cli(pkg, ['version']).trim(), pkg.version);
      for (const args of [['install'], installClaude, [...installClaude, '--force']]) {
        const refused = JSON.parse(user.cli(pkg, [...args, '--json'], 1));
        assert.equal(refused.ok, false);
        const conflict = refused.events.find((event) => event.path === path.join(user.state, 'install.json'));
        assert.ok(conflict?.detail.includes(updated.dir) && conflict.detail.includes(pkg.dir), 'the refusal names both prefixes');
        assert.deepEqual(snapshot(user.home), before);
      }
      readyClaude(user, updated);
    });

    await test('uninstall removes the managed links and keeps user files', () => {
      const user = box('uninstall user');
      user.cli(pkg, installClaude);
      const profile = path.join(user.state, 'profile.md');
      const notes = path.join(user.claude, 'personal', 'SKILL.md');
      write(profile, 'Edited profile.\n');
      write(notes, 'Personal skill.\n');
      const beforeUndo = snapshot(user.home);
      const preview = JSON.parse(user.cli(pkg, ['install', '--uninstall', '--dry-run', '--json']));
      assert.ok(preview.events.some((event) => event.path === path.join(user.claude, '100x-cook') && event.status === 'would remove'));
      assert.deepEqual(snapshot(user.home), beforeUndo);
      user.cli(pkg, ['install', '--uninstall']);
      for (const [name] of pkg.skills) {
        absent(path.join(user.claude, name));
        absent(path.join(user.shared, name));
      }
      absent(path.join(user.state, 'install.json'));
      assert.equal(fs.readFileSync(profile, 'utf8'), 'Edited profile.\n');
      assert.equal(fs.readFileSync(notes, 'utf8'), 'Personal skill.\n');
      assert.equal(user.cli(pkg, ['version']).trim(), pkg.version);
    });
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

const [archive, ...extra] = process.argv.slice(2);
assert.ok(extra.length === 0 && (archive === undefined || path.isAbsolute(archive)), 'Usage: node scripts/test-packed-install.mjs [absolute archive path]');
await verify(archive);
