import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { journeyImages, journeyReport } from '../lib/journey-report.mjs';
import { resolvePlaywright } from '../lib/playwright.mjs';
import { browserSkip as skip, cli, sandbox } from './helpers.mjs';

const pngPrefix = 'data:image/png;base64,';
const webpPrefix = 'data:image/webp;base64,';
const png = (bytes) => pngPrefix + bytes.toString('base64');
const startedAt = '2026-01-02T03:04:05.000Z';

test('the 24 MiB preview budget includes the encoded bytes and URL prefixes', async () => {
  const capacity = 24 * 1024 * 1024;
  const images = journeyImages(async () => null);
  const last = Buffer.from([1, 2, 3]);
  const remaining = png(last).length;
  const firstBytes = (capacity - remaining - pngPrefix.length) * 3 / 4;

  await images.add('first.png', Buffer.alloc(firstBytes));
  assert.equal(images.get('first.png')?.length, capacity - remaining);
  await images.add('oversize.png', Buffer.alloc(4));
  assert.equal(images.get('oversize.png'), undefined, 'a URL four bytes over the remaining space is omitted');
  await images.add('last.png', last);
  assert.equal(images.get('last.png'), png(last), 'the next image can use the space left by an omitted image');
  await images.add('extra.png', Buffer.alloc(1));
  assert.equal(images.get('extra.png'), undefined);
});

test('a preview replaces its PNG only when the encoder returns a smaller supported image URL', async () => {
  const bytes = Buffer.alloc(128 * 1024, 0x5a);
  const original = png(bytes);
  const smaller = webpPrefix + 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
  const cases = [
    { name: 'smaller WebP', encoded: smaller, expected: smaller },
    { name: 'larger WebP', encoded: webpPrefix + bytes.toString('base64'), expected: original },
    { name: 'unsupported output', encoded: 'data:image/svg+xml;base64,PHN2Zy8+', expected: original },
    { name: 'malformed WebP URL', encoded: smaller + '" data-preview="unsafe', expected: original },
    { name: 'failed encoder', encoded: new Error('The preview encoder failed'), expected: original },
  ];
  for (const { name, encoded, expected } of cases) {
    let input;
    const images = journeyImages(async (source) => {
      input = source;
      if (encoded instanceof Error) throw encoded;
      return encoded;
    });
    await images.add('capture.png', bytes);
    assert.ok(input === original, name + ' receives the actual PNG data URL');
    assert.ok(images.get('capture.png') === expected, name + ' chooses the expected preview');
  }
});

test('a missing preview has a different explanation from a journey check without a capture', () => {
  const shot = 'private-capture.png';
  const result = {
    startedAt,
    journey: {
      title: 'Review the order',
      checks: [{ label: 'Open the receipt' }, { label: 'Print the receipt' }],
      passed: 1,
      total: 2,
    },
    summary: { totals: { broken: 0, weak: 0 }, byCheck: {} },
    viewports: [{
      width: 800, height: 600, dpr: 1,
      checks: [{ status: 'passed', state: 0, detail: 'Element was visible' }, { status: 'unreached' }],
      states: [{ shot, counts: { broken: 0 } }],
    }],
  };
  const html = journeyReport(result, journeyImages(async () => null));
  assert.match(html, /Open the receipt[\s\S]*?Element was visible[\s\S]*?Passed[\s\S]*?Picture omitted to keep the report small\. See the local matrix\.[\s\S]*?<\/section>/);
  assert.match(html, /Print the receipt[\s\S]*?Not reached[\s\S]*?No picture for this check\.[\s\S]*?<\/section>/);
  assert.doesNotMatch(html, /<img\b|private-capture\.png/);
});

test('the report escapes its labels and observations and summarizes private findings by safe categories', () => {
  const details = {
    sel: '#private-card-number',
    text: 'Customer identifier F93',
    detail: 'https://private.example/receipt?token=J64',
  };
  const unknown = '<mark data-private-category>New check</mark>';
  const result = {
    startedAt,
    target: 'file:///private/orders/receipt.html',
    journey: {
      title: 'Review <draft> & "confirm" \'A4\'',
      checks: [{ label: 'Read <status> & "print" \'A4\'' }],
      passed: 1,
      total: 1,
    },
    summary: {
      totals: { broken: 1, weak: 3, info: 1 },
      byCheck: { 'broken:brokenImage': 1, ['weak:' + unknown]: 2, 'weak:constructor': 1, 'info:private-informational': 1 },
    },
    viewports: [{
      width: 800, height: 600, dpr: 1,
      checks: [{ status: 'passed', state: 0, detail: 'Displayed & matched "<print>"' }],
      states: [{
        shot: 'private-original.png',
        counts: { broken: 1 },
        findings: [{ check: 'brokenImage', severity: 'broken', ...details }],
      }],
    }],
  };
  const html = journeyReport(result, journeyImages(async () => null));
  assert.match(html, /<title>Review &lt;draft&gt; &amp; &quot;confirm&quot; &#39;A4&#39; · 100x browser check<\/title>/);
  assert.match(html, /<h1 dir="auto">Review &lt;draft&gt; &amp; &quot;confirm&quot; &#39;A4&#39;<\/h1>/);
  assert.match(html, /Read &lt;status&gt; &amp; &quot;print&quot; &#39;A4&#39;<\/h2>/);
  assert.match(html, /Displayed &amp; matched &quot;&lt;print&gt;&quot;/);
  assert.match(html, /Missing image · 1 broken/);
  assert.match(html, /Other page checks · 2 cautions/);
  assert.match(html, /Other page checks · 1 caution/);
  assert.match(html, /See the private matrix for the affected elements\./);
  for (const value of [...Object.values(details), result.target, 'private-original.png', 'data-private-category', 'constructor', 'private-informational']) {
    assert.ok(!html.includes(value), 'the portable report omits ' + value);
  }
});

test('three mixed captures fit beside each other on desktop and a translated report supports keyboard zoom on a phone', { skip }, async (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const title = 'مراجعة تأكيد الطلب';
  const label = 'تأكيد ظهور ملخص الطلب لجميع المنتجات والعناوين وخيارات الشحن عند فتح صفحة الدفع من المتجر الإلكتروني باللغة العربية';
  const target = path.join(box.project, 'order.html');
  const recipe = path.join(box.project, 'journey.json');
  const out = path.join(box.project, 'report');
  fs.writeFileSync(target, '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><main style="font:20px/1.5 sans-serif"><h1>Order desk</h1><p id="receipt">The order is confirmed.</p></main>');
  fs.writeFileSync(recipe, JSON.stringify({ title, steps: [{ expect: { label, selector: '#receipt', visible: true } }] }));
  const run = cli(['shots', target, '--journey', recipe, '--out', out, '--viewports', '390x844@2,1280x720,820x620'],
    { cwd: box.project, env: box.env });
  assert.equal(run.code, 0, run.err || run.out);

  const browser = await resolvePlaywright().playwright.chromium.launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ offline: true, viewport: { width: 1100, height: 800 } });
  await page.goto(pathToFileURL(path.join(out, 'journey.html')).href);
  const figures = page.getByRole('figure');
  const positions = () => figures.evaluateAll((elements) => elements.map((figure) => {
    const { left, top } = figure.getBoundingClientRect();
    return { left, top };
  }));
  assert.deepEqual(await page.locator('figcaption span:first-child').allTextContents(), ['1280 × 720', '820 × 620', '390 × 844 @2×']);
  const images = page.getByRole('img');
  assert.deepEqual(await images.evaluateAll((elements) => elements.map((img) =>
    img.naturalWidth && (img.naturalWidth > img.naturalHeight ? 'wide' : 'portrait'))), ['wide', 'wide', 'portrait']);
  const desktop = await positions();
  assert.ok(desktop[0].left < desktop[1].left && desktop[1].left < desktop[2].left);
  assert.ok(desktop.every(({ top }) => top === desktop[0].top), 'the three captures share a row');

  await page.setViewportSize({ width: 320, height: 640 });
  const phone = await positions();
  assert.ok(phone[0].top < phone[1].top && phone[1].top < phone[2].top);
  assert.ok(phone.every(({ left }) => left === phone[0].left), 'the three captures share a column');
  const heading = page.getByRole('heading', { level: 2, name: label });
  assert.deepEqual(await heading.evaluate((el) => ({
    direction: el.ownerDocument.defaultView.getComputedStyle(el).direction,
    fits: el.scrollWidth <= el.clientWidth,
  })), { direction: 'rtl', fits: true });

  const controls = page.getByRole('checkbox');
  for (const control of await controls.all()) {
    await page.keyboard.press('Tab');
    assert.ok(await control.evaluate((el) => el.matches(':focus-visible')), 'Tab gives each preview visible focus in order');
  }
  const portrait = images.last();
  const before = await portrait.evaluate((img) => img.clientWidth);
  await page.keyboard.press('Space');
  assert.deepEqual(await controls.evaluateAll((elements) => elements.map((el) => el.checked)), [false, false, true]);
  assert.ok(await portrait.evaluate((img) => img.clientWidth > img.parentElement.clientWidth), 'the expanded portrait scrolls in its own frame');
  assert.ok(await page.locator('html').evaluate((el) => el.scrollWidth <= el.clientWidth), 'the expanded report fits the phone');
  await page.keyboard.press('Space');
  assert.equal(await controls.last().isChecked(), false);
  assert.equal(await portrait.evaluate((img) => img.clientWidth), before);
});
