// The header of the 100x README: two large buttons, then two rows of tiles.
// Every tile keeps its word at every size. A value panel has a colour only when it reports an outcome:
// green is good, amber needs a look, red is bad, grey is not known. Facts such as a licence stay navy.
import { motif, panel } from './enamel.mjs';

const tone = {
  pass: ['#3fdc97', '#04231a'],
  warn: ['#ffc94d', '#2a1a00'],
  fail: ['#ff6b7d', '#2b0209'],
  unknown: ['#a4b8db', '#0a1733'],
  fact: ['#081943', '#ffffff'],
};
// Four tiles and the gaps between them fit the 254 px GitHub leaves at 320 px, and the 294 px it leaves at 360 px.
const sizes = {
  xs: { tile: [59, 42], hero: [122, 44], label: 9.5, value: 13.5, text: 12.5 },
  sm: { tile: [69, 42], hero: [142, 46], label: 11, value: 14.5, text: 15 },
  lg: { tile: [156, 36], hero: [316, 54], label: 13.5, value: 13.5, text: 22 },
};
const labels = {
  release: 'Release', node: 'Node', license: 'License', stars: 'Stars', sponsors: 'Sponsors',
  reviews: 'Reviews', security: 'Security', scorecard: 'Scorecard',
};
export const tileKinds = Object.freeze(Object.keys(labels));
export const heroKinds = Object.freeze(['build', 'sponsor']);
const xml = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const safe = { node: /^[0-9xXv≥≤<>=+^~|.* -]{1,24}$/, other: /^[a-zA-Z0-9+. _-]{1,24}$/ };
const whole = value => {
  const text = String(value);
  return /^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+)$/.test(text) ? Number(text.replaceAll(',', '')) : null;
};
const svg = (w, h, title, extra, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${xml(title)}">
<title>${xml(extra ? title + ' · ' + extra : title)}</title>
${body}
</svg>`;
// What the panel says and how it is coloured. A reading nobody could get is a dash, never a pass.
function face(kind, value, state) {
  if (kind === 'security') {
    if (value != null && !/^[0-2]\/2$/.test(value)) throw new TypeError('Invalid check count');
    // A known failure survives a missing report. Success requires both readings.
    if (state === 'pass' && value !== '2/2') return ['—', 'unknown'];
    const outcome = Object.hasOwn({ pass: 1, warn: 1, fail: 1 }, state) ? state : 'unknown';
    return [{ pass: 'passed', warn: 'warn', fail: 'failed', unknown: '—' }[outcome], outcome];
  }
  if (value == null) return ['—', 'unknown'];
  if (kind === 'scorecard') {
    const score = /^(\d(?:\.\d)?|10)\/10$/.exec(value);
    if (!score) throw new TypeError('Invalid score');
    return [value, Number(score[1]) >= 7 ? 'pass' : Number(score[1]) >= 4 ? 'warn' : 'fail'];
  }
  if (['stars', 'sponsors', 'reviews'].includes(kind)) {
    if (kind === 'stars' && /^[1-9]\d{0,2}(?:\.\d)?[km]$/.test(value)) return [value, 'fact'];
    const number = whole(value);
    if (number === null) throw new TypeError('Invalid count');
    return [number > 999 ? short.format(number).toLowerCase() : String(number), 'fact'];
  }
  if (typeof value !== 'string' || !(safe[kind] ?? safe.other).test(value)) throw new TypeError('Invalid value for ' + kind);
  return [kind === 'node' ? value.replace('≥ ', '≥') : value, 'fact'];
}

export function renderTile(kind, value, { size = 'lg', status, detail, state } = {}) {
  if (!Object.hasOwn(labels, kind) || !Object.hasOwn(sizes, size)) throw new TypeError('Unknown tile or size');
  const s = sizes[size];
  const [w, h] = s.tile;
  const [text, outcome] = face(kind, value, state);
  const [fill, ink] = tone[outcome];
  const channel = kind === 'release' && typeof status === 'string' && /^[a-z]{1,6}$/.test(status) ? status : '';
  const label = labels[kind];
  const title = kind + ': ' + (value ?? 'unavailable');
  const extra = detail || channel;

  const symbol = { stars: 'star', sponsors: 'heart' }[kind] ?? kind;
  const wide = size === 'lg';
  const frame = panel(w, h);
  const x = wide ? 98 : 3, y = wide ? 3 : 18;
  const plate = `<path fill="${fill}" d="M${x} ${y}H${w-6}v2h3V${h-6}h-3v3H${x}z"/>`;
  const name = wide ? motif(symbol, 8, 11) + word(label, 60, 23, 13, '#edf6ff', 68)
    : word(label, w / 2, 14, s.label, '#cde4ff', w - 9);
  return svg(w, h, title, extra, frame + plate + name
    + word(text, wide ? 125 : w / 2, wide ? 23 : 34, s.value, ink, wide ? 50 : w - 9));
}

function word(text, x, y, size, fill, max) {
  const width = Math.min(max, text.length * size * .62);
  return `<text x="${x}" y="${y}" font-family="ui-monospace,Consolas,monospace" font-size="${size}" font-weight="700" text-anchor="middle" fill="${fill}" textLength="${width.toFixed(2)}" lengthAdjust="spacingAndGlyphs">${xml(text)}</text>`;
}

const builds = { passing: ['pass', 'Build passing'], failing: ['fail', 'Build failing'], pending: ['warn', 'Build running'], running: ['warn', 'Build running'] };

export function renderHero(kind, value, { size = 'lg' } = {}) {
  if (!heroKinds.includes(kind) || !Object.hasOwn(sizes, size)) throw new TypeError('Unknown button or size');
  const s = sizes[size];
  const [w, h] = s.hero;
  let outcome, text, fill, title, note = '';
  if (kind === 'build') {
    [outcome, text] = Object.hasOwn(builds, value ?? '') ? builds[value] : ['unknown', 'Build unknown'];
    [fill] = tone[outcome];
    title = 'build: ' + (value ?? 'unavailable');
  } else {
    const number = value == null ? null : whole(value);
    if (value != null && number === null) throw new TypeError('Invalid count');
    fill = '#ff96c1';
    text = 'Sponsor 100x';
    title = 'sponsors: ' + (number ?? 'unavailable');
    if (size === 'lg' && number) note = '(' + short.format(number).toLowerCase() + ' so far)';
  }

  const large = size === 'lg';
  const scale = large ? 2 : 1;
  const start = large ? 53 : 26;
  const end = w - (large ? 14 : 6);
  const gap = large && note ? 88 : 0;
  const center = (start + end - gap) / 2;
  const y = Math.round(h / 2 + s.text * .35);
  const badge = motif(kind === 'sponsor' ? 'heart' : outcome, large ? 15 : 8, h / 2 - 7 * scale, scale);
  return svg(w, h, title, '', panel(w, h, '#10234b', fill) + badge +
    word(text, center, y, s.text, fill, end - start - gap) +
    (note ? word(note, end - 40, y - 2, 13, '#ffd0da', 80) : ''));
}
