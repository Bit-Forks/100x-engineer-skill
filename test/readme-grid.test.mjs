import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import { encodePng } from './png.mjs';

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const palette = Array.from({ length: 64 }, (_, i) => [255 - i, i * 7 % 256, 3 * i]);
const colorIndex = (x, y) => (x + 5 * y) % palette.length;
const rgb = (x, y) => palette[colorIndex(x, y)];
const rgba = (x, y) => [...rgb(x, y), 255];

function pngChunk(type, data) {
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length);
  chunk.write(type, 4, 'ascii');
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return chunk;
}

function encodeRgb(width, height, transparency) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const stride = 3 * width + 1;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) rows.set(rgb(x, y), stride * y + 3 * x + 1);
  }
  const chunks = [pngChunk('IHDR', header)];
  if (transparency) chunks.push(pngChunk('tRNS', Buffer.from(transparency.flatMap(sample => [0, sample]))));
  chunks.push(pngChunk('IDAT', deflateSync(rows)), pngChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), ...chunks]);
}

function importFixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '100x-readme-grid-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const art = path.join(dir, 'scripts', 'art');
  for (const file of ['scripts/art/index-frame.mjs', 'lib/image.mjs']) {
    const copy = path.join(dir, file);
    fs.mkdirSync(path.dirname(copy), { recursive: true });
    fs.copyFileSync(new URL(`../${file}`, import.meta.url), copy);
  }
  return {
    art,
    dir,
    run(png, ...frame) {
      fs.writeFileSync(path.join(dir, 'capture.png'), png);
      const result = spawnSync(process.execPath, [path.join(art, 'index-frame.mjs'), 'capture.png', ...frame], { cwd: dir, encoding: 'utf8' });
      assert.ifError(result.error);
      return result;
    },
  };
}

for (const [name, width, height, encode] of [
  ['friday', 320, 160, (width, height) => encodePng(width, height, rgba, { mixedFilters: true })],
  ['showrooms', 192, 152, (width, height) => encodePng(width, height, rgba)],
  ['night-shift', 240, 112, encodeRgb],
]) {
  test(`imports ${name} at native size with its original colors`, t => {
    const { art, run } = importFixture(t);
    const grid = `${name}.txt`;
    const file = path.join(art, grid);
    if (name !== 'night-shift') fs.writeFileSync(file, 'previous grid\n');
    const result = run(encode(width, height), ...(name === 'friday' ? [] : [name]));
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(fs.readdirSync(art).sort(), ['index-frame.mjs', grid].sort());
    const [legend, ...rows] = fs.readFileSync(file, 'utf8').split('\n');
    assert.equal(legend, palette.map(color => Buffer.from(color).toString('hex')).join(' '));
    assert.equal(rows.pop(), '', 'the grid ends with a newline');
    assert.equal(rows.length, height);
    for (const [y, row] of rows.entries()) {
      assert.equal(row, Array.from({ length: width }, (_, x) => alphabet[colorIndex(x, y)]).join(''));
    }
  });
}

test('rejects invalid captures and frame names without writing grids', t => {
  const { art, dir, run } = importFixture(t);
  const grid = path.join(art, 'night-shift.txt');
  fs.writeFileSync(grid, 'previous grid\n');
  const valid = encodeRgb(240, 112);
  const invalidSignature = Buffer.from(valid);
  invalidSignature[0] = 0;
  const damaged = Buffer.from(valid);
  damaged[damaged.length - 1] ^= 255;
  const transparent = encodePng(240, 112, (x, y) => [...rgb(x, y), x === 239 && y === 111 ? 128 : 255]);
  const tooManyColors = encodePng(240, 112, (x, y) => x === 239 && y === 111 ? [0, 0, 0, 255] : rgba(x, y));
  for (const [png, name, message] of [
    [invalidSignature, 'night-shift', /PNG signature/i],
    [damaged, 'night-shift', /damaged PNG data/i],
    [valid.subarray(0, -12), 'night-shift', /cut off/i],
    [transparent, 'night-shift', /opaque/i],
    [encodeRgb(240, 112, palette[0]), 'night-shift', /opaque/i],
    [tooManyColors, 'night-shift', /64 colors/i],
    [valid, 'showrooms', /192 by 152/i],
    [valid, '../escape', /unknown frame/i],
    [valid, 'constructor', /unknown frame/i],
  ]) {
    const result = run(png, name);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, message);
    assert.deepEqual(fs.readdirSync(art).sort(), ['index-frame.mjs', 'night-shift.txt']);
    assert.equal(fs.readFileSync(grid, 'utf8'), 'previous grid\n');
    assert.deepEqual(fs.readdirSync(path.join(dir, 'scripts')), ['art']);
  }
});

test('keeps linked grid destinations untouched', t => {
  const { art, dir, run } = importFixture(t);
  const target = path.join(dir, 'elsewhere.txt');
  fs.writeFileSync(target, 'untouched\n');
  const link = path.join(art, 'night-shift.txt');
  try {
    fs.symlinkSync(target, link, 'file');
  } catch (error) {
    if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
    t.skip('file symlinks are unavailable');
    return;
  }
  const result = run(encodeRgb(240, 112), 'night-shift');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /regular file/i);
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.equal(fs.readFileSync(target, 'utf8'), 'untouched\n');
});
