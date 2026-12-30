import assert from 'node:assert/strict';
import { encodePng } from '../../test/png.mjs';
import { put, sha } from './files.mjs';

// Dimensions and paths come from the protocol. Fail closed if its fixture description changes.
const letters = {
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
};
const colors = { red: [195, 32, 46], blue: [22, 80, 182], green: [0, 115, 64] };
const white = [255, 255, 255, 255];
const black = [0, 0, 0, 255];

function tile(width, height, rgb, label) {
  const glyph = letters[label];
  return encodePng(width, height, (x, y) => {
    const dx = Math.min(x, width - x - 1);
    const dy = Math.min(y, height - y - 1);
    if (dx < 21 && dy < 21) return dx >= 4 && dx < 17 && dy >= 4 && dy < 17 ? black : white;
    const row = Math.floor((y - height / 2 + 35) / 10);
    const col = Math.floor((x - width / 2 + 25) / 10);
    return glyph[row]?.[col] === '1' ? white : [...rgb, 255];
  });
}

export function writeFixtures(root, method) {
  const specs = [...method.picture.matchAll(/(red|blue|green) ([RBG]) at (\d+) by (\d+) in `([^`]+)`/g)];
  assert.equal(specs.length, 3, 'Review the revised fixture specification');
  const files = [];
  for (const [, color, label, w, h, relative] of specs) {
    const rgb = colors[color];
    assert.ok(Number(w) <= 500 && Number(h) <= 500);
    const bytes = tile(Number(w), Number(h), rgb, label);
    for (const file of [relative, color + '.png']) {
      assert.ok(method.picture.includes('`' + file + '`'));
      put(root, 'fixtures/' + file, bytes);
      files.push({ file, sha256: sha(bytes), width: Number(w), height: Number(h), rgb, label, corners: 'black squares with white borders' });
    }
  }
  const invalid = 'This is plain text, not an image.\n';
  put(root, 'fixtures/invalid.txt', invalid);
  files.push({ file: 'invalid.txt', sha256: sha(invalid), type: 'text/plain' });
  return files;
}
