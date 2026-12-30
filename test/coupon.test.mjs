import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createCartServer } from '../docs/examples/coupon/src/server.mjs';
import { collectStrings } from '../lib/page-checks.mjs';
import { resolvePlaywright } from '../lib/playwright.mjs';
import { runProgram } from '../lib/proc.mjs';
import { BIN, ROOT, browserSkip, cli, sandbox } from './helpers.mjs';

const ask = 'the coupon on the cart page adds money instead of taking it off';
const fixture = path.join(ROOT, 'docs', 'examples', 'coupon');
const unchecked = ['--not-checked', 'browser rendering and form interaction'];

test('the starter cart has usable touch targets and still reproduces the reported bug', { skip: browserSkip }, async (t) => {
  const server = createCartServer().listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const browser = await resolvePlaywright().playwright.chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ hasTouch: true, isMobile: true });
  const cart = `http://127.0.0.1:${server.address().port}/cart`;
  for (const [width, height] of [[280, 653], [390, 844], [640, 360], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    await page.goto(cart);
    const field = page.getByLabel('Coupon code');
    const apply = page.getByRole('button', { name: 'Apply coupon' });
    for (const control of [field, apply]) {
      const box = await control.boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44, `${width}px, ${control}: ${JSON.stringify(box)}`);
      assert.ok(box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height);
    }
    assert.equal(await page.locator('#total').innerText(), '$49.00');
    await field.fill('SAVE10');
    await Promise.all([page.waitForURL(cart + '?coupon=SAVE10'), apply.tap()]);
    assert.equal(await field.inputValue(), 'SAVE10');
    assert.equal(await page.locator('#total').innerText(), '$53.90');
    assert.ok((await page.evaluate(collectStrings)).includes('Total $53.90'), 'screen evidence keeps the total and its label together');
    assert.equal(await page.locator('html').evaluate((element) => element.scrollWidth), width);
    await field.fill('');
    await Promise.all([page.waitForURL(cart + '?coupon='), apply.tap()]);
    assert.equal(await page.locator('#total').innerText(), '$49.00');
  }
  await page.goto(cart + '?coupon=' + encodeURIComponent('invalid "code" <text>'));
  assert.equal(await page.getByLabel('Coupon code').inputValue(), '');
});

test('the copied coupon example goes from a failing cart to a fresh proof receipt', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  fs.cpSync(fixture, box.project, { recursive: true });

  // The fixture runs its own Node test runner inside this test's subprocesses.
  const env = { ...box.env, NODE_TEST_CONTEXT: undefined, npm_config_cache: path.join(box.home, 'npm-cache'), npm_config_offline: 'true' };
  const options = { cwd: box.project, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 20_000 };
  const git = runProgram('git', ['init', '-q'], options);
  assert.equal(git.status, 0, git.stderr);

  const redSuite = runProgram('npm', ['test'], options);
  assert.equal(redSuite.status, 1, redSuite.stderr);
  assert.match(redSuite.stdout, /SAVE10 takes 10% off a \$49\.00 cart/);
  assert.match(redSuite.stdout, /\$53\.90/);
  assert.match(redSuite.stdout, /\$44\.10/);

  const bin = process.env.X100_COUPON_CLI ? path.resolve(process.env.X100_COUPON_CLI) : BIN;
  const proof = (...args) => cli(['proof', ...args], { cwd: box.project, env, bin });
  const runProof = (...args) => {
    const result = proof(...args);
    assert.equal(result.code, 0, result.err || result.out);
    return result.out;
  };
  const save10 = ['try', 'Apply SAVE10 to the $49.00 cart', '--run', 'node scripts/cart-total.mjs SAVE10', '--expect', '$44.10', '--timeout', '10'];
  assert.match(runProof('start', 'fix', ask), /^started fix-the-coupon-on-the\b/);
  const proofDir = path.join(box.project, '.100x', 'proof', 'fix-the-coupon-on-the');
  assert.match(runProof(...save10, '--before'), /That shows the bug/);
  assert.match(fs.readFileSync(path.join(proofDir, 'try-1.txt'), 'utf8'), /^\$53\.90$/m);

  const cart = path.join(box.project, 'src', 'cart.mjs');
  const broken = fs.readFileSync(cart, 'utf8');
  assert.ok(broken.includes('subtotalCents +'), 'the example starts with an added discount');
  fs.writeFileSync(cart, broken.replace('subtotalCents +', 'subtotalCents -'));

  runProof(...save10);
  runProof('try', 'Apply HALF to the $49.00 cart', '--run', 'node scripts/cart-total.mjs HALF', '--expect', '$24.50', '--timeout', '10');
  runProof('try', 'Open the cart with no coupon', '--run', 'node scripts/cart-total.mjs', '--expect', '$49.00', '--timeout', '10');
  runProof('try', 'Run the project tests', '--check', '--run', 'npm test', '--timeout', '10');
  assert.match(fs.readFileSync(path.join(proofDir, 'try-5.txt'), 'utf8'), /\bpass 3\b/);

  fs.appendFileSync(cart, '\n');
  const stale = proof('done', ...unchecked);
  const receiptFile = path.join(proofDir, 'RECEIPT.md');
  assert.equal(stale.code, 1, stale.out);
  assert.match(stale.err, /The files changed after 4 tries \(src\/cart\.mjs\)/);
  assert.equal(fs.existsSync(receiptFile), false);

  runProof('again', '--timeout', '10');
  runProof('done', ...unchecked);
  const receipt = fs.readFileSync(receiptFile, 'utf8');
  assert.match(receipt, /Apply SAVE10 to the \$49\.00 cart \| the output lacks "\$44\.10", `\$53\.90` \| works, `\$44\.10`/);
  assert.match(receipt, /Apply HALF to the \$49\.00 cart \| not tried \| works, `\$24\.50`/);
  assert.match(receipt, /Open the cart with no coupon \| not tried \| works, `\$49\.00`/);
  assert.match(receipt, /\*\*The project's own checks:\*\* `npm test` passes/);
  assert.match(receipt, /\*\*Changed:\*\* 1 file, `src\/cart\.mjs`/);
  assert.match(receipt, /\*\*Not checked:\*\* browser rendering and form interaction/);
});
