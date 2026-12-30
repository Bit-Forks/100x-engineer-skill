import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ROOT } from './helpers.mjs';
import { drawShowcase } from '../scripts/art/showcase.mjs';

// The studio is a separate checkout. CI checks the committed pictures directly.
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const pages = ['README.md', ...fs.readdirSync(path.join(ROOT, 'docs/i18n'))
  .filter(name => /^README\.[a-z]{2}\.md$/.test(name)).map(name => 'docs/i18n/' + name)];

// The three share exports have reviewed baselines. Keep the same full-size
// mask in every README crop, including translated and reduced-motion cards.
const shopSign = svg => svg.match(/<g id="shop-sign">[\s\S]*?<\/g><\/g><\/g>/)?.[0];
const reviewedSign = shopSign(read('docs/img/share/100x-1280x640.svg'));

test('every page selects a static storefront before the moving variant at both widths', () => {
  assert.ok(reviewedSign, 'Missing shop sign in the reviewed share card');
  assert.equal(pages.length, 20);
  for (const page of pages) {
    const header = read(page).match(/<picture>([\s\S]+?)<\/picture>/)?.[1];
    const sources = [...header.matchAll(/<source media="([^"]+)" srcset="([^"]+)">/g)];
    const [, fallback, alt] = header.match(/<img src="([^"]+)" width="840" alt="([^"]+)">/) ?? [];
    const stem = fallback?.replace(/\.sm\.svg$/, '');
    assert.ok(stem?.endsWith('/100x'), page);
    assert.deepEqual(sources.map(([, media, src]) => [media, src]), [
      ['(prefers-reduced-motion: reduce) and (min-width: 760px)', stem + '.lg.still.svg'],
      ['(prefers-reduced-motion: reduce)', stem + '.sm.still.svg'],
      ['(min-width: 760px)', stem + '.lg.svg'],
    ], page);

    for (const width of ['sm', 'lg']) {
      const file = path.join(path.dirname(page), stem + '.' + width);
      const moving = read(file + '.svg');
      const still = read(file + '.still.svg');
      assert.ok(shopSign(still) === reviewedSign, file + ' keeps the reviewed mask size and position');
      assert.ok(moving.includes('<desc id="d">' + alt + '</desc>'), file);
      assert.match(moving, /@media\s*\(prefers-reduced-motion:\s*no-preference\)/, file);
      assert.doesNotMatch(still, /@keyframes|animation:|<animate/i, file);
      assert.equal(moving.replace(/<style>[\s\S]*?<\/style>/, '') === still, true, file + ' keeps the complete scene when motion is off');
    }
  }
});

test('responsive cards have local resources, distinct SVG ids and equal heights within pairs', () => {
  for (const page of pages) {
    const sources = [...read(page).matchAll(/(?:srcset|src)="([^"]*\/img\/readme\/[^"]+?\.svg)"/g)];
    const heights = new Map();
    for (const [, src] of sources) {
      const file = path.join(path.dirname(page), src);
      const svg = read(file);
      assert.doesNotMatch(svg, /<(?:script|foreignObject|iframe|image)\b|\son\w+\s*=|@import\b|url\(\s*['"]?https?:/i, file);
      const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
      assert.equal(ids.length, new Set(ids).size, file);
      for (const [, ref] of svg.matchAll(/(?:\bhref="|url\()(#[^")]+)[")]/g)) {
        assert.ok(ids.includes(ref.slice(1)), file + ' has no ' + ref);
      }
      assert.doesNotMatch(svg, /\bhref="(?!#)/, file);
      const height = svg.match(/<svg [^>]+height="(\d+)"/)?.[1];
      assert.ok(Number(height) > 0, file);
      heights.set(path.basename(src), height);
    }
    assert.equal(heights.size, 18, page);
    for (const [left, right] of [['asked.svg','needed.svg'], ['arcade.svg','desk.svg'], ['receipt.svg','norules.svg'], ['receipt.still.svg','norules.svg']]) {
      assert.equal(heights.get(left), heights.get(right), page + ' ' + left + ' beside ' + right);
    }
  }
});

test('the sponsor sign and examples match the Pixelcore artwork and their accessible descriptions', () => {
  const expected = new Map();
  drawShowcase((name, data) => expected.set(name, data));
  assert.deepEqual([...expected.keys()].sort(), ['arcade', 'desk', 'sponsor.lg', 'sponsor.sm']);
  for (const [name, data] of expected) {
    assert.ok(read('docs/img/readme/' + name + '.svg') === data, name + ' needs a rebuild');
  }
  for (const page of pages) {
    const images = [...read(page).matchAll(/<img src="([^"]*\/img\/readme\/[^"]*?(?:sponsor\.sm|arcade|desk)\.svg)" [^>]*alt="([^"]+)"/g)];
    assert.equal(images.length, 3, page);
    for (const [, src, alt] of images) {
      const file = path.join(path.dirname(page), src);
      assert.ok(read(file).includes('<desc id="d">' + alt + '</desc>'), file);
      if (file.endsWith('sponsor.sm.svg')) {
        assert.ok(read(file.replace('.sm.svg', '.lg.svg')).includes('<desc id="d">' + alt + '</desc>'), file);
      }
    }
  }
});

test('the workflow keeps all four instructions visible without animation', () => {
  for (const page of pages) {
    const stem = read(page).match(/src="([^"]*\/img\/readme\/[^"]*?cook)\.sm\.svg"/)?.[1];
    assert.ok(stem, page);
    for (const width of ['lg', 'sm']) {
      const file = path.join(path.dirname(page), stem + '.' + width);
      const moving = read(file + '.svg');
      const still = read(file + '.still.svg');
      assert.doesNotMatch(still, /@keyframes|animation:|<animate/i, file);
      assert.equal((still.match(/<text /g) ?? []).length, 8, file);
      assert.ok(moving.replace(/<style>@media \(prefers-reduced-motion: no-preference\).*?<\/style>/, '') === still, file);
    }
  }
});
