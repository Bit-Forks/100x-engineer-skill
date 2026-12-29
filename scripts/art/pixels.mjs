import fs from 'node:fs';
import assert from 'node:assert/strict';
import { strokeArt } from './strokes.mjs';

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
export const pixels = frame('friday', 320, 160);
export const storefront = frame('friday', 320, 160, strokeArt);
export const showrooms = frame('showrooms', 192, 152);

export function frame(name, w, h, render = draw) {
  const [legend, ...rows] = fs.readFileSync(new URL(name + '.txt', import.meta.url), 'utf8').trimEnd().split('\n');
  const palette = legend.split(' ');
  assert.equal(rows.length, h);
  assert.ok(rows.every(row => row.length === w));
  assert.ok(palette.every(color => /^[0-9a-f]{6}$/.test(color)));
  return (x, y, width, height) => {
    assert.ok(x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= w && y + height <= h);
    const grid = rows.slice(y, y + height).map(row => [...row.slice(x, x + width)].map(ch => {
      const index = alphabet.indexOf(ch);
      assert.ok(index >= 0 && index < palette.length);
      return index;
    }));
    return render(grid, palette);
  };
}

// Draw common colors first. A stroke can continue under a rarer color
// because that pixel will be painted over. This keeps the SVG self-contained.
function draw(grid, palette) {
  const width = grid[0].length, height = grid.length;
  const count = palette.map(() => 0);
  for (const row of grid) for (const index of row) count[index]++;
  const order = palette.map((_, i) => i).filter(i => count[i]).sort((a,b) => count[b] - count[a]);
  const rank = palette.map((_, i) => order.indexOf(i));
  let svg = '<rect y="-.5" width="' + width + '" height="' + height + '" fill="#' + palette[order[0]] + '"/>';
  for (let i = 1; i < order.length; i++) {
    let path = '', px = 0, py = 0;
    for (const [v, row] of grid.entries()) {
      let u = 0;
      while (u < width) {
        const start = row.indexOf(order[i], u);
        if (start < 0) break;
        let end = start + 1;
        u = end;
        while (u < width && rank[row[u]] >= i) {
          if (row[u++] === order[i]) end = u;
        }
        const absolute = 'M' + start + ' ' + v;
        const relative = 'm' + (start - px) + ' ' + (v - py);
        path += (relative.length < absolute.length ? relative : absolute) + 'h' + (end - start);
        px = end;
        py = v;
      }
    }
    svg += '<path stroke="#' + palette[order[i]] + '" d="' + path + '"/>';
  }
  return '<g shape-rendering="crispEdges" fill="none" transform="translate(0 .5)">' + svg + '</g>';
}
