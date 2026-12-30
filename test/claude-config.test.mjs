import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/100x.mjs', import.meta.url));

function box(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), '100x-claude-config-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const home = path.join(dir, 'home');
  const parent = path.join(dir, 'parent');
  const project = path.join(parent, 'project');
  fs.mkdirSync(home);
  fs.mkdirSync(project, { recursive: true });
  const env = {
    ...process.env, HOME: home, USERPROFILE: home,
    X100_HOME: path.join(home, '.100x'), X100_SKILLS_DIR: path.join(home, '.agents', 'skills'),
    X100_PLAYWRIGHT_FROM: path.join(dir, 'playwright'),
  };
  const run = (...args) => {
    const result = spawnSync(process.execPath, [BIN, 'claude', ...args], { cwd: project, env, encoding: 'utf8', timeout: 8000 });
    assert.ifError(result.error);
    return result;
  };
  const ok = (...args) => {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return result.stdout.trim();
  };
  return { dir, home, parent, project, env, run, ok };
}

function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}

test('Claude setup starts from local defaults and never inherits standalone or ancestor settings', (t) => {
  const { parent, project, env, run, ok } = box(t);
  const global = path.join(env.X100_HOME, 'config.json');
  const ancestor = path.join(parent, '.100x', 'claude-config.json');
  const standalone = path.join(project, '.100x', 'config.json');
  write(global, 'PRIVATE-GLOBAL invalid JSON');
  write(ancestor, JSON.stringify({ review: { enabled: true }, polish: { passes: 9 } }));
  assert.equal(ok('config', 'get', 'review.enabled'), 'false');
  assert.equal(run('config', 'set', 'review.enabled', 'true', '--local').status, 1);
  ok('init', '--no-git');
  write(standalone, 'PRIVATE-STANDALONE invalid JSON');
  assert.equal(ok('config', 'get', 'polish.passes'), '1');
  assert.equal(ok('config', 'get', 'deploy.preview'), 'off');
  assert.equal(ok('config', 'get', 'deploy.prod'), 'never');
  assert.equal(ok('config', 'get', 'watchdog.mode'), 'off');
  assert.equal(ok('config', 'validate'), 'config ok');
  assert.equal(ok('config', 'path'), `local ${path.join(project, '.100x', 'claude-config.json')}`);
  assert.match(ok('config', 'set', 'review.enabled', 'true', '--local'), /when the owner requests it for the run/);
  assert.equal(ok('config', 'get', 'review.enabled', '--local'), 'true');
  assert.match(ok('config', 'unset', 'review.enabled', '--local'), /UNREVIEWED/);
  assert.equal(ok('config', 'get', 'review.enabled'), 'false');
  assert.equal(fs.readFileSync(global, 'utf8'), 'PRIVATE-GLOBAL invalid JSON');
  assert.equal(fs.readFileSync(standalone, 'utf8'), 'PRIVATE-STANDALONE invalid JSON');
  assert.equal(JSON.parse(fs.readFileSync(ancestor, 'utf8')).polish.passes, 9);
});

test('Claude presets adjust the local plan without enabling delegation or automatic work', (t) => {
  const { ok } = box(t);
  ok('init', '--no-git');
  assert.match(ok('config', 'preset'), /Current preset is standard/);
  assert.match(ok('config', 'preset', 'full', '--local'), /Preset full/);
  assert.equal(ok('config', 'get', 'polish.passes'), '3');
  assert.equal(ok('config', 'get', 'review.rounds'), '5');
  assert.equal(ok('config', 'get', 'review.enabled'), 'false');
  assert.equal(ok('config', 'get', 'polish.judge'), 'false');
  assert.equal(ok('config', 'get', 'depth.max'), '0');
  ok('config', 'set', 'polish.passes', '4', '--local');
  ok('config', 'preset', 'medium', '--local', '--keep-mine');
  assert.equal(ok('config', 'get', 'polish.passes'), '4');
  assert.equal(ok('config', 'get', 'review.rounds'), '5');
  ok('config', 'preset', 'standard', '--local');
  assert.equal(ok('config', 'get', 'polish.passes'), '1');
  assert.equal(ok('config', 'get', 'review.rounds'), '2');
});

test('Claude settings redact unsafe keys and values from every configuration readback and error', (t) => {
  const { project, run, ok } = box(t);
  ok('init', '--no-git');
  const file = path.join(project, '.100x', 'claude-config.json');
  write(file, JSON.stringify({
    review: { command: 'PRIVATE-COMMAND', provider: 'PRIVATE-PROVIDER', rounds: 1.5, options: { PRIVATE_OPTION: 'PRIVATE-OPTION' } },
    test: { budget: 'PRIVATE-BUDGET' },
    deploy: { preview: 'auto', previewCommand: 'PRIVATE-PREVIEW' },
    'PRIVATE-UNKNOWN': { child: 'PRIVATE-CHILD' },
  }));
  const reject = (...args) => {
    const { status, stdout, stderr } = run(...args);
    assert.equal(status, 1, stdout || stderr);
    assert.doesNotMatch(stdout + stderr, /PRIVATE[-_]/);
    return stdout + stderr;
  };
  assert.doesNotMatch(ok('config'), /PRIVATE[-_]/);
  assert.equal(ok('config', 'get', 'deploy.preview'), 'off');
  assert.equal(ok('config', 'get', 'review.rounds'), '2');
  assert.match(reject('config', 'validate'), /review\.rounds must be a whole number/);
  assert.match(reject('doctor', '--json'), /test\.budget must be one of/);
  for (const args of [
    ['print', '--sources'], ['get', 'review'], ['get', 'review.command'], ['get', 'PRIVATE-UNKNOWN'],
    ['role', 'review', '--provider', 'PRIVATE-PROVIDER'], ['target', 'review'],
    ['set', 'deploy.preview', 'auto', '--local'], ['set', 'review.command', 'PRIVATE-COMMAND', '--local'],
    ['set', 'review.enabled', 'true', '--global'], ['set', 'test.budget', 'PRIVATE-BUDGET', '--local'],
    ['unset', 'polish.passes', '--PRIVATE-FLAG'], ['preset', 'PRIVATE-PRESET', '--local'],
  ]) reject('config', ...args);
  ok('config', 'set', 'review.rounds', '3', '--local');
  ok('config', 'unset', 'test.budget', '--local');
  assert.doesNotMatch(ok('config', 'validate'), /PRIVATE[-_]/);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).review.command, 'PRIVATE-COMMAND');
  write(file, '{"review":{"model":"PRIVATE-MALFORMED');
  reject('config', 'validate');
  reject('doctor', '--json');
});

test('Claude doctor works with a clean home and never loads a discovered browser package', (t) => {
  const { dir, home, env, run, ok } = box(t);
  const marker = path.join(dir, 'playwright-imported');
  const browser = path.join(env.X100_PLAYWRIGHT_FROM, 'node_modules', 'playwright');
  write(path.join(browser, 'package.json'), JSON.stringify({ name: 'playwright', version: '1.0.0', main: 'index.cjs' }));
  write(path.join(browser, 'index.cjs'), `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'imported'); module.exports = { chromium: {} };`);
  const checks = JSON.parse(ok('doctor', '--json'));
  assert.deepEqual(checks.map(({ name, status }) => [name, status]), [
    ['node', 'ok'], ['100x', 'ok'], ['config', 'ok'], ['judge', 'ok'],
  ]);
  assert.equal(checks.find(({ name }) => name === 'judge').state, 'off');
  const deep = run('doctor', '--deep');
  assert.equal(deep.status, 1);
  assert.match(deep.stderr, /supported options/);
  assert.equal(fs.existsSync(marker), false);
  assert.deepEqual(fs.readdirSync(home), []);
});
