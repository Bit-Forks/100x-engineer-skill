import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import zlib from 'node:zlib';
import { cli, sandbox } from './helpers.mjs';

// A small project with one bug: the discount is added, not taken off.
const BUGGY = 'const [price, off] = process.argv.slice(2).map(Number);\nconsole.log("total " + (price + off));\n';
const FIXED = BUGGY.replace('price + off', 'price - off');
const CART = 'node cart.mjs 20 5';

function repo({ git = true } = {}) {
  const box = sandbox();
  const at = (name) => path.join(box.project, name);
  fs.writeFileSync(at('cart.mjs'), BUGGY);
  const run = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: box.project, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  if (git) {
    run('init', '-q');
    run('add', '-A');
    run('commit', '-qm', 'first');
  }
  const proof = (...args) => cli(['proof', ...args], { cwd: box.project, env: box.env });
  return { box, at, run, proof, fix: () => fs.writeFileSync(at('cart.mjs'), FIXED) };
}
const tried = (proof, ...more) => proof('try', 'take 5 off a 20 cart', '--run', CART, '--expect', 'total 15', ...more);
const refuses = (result, pattern) => {
  assert.equal(result.code, 1, result.out);
  assert.match(result.err, pattern);
};

function crc(buffer) {
  let c = ~0;
  for (const byte of buffer) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
// A PNG of stripes, so it is not blank. The step makes one picture differ from another.
function png(file, step) {
  const side = 320;
  const rows = Buffer.concat(Array.from({ length: side }, (_, y) => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: side * 3 }, (__, x) => (step === 0 ? 255 : (Math.floor(x / step) * 40 + y) % 256)))])));
  const chunk = (type, data) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc(body));
    return Buffer.concat([head, body, tail]);
  };
  const size = Buffer.alloc(13);
  size.writeUInt32BE(side, 0);
  size.writeUInt32BE(side, 4);
  size.set([8, 2, 0, 0, 0], 8);
  fs.writeFileSync(file, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', size), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
}

test('a fix is proven by the same steps failing before and working after', () => {
  const { box, at, run, proof, fix } = repo();
  fs.writeFileSync(at('notes.txt'), 'the owner was editing this\n');
  const index = fs.readFileSync(at('.git/index'));
  assert.match(proof('start', 'fix', 'The discount is added instead of taken off').out, /^started fix-the-discount-is-added\n/);
  const red = tried(proof, '--before');
  assert.equal(red.code, 0, red.err);
  assert.match(red.out, /That shows the bug/);
  fix();
  assert.equal(tried(proof).code, 0);
  assert.ok(index.equals(fs.readFileSync(at('.git/index'))), 'the owner\'s index is untouched');
  assert.equal(run('status', '--porcelain'), 'M cart.mjs\n?? notes.txt', 'git does not see the proof');
  run('commit', '-qam', 'fix the discount');
  const done = proof('done', '--not-checked', 'carts in another currency');
  assert.equal(done.code, 0, done.err);
  assert.match(done.out, /\*\*Fixed, and here is the proof\*\*/);
  assert.match(done.out, /\| the output lacks "total 15", `total 25` \| works, `total 15` \|/);
  assert.doesNotMatch(done.out, /<br>|<sub>|node cart\.mjs/, 'what goes into a chat has no tags and no commands');
  assert.match(fs.readFileSync(at('.100x/proof/fix-the-discount-is-added/RECEIPT.md'), 'utf8'), /## The commands[\s\S]*node cart\.mjs 20 5/, 'the saved one has the whole commands');
  assert.match(done.out, /\*\*Changed:\*\* 1 file, `cart\.mjs`/, 'the file the owner had open is not claimed as part of the fix');
  assert.match(done.out, /\*\*Not checked:\*\* carts in another currency/);
  assert.match(proof('show').out, /Fixed, and here is the proof/);
  assert.match(proof('list').out, /^proven/);
  refuses(proof('try', 'more', '--run', CART), /No proof is open/);
  box.cleanup();
});

test('a fix is refused with no failing try, with one that never failed, and when nothing changed', () => {
  const { box, proof, fix, at } = repo();
  proof('start', 'fix', 'discount');
  refuses(proof('done', '--not-checked', 'nothing'), /Nothing shows it works yet[\s\S]*No file differs/);
  const calm = proof('try', 'run it', '--run', CART, '--before');
  assert.equal(calm.code, 1);
  assert.match(calm.out, /does not show the bug/);
  fix();
  proof('try', 'run it', '--run', CART);
  refuses(proof('done', '--not-checked', 'nothing'), /Nothing shows the bug and then shows it gone/);
  fs.writeFileSync(at('cart.mjs'), BUGGY);
  box.cleanup();
});

test('a command that fails and then passes on the same files is not a fix', () => {
  const { box, proof, at } = repo();
  fs.writeFileSync(at('flaky.mjs'), "import fs from 'node:fs';\nimport os from 'node:os';\nconst f = os.homedir() + '/ran';\nif (!fs.existsSync(f)) { fs.writeFileSync(f, ''); process.exit(1); }\n");
  proof('start', 'fix', 'flaky');
  proof('try', 'run it', '--run', 'node flaky.mjs', '--before');
  assert.equal(proof('try', 'run it', '--run', 'node flaky.mjs').code, 0);
  refuses(proof('done', '--not-checked', 'nothing'), /Nothing shows the bug and then shows it gone/);
  box.cleanup();
});

test('a change after the last try makes the proof stale until it runs again', () => {
  const { box, proof, fix, at } = repo();
  proof('start', 'fix', 'discount');
  tried(proof, '--before');
  fix();
  tried(proof);
  fs.appendFileSync(at('cart.mjs'), '// tidy\n');
  refuses(proof('done', '--not-checked', 'nothing'), /The files changed after 1 try \(cart\.mjs\)/);
  assert.equal(proof('again').code, 0);
  assert.equal(proof('done', '--not-checked', 'nothing').code, 0);
  assert.match(proof('show').out, /\*\*Not checked:\*\* the agent named nothing/);
  box.cleanup();
});

test('the last result counts, and a failing check refuses the receipt', () => {
  const { box, proof, fix } = repo();
  proof('start', 'fix', 'discount');
  tried(proof, '--before');
  fix();
  tried(proof);
  const check = proof('try', 'the test suite', '--check', '--run', 'node -e "process.exit(3)"');
  assert.equal(check.code, 1);
  refuses(proof('done', '--not-checked', 'nothing'), /"the test suite" still fails \(fails, exit 3\)/);
  box.cleanup();
});

test('a feature needs a try of its own and one answered second look, or the reason there is none', () => {
  const { box, proof, fix } = repo();
  const id = /started (\S+)/.exec(proof('start', 'feature', 'Take money off a cart').out)[1];
  refuses(proof('review', 'node cart.mjs'), /Try the change yourself first/);
  fix();
  proof('try', 'the suite', '--check', '--run', 'node --version');
  refuses(proof('done', '--not-checked', 'nothing', '--no-review', 'no second model here'), /do not count as using it/);
  tried(proof);
  refuses(proof('done', '--not-checked', 'nothing'), /A feature gets one second look/);
  assert.equal(proof('review', 'node cart.mjs 20 5').code, 0);
  const loop = path.join(box.project, '.100x', 'loops', id);
  const ask = fs.readFileSync(path.join(loop, 'ask.md'), 'utf8');
  assert.match(ask, /word for word: Take money off a cart/);
  assert.match(ask, /- cart\.mjs/);
  assert.match(fs.readFileSync(path.join(loop, 'task.md'), 'utf8'), /You are the independent judge of one loop/);
  const call = cli(['review-call', '--loop', id], { cwd: box.project, env: box.env });
  assert.equal(call.code, 0, call.err);
  fs.writeFileSync(path.join(loop, 'judge.md'), 'Judged by: running\n\n- minor. A discount over the price gives a negative total\n');
  refuses(proof('done', '--not-checked', 'nothing'), /The second look is not finished/);
  fs.appendFileSync(path.join(loop, 'judge.md'), '\nDrifting: no\nBetter: no\n');
  refuses(proof('done', '--not-checked', 'nothing'), /The second look has no answers/);
  fs.writeFileSync(path.join(loop, 'answers.md'), 'Left as it is, the owner decides\n');
  const done = proof('done', '--not-checked', 'nothing', '--judge', 'Model B');
  assert.equal(done.code, 0, done.err);
  assert.match(done.out, /\*\*Built, and here is the proof\*\*/);
  assert.match(done.out, /a separate judge \(Model B\) used it and did NOT find the project better/, 'a no from the judge is on the receipt');
  box.cleanup();
});

test('a feature with no judge says so on the receipt', () => {
  const { box, proof, fix } = repo();
  proof('start', 'feature', 'discounts');
  fix();
  tried(proof);
  const done = proof('done', '--not-checked', 'nothing', '--no-review', 'no second model was reachable');
  assert.match(done.out, /\*\*Second look:\*\* none, no second model was reachable/);
  box.cleanup();
});

test('pictures have to be new, real and different', () => {
  const { box, proof, fix, at } = repo();
  const shots = path.join(box.dir, 'shots');
  fs.mkdirSync(shots);
  const picture = (name, step) => {
    png(path.join(shots, name), step);
    return path.join(shots, name);
  };
  const old = picture('old.png', 9);
  fs.utimesSync(old, new Date(0), new Date(0));
  proof('start', 'fix', 'the button is cut off');
  refuses(proof('try', 'the cart page', '--shot', old), /older than this task/);
  refuses(proof('try', 'the cart page', '--shot', picture('blank.png', 0)), /looks blank/);
  refuses(proof('try', 'the cart page', '--shot', at('cart.mjs')), /The picture/);
  const same = picture('a.png', 9);
  assert.equal(proof('try', 'the cart page', '--shot', same, '--before').code, 0);
  fix();
  proof('try', 'the cart page', '--shot', same);
  refuses(proof('done', '--not-checked', 'nothing'), /Nothing shows the bug and then shows it gone/);
  proof('try', 'the cart page', '--shot', picture('b.png', 30));
  const done = proof('done', '--not-checked', 'nothing');
  assert.equal(done.code, 0, done.err);
  assert.match(done.out, /\| seen in a picture \| seen in a picture \|/);
  assert.match(proof('show').out, /\[picture\]\(try-1\.png\) \| \[picture\]\(try-3\.png\)/);
  assert.match(done.out, /pictures were taken by the agent/);
  box.cleanup();
});

test('a command that never started is not evidence, and one that hangs is stopped', (t) => {
  const { box, proof, at, fix } = repo();
  t.after(box.cleanup);
  proof('start', 'fix', 'discount');
  refuses(proof('try', 'x', '--before', '--run', 'no-such-command-here'), /did not start/);
  const files = at('.100x/proof/fix-discount');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(files, 'proof.json'), 'utf8')).tries, []);
  assert.equal(fs.readdirSync(files).some((name) => name.startsWith('try-')), false);

  const command = 'node -e "setTimeout(() => {}, 10000)"';
  const slow = proof('try', 'x', '--before', '--timeout', '1', '--run', command);
  assert.match(slow.out, /never ended\. That shows the bug/);
  assert.equal(tried(proof, '--before').code, 0);
  fix();
  assert.equal(tried(proof).code, 0);
  const again = proof('try', 'x', '--timeout', '1', '--run', command);
  assert.equal(again.code, 1, again.out);
  assert.match(again.out, /never ended/);
  refuses(proof('done', '--not-checked', 'nothing'), /"x" still fails \(never ended\)/);
});

test('a command that ignores the stop signal is killed, with what it started', { skip: process.platform === 'win32' && 'taskkill /F cannot be ignored' }, async (t) => {
  const { box, proof, at } = repo();
  t.after(box.cleanup);
  fs.writeFileSync(at('stubborn.mjs'), "import fs from 'node:fs';\nprocess.on('SIGTERM', () => {});\nfs.writeFileSync(process.argv[2], String(process.pid));\nsetTimeout(() => {}, 15000);\n");
  proof('start', 'fix', 'discount');
  const stopped = async (name) => {
    const pid = Number(fs.readFileSync(path.join(box.dir, name), 'utf8'));
    assert.ok(Number.isInteger(pid) && pid > 0);
    // The OS may still have the stopped child as a zombie while its adoptive parent reaps it.
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const state = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' });
      assert.ifError(state.error);
      if (state.status === 1 || state.stdout.trim().startsWith('Z')) return;
      await sleep(20);
    }
    assert.fail(name + ' still runs');
  };
  const direct = proof('try', 'x', '--timeout', '2', '--run', 'exec node stubborn.mjs "' + path.join(box.dir, 'one') + '"');
  assert.equal(direct.code, 1);
  assert.match(direct.out, /never ended/);
  await stopped('one');
  // The shell ends on the signal and its pipes close, and the program it started stays.
  const child = proof('try', 'y', '--timeout', '2', '--run', 'node stubborn.mjs "' + path.join(box.dir, 'two') + '" >/dev/null 2>&1 & sleep 15');
  assert.equal(child.code, 1);
  assert.match(child.out, /never ended/);
  await stopped('two');
});

test('a try does not count when the files changed while it ran', (t) => {
  const { box, proof, fix, at } = repo();
  t.after(box.cleanup);
  proof('start', 'fix', 'discount');
  tried(proof, '--before');
  fix();
  // The command reads the good file, and then somebody edits it before the command ends.
  const edit = "import fs from 'node:fs';\nconst f = process.argv[2];\nif (!fs.existsSync(f)) { fs.writeFileSync(f, ''); fs.appendFileSync('cart.mjs', '// edited\\n'); }\n";
  fs.writeFileSync(path.join(box.dir, 'edit.mjs'), edit);
  const run = CART + ' && node "' + path.join(box.dir, 'edit.mjs') + '" "' + path.join(box.dir, 'once') + '"';
  const mixed = proof('try', 'and once more', '--run', run);
  assert.equal(mixed.code, 1);
  assert.match(mixed.out, /files changed while it ran \(cart\.mjs\)/);
  tried(proof);
  refuses(proof('done', '--not-checked', 'nothing'), /Files changed while "and once more" ran \(cart\.mjs\)/);
  assert.equal(proof('again').code, 0);
  assert.equal(proof('done', '--not-checked', 'nothing').code, 0);
  assert.match(fs.readFileSync(at('cart.mjs'), 'utf8'), /edited/);
});

test('a command that writes the same file each time counts from its second run', (t) => {
  const { box, proof, fix } = repo();
  t.after(box.cleanup);
  proof('start', 'fix', 'discount');
  tried(proof, '--before');
  fix();
  proof('try', 'take 5 off a 20 cart', '--run', CART, '--expect', 'total 15');
  assert.equal(proof('try', 'the build', '--check', '--run', 'node cart.mjs 1 1 > built.txt').code, 1);
  refuses(proof('done', '--not-checked', 'nothing'), /Files changed while "the build" ran \(built\.txt\)/);
  assert.equal(proof('again').code, 0);
  assert.equal(proof('done', '--not-checked', 'nothing').code, 0);
});

test('a failing try that edits files cannot show the old bug', (t) => {
  const { box, proof, fix } = repo();
  t.after(box.cleanup);
  proof('start', 'fix', 'discount');
  const run = CART + ' && node -e "require(\'node:fs\').writeFileSync(\'built.txt\', \'stable\')"';
  const red = proof('try', 'take 5 off a 20 cart', '--before', '--run', run, '--expect', 'total 15');
  assert.equal(red.code, 1);
  assert.match(red.out, /files changed while it ran \(built\.txt\)/);
  fix();
  assert.equal(proof('try', 'take 5 off a 20 cart', '--run', run, '--expect', 'total 15').code, 0);
  refuses(proof('done', '--not-checked', 'nothing'), /Nothing shows the bug and then shows it gone/);
});

test('a command that exits zero after the Git index breaks must be retried', (t) => {
  const { box, at, proof, run, fix } = repo();
  t.after(box.cleanup);
  // Keep the same cached stat data after the same-size edit, regardless of timestamp resolution.
  run('config', 'core.checkStat', 'minimal');
  run('config', 'core.trustctime', 'false');
  const cartTime = Math.floor(fs.statSync(at('cart.mjs')).mtimeMs / 1000);
  const indexFile = at('.git/index');
  fs.utimesSync(indexFile, cartTime, cartTime);
  const index = fs.readFileSync(indexFile);
  const helper = path.join(box.dir, 'break-index.mjs');
  fs.writeFileSync(helper, `import fs from 'node:fs';
const once = new URL('./once', import.meta.url);
if (!fs.existsSync(once)) {
  fs.writeFileSync(once, '');
  fs.writeFileSync('.git/index', 'broken index');
}
`);
  proof('start', 'fix', 'discount');
  tried(proof, '--before');
  fix();
  fs.utimesSync(at('cart.mjs'), cartTime, cartTime);
  assert.equal(tried(proof).code, 0);
  const result = proof('try', 'use the fixed cart', '--run', CART + ' && node "' + helper + '"');
  assert.equal(result.code, 1, result.out + result.err);
  assert.match(result.out, /Git comparison unavailable[\s\S]*100x proof again/);
  assert.doesNotMatch(result.out, /files changed/i);
  const dir = at('.100x/proof/fix-discount');
  const recorded = JSON.parse(fs.readFileSync(path.join(dir, 'proof.json'), 'utf8')).tries.at(-1);
  assert.equal(recorded.passed, false);
  assert.match(fs.readFileSync(path.join(dir, recorded.output), 'utf8'), /total 15\n[\s\S]*\[exit 0\]/);
  fs.writeFileSync(indexFile, index);
  fs.utimesSync(indexFile, cartTime + 1, cartTime + 1);
  const done = proof('done', '--not-checked', 'nothing');
  refuses(done, /Git comparison unavailable for "use the fixed cart"[\s\S]*100x proof again/);
  assert.doesNotMatch(done.err, /files changed/i);
  assert.equal(proof('again').code, 0);
  assert.equal(proof('done', '--not-checked', 'nothing').code, 0);
});

test('a before try still needs its initial Git snapshot when the command repairs the index', (t) => {
  const { box, at, proof, fix } = repo();
  t.after(box.cleanup);
  proof('start', 'fix', 'discount');
  fs.renameSync(at('.git/index'), path.join(box.dir, 'index'));
  fs.mkdirSync(at('.git/index'));
  const helper = path.join(box.dir, 'restore-index.mjs');
  fs.writeFileSync(helper, `import fs from 'node:fs';
if (fs.statSync('.git/index').isDirectory()) {
  fs.rmdirSync('.git/index');
  fs.copyFileSync(new URL('./index', import.meta.url), '.git/index');
}
`);
  const run = 'node "' + helper + '" && ' + CART;
  const attempt = (...extra) => proof('try', 'apply the discount', '--run', run, '--expect', 'total 15', ...extra);
  const red = attempt('--before');
  assert.equal(red.code, 1, red.out + red.err);
  assert.match(red.out, /Git comparison unavailable[\s\S]*100x proof try with --before/);
  assert.doesNotMatch(red.out, /files changed|That shows the bug/i);
  assert.ok(fs.statSync(at('.git/index')).isFile(), 'the command ran and repaired the index');
  fix();
  assert.equal(attempt().code, 0);
  refuses(proof('done', '--not-checked', 'nothing'), /Nothing shows the bug and then shows it gone/);
  fs.writeFileSync(at('cart.mjs'), BUGGY);
  assert.equal(attempt('--before').code, 0);
  fix();
  assert.equal(attempt().code, 0);
  assert.equal(proof('done', '--not-checked', 'nothing').code, 0);
});

test('a lost Git repository at finalization leaves the proof open until Git is restored', (t) => {
  const { box, at, proof, fix } = repo();
  t.after(box.cleanup);
  proof('start', 'fix', 'discount');
  tried(proof, '--before');
  fix();
  tried(proof);
  const gitDir = path.join(box.dir, 'git-backup');
  fs.renameSync(at('.git'), gitDir);
  const done = proof('done', '--not-checked', 'nothing');
  refuses(done, /Git comparison unavailable[\s\S]*100x proof done again/);
  assert.doesNotMatch(done.err, /files changed/i);
  assert.match(proof('list').out, /^open/);
  assert.ok(!fs.existsSync(at('.100x/proof/fix-discount/RECEIPT.md')));
  fs.renameSync(gitDir, at('.git'));
  assert.equal(proof('done', '--not-checked', 'nothing').code, 0);
});

test('a proof that started without Git cannot lose a Git snapshot once a try has one', (t) => {
  const { box, at, proof, run, fix } = repo({ git: false });
  t.after(box.cleanup);
  proof('start', 'feature', 'discount');
  run('init', '-q');
  fs.writeFileSync(at('.git/info/exclude'), '.100x/\n');
  fix();
  const helper = path.join(box.dir, 'move-git.mjs');
  fs.writeFileSync(helper, "import fs from 'node:fs';\nfs.renameSync('.git', new URL('./git-backup', import.meta.url));\n");
  const lost = proof('try', 'apply the discount', '--run', CART + ' && node "' + helper + '"');
  assert.equal(lost.code, 1, lost.out + lost.err);
  assert.match(lost.out, /Git comparison unavailable/);
  const subsequent = tried(proof);
  assert.equal(subsequent.code, 1, subsequent.out + subsequent.err);
  assert.match(subsequent.out, /Git comparison unavailable/);
  refuses(proof('done', '--not-checked', 'nothing', '--no-review', 'fixture'), /Git comparison unavailable/);
});

test('pictures distinguish Git comparison failures from actual file changes', (t) => {
  const { box, at, proof, fix } = repo();
  t.after(box.cleanup);
  proof('start', 'feature', 'discount');
  fix();
  const shot = path.join(box.dir, 'cart.png');
  png(shot, 9);
  const record = () => proof('try', 'cart page', '--shot', shot);
  assert.equal(record().code, 0);
  const index = fs.readFileSync(at('.git/index'));
  fs.writeFileSync(at('.git/index'), 'broken index');
  const again = proof('again');
  assert.equal(again.code, 1, again.out + again.err);
  assert.match(again.out, /Git comparison unavailable[\s\S]*100x proof again/);
  assert.doesNotMatch(again.out, /files changed/i);
  const unknown = record();
  assert.equal(unknown.code, 1, unknown.out + unknown.err);
  assert.match(unknown.out, /Git comparison unavailable[\s\S]*take the picture again/);
  fs.writeFileSync(at('.git/index'), index);
  const done = () => proof('done', '--not-checked', 'nothing', '--no-review', 'fixture');
  refuses(done(), /Git comparison unavailable for "cart page"[\s\S]*take the picture again/);
  png(shot, 19);
  assert.equal(record().code, 0);
  assert.equal(done().code, 0);
});

test('a proof edited by hand proves nothing', () => {
  const { box, proof, at } = repo();
  proof('start', 'fix', 'discount');
  const file = at('.100x/proof/fix-discount/proof.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"tries": []', '"tries": [ ]'));
  refuses(proof('done', '--id', 'fix-discount', '--not-checked', 'nothing'), /changed by hand/);
  box.cleanup();
});

test('two open proofs need an id, and a dropped one is out of the way', () => {
  const { box, proof } = repo();
  proof('start', 'fix', 'discount');
  proof('start', 'fix', 'discount');
  refuses(tried(proof, '--before'), /More than one proof is open: fix-discount, fix-discount-2/);
  assert.equal(proof('drop', 'started twice', '--id', 'fix-discount').code, 0);
  assert.equal(tried(proof, '--before').code, 0);
  box.cleanup();
});

test('without git the receipt says what it cannot know', () => {
  const { box, proof, fix } = repo({ git: false });
  assert.match(proof('start', 'fix', 'discount').out, /git cannot compare the files here/);
  const before = tried(proof, '--before');
  assert.equal(before.code, 0, before.err);
  assert.match(before.out, /Git comparison unavailable/);
  fix();
  const after = tried(proof);
  assert.equal(after.code, 0, after.err);
  assert.match(after.out, /Git comparison unavailable/);
  const done = proof('done', '--not-checked', 'nothing');
  assert.equal(done.code, 0, done.err);
  assert.match(done.out, /\*\*Changed:\*\* not known[\s\S]*Git comparison unavailable/);
  box.cleanup();
});

test('a proof is not a run, so a full run can still begin in the folder', () => {
  const { box, proof } = repo();
  proof('start', 'fix', 'discount');
  const init = cli(['init', '--json'], { cwd: box.project, env: box.env });
  assert.equal(init.code, 0, init.err);
  assert.equal(JSON.parse(init.out).earlier ?? null, null);
  box.cleanup();
});
