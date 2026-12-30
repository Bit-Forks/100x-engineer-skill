import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { launcherState, writeLauncher } from '../lib/links.mjs';
import { runProgram } from '../lib/proc.mjs';
import { BASH, cli, fakeBin, noFileLinks, ROOT, sandbox, symlink, write } from './helpers.mjs';

const WINDOWS = process.platform === 'win32';

// Every skill folder of this repository: 100x and each of its modes. The install has to link all of them, or a mode is not there to call.
const SKILLS = fs.readdirSync(path.join(ROOT, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory() && fs.existsSync(path.join(ROOT, 'skills', d.name, 'SKILL.md'))).map((d) => d.name).sort();
const MODES_LINE = `The other modes are skills of their own, called the same way: ${SKILLS.filter((name) => name.startsWith('100x-')).map((name) => `\`${name}\``).join(', ')}\\.`;

function layout(box) {
  return {
    skills: path.join(box.home, '.agents', 'skills'),
    global: path.join(box.home, '.100x'),
    bin: path.join(box.home, '.local', 'bin'),
  };
}

function fakeCheckout(box, name) {
  const dir = path.join(box.dir, `checkouts`, name);
  write(path.join(dir, 'skills', name, 'SKILL.md'), `---\nname: ${name}\ndescription: Use when testing.\n---\n`);
  return dir;
}

const install = (box, ...args) => cli(['install', '--no-unslop', ...args], { env: box.env });
const entries = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []);

test('the closing line names the apps a default install does not reach, and the command that reaches them', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  fs.mkdirSync(path.join(box.home, '.claude'), { recursive: true });
  fs.mkdirSync(path.join(box.home, '.config', 'opencode'), { recursive: true });
  const plain = install(box);
  assert.equal(plain.code, 0, plain.out + plain.err);
  assert.match(plain.out, /Installed\. Call the 100x skill with a brief in a new thread of your agent app\.\n/);
  assert.match(plain.out, new RegExp(`\\n${MODES_LINE}\\n`), 'the ending names every mode skill that was linked');
  assert.ok(SKILLS.length >= 9 && SKILLS.includes('100x-status'), 'the repo has the router and each mode as a skill');
  // The machine the tests run on has app folders of its own. The sandbox home has only the two this test made, so the closing
  // line names those and counts nothing else.
  assert.match(plain.out, /Found a folder for Claude Code\. Run `100x install --also claude` to link the skills there too\./);
  assert.match(plain.out, /Found a folder for OpenCode\. It reads the shared skills in ~\/\.agents\/skills\./);
  const linked = install(box, '--also', 'claude');
  assert.match(linked.out, /Installed\. Call the 100x skill with a brief in a new thread\. `\/100x` in Claude Code\.\n/);
  assert.match(linked.out, /Found a folder for OpenCode\. It reads the shared skills in ~\/\.agents\/skills\./);
  assert.doesNotMatch(linked.out, /Found a folder for Claude Code/, 'a linked app is not listed as missing');
  const alone = sandbox();
  t.after(alone.cleanup);
  const bare = install(alone).out;
  assert.doesNotMatch(bare, /Found a folder for/, 'no app folder, nothing to say about one');
  assert.match(bare, new RegExp(`Installed\\. Call the 100x skill with a brief in a new thread of your agent app\\.\\n${MODES_LINE}\\nNo known agent app folder was found here\\.`));
  assert.match(bare, /No known agent app folder was found here\. For Claude Code, run `100x install --also claude`/);
  const grok = sandbox();
  const groked = install(grok, '--also', 'grok').out;
  assert.match(groked, /Installed\. Call the 100x skill with a brief in a new thread\. `\/100x` in Grok\.\n/, 'Grok starts a skill with a slash, so it is named like Claude Code and Cursor');
  for (const name of SKILLS) assert.equal(fs.realpathSync(path.join(grok.home, '.grok', 'skills', name)), fs.realpathSync(path.join(ROOT, 'skills', name)), '--also grok links its folder');
  grok.cleanup();
  const cursor = sandbox();
  const named = install(cursor, '--also', 'cursor').out;
  assert.match(named, /Installed\. Call the 100x skill with a brief in a new thread\. `\/100x` in Cursor\.\n/);
  assert.doesNotMatch(named, /No known agent app folder was found/);
  cursor.cleanup();
});

test('a fresh install links every skill, the CLI and the PATH entry, and the linked CLI runs', () => {
  const box = sandbox();
  const where = layout(box);
  const result = install(box);
  assert.equal(result.code, 0, result.out + result.err);
  assert.doesNotMatch(result.out, /Update with `npx/, 'a clone updates with git pull, so it is not told to update through npx');
  for (const name of SKILLS) assert.equal(fs.realpathSync(path.join(where.skills, name)), fs.realpathSync(path.join(ROOT, 'skills', name)));
  // Windows runs a program by its file name, so the CLI is a pair of launchers there, 100x.cmd and a script named 100x for Git Bash.
  if (WINDOWS) {
    for (const dir of [where.bin, path.join(where.global, 'bin')]) {
      assert.match(fs.readFileSync(path.join(dir, '100x.cmd'), 'utf8'), /^@echo off\r\nnode ".*bin\\100x\.mjs" %\*\r\n$/);
      assert.match(fs.readFileSync(path.join(dir, '100x'), 'utf8'), /^#!\/bin\/sh\nexec node ".*\/bin\/100x\.mjs" "\$@"\n$/);
    }
  } else assert.equal(fs.realpathSync(path.join(where.bin, '100x')), fs.realpathSync(path.join(ROOT, 'bin', '100x.mjs')));
  assert.equal(fs.readFileSync(path.join(where.global, 'repo'), 'utf8').trim(), fs.realpathSync.native(ROOT));
  assert.equal(fs.readFileSync(path.join(where.global, 'config.json'), 'utf8').trim(), '{}');
  assert.match(fs.readFileSync(path.join(where.global, 'profile.md'), 'utf8'), /Stage 0 reads it/);
  const version = runProgram(path.join(where.bin, WINDOWS ? '100x.cmd' : '100x'), ['version'], { encoding: 'utf8', env: { ...process.env, ...box.env } });
  assert.equal(version.status, 0, version.stderr);
  assert.ok(version.stdout.trim().startsWith(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version), 'the linked CLI prints the package number first, then the commit it is at');
  box.cleanup();
});

test('a sandbox removes the host CLI and retains Node from its PATH directory', (t) => {
  const outer = sandbox();
  t.after(outer.cleanup);
  const shared = path.join(outer.dir, 'shared tools');
  fs.mkdirSync(shared);
  if (WINDOWS) fs.copyFileSync(process.execPath, path.join(shared, 'node.exe'));
  else fs.symlinkSync(process.execPath, path.join(shared, 'node'));
  fakeBin(shared, '100x', 'throw new Error("host CLI should never run")');
  const box = sandbox(shared);
  t.after(box.cleanup);
  assert.ok(!box.env.PATH.split(path.delimiter).includes(shared));
  const result = runProgram('node', ['--version'], { cwd: box.project, env: { ...process.env, ...box.env }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), process.version);
});

test('retry after an interrupted first install records only installer-owned entries', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const { global, skills, bin } = layout(box);
  const config = path.join(global, 'config.json');
  const userSkill = path.join(skills, '100x-status');
  write(config, '{}\n');
  fs.mkdirSync(skills, { recursive: true });
  symlink(path.join(ROOT, 'skills', '100x-status'), userSkill);
  const stopped = path.join(box.dir, 'stop-before-manifest.mjs');
  write(stopped, `
    import fs from 'node:fs';
    const rename = fs.renameSync;
    fs.renameSync = (from, to) => {
      if (to === process.env.X100_TEST_MANIFEST) process.exit(71);
      return rename(from, to);
    };
  `);
  const manifest = path.join(global, 'install.json');
  const env = { ...box.env, NODE_OPTIONS: `--import=${pathToFileURL(stopped).href}`, X100_TEST_MANIFEST: manifest };
  const first = cli(['install', '--json', '--no-unslop'], { env });
  assert.equal(first.code, 71, first.out + first.err);
  assert.ok(fs.existsSync(path.join(skills, '100x-cook', 'SKILL.md')));
  assert.ok(!fs.existsSync(manifest));

  const retry = install(box, '--json');
  assert.equal(retry.code, 0, retry.out + retry.err);
  const owned = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  assert.ok(owned.links.some((record) => record.path === path.join(skills, '100x-cook')));
  assert.ok(owned.files.some((record) => record.path === path.join(global, 'repo')));
  assert.ok(owned.links.every((record) => record.path !== userSkill));
  assert.ok(owned.files.every((record) => record.path !== config));
  for (const dir of [global, skills, bin]) assert.ok(entries(dir).every((name) => !name.startsWith('.100x.install-')));
  const removed = install(box, '--uninstall', '--json');
  assert.equal(removed.code, 0, removed.out + removed.err);
  assert.deepEqual(entries(skills), ['100x-status']);
  assert.deepEqual(entries(global), ['config.json']);
});

test('a destination created during staging is preserved and earlier edits roll back', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const { global, skills, bin } = layout(box);
  fs.mkdirSync(skills, { recursive: true });
  const target = path.join(skills, '100x-cook');
  const fault = path.join(box.dir, 'create-destination-during-staging.mjs');
  write(fault, `
    import fs from 'node:fs';
    import path from 'node:path';
    const write = fs.writeFileSync;
    fs.writeFileSync = (file, content, ...options) => {
      write(file, content, ...options);
      if (typeof file === 'string' && path.basename(file) === 'target' && JSON.parse(content)[0] === process.env.X100_TEST_DEST) {
        write(process.env.X100_TEST_DEST, 'The owner created this file.', { flag: 'wx' });
      }
    };
  `);
  const env = { ...box.env, NODE_OPTIONS: `--import=${pathToFileURL(fault).href}`, X100_TEST_DEST: target };
  const result = cli(['install', '--no-unslop', '--json'], { env });
  assert.equal(result.code, 1, result.out + result.err);
  const { events } = JSON.parse(result.out);
  assert.ok(events.some(({ status, path: file, detail }) => status === 'failed' && file === target && detail.includes('destination changed')));
  assert.ok(events.every(({ status }) => status !== 'rollback error'));
  assert.equal(fs.readFileSync(target, 'utf8'), 'The owner created this file.');
  assert.deepEqual(entries(skills), ['100x-cook']);
  assert.deepEqual(entries(global), []);
  assert.deepEqual(entries(bin), []);
});

test('retry and uninstall recover a process stopped before a staged link was ready', (t) => {
  for (const followup of [[], ['--uninstall']]) {
    const box = sandbox();
    t.after(box.cleanup);
    const { global, skills } = layout(box);
    fs.mkdirSync(skills, { recursive: true });
    const owner = path.join(box.dir, 'owner-skill');
    fs.mkdirSync(owner);
    const replaced = path.join(skills, '100x');
    const concurrent = path.join(skills, '100x-cook');
    symlink(owner, replaced);
    const fault = path.join(box.dir, 'stop-during-stage.mjs');
    write(fault, `
      import fs from 'node:fs';
      import path from 'node:path';
      const link = fs.symlinkSync;
      fs.symlinkSync = (target, staged, type) => {
        link(target, staged, type);
        if (path.basename(staged) !== 'new') return;
        const marker = fs.readFileSync(path.join(path.dirname(staged), 'target'), 'utf8');
        if (marker === process.env.X100_TEST_DEST || (marker.startsWith('[') && JSON.parse(marker)[0] === process.env.X100_TEST_DEST)) {
          fs.writeFileSync(process.env.X100_TEST_DEST, 'The owner created this file.', { flag: 'wx' });
          process.exit(71);
        }
      };
    `);
    const env = { ...box.env, NODE_OPTIONS: `--import=${pathToFileURL(fault).href}`, X100_TEST_DEST: concurrent };
    const args = ['install', '--no-unslop', '--force', '--json'];
    const stopped = cli(args, { env });
    assert.equal(stopped.code, 71, stopped.out + stopped.err);
    assert.equal(fs.realpathSync(replaced), fs.realpathSync(path.join(ROOT, 'skills', '100x')));
    const result = cli([...args, ...followup], { env: box.env });
    assert.equal(result.code, followup.length ? 0 : 1, result.out + result.err);
    assert.equal(fs.realpathSync(replaced), owner);
    assert.equal(fs.readFileSync(concurrent, 'utf8'), 'The owner created this file.');
    assert.deepEqual(entries(skills), ['100x', '100x-cook']);
    assert.ok(!fs.existsSync(path.join(global, 'install.pending')));
  }
});

test('retry refreshes the recorded hash of an owned file that already has the desired content', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  assert.equal(install(box, '--json').code, 0);
  const { global } = layout(box);
  const manifest = path.join(global, 'install.json');
  const pointer = path.join(global, 'repo');
  const owned = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  const repo = owned.files.find((record) => record.path === pointer);
  const sha256 = repo.sha256;
  repo.sha256 = '0'.repeat(64);
  fs.writeFileSync(manifest, JSON.stringify(owned));
  const retry = install(box, '--json');
  assert.equal(retry.code, 0, retry.out + retry.err);
  assert.equal(JSON.parse(fs.readFileSync(manifest, 'utf8')).files.find((record) => record.path === pointer).sha256, sha256);
  assert.equal(install(box, '--uninstall', '--json').code, 0);
  assert.ok(!fs.existsSync(pointer));
});

test('running it again changes nothing and says so', () => {
  const box = sandbox();
  const where = layout(box);
  install(box);
  const before = JSON.parse(fs.readFileSync(path.join(where.global, 'install.json'), 'utf8'));
  const again = cli(['install', '--no-unslop', '--json'], { env: box.env });
  assert.equal(again.code, 0, again.err);
  const events = JSON.parse(again.out).events.filter((e) => e.kind !== 'path');
  assert.ok(events.length > 0);
  assert.deepEqual([...new Set(events.map((e) => e.status))], ['unchanged']);
  const after = JSON.parse(fs.readFileSync(path.join(where.global, 'install.json'), 'utf8'));
  assert.deepEqual(after.links, before.links);
  assert.deepEqual(after.files, before.files);
  assert.deepEqual(after.dirs, before.dirs);
  box.cleanup();
});

test('a dry run prints the plan and writes nothing', () => {
  const box = sandbox();
  const result = install(box, '--dry-run');
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /would link/);
  assert.deepEqual(entries(box.home), []);
  box.cleanup();
});

test('a dry run ends the way a real install does, marked as a preview, with the apps it would not reach', () => {
  const box = sandbox();
  fs.mkdirSync(path.join(box.home, '.claude'), { recursive: true });
  const before = entries(box.home);
  const dry = install(box, '--dry-run', '--also', 'cursor');
  assert.equal(dry.code, 0, dry.err);
  assert.match(dry.out, /Dry run\. Nothing changed\.\nA real install ends with a check of the result \(it runs after the changes, so not now\) and these lines:\n/);
  assert.match(dry.out, /\n {2}Installed\. Call the 100x skill with a brief in a new thread\. `\/100x` in Cursor\./);
  assert.match(dry.out, new RegExp(`\\n  ${MODES_LINE}\\n`), 'the preview names the mode skills too');
  assert.match(dry.out, /\n {2}Found a folder for Claude Code[^\n]*--also claude`/);
  assert.doesNotMatch(dry.out, /\nDoctor\n/, 'the check runs after the changes, so a dry run does not run it');
  assert.deepEqual(entries(box.home), before, 'nothing was written');
  const real = install(box, '--also', 'cursor');
  assert.match(real.out, new RegExp(`\\nInstalled\\. Call the 100x skill with a brief in a new thread\\. \`/100x\` in Cursor\\.\\n${MODES_LINE}\\nFound a folder for Claude Code`), 'the real ending is the same three lines');
  const gone = install(box, '--uninstall', '--dry-run');
  assert.match(gone.out, /A real uninstall ends with this line:\n {2}Uninstalled\. Your data in the 100x home folder/);
  box.cleanup();
});

test('a real folder in a required destination blocks the entire install, even with --force', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const where = layout(box);
  write(path.join(where.skills, '100x', 'notes.txt'), 'mine');
  const result = install(box, '--force');
  assert.equal(result.code, 1);
  assert.match(result.out, /blocked/);
  assert.match(result.out, /Not finished\.\nNothing changed\.\n.*`--dry-run`/);
  assert.doesNotMatch(result.out, /Installed\./, 'an install that left a core link alone does not say it installed');
  assert.equal(fs.readFileSync(path.join(where.skills, '100x', 'notes.txt'), 'utf8'), 'mine');
  assert.equal(fs.existsSync(where.global), false);
  assert.equal(fs.existsSync(where.bin), false);
  assert.deepEqual(entries(where.skills), ['100x']);
});

test('a link that points elsewhere is a conflict until --force, and uninstall restores it', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const where = layout(box);
  const other = path.join(box.dir, 'other-setup');
  write(path.join(other, 'SKILL.md'), 'other');
  fs.mkdirSync(where.skills, { recursive: true });
  symlink(other, path.join(where.skills, '100x'));

  const refused = install(box);
  assert.equal(refused.code, 1);
  assert.match(refused.out, /already points to .*other-setup/);
  assert.match(refused.out, /Not finished\.\nNothing changed\.\n.*`--dry-run`/);
  assert.doesNotMatch(refused.out, /Installed\./, 'a conflict is not an install');
  assert.equal(fs.realpathSync(path.join(where.skills, '100x')), fs.realpathSync(other));
  assert.equal(fs.existsSync(where.global), false);
  const row = JSON.parse(cli(['doctor', '--json'], { cwd: box.project, env: box.env }).out).find((c) => c.name === 'skill 100x');
  assert.equal(row.status, 'fail');
  assert.match(row.fix, /^Run `100x install --force`\./, 'the plain command would only repeat the conflict');

  const forced = install(box, '--force');
  assert.equal(forced.code, 0, forced.out + forced.err);
  assert.equal(fs.realpathSync(path.join(where.skills, '100x')), fs.realpathSync(path.join(ROOT, 'skills', '100x')));

  const removed = cli(['install', '--uninstall'], { env: box.env });
  assert.equal(removed.code, 0, removed.err);
  assert.equal(fs.realpathSync(path.join(where.skills, '100x')), fs.realpathSync(other));
});

test('uninstall removes only what the installer made and keeps edited files and data', () => {
  const box = sandbox();
  const where = layout(box);
  write(path.join(where.skills, 'someone-elses-skill', 'SKILL.md'), 'theirs');
  fs.mkdirSync(where.bin, { recursive: true });
  fs.writeFileSync(path.join(where.bin, 'other-tool'), '#!/bin/sh\n');
  install(box);
  fs.writeFileSync(path.join(where.global, 'profile.md'), 'my own profile\n');
  write(path.join(where.global, 'runs.jsonl'), '{"run":1}\n');

  const removed = cli(['install', '--uninstall'], { env: box.env });
  assert.equal(removed.code, 0, removed.err);
  assert.deepEqual(entries(where.skills), ['someone-elses-skill']);
  assert.deepEqual(entries(where.bin), ['other-tool']);
  assert.deepEqual(entries(where.global), ['profile.md', 'runs.jsonl']);
  assert.match(removed.out, /you edited it/);
  box.cleanup();
});

test('uninstall of an untouched install leaves no trace but the folders that existed before', () => {
  const box = sandbox();
  const where = layout(box);
  fs.mkdirSync(where.skills, { recursive: true });
  install(box);
  const removed = cli(['install', '--uninstall'], { env: box.env });
  assert.equal(removed.code, 0, removed.err);
  assert.deepEqual(entries(where.skills), []);
  assert.equal(fs.existsSync(where.global), false);
  assert.equal(fs.existsSync(where.bin), false);
  box.cleanup();
});

test('uninstall without a record says there is nothing to remove', () => {
  const box = sandbox();
  const result = cli(['install', '--uninstall'], { env: box.env });
  assert.equal(result.code, 0);
  assert.match(result.out, /not recorded/);
  assert.doesNotMatch(result.out, /Uninstalled\./, 'nothing was removed, so it does not say it uninstalled');
  box.cleanup();
});

test('an unslop-text checkout is linked when given, and a bad path is reported without failing the install', () => {
  const box = sandbox();
  const where = layout(box);
  const text = fakeCheckout(box, 'unslop-text');
  const result = cli(['install', '--unslop-text', text], { env: box.env });
  assert.equal(result.code, 0, result.out + result.err);
  assert.equal(fs.realpathSync(path.join(where.skills, 'unslop-text')), fs.realpathSync(path.join(text, 'skills', 'unslop-text')));
  const bad = cli(['install', '--force', '--unslop-text', path.join(box.dir, 'nope')], { env: box.env });
  assert.equal(bad.code, 0, bad.out + bad.err);
  assert.match(bad.out, /missing .*unslop-text/);
  const removed = cli(['install', '--uninstall'], { env: box.env });
  assert.equal(fs.existsSync(path.join(where.skills, 'unslop-text')), false, removed.out);
  box.cleanup();
});

test('without a checkout the pinned copy in vendor/ is linked, and uninstall removes that link', () => {
  const box = sandbox();
  const where = layout(box);
  const result = cli(['install'], { env: box.env });
  assert.equal(result.code, 0, result.out + result.err);
  assert.equal(fs.realpathSync(path.join(where.skills, 'unslop-text')), fs.realpathSync(path.join(ROOT, 'vendor', 'unslop-text')));
  assert.ok(fs.existsSync(path.join(where.skills, 'unslop-text', 'SKILL.md')));
  assert.equal(fs.existsSync(path.join(where.skills, 'unslop-design')), false, 'unslop-design is not part of 100x, so it is never linked');
  cli(['install', '--uninstall'], { env: box.env });
  assert.deepEqual(entries(where.skills), []);
  box.cleanup();
});

test('a link to your own copy of unslop-text is kept, never recorded, and --force swaps it for the pinned one', () => {
  const box = sandbox();
  const where = layout(box);
  const mine = fakeCheckout(box, 'unslop-text');
  fs.mkdirSync(where.skills, { recursive: true });
  symlink(path.join(mine, 'skills', 'unslop-text'), path.join(where.skills, 'unslop-text'));
  const kept = cli(['install'], { env: box.env });
  assert.equal(kept.code, 0, kept.out + kept.err);
  assert.match(kept.out, /kept\s+.*unslop-text\s+points to .* a copy of unslop-text you chose/);
  assert.equal(fs.realpathSync(path.join(where.skills, 'unslop-text')), fs.realpathSync(path.join(mine, 'skills', 'unslop-text')));
  cli(['install', '--uninstall'], { env: box.env });
  assert.ok(fs.lstatSync(path.join(where.skills, 'unslop-text')).isSymbolicLink(), 'uninstall leaves the link the owner made');
  const forced = cli(['install', '--force'], { env: box.env });
  assert.equal(forced.code, 0, forced.out + forced.err);
  assert.equal(fs.realpathSync(path.join(where.skills, 'unslop-text')), fs.realpathSync(path.join(ROOT, 'vendor', 'unslop-text')));
  box.cleanup();
});

test('an install from before unslop-design left 100x loses the link to the removed copy and gets the owner link back', () => {
  const box = sandbox();
  const where = layout(box);
  const mine = fakeCheckout(box, 'unslop-design');
  const own = path.join(mine, 'skills', 'unslop-design');
  assert.equal(cli(['install'], { env: box.env }).code, 0);
  // What an older 100x left behind: a link to vendor/unslop-design, which replaced the one the owner had made, recorded in install.json.
  const gone = path.join(ROOT, 'vendor', 'unslop-design');
  const link = path.join(where.skills, 'unslop-design');
  symlink(gone, link);
  const manifestFile = path.join(where.global, 'install.json');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  manifest.links.push({ path: link, target: gone, replaced: own });
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  const again = cli(['install'], { env: box.env });
  assert.equal(again.code, 0, again.out + again.err);
  assert.match(again.out, /removed\s+.*unslop-design\s+the skill it pointed at, .* is no longer in this repo\. Restored the link you had made/);
  assert.equal(fs.realpathSync(link), fs.realpathSync(own), 'the owner link is back');
  assert.equal(JSON.parse(fs.readFileSync(manifestFile, 'utf8')).links.some((l) => l.path === link), false, 'the link is no longer recorded as 100x\'s');
  cli(['install', '--uninstall'], { env: box.env });
  assert.equal(fs.realpathSync(link), fs.realpathSync(own), 'uninstall leaves the owner link');
  box.cleanup();
});

test('an old install record that lists the removed link twice is cleaned up once, without an error', () => {
  const box = sandbox();
  const where = layout(box);
  assert.equal(cli(['install'], { env: box.env }).code, 0);
  const gone = path.join(ROOT, 'vendor', 'unslop-design');
  const link = path.join(where.skills, 'unslop-design');
  symlink(gone, link);
  const manifestFile = path.join(where.global, 'install.json');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  manifest.links.push({ path: link, target: gone }, { path: link, target: gone });
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  const again = cli(['install'], { env: box.env });
  assert.equal(again.code, 0, again.out + again.err);
  assert.equal(again.out.split('\n').filter((line) => /removed\s+.*unslop-design/.test(line)).length, 1, 'one line for one link');
  assert.equal(fs.existsSync(link), false);
  box.cleanup();
});

test('an old install record that lists the removed link twice gives the owner link back whichever record came first', () => {
  for (const order of ['without first', 'with first']) {
    const box = sandbox();
    const where = layout(box);
    const own = path.join(fakeCheckout(box, 'unslop-design'), 'skills', 'unslop-design');
    assert.equal(cli(['install'], { env: box.env }).code, 0);
    const gone = path.join(ROOT, 'vendor', 'unslop-design');
    const link = path.join(where.skills, 'unslop-design');
    symlink(gone, link);
    const manifestFile = path.join(where.global, 'install.json');
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    const plain = { path: link, target: gone };
    const kept = { path: link, target: gone, replaced: own };
    manifest.links.push(...(order === 'with first' ? [kept, plain] : [plain, kept]));
    fs.writeFileSync(manifestFile, JSON.stringify(manifest));
    const again = cli(['install'], { env: box.env });
    assert.equal(again.code, 0, again.out + again.err);
    assert.equal(fs.realpathSync(link), fs.realpathSync(own), `the owner link is back with the record ${order}`);
    box.cleanup();
  }
});

test('--no-bin skips the PATH entry and prints a hint when the folder is not on PATH', () => {
  const box = sandbox();
  const where = layout(box);
  assert.equal(install(box, '--no-bin').code, 0);
  assert.equal(fs.existsSync(where.bin), false);
  const hinted = install(box);
  assert.match(hinted.out, /is not on PATH/);
  box.cleanup();
});

test('scripts/install.sh forwards to the CLI, including --help and --dry-run', () => {
  const box = sandbox();
  const script = path.join(ROOT, 'scripts', 'install.sh');
  const help = spawnSync(BASH, [script.replaceAll('\\', '/'), '--help'], { encoding: 'utf8', env: { ...process.env, ...box.env } });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--uninstall/);
  const dry = spawnSync(BASH, [script.replaceAll('\\', '/'), '--no-unslop', '--dry-run'], { encoding: 'utf8', env: { ...process.env, ...box.env } });
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /Dry run/);
  assert.deepEqual(entries(box.home), []);
  box.cleanup();
});

test('a symlink at the repo pointer blocks the install and leaves its target intact', { skip: noFileLinks }, (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const where = layout(box);
  const precious = path.join(box.dir, 'precious.txt');
  fs.writeFileSync(precious, 'PRECIOUS DO NOT OVERWRITE\n');
  fs.mkdirSync(where.global, { recursive: true });
  symlink(precious, path.join(where.global, 'repo'));
  const result = cli(['install', '--no-unslop', '--json'], { env: box.env });
  assert.equal(result.code, 1, result.out + result.err);
  assert.equal(fs.readFileSync(precious, 'utf8'), 'PRECIOUS DO NOT OVERWRITE\n');
  const repoEvent = JSON.parse(result.out).events.find((e) => e.path === path.join(where.global, 'repo'));
  assert.equal(repoEvent.status, 'blocked');
  assert.match(repoEvent.detail, /is a symlink, so nothing is written through it/);
  assert.equal(fs.lstatSync(path.join(where.global, 'repo')).isSymbolicLink(), true);
  assert.deepEqual(entries(where.global), ['repo']);
  assert.equal(fs.existsSync(where.bin), false);
});

test('an install record that is a symlink stops the install before anything changes', { skip: noFileLinks }, () => {
  const box = sandbox();
  const where = layout(box);
  const precious = path.join(box.dir, 'precious.json');
  fs.writeFileSync(precious, '{"mine":true}\n');
  fs.mkdirSync(where.global, { recursive: true });
  symlink(precious, path.join(where.global, 'install.json'));
  const result = cli(['install', '--no-unslop'], { env: box.env });
  assert.equal(result.code, 1);
  assert.match(result.out + result.err, /install\.json.*is a symlink/);
  assert.equal(fs.readFileSync(precious, 'utf8'), '{"mine":true}\n');
  assert.deepEqual(entries(where.skills), [], 'no skill was linked');
  assert.equal(fs.existsSync(path.join(where.global, 'bin')), false);
  box.cleanup();
});

test('--also links the skills into other apps folders too, and uninstall removes only what was made', () => {
  const box = sandbox();
  const mine = path.join(box.dir, 'my-app', 'skills');
  const result = install(box, '--also', 'claude,codex,pi', '--also-dir', mine);
  assert.equal(result.code, 0, result.out + result.err);
  assert.match(result.out, /Installed\. Call the 100x skill with a brief in a new thread\. `\/100x` in Claude Code, `\$100x` in Codex, `\/skill:100x` in Pi\./);
  for (const dir of [['.claude', 'skills'], ['.codex', 'skills'], ['.pi', 'agent', 'skills'], ['.agents', 'skills']]) {
    for (const name of SKILLS) assert.equal(fs.realpathSync(path.join(box.home, ...dir, name)), fs.realpathSync(path.join(ROOT, 'skills', name)));
  }
  for (const name of SKILLS) assert.equal(fs.realpathSync(path.join(mine, name)), fs.realpathSync(path.join(ROOT, 'skills', name)), '--also-dir links too');
  assert.equal(fs.existsSync(path.join(box.home, '.cursor')), false, 'an app that was not named is left alone');
  const bad = install(box, '--also', 'nope');
  assert.notEqual(bad.code, 0);
  assert.match(bad.err, /Unknown app "nope"/);
  const undo = cli(['install', '--uninstall'], { env: box.env });
  assert.equal(undo.code, 0, undo.out + undo.err);
  for (const dir of [['.claude', 'skills'], ['.codex', 'skills'], ['.pi', 'agent', 'skills']]) assert.deepEqual(entries(path.join(box.home, ...dir)), []);
  assert.deepEqual(entries(mine), [], 'uninstall takes the links out of a folder the record knows');
  box.cleanup();
});

test('a named app is required while an app found via all is best effort', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const where = layout(box);
  assert.equal(install(box).code, 0);
  const claude = path.join(box.home, '.claude', 'skills');
  const collision = path.join(claude, '100x-setup');
  write(collision, 'my content');
  const snapshot = () => ({
    record: fs.readFileSync(path.join(where.global, 'install.json'), 'utf8'),
    repo: fs.readFileSync(path.join(where.global, 'repo'), 'utf8'),
    claude: entries(claude),
    content: fs.readFileSync(collision, 'utf8'),
  });
  const before = snapshot();
  for (const flags of [[], ['--dry-run'], ['--force']]) {
    const refused = install(box, '--also', 'all,CLAUDE-CODE', ...flags);
    assert.equal(refused.code, 1, refused.out + refused.err);
    assert.ok(refused.out.includes(collision));
    assert.match(refused.out, /Nothing changed\.\n.*`--dry-run`/);
    assert.doesNotMatch(refused.out, /Installed\.|`\/100x` in Claude Code/);
    assert.deepEqual(snapshot(), before);
  }
  const broad = install(box, '--also', 'all');
  assert.equal(broad.code, 0, broad.out + broad.err);
  assert.ok(broad.out.includes(collision));
  assert.doesNotMatch(broad.out, /`\/100x` in Claude Code/);
  assert.equal(fs.readFileSync(collision, 'utf8'), before.content);
  fs.unlinkSync(collision);
  const done = install(box, '--also', 'claude-code');
  assert.equal(done.code, 0, done.out + done.err);
  assert.match(done.out, /`\/100x` in Claude Code/);
  for (const name of SKILLS) assert.equal(fs.realpathSync(path.join(claude, name)), fs.realpathSync(path.join(ROOT, 'skills', name)));
  assert.equal(install(box, '--uninstall').code, 0);
  assert.deepEqual(entries(claude), []);
});

test('a stale skill copy blocks a named app and an identical unowned copy survives uninstall', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const where = layout(box);
  const claude = path.join(box.home, '.claude', 'skills');
  const copy = path.join(claude, '100x-setup');
  const source = path.join(ROOT, 'skills', '100x-setup');
  fs.cpSync(source, copy, { recursive: true });
  const skill = path.join(copy, 'SKILL.md');
  const original = fs.readFileSync(skill, 'utf8');
  fs.appendFileSync(skill, '\nA previous version.\n');
  const rejected = install(box, '--also', 'claude', '--force', '--json');
  assert.equal(rejected.code, 1, rejected.out + rejected.err);
  const blocked = JSON.parse(rejected.out).events.find((event) => event.path === copy);
  assert.equal(blocked.status, 'conflict');
  assert.match(blocked.detail, /a copy that differs/);
  assert.equal(fs.existsSync(where.global), false);
  assert.deepEqual(entries(claude), ['100x-setup']);
  assert.match(fs.readFileSync(skill, 'utf8'), /A previous version\./);
  fs.writeFileSync(skill, original);
  assert.equal(install(box, '--also', 'claude').code, 0);
  assert.equal(install(box, '--uninstall').code, 0);
  assert.deepEqual(entries(claude), ['100x-setup']);
  assert.equal(fs.readFileSync(skill, 'utf8'), original);
});

test('a shadowing CLI blocks installation unless the intended executable will come first on PATH', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const where = layout(box);
  const foreign = path.join(box.dir, 'other-bin');
  const program = fakeBin(foreign, '100x', 'throw new Error("never run this executable");');
  const existingPath = box.env.PATH ?? process.env.PATH;
  const env = { ...box.env, PATH: [foreign, where.bin, existingPath].join(path.delimiter) };
  const blocked = cli(['install', '--also', 'claude', '--force', '--json'], { env });
  assert.equal(blocked.code, 1, blocked.out + blocked.err);
  const conflict = JSON.parse(blocked.out).events.find(({ kind, status }) => kind === 'path' && status === 'conflict');
  assert.ok(conflict);
  assert.equal(conflict.path.toLowerCase(), program.toLowerCase());
  assert.deepEqual(entries(box.home), []);
  env.PATH = [where.bin, foreign, existingPath].join(path.delimiter);
  const done = cli(['install', '--also', 'claude'], { env });
  assert.equal(done.code, 0, done.out + done.err);
});

test('another 100x home cannot take ownership of existing links, even from the same checkout', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const where = layout(box);
  const other = path.join(box.dir, 'other-home');
  assert.equal(install(box, '--also', 'claude').code, 0);
  const file = path.join(where.global, 'install.json');
  const before = fs.readFileSync(file, 'utf8');
  const blocked = install(box, '--home', other, '--also', 'claude', '--no-bin', '--force', '--json');
  assert.equal(blocked.code, 1, blocked.out + blocked.err);
  const conflicts = JSON.parse(blocked.out).events.filter(({ status }) => status === 'conflict');
  assert.ok(conflicts.some(({ path: file, detail }) => file === path.join(box.home, '.claude', 'skills', '100x') && detail.includes(where.global)));
  assert.equal(fs.existsSync(other), false);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

// A folder reached twice, once by its own path and once through a symlink, used to be linked twice: the record of the second pass lost the link it
// replaced, and that record is the one uninstall removes first, so the owner's own link never came back.
test('a folder reached by two spellings is linked once, so uninstall gives back the link that --force replaced', () => {
  const box = sandbox();
  const where = layout(box);
  const mine = path.join(box.dir, 'my-100x');
  write(path.join(mine, 'SKILL.md'), '---\nname: 100x\ndescription: Mine.\n---\n');
  fs.mkdirSync(where.skills, { recursive: true });
  symlink(mine, path.join(where.skills, '100x'));
  const alias = path.join(box.dir, 'skills-alias');
  symlink(where.skills, alias);
  const result = install(box, '--force', '--also-dir', alias);
  assert.equal(result.code, 0, result.out + result.err);
  assert.equal(fs.realpathSync(path.join(where.skills, '100x')), fs.realpathSync(path.join(ROOT, 'skills', '100x')), 'the link is replaced once');
  const undo = cli(['install', '--uninstall'], { env: box.env });
  assert.equal(undo.code, 0, undo.out + undo.err);
  assert.equal(fs.realpathSync(path.join(where.skills, '100x')), fs.realpathSync(mine), 'the link you had made is back');
  box.cleanup();
});

test('install takes out a link whose skill was renamed away, and leaves other links alone', () => {
  const box = sandbox();
  const where = layout(box);
  install(box);
  const stale = path.join(where.skills, '100x-old-name');
  const gone = path.join(ROOT, 'skills', '100x-old-name');
  symlink(gone, stale);
  const kept = path.join(where.skills, 'kept-link');
  symlink(path.join(ROOT, 'skills', '100x'), kept);
  const manifestFile = path.join(where.global, 'install.json');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  manifest.links.push({ path: stale, target: gone }, { path: kept, target: path.join(ROOT, 'skills', '100x') });
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  const again = cli(['install', '--no-unslop', '--json'], { env: box.env });
  assert.equal(again.code, 0, again.err);
  assert.equal(fs.existsSync(stale), false);
  assert.match(again.out, /removed/);
  assert.equal(fs.lstatSync(kept).isSymbolicLink(), true);
  box.cleanup();
});

test('install takes out a link whose skill was renamed away, and leaves other links alone', () => {
  const box = sandbox();
  const where = layout(box);
  install(box);
  const stale = path.join(where.skills, '100x-old-name');
  const gone = path.join(ROOT, 'skills', '100x-old-name');
  symlink(gone, stale);
  const kept = path.join(where.skills, 'kept-link');
  symlink(path.join(ROOT, 'skills', '100x'), kept);
  const manifestFile = path.join(where.global, 'install.json');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  manifest.links.push({ path: stale, target: gone }, { path: kept, target: path.join(ROOT, 'skills', '100x') });
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  const again = cli(['install', '--no-unslop', '--json'], { env: box.env });
  assert.equal(again.code, 0, again.err);
  assert.equal(fs.existsSync(stale), false);
  assert.match(again.out, /removed/);
  assert.equal(fs.lstatSync(kept).isSymbolicLink(), true);
  box.cleanup();
});

test('skill folders that npx skills add copied count as installed: the installer and doctor accept them and say when one differs', () => {
  const box = sandbox();
  const where = layout(box);
  for (const name of SKILLS) fs.cpSync(path.join(ROOT, 'skills', name), path.join(where.skills, name), { recursive: true });
  const result = install(box);
  assert.equal(result.code, 0, result.out + result.err);
  assert.doesNotMatch(result.out, /blocked|conflict/);
  assert.equal(result.out.match(/link {3}present {8}\S+ {2}a copy of this skill[^\n]*with the same files as this checkout/g).length, SKILLS.length, 'every copy is reported as present, none replaced');
  for (const name of SKILLS) assert.ok(!fs.lstatSync(path.join(where.skills, name)).isSymbolicLink(), `${name} is still the copy`);
  const checks = () => JSON.parse(cli(['doctor', '--json'], { cwd: box.project, env: box.env }).out);
  const row = (name) => checks().find((c) => c.name === `skill ${name}`);
  assert.equal(row('100x-status').status, 'ok');
  assert.match(row('100x-status').detail, /is a copy, the same files as this checkout/);
  fs.appendFileSync(path.join(where.skills, '100x-status', 'SKILL.md'), '\nAn older line.\n');
  assert.equal(row('100x-status').status, 'warn');
  assert.match(row('100x-status').detail, /is a copy that differs from this checkout/);
  assert.match(row('100x-status').fix, /npx skills update -g/);
  const again = install(box);
  assert.equal(again.code, 0, 'a differing copy is a note, not a failure');
  assert.match(again.out, /100x-status {2}a copy that differs from this checkout\. Refresh it with `npx skills update -g`/);
  assert.equal(fs.readFileSync(path.join(where.skills, '100x-status', 'SKILL.md'), 'utf8').endsWith('An older line.\n'), true, 'the copy is left as it was');
  const gone = install(box, '--uninstall');
  assert.equal(gone.code, 0);
  for (const name of SKILLS) assert.ok(fs.existsSync(path.join(where.skills, name, 'SKILL.md')), `uninstall leaves ${name}, which it did not make`);
  box.cleanup();
});

test('a launcher that names the program through another spelling of its folder is the launcher the install made, and one that names another program is not', () => {
  const box = sandbox();
  const program = (folder) => {
    fs.mkdirSync(path.join(box.dir, folder, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(box.dir, folder, 'bin', '100x.mjs'), '');
    return path.join(box.dir, folder, 'bin', '100x.mjs');
  };
  const real = program('real');
  const other = program('other');
  // On Windows the same folder is RUNNER~1 and runneradmin. A junction or a link is the spelling that any system can make.
  fs.symlinkSync(path.join(box.dir, 'real'), path.join(box.dir, 'alias'), process.platform === 'win32' ? 'junction' : 'dir');
  for (const name of ['100x.cmd', '100x']) {
    const launcher = path.join(box.dir, name);
    writeLauncher(launcher, path.join(box.dir, 'alias', 'bin', '100x.mjs'));
    assert.deepEqual(launcherState(launcher, real), { state: 'ok' }, `${name} runs the same file`);
    assert.equal(launcherState(launcher, other).state, 'elsewhere', `${name} does not run the other program`);
    fs.appendFileSync(launcher, '\r\necho changed\r\n');
    assert.notEqual(launcherState(launcher, real).state, 'ok', `${name} with a line added is not the one the install made`);
  }
  box.cleanup();
});
