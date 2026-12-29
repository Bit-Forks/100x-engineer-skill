import fs from 'node:fs';
import path from 'node:path';
import { motif, panel } from './enamel.mjs';
import { renderTile } from './tiles.mjs';

const releaseChannel = 'beta';
const width = 250;
const height = 55;
const title = 'GitHub Trending · #1 Repository Of The Day · Trendshift';

const laurel = `<path fill="#956341" d="M12 25h2v6h2v4h3v3h4v2h5v2h-6v-2h-4v-3h-3v-4h-3z"/>
<path fill="#d89a57" d="M9 24h2v2h2v3h1v3h-2v-2h-2v-3H9zM8 32h3v1h3v2h2v2h-4v-1h-2v-2H8zM13 38h4v1h3v2h3v2h-5v-1h-3v-2h-2zM16 28h2v2h1v5h-2v-2h-1zM20 33h2v2h1v4h-2v-2h-1z"/>
<path fill="#ffc465" d="M9 24h2v3H9zM8 32h3v1H8zM13 38h4v1h-4zM16 28h2v2h-2zM20 33h2v2h-2z"/>`;

const trophy = `<path fill="#956341" d="M25 14H17v2h-1v6h2v3h2v2h5v-3h-4v-2h-2v-5h6zM49 14h8v2h1v6h-2v3h-2v2h-5v-3h4v-2h2v-5h-6z"/>
<path fill="#ffc465" d="M17 15h8v2h-6v5h-2zM49 15h8v7h-2v-5h-6z"/>
<path fill="#df693e" d="M23 11h28v6h-2v8h-2v3h-3v3h-4v7h3v2h4v5H27v-5h4v-2h3v-7h-4v-2h-3v-4h-2v-8h-2z"/>
<path fill="#ffc465" d="M23 11h28v4h-4v9h-2v3h-3v2H31v-2h-3v-4h-2v-8h-3zM34 30h4v8h-4zM28 40h16v3H28z"/>
<path fill="#fff4ba" d="M25 11h23v2H25zM28 15h2v7h-2zM30 22h2v3h-2zM32 25h4v2h-4zM30 40h9v1h-9z"/>
<path fill="#df693e" d="M36 16h2v3h3v2h-2v3h-2v-1h-2v1h-2v-3h-2v-2h4v-1h1z"/>
<path fill="#fff4ba" d="M35 17h1v2h-1zM33 19h2v1h-2z"/>`;

// Rasterize this SVG at 250 × 55 and encode losslessly to refresh the bundled WebP master.
export function renderTrendshift() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${title}">
<title>${title}</title>
${panel(width, height, '#0b183c', '#365887')}
<g shape-rendering="crispEdges">
<path fill="#29446e" d="M68 8h1v39h-1z"/><path fill="#09132c" d="M69 8h1v39h-1z"/>
${laurel}<g transform="translate(74 0) scale(-1 1)">${laurel}</g>
${trophy}
<path fill="#ffc465" d="M13 8h1v2h2v1h-2v2h-1v-2h-2v-1h2zM58 6h1v2h2v1h-2v2h-1V9h-2V8h2z"/>
<path fill="#956341" d="M8 19h1v1H8zM64 17h2v2h-2zM16 45h1v1h-1zM57 44h1v1h-1z"/>
</g>
<text x="78" y="16" fill="#b9d7fb" font-family="ui-monospace,Consolas,monospace" font-size="9" font-weight="700" letter-spacing="1">GITHUB TRENDING</text>
<text x="77" y="32" fill="#fff6dc" font-family="system-ui,sans-serif" font-size="14" font-weight="800" textLength="162" lengthAdjust="spacingAndGlyphs"><tspan fill="#ffc465">#1</tspan> Repository Of The Day</text>
<text x="78" y="46" fill="#b9d7fb" font-family="system-ui,sans-serif" font-size="10" font-weight="650">Trendshift</text>
</svg>\n`;
}

function renderStatus() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="156" height="36" viewBox="0 0 156 36" role="img" aria-label="status: ${releaseChannel}">
<title>status: ${releaseChannel}</title>
${panel(156, 36)}${motif('release', 8, 11)}
<path fill="#081943" d="M98 3H150v2h3v25h-3v3H98z"/>
<g font-family="ui-monospace,Consolas,monospace" font-size="13" font-weight="700" text-anchor="middle" fill="#edf6ff">
<text x="60" y="23">Status</text>
<text x="125" y="23">${releaseChannel}</text>
</g>
</svg>`;
}

export function drawAwards(root) {
  const { version, engines, license } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const directory = path.join(root, 'docs/img/badges');
  fs.mkdirSync(directory, { recursive: true });
  const tiles = {
    release: renderTile('release', version, { status: releaseChannel }),
    node: renderTile('node', engines.node.replace(/^>=\s*/, '≥ ')),
    license: renderTile('license', license),
    status: renderStatus(),
  };
  for (const [kind, svg] of Object.entries(tiles)) {
    const marked = svg.replace('>\n', '><!--github-readmes-->\n');
    fs.writeFileSync(path.join(directory, kind + '.svg'), marked + '\n');
  }
  fs.copyFileSync(new URL('./trendshift.webp', import.meta.url), path.join(directory, 'trendshift.webp'));
}
