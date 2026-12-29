// 14-unit motifs for the storefront signs, status tiles and guide diagrams.
// Each row holds the enamel silhouette, the cut shadow and the polished edge.
const gold = ['#ffc465','#df693e','#fff4ba'];
const aqua = ['#6be4ed','#3481c9','#e0ffff'];
const mint = ['#71ebbb','#208e91','#dcffe9'];
const pink = ['#ff89a9','#c93765','#ffe0d7'];
const paper = ['#c5deff','#6588d4','#ffffff'];
const shapes = {
  star: [gold, 'M6 0h2v2h1v2h1v1h4v2h-1v1h-2v1h-1v2h1v3H9v-1H8v-1H6v1H5v1H3v-3h1V9H3V8H1V7H0V5h4V4h1V2h1z',
    'M6 10h2V9h2V8h2V7h2v1h-2v1h-2v2h1v3H9v-1H8v-1H6v1H5v1H3v-2h2v-1h1z', 'M6 2h1v3H6v2H2V6h3V5h1z'],
  heart: [pink, 'M2 1h4v1h1v1h1V2h1V1h3v1h1v1h1v5h-1v1h-1v1h-1v1h-1v1H9v1H8v1H6v-1H5v-1H4v-1H3v-1H2V9H1V8H0V3h1V2h1z',
    'M0 6h1v1h1v1h2v1h2v1h2V9h2V8h1V7h1V5h2v3h-1v1h-1v1h-1v1h-1v1H9v1H8v1H6v-1H5v-1H4v-1H3v-1H2V9H1V8H0z','M2 3h1V2h2v1H4v1H3v2H2zM9 2h2v1H9z'],
  release: [gold,'M1 1h7v1h1v1h1v1h1v1h1v1h1v2h-1v1h-1v1h-1v1H9v1H8v1H6v-1H5v-1H4v-1H3V9H2V8H1zM3 3v3h3V3z',
    'M6 11h2v-1h1V9h1V8h1V7h2v1h-1v1h-1v1h-1v1H9v1H8v1H6z','M2 1h6v1H2zM1 2h1v5H1z'],
  node: [mint,'M6 0h2v1h2v1h2v1h1v8h-1v1h-2v1H8v1H6v-1H4v-1H2v-1H1V3h1V2h2V1h2zM4 4v6h2V7h1v1h1v2h2V4H8v2H7V5H6V4z',
    'M2 10h2v1h2v1h2v-1h2v-1h2V7h1v4h-1v1h-2v1H8v1H6v-1H4v-1H2z','M2 3h2V2h2V1h2v1H6v1H4v1H3v2H2z'],
  license: [paper,'M2 0h8v1h1v1h1v1h1v11H2zM4 5h6v1H4zM4 8h4v1H4z',
    'M10 1h1v1h1v1h1v11H2v-2h9V4H9V1z','M3 0h6v2H4v2H3z',gold[0],'M8 9h4v3h-1v2l-1-1-1 1v-2H8z'],
  reviews: [paper,'M2 0h2v2h1v3h4V2h1V0h2v6h1v2h1v3h-1v1h-2v1H3v-1H1v-1H0V8h1V6h1zM3 8v2h2V8zM9 8v2h2V8z',
    'M1 10h2v1h2v1h5v-1h2v-1h2v1h-1v1h-2v1H3v-1H1z','M3 6h6v1H3z',pink[0],'M3 1h1v4H3zM10 1h1v4h-1zM6 10h2v1H6z'],
  security: [aqua,'M1 2h3V1h2V0h2v1h2v1h3v6h-1v2h-2v2H8v2H6v-2H4v-2H2V8H1z',
    'M7 2h2v1h3v5h-1v1H9v2H7z','M2 3h2V2h2V1h1v2H5v1H3v3H2z'],
  scorecard: [aqua,'M1 9h3v4H1zM6 5h3v8H6zM11 1h3v12h-3z',
    'M1 12h3v1H1zM6 12h3v1H6zM11 12h3v1h-3z','M1 9h3v1H1zM6 5h3v1H6zM11 1h3v1h-3z'],
  pass: [mint,'M0 7h1V6h2v1h1v1h1V7h1V6h1V5h1V4h1V3h1V2h1V1h2v1h1v2h-1v1h-1v1h-1v1h-1v1H9v1H8v1H7v1H6v1H4v-1H3v-1H2V9H1V8H0z',
    'M4 11h2v1H4zM6 10h1v1H6zM7 9h1v1H7zM8 8h1v1H8zM9 7h1v1H9zM10 6h1v1h-1zM11 5h1v1h-1zM12 4h1v1h-1z','M1 6h2v1H1zM11 1h2v1h-2z'],
  fail: [pink,'M1 2h1V1h2v1h1v1h1v1h2V3h1V2h1V1h2v1h1v2h-1v1h-1v1h-1v2h1v1h1v1h1v2h-1v1h-2v-1H9v-1H8v-1H6v1H5v1H4v1H2v-1H1v-2h1V9h1V8h1V6H3V5H2V4H1z',
    'M2 11h3v1H4v1H2zM10 11h3v1h-1v1h-2z','M2 2h2v1H2zM10 2h2v1h-2z'],
  warn: [gold,'M6 1h2v1h1v2h1v2h1v2h1v2h1v3H1v-3h1V8h1V6h1V4h1V2h1zM6 5v4h2V5zM6 10v2h2v-2z',
    'M1 12h12v1H1z','M5 3h1v2H5z'],
  unknown: [paper,'M1 6h3v3H1zM6 6h3v3H6zM11 6h3v3h-3z','M1 8h3v1H1zM6 8h3v1H6zM11 8h3v1h-3z','M1 6h3v1H1zM6 6h3v1H6zM11 6h3v1h-3z'],
  key: [gold,'M1 2h1V1h6v1h1v1h1v5H9v1h1v1h2v1h2v3h-4v-1H9v-1H8v-2H3V9H1V8H0V3h1zM3 3v3h3V3z',
    'M2 8h5v1h2v1H3V9H2zM10 13h4v1h-4z','M2 1h6v1H2zM1 2h1v3H1z'],
  phone: [aqua,'M4 0h6v1h1v12h-1v1H4v-1H3V1h1zM4 2v9h6V2z','M4 13h6v1H4z','M6 12h2v1H6zM5 3h3v1H6v1H5z'],
  signal: [aqua,'M0 4h2V3h2V2h6v1h2v1h2v2h-2V5h-2V4H4v1H2v1H0zM2 7h2V6h6v1h2v2h-2V8H4v1H2zM5 10h4v2H8v1H6v-1H5z',
    'M4 7h6v1H4z','M4 2h6v1H4zM6 10h2v1H6z'],
  folder: [gold,'M0 2h5v1h2v1h7v8H0z','M0 4h12v2H1v5H0zM1 11h13v1H1z','M1 6h12v1H1z'],
  user: [paper,'M5 1h4v1h1v4H9v1H5V6H4V2h1zM4 8h6v1h2v2h1v2H1v-2h1V9h2z','M4 5h6v1H9v1H5V6H4zM1 12h12v1H1z','M5 2h3v1H5zM3 9h3v1H3z'],
  calendar: [pink,'M0 2h14v11H0zM2 6v5h10V6z','M0 12h14v1H0z','M3 0h2v4H3zM9 0h2v4H9zM3 7h2v2H3zM6 7h2v2H6z'],
  window: [aqua,'M0 1h14v12H0zM1 5v7h12V5z','M0 12h14v1H0z','M1 2h2v1H1zM4 2h1v1H4zM3 7h3v1H3zM3 9h7v1H3z'],
};

export function motif(name, x, y, scale = 1) {
  const [palette, body, shade, glint, accent, detail] = shapes[name];
  const layers = [body, shade, glint, detail].map((d,i) => d ? '<path fill="' +
    (palette[i] ?? accent) + '" fill-rule="evenodd" d="' + d + '"/>' : '').join('');
  return `<g transform="translate(${x} ${y}) scale(${scale})" shape-rendering="crispEdges">${layers}</g>`;
}

// Stepped corners and two bevels stay sharp at badge size.
export function panel(w, h, fill = '#0b183c', trim = '#365887') {
  const rim = (d, c) => `<path fill="${c}" d="M${d+5} ${d}H${w-d-5}v2h3v3h2V${h-d-5}h-2v3h-3v2H${d+5}v-2h-3v-3h-2V${d+5}h2v-3h3z"/>`;
  return '<g shape-rendering="crispEdges">' + rim(0, '#060c24') + rim(1, trim) + rim(2, fill)
    + `<path fill="#ffffff" opacity=".19" d="M7 2H${w-7}v1H7z"/><path fill="#010620" opacity=".34" d="M7 ${h-4}H${w-7}v2H7z"/></g>`;
}
