import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { CliError } from '../lib/errors.mjs';
import { bindJourney, readPair } from '../lib/journey-history.mjs';
import { journeyReport } from '../lib/journey-report.mjs';
import { readJourney, summarizeJourney } from '../lib/journey.mjs';
import { sealFile } from '../lib/seal.mjs';
import { noFileLinks, sandbox } from './helpers.mjs';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZcAAAAASUVORK5CYII=';
const webp = 'data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
const firstTime = '2026-01-02T03:04:05.000Z';
const laterTime = '2026-01-02T03:04:06.000Z';
const steps = [
  { fill: ['#private-coupon', 'PRIVATE-CODE'] },
  { tap: '#apply' },
  { expect: { label: 'Check the discount', selector: '#receipt', text: 'PRIVATE-AMOUNT' } },
  { download: { label: 'Save the receipt', selector: '#download', extension: 'png', minBytes: 200, open: { width: 120, height: 80 } } },
];

function fixture(t) {
  const box = sandbox();
  const previous = process.env.X100_HOME;
  process.env.X100_HOME = box.env.X100_HOME;
  t.after(() => {
    if (previous === undefined) delete process.env.X100_HOME;
    else process.env.X100_HOME = previous;
    box.cleanup();
  });
  return box;
}

function archive(box, name, {
  startedAt = firstTime, target = 'http://127.0.0.1:11111/PRIVATE-ADDRESS', recipeSteps = steps,
  fullPage, sound, reverse, adjust = () => {}, rewrite = (html) => html, old = false,
} = {}) {
  const dir = path.join(box.dir, name);
  fs.mkdirSync(dir);
  const recipeFile = path.join(box.dir, `${name}.recipe.json`);
  fs.writeFileSync(recipeFile, JSON.stringify({ title: 'Review the coupon', steps: recipeSteps }));
  const journey = readJourney(recipeFile, target);
  const phone = { width: 390, height: 844, dpr: 3, touch: true };
  const desktop = { width: 1440, height: 900, dpr: 1, touch: false };
  const viewports = [phone, desktop].map((viewport) => ({
    ...viewport,
    states: ['initial', 'check-1', 'check-2'].map((state) => ({
      shot: `custom-${viewport.width}x${viewport.height}-${viewport.dpr}x__${state}.png`, counts: { broken: 0, weak: 0, info: 0 },
    })),
    checks: journey.checks.map(({ step }, i) => ({ step, status: 'passed', state: i + 1, detail: 'Check succeeded' })),
  }));
  const images = new Map([
    [viewports[0].states[1].shot, png],
    [viewports[1].states[1].shot, webp],
    [viewports[1].states[2].shot, webp],
    [viewports[0].states[0].shot, png], // Available to the getter, but never used by the report.
  ]);
  if (reverse) viewports.reverse();
  const result = {
    tool: '100x shots', target, startedAt, viewports,
    summary: { totals: { broken: 0, weak: 0, info: 0 }, byCheck: {} },
  };
  adjust(result);
  result.journey = { ...summarizeJourney(journey, viewports), report: path.join(box.dir, 'PRIVATE-MISSING-REPORT.html') };
  const options = { journey, cwd: box.project, url: target, outDir: dir, fullPage, sound };
  const html = rewrite(journeyReport(result, images));
  const previous = structuredClone(result);
  const history = bindJourney(result, options, html, images);
  assert.deepEqual(result, previous, 'binding does not mutate the matrix');
  if (!old) result.journey.history = history;
  const matrix = path.join(dir, 'matrix.json');
  fs.writeFileSync(matrix, JSON.stringify(result));
  sealFile(matrix);
  const report = path.join(dir, 'journey.html');
  fs.writeFileSync(report, html);
  return { dir, matrix, report, result, history };
}

const fail = (pattern) => (error) => {
  assert.ok(error instanceof CliError);
  assert.match(error.message, pattern);
  assert.doesNotMatch(error.message, /PRIVATE-|100x-test-/);
  return true;
};

test('a pair reads just the sealed matrix and bound previews, with object and screen order independent', (t) => {
  const box = fixture(t);
  const reordered = steps.map((step) => JSON.parse(JSON.stringify(step, (key, value) =>
    value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).reverse()) : value)));
  const earlier = archive(box, 'earlier');
  const later = archive(box, 'later', {
    startedAt: laterTime, target: 'http://127.0.0.1:22222/PRIVATE-ADDRESS', reverse: true, recipeSteps: reordered, fullPage: false, sound: false,
  });
  const pair = readPair(earlier.dir, later.dir);
  assert.equal(pair.sameTarget, false);
  assert.deepEqual(pair.earlier.result, earlier.result);
  assert.deepEqual(pair.later.result, later.result);
  assert.deepEqual(new Set(pair.earlier.images), new Set([
    ['custom-390x844-3x__check-1.png', png],
    ['custom-1440x900-1x__check-1.png', webp],
    ['custom-1440x900-1x__check-2.png', webp],
  ]));
  assert.deepEqual(pair.later.images, pair.earlier.images);
  assert.ok(JSON.stringify(earlier.history).length < 800);
  assert.doesNotMatch(JSON.stringify(earlier.history), /PRIVATE-|#receipt|Check the discount|data:image/);
  assert.deepEqual(fs.readdirSync(earlier.dir).sort(), ['journey.html', 'matrix.json', 'matrix.json.seal']);
});

test('a viewport that could not open can be paired, and distinct captures may share a millisecond', (t) => {
  const box = fixture(t);
  const earlier = archive(box, 'earlier', { adjust(result) {
    const failed = result.viewports[0];
    failed.states = [{ shot: null, counts: { broken: 1, weak: 0, info: 0 } }];
    failed.checks = failed.checks.map(({ step }) => ({ step, status: 'unreached' }));
    result.summary.totals.broken = 1;
  } });
  const later = archive(box, 'later');
  const { sameTarget, earlier: readEarlier } = readPair(earlier.dir, later.dir);
  assert.equal(sameTarget, true);
  assert.deepEqual(readEarlier.result.viewports[0].checks.map(({ status }) => status), ['unreached', 'unreached']);
  assert.equal(readEarlier.images.size, 2);
});

test('a different private selector, value, label, action order or download bound changes the task', (t) => {
  const box = fixture(t);
  const earlier = archive(box, 'earlier');
  for (const [label, change] of Object.entries({
    selector: (recipe) => { recipe[2].expect.selector = '#PRIVATE-OTHER'; },
    fill: (recipe) => { recipe[0].fill[1] = 'PRIVATE-OTHER'; },
    expected: (recipe) => { recipe[2].expect.text = 'PRIVATE-OTHER'; },
    label: (recipe) => { recipe[2].expect.label = 'Read the new discount'; },
    order: (recipe) => { [recipe[0], recipe[1]] = [recipe[1], recipe[0]]; },
    bound: (recipe) => { recipe[3].download.minBytes++; },
    open: (recipe) => { recipe[3].download.open.width++; },
  })) {
    const recipeSteps = structuredClone(steps);
    change(recipeSteps);
    const later = archive(box, label, { startedAt: laterTime, recipeSteps });
    assert.throws(() => readPair(earlier.dir, later.dir), fail(/journey steps|task|recipe/i));
  }
});

test('a different screen size, pixel ratio, touch, full-page or audio mode cannot be compared', (t) => {
  const box = fixture(t);
  const earlier = archive(box, 'earlier');
  for (const [field, value] of Object.entries({ width: 391, height: 845, dpr: 2, touch: false })) {
    const later = archive(box, field, { adjust(result) { result.viewports[0][field] = value; } });
    assert.throws(() => readPair(earlier.dir, later.dir), fail(/screen|viewport/i));
  }
  const duplicate = archive(box, 'duplicate-viewport', { adjust(result) {
    Object.assign(result.viewports[1], { width: 390, height: 844, dpr: 3, touch: true });
  } });
  assert.throws(() => readPair(earlier.dir, duplicate.dir), fail(/screen|viewport/i));
  for (const flag of ['fullPage', 'sound']) {
    const later = archive(box, flag, { [flag]: true });
    assert.throws(() => readPair(earlier.dir, later.dir), fail(/full.page|audio|sound/i));
  }
});

test('copies of a capture and misordered timestamps are refused', (t) => {
  const box = fixture(t);
  const earlier = archive(box, 'earlier');
  const later = archive(box, 'later', { startedAt: laterTime });
  const copy = path.join(box.dir, 'copy');
  fs.cpSync(earlier.dir, copy, { recursive: true });
  for (const dir of [earlier.dir, copy]) assert.throws(() => readPair(earlier.dir, dir), fail(/same|duplicate/i));
  assert.throws(() => readPair(later.dir, earlier.dir), fail(/order|earlier|chronolog/i));
});

test('older reports, invalid matrix data, a bad seal and changed HTML get rerun errors', (t) => {
  const box = fixture(t);
  const earlier = archive(box, 'earlier');
  const old = archive(box, 'old', { old: true });
  const invalid = archive(box, 'invalid');
  const brokenSeal = archive(box, 'bad-seal');
  const changedHtml = archive(box, 'changed-html');
  fs.writeFileSync(invalid.matrix, '{PRIVATE-INVALID-JSON');
  sealFile(invalid.matrix);
  fs.writeFileSync(`${brokenSeal.matrix}.seal`, `${'0'.repeat(64)}\n`);
  fs.appendFileSync(changedHtml.report, '<img src="file:///PRIVATE-EXTERNAL.png">');
  assert.throws(() => readPair(earlier.dir, old.dir), fail(/rerun/i));
  assert.throws(() => readPair(earlier.dir, invalid.dir), fail(/matrix.*rerun/i));
  assert.throws(() => readPair(earlier.dir, brokenSeal.dir), fail(/seal.*rerun/i));
  assert.throws(() => readPair(earlier.dir, changedHtml.dir), fail(/journey\.html.*rerun/i));
  process.env.X100_HOME = path.join(box.home, 'another-key');
  assert.throws(() => readPair(earlier.dir, changedHtml.dir), fail(/seal|key/i));
});

test('a valid seal and HTML digest still require complete bound PNG and WebP sources', (t) => {
  const box = fixture(t);
  const earlier = archive(box, 'earlier');
  for (const [i, change] of [
    (html) => html.replace(`src="${png}"`, `src="${png}bad"`),
    (html) => html.replace(`src="${png}"`, `src='${png}'`),
    (html) => html.replace(`src="${png}"`, `data-src="${png}"`),
    (html) => html.replace(`src="${png}"`, 'src="file:///PRIVATE-EXTERNAL.png"'),
    (html) => html.replaceAll(webp, webp.replace('image/webp', 'image/jpeg')),
  ].entries()) {
    const later = archive(box, `changed-${i}`, { rewrite: change });
    assert.throws(() => readPair(earlier.dir, later.dir), fail(/preview|picture|image/i));
  }
});

test('missing files, directories and oversized files are refused before parsing', (t) => {
  const box = fixture(t);
  const earlier = archive(box, 'earlier');
  const missing = archive(box, 'missing');
  const directory = archive(box, 'directory');
  fs.unlinkSync(missing.report);
  fs.unlinkSync(`${directory.matrix}.seal`);
  fs.mkdirSync(`${directory.matrix}.seal`);
  assert.throws(() => readPair(earlier.dir, missing.dir), fail(/journey\.html.*rerun/i));
  assert.throws(() => readPair(earlier.dir, directory.dir), fail(/matrix\.json\.seal.*rerun/i));
  const large = 64 * 1024 * 1024;
  for (const [field, pattern] of [['matrix', /matrix\.json.*rerun/i], ['report', /journey\.html.*rerun/i]]) {
    const later = archive(box, `large-${field}`);
    fs.truncateSync(later[field], large);
    assert.throws(() => readPair(earlier.dir, later.dir), fail(pattern));
  }
});

test('leaf symlinks are refused even when their targets contain the authentic bytes', { skip: noFileLinks }, (t) => {
  const box = fixture(t);
  const earlier = archive(box, 'earlier');
  for (const name of ['matrix.json', 'matrix.json.seal', 'journey.html']) {
    const later = archive(box, name);
    const leaf = path.join(later.dir, name);
    const original = path.join(box.dir, `${name}.target`);
    fs.renameSync(leaf, original);
    fs.symlinkSync(original, leaf, 'file');
    assert.throws(() => readPair(earlier.dir, later.dir), fail(/rerun/i));
  }
});
