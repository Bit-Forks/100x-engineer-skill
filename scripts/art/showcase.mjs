// Static invitations. Keep labels as text so the same drawings can be
// lettered in every language and read without an embedded Latin font.
import { motif, panel } from './enamel.mjs';
import { showrooms } from './pixels.mjs';

function svg(w, h, title, alt, content) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" role="img" aria-labelledby="t d"><!--github-readmes--><title id="t">${title}</title><desc id="d">${alt}</desc>${content}</svg>\n`;
}
const label = (x, y, size, text, color = '#fff5db') =>
  `<text x="${x}" y="${y}" font-family="system-ui,sans-serif" font-size="${size}" font-weight="700" text-anchor="middle" fill="${color}">${text}</text>`;

function marquee(small) {
  const width = small ? 420 : 840;
  const bulb = small ? 42 : 62;
  const rail = width - 18;
  // Two runs of bulbs sit inside the stepped gold return of the sign.
  const frame = `<defs><linearGradient id="glass" x2="0" y2="1"><stop stop-color="#292553"/><stop offset="1" stop-color="#0a1435"/></linearGradient></defs>`
    + panel(width, 80, 'url(#glass)', '#b65e74')
    + `<g shape-rendering="crispEdges"><path stroke="#672e50" stroke-width="4" d="M18 8H${rail}M18 72H${rail}"/>`
    + `<path stroke="#ffa37a" stroke-dasharray="4 16" stroke-width="3" d="M18 8H${rail}M18 72H${rail}"/>`
    + `<path stroke="#ffe2a8" stroke-dasharray="4 36" stroke-width="3" d="M18 8H${rail}M18 72H${rail}"/>`
    + `<path fill="#ffd89a" d="M12 19h2v5h5v2h-5v5h-2v-5H7v-2h5zM${bulb+22} 50h3v3h-3zM${bulb+26} 23h3v3h-3z"/>`
    + `<g transform="translate(${width-38} 27)"><path fill="#ce5a66" d="M0 12h10V3h4v3h3v3h3v3h4v6h-4v3h-3v3h-3v3h-4v-9H0z"/>`
    + '<path fill="#ffcd86" d="M0 9h10V0h4v3h3v3h3v3h4v6h-4v3h-3v3h-3v3h-4v-9H0z"/><path fill="#fff5c3" d="M0 9h12v2H0zM10 0h4v3h-4z"/></g></g>';
  const lettering = small
    ? label(220, 32, 17, 'Sponsors', '#ffacca') + label(220, 58, 22, '[your banner here]')
    : label(219, 48, 23, 'Sponsors', '#ffacca')
      + '<path stroke="#9e5572" stroke-width="3" stroke-dasharray="4 5" d="M342 20V60"/>'
      + label(554, 48, 25, '[your banner here]');
  return svg(width, 80, 'Sponsors', 'Sponsors · [your banner here]',
    frame + motif('heart', bulb - 21, 19, 3) + lettering);
}

function example(first) {
  const number = first ? '01' : '02';
  const color = first ? '#ff989a' : '#80e7fa';
  const ink = first ? '#532341' : '#123765';
  // Number plate with a matching row of speaker vents.
  const drawing = panel(400, 200) + '<g transform="translate(8 8) scale(2)">' + showrooms(0, first ? 0 : 80, 192, 72) + '</g>'
    + `<g shape-rendering="crispEdges"><path fill="${ink}" d="M8 152h384v3H8zM14 164h42v26H14z"/>`
    + `<path fill="${color}" d="M14 162h42v25H14zM8 152h384v1H8z"/>`
    + `<path stroke="#365887" stroke-width="12" stroke-dasharray="2 3" d="M358 175h26"/></g>`
    + label(35, 181, 18, number, '#081534') + label(206, 182, 21, '[coming soon]', '#e0edff');
  // GitHub wraps these inline pictures without a gutter on narrow screens.
  return svg(400, 212, number + ' · [coming soon]', number + ' · [coming soon]', drawing);
}

export function drawShowcase(write) {
  write('sponsor.lg', marquee(false));
  write('sponsor.sm', marquee(true));
  write('arcade', example(true));
  write('desk', example(false));
}
