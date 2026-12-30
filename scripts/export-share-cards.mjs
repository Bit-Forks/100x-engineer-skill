// Render the committed SVG masters into a new review folder. Never update test baselines here.
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const digest = data => createHash('sha256').update(data).digest('hex');
const output = await fs.mkdtemp(path.join(os.tmpdir(), '100x-share-'));
const hashes = {};
console.log('Review exports in', output);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await page.route('**/*', route => route.abort());
  for (const [width, height] of [[1280, 640], [1200, 630], [1080, 1080]]) {
    const size = width + 'x' + height;
    const stem = '100x-' + size;
    const svg = await fs.readFile(new URL('../docs/img/share/' + stem + '.svg', import.meta.url), 'utf8');
    await page.setViewportSize({ width, height });
    await page.setContent('<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><style>body{margin:0}svg{display:block}</style>' + svg);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const png = await page.screenshot({ path: path.join(output, stem + '.png') });
    hashes[size] = { svg: digest(svg), png: digest(png) };
  }
  await fs.writeFile(path.join(output, 'cards.json'), JSON.stringify(hashes, null, 2) + '\n');
} finally {
  await browser.close();
}
