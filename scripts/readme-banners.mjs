// Render the storefront link cards at twice their 760px README width.
// node scripts/readme-banners.mjs [--only sponsors]  (needs Playwright: 100x browsers)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { decodePng } from '../lib/image.mjs';
import { INSTALL_HINT, resolvePlaywright } from '../lib/playwright.mjs';
import { motif, panel } from './art/enamel.mjs';
import { pixels } from './art/pixels.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/img/banners');
const TRANSLATIONS = path.join(ROOT, 'scripts/readme-banners.i18n.json');
const WIDTH = 760;
const DENSITY = 2;
const RTL = new Set(['ar', 'fa', 'he', 'ur']);

// Filename, eyebrow, headline, detail, and the action the README link takes.
export const BANNERS = [
  ['built', 'PROJECTS', 'Built something with 100x?', 'Send it to theory@deadinternet.com', '@'],
  ['install', 'INSTALL', '/100x-setup · $100x-setup', 'Claude Code · Codex · 70+ others', '↓'],
  ['issue', 'ISSUES', 'Did a run go wrong?', 'Tell us what you typed and what happened', '→'],
  ['contribute', 'CONTRIBUTING', 'Help make 100x better', 'Fixes, checks, docs, translations', '→'],
];
export const SPONSOR = ['sponsors', 'SPONSORS', 'Looking for sponsors', "Your company's banner on all my skills", '↓'];
const ENGLISH = [...BANNERS, SPONSOR];
const ICONS = { built: 'star', install: 'window', issue: 'warn', contribute: 'key', sponsors: 'heart' };
const COLORS = {
  navy: '#0c1937', trim: '#45639b', frost: '#9ab9ef',
  gold: '#ffc876', light: '#fff2bb', shadow: '#a25842', pink: '#ffaccc',
};

const rect = (fill, x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const place = (x, y, art, scale = 1) => `<g transform="translate(${x} ${y}) scale(${scale})">${art}</g>`;
const shape = (fill, d) => `<path d="${d}" fill="${fill}"/>`;
const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

// Protect commands, addresses and product names from punctuation reordering in Arabic.
function copy(s, rtl) {
  if (!rtl) return escape(s);
  return s.split(/([$/]?[A-Za-z0-9][\w@./:+$-]*(?: +[$/]?[A-Za-z0-9][\w@./:+$-]*)*)/g)
    .map((run, i) => i % 2 ? `<bdi dir="ltr">${escape(run)}</bdi>` : escape(run)).join('');
}

const VIEWS = {
  standard: { height: 150, width: 164, city: pixels(43, 82, 82, 63), inset: 12, scale: 4 },
  sponsor: { height: 240, width: 216, city: pixels(39, 43, 108, 104), inset: 16, scale: 6 },
};

function lights(xs, y) {
  return xs.map(x => rect(COLORS.shadow, x - 1, y + 1, 7, 4) + rect(COLORS.gold, x, y, 5, 3) +
    rect(COLORS.light, x, y, 2, 1)).join('');
}

function action(sign, x, y) {
  const arrow = shape('#302544', 'M2 7h8V2h2v2h2v2h2v2h2v2h-2v2h-2v2h-2v2h-2v-5H2z');
  const face = sign === '@'
    ? '<text x="19" y="26" fill="#302544" text-anchor="middle" font-family="system-ui,sans-serif" font-size="25" font-weight="800">@</text>'
    : place(9, 10, `<g transform="rotate(${sign === '↓' ? 90 : sign === '←' ? 180 : 0} 10 9)">${arrow}</g>`);
  return place(x, y, panel(38, 38, COLORS.gold, COLORS.light) + face);
}

function artwork(name, sign, rtl, view) {
  const { height, width, city, inset, scale } = view;
  const bayX = WIDTH - width - inset;
  const bayHeight = height - inset * 2;
  const icon = ICONS[name];
  const heart = name === 'sponsors';
  const bezel = 14 * scale + 20;
  const bezelX = Math.floor((width - bezel) / 2);
  const bezelY = Math.floor((bayHeight - bezel) / 2);
  const side = width - 18;
  const window = `M12 0H${side}v4h6v6h6V${bayHeight - 10}h-6v6h-6v4H12v-4H6v-6H0V10h6V4h6z`;
  const lightY = height - 13;
  const scene = `<defs><clipPath id="city"><path d="${window}"/></clipPath></defs>` +
    `<g clip-path="url(#city)">${rect('#111d42', 0, 0, width, bayHeight)}` +
    `<g opacity=".55">${place(0, 0, city, 2)}</g></g>` +
    `<path d="${window}" fill="none" stroke="#43649a" stroke-width="2"/>` +
    rect(COLORS.frost, 12, 0, 34, 1) + lights([side - 25, side - 15, side - 5], 5) +
    place(bezelX, bezelY, panel(bezel, bezel, '#15284f', heart ? '#b7658c' : '#638cc5') +
      rect('#203760', 7, 8, bezel - 14, 2) + motif(icon, 10, 10, scale)) +
    shape(heart ? COLORS.pink : COLORS.frost, `M18 26h3v-3h2v3h3v2h-3v3h-2v-3h-3zM${side - 5} ${bayHeight - 63}h3v3h-3z`) +
    rect('#4e78b4', 15, bayHeight - 12, 31, 2);
  const frame = panel(WIDTH, height, COLORS.navy, COLORS.trim) +
    rect('#172a52', 8, 8, WIDTH - 16, 2) + rect('#203459', 8, height - 10, WIDTH - 16, 2) +
    rect(COLORS.frost, 12, 6, 48, 1) + rect('#48699d', 14, height - 7, 50, 1) +
    lights([16, 27, 38], 11) + lights([bayX - 36, bayX - 25, bayX - 14], lightY);
  const buttonX = rtl ? inset + 8 : WIDTH - inset - 46;
  const buttonY = height - inset - 46;
  const mirror = rtl ? `translate(${WIDTH} 0) scale(-1 1)` : '';
  return `<svg class="art" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" aria-hidden="true" shape-rendering="crispEdges">
<g transform="${mirror}">${frame}${place(bayX, inset, scene)}</g>${action(rtl && sign === '→' ? '←' : sign, buttonX, buttonY)}</svg>`;
}

function page([name, label, title, detail, sign], code) {
  const rtl = RTL.has(code);
  const view = name === 'sponsors' ? VIEWS.sponsor : VIEWS.standard;
  return `<!doctype html><html lang="${code}" dir="${rtl ? 'rtl' : 'ltr'}"><meta charset="utf-8"><style>
*{box-sizing:border-box}
body{margin:0}
.banner{position:relative;width:${WIDTH}px;height:${view.height}px;font-family:system-ui,sans-serif}
.art{position:absolute;inset:0}
.copy{position:absolute;inset:14px ${view.width + view.inset + 18}px;inset-inline-start:36px;display:grid;align-content:center;gap:4px;text-align:start}
.label{font-size:17px;font-weight:750;line-height:1.2;letter-spacing:.11em;color:${COLORS.gold}}
.title{font-size:40px;font-weight:780;line-height:1.12;letter-spacing:-.02em;color:#f6f9ff;white-space:nowrap}
.detail{font-size:23px;font-weight:530;line-height:1.22;color:#d4e4ff;text-wrap:balance;overflow-wrap:anywhere}
.install .title{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:34px;font-weight:720}
.sponsors .copy{inset-block:21px;gap:7px}
.sponsors .label{font-size:19px;color:${COLORS.pink}}
.sponsors .title{font-size:54px;white-space:normal;text-wrap:balance}
.sponsors .detail{font-size:25px}
[dir=rtl] :is(.label,.title),:is([lang=bn],[lang=hi],[lang=th]) :is(.label,.title){letter-spacing:0}
</style><main class="banner ${name}">${artwork(name, sign, rtl, view)}<div class="copy">
<div class="label">${copy(label, rtl)}</div><div class="title">${copy(title, rtl)}</div><div class="detail">${copy(detail, rtl)}</div>
</div></main></html>`;
}

function localized(cards, code) {
  const guide = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/readme/locales', `${code}.json`), 'utf8'));
  const harnesses = guide.text.purpose.split('<br>', 1)[0];
  return ENGLISH.map(([name, , englishTitle, , sign]) => {
    const { label, title, line } = cards[name];
    return name === 'install' ? [name, label, englishTitle, harnesses, sign] : [name, label, title, line, sign];
  });
}

async function fitCopy(tab) {
  return tab.evaluate(async () => {
    await document.fonts.ready;
    const copy = document.querySelector('.copy');
    const bounds = copy.getBoundingClientRect();
    const title = copy.querySelector('.title');
    let size = Number.parseInt(getComputedStyle(title).fontSize, 10);
    while (size > 30 && title.scrollWidth > title.clientWidth + 1) title.style.fontSize = `${--size}px`;
    if (title.scrollWidth > title.clientWidth + 1) title.style.whiteSpace = 'normal';

    const clipped = () => [...copy.children].filter(element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return [...range.getClientRects()].some(rect => rect.left < bounds.left - 1 || rect.right > bounds.right + 1 ||
        rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1);
    }).map(element => element.className);
    let overflow = clipped();
    const minSize = copy.closest('.sponsors') ? 38 : 30;
    while (overflow.length && size > minSize) {
      title.style.fontSize = `${--size}px`;
      overflow = clipped();
    }
    return { overflow, left: bounds.left, right: bounds.right };
  });
}

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const length = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

const rgba = value => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];

function nearest(value, palette) {
  const [r, g, b, a] = rgba(value);
  let best = Infinity;
  let chosen = 0;
  for (const [index, [red, green, blue, alpha]] of palette.entries()) {
    const distance = (r - red) ** 2 + (g - green) ** 2 + (b - blue) ** 2 + (a - alpha) ** 2;
    if (distance < best) {
      best = distance;
      chosen = index;
    }
  }
  return chosen;
}

// Retain the artwork's exact colors and spend the remaining palette entries on text antialiasing.
function indexedPng(original, left, right) {
  const { width, height, channels, pixels } = decodePng(original);
  if (channels !== 4 || !pixels) throw new Error('Expected an RGBA screenshot');
  const colors = new Map();
  const artwork = new Set();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = pixels.readUInt32BE((y * width + x) * 4);
      colors.set(value, (colors.get(value) ?? 0) + 1);
      if (x < left * DENSITY || x >= right * DENSITY) artwork.add(value);
    }
  }
  if (artwork.size > 256) return original;
  const text = [...colors.keys()].filter(value => !artwork.has(value)).sort((a, b) => colors.get(b) - colors.get(a));
  const entries = [...artwork, ...text].slice(0, 256);
  const palette = entries.map(rgba);
  const indices = new Map(entries.map((value, index) => [value, index]));
  for (const value of text.slice(256 - artwork.size)) indices.set(value, nearest(value, palette));

  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = pixels.readUInt32BE((y * width + x) * 4);
      rows[y * (width + 1) + x + 1] = indices.get(value);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 3;
  return Buffer.concat([
    original.subarray(0, 8), pngChunk('IHDR', header),
    pngChunk('PLTE', Buffer.from(palette.flatMap(color => color.slice(0, 3)))),
    pngChunk('tRNS', Buffer.from(palette.map(color => color[3]))),
    pngChunk('IDAT', deflateSync(rows, { level: 9 })), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

async function drawBanners(only) {
  const playwright = resolvePlaywright(ROOT)?.playwright;
  if (!playwright) throw new Error(INSTALL_HINT);
  const translations = JSON.parse(fs.readFileSync(TRANSLATIONS, 'utf8'));
  const languages = [['en', ENGLISH], ...Object.entries(translations).map(([code, cards]) => [code, localized(cards, code)])];
  const browser = await playwright.chromium.launch();
  try {
    const tab = await browser.newPage({ viewport: { width: WIDTH, height: VIEWS.sponsor.height }, deviceScaleFactor: DENSITY });
    for (const [code, entries] of languages) {
      const dir = code === 'en' ? OUT : path.join(OUT, code);
      fs.mkdirSync(dir, { recursive: true });
      for (const entry of entries.filter(([name]) => !only || name === only)) {
        const [name] = entry;
        await tab.setContent(page(entry, code));
        const { overflow, left, right } = await fitCopy(tab);
        if (overflow.length) throw new Error(`${code}/${name}: ${overflow.join(', ')} overflows the copy area`);
        const file = path.join(dir, `${name}.png`);
        const screenshot = await tab.locator('.banner').screenshot({ omitBackground: true });
        const png = indexedPng(screenshot, left, right);
        fs.writeFileSync(file, png);
        console.log(`${path.relative(ROOT, file)} (${png.length} bytes)`);
      }
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const index = process.argv.indexOf('--only');
  const only = index === -1 ? null : process.argv[index + 1];
  if (index !== -1 && !ENGLISH.some(([name]) => name === only)) {
    throw new Error(`--only requires one of: ${ENGLISH.map(([name]) => name).join(', ')}`);
  }
  await drawBanners(only);
}
