// Share only the author's title and check labels, fixed observations and the
// captured previews. Never load a path from a matrix or embed page markup.
export const escape = (text) => String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const MAX_INLINE = 24 * 1024 * 1024;

export function journeyImages(compact) {
  const images = new Map();
  let total = 0;
  return {
    async add(name, bytes) {
      if (total >= MAX_INLINE || bytes.length > MAX_INLINE) return;
      const png = `data:image/png;base64,${bytes.toString('base64')}`;
      // Tiny UI screenshots are often smaller in the original PNG format. A
      // preview encoder failure never loses the measurement or the full PNG.
      const preview = bytes.length > 96000 ? await compact(png).catch(() => null) : null;
      const image = preview && /^data:image\/webp;base64,[a-zA-Z0-9+/]+=*$/.test(preview) && preview.length < png.length ? preview : png;
      if (total + image.length > MAX_INLINE) return;
      images.set(name, image);
      total += image.length;
    },
    get: (name) => images.get(name),
  };
}

const css = `
:root{color-scheme:light;--ink:#131813;--paper:#f8f5ed;--ok:#006958;--bad:#9b2e19;--muted:#534e43}
*{box-sizing:border-box}
body{margin:0 auto;padding:clamp(16px,3vw,42px);max-width:1220px;color:var(--ink);background:var(--paper);font:18px/1.36 Georgia,serif;overflow-wrap:anywhere}
header,footer,figcaption{font:600 .88rem/1.45 ui-monospace,Menlo,Consolas,monospace}
header,.intro,figcaption{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
header{letter-spacing:.13em;text-transform:uppercase;padding-bottom:10px;border-bottom:2px solid}
h1,h2,p,figure{margin:0;min-width:0}
h1{font-size:clamp(2.6rem,7.6vw,5.9rem);line-height:.96;letter-spacing:-.055em;max-width:12ch;text-wrap:balance}
h2{font-size:clamp(1.55rem,3.8vw,2.7rem);line-height:1.04;letter-spacing:-.03em}
.intro{gap:20px;padding:24px 0 30px;border-bottom:2px solid}
.intro h1{flex:1 1 50%}
.summary{font-size:clamp(1rem,1.9vw,1.4rem)}
.summary strong{display:block;font-size:1.33em;letter-spacing:-.02em}
.good,.passed{color:var(--ok)}
.bad,.failed{color:var(--bad)}
.unreached,.note{color:var(--muted)}
header b{text-transform:none}
a{color:inherit;text-underline-offset:.16em}
.jump{display:block;width:fit-content;padding:10px 0;font:600 1rem/1.5 ui-sans-serif,system-ui,sans-serif}
details{font:1rem/1.45 ui-sans-serif,system-ui,sans-serif}
summary{cursor:pointer;padding:12px 0;text-decoration:underline;text-underline-offset:.18em}
details ul{margin:.4em 0;padding-left:1.5em}
.zoom{display:block;position:relative;cursor:zoom-in}
.zoom input{position:absolute;width:1px;height:1px;opacity:0}
.window{display:block;overflow:auto;max-height:75vh}
.zoom input:focus-visible+.window,a:focus-visible{outline:3px solid var(--ok);outline-offset:3px}
.zoom input:checked+.window{cursor:zoom-out;overscroll-behavior:contain}
section{border-top:2px solid;margin-top:clamp(18px,2.5vw,36px);padding-top:18px}
.heading{display:flex;align-items:flex-start;gap:clamp(14px,3.5vw,42px);margin-bottom:20px}
.number{flex:none;white-space:nowrap;font-size:clamp(2.5rem,5.8vw,4.25rem);font-weight:bold;line-height:.97;letter-spacing:-.06em}
.heading div{min-width:0}
h2{scroll-margin-block-start:24px}
.heading p{margin-top:5px;font-size:clamp(1rem,2vw,1.42rem)}
.pair{display:grid;grid-template-columns:minmax(0,2.9fr) minmax(0,1fr);align-items:start;gap:clamp(15px,3.4vw,36px)}
.shots{display:grid;gap:22px;grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr))}
figure{break-inside:avoid}
figcaption{padding:0 2px 9px;letter-spacing:.01em}
figcaption p.note{font:400 1rem/1.35 Georgia,serif;letter-spacing:0;flex-basis:100%;margin:0}
img{display:block;width:100%;height:auto;max-height:75vh;object-fit:contain;object-position:top left}
.portrait img{max-width:340px}
@media screen{.zoom input:checked+.window img{min-width:100%;width:var(--wide);max-width:none;max-height:none}}
.note{font-size:1rem;margin:0 0 8px}
footer{padding-top:14px;border-top:2px solid;margin-top:36px;font-weight:400}
footer p+p{margin-top:8px}
@media(max-width:700px){.pair{grid-template-columns:minmax(0,1fr)}.portrait img{margin:auto;max-width:255px}.intro{padding:19px 0;gap:15px}.intro h1{flex-basis:100%}header{letter-spacing:.08em}figcaption{gap:6px}.heading{margin-bottom:14px}section{padding-top:15px}}
@media print{body{padding:0;background:#fff}section{break-inside:avoid}.pair{grid-template-columns:2.9fr 1fr}.intro{padding:14px 0}img{max-height:45vh}h1{font-size:36pt}h2{font-size:22pt}}
`;

const statusWords = { passed: '✓ Passed', failed: 'Failed', unreached: 'Not reached' };
const number = (value) => String(value).padStart(2, '0');

export function observation({ precededBy = [], detail }) {
  const facts = [];
  for (const action of precededBy) {
    if (action === 'reload') facts.push('Reloaded the page');
    if (action === 'restore') facts.push('Sent the checked JSON to the file chooser');
  }
  if (detail) facts.push(detail);
  return facts.join(' · ');
}

export function frame(view, index, note, images, phase = '') {
  const check = view.checks[index];
  const state = view.states[check.state];
  const image = images.get(state?.shot);
  const size = `${view.width} × ${view.height}`;
  const caption = phase || size + (view.dpr !== 1 ? ` @${view.dpr}×` : '');
  const context = phase ? `${phase} · ${size} @${view.dpr}×` : size;
  const detail = note ? `<p class="note">${escape(note)}</p>` : '';
  // The failed action is already labelled above the picture. Call out any
  // separate issues, such as a browser error or a clipped label.
  const count = (state?.counts.broken ?? 0) - (state?.findings?.some(f => f.check === 'stepFailed') ? 1 : 0);
  const issue = count ? `<p class="bad note">${count} broken at this step</p>` : '';
  const picture = image ? `<label class="zoom" style="--wide:${Math.max(view.width, 600)}px"><input aria-label="Enlarge ${context} picture for check ${index + 1}" type="checkbox">
<span class="window"><img alt="Browser at ${context} for check ${index + 1}" src="${image}"></span></label>`
    : `<p class="note">${state?.shot ? 'Picture omitted to keep the report small. See the local matrix.' : 'No picture for this check.'}</p>`;
  return `<figure class="${view.height > view.width ? 'portrait' : 'wide'}">
<figcaption><span>${caption}</span><span class="${check.status}">${statusWords[check.status]}</span>${detail}${issue}</figcaption>
${picture}</figure>`;
}

function section(check, index, views, images) {
  const results = views.map((view) => view.checks[index]);
  const allPassed = results.every((result) => result.status === 'passed');
  const notes = results.map(observation);
  const shared = notes[0] && notes.every(note => note === notes[0]);
  const blurb = shared ? `<p>${escape(notes[0])}</p>` : '';
  const pair = views.length === 2 && views[0].width > views[0].height && views[1].height > views[1].width;
  const tone = allPassed ? 'good' : results.some((result) => result.status === 'failed') ? 'bad' : 'unreached';
  return `<section aria-labelledby="check-${index}"><div class="heading"><span class="number ${tone}">${number(index + 1)}</span>
<div><h2 id="check-${index}" dir="auto">${escape(check.label)}</h2>${blurb}</div></div>
<div class="${pair ? 'pair' : 'shots'}">${views.map((view, i) => frame(view, index, shared ? '' : notes[i], images)).join('\n')}</div></section>`;
}

const categories = {
  tinyTap: 'Small touch targets', tinyText: 'Small text', blank: 'Blank page', canvas: 'Canvas resolution',
  brokenImage: 'Missing image', offscreen: 'Content off the screen', overflowX: 'Horizontal overflow',
  overlap: 'Overlapping controls', spill: 'Content outside its box', truncated: 'Clipped text', stackedText: 'Letters stacked on separate lines',
  safeArea: 'Screen edge padding', unreachable: 'Unreachable controls', viewportMeta: 'Mobile viewport',
  zoomBlocked: 'Zoom disabled', zoomedOut: 'Page zoomed out', notExamined: 'Elements left unchecked',
  stepFailed: 'Missed steps', console: 'Browser errors', navigation: 'Could not open the page', viewportFailed: 'Screen check interrupted',
};

function breakdown(summary) {
  const items = Object.entries(summary.byCheck).flatMap(([key, count]) => {
    const [severity, check] = key.split(':');
    if (severity !== 'broken' && severity !== 'weak') return [];
    const reason = Object.hasOwn(categories, check) ? categories[check] : 'Other page checks';
    return [`<li>${reason} · ${count} ${severity === 'broken' ? 'broken' : count === 1 ? 'caution' : 'cautions'}</li>`];
  });
  return items.length ? `<details><summary>What the page checks found</summary>
<p>Counts include the opening screen. The same issue can appear at several steps and sizes.</p>
<ul>${items.join('')}</ul><p>See the private matrix for the affected elements.</p></details>` : '';
}

export function pageHead(title, extraCSS = '') {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escape(title)} · 100x browser check</title><style>${css}${extraCSS}</style></head>`;
}

export function journeyReport(result, images) {
  const { title, checks, passed, total } = result.journey;
  const { broken, weak } = result.summary.totals;
  const good = passed === total && !broken;
  const views = [...result.viewports].sort((a, b) => b.width - a.width);
  const firstMissed = checks.findIndex((_, i) => views.some((view) => view.checks[i].status !== 'passed'));
  const firstIssue = firstMissed >= 0 ? `<a class="bad jump" href="#check-${firstMissed}">See the first missed check ↓</a>` : '';
  const utc = new Date(result.startedAt).toUTCString().slice(5, 22) + ' UTC';
  return `${pageHead(title)}
<body><header><span><b>100x</b> &nbsp;/&nbsp; Browser check</span><time datetime="${result.startedAt}">${utc}</time></header>
<main><div class="intro"><h1 dir="auto">${escape(title)}</h1>
<div class="summary"><strong class="${good ? 'good' : 'bad'}">${good ? '✓ ' : ''}${passed} of ${total} ${total === 1 ? 'check' : 'checks'} passed</strong>
${views.length} screen size${views.length === 1 ? '' : 's'} · ${broken} broken · ${weak} caution${weak === 1 ? '' : 's'}${firstIssue}</div></div>
${breakdown(result.summary)}${checks.map((check, i) => section(check, i, views, images)).join('\n')}</main>
<footer><p>Each screen size starts in a fresh Chromium session. The titles are the author's. Only the observations shown were checked. Layout and browser errors count separately.</p>
${checks.some((check) => check.kind === 'download') ? '<p>Download checks measure the extension, size and any listed header. “Decoded” and “Parsed” mean the downloaded file opened. Inspect its contents before relying on it.</p>' : ''}
<p>Tap a preview to enlarge it. Find original PNGs in the local run.</p>
<p>Inspect the pictures and labels before sharing this page. Keep the rest of the run private.</p></footer></body></html>`;
}
