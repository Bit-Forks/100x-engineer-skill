// Build the SVG masters. Raster export and baseline approval are separate steps.
import fs from 'node:fs';
import { Scene, esc } from '../../../github-readmes-system/src/engine/scene.mjs';
import { lettering } from '../../../github-readmes-system/src/studio/waterfront.mjs';
import { pixels } from './pixels.mjs';
import { sign } from './sign.mjs';

const intro = JSON.parse(fs.readFileSync(new URL('../../docs/readme/readme.spec.json', import.meta.url))).blocks[1].markdown;
const clients = intro.split('\n').find(line => line.startsWith('Claude Code ·')).split('<br>')[0];

function draw(w, h) {
  const square = w === h;
  const sc = new Scene({look: {motion: {}}});
  const base = h / w * 1280;
  const text = (label, x, y, size, fill, weight = 750, spacing = -2, family = 'system-ui,sans-serif', anchor = 'start') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${family}" font-size="${size}" font-weight="${weight}" letter-spacing="${spacing}" fill="${fill}">${esc(label)}</text>`;
  const mark = lettering(sc, square ? 306 : 74, square ? 68 : 74, square ? 5 : 3.85);
  const title = text('ENGINEER SKILL', square ? 662 : 352, square ? 132 : 121, square ? 32 : 23, '#84eafa', 700, square ? 4.2 : 3.2, 'ui-monospace,monospace');
  const copy = square ?
    text('One finished product', 640, 332, 102, '#fcfcff', 820, -2.1, 'system-ui,sans-serif', 'middle') +
    text('beats 100 demos', 640, 453, 106, '#7ae8ff', 820, -2.1, 'system-ui,sans-serif', 'middle') +
    text(clients, 640, 555, 42, '#c7deff', 540, .2, 'system-ui,sans-serif', 'middle') :
    text('One finished', 72, 266, 82, '#fff', 800, -1.7) +
    text('product beats', 72, 355, 82, '#fff', 800, -1.7) +
    text('100 demos', 72, 449, 91, '#7ae8ff', 820, -1.7) +
    text(clients, 76, 553, 31, '#c7deff', 570, .2);
  const fade = square
    ? sc.lg(0, 569, 0, 690, [[0, '#060f32'], [1, '#060f32', 0]])
    : sc.lg(0, 0, 680, 0, [[0, '#040d2e'], [.58, '#040d2e', .97], [.80, '#040d2e', .84], [1, '#040d2e', 0]]);
  const side = square ? '<g transform="translate(640 0) scale(-1 1)"><g transform="translate(180 0)">' + pixels(0, 0, 140, 160) + '</g></g>' : '';
  const position = square ? 'translate(-541 582) scale(4.9)' : 'scale(4 ' + base / 160 + ')';
  const stars = square ? '<path fill="#85ceff" d="M92 138h5v5h-5zM229 65h3v3h-3zM1061 181h5v5h-5zM1204 478h4v4h-4zM167 432h3v3h-3zM899 26h3v3h-3z"/>' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1280 ${base}" role="img"><title>100x Engineer Skill · One finished product beats 100 demos</title>
<defs>${sc.defs.join('')}</defs><rect width="1280" height="${base}" fill="#060f32"/>
<g transform="${position}">${pixels(0,0,320,160)}${side}${sign()}</g>
<rect width="1280" height="${base}" fill="${fade}"/>${stars}${mark}${title}${copy}</svg>\n`;
}

fs.mkdirSync(new URL('../../docs/img/share/', import.meta.url), { recursive: true });
for (const [w,h] of [[1280,640],[1200,630],[1080,1080]]) {
  fs.writeFileSync(new URL('../../docs/img/share/100x-' + w + 'x' + h + '.svg', import.meta.url), draw(w,h));
}
