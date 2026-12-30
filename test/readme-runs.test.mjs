import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { pixelStrokes, strokeArt } from '../scripts/art/strokes.mjs';
import { rail } from '../scripts/art/rail.mjs';

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
function region(name, x, y, w, h) {
  const [legend, ...pixels] = fs.readFileSync(new URL('../scripts/art/' + name + '.txt', import.meta.url), 'utf8').trimEnd().split('\n');
  const grid = pixels.slice(y, y+h).map(row => [...row.slice(x, x+w)].map(ch => alphabet.indexOf(ch)));
  return { grid, palette: legend.split(' ') };
}

function check(grid) {
  const target = grid.map(row => row.map(() => -1));
  for (const { index, runs } of pixelStrokes(grid)) {
    for (const [x, y, w, h] of runs) {
      assert.ok(x >= 0 && y >= 0 && x+w <= grid[0].length && y+h <= grid.length);
      assert.ok(w > 0 && h > 0);
      for (let v = y; v < y+h; v++) target[v].fill(index, x, x+w);
    }
  }
  assert.deepEqual(target, grid);
}

test('replaying the compact strokes preserves every pixel of the six source regions', () => {
  for (const [name, x, y, w, h] of [
    ['friday', 116,5,204,150], ['friday', 0,0,320,160], ['showrooms', 0,0,192,72], ['showrooms', 0,80,192,72],
    ['night-shift', 0,0,240,80], ['night-shift', 7,87,155,21],
  ]) {
    const { grid, palette } = region(name, x, y, w, h);
    const original = structuredClone(grid);
    check(grid);
    const svg = strokeArt(grid, palette);
    assert.deepEqual(grid, original);
    assert.equal(strokeArt(original, palette), svg);
    if (w === 204) assert.ok(Buffer.byteLength(svg) < 40000, 'the storefront leaves room for the coastal railway');
  }
});

test('the gallery has script-free moving and still editions of the same scene', () => {
  const animated = rail();
  const still = rail({ still: true });
  assert.match(animated, /@keyframes crossing/);
  assert.doesNotMatch(still, /<style|@keyframes|animation:|<animate|<set\b/i);
  assert.equal(still, animated.replace(/<style>[\s\S]*?<\/style>\n/, ''));
  for (const [file, svg] of [['night-shift.svg', animated], ['night-shift.still.svg', still]]) {
    assert.ok(Buffer.byteLength(svg) < 30000);
    assert.doesNotMatch(svg, /<script|<foreignObject|\son\w+=|(?:href="|url\()(?!#)/i);
    assert.equal(fs.readFileSync(new URL('../docs/img/' + file, import.meta.url), 'utf8'), svg);
  }
});

test('stroke intersections, holes, one-pixel strips and equal counts keep their original colours', () => {
  const cross = [[3,2,3],[2,2,2],[3,2,3]];
  const ring = [[0,0,0],[0,1,0],[0,0,0]];
  for (const grid of [cross,ring,[[63]],[[0,2,1,3]],[[0],[2],[1],[2]],[[0,3],[3,0]]]) check(grid);
  let seed = 59;
  for (let i=0; i<70; i++) {
    const grid = Array.from({length: 1+i%19}, () => Array.from({length: 1+(i*3)%23}, () => {
      seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
      return (seed >>> 16) % (1+i%17);
    }));
    check(grid);
  }
});
