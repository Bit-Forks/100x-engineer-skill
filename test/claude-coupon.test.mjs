import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const fixture = fileURLToPath(new URL('../docs/examples/coupon/', import.meta.url));
const bin = process.env.X100_COUPON_CLI
  ? path.resolve(process.env.X100_COUPON_CLI)
  : fileURLToPath(new URL('../bin/100x.mjs', import.meta.url));
const ask = 'Coupon adds money to the cart';
const proofId = 'fix-coupon-adds-money-to';
const browserGap = 'Browser layout and form interaction';

function snapshot(root, skip = []) {
  const files = new Map();
  for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    const file = path.join(entry.parentPath, entry.name);
    const relative = path.relative(root, file);
    if (skip.includes(relative.split(path.sep)[0])) continue;
    const stat = fs.lstatSync(file);
    assert.ok(stat.isDirectory() || (stat.isFile() && stat.nlink === 1), 'Expected an ordinary entry at ' + relative);
    files.set(relative, stat.isDirectory() ? null : fs.readFileSync(file));
  }
  return files;
}

test('the CLI-only Claude coupon exercise leaves a local before and after receipt', (t) => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), '100x-claude-coupon-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const home = path.join(dir, 'home');
  const project = path.join(dir, 'cart');
  const at = (...parts) => path.join(project, ...parts);
  fs.mkdirSync(home);
  fs.cpSync(fixture, project, { recursive: true });

  const system = Object.fromEntries(['PATH', 'SystemRoot', 'WINDIR', 'PATHEXT']
    .filter((name) => process.env[name] !== undefined)
    .map((name) => [name, process.env[name]]));
  const env = {
    ...system, HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, '.config'),
    APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
    TMPDIR: dir, TMP: dir, TEMP: dir,
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_OPTIONAL_LOCKS: '0',
  };
  const run = (program, args, expected = 0) => {
    const result = spawnSync(program, args, { cwd: project, env, encoding: 'utf8', timeout: 20_000 });
    assert.ifError(result.error);
    assert.equal(result.status, expected, [program, ...args, result.stderr, result.stdout].join(' '));
    return expected === 0 ? result.stdout.trim() : result.stderr.trim();
  };
  const claude = (...args) => run(process.execPath, [bin, 'claude', ...args]);
  const proof = (...args) => claude('proof', ...args);
  const probe = 'scripts/cart-total.mjs';
  const save10 = ['Apply SAVE10 to the cart', '--argv', JSON.stringify(['node', probe, 'SAVE10']), '--expect', '$44.10'];

  run('git', ['init', '-q', '--template=']);
  const workingFiles = snapshot(project, ['.git']);
  const gitMetadata = snapshot(at('.git'));
  const gitStatus = () => run('git', ['status', '--porcelain=v1', '--untracked-files=all']);
  const originalStatus = gitStatus();

  const doctor = JSON.parse(claude('doctor', '--json'));
  assert.deepEqual(doctor.map(({ name }) => name).sort(), ['100x', 'config', 'judge', 'node']);
  assert.ok(doctor.every(({ status }) => status === 'ok'));
  assert.equal(doctor.find(({ name }) => name === '100x').detail, claude('version'));
  assert.match(run(process.execPath, [bin, 'claude', 'proof', 'start', 'fix', ask], 1), /owner.*100x claude prepare/);
  assert.deepEqual(fs.readdirSync(home), []);
  assert.equal(fs.existsSync(at('.100x')), false);

  assert.match(claude('prepare'), /private evidence key/);
  const ownerState = path.join(home, '.100x');
  assert.deepEqual(fs.readdirSync(ownerState), ['audit.key']);
  assert.equal(fs.lstatSync(path.join(ownerState, 'audit.key')).isFile(), true);

  assert.equal(proof('start', 'fix', ask), 'started ' + proofId);
  assert.equal(run(process.execPath, [probe, 'SAVE10']), '$53.90');
  assert.match(proof('try', ...save10, '--before', '--expect-before', '$53.90'), /Before: the exact old result matched and the expected output was missing\. That shows the bug/);

  const cart = at('src', 'cart.mjs');
  const broken = fs.readFileSync(cart, 'utf8');
  assert.match(broken, /subtotalCents \+ /, 'The fixture starts by adding the discount');
  const fixed = broken.replace('subtotalCents + ', 'subtotalCents - ');
  fs.writeFileSync(cart, fixed);

  assert.equal(run(process.execPath, [probe, 'SAVE10']), '$44.10');
  assert.match(proof('try', ...save10), /works \(exit 0\)/);
  assert.match(proof('try', 'Apply HALF to the cart', '--argv', JSON.stringify(['node', probe, 'HALF']), '--expect', '$24.50'), /works \(exit 0\)/);
  assert.match(proof('try', 'Open the cart without a coupon', '--argv', JSON.stringify(['node', probe]), '--expect', '$49.00'), /works \(exit 0\)/);
  assert.match(proof('try', 'Run the cart tests', '--check', '--argv', '["node","--test","checks/cart.mjs"]'), /works \(exit 0\)/);

  const done = proof('done', '--not-checked', browserGap);
  assert.match(done, /saved .*\.100x\/claude-proof\/fix-coupon-adds-money-to\/RECEIPT\.md$/);
  const proofDir = at('.100x', 'claude-proof', proofId);
  const receipt = fs.readFileSync(path.join(proofDir, 'RECEIPT.md'), 'utf8').trim();
  assert.equal(proof('show'), receipt);
  assert.equal(claude('report', '--print'), receipt);
  assert.equal(claude('report'), '.100x/claude-proof/' + proofId + '/RECEIPT.md');
  const status = JSON.parse(claude('status', '--json'));
  assert.equal(status.id, proofId);
  assert.equal(status.tries, 5);
  assert.equal(status.state, 'proven');
  assert.equal(status.reviewStatus, 'unreviewed');
  assert.equal(status.finished, true);
  assert.equal(status.receipt, claude('report'));
  assert.ok(Date.parse(status.updatedAt) >= Date.parse(status.startedAt));
  assert.doesNotMatch(claude('status'), /hours ago|NOT FINISHED/);
  assert.ok(!fs.existsSync(at('.100x', 'REPORT.html')) && !fs.existsSync(at('.100x', 'REPORT.md')));
  assert.match(receipt, /\| Apply SAVE10 to the cart \| the exact old result matched and the expected output was missing \| works \(exit 0\) \|/);
  assert.match(receipt, /\| Apply HALF to the cart \| not tried \| works \(exit 0\) \|/);
  assert.match(receipt, /\| Open the cart without a coupon \| not tried \| works \(exit 0\) \|/);
  assert.match(receipt, /\*\*The project's own checks:\*\* Run the cart tests passes/);
  assert.match(receipt, /\*\*Changed:\*\* 1 file, \x60src\/cart\.mjs\x60/);
  assert.match(receipt, /\*\*Second look:\*\* UNREVIEWED/);
  assert.ok(receipt.includes('**Not checked:** ' + browserGap));

  const record = JSON.parse(fs.readFileSync(path.join(proofDir, 'proof.json'), 'utf8'));
  assert.equal(record.tries.length, 5);
  assert.equal(record.tries[0].commandKey, record.tries[1].commandKey);
  assert.equal(record.tries.filter(({ check }) => check).length, 1);
  assert.equal(record.review.looked, false);

  workingFiles.set(path.join('src', 'cart.mjs'), Buffer.from(fixed));
  assert.deepEqual(snapshot(project, ['.git', '.100x']), workingFiles);
  assert.equal(gitStatus(), originalStatus);
  assert.deepEqual(snapshot(at('.git')), gitMetadata);
  assert.deepEqual(fs.readdirSync(at('.100x')).sort(), ['.gitignore', 'claude-proof']);
  assert.deepEqual(fs.readdirSync(home), ['.100x']);
  assert.deepEqual(fs.readdirSync(ownerState), ['audit.key']);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['cart', 'home']);
});
