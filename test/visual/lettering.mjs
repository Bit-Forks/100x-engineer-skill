import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function measure({ source, name }) {
  const svg = new globalThis.DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
  if (svg.tagName !== 'svg' || svg.querySelector('parsererror')) throw Error('Invalid SVG ' + name);
  document.body.replaceChildren(document.importNode(svg, true));
  const live = document.body.firstElementChild;
  const frame = live.getBoundingClientRect();
  const { width, height } = live.viewBox.baseVal;
  const right = name.startsWith('100x.lg') ? 404 : name.startsWith('100x.sm') ? 820 : width - 4;
  return Array.from(live.querySelectorAll('text'), text => {
    const box = text.getBoundingClientRect();
    const x = (box.x - frame.x) * width / frame.width;
    const y = (box.y - frame.y) * height / frame.height;
    const w = box.width * width / frame.width;
    const h = box.height * height / frame.height;
    const clipped = x < 3 || y < 0 || x + w > right || y + h > height - 1;
    const collision = (name.startsWith('cook.lg') && w > 193) || (name === 'star.svg' && x < 78)
      || (name === 'sponsor.sm.svg' && (x < 70 || x + w > 376 || y < 10 || y + h > 70))
      || (name === 'sponsor.lg.svg' && (x < 90 || x + w > 795 || (x < 342 && x + w > 342)))
      || (['arcade.svg', 'desk.svg'].includes(name) && text.textContent.includes('[') && (x < 60 || x + w > 354 || y < 154));
    return { label: text.textContent, x, y, w, h, clipped, collision };
  });
}

test('translated lettering stays inside each illustration and clear of adjacent steps', async () => {
  const names = new Set([...read('README.md').matchAll(/(?:srcset|src)="docs\/img\/readme\/([\w.-]+\.svg)"/g)].map(m => m[1]));
  const languages = ['', ...fs.readdirSync(path.join(root, 'docs/readme/locales')).map(file => file.slice(0, 2))];
  assert.equal(names.size, 18);
  assert.equal(languages.length, 20);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    await page.route('**/*', route => route.abort());
    for (const language of languages) {
      for (const name of names) {
        const file = path.join('docs/img/readme', language, name);
        const labels = await page.evaluate(measure, { source: read(file), name });
        assert.ok(labels.length, file);
        for (const label of labels) {
          assert.ok(!label.clipped && !label.collision, file + ' ' + JSON.stringify(label));
        }
      }
    }
  } finally {
    await browser.close();
  }
});
