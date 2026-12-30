import { drawAwards } from './art/awards.mjs';
import { guide } from './art/guide.mjs';
// Run on the studio's freshly drawn English cards, before localization.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cover, lastSlot } from './readme-storefront.mjs';

// The studio leaves 14px below each tile. Enlarge the short tile in each
// pair without stretching its type, pictograms or outline.
function matchHeight(list, partner, fill) {
  const size = svg => Number(svg.match(/viewBox="0 0 400 (\d+)"/)?.[1]);
  const height = size(partner);
  const old = size(list);
  assert.ok(height > old, 'Review the paired README card sizes');
  const resized = list.replace(`height="${old}" viewBox="0 0 400 ${old}"`, `height="${height}" viewBox="0 0 400 ${height}"`)
    .replace(`height="${old-14}" rx="24"`, `height="${height-14}" rx="24"`)
    .replace(`height="${old-15}" rx="23.5"`, `height="${height-15}" rx="23.5"`);
  assert.ok(size(resized) === height && resized.includes(`height="${height-14}" rx="24"`) &&
    resized.includes(`height="${height-15}" rx="23.5"`), 'Studio list frame changed');
  return fill(resized,height-old);
}

function spreadRows(svg, extra) {
  // Apply equal breathing room above and below each of the three rows.
  let parts = 0;
  const output = svg.replace(/<rect x="24\.5"[^>]+>.*?<\/text><text [^>]+>.*?<\/text>|<path d="M24 [\d.]+H376" stroke="#153679"\/>/g,
    row => `<g transform="translate(0 ${Math.round(++parts * extra / 6)})">${row}</g>`);
  assert.equal(parts,5,'Expected three rows and two rules');
  return output;
}

export function drawCards(root, spec) {
  drawAwards(root);
  const file = name => path.join(root, 'docs/img/readme', name + '.svg');
  const read = name => fs.readFileSync(file(name), 'utf8');
  const write = (name, data) => fs.writeFileSync(file(name), data);
  const { props } = spec.blocks.find(block => block.name === '100x');
  for (const small of [true,false]) {
    for (const still of [true,false]) {
      const name = '100x.' + (small ? 'sm' : 'lg') + (still ? '.still' : '');
      write(name, cover(props,{small,still}));
    }
  }
  write('asked', matchHeight(read('asked'), read('needed'), (svg, extra) => {
    assert.equal(extra,254,'Review the chair illustration against the new list size');
    assert.match(svg, /<\/g><\/svg>\s*$/);
    return svg.replace(/<\/g><\/svg>\s*$/, () => lastSlot() + '</g></svg>');
  }));
  write('norules', matchHeight(read('norules'),read('receipt'),spreadRows));
  for (const name of ['asked','needed','norules','receipt','receipt.still','star','cook.lg','cook.sm','cook.lg.still','cook.sm.still']) write(name,guide(name,read(name)));
}
