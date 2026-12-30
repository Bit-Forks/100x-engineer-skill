import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright';

const directory = new URL('../../docs/img/share/', import.meta.url);

// Inspect the rendered face, not just the size of the surrounding sign. The pale
// mask is the only near-white artwork within this region in each composition.
async function measureFace(source) {
  const img = new Image();
  img.src = source;
  await img.decode();
  const canvas = document.createElement('canvas');
  const w = canvas.width = img.naturalWidth;
  const h = canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const square = w === h;
  const cx = Math.round(w * (square ? .5 : .753));
  const cy = Math.round(h * (square ? .59 : .23));
  const radius = Math.round(w * (square ? .1 : .072));
  let left = w, right = 0, top = h, bottom = 0, count = 0;
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      const i = (y * w + x) * 4;
      if (pixels[i] < 210 || pixels[i + 1] < 195 || pixels[i + 2] < 210 || pixels[i + 3] < 240) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      count++;
    }
  }
  return { width: right - left + 1, height: bottom - top + 1, count };
}

function checkLayout({ labels, sign }, width, height) {
  assert.ok(sign.top > 24 && sign.right < width - 24 && sign.bottom < height - 24 && sign.left > 24, 'clipped sign');
  const overlaps = (a, b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
  for (const [i, label] of labels.entries()) {
    assert.ok(label.width > 0 && label.height > 0 && label.left >= 24 && label.right <= width - 24 &&
      label.top >= 24 && label.bottom <= height - 24, 'clipped text ' + label.text);
    assert.ok(!overlaps(label, sign), 'sign covers ' + label.text);
    for (const other of labels.slice(i + 1)) {
      // Font line boxes can overlap slightly. Check the actual lettering area.
      const inset = box => ({ ...box, top: box.top + box.height * .12, bottom: box.bottom - box.height * .12 });
      assert.ok(!overlaps(inset(label), inset(other)), label.text + ' collides with ' + other.text);
    }
  }
}

function checkFace(face, width, square) {
  assert.ok(face.width >= width * (square ? .095 : .067) &&
    face.height >= width * (square ? .135 : .097) && face.count >= width * width * (square ? .006 : .003),
  'mask is too small or obscured ' + JSON.stringify(face));
}

test('share cards keep the enlarged mask and visible lettering', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  await page.route('**/*', route => route.abort());
  for (const [width, height] of [[1280, 640], [1200, 630], [1080, 1080]]) {
    await t.test(width + 'x' + height, async () => {
      const stem = '100x-' + width + 'x' + height;
      const svg = fs.readFileSync(new URL(stem + '.svg', directory), 'utf8');
      await page.setViewportSize({ width, height });
      await page.setContent('<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'"><style>body{margin:0}svg{display:block}</style>' + svg);
      const boxes = await page.evaluate(async () => {
        await document.fonts.ready;
        return {
          labels: [...document.querySelectorAll('text')].map(e => ({ ...e.getBoundingClientRect().toJSON(), text: e.textContent })),
          sign: document.querySelector('circle[stroke="#52c6f4"]').getBoundingClientRect().toJSON(),
        };
      });
      checkLayout(boxes, width, height);
      const render = await page.screenshot();
      const png = fs.readFileSync(new URL(stem + '.png', directory));
      const faces = [];
      for (const bytes of [render, png]) {
        const face = await page.evaluate(measureFace, 'data:image/png;base64,' + bytes.toString('base64'));
        checkFace(face, width, width === height);
        faces.push(face);
      }
      assert.ok(Math.abs(faces[0].count / faces[1].count - 1) < .05, 'exported face differs from the SVG');
    });
  }
});
