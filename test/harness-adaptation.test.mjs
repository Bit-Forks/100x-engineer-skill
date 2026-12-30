import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ALIASES, APPS, appIds, callSource, callText, canonical, installable, ownDir, PORTABLE_KEYS, readsAgents, shownDir } from '../lib/apps.mjs';
import { check, countProblems, fixCounts, ownCount, projectCount, readSection, sharedCount, total } from '../lib/harness-docs.mjs';
import { install, projectSkillsDir, uninstall } from '../lib/install.mjs';
import { cli, ROOT, sandbox } from './helpers.mjs';

const README = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'docs', 'harnesses.md'), 'utf8');

// A sandbox home with a folder for every app that has one, so a test can link the whole table without touching the real machine.
function everyAppHome() {
  const box = sandbox();
  for (const id of appIds()) {
    const dir = ownDir(id, box.home);
    if (dir) fs.mkdirSync(path.dirname(dir), { recursive: true });
  }
  return box;
}
const options = (box, extra = {}) => ({ env: box.env, home: path.join(box.home, '.100x'), skills: path.join(box.home, '.agents', 'skills'), appHome: box.home, binDir: false, unslop: false, ...extra });

test('every app in the table names a folder or the shared one, and no two own folders are the same', () => {
  const own = new Map();
  for (const id of appIds()) {
    const app = APPS[id];
    assert.ok(app.name, id + ' has a name');
    assert.ok(app.own || app.agents || app.project, id + ' names a folder, reads ~/.agents/skills, or is project-only');
    assert.ok([null, 'slash', 'dollar', 'skill', 'at', 'name'].includes(app.call), id + ' has a known call form');
    if (app.call) assert.match(callSource(id) ?? '', /^https:\/\//, id + ' names the page that states its call form');
    if (app.own) {
      const shown = shownDir(id);
      assert.match(shown, /^~\//, id + ' shows a home-relative folder');
      assert.equal(app.own.at(-1), 'skills', id + ' names a folder that holds skill folders');
      assert.ok(app.own.every((part) => part && !part.includes('/')), id + ' names one path segment per folder');
      assert.ok(!own.has(shown), id + ' and ' + own.get(shown) + ' name the same folder');
      own.set(shown, id);
    }
  }
});

test('no call form is printed without the page that states it', () => {
  const stated = appIds().filter((id) => callText(id));
  const unstated = appIds().filter((id) => !callText(id));
  assert.ok(stated.length >= 10, 'the documented apps keep a call form');
  for (const id of stated) {
    assert.ok(callSource(id), id + ' prints a call form, so it names a source page');
    assert.ok(PAGE.includes(callSource(id)), id + ' links its source page on the harness page');
  }
  for (const id of unstated) assert.ok(!PAGE.includes('| ' + APPS[id].name + ' (`' + id + '`) | [`'), id + ' is printed as unstated');
  assert.ok(PAGE.includes('not stated by a source'), 'the page says so where a source is silent');
});

test('the page and the README section are what the table renders, so a new app cannot land without them', () => {
  assert.deepEqual(check(), []);
  const summary = total() + ' user-level install targets and ' + projectCount() + ' project-only targets';
  const section = readSection(README);
  assert.ok(PAGE.includes(summary));
  assert.ok(section.includes(summary));
  assert.ok(section.includes(sharedCount() + ' use the shared folder'));
  assert.ok(section.includes(ownCount() + ' need an app-specific link'));
  assert.match(section, /`100x install --also claude` for Claude Code/);
  assert.match(section, /`100x install --also all` uses existing app directories and may link several clients/);
  assert.doesNotMatch(section, /\b(?:macOS|Linux|Windows)\b/i);
  assert.equal(total(), installable().length);
  assert.equal(ownCount() + sharedCount(), total());
  assert.equal(total() + projectCount(), appIds().length);
});

test('changed or missing counts are reported and count repairs preserve the surrounding prose', () => {
  const files = {
    'README.md': README,
    'docs/install.md': fs.readFileSync(path.join(ROOT, 'docs', 'install.md'), 'utf8'),
    'lib/skill-meta.mjs': fs.readFileSync(path.join(ROOT, 'lib', 'skill-meta.mjs'), 'utf8'),
  };
  assert.deepEqual(countProblems(), []);
  const stale = {
    'README.md': README
      .replace(/\d+ user-level install targets/, (total() + 1) + ' user-level install targets')
      .replace(/\d+ project-only targets/, (projectCount() + 1) + ' project-only targets'),
    'docs/install.md': files['docs/install.md']
      .replace(/\d+ apps read that folder/i, (sharedCount() + 1) + ' apps read that folder')
      .replace(/\d+ need an app-specific link/i, (ownCount() + 1) + ' need an app-specific link'),
    'lib/skill-meta.mjs': files['lib/skill-meta.mjs']
      .replace(/the installer knows \d+ of them/, 'the installer knows ' + (appIds().length + 1) + ' of them'),
  };
  const read = (file) => stale[file];
  const wrong = countProblems(read);
  const expected = [
    'README.md says ' + (total() + 1) + ' user-level install targets',
    'README.md says ' + (projectCount() + 1) + ' project-only targets',
    'docs/install.md says ' + (sharedCount() + 1) + ' apps that read ~/.agents/skills',
    'docs/install.md says ' + (ownCount() + 1) + ' apps that need an app-specific link',
    'lib/skill-meta.mjs says ' + (appIds().length + 1) + ' apps the installer knows',
  ];
  assert.deepEqual(wrong.map((problem) => problem.split(', and lib/apps.mjs')[0]), expected);
  assert.equal(countProblems(() => 'no number here').length, expected.length);
  assert.equal(fixCounts(read, (file, contents) => { stale[file] = contents; }).length, expected.length);
  assert.deepEqual(stale, files);
});

test('every row on the page is a row in the table, with the folder the table gives', () => {
  const rows = PAGE.split('\n').filter((line) => /^\| [^|]+\(`[^\s`]+`\) \|/.test(line));
  assert.equal(rows.length, appIds().length, 'one row per registered target');
  for (const id of appIds()) {
    const row = rows.find((line) => line.includes('(`' + id + '`)'));
    assert.ok(row, id + ' has a row');
    const app = APPS[id];
    const folder = app.project ? app.inRepo.join('/') : readsAgents(id) ? '~/.agents/skills' : shownDir(id);
    assert.ok(row.includes('| `' + folder + '` |'), id + ' shows the folder the table gives');
    assert.ok(row.includes(callText(id) ?? 'not stated'), id + ' shows the call form the table gives');
  }
  assert.match(PAGE, /^\| Eve .* \| `100x install --project --project-apps eve` \|$/m);
  assert.match(PAGE, /^\| PromptScript .* \| `100x install --project` \|$/m);
});

test('the app reference names the same folders and call forms as the table, so the two pages cannot disagree', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'skills', '100x', 'references', 'apps.md'), 'utf8');
  const rows = doc.split('\n').filter((line) => /^\| [A-Z]/.test(line) && !/^\| App /.test(line));
  assert.ok(rows.length >= 8, 'the reference names the apps a reader is most likely to have');
  const named = new Map();
  for (const id of appIds()) named.set(APPS[id].name, id);
  for (const row of rows) {
    const cells = row.split('|').map((cell) => cell.trim());
    // The plugin row is the same skills in Claude Code's plugin folder, not a separate app.
    if (/plugin/.test(cells[3])) continue;
    const id = named.get(cells[1]);
    assert.ok(id, 'the reference row ' + cells[1] + ' is an app in the table');
    const folder = shownDir(id);
    assert.ok(cells[3].includes(folder) || cells[3].includes('plugin'), cells[1] + ' names the folder the table gives: ' + folder);
    const call = callText(id);
    if (call) assert.ok(cells[2].includes(call), cells[1] + ' names the call form the table gives: ' + call);
    else assert.match(cells[2], /no form stated/, cells[1] + ' says so where no source states a call form');
  }
});

test('an app id from the skills CLI works with --also, so a reader can use the spelling they already know', () => {
  const box = everyAppHome();
  for (const [alias, id] of Object.entries(ALIASES)) {
    assert.equal(canonical(alias), id, alias + ' is the other spelling of ' + id);
    assert.ok(APPS[id], id + ' is in the table');
  }
  const spelled = install(options(box, { also: ['claude-code'] }));
  const folder = path.join(ownDir('claude', box.home), '100x');
  assert.ok(spelled.events.some((e) => e.kind === 'link' && e.path === folder), 'claude-code links the Claude Code folder');
  assert.throws(() => install(options(box, { also: ['cursor-something'] })), /apps in docs\/harnesses\.md/);
  box.cleanup();
});

test('--also all links every app that has a folder on this machine', () => {
  const box = everyAppHome();
  const result = install(options(box, { also: ['all'] }));
  assert.equal(result.ok, true);
  const linked = new Set(result.events.filter((e) => e.kind === 'link' && e.status === 'created').map((e) => e.path));
  for (const id of appIds()) {
    const dir = ownDir(id, box.home);
    if (!dir || readsAgents(id)) continue;
    assert.ok(linked.has(path.join(dir, '100x')), id + ' got a link in its own folder');
  }
  box.cleanup();
});

test('a second --also all run changes nothing', () => {
  const box = everyAppHome();
  install(options(box, { also: ['all'] }));
  const again = install(options(box, { also: ['all'] }));
  const changed = again.events.filter((e) => e.kind === 'link' && e.status !== 'unchanged');
  assert.deepEqual(changed, [], 'a second run changes nothing');
  box.cleanup();
});

// Rovo Dev CLI became Rovo CLI, which keeps its settings in ~/.rovo and never reads ~/.rovodev/skills.
test('a legacy Rovo Dev home is detected without creating a new Rovo CLI folder', (t) => {
  const box = sandbox();
  t.after(() => box.cleanup());
  fs.mkdirSync(path.join(box.home, '.rovodev'), { recursive: true });
  const plain = cli(['install', '--no-unslop', '--no-bin'], { env: box.env });
  assert.equal(plain.code, 0, plain.err);
  assert.doesNotMatch(plain.out, /No known agent app folder was found here|--also rovodev/);
  assert.match(plain.out, /Found a folder for Rovo CLI\. It reads the shared skills in ~\/\.agents\/skills/);
  const all = cli(['install', '--also', 'all', '--no-unslop', '--no-bin'], { env: box.env });
  assert.equal(all.code, 0, all.err);
  assert.equal(fs.existsSync(path.join(box.home, '.rovo')), false);
  assert.equal(fs.realpathSync(path.join(box.home, '.agents', 'skills', '100x')), fs.realpathSync(path.join(ROOT, 'skills', '100x')));
});

test('Rovo CLI is found by ~/.rovo, and --also rovodev links ~/.rovo/skills, the folder it reads', (t) => {
  const box = sandbox();
  t.after(() => box.cleanup());
  fs.mkdirSync(path.join(box.home, '.rovo'), { recursive: true });
  const plain = cli(['install', '--no-unslop', '--no-bin'], { env: box.env });
  assert.equal(plain.code, 0, plain.err);
  assert.match(plain.out, /Found a folder for Rovo CLI\. Run `100x install --also rovodev`/);
  const linked = cli(['install', '--also', 'rovodev', '--no-unslop', '--no-bin'], { env: box.env });
  assert.equal(linked.code, 0, linked.err);
  assert.equal(fs.realpathSync(path.join(box.home, '.rovo', 'skills', '100x')), fs.realpathSync(path.join(ROOT, 'skills', '100x')), '--also rovodev links ~/.rovo/skills');
  assert.equal(fs.existsSync(path.join(box.home, '.rovodev')), false, 'and makes no ~/.rovodev, which Rovo CLI does not read');
});

test('a shared-folder app is detected from its existing app folder', (t) => {
  const box = sandbox();
  t.after(() => box.cleanup());
  fs.mkdirSync(path.join(box.home, '.grok'), { recursive: true });
  const done = cli(['install', '--no-unslop', '--no-bin'], { env: box.env });
  assert.equal(done.code, 0, done.err);
  assert.doesNotMatch(done.out, /No known agent app folder was found here/);
  assert.match(done.out, /Found a folder for Grok\. It reads the shared skills in ~\/\.agents\/skills/);
});

test('an app that reads ~/.agents/skills is refused with --also, and an unknown id lists the ids that work', () => {
  const box = everyAppHome();
  const shared = appIds().find((id) => readsAgents(id) && !APPS[id].own);
  assert.throws(() => install(options(box, { also: [shared] })), /reads ~\/.agents\/skills/);
  assert.throws(() => install(options(box, { also: ['nope'] })), /apps in docs\/harnesses\.md/);
  box.cleanup();
});

test('--project copies every skill into the repository, and uninstall removes only what it copied', () => {
  const box = sandbox();
  const project = path.join(box.dir, 'repo');
  fs.mkdirSync(project);
  const first = install(options(box, { project }));
  assert.equal(first.ok, true);
  const dir = projectSkillsDir(project);
  const names = fs.readdirSync(dir);
  assert.ok(names.includes('100x'), 'the router is copied');
  assert.ok(names.length > 10, 'every skill is copied');
  for (const name of names) assert.ok(fs.existsSync(path.join(dir, name, 'SKILL.md')), name + ' is a whole skill');
  const second = install(options(box, { project }));
  assert.equal(second.events.filter((e) => e.kind === 'dir' && e.status !== 'unchanged').length, 0, 'a second copy changes nothing');
  fs.appendFileSync(path.join(dir, '100x', 'SKILL.md'), '\n');
  const removed = uninstall(options(box, { project }));
  assert.ok(removed.events.some((e) => e.kind === 'copy' && e.status === 'kept' && e.path === path.join(dir, '100x')), 'an edited copy is kept');
  assert.ok(!fs.existsSync(path.join(dir, '100x-adhd')), 'an untouched copy is removed');
  assert.ok(fs.existsSync(path.join(dir, '100x')), 'the edited copy stays');
  box.cleanup();
});

test('--project-apps copies into the folder an app reads inside a repository, and not into one it does not', () => {
  const box = sandbox();
  const project = path.join(box.dir, 'repo2');
  fs.mkdirSync(project);
  const first = install(options(box, { project, projectApps: ['claude', 'devin'] }));
  assert.equal(first.ok, true);
  for (const dir of [path.join(project, '.claude', 'skills'), path.join(project, '.devin', 'skills')]) {
    assert.ok(fs.existsSync(path.join(dir, '100x', 'SKILL.md')), dir + ' holds the router');
  }
  const second = install(options(box, { project, projectApps: ['claude', 'devin'] }));
  assert.equal(second.events.filter((e) => e.kind === 'copy' && e.status !== 'unchanged').length, 0, 'a second run copies nothing again');
  assert.throws(() => install(options(box, { project, projectApps: ['kimi'] })), /names no folder inside a repository/);
  assert.throws(() => install(options(box, { project, projectApps: ['nope'] })), /apps in docs\/harnesses\.md/);
  uninstall(options(box, { project }));
  assert.ok(!fs.existsSync(path.join(project, '.claude', 'skills', '100x')), 'uninstall removes the copy it made');
  box.cleanup();
});

test('the six apps the repo shipped with still work, and the closing lines name the app that was linked', () => {
  for (const id of ['claude', 'codex', 'cursor', 'grok', 'opencode', 'pi']) {
    assert.ok(APPS[id], id + ' is still in the table');
    assert.ok(callText(id), id + ' still has a call form');
  }
  const box = sandbox();
  fs.mkdirSync(path.join(box.home, '.grok'), { recursive: true });
  const done = cli(['install', '--also', 'grok', '--no-unslop', '--no-bin'], { env: box.env });
  assert.equal(done.code, 0, done.err);
  assert.match(done.out, /Installed\. Call the 100x skill with a brief in a new thread\./);
  assert.match(done.out, /`\/100x` in Grok/);
  box.cleanup();
});

test('the skills follow the portable contract: no harness keys, a body under 500 lines, and a trigger in the first 200 characters', () => {
  const skills = path.join(ROOT, 'skills');
  for (const name of fs.readdirSync(skills)) {
    const file = path.join(skills, name, 'SKILL.md');
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const front = text.slice(0, text.indexOf('\n---', 3));
    assert.ok(!/^allowed-tools:/m.test(front), name + ' has no allowed-tools');
    assert.ok(!/^(model|tools|context|hooks):/m.test(front), name + ' has no harness-specific key');
    const body = text.slice(text.indexOf('\n---', 3) + 4);
    assert.ok(body.split('\n').length < 500, name + ' has a body under 500 lines');
    const description = /^description: "?([\s\S]*?)"?$/m.exec(front)?.[1] ?? '';
    assert.match(description.slice(0, 200), /100x/, name + ' names itself in the first 200 characters of its description');
  }
});
test('an app id works in any case, and a --project install says where the copies went', () => {
  const box = sandbox();
  fs.mkdirSync(path.join(box.home, '.claude'), { recursive: true });
  const done = cli(['install', '--also', 'Claude', '--no-unslop', '--no-bin'], { cwd: box.project, env: box.env });
  assert.equal(done.code, 0, done.err);
  assert.ok(fs.existsSync(path.join(box.home, '.claude', 'skills', '100x')), 'the capitalised id links the same folder');
  const project = path.join(box.dir, 'repo');
  fs.mkdirSync(project);
  const copied = cli(['install', '--project', project, '--project-apps', 'Claude', '--no-unslop', '--no-bin'], { cwd: project, env: box.env });
  assert.equal(copied.code, 0, copied.err);
  assert.match(copied.out, /Copied the skills into `\.agents[\\/]skills` and `\.claude[\\/]skills`\./, 'the closing line names the folders it filled');
  assert.match(copied.out, /A copy, not a link/, 'and says why it is a copy');
  const dry = cli(['install', '--project', project, '--dry-run', '--no-unslop', '--no-bin'], { cwd: project, env: box.env });
  assert.match(dry.out, /Would copy the skills into/, 'a dry run says would copy, not copied');
  box.cleanup();
});
test('the page names the front matter an app would ignore, so a new key is a decision and not a slip', () => {
  const page = fs.readFileSync(path.join(ROOT, 'docs', 'harnesses.md'), 'utf8');
  for (const row of PORTABLE_KEYS) {
    assert.match(page, new RegExp('\\\\| ' + '`' + row.key + '`'), 'the page has a row for ' + row.key);
    assert.match(row.source, /^https:\/\//, row.key + ' names the page that states it');
  }
  assert.match(page, /Front matter that does not travel/, 'the section is on the page');
});
test('a project copy carries the pinned skill too, and does not end by saying no app was found', () => {
  const box = sandbox();
  const project = path.join(box.dir, 'checkout');
  fs.mkdirSync(project);
  const done = cli(['install', '--project', project, '--no-bin'], { cwd: project, env: box.env });
  assert.equal(done.code, 0, done.err);
  assert.ok(fs.existsSync(path.join(project, '.agents', 'skills', 'unslop-text', 'SKILL.md')), 'the pinned skill is copied, because a cloud checkout has no home folder to link it from');
  assert.match(done.out, /Commit the folder with the work it supports/, 'the reader is told what to do with files in their checkout');
  assert.doesNotMatch(done.out, /No known agent app folder was found here/);
  box.cleanup();
});
test('a file where a skills folder should be is named and left alone, and the run still ends', () => {
  const box = sandbox();
  fs.mkdirSync(path.join(box.home, '.claude'));
  fs.writeFileSync(path.join(box.home, '.claude', 'skills'), 'a file, not a folder');
  const run = cli(['install', '--also', 'claude', '--no-bin', '--no-unslop'], { cwd: box.project, env: box.env });
  assert.doesNotMatch(run.err, /EEXIST|ENOTDIR|Error:/, 'no stack trace for a file in the way');
  assert.match(run.out, /is a file, so the skills cannot be linked or copied into it/, 'the run says what it found');
  assert.equal(fs.readFileSync(path.join(box.home, '.claude', 'skills'), 'utf8'), 'a file, not a folder', 'the owner file is untouched');
  box.cleanup();
});

test('an identical copy someone else put in the repository is not recorded, so uninstall leaves it', () => {
  const box = sandbox();
  const project = path.join(box.dir, 'theirs');
  const theirs = path.join(projectSkillsDir(project), '100x');
  fs.cpSync(path.join(ROOT, 'skills', '100x'), theirs, { recursive: true, dereference: true });
  const done = install(options(box, { project }));
  assert.ok(done.events.some((e) => e.kind === 'copy' && e.status === 'present' && e.path === theirs), 'the copy is reported as present, not as one this install made');
  uninstall(options(box, { project }));
  assert.ok(fs.existsSync(path.join(theirs, 'SKILL.md')), 'the owner\'s copy survives uninstall');
  assert.ok(!fs.existsSync(path.join(projectSkillsDir(project), '100x-adhd')), 'the copies this install made are removed');
  box.cleanup();
});

test('a copy with a file added that the skills hash skips, such as metadata.json, counts as edited', () => {
  const box = sandbox();
  const project = path.join(box.dir, 'meta');
  install(options(box, { project }));
  const dir = path.join(projectSkillsDir(project), '100x');
  fs.writeFileSync(path.join(dir, 'metadata.json'), '{"mine":true}\n');
  const removed = uninstall(options(box, { project }));
  assert.ok(removed.events.some((e) => e.kind === 'copy' && e.status === 'kept' && e.path === dir), 'the edited copy is kept');
  assert.ok(fs.existsSync(path.join(dir, 'metadata.json')), 'the added file stays');
  box.cleanup();
});

test('a file where a project skills folder belongs is reported, not thrown, and a copy replaced by a file is kept', () => {
  const box = sandbox();
  const project = path.join(box.dir, 'blocked');
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, '.claude'), 'a file');
  const result = install(options(box, { project, projectApps: ['claude'] }));
  assert.equal(result.ok, false, 'the run says it did not finish');
  assert.ok(result.events.some((e) => e.kind === 'dir' && e.status === 'blocked' && e.path === path.join(project, '.claude', 'skills')), 'the blocked folder is named');
  assert.equal(fs.existsSync(projectSkillsDir(project)), false, 'a blocked named target also stops the shared copies');
  assert.equal(fs.existsSync(options(box).home), false);
  assert.equal(fs.readFileSync(path.join(project, '.claude'), 'utf8'), 'a file');
  assert.equal(install(options(box, { project })).ok, true, 'the shared folder can still be filled separately');
  assert.ok(fs.existsSync(path.join(projectSkillsDir(project), '100x', 'SKILL.md')));
  const copy = path.join(projectSkillsDir(project), '100x-adhd');
  fs.rmSync(copy, { recursive: true });
  fs.writeFileSync(copy, 'now a file');
  const removed = uninstall(options(box, { project }));
  assert.ok(removed.events.some((e) => e.kind === 'copy' && e.status === 'kept' && e.path === copy), 'the file is kept');
  assert.equal(fs.readFileSync(copy, 'utf8'), 'now a file');
  box.cleanup();
});

test('after --also all the closing line names the apps it linked, and does not tell the owner to link them again', () => {
  const box = sandbox();
  fs.mkdirSync(path.join(box.home, '.claude'), { recursive: true });
  const done = cli(['install', '--also', 'all', '--no-unslop', '--no-bin'], { cwd: box.project, env: box.env });
  assert.equal(done.code, 0, done.err);
  assert.match(done.out, /`\/100x` in Claude Code/, 'the call form of the app it linked');
  assert.doesNotMatch(done.out, /Run `100x install --also/, 'no command to link what is linked already');
  box.cleanup();
});

test('a copy whose folder above became a file does not stop install or uninstall', () => {
  const box = sandbox();
  const project = path.join(box.dir, 'odd');
  install(options(box, { project }));
  fs.rmSync(path.join(project, '.agents'), { recursive: true });
  fs.writeFileSync(path.join(project, '.agents'), 'a file');
  const again = install(options(box, { project }));
  assert.ok(again.events.some((e) => e.kind === 'dir' && e.status === 'blocked'), 'the blocked folder is named');
  const removed = uninstall(options(box, { project }));
  assert.equal(removed.ok, true);
  assert.equal(fs.readFileSync(path.join(project, '.agents'), 'utf8'), 'a file', 'the file is left alone');
  box.cleanup();
});

test('a pipe inside a recorded copy is counted, not read, so uninstall cannot hang on it', { skip: process.platform === 'win32' }, () => {
  const box = sandbox();
  const project = path.join(box.dir, 'fifo');
  install(options(box, { project }));
  const dir = path.join(projectSkillsDir(project), '100x');
  spawnSync('mkfifo', [path.join(dir, 'pipe')]);
  const removed = uninstall(options(box, { project }));
  assert.ok(removed.events.some((e) => e.kind === 'copy' && e.status === 'kept' && e.path === dir), 'the changed copy is kept');
  box.cleanup();
});

test('an explicit project target with a stale skill blocks every write and keeps the existing installation', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const { env, project } = box;
  const { home } = options(box);
  const args = ['install', '--project', project, '--project-apps', 'claude', '--project-apps', 'devin'];
  assert.equal(cli(['install', '--no-unslop'], { env, cwd: project }).code, 0);
  const before = fs.readFileSync(path.join(home, 'install.json'));
  const dir = path.join(project, '.claude', 'skills', '100x-cook');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), 'personal');
  for (const flags of [['--dry-run'], [], ['--force']]) {
    const result = cli([...args, ...flags], { env, cwd: project });
    assert.equal(result.code, 1, result.out + result.err);
    assert.ok(result.out.includes(dir));
    assert.match(result.out, /Nothing changed[\s\S]*--dry-run/);
    assert.deepEqual(fs.readFileSync(path.join(home, 'install.json')), before);
    assert.equal(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'), 'personal');
    assert.deepEqual(fs.readdirSync(project), ['.claude']);
  }
});

test('each named install target is required, including repeated flags, with no silent empty targets', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const { home, project, env } = box;
  const dir = path.join(home, '.claude', 'skills', '100x-setup');
  fs.mkdirSync(dir, { recursive: true });
  for (const flags of [['--also', 'claude', '--also', 'grok'], ['--also', 'grok,,claude'], ['--also='], ['--also-dir='], ['--project-apps=']]) {
    const result = cli(['install', ...flags], { env, cwd: project });
    assert.equal(result.code, 1, result.out + result.err);
    assert.match(result.out + result.err, /--dry-run/);
    for (const name of ['.100x', '.agents', '.grok']) assert.equal(fs.existsSync(path.join(home, name)), false);
  }
});
