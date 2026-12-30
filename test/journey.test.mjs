import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { resolvePlaywright } from '../lib/playwright.mjs';
import { browserSkip as skip, cli, sandbox } from './helpers.mjs';

const title = 'Save my print <script>throw 1</script>';
const sample = 'SAMPLE-INK-2026';
const saved = { expect: { label: 'The ink survived a reload', selector: '#ink', value: sample } };
const exported = { download: { label: 'Take the print home', selector: '#save', extension: 'png', minBytes: 80 } };
const job = {
  title,
  steps: [
    { waitFor: '#ink' },
    { fill: ['#ink', sample] }, { tap: '#apply' },
    { expect: { label: 'Ink set', selector: '#status', text: 'Ready to print' } },
    { reload: true }, saved, exported,
  ],
};

function setup(t, recipe = job) {
  const box = sandbox();
  t.after(box.cleanup);
  const target = path.join(box.project, 'private-name.html');
  const file = path.join(box.project, 'journey.json');
  fs.writeFileSync(file, JSON.stringify(recipe));
  fs.writeFileSync(target, `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
    <meta charset="utf-8"><title>Ink desk</title>
    <style>body{font:18px/1.5 sans-serif}button,input{font:inherit;min-height:44px;max-width:95%}button{margin:8px}</style>
    <label>Ink <input type="text" id="ink"></label><button id="apply">Set ink</button>
    <p id="status">No ink</p><button id="save">Get print</button>
    <script>
      const ink = document.querySelector('#ink');
      ink.value = localStorage.getItem('ink') || '';
      document.querySelector('#apply').onclick = () => {
        localStorage.setItem('ink', ink.value);
        document.querySelector('#status').textContent = 'Ready   to print';
      };
      document.querySelector('#save').onclick = () => {
        const canvas = document.createElement('canvas');
        const a = document.createElement('a');
        a.download = 'private-download-name.png';
        a.href = canvas.toDataURL();
        a.click();
      };
    </script>`);
  const run = (...args) => cli(['shots', target, '--journey', file, ...args], { cwd: box.project, env: box.env });
  const result = (name, ...args) => {
    const out = path.join(box.project, name);
    const command = run('--out', out, '--json', ...args);
    assert.ok(command.out.startsWith('{'), command.err || command.out);
    const matrix = JSON.parse(command.out);
    assert.deepEqual(matrix, JSON.parse(fs.readFileSync(path.join(out, 'matrix.json'), 'utf8')));
    assert.ok(fs.existsSync(path.join(out, 'matrix.json.seal')));
    return { out, code: command.code, matrix, html: fs.readFileSync(path.join(out, 'journey.html'), 'utf8') };
  };
  return { ...box, target, file, run, result };
}

test('invalid or ambiguous journeys fail before browser launch and leave no evidence', (t) => {
  const box = setup(t);
  const out = path.join(box.dir, 'unexpected');
  const invalid = [
    null, [], {}, { title, steps: [] }, { title, steps: [null] },
    { title, steps: [saved, { click: 'x' }] }, { title, steps: [saved], another: 1 },
    { title, steps: [{ click: 'a', fill: ['b', 'c'] }, saved] },
    { title, steps: [{ eval: 'window.x = 1' }, saved] }, { title, steps: [{ reload: false }, saved] },
    { title, steps: [{ expect: { ...saved.expect, checked: false } }] },
    { title, steps: [{ expect: { ...saved.expect, selector: '' } }] },
    { title, steps: [{ expect: { label: 'State', selector: 'input', visible: false } }] },
    { title, steps: [{ download: { ...exported.download, minBytes: 0 } }] },
    { title, steps: [{ download: { ...exported.download, extension: '../secrets' } }] },
    { title, steps: [saved, saved] }, { title, steps: [...Array(64).fill({ reload: true }), saved] },
  ];
  for (const payload of invalid) {
    fs.writeFileSync(box.file, JSON.stringify(payload));
    const failed = box.run('--out', out);
    assert.notEqual(failed.code, 0, JSON.stringify(payload));
    assert.match(failed.err, /journey/i, failed.err);
    assert.doesNotMatch(failed.err, new RegExp(sample));
    assert.ok(!fs.existsSync(out));
  }
});

test('journeys reject flags that could change the evidence and never overwrite a previous result', (t) => {
  const box = setup(t);
  for (const extra of [['--steps', '[]'], ['--init-script', 'missing.js'], ['--no-checks'], ['--wait', '0'], ['--resize-test'], ['--viewports', ''], ['--matrix', 'all-rotate'], ['--viewports', ','], ['--viewports', '00x00'], ['--viewports', '400x600,400x600@1']]) {
    const failed = box.run(...extra);
    assert.notEqual(failed.code, 0);
    assert.match(failed.err, /journey|viewport/i);
  }
  const old = path.join(box.project, 'journey.html');
  fs.writeFileSync(old, 'older');
  const used = box.run('--out', box.project);
  assert.notEqual(used.code, 0);
  assert.match(used.err, /new (?:directory|folder)|already exists/i);
  assert.equal(fs.readFileSync(old, 'utf8'), 'older');
  const scoped = cli(['claude', 'shots', 'http://127.0.0.1:4123/', '--journey=private-recipe.json'], { cwd: box.project, env: box.env });
  assert.notEqual(scoped.code, 0);
  assert.match(scoped.err, /standalone|not available|unsupported/i);
  assert.doesNotMatch(scoped.err, /ENOENT|missing browser/i);
});

test('a completed journey shows two fresh viewports, an actual download and a portable page', { skip }, async (t) => {
  const box = setup(t);
  const { code, out, matrix, html } = box.result('saved');
  assert.equal(code, 0, JSON.stringify(matrix.summary));
  assert.deepEqual(matrix.viewports.map((v) => [v.width, v.touch]), [[390, true], [1440, false]]);
  assert.equal(matrix.journey.passed, 6);
  assert.equal(matrix.journey.total, 6);
  for (const view of matrix.viewports) {
    assert.equal(view.states[0].name, 'initial');
    assert.deepEqual(view.checks.map((c) => c.status), ['passed', 'passed', 'passed']);
    assert.deepEqual(view.checks.map((c) => c.precededBy), [undefined, ['reload'], undefined]);
    assert.ok(view.checks[2].bytes > 80);
    assert.equal(view.checks[2].header, 'png');
    assert.equal(view.states.length, 4);
  }
  assert.equal(matrix.summary.totals.broken, 0);
  assert.doesNotMatch(JSON.stringify(matrix), new RegExp(sample));
  assert.doesNotMatch(html, new RegExp(sample + '|private-name|private-download-name|#apply|file:|<script', 'i'));
  assert.ok(!fs.readdirSync(out).includes('private-download-name.png'));
  assert.match(html, /Content-Security-Policy/);
  const copy = path.join(box.dir, 'moved.html');
  fs.writeFileSync(copy, html);
  const browser = await resolvePlaywright().playwright.chromium.launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
  const failures = [];
  page.on('pageerror', (err) => failures.push(err.message));
  page.on('request', (req) => { if (!req.url().startsWith('data:') && req.url() !== pathToFileURL(copy).href) failures.push(req.url()); });
  await page.goto(pathToFileURL(copy).href);
  assert.equal(await page.locator('h1').innerText(), title);
  assert.equal(await page.locator('script').count(), 0);
  assert.equal(await page.locator('img').count(), 6);
  assert.equal(await page.locator('section').nth(1).locator('.heading p').innerText(), 'Reloaded the page · Form value matched');
  assert.equal(await page.getByText('Reloaded the page', { exact: false }).count(), 1);
  assert.ok(await page.locator('.number').evaluateAll((numbers) => numbers.length === 3 && numbers.every((n) => n.clientHeight < 60)), 'the two-digit check numbers stay on one line on a small phone');
  assert.ok(await page.locator('img').evaluateAll((images) => images.every((img) => img.complete && img.naturalWidth > 0)));
  assert.equal(await page.locator('html').evaluate((el) => el.scrollWidth <= el.clientWidth), true);
  const picture = page.locator('img').first();
  const before = await picture.boundingBox();
  await picture.click();
  assert.ok((await picture.boundingBox()).width > before.width * 2);
  assert.equal(await page.locator('html').evaluate((el) => el.scrollWidth <= el.clientWidth), true);
  await page.getByRole('checkbox').first().press('Space');
  assert.equal((await picture.boundingBox()).width, before.width);
  assert.deepEqual(failures, []);
});

test('a fake save fails after a real reload, preserves the first result and leaves export unreached', { skip }, (t) => {
  const box = setup(t);
  fs.writeFileSync(box.target, fs.readFileSync(box.target, 'utf8').replace("localStorage.setItem('ink', ink.value);", ''));
  const { code, matrix, html } = box.result('lost', '--viewports', '390x844');
  assert.equal(code, 1);
  assert.deepEqual(matrix.viewports[0].checks.map((c) => c.status), ['passed', 'failed', 'unreached']);
  assert.equal(matrix.journey.passed, 1);
  assert.equal(matrix.journey.total, 3);
  assert.ok(matrix.summary.totals.broken > 0);
  assert.match(html, /Not reached/);
  assert.match(html, /href="#check-1"/);
  assert.match(html, /Reloaded the page · The visible element did not match/);
  assert.doesNotMatch(html + JSON.stringify(matrix), new RegExp(sample));
});

test('enough bytes under the right name cannot pass the check with the wrong header', { skip }, (t) => {
  const box = setup(t, { title, steps: [exported] });
  fs.writeFileSync(box.target, fs.readFileSync(box.target, 'utf8').replace('canvas.toDataURL()', "'data:text/plain,' + 'x'.repeat(100)"));
  const { code, matrix, html } = box.result('fake', '--viewports', '1000x720');
  assert.equal(code, 1);
  assert.equal(matrix.viewports[0].checks[0].status, 'failed');
  assert.match(html, /header/i);
  assert.equal(matrix.journey.passed, 0);
});

test('one viewport can fail before the first check without losing the other viewport', { skip }, (t) => {
  const box = setup(t, {
    title,
    steps: [
      { select: ['select', 'B'] },
      { tap: '.choice' },
      { expect: { label: 'Selected', selector: 'select', value: 'B' } },
      { expect: { label: 'Checked', selector: '.choice', checked: true } },
      { expect: { label: 'Result', selector: 'output', visible: true } },
    ],
  });
  fs.writeFileSync(box.target, `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
    <select><option>A</option><option>B</option></select>
    <label><input type="checkbox" class="choice">Use ink</label>
    <output>Printed</output><script>if (innerWidth < 500) document.body.insertAdjacentHTML('beforeend', '<input class="choice" type="checkbox">');</script>`);
  const { code, matrix, html } = box.result('mixed', '--viewports', '390x844,1280x720');
  assert.equal(code, 1);
  assert.deepEqual(matrix.viewports[0].checks.map((c) => c.status), Array(3).fill('unreached'));
  assert.deepEqual(matrix.viewports[1].checks.map((c) => c.status), Array(3).fill('passed'));
  assert.equal(matrix.journey.passed, 3);
  assert.equal(matrix.journey.total, 6);
  assert.match(html, /Step 2 \(tap\)/);
});

test('a transparent confirmation cannot pass a visible check even when present in the DOM', { skip }, (t) => {
  const box = setup(t, { title, steps: [{ expect: { label: 'Confirmation', selector: '#receipt', visible: true } }] });
  fs.writeFileSync(box.target, '<!doctype html><p>Order form</p><div style="opacity:0"><output id="receipt">Complete</output></div>');
  const { code, matrix } = box.result('transparent', '--viewports', '800x600');
  assert.equal(code, 1);
  assert.equal(matrix.viewports[0].checks[0].status, 'failed');
});
