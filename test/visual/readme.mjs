import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { marked } from 'marked';
import { chromium } from 'playwright';
import { heroKinds, renderHero, renderTile } from '../../scripts/art/tiles.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const require = createRequire(import.meta.url);
const origin = 'https://readme.invalid';
const languages = ['en', ...fs.readdirSync(path.join(root, 'docs/i18n'))
  .flatMap(file => file.match(/^README\.([a-z]{2})\.md$/)?.slice(1) ?? [])];
const sizes = [[320, 680], [360, 800], [390, 844], [430, 932], [768, 1024], [1280, 800]];
const types = { svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
const screenshotDir = process.env.README_SCREENSHOT_DIR;
const badgePath = '/badges/100x-engineer-skill/';
const badgeOrigin = 'https://deadinternet.com';
const badgeSizes = {
  xs: { hero: [122, 44], tile: [59, 42] },
  sm: { hero: [142, 46], tile: [69, 42] },
  lg: { hero: [316, 54], tile: [156, 36] },
};
const badgeColors = {
  pass: '#3fdc97', warn: '#ffc94d', fail: '#ff6b7d', unknown: '#a4b8db', fact: '#081943', sponsor: '#ff96c1',
};

// Render deterministic readings through the production artwork for the live URLs.
const badgeFixtures = {
  build: { value: 'passing', words: ['Build passing'], tone: 'pass' },
  sponsor: { value: '1240', words: ['Sponsor 100x'], note: '(1.2k so far)', tone: 'sponsor' },
  release: { value: '0.2.1', options: { status: 'beta' }, words: ['Release', '0.2.1'], tone: 'fact' },
  node: { value: '≥ 22', words: ['Node', '≥22'], tone: 'fact' },
  license: { value: 'MIT', words: ['License', 'MIT'], tone: 'fact' },
  stars: { value: '12,345', words: ['Stars', '12.3k'], tone: 'fact' },
  reviews: { value: '1,062', words: ['Reviews', '1.1k'], tone: 'fact' },
  security: { value: '2/2', options: { state: 'pass' }, words: ['Security', 'passed'], tone: 'pass' },
  scorecard: { value: '7.0/10', words: ['Scorecard', '7.0/10'], tone: 'pass' },
};

const badgeStates = [
  ...Object.entries(badgeFixtures).map(([kind, fixture]) => ({ kind, ...fixture })),
  { kind: 'build', value: 'pending', words: ['Build running'], tone: 'warn' },
  { kind: 'build', value: 'failing', words: ['Build failing'], tone: 'fail' },
  { kind: 'build', value: null, words: ['Build unknown'], tone: 'unknown' },
  { kind: 'sponsor', value: null, words: ['Sponsor 100x'], tone: 'sponsor' },
  { kind: 'sponsors', value: '17', words: ['Sponsors', '17'], tone: 'fact' },
  { kind: 'release', value: '123.456.789-beta.123+abc', words: ['Release', '123.456.789-beta.123+abc'], tone: 'fact' },
  { kind: 'stars', value: null, words: ['Stars', '—'], tone: 'unknown' },
  { kind: 'security', value: '1/2', options: { state: 'warn' }, words: ['Security', 'warn'], tone: 'warn' },
  { kind: 'security', value: '0/2', options: { state: 'fail' }, words: ['Security', 'failed'], tone: 'fail' },
  { kind: 'security', value: null, words: ['Security', '—'], tone: 'unknown' },
  { kind: 'security', value: null, options: { state: 'pass' }, words: ['Security', '—'], tone: 'unknown' },
  { kind: 'security', value: '1/2', options: { state: 'pass' }, words: ['Security', '—'], tone: 'unknown' },
  { kind: 'security', value: null, options: { state: 'fail' }, words: ['Security', 'failed'], tone: 'fail' },
  { kind: 'scorecard', value: '4.0/10', words: ['Scorecard', '4.0/10'], tone: 'warn' },
  { kind: 'scorecard', value: '3.9/10', words: ['Scorecard', '3.9/10'], tone: 'fail' },
  { kind: 'scorecard', value: null, words: ['Scorecard', '—'], tone: 'unknown' },
];

function renderBadge(kind, value, options) {
  return (heroKinds.includes(kind) ? renderHero : renderTile)(kind, value, options);
}

function badge(url) {
  if (!url.pathname.startsWith(badgePath) || !url.pathname.endsWith('.svg')) return;
  const kind = url.pathname.slice(badgePath.length, -4);
  const size = url.searchParams.get('row');
  if (!Object.hasOwn(badgeFixtures, kind) || !Object.hasOwn(badgeSizes, size)) return;
  const { value, options } = badgeFixtures[kind];
  return renderBadge(kind, value, { ...options, size });
}

async function assets(route) {
  const url = new URL(route.request().url());
  if (route.request().resourceType() !== 'image') return route.abort();
  if (url.origin === badgeOrigin) {
    const body = badge(url);
    if (body) return route.fulfill({ contentType: types.svg, body });
  }
  if (url.origin === origin) {
    const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    const contentType = types[path.extname(file).slice(1)];
    if (contentType && fs.existsSync(file) && fs.realpathSync(file).startsWith(path.join(root, 'docs') + path.sep)) {
      return route.fulfill({ contentType, path: file });
    }
  }
  return route.abort();
}

function layout(badgePrefix) {
  const images = [...document.images];
  const intro = [...document.querySelectorAll('p')].find(p => p.textContent.includes('Claude Code · Codex ·'));
  const line = document.createRange();
  line.setStart(intro, 0);
  line.setEndBefore(intro.querySelector('br'));
  const commands = [...document.querySelectorAll('code')].slice(0, 3);
  const sponsor = images.find(img => img.src.endsWith('/sponsor.sm.svg'));
  const apps = ['arcade', 'desk'].map(name =>
    images.find(img => img.src.endsWith('/' + name + '.svg')).getBoundingClientRect());
  const fits = rect => rect.width > 0 && rect.height > 0 && rect.left >= -1 && rect.right <= innerWidth + 1;
  const badgeRoot = new URL(badgePrefix).pathname;
  const badges = images.filter(img => img.currentSrc.startsWith(badgePrefix)).map(img => {
    const box = img.getBoundingClientRect();
    const row = img.closest('p')?.getBoundingClientRect();
    return {
      kind: new URL(img.currentSrc).pathname.slice(badgeRoot.length, -4),
      fits: row && box.left >= row.left - 1 && box.right <= row.right + 1,
    };
  });
  return {
    overflow: document.documentElement.scrollWidth > innerWidth,
    broken: images.filter(img => !img.naturalWidth || !fits(img.getBoundingClientRect())).map(img => img.currentSrc || img.alt),
    badges,
    cover: images[0].currentSrc.split('/').pop(),
    sponsor: sponsor.currentSrc.split('/').pop(),
    sponsorHeight: sponsor.getBoundingClientRect().height,
    pair: Math.abs(apps[0].top - apps[1].top) < 1 && apps[0].right <= apps[1].left,
    stack: apps[0].bottom <= apps[1].top + 0.1 && Math.abs(apps[0].left - apps[1].left) < 1
      && apps[1].top - apps[0].top - apps[0].width * (200 / 400) >= 8,
    lines: line.getClientRects().length,
    visible: fits(line.getBoundingClientRect()),
    commands: commands.filter(c => c.getClientRects().length === 1 && fits(c.getBoundingClientRect())).map(c => c.textContent),
    bottom: commands.at(-1).getBoundingClientRect().bottom,
  };
}

test('README phone and desktop layouts in both themes', async t => {
  assert.equal(languages.length, 20);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });
  for (const theme of ['light', 'dark']) {
    const reduced = theme === 'light';
    const page = await browser.newPage({ colorScheme: theme, reducedMotion: reduced ? 'reduce' : 'no-preference', serviceWorkers: 'block' });
    await page.route('**/*', assets);
    const css = fs.readFileSync(require.resolve('github-markdown-css/github-markdown-' + theme + '.css'), 'utf8');
    for (const lang of languages) {
      const file = lang === 'en' ? 'README.md' : 'docs/i18n/README.' + lang + '.md';
      const html = marked.parse(fs.readFileSync(path.join(root, file), 'utf8'));
      await page.setContent('<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src https:; style-src \'unsafe-inline\'">' +
        '<base href="' + origin + '/' + file + '"><style>' + css +
        'body{margin:0;background:' + (theme === 'dark' ? '#0d1117' : '#fff') + '}' +
        '.markdown-body{box-sizing:border-box;max-width:920px;margin:auto;padding:0 32px}.markdown-body img{height:auto}' +
        '.markdown-body [align=center]{text-align:center}@media(max-width:767px){.markdown-body{padding:0 16px}}</style>' +
        '<article class="markdown-body">' + html + '</article>');
      for (const [width, height] of sizes) {
        const label = [file, theme, width].join(' ');
        await page.setViewportSize({ width, height });
        await page.evaluate(async () => {
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          await document.fonts.ready;
          await Promise.allSettled([...document.images].map(img => img.decode()));
        });
        const result = await page.evaluate(layout, badgeOrigin + badgePath);
        assert.equal(result.overflow, false, label + ' horizontal overflow');
        assert.deepEqual(result.broken, [], label + ' broken or clipped images ' + result.broken.join(', '));
        assert.deepEqual(result.badges.map(badge => badge.kind), Object.keys(badgeFixtures), label + ' missing or misordered badges');
        assert.deepEqual(result.badges.filter(badge => !badge.fits), [], label + ' clipped badges');
        assert.equal(result.cover, '100x.' + (width < 760 ? 'sm' : 'lg') + (reduced ? '.still' : '') + '.svg', label);
        assert.equal(result.sponsor, width < 760 ? 'sponsor.sm.svg' : 'sponsor.lg.svg', label);
        assert.ok(result.sponsorHeight >= 44 && result.sponsorHeight <= 140, label + ' sponsor target size');
        assert.ok(width >= 900 ? result.pair : result.stack, label + ' example card layout');
        assert.ok(result.visible, label + ' clipped client line');
        if (lang === 'en') assert.equal(result.lines, 1, label + ' wrapped client line');
        assert.deepEqual(result.commands, ['100x install --also claude', '/100x-setup', '$100x-setup'], label + ' wrapped or missing command');
        if (width >= 390) assert.ok(result.bottom <= height, label + ' setup below first screen at ' + result.bottom);
        if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, `${lang}-${width}-${theme}.png`), fullPage: true });
      }
    }
    await page.close();
  }
});

function measureArtwork() {
  return [...document.querySelectorAll('svg')].map(svg => ({
    frame: svg.getBoundingClientRect().toJSON(),
    name: svg.getAttribute('aria-label'),
    role: svg.getAttribute('role'),
    icon: svg.querySelector('g[transform]')?.getBoundingClientRect().toJSON(),
    fills: [...svg.querySelectorAll('path[fill]')].map(shape => shape.getAttribute('fill')),
    words: [...svg.querySelectorAll('text')].map(word => ({
      ...word.getBoundingClientRect().toJSON(), text: word.textContent,
    })),
  }));
}

test('badge artwork shows each status and fits the lettering at every size', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  await page.route('**/*', route => route.abort());
  const colors = new Set(Object.values(badgeColors));
  const overlaps = (a, b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
  for (const [size, dimensions] of Object.entries(badgeSizes)) {
    const artwork = badgeStates.map(({ kind, value, options }) => renderBadge(kind, value, { ...options, size }));
    await page.setContent('<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">' +
      '<style>svg{display:block}</style>' + artwork.join(''));
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const rendered = await page.evaluate(measureArtwork);
    assert.equal(rendered.length, badgeStates.length);
    for (const [index, { kind, value, words, note, tone, options }] of badgeStates.entries()) {
      const { frame, name, role, icon, fills, words: lettering } = rendered[index];
      const state = options?.state;
      const label = `${size} ${kind} ${value ?? 'unavailable'}${state ? ' ' + state : ''}`;
      assert.deepEqual([frame.width, frame.height], dimensions[heroKinds.includes(kind) ? 'hero' : 'tile'], label);
      assert.equal(role, 'img', label);
      assert.equal(name, `${kind === 'sponsor' ? 'sponsors' : kind}: ${value ?? 'unavailable'}`, label);
      assert.deepEqual([...new Set(fills.filter(fill => colors.has(fill)))], [badgeColors[tone]], label + ' status color');
      assert.deepEqual(lettering.map(word => word.text), size === 'lg' && note ? [...words, note] : words, label + ' text');
      for (const [i, word] of lettering.entries()) {
        assert.ok(word.width > 0 && word.height > 0 && word.left >= frame.left && word.right <= frame.right &&
          word.top >= frame.top && word.bottom <= frame.bottom, label + ' clipped ' + word.text);
        if (icon) assert.ok(!overlaps(word, icon), label + ' icon covers ' + word.text);
        for (const other of lettering.slice(i + 1)) {
          assert.ok(!overlaps(word, other), label + ' overlapping text ' + word.text + ' and ' + other.text);
        }
      }
    }
  }
});
