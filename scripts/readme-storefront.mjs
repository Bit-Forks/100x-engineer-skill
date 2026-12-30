// A street at closing time. The studio owns the mark and wordmark. This
// repository owns the setting, the chair and the two responsive compositions.
import { pixels, storefront } from './art/pixels.mjs';
import { sign } from './art/sign.mjs';
import { Scene, esc } from '../../github-readmes-system/src/engine/scene.mjs';
import { lettering } from '../../github-readmes-system/src/studio/waterfront.mjs';
import { studioMark } from '../../github-readmes-system/src/studio/marks.mjs';

const path = (fill, d) => `<path fill="${fill}" d="${d}"/>`;
const rect = (x, y, w, h) => `M${x} ${y}h${w}v${h}h-${w}z`;
const box = (fill, x, y, w, h) => path(fill, rect(x, y, w, h));
const move = (x, y, art, scale = 1) => `<g transform="translate(${x} ${y}) scale(${scale})">${art}</g>`;
const motion = `@media(prefers-reduced-motion:no-preference){
.pole{animation:roll 2.4s steps(12,end) infinite}
.blink{animation:blink 7.2s steps(1,end) infinite}
.water{animation:ripples 4.8s steps(5,end) infinite}
.star{animation:sparkle 4.8s steps(4,end) infinite}
@keyframes roll{to{transform:translateY(12px)}}
@keyframes blink{0%,74%,78%,100%{opacity:0}75%,77%{opacity:1}}
@keyframes ripples{0%,100%{transform:translateX(-1px);opacity:.28}55%{transform:translateX(2px);opacity:.9}}
@keyframes sparkle{0%,76%,100%{opacity:.35}90%{opacity:1}}
}`;

function streetscape(sc) {
  const veil = sc.lg(0,0,545,0,[[0,'#050e32'],[.80,'#050e32'],[1,'#050e32',0]]);
  const stripes = Array.from({length: 5}, (_, i) => {
    const y = 52 + i * 12;
    return path('#ff5465', 'M168 ' + y + 'l8-8v4l-8 8z') + path('#247ab3', 'M168 ' + (y+6) + 'l8-8v4l-8 8z');
  }).join('');
  return '<g transform="translate(200 -10) scale(2)" shape-rendering="crispEdges">'
    + move(116,5,storefront(116,5,204,150)) + sign()
    + '<defs><clipPath id="glass"><rect x="168" y="70" width="8" height="26"/></clipPath></defs>'
    + '<g clip-path="url(#glass)">' + box('#def9ff',168,70,8,26)
    + '<g class="pole">' + stripes + '</g>' + box('#c6ffff',169,70,1,26) + '</g>'
    + '<g class="blink" opacity="0">' + box('#040821',156,113,8,2) + '</g>'
    + '<g class="water" opacity=".65">' + path('#a6f8ff','M165 139h8v1h-8zM174 146h4v1h-4zM289 144h7v1h-7z')
    + path('#ffbc74','M207 142h7v1h-7zM224 149h9v1h-9zM250 145h8v1h-8z') + '</g></g>'
    + box(veil,0,0,545,300)
    + '<g class="star">' + path('#78d7ff','M20 88h4v4h-4zM371 40h3v3h-3zM154 18h3v3h-3zM409 71h4v4h-4zM376 153h4v4h-4zM27 237h3v3h-3z') + '</g>';
}

export const description = 'A lit barbershop and the Guy Fawkes mask on a city street at night';

function caption(label, x, y, size, attributes = '') {
  return `<text x="${x}" y="${y}" font-size="${size}" ${attributes}>${esc(label)}</text>`;
}


export function cover(props, { small, still }) {
  const sc = new Scene({look:{motion:{}}});
  const height = small ? 440 : 300;
  const { headline, credit } = props.tagline;
  const brand = studioMark('studio');
  const streetScene = streetscape(sc);
  const signature = move(44,small ? 35 : 26,brand.svg,small ? 3 : 2)
    + caption('DEAD INTERNET STUDIOS',small ? 78 : 70,small ? 55 : 39,small ? 24 : 14,
      'font-family="ui-monospace,monospace" font-weight="600" letter-spacing="2" fill="#a2ccff"')
    + lettering(sc,44,small ? 86 : 64,small ? 5.2 : 4.6)
    + caption('ENGINEER SKILL',45,small ? 222 : 179,small ? 27 : 18,
      `font-family="ui-monospace,monospace" font-weight="700" letter-spacing="${small ? 7.7 : 10.5}" fill="#65e5ff"`);
  const x = small ? 420 : 43;
  const anchor = small ? 'text-anchor="middle"' : 'text-anchor="start"';
  const lines = caption(headline,x,small ? 347 : 221,small ? 46 : 27, `${anchor} font-weight="750" fill="#fff" letter-spacing="-.5"`)
    + caption(credit,x,small ? 401 : 253,small ? 33 : 17, `${anchor} font-weight="500" fill="#cfe4ff"`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${small ? 420 : 840}" height="${small ? height/2 : height}" viewBox="0 0 840 ${height}" fill="none" role="img" aria-labelledby="t d"><!--github-readmes-->
<title id="t">${esc(props.name)}</title><desc id="d">${esc([props.name,headline,credit,description].join(' · '))}</desc>
<defs><clipPath id="frame"><rect width="840" height="${height}" rx="24"/></clipPath>${sc.defs.join('')}</defs>
${still ? '' : '<style>' + motion + '</style>'}
<g clip-path="url(#frame)">${box('#040f2c',0,0,840,height)}
<g shape-rendering="crispEdges">${streetScene}</g>
${signature}
<g font-family="system-ui,sans-serif">${lines}</g></g>
<rect x="1" y="1" width="838" height="${height-2}" rx="23" stroke="#3965a7" stroke-width="2"/></svg>`;
}

// Two tickets for the same time converge on one chair. All the explanation
// stays in the surrounding text and the adjacent checklist.
export function lastSlot() {
  const sc = new Scene({look:{motion:{}}});
  const light = sc.rg(200,302,176,144,[[0,'#2d62bc',.9],[1,'#05236e',0]]);
  const ticket = (color) => path(color,'M6 0h116v4h6v18h-6v10h6v18h-6v4H6v-4H0V32h6V22H0V4h6z')
    + path('#0d2451','M16 12h16v6H16zM12 20h24v4H12zM12 26h24v4H12zM12 32h24v4H12zM16 38h16v4H16z')
    + '<path d="M44 4v46" stroke="#102d62" stroke-width="2" stroke-dasharray="4 4"/>'
    + caption('17:00',54,34,20,'fill="#0b1c48" font-family="monospace" font-weight="800"');
  return `<defs>${sc.defs.join('')}</defs>`
    + box(light,0,154,400,266)
    + '<g shape-rendering="crispEdges">'
    + path('#10255b', 'M54 382h292v4H54zm18 8h256v4H72zm44 8h168v4H116z')
    + '<path d="M88 228v84h50m174-84v84h-50" stroke="#87c7fb" stroke-width="3" stroke-dasharray="6 6"/>'
    + move(24,178,ticket('#87dcff')) + move(248,178,ticket('#ffcb88'))
    + path('#101638','M114 234h172v6h12v152h-10v6H112v-6h-10V240h12z') + box('#be6345',106,240,188,152) + box('#ffcc86',106,240,188,4) + box('#6e3551',106,388,188,4)
    + move(110,244,pixels(200,78,60,48),3) + '</g>';
}
