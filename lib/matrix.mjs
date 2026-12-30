import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { claudeEvidenceUrl, claudeShotProxy } from './claude-browser.mjs';
import { CliError } from './errors.mjs';
import { pendingChecks, playJourney, summarizeJourney } from './journey.mjs';
import { bindJourney } from './journey-history.mjs';
import { journeyImages, journeyReport } from './journey-report.mjs';
import { collectChecks, collectStrings } from './page-checks.mjs';
import { INSTALL_HINT, loadClaudeBrowser, resolvePlaywright } from './playwright.mjs';
import { recipeLines, shotsRecipe, stepLabel } from './recipe.mjs';
import { sealFile } from './seal.mjs';
import { plural } from './text.mjs';

export const VIEWPORTS = {
  'phone-se': { w: 320, h: 568, dpr: 2 },
  'phone-small': { w: 360, h: 640, dpr: 2 },
  phone: { w: 390, h: 844, dpr: 3 },
  'phone-large': { w: 430, h: 932, dpr: 3 },
  'phone-landscape': { w: 844, h: 390, dpr: 3 },
  'phone-small-landscape': { w: 640, h: 360, dpr: 2 },
  'fold-narrow': { w: 280, h: 653, dpr: 3 },
  tablet: { w: 820, h: 1180, dpr: 2 },
  'tablet-landscape': { w: 1180, h: 820, dpr: 2 },
  'short-desktop': { w: 1024, h: 600, dpr: 1 },
  laptop: { w: 1280, h: 720, dpr: 1 },
  desktop: { w: 1440, h: 900, dpr: 1 },
  'desktop-hd': { w: 1920, h: 1080, dpr: 1 },
  'desktop-qhd': { w: 2560, h: 1440, dpr: 1 },
  ultrawide: { w: 3440, h: 1440, dpr: 1 },
};

export const MATRICES = {
  standard: ['phone', 'phone-small', 'phone-landscape', 'tablet', 'desktop', 'desktop-hd'],
  phone: ['phone-se', 'phone-small', 'phone', 'phone-large', 'phone-landscape', 'phone-small-landscape'],
  tablet: ['tablet', 'tablet-landscape'],
  desktop: ['short-desktop', 'laptop', 'desktop', 'desktop-hd', 'desktop-qhd', 'ultrawide'],
  all: Object.keys(VIEWPORTS),
  'all-rotate': Object.keys(VIEWPORTS),
};

const ORDER = { broken: 0, weak: 1, info: 2 };

// Overnight runs share a machine with other runs. At load average 35 on a 10 core machine, a 4 s limit
// made the same phone screenshot time out in 4 of 12 simultaneous test runs.
const ACTION_TIMEOUT_MS = 10000;
const SHOT_TIMEOUT_MS = 45000;

// An entrance animation that has not ticked yet reads as opacity 0 and transparent. With software rendering on a loaded
// machine the first frame can arrive hundreds of milliseconds late, so a fixed wait is not enough. Loops that never end
// are left alone. The cap keeps a page with one very long animation from stalling the run.
const SETTLE_CAP_MS = 2500;

// page.evaluate has no timeout of its own, and a page whose main thread stops answering would hold the whole run. One viewport gets this long in all.
// `options.viewportTimeoutMs` or the environment variable X100_VIEWPORT_TIMEOUT_MS (milliseconds) changes it.
const VIEWPORT_CAP_MS = 240000;
const CLEANUP_CAP_MS = 5000;
const SHEET_CAP_MS = 45000;

async function withDeadline(work, ms, error) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(error), ms);
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

async function settleAnimations(page) {
  await page
    .evaluate((cap) => new Promise((resolve) => {
      const deadline = Date.now() + cap;
      const unfinished = () => document.getAnimations().some((animation) => {
        if (animation.playState !== 'running' && animation.playState !== 'pending') return false;
        const timing = animation.effect && animation.effect.getComputedTiming ? animation.effect.getComputedTiming() : null;
        return timing !== null && Number.isFinite(timing.endTime) && timing.iterations !== Infinity;
      });
      const poll = () => (unfinished() && Date.now() < deadline ? setTimeout(poll, 40) : resolve());
      poll();
    }), SETTLE_CAP_MS)
    .catch(() => {});
}

export function parseViewports(list) {
  return list
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const match = /^(\d{2,5})x(\d{2,5})(?:@(\d+(?:\.\d+)?))?$/.exec(item);
      if (!match) throw new CliError(`Bad viewport "${item}". Use WIDTHxHEIGHT or WIDTHxHEIGHT@DPR, for example 390x844@3.`);
      return { name: 'custom', w: Number(match[1]), h: Number(match[2]), dpr: match[3] ? Number(match[3]) : 1 };
    });
}

export function viewportsFor(matrix) {
  const names = MATRICES[matrix];
  if (!Object.hasOwn(MATRICES, matrix)) throw new CliError(`Unknown matrix "${matrix}". Choose ${Object.keys(MATRICES).join(', ')}, or pass --viewports.`);
  return names.map((name) => ({ name, ...VIEWPORTS[name] }));
}

export function resolveTarget(target, cwd = process.cwd()) {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target)) return target;
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(target)) return `http://${target}`;
  let file = path.resolve(cwd, target);
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) throw new CliError(`${target} is not a URL and no such file exists.`);
  return pathToFileURL(file).href;
}

export function parseSteps(value) {
  if (!value) return [];
  const inline = /^\s*[[{]/.test(value);
  if (!inline && !fs.existsSync(value)) throw new CliError(`Steps file ${value} does not exist. Pass a JSON file or an inline JSON array.`);
  const text = inline ? value : fs.readFileSync(value, 'utf8');
  let steps;
  try {
    steps = JSON.parse(text);
  } catch (error) {
    throw new CliError(`Steps are not valid JSON. ${error.message}`);
  }
  if (!Array.isArray(steps)) throw new CliError('Steps must be a JSON array of objects such as {"click":"text=Start"}.');
  return steps;
}

const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'state';

async function runStep(page, step, context) {
  const [key] = Object.keys(step);
  const value = step[key];
  switch (key) {
    case 'goto':
      await page.goto(new URL(value, context.target).href, { waitUntil: 'load', timeout: context.timeoutMs });
      break;
    case 'click':
      await page.click(value);
      break;
    case 'tap':
      if (context.touch) await page.tap(value);
      else await page.click(value);
      break;
    case 'dblclick':
      await page.dblclick(value);
      break;
    case 'hover':
      await page.hover(value);
      break;
    case 'fill':
      await page.fill(value[0], String(value[1]));
      break;
    case 'press':
      await page.keyboard.press(value);
      break;
    case 'type':
      await page.keyboard.type(String(value), { delay: 20 });
      break;
    case 'wait':
      await page.waitForTimeout(Number(value));
      break;
    case 'waitFor':
      await page.waitForSelector(value, { timeout: 8000 });
      break;
    case 'scroll':
      await page.evaluate((to) => window.scrollTo(0, to === 'bottom' ? document.documentElement.scrollHeight : to === 'top' ? 0 : Number(to)), value);
      break;
    case 'eval':
      await page.evaluate(value);
      break;
    case 'viewport': {
      const [width, height] = String(value).split('x').map(Number);
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(400);
      break;
    }
    case 'shot':
      return String(value);
    default:
      throw new Error(`unknown step "${key}"`);
  }
  return null;
}

// The named desktop sizes are never emulated as a touch screen, whatever their height. Any other size is touch when its short side is 820 px or less.
const DESKTOP_SIZES = new Set(['short-desktop', 'laptop', 'desktop', 'desktop-hd', 'desktop-qhd', 'ultrawide']);
export const isTouch = (viewport) => !DESKTOP_SIZES.has(viewport.name) && Math.min(viewport.w, viewport.h) <= 820;

// The context is closed on every way out, so a viewport that throws or is cut off by its deadline leaves no page running beside the next ones.
async function runViewport(browser, viewport, options, handle = {}) {
  const touch = isTouch(viewport);
  const context = await browser.newContext({
    viewport: { width: viewport.w, height: viewport.h },
    deviceScaleFactor: viewport.dpr,
    isMobile: touch,
    hasTouch: touch,
    ...(options.claudeBrowser ? { acceptDownloads: false, serviceWorkers: 'block' } : {}),
  });
  let closed;
  handle.close = () => closed ??= context.close().catch(() => {});
  try {
    if (handle.cancelled) return undefined;
    return await shootViewport(context, viewport, touch, options);
  } finally {
    await handle.close();
  }
}

function watchPageEvents(page, scoped) {
  const buffer = [];
  const counts = new Map();
  const add = (kind, text) => {
    if (scoped) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    else buffer.push({ kind, text: text() });
  };
  page.on('console', (message) => {
    if (message.type() === 'error' && !/^Failed to load resource/.test(message.text())) add('console.error', () => message.text().slice(0, 240));
  });
  page.on('pageerror', (error) => add('pageerror', () => String(error.message).slice(0, 240)));
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText ?? '';
    if (!/ERR_ABORTED/.test(failure)) add('requestfailed', () => `${request.url().slice(0, 160)} ${failure}`.trim());
  });
  page.on('response', (response) => {
    if (response.status() >= 400 && !/favicon\.ico/.test(response.url())) add(scoped ? 'HTTP error response' : `http ${response.status()}`, () => response.url().slice(0, 160));
  });
  return (measure) => {
    const findings = scoped
      ? [...counts].map(([detail, count]) => ({ check: 'console', severity: 'broken', sel: '', text: '', detail, count }))
      : buffer.map(({ kind, text }) => ({ check: 'console', severity: 'broken', sel: '', text: '', detail: `${kind}. ${text}` }));
    counts.clear();
    buffer.length = 0;
    return measure ? findings : [];
  };
}

async function shootViewport(context, viewport, touch, options) {
  const page = await context.newPage();
  page.setDefaultTimeout(ACTION_TIMEOUT_MS);
  const scoped = Boolean(options.claudeBrowser);
  const pageEvents = watchPageEvents(page, scoped);
  page.on('dialog', (dialog) => dialog.dismiss().catch(() => {}));
  if (options.initScript) await context.addInitScript({ content: options.initScript });

  const id = `${viewport.name}-${viewport.w}x${viewport.h}-${viewport.dpr}x`;
  const record = { id, name: viewport.name, width: viewport.w, height: viewport.h, dpr: viewport.dpr, touch, states: [] };
  if (options.journey) record.checks = pendingChecks(options.journey);

  // Two states with one name would write the same screenshot twice. The second gets a number.
  const taken = new Set();
  const unique = (name) => {
    let candidate = name;
    for (let n = 2; taken.has(slug(candidate)); n += 1) candidate = `${name}-${n}`;
    taken.add(slug(candidate));
    return candidate;
  };

  const snap = async (rawName, extra = [], { measure = true, rootSize, confirm } = {}) => {
    const stateName = unique(rawName);
    const file = `${id}__${slug(stateName)}.png`;
    let page_ = { findings: [], examined: {} };
    await settleAnimations(page);
    let rootFont;
    if (rootSize !== undefined) {
      const after = await page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).fontSize));
      rootFont = { before: rootSize, after };
      if (!(rootSize > 0) || !(Math.abs(after - 2 * rootSize) < 0.1)) {
        extra.push({ check: 'largeText', severity: 'broken', sel: 'html', text: '', detail: `could not double the root font size. It went from ${rootSize}px to ${after}px` });
      }
    }
    if (options.checks && measure) {
      page_ = await page.evaluate(collectChecks, { touch, minTap: touch ? 44 : 0, minFont: touch ? 12 : 11, deviceWidth: page.viewportSize().width });
      if (scoped) {
        for (const finding of page_.findings) {
          if (finding.check === 'brokenImage') finding.detail = 'image did not load';
          if (finding.check === 'checker') finding.detail = 'a page check failed to run';
        }
      }
      for (const text of await page.evaluate(collectStrings).catch(() => [])) options.texts?.add(text);
    }
    const events = pageEvents(measure);
    let problem;
    const capture = async (bytes) => {
      if (confirm) {
        problem = await confirm();
        if (problem) extra.push(problem);
      }
      if (options.images && stateName !== 'initial') await options.images.add(file, bytes);
    };
    const cut = await screenshotTo(page, path.join(options.outDir, file), { fullPage: options.fullPage, dpr: viewport.dpr, capture });
    const tall = cut ? [{ check: 'tallPage', severity: 'info', sel: '', text: '', detail: `the page is ${cut.height} px tall and a picture holds at most ${MAX_SHOT_PIXELS} device pixels, so the full-page shot stops at ${cut.limit} px. Scroll with --steps to shoot the rest` }] : [];
    const findings = [...extra, ...events, ...page_.findings, ...tall].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
    const counts = { broken: 0, weak: 0, info: 0 };
    for (const finding of findings) counts[finding.severity] += finding.count ?? 1;
    record.states.push({ name: stateName, shot: file, counts, findings, examined: page_.examined, size: page_.viewport, ...(rootFont ? { rootFont } : {}) });
    return problem;
  };

  const failedNavigation = (name, finding) => {
    // Chromium's own error screen can show the full address.
    record.states.push({ name: unique(name), shot: null, counts: { broken: 1, weak: 0, info: 0 }, findings: [finding], examined: {} });
  };
  try {
    await page.goto(options.url, { waitUntil: 'load', timeout: options.timeoutMs });
  } catch (error) {
    const reason = scoped ? (error.name === 'TimeoutError' ? 'The page did not load in time.' : 'The navigation failed.') : error.message.split('\n')[0];
    const finding = { check: 'navigation', severity: 'broken', sel: '', text: '', detail: `could not open ${options.evidenceUrl}. ${reason}` };
    if (scoped) failedNavigation('initial', finding);
    else await snap('initial', [finding], { measure: false });
    return record;
  }
  if (options.waitFor) {
    if (/^\d+$/.test(options.waitFor)) await page.waitForTimeout(Number(options.waitFor));
    else await page.waitForSelector(options.waitFor, { timeout: 8000 }).catch(() => {});
  }
  await page.waitForTimeout(options.settleMs);
  // An explicit opening waitFor is a readiness condition for the first image.
  // A missed condition is a broken journey step, never a silent timeout.
  if (!options.journey?.steps[0]?.waitFor) await snap('initial');
  if (options.journey) {
    await playJourney(page, options.journey, record, snap, options.url);
    return record;
  }

  const stepContext = { target: options.url, timeoutMs: options.timeoutMs, touch };
  for (const [index, step] of options.steps.entries()) {
    try {
      const shot = await runStep(page, step, stepContext);
      if (shot) {
        await page.waitForTimeout(options.settleMs / 2);
        await snap(shot);
      }
    } catch (error) {
      const label = scoped ? `${index + 1} (${Object.keys(step)[0]})` : stepLabel(step);
      const reason = scoped ? (error.name === 'TimeoutError' ? 'The action did not finish in time.' : '') : error.message.split('\n')[0];
      const stateName = `step-${index + 1}-failed`;
      const finding = { check: 'stepFailed', severity: 'broken', sel: '', text: '', detail: `step ${label} failed. ${reason}`.trimEnd() };
      if (scoped && Object.hasOwn(step, 'goto')) {
        failedNavigation(stateName, finding);
        return record;
      }
      await snap(stateName, [finding]);
      break;
    }
  }
  if (options.largeText) {
    // Keep the viewport, saved state and controls where the steps left them.
    // Measure the actual baseline. A site's root may already be 62.5% or 20px.
    const saved = await page.evaluate(() => {
      const root = document.documentElement;
      const px = Number.parseFloat(getComputedStyle(root).fontSize);
      const value = root.style.fontSize;
      const priority = root.style.getPropertyPriority('font-size');
      root.style.setProperty('font-size', `${2 * px}px`, 'important');
      return { px, value, priority };
    });
    await page.waitForTimeout(options.settleMs / 2);
    await snap('large-text', [], { rootSize: saved.px });
    if (options.resizeTest) await page.evaluate(({ value, priority }) => document.documentElement.style.setProperty('font-size', value, priority), saved);
  }
  if (options.resizeTest) {
    await page.setViewportSize({ width: viewport.h, height: viewport.w });
    await page.waitForTimeout(500);
    await snap(`rotated-${viewport.h}x${viewport.w}`);
  }
  return record;
}

// The first full-page capture of a very tall page can fail in the software renderer with "Unable to capture screenshot", and the
// same capture a moment later works. That used to count as a broken viewport. Try again, and only when it still fails cut the
// picture at this many device pixels and say so.
const MAX_SHOT_PIXELS = 16000;
const NO_CAPTURE = /Unable to capture screenshot/;

export async function screenshotTo(page, file, { fullPage, dpr, capture }) {
  const shot = { path: file, fullPage, timeout: SHOT_TIMEOUT_MS };
  for (let attempt = 1; ; attempt += 1) {
    try {
      const bytes = await page.screenshot(shot);
      await capture?.(bytes);
      return null;
    } catch (error) {
      if (!fullPage || !NO_CAPTURE.test(error.message)) throw error;
      if (attempt >= 2) break;
      await page.waitForTimeout(500);
    }
  }
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const limit = Math.floor(MAX_SHOT_PIXELS / dpr);
  const bytes = await page.screenshot({ ...shot, clip: { x: 0, y: 0, width: page.viewportSize().width, height: Math.min(height, limit) } });
  await capture?.(bytes);
  return { height, limit };
}

// One viewport that crashes or times out is a broken finding for that viewport. It must not throw away the others.
function failedViewport(viewport, message) {
  const id = `${viewport.name}-${viewport.w}x${viewport.h}-${viewport.dpr}x`;
  const finding = { check: 'viewportFailed', severity: 'broken', sel: '', text: '', detail: `this viewport could not be checked. ${message}`.trimEnd() };
  const touch = isTouch(viewport);
  const state = { name: 'failed', shot: null, counts: { broken: 1, weak: 0, info: 0 }, findings: [finding], examined: {} };
  return { id, name: viewport.name, width: viewport.w, height: viewport.h, dpr: viewport.dpr, touch, states: [state] };
}

export function summarize(result) {
  const totals = { broken: 0, weak: 0, info: 0 };
  const byCheck = {};
  let examined = 0;
  let states = 0;
  for (const viewport of result.viewports) {
    for (const state of viewport.states) {
      states += 1;
      examined += state.examined?.elements ?? 0;
      for (const finding of state.findings) {
        totals[finding.severity] += finding.count ?? 1;
        const key = `${finding.severity}:${finding.check}`;
        byCheck[key] = (byCheck[key] ?? 0) + (finding.count ?? 1);
      }
    }
  }
  return { totals, byCheck, states, examined };
}

// A page opened from a file cannot load its own scripts, fonts or data, and the browser says so in the console as a CORS error.
// The fix is not in the page, so the report says so once instead of leaving the agent to read six lines of CORS.
export function fileHint(result) {
  if (!result.target.startsWith('file:')) return null;
  const blocked = result.viewports.some((viewport) => viewport.states.some((state) => state.findings.some((finding) => /from origin 'null'/.test(finding.detail ?? ''))));
  return blocked ? 'The page was opened from a file and the browser blocked a resource. Serve the folder with the project’s local dev server, or run `python3 -m http.server --bind 127.0.0.1` inside it and check that local address.' : null;
}

function rootMeasurement({ rootFont }) {
  return rootFont ? ` · root font ${rootFont.before}px → ${rootFont.after}px` : '';
}

function markdown(result, scoped) {
  const cell = scoped ? (value) => String(value).replace(/[\r\n]+/g, ' ').replace(/[\\<>{}[\]`|!*_]/g, '\\$&') : String;
  const { totals, byCheck, states, examined } = result.summary;
  const lines = [
    '# Resolution matrix',
    '',
    `Target ${cell(result.target)}. Matrix ${result.matrix}. ${result.startedAt}.`,
    `Totals. broken ${totals.broken}, weak ${totals.weak}, info ${totals.info}. Looked at ${examined} elements over ${states} states in ${result.viewports.length} viewports.`,
    ...(result.sheetPng === false ? ['', 'The PNG overview could not be saved. [Open the contact sheet](contact-sheet.html) to see the individual pictures.'] : []),
    ...(result.journey ? ['', `[Task checks](journey.html) · ${result.journey.passed} of ${result.journey.total} passed across all screen sizes. Inspect the pictures and labels before sharing.`] : []),
    ...(result.hint ? ['', `Note. ${result.hint}`] : []),
    '',
    '| Viewport | State | Broken | Weak | Info | Screenshot |',
    '|---|---|---|---|---|---|',
  ];
  for (const viewport of result.viewports) {
    for (const state of viewport.states) lines.push(`| ${viewport.id} | ${cell(state.name + rootMeasurement(state))} | ${state.counts.broken} | ${state.counts.weak} | ${state.counts.info} | ${state.shot ?? 'none'} |`);
  }
  for (const severity of ['broken', 'weak', 'info']) {
    const rows = [];
    let elements = 0;
    for (const viewport of result.viewports) {
      for (const state of viewport.states) {
        for (const finding of state.findings.filter((f) => f.severity === severity)) {
          elements += finding.count ?? 1;
          rows.push(`- ${viewport.id} / ${cell(state.name)} / ${finding.check}${finding.sel ? ` / \`${cell(finding.sel)}\`` : ''}${finding.text ? ` "${cell(finding.text)}"` : ''}. ${cell(finding.detail)}`);
        }
      }
    }
    lines.push('', `## ${severity[0].toUpperCase()}${severity.slice(1)} (${elements})`, '');
    lines.push(...(rows.length ? rows.slice(0, 80) : ['None.']));
    if (rows.length > 80) lines.push(`- ${rows.length - 80} more in matrix.json`);
  }
  lines.push('', '## By check', '', ...Object.entries(byCheck).sort().map(([key, count]) => `- ${key.replace(':', ' ')} ${count}`));
  lines.push(...recipeLines(result.recipe));
  return `${lines.join('\n')}\n`;
}

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The sheet is for a person, so a size is named the way they say it, with its pixels after it.
const SIZE_WORDS = {
  'phone-se': 'Small phone',
  'phone-small': 'Phone, small',
  phone: 'Phone',
  'phone-large': 'Large phone',
  'phone-landscape': 'Phone on its side',
  'phone-small-landscape': 'Small phone on its side',
  'fold-narrow': 'Folded phone',
  tablet: 'Tablet',
  'tablet-landscape': 'Tablet on its side',
  'short-desktop': 'Short laptop screen',
  laptop: 'Laptop',
  desktop: 'Desktop',
  'desktop-hd': 'Large desktop',
  'desktop-qhd': 'Very large desktop',
  ultrawide: 'Ultrawide screen',
};
const sizeWords = (viewport) => `${SIZE_WORDS[viewport.name] ?? 'Custom size'}, ${viewport.width} by ${viewport.height}`;
const stateWords = (name) => (name === 'initial' ? 'first screen' : name.replace(/[-_]+/g, ' '));

const SHEET_STYLE = `:root{color-scheme:light dark;--bg:#f4f1ea;--panel:#fffdf8;--ink:#1b1a17;--muted:#645f55;--line:#ddd7c9;--bad:#a3281f}
@media (prefers-color-scheme:dark){:root{--bg:#121110;--panel:#1b1a18;--ink:#f1eee6;--muted:#a8a294;--line:#2d2b27;--bad:#ff9d94}}
*{box-sizing:border-box}
body{margin:0;padding:24px;background:var(--bg);color:var(--ink);font:16px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:anywhere}
h1{font:700 1.5rem/1.2 ui-serif,Georgia,"Times New Roman",serif;margin:0 0 4px}
.target,.sum{margin:0;color:var(--muted);font-size:.875rem}
.sum{margin:4px 0 20px}
main{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(min(100%,20rem),1fr));align-items:start}
figure{margin:0;min-width:0}
figure a{display:block}
img{display:block;width:100%;height:auto;max-height:80vh;object-fit:contain;background:var(--panel);border:1px solid var(--line);border-radius:0}
figcaption{padding-top:6px;color:var(--muted);font-size:.875rem}
figcaption strong{color:var(--ink)}
.bad{color:var(--bad);font-weight:700}
a{color:inherit}
a:focus-visible{outline:3px solid var(--ink);outline-offset:2px}`;

function contactSheet(result) {
  const shots = result.viewports.flatMap((viewport) => viewport.states.filter((state) => state.shot).map((state) => ({ viewport, state })));
  const count = (key) => result.viewports.reduce((sum, viewport) => sum + viewport.states.reduce((inner, state) => inner + state.counts[key], 0), 0);
  const cards = shots
    .map(({ viewport, state }) => {
      const label = stateWords(state.name) + rootMeasurement(state);
      const words = `${sizeWords(viewport)}, ${label}`;
      const counts = `<span${state.counts.broken ? ' class="bad"' : ''}>${state.counts.broken} broken</span>, ${state.counts.weak} weak`;
      return `<figure><a href="${escapeHtml(state.shot)}"><img src="${escapeHtml(state.shot)}" alt="${escapeHtml(words)}" loading="lazy"></a><figcaption><strong>${escapeHtml(sizeWords(viewport))}</strong><br>${escapeHtml(label)}. ${counts}</figcaption></figure>`;
    })
    .join('\n');
  const states = new Set(shots.map(({ state }) => state.name)).size;
  const lost = result.viewports.filter((viewport) => !viewport.states.some((state) => state.shot)).length;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Screen sizes</title>
<style>${SHEET_STYLE}</style>
</head>
<body>
<h1>Screen sizes</h1>
<p class="target" title="${escapeHtml(result.target)}">${escapeHtml(result.target)}</p>
<p class="sum">${count('broken')} broken, ${count('weak')} weak, across ${plural(result.viewports.length, 'size')} and ${plural(states, 'state')}.${lost ? ` ${plural(lost, 'size')} could not be opened, so ${lost === 1 ? 'it has' : 'they have'} no picture.` : ''} Open a picture to see it full size.</p>
<main>${cards}</main>
</body>
</html>
`;
}

async function renderSheetPng(browser, outDir) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(pathToFileURL(path.join(outDir, 'contact-sheet.html')).href, { waitUntil: 'load' });
    await page.evaluate(async () => {
      const images = [...document.images];
      await Promise.all(images.map((img) => {
        img.loading = 'eager';
        return img.decode();
      }));
      // Compact only this printed view. The HTML still adapts to the reader’s screen.
      if (document.documentElement.scrollHeight > 7000) {
        document.querySelector('main').style.gridTemplateColumns = 'repeat(6, minmax(0, 1fr))';
        for (const img of images) img.style.maxHeight = '430px';
      }
    });
    // A clipped overview would leave whole viewports out of the review.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    if (height > MAX_SHOT_PIXELS) throw new Error('The overview needs more than one image.');
    try {
      return await page.screenshot({ fullPage: true });
    } catch (error) {
      if (!NO_CAPTURE.test(error.message)) throw error;
      await page.waitForTimeout(500);
      return await page.screenshot({ fullPage: true });
    }
  } finally {
    await context.close();
  }
}

// Resize the captured pixels in an empty, offline browser context. Never load
// the app in the encoder or take a second, possibly different, screenshot.
function previewEncoder(browser) {
  let page;
  return async (png) => {
    if (!page || page.isClosed()) page = await browser().newPage({ offline: true });
    return page.evaluate(async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const factor = Math.min(1, 1600 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * factor));
      canvas.height = Math.max(1, Math.round(image.height * factor));
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/webp', 0.9);
    }, png);
  };
}

export async function runMatrix(options) {
  const scoped = Boolean(options.claudeBrowser);
  if (scoped && options.journey) throw new CliError('Journeys are only available in standalone 100x shots.');
  if (scoped && options.largeText) throw new CliError('Large text checks are only available in standalone 100x shots.');
  const found = scoped ? loadClaudeBrowser(options.claudeBrowser) : resolvePlaywright(options.cwd ?? process.cwd());
  if (!found) throw new CliError(`Playwright is not installed anywhere 100x can see. ${INSTALL_HINT}`);
  fs.mkdirSync(options.outDir, { recursive: true });
  const started = Date.now();
  const args = ['--mute-audio', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'].filter((arg) => options.sound !== true || arg !== '--mute-audio');
  const proxy = scoped ? await claudeShotProxy(options.url) : null;
  if (proxy) args.push(
    `--proxy-server=${proxy.address}`, '--proxy-bypass-list=<-loopback>', '--disable-quic',
    '--dns-prefetch-disable', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  );
  const launch = async () => {
    try {
      return await found.playwright.chromium.launch({
        headless: true, args,
        ...(scoped ? { executablePath: found.executable, chromiumSandbox: true } : {}),
      });
    } catch (error) {
      if (!scoped) throw error;
      throw new CliError('The pinned Claude browser could not start. Check the browser installation and the Chromium sandbox on this machine.');
    }
  };
  let browser;
  const target = scoped ? claudeEvidenceUrl(options.url) : options.url;
  const steps = scoped ? options.steps.map((step) => Object.hasOwn(step, 'goto') ? { goto: claudeEvidenceUrl(step.goto, options.url) } : step) : options.steps;
  const recipe = shotsRecipe({ ...options, steps });
  const result = { tool: '100x shots', target, matrix: options.matrixName, startedAt: new Date(started).toISOString(), ...(recipe ? { recipe } : {}), viewports: [] };
  // Every string the page showed in any viewport or state, once, so the copy can be linted with `100x text lint`.
  const texts = new Set();
  const images = options.journey ? journeyImages(previewEncoder(() => browser)) : null;
  const withTexts = { ...options, images, texts, evidenceUrl: target };
  const viewportTimeout = options.viewportTimeoutMs ?? (Number(process.env.X100_VIEWPORT_TIMEOUT_MS) || VIEWPORT_CAP_MS);
  try {
    browser = await launch();
    for (const viewport of options.viewports) {
      // A picture too large for the machine can take the whole browser down with it (Chromium on Windows does), and the sizes after it still need one.
      if (!browser.isConnected()) browser = await launch();
      const handle = {};
      const work = runViewport(browser, viewport, withTexts, handle);
      const deadline = new Error(`the ${viewport.name} size took longer than ${Math.round(viewportTimeout / 1000)} s and was stopped, because the page stopped answering`);
      try {
        result.viewports.push(await withDeadline(work, viewportTimeout, deadline));
      } catch (error) {
        handle.cancelled = true;
        // Closing the context stops its page before the next viewport. A hung browser
        // makes scoped cleanup fail explicitly so the worker can force it to stop.
        const close = handle.close?.();
        if (close && scoped) await withDeadline(close, CLEANUP_CAP_MS, new CliError('The Claude browser did not close the viewport.'));
        else await close;
        result.viewports.push(failedViewport(viewport, scoped && error !== deadline ? '' : error.message.split('\n')[0]));
      }
    }
    fs.writeFileSync(path.join(options.outDir, 'contact-sheet.html'), contactSheet(result));
    if (!browser.isConnected()) browser = await launch();
    try {
      const render = renderSheetPng(browser, options.outDir);
      const png = await (scoped ? withDeadline(render, SHEET_CAP_MS, new Error('Contact sheet timed out.')) : render);
      fs.writeFileSync(path.join(options.outDir, 'contact-sheet.png'), png);
      result.sheetPng = true;
    } catch {
      result.sheetPng = false;
    }
  } finally {
    try {
      const close = browser?.close();
      if (close && scoped) await withDeadline(close, CLEANUP_CAP_MS, new Error('Browser shutdown timed out.')).catch(() => {});
      else await close;
    } finally {
      proxy?.close();
    }
  }
  result.durationMs = Date.now() - started;
  result.summary = summarize(result);
  if (options.journey) {
    result.journey = summarizeJourney(options.journey, result.viewports);
    result.journey.report = path.join(options.outDir, 'journey.html');
    const html = journeyReport(result, images);
    result.journey.history = bindJourney(result, options, html, images);
    fs.writeFileSync(result.journey.report, html, { flag: 'wx', mode: 0o600 });
  }
  result.hint = fileHint(result);
  if (texts.size) {
    fs.writeFileSync(path.join(options.outDir, 'texts.txt'), `${[...texts].join('\n')}\n`);
    result.strings = texts.size;
  }
  const matrixFile = path.join(options.outDir, 'matrix.json');
  fs.writeFileSync(matrixFile, `${JSON.stringify(result, null, 2)}\n`);
  if (!scoped) sealFile(matrixFile);
  fs.writeFileSync(path.join(options.outDir, 'matrix.md'), markdown(result, scoped));
  return result;
}

// The Claude command starts this worker from an isolated temporary home with a clean environment.
// This entry point receives only the validated screenshot options and fixed owner browser directory.
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === '--claude-worker') {
  // Playwright's exit handler force-closes the Chromium processes it still owns.
  process.once('SIGTERM', () => process.exit(1));
  try {
    const options = JSON.parse(fs.readFileSync(0, 'utf8'));
    await runMatrix(options);
    process.exit(0);
  } catch (error) {
    fs.writeSync(2, `${error instanceof CliError ? error.message : 'The Claude screenshot browser stopped.'}\n`);
    process.exit(1);
  }
}
