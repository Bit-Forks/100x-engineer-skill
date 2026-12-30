import assert from 'node:assert/strict';
import test from 'node:test';
import { changes, comparisonReport } from '../lib/journey-changes.mjs';
import { resolvePlaywright } from '../lib/playwright.mjs';
import { browserSkip } from './helpers.mjs';

const statuses = ['passed', 'failed', 'unreached'];
const sizes = [390, 1440];
function capture(sets, startedAt) {
  const viewports = sets.map((set, v) => ({
    width: sizes[v], height: v ? 900 : 844, dpr: v ? 1 : 3, touch: v === 0,
    checks: set.map((status, i) => ({ status, ...(status === 'unreached' ? {} : { state: i }) })),
    states: set.map((_, i) => ({ shot: `private-${v}-${i}.png`, counts: { broken: 0 } })),
  }));
  return {
    result: {
      target: 'https://private.invalid/', startedAt, viewports,
      journey: {
        title: 'Sale <ends> today', checks: sets[0].map((_, i) => ({ label: `Item ${i + 1}` })),
        total: sets.flat().length, passed: sets.flat().filter(s => s === 'passed').length,
      },
      summary: { totals: { broken: 0, weak: 0 } },
    },
    images: new Map(),
  };
}

function pair(before, after) {
  const earlier = capture(before, '2026-01-01T10:00:00Z');
  const later = capture(after, '2026-01-01T10:00:50Z');
  earlier.result.viewports.reverse();
  return { earlier, later, sameTarget: true };
}

test('each result is compared at the same size, even if capture order changed', () => {
  const reports = pair([statuses, ['unreached', 'passed', 'passed']], [
    ['passed', 'passed', 'passed'], ['failed', 'failed', 'unreached'],
  ]);
  assert.deepEqual(changes(reports).counts, {
    recovered: 1, regressed: 1, newlyReached: 2, noLongerReached: 1, unchanged: 1,
  });
  assert.equal(changes(reports).first, 1, 'a real regression takes priority over two new measurements');
  const html = comparisonReport(reports);
  assert.match(html, /Sale &lt;ends&gt; today/);
  assert.doesNotMatch(html, /private-|private\.invalid|<script/);
  assert.ok(html.indexOf('Item 2') < html.indexOf('Item 1'));
  assert.ok(html.indexOf('Item 2') < html.indexOf('Item 3'));
  assert.match(html, /Not reached/);
});

test('only an actual failure followed by a pass counts as a recovery', () => {
  const reports = pair([['failed', 'unreached']], [['passed', 'passed']]);
  assert.deepEqual(changes(reports).counts, {
    recovered: 1, regressed: 0, newlyReached: 1, noLongerReached: 0, unchanged: 0,
  });
  const html = comparisonReport({ ...reports, sameTarget: false });
  assert.match(html, /different addresses/i);
  assert.match(html, /1 check ran only in the second run/);
  assert.match(html, /1 check went from failing to passing/);
  assert.equal((html.match(/<figure\b/g) ?? []).length, 4);
});

test('equal status alone makes no claim that the app, its appearance or its issues stayed the same', () => {
  const reports = pair([statuses], [statuses]);
  const { counts, first } = changes(reports);
  assert.equal(counts.unchanged, 3);
  assert.equal(first, 1, 'start at a remaining failure');
  const html = comparisonReport(reports);
  assert.match(html, /same check outcomes/i);
  assert.doesNotMatch(html, /nothing changed|fixed|identical|shipped/i);
});

test('enlarging the later capture keeps it at the top of the pair on a small phone', { skip: browserSkip }, async (t) => {
  const browser = await resolvePlaywright().playwright.chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, offline: true });
  const picture = 'data:image/png;base64,' + (await page.screenshot()).toString('base64');
  const reports = pair([['failed']], [['passed']]);
  for (const run of [reports.earlier, reports.later]) run.images.set('private-0-0.png', picture);
  await page.setContent(comparisonReport(reports));
  const group = page.locator('.twins');
  const later = group.getByRole('checkbox', { name: /Enlarge After/ });
  const image = group.getByRole('img', { name: /After/ });
  const initial = await image.boundingBox();
  await later.press('Space');
  const zoomed = await image.boundingBox();
  assert.ok(zoomed.width >= 2 * initial.width);
  const area = await group.boundingBox();
  assert.ok(zoomed.y >= area.y && zoomed.y - area.y < 100, 'the earlier picture must not push the selected one below the viewport');
  assert.ok(zoomed.y < 640, 'keyboard focus reveals the image it controls');
  const width = () => page.locator('html').evaluate(node => node.scrollWidth);
  assert.equal(await width(), 320);
  await later.press('Space');
  assert.equal((await image.boundingBox()).width, initial.width);
  assert.equal(await group.getByRole('img').count(), 2);
  for (const w of [541, 1220]) {
    await page.setViewportSize({ width: w, height: 900 });
    await later.press('Space');
    assert.equal(await width(), w, 'a zoomed capture scrolls inside its own column');
    await later.press('Space');
  }
});
