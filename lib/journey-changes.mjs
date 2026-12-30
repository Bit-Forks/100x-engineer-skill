// Compare the same action at the same size twice. An unreached action has
// no result yet. It cannot be a regression or a recovery.
import { escape, frame, observation, pageHead } from './journey-report.mjs';

const sameSize = (a, b) => a.width === b.width && a.height === b.height && a.dpr === b.dpr && a.touch === b.touch;
function transition(before, after) {
  if (before === after) return 'unchanged';
  if (before === 'unreached') return 'newlyReached';
  if (after === 'unreached') return 'noLongerReached';
  return before === 'passed' ? 'regressed' : 'recovered';
}

export function changes({ earlier, later }) {
  const counts = { recovered: 0, regressed: 0, newlyReached: 0, noLongerReached: 0, unchanged: 0 };
  const views = later.result.viewports.map(after => ({
    after, before: earlier.result.viewports.find(view => sameSize(view, after)),
  })).sort((a, b) => a.after.width - b.after.width);
  const checks = later.result.journey.checks.map(({ label }, i) => {
    const pairs = views.map(({ before, after }) => {
      const current = after.checks[i].status;
      const change = transition(before.checks[i].status, current);
      counts[change]++;
      // Start where someone needs to look first. Keep original check numbers.
      const priority = change === 'regressed' ? 0 : current === 'failed' ? 1 :
        change === 'noLongerReached' ? 2 : change === 'recovered' ? 3 :
          change === 'newlyReached' ? 4 : current === 'unreached' ? 5 : 6;
      return { before, after, priority };
    }).sort((a, b) => a.priority - b.priority);
    return { label, i, pairs, priority: pairs[0].priority };
  });
  const first = checks.reduce((best, row) => row.priority < best.priority ? row : best).i;
  return { counts, checks, first };
}

function description({ recovered, regressed, newlyReached, noLongerReached }) {
  const count = (n, label = 'check') => `${n} ${label}${n === 1 ? '' : 's'}`;
  return [
    regressed && `${count(regressed)} went from passing to failing`,
    recovered && `${count(recovered)} went from failing to passing`,
    newlyReached && `${count(newlyReached)} ran only in the second run`,
    noLongerReached && `${count(noLongerReached)} ran only in the first run`,
  ].filter(Boolean).join(' · ') || 'Both runs had the same check outcomes';
}

const style = `
.intro{align-items:center}h1{font-size:clamp(2.4rem,6.8vw,5.25rem);max-width:14ch}
.results,.twins{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(12px,3vw,34px)}
.results{flex:1 1 43%;max-width:570px}
.results p{font:600 .92rem/1.5 ui-monospace,Menlo,Consolas,monospace}
.results strong{display:block;font:700 clamp(1.38rem,2.6vw,2.2rem)/1.14 Georgia,serif;letter-spacing:-.03em;margin:2px 0}
.results span{display:inline-block}
.change{font:600 1rem/1.5 ui-sans-serif,system-ui,sans-serif;margin:12px 0 4px;text-wrap:pretty}
header{letter-spacing:.085em}
h3{margin:0 0 8px;font:600 .95rem/1.4 ui-monospace,Menlo,Consolas,monospace}
h3 span{font-weight:400}.twins+h3{margin-top:24px}
.twins{align-items:stretch}
.twins figure{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:subgrid;grid-row:span 2;row-gap:0;min-width:0}
.twins figcaption{align-content:start}
.portraits{max-width:714px;margin-inline:auto}
.portrait img{margin-inline:auto;object-position:top center}
figcaption{gap:4px;padding-inline:0}
header,.change,section{break-inside:avoid}
.heading{margin-bottom:16px;align-items:center}
.note{font-size:1rem;text-wrap:pretty}
section{margin-top:clamp(16px,1.8vw,22px)}
.times{margin:0 0 0.75em}
@media(max-width:850px){.intro h1,.intro .results{flex-basis:100%}.results{max-width:540px}}
@media(max-width:540px){.twins figcaption{display:grid;gap:0}.results p,figcaption,header{font-size:.875rem}.results strong{font-size:clamp(1.15rem,5.7vw,1.52rem)}}
@media screen and (max-width:540px){
  .twins:has(input:checked){grid-template-columns:minmax(0,1fr)}
  .twins:has(input:checked) figure:not(:has(input:checked)){display:none}
  .twins .portrait .zoom input:checked+.window img{width:100%}
}
@media(max-width:320px){.results,.twins{gap:10px}}
@media print{section{break-inside:auto}.twins{break-inside:avoid}}
`;

function total(phase, { journey: { passed, total }, summary: { totals: { broken, weak } } }) {
  const issues = [broken && `<span>${broken} broken</span>`, weak && `<span>${weak} caution${weak === 1 ? '' : 's'}</span>`].filter(Boolean);
  return `<p>${phase}<strong class="${passed === total && !broken ? 'good' : 'bad'}">${passed}/${total} passed</strong>${issues.join(' · ') || '0 issues found'}</p>`;
}

function section({ label, i, pairs }, { earlier, later }) {
  const tone = pairs.every(pair => pair.after.checks[i].status === 'passed') ? 'good' :
    pairs.some(pair => pair.after.checks[i].status === 'failed') ? 'bad' : 'unreached';
  const pictures = pairs.map(({ before, after }) => {
    const { width, height, dpr } = after;
    const a = observation(before.checks[i]);
    const b = observation(after.checks[i]);
    const shared = a && a === b ? `<span> · ${escape(a)}</span>` : '';
    const small = height > width ? ' portraits' : '';
    return `<h3 class="${small.trim()}">${width} × ${height}${dpr === 1 ? '' : ` @${dpr}×`}${shared}</h3>
<div class="twins${small}">${frame(before, i, shared ? '' : a, earlier.images, 'Before')}
${frame(after, i, shared ? '' : b, later.images, 'After')}</div>`;
  }).join('\n');
  return `<section aria-labelledby="check-${i}"><div class="heading"><span class="number ${tone}">${String(i + 1).padStart(2, '0')}</span>
<div><h2 id="check-${i}" dir="auto">${escape(label)}</h2></div></div>${pictures}</section>`;
}

const time = date => `<time datetime="${escape(date)}">${new Date(date).toUTCString().slice(5, 25)} UTC</time>`;

export function comparisonReport(pair, difference = changes(pair)) {
  const { earlier, later, sameTarget } = pair;
  const { title } = later.result.journey;
  const { counts, first, checks } = difference;
  const ordered = [checks[first], ...checks.filter(row => row.i !== first)];
  const sizes = later.result.viewports.length;
  return `${pageHead(title + ' · Before & after', style)}
<body><header><span><b>100x</b> &nbsp;/&nbsp; Before &amp; after</span><span>${sizes} screen size${sizes === 1 ? '' : 's'}</span></header>
<main><div class="intro"><h1 dir="auto">${escape(title)}</h1>
<div class="results">${total('Before', earlier.result)}${total('After', later.result)}</div></div>
<p class="change">${description(counts)}</p>
<p class="note">Same steps · ${sameTarget ? 'Same address' : 'Different addresses'} · Tap to enlarge</p>
${ordered.map(check => section(check, pair)).join('\n')}</main>
<footer><p class="times">Before · ${time(earlier.result.startedAt)}<br>After · ${time(later.result.startedAt)}</p>
<p>Each check counts once per screen size. A missed step stops the rest of that run at that size. The numbers follow the original task.</p>
<p>Page issues include failed steps, layout problems and browser errors. They can repeat across sizes. The pictures show what Chromium captured. These runs don’t establish why something changed.</p>
<p>Inspect the pictures and labels before sharing this page. Keep both run folders private.</p></footer></body></html>`;
}
