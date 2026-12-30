import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { browserSkip, cli, sandbox } from './helpers.mjs';

const viewport = '640x480';
const coupon = 'PRIVATE-COUPON-2026';
const field = 'private-coupon-selector';
const privateText = 'Private display marker from the cart';
const steps = [
  { expect: { label: 'Starting subtotal', selector: '#total', text: '$49.00' } },
  { fill: [`#${field}`, coupon] },
  { click: '#apply' },
  { expect: { label: 'Coupon <script>42</script> & total', selector: '#total', text: '$44.10' } },
  { click: '#show' },
  { expect: { label: 'Receipt is visible', selector: '#receipt', visible: true } },
];

function writeCart(file, startingTotal, discountedTotal) {
  fs.writeFileSync(file, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Coupon cart</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body{margin:32px;font:18px/1.5 sans-serif}button,input{font:inherit;min-height:44px}</style>
    <main><h1>Coupon cart</h1><p>${privateText}</p><p id="total">${startingTotal}</p>
    <label>Coupon <input id="${field}"></label><button id="apply">Apply coupon</button>
    <p><button id="show">Show receipt</button></p><p id="receipt" hidden>Receipt ready</p></main>
    <script>
      const field = document.getElementById('${field}');
      document.getElementById('apply').onclick = () => {
        if (field.value === '${coupon}') document.getElementById('total').textContent = '${discountedTotal}';
        field.value = '';
      };
      document.getElementById('show').onclick = () => { document.getElementById('receipt').hidden = false; };
    </script>`);
}

const readPage = ({ dir }) => fs.readFileSync(path.join(dir, 'journey.html'), 'utf8');
const pictures = (html) => Array.from(html.matchAll(/<img\b[^>]*\ssrc\s*=\s*(["'])(data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+=*)\1/gi), (match) => match[2]);

function folderContents(dir) {
  return Object.fromEntries(fs.readdirSync(dir).map((name) => [name, createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex')]));
}

function rejected(result, args) {
  assert.ok(Number.isInteger(result.code) && result.code !== 0, `${args.join(' ')}: ${result.err || result.out}`);
}

function checkReport(report, earlier, later, privateMarkers) {
  const html = fs.readFileSync(report, 'utf8');
  const archived = [...pictures(readPage(earlier)), ...pictures(readPage(later))];
  const inlined = pictures(html);
  assert.ok(archived.length >= 4, 'the real journey reports have pictures');
  assert.equal(inlined.length, [...html.matchAll(/<img\b/gi)].length, 'every picture is inline PNG or WebP');
  assert.ok(archived.every((image) => inlined.includes(image)), 'the comparison carries each captured picture');
  assert.ok(inlined.every((image) => archived.includes(image)), 'the comparison uses the archived pictures');
  assert.match(html, /Starting subtotal/);
  assert.match(html, /Coupon &lt;script&gt;42&lt;\/script&gt; &amp; total/);
  assert.match(html, /Receipt is visible/);
  for (const status of ['Passed', 'Failed', 'Not reached']) assert.ok(html.includes(status), status);
  assert.doesNotMatch(html, /<script\b|\son(?:error|load|click)\s*=/i);
  for (const marker of privateMarkers) assert.ok(!html.includes(marker), `the page omits ${marker}`);
  const dir = path.dirname(report);
  assert.deepEqual(fs.readdirSync(dir), ['comparison.html']);
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(dir).mode & 0o077, 0);
    assert.equal(fs.statSync(report).mode & 0o077, 0);
  }
  return html;
}

function checkSummary(actual, { matrix }) {
  assert.equal(actual.passed, matrix.journey.passed);
  assert.equal(actual.total, matrix.journey.total);
  assert.equal(actual.weak, matrix.summary.totals.weak);
  assert.ok(Number.isInteger(actual.broken) && actual.broken >= 0);
  if (matrix.summary.totals.broken === 0) assert.equal(actual.broken, 0);
}

test('Claude refuses comparisons before setting up the project', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const args = ['claude', 'shots', '--compare', 'earlier', 'later', '--out', 'unexpected'];
  const result = cli(args, { cwd: box.project, env: box.env });
  rejected(result, args);
  assert.match(result.err, /standalone|not available|unsupported/i);
  assert.deepEqual(fs.readdirSync(box.project), []);
});

test('standalone shots compares sealed coupon journeys offline', { skip: browserSkip }, async (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const recipe = path.join(box.project, 'private-coupon-journey.json');
  const cart = path.join(box.project, 'private-cart-target.html');
  const otherCart = path.join(box.project, 'private-regression-target.html');
  fs.writeFileSync(recipe, JSON.stringify({ title: 'Apply the checkout coupon', steps }));
  const run = (args, env = {}) => cli(['shots', ...args], { cwd: box.project, env: { ...box.env, ...env } });
  const capture = (name, target, statuses) => {
    const dir = path.join(box.project, name);
    const result = run([target, '--journey', recipe, '--out', dir, '--viewports', viewport, '--json']);
    assert.equal(result.code, statuses.includes('failed') ? 1 : 0, result.err || result.out);
    const matrix = JSON.parse(result.out);
    assert.deepEqual(matrix.viewports[0].checks.map(({ status }) => status), statuses);
    return { dir, matrix };
  };
  writeCart(cart, '$49.00', '$53.90');
  const earlier = capture('earlier', cart, ['passed', 'failed', 'unreached']);
  writeCart(cart, '$49.00', '$44.10');
  const fixed = capture('fixed', cart, ['passed', 'passed', 'passed']);
  writeCart(otherCart, '$48.00', '$43.20');
  const regressed = capture('regressed', otherCart, ['failed', 'unreached', 'unreached']);
  const plain = path.join(box.project, 'ordinary-screenshots');
  const ordinary = run([cart, '--out', plain, '--viewports', viewport]);
  assert.equal(ordinary.code, 0, ordinary.err || ordinary.out);

  const originals = [earlier.dir, fixed.dir, regressed.dir, plain];
  const before = originals.map(folderContents);
  for (const file of [recipe, cart, otherCart]) fs.unlinkSync(file);
  const compare = (...args) => run(['--compare', ...args], {
    PLAYWRIGHT_BROWSERS_PATH: path.join(box.dir, 'no-installed-browsers'), TMPDIR: box.dir, TMP: box.dir, TEMP: box.dir,
  });
  const privateMarkers = [box.dir, coupon, field, privateText, ...[recipe, cart, otherCart].map((file) => path.basename(file)),
    pathToFileURL(cart).href, pathToFileURL(otherCart).href];
  const fixedOut = path.join(box.project, 'comparison-fixed');
  const fixedPage = path.join(fixedOut, 'comparison.html');

  await t.test('a fix publishes the exact before and after pictures with a passing exit', () => {
    const result = compare(earlier.dir, fixed.dir, '--out', fixedOut, '--json');
    assert.equal(result.code, 0, result.err || result.out);
    const comparison = JSON.parse(result.out);
    assert.equal(comparison.report, fixedPage);
    assert.equal(comparison.sameTarget, true);
    checkSummary(comparison.earlier, earlier);
    checkSummary(comparison.later, fixed);
    const html = checkReport(comparison.report, earlier, fixed, privateMarkers);
    const overwrite = compare(earlier.dir, fixed.dir, '--out', fixedOut);
    rejected(overwrite, ['--out', fixedOut]);
    assert.equal(fs.readFileSync(fixedPage, 'utf8'), html);
  });

  await t.test('a different target with a regression still publishes and exits 1', () => {
    const result = compare(fixed.dir, regressed.dir, '--json');
    assert.equal(result.code, 1, result.err || result.out);
    assert.ok(result.out.startsWith('{'), result.err || result.out);
    const comparison = JSON.parse(result.out);
    assert.ok(path.isAbsolute(comparison.report));
    assert.equal(path.basename(comparison.report), 'comparison.html');
    assert.equal(comparison.sameTarget, false);
    checkSummary(comparison.earlier, fixed);
    checkSummary(comparison.later, regressed);
    checkReport(comparison.report, fixed, regressed, privateMarkers);
  });

  await t.test('rejects invalid arguments and ordinary screenshots without publishing', () => {
    const unused = path.join(box.project, 'unexpected');
    const pair = [earlier.dir, fixed.dir];
    const invalid = [[], [earlier.dir], [...pair, regressed.dir], [...pair, '--viewports', viewport],
      [...pair, '--no-checks'], [...pair, '--journey', recipe], [earlier.dir, plain],
      [fixed.dir, earlier.dir], [fixed.dir, fixed.dir]];
    for (const args of invalid) {
      rejected(compare(...args, '--out', unused), args);
      assert.ok(!fs.existsSync(unused), args.join(' '));
    }
    rejected(compare(...pair, '--out'), ['--out']);
  });

  assert.deepEqual(originals.map(folderContents), before);
});
