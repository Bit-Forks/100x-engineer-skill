// Convert a native-size Pixelcore shot into a small, lossless palette and grid.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { decodePng } from '../../lib/image.mjs';

const frames = new Map([
  ['friday', [320, 160]],
  ['showrooms', [192, 152]],
  ['night-shift', [240, 112]],
]);
const [input, name = 'friday'] = process.argv.slice(2);
const expected = frames.get(name);
assert.ok(expected, `Unknown frame ${JSON.stringify(name)}. Choose ${[...frames.keys()].join(', ')}.`);
assert.ok(input, 'Pass a native-size PNG file to index-frame.mjs');

const png = fs.readFileSync(input);
assert.ok(png.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')), 'Expected a valid PNG signature');
const { width, height, channels, pixels, problem } = decodePng(png);
assert.ok(pixels && (channels === 3 || channels === 4), problem ?? 'Expected an 8-bit RGB or RGBA PNG frame');
assert.deepEqual([width, height], expected, `Expected ${name} at ${expected[0]} by ${expected[1]} pixels`);

const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const transparent = channels === 3 ? rgbTransparencyKey(png) : undefined;
const colors = new Map();
const rows = [];
for (let y = 0; y < height; y++) {
  let row = '';
  for (let x = 0; x < width; x++) {
    const offset = channels * (y * width + x);
    const color = pixels.toString('hex', offset, offset + 3);
    assert.ok(channels === 3 ? color !== transparent : pixels[offset + 3] === 255, 'Expected an opaque PNG frame');
    if (!colors.has(color)) colors.set(color, colors.size);
    assert.ok(colors.size <= alphabet.length, `Expected at most ${alphabet.length} colors`);
    row += alphabet[colors.get(color)];
  }
  rows.push(row);
}

const output = new URL(`${name}.txt`, import.meta.url);
const existing = fs.lstatSync(output, { throwIfNoEntry: false });
assert.ok(!existing || existing.isFile(), 'Frame output must be a regular file');
const staging = fs.mkdtempSync(new URL('.index-frame-', import.meta.url));
try {
  const staged = path.join(staging, 'grid.txt');
  fs.writeFileSync(staged, [[...colors.keys()].join(' '), ...rows, ''].join('\n'));
  fs.renameSync(staged, output);
} finally {
  fs.rmSync(staging, { recursive: true, force: true });
}

// The shared decoder leaves the transparency key out of the RGB pixel buffer.
function rgbTransparencyKey(png) {
  for (let offset = 8; offset + 12 <= png.length;) {
    const size = png.readUInt32BE(offset);
    const kind = png.toString('latin1', offset + 4, offset + 8);
    if (kind === 'IEND') break;
    if (kind === 'tRNS') {
      assert.equal(size, 6, 'PNG has damaged transparency data');
      const samples = [8, 10, 12].map(start => png.readUInt16BE(offset + start));
      assert.ok(samples.every(value => value <= 255), 'PNG has damaged transparency data');
      return Buffer.from(samples).toString('hex');
    }
    offset += size + 12;
  }
}
