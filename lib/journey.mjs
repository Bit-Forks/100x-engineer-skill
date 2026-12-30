import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDownload, validOpen } from './download-open.mjs';
import { CliError } from './errors.mjs';
import { backupFor, backupSteps, fileEvent } from './journey-files.mjs';

// A journey is a short test written by the owner. Its text fields can be private.
// Only the title and check labels are copied to the report. Never print a rejected
// argument, the text around a JSON error, or a browser error that echoes a fill.
const MAX_FILE = 128 * 1024;
const MAX_CHECKS = 12;
const plain = (obj) => obj !== null && typeof obj === 'object' && !Array.isArray(obj);
const only = (obj, allowed) => plain(obj) && Object.keys(obj).every((key) => allowed.includes(key));
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const caption = (value) => text(value) && value.length <= 160 && !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value);
const twoStrings = (pair) => Array.isArray(pair) && pair.length === 2 && text(pair[0]) && typeof pair[1] === 'string';
const fields = ['text', 'value', 'checked', 'visible'];
const measurement = (expect) => fields.find((field) => Object.hasOwn(expect, field));
const downloadExtensions = (extension) => Array.isArray(extension) ? extension : [extension];

function readStep(step, index) {
  const fail = (why) => { throw new CliError(`Journey step ${index + 1} needs ${why}.`); };
  if (!plain(step) || Object.keys(step).length !== 1) fail('exactly one action');
  const [[action, value]] = Object.entries(step);
  if (['click', 'tap', 'dblclick', 'hover', 'press', 'restore'].includes(action)) {
    if (!text(value)) fail(action === 'press' ? 'a key to press' : 'a selector');
  } else if (action === 'waitFor') {
    if (!text(value) && (!only(value, ['selector', 'timeoutMs']) || !text(value.selector)
      || !Number.isInteger(value.timeoutMs) || value.timeoutMs < 1 || value.timeoutMs > 60000)) {
      fail('a selector or an object with a selector and timeoutMs as an integer from 1 to 60000');
    }
  } else if (action === 'fill' || action === 'select') {
    if (!twoStrings(value)) fail(`${action} with [selector, value] as two strings`);
  } else if (action === 'reload') {
    if (value !== true) fail('{"reload":true}');
  } else if (action === 'expect' || action === 'download') {
    if (!plain(value) || !caption(value.label) || !text(value.selector)) fail('a short label and a selector');
    if (action === 'expect') {
      const field = measurement(value);
      if (!field || Object.keys(value).length !== 3 || (field === 'visible' && value.visible !== true)
        || (field === 'checked' && typeof value.checked !== 'boolean')
        || (field === 'text' && !text(value.text)) || (field === 'value' && typeof value.value !== 'string')) {
        fail('one of text, value, checked (true or false) or visible (true) next to label and selector');
      }
    } else {
      const extensions = downloadExtensions(value.extension);
      if (!only(value, ['label', 'selector', 'extension', 'minBytes', 'open']) || extensions.length < 1 || extensions.length > 4
        || new Set(extensions).size !== extensions.length
        || !extensions.every((extension) => typeof extension === 'string' && /^[a-z0-9]{1,12}$/.test(extension))) {
        fail('a lowercase download extension such as png, or a list of 1 to 4 distinct lowercase extensions, without dots');
      }
      if (value.minBytes !== undefined && (!Number.isSafeInteger(value.minBytes) || value.minBytes < 1)) fail('minBytes of at least 1');
      if (value.open !== undefined && !validOpen(value.open, extensions)) {
        fail('open set to true for a supported image, movie, font or JSON file, or positive width and height with optional durationMs for movies');
      }
    }
    return { step: index + 1, label: value.label.trim(), kind: action === 'expect' ? measurement(value) : 'download' };
  } else fail('click, tap, dblclick, hover, waitFor, press, fill, select, reload, restore, expect or download');
  return null;
}

export function readJourney(file, target) {
  if (!text(file)) throw new CliError('Pass --journey <file.json>.');
  let spec;
  try {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > MAX_FILE) throw new CliError('Pass a journey JSON file of at most 128 KiB.');
    spec = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error instanceof CliError) throw error;
    throw new CliError('Could not read the journey. Check the file and its JSON.');
  }
  if (!only(spec, ['title', 'steps']) || !caption(spec.title) || !Array.isArray(spec.steps) || !spec.steps.length || spec.steps.length > 64) {
    throw new CliError('A journey needs a title of 1 to 160 characters and an array of 1 to 64 steps.');
  }
  const checks = spec.steps.map(readStep).filter(Boolean);
  if (checks.at(-1)?.step !== spec.steps.length) throw new CliError('End the journey with an expect or download check.');
  if (checks.length > MAX_CHECKS || new Set(checks.map((check) => check.label)).size !== checks.length) {
    throw new CliError(`Use up to ${MAX_CHECKS} journey checks with a different label for each.`);
  }
  const backups = backupSteps(spec.steps, target);
  return { title: spec.title.trim(), steps: spec.steps, checks, backups };
}

// A failed journey must not stand in for the final screen matrix. The default
// path sits outside shots/. Supply --out to choose a different, new folder.
export function journeyDirectory(base, out) {
  if (out === undefined) {
    if (!base) return fs.mkdtempSync(path.join(os.tmpdir(), '100x-journey-'));
    fs.mkdirSync(base, { recursive: true, mode: 0o700 });
    return fs.mkdtempSync(path.join(base, 'run-'));
  }
  if (!text(out)) throw new CliError('Use --out with a new folder for the journey.');
  const dir = path.resolve(out);
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  try {
    fs.mkdirSync(dir, { mode: 0o700 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new CliError('The journey output folder already exists. Use --out with a new folder or omit it.');
  }
  return dir;
}

export function checkJourneyOptions(values, views) {
  for (const flag of ['steps', 'init-script', 'wait', 'label', 'resize-test', 'no-checks']) {
    if (values[flag] !== undefined) throw new CliError(`Use --journey without --${flag}. Each check captures its own screen.`);
  }
  if (values.matrix === 'all-rotate') throw new CliError('For a journey use --matrix all. Rotation is a separate screen check.');
  if (values.viewports !== undefined && values.matrix !== undefined) throw new CliError('A journey takes either --viewports or --matrix. Choose one.');
  if (values.viewports === '' || !views.length || views.some(({ w, h, dpr }) => !w || !h || !dpr || !Number.isFinite(dpr)) ||
    new Set(views.map(({ w, h, dpr }) => `${w}x${h}@${dpr}`)).size !== views.length) {
    throw new CliError('A journey needs distinct positive viewport sizes and device pixel ratios.');
  }
}

// A caption describes the intention. These fixed words describe what Chromium
// actually found. A selector must resolve to one element, including on mobile.
const words = {
  text: 'Displayed text matched',
  value: 'Form value matched',
  checked: 'Checked state matched',
  visible: 'Element was visible',
};
const normalize = (s) => s.replace(/\s+/gu, ' ').trim();
const expected = (expect, field) => field === 'text' ? normalize(expect.text) : expect[field];
const stepFailure = (detail) => ({ check: 'stepFailed', severity: 'broken', sel: '', text: '', detail });

// Check the same node that Chromium scrolled to and measured. An app can
// replace its status while loading a file. In that case start a fresh reading
// within the original deadline, without replaying the action.
async function reading(locator, field, deadline, { scroll = true } = {}) {
  const remaining = () => Math.max(1, deadline - Date.now());
  const element = await locator.elementHandle({ timeout: remaining() });
  try {
    if (scroll) await element.scrollIntoViewIfNeeded({ timeout: remaining() });
    const painted = await element.evaluate((node, timeoutMs) => {
      const shown = () => node.isConnected && node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
      if (!shown()) return false;
      return new Promise((resolve) => {
        const observer = new globalThis.IntersectionObserver(([{ intersectionRect }]) => {
          clearTimeout(timeout);
          observer.disconnect();
          resolve(shown() && intersectionRect.width > 0 && intersectionRect.height > 0);
        });
        const timeout = setTimeout(() => {
          observer.disconnect();
          resolve(false);
        }, timeoutMs);
        observer.observe(node);
      });
    }, remaining());
    if (!painted) return null;
    let value = true;
    if (field === 'text') value = normalize(await element.innerText());
    if (field === 'value') value = await element.inputValue();
    if (field === 'checked') value = await element.isChecked();
    return await element.isVisible() ? value : null;
  } catch (error) {
    if (await element.evaluate((node) => !node.isConnected)) return null;
    throw error;
  } finally {
    await element.dispose();
  }
}

async function match(page, expect) {
  const locator = page.locator(expect.selector);
  const field = measurement(expect);
  const wanted = expected(expect, field);
  const deadline = Date.now() + 5000;
  await locator.waitFor({ state: 'visible', timeout: 5000 });
  let error;
  do {
    let actual;
    try {
      actual = await reading(locator, field, deadline);
    } catch (cause) {
      // A final retry can run out of time while scrolling or acquiring the
      // element. Keep the last measured mismatch when there was one.
      if (error && cause.name === 'TimeoutError') break;
      throw cause;
    }
    if (actual === wanted) return { detail: words[field] };
    if (actual === null) error ??= 'The check needs an element visible on screen.';
    else if (field === 'text' && actual.toLowerCase() === wanted.toLowerCase()) error = 'Displayed text differs only in capitalization.';
    else error = 'The visible element did not match the expectation.';
    const remaining = deadline - Date.now();
    if (remaining > 0) await page.waitForTimeout(Math.min(100, remaining));
  } while (Date.now() < deadline);
  return { error };
}

// The app can replace a success message with an error while the screen
// settles. Read the captured state once, without trying to restore it.
async function confirmExpectation(page, expect) {
  const locator = page.locator(expect.selector);
  const field = measurement(expect);
  try {
    if (await locator.isVisible()) {
      const actual = await reading(locator, field, Date.now() + 1500, { scroll: false });
      if (actual === expected(expect, field)) return null;
    }
  } catch {
    // A detached screen or ambiguous selector can expose private page text.
    return stepFailure('Could not confirm the expectation at capture. Check the screen and the selector.');
  }
  return stepFailure('The result changed or left the screen during capture. Check for a lasting result.');
}

// No filename from a web page is ever used as a path. Test the temporary file
// Chromium received and discard it. A matching prefix does not validate a file.
const signatures = new Map([
  ['png', '89504e470d0a1a0a'], ['jpg', 'ffd8ff'], ['jpeg', 'ffd8ff'], ['pdf', '255044462d'],
  ['ttf', '00010000'], ['woff', '774f4646'], ['woff2', '774f4632'], ['webm', '1a45dfa3'],
]);

function mp4Header(prefix, bytes) {
  // The box starts with 8 header bytes, a major brand and a minor version.
  const size = prefix.readUInt32BE(0);
  return prefix.toString('latin1', 4, 8) === 'ftyp' && size >= 16 && size <= bytes && size % 4 === 0;
}

function measureDownload(file, name, { extension, minBytes = 1 }) {
  const extensions = downloadExtensions(extension);
  const lowerName = name.toLowerCase();
  const format = extensions.find((candidate) => lowerName.endsWith(`.${candidate}`));
  if (!format) {
    const expected = extensions.map((candidate) => `.${candidate}`).join(' or ');
    return { error: `The downloaded file did not end in ${expected}.` };
  }
  const bytes = fs.statSync(file).size;
  if (bytes < minBytes) return { error: `The download contained ${bytes} bytes. Expected at least ${minBytes}.` };
  const signature = signatures.get(format);
  const hasHeader = Boolean(signature) || format === 'mp4';
  if (hasHeader) {
    const prefix = Buffer.alloc(signature ? signature.length / 2 : 16);
    const fd = fs.openSync(file, 'r');
    try {
      const read = fs.readSync(fd, prefix);
      if (read !== prefix.length || !(signature ? prefix.toString('hex') === signature : mp4Header(prefix, bytes))) {
        return { error: `The file header did not match ${format.toUpperCase()}.` };
      }
    } finally {
      fs.closeSync(fd);
    }
  }
  const detail = `${format.toUpperCase()} ${hasHeader ? 'header' : 'extension'} · ${bytes.toLocaleString('en-US')} bytes`;
  return { detail, bytes, format, ...(hasHeader ? { header: format } : {}) };
}

async function download(page, check, touch, backup) {
  const file = await fileEvent(page, check.selector, touch, 'download');
  if (!file) return { error: 'Could not confirm that the selected control produced the download.' };
  try {
    if (backup && !backup.accepts(page, file)) return { error: 'Restore needs a download from the original local app.' };
    const temp = await file.path();
    const measured = measureDownload(temp, file.suggestedFilename(), check);
    if (measured.error || !check.open) return measured;
    return await openDownload(page.context().browser(), temp, measured, check.open, backup?.keep);
  } finally {
    await file.delete();
  }
}

async function perform(page, step, touch, backup) {
  const [[action, value]] = Object.entries(step);
  switch (action) {
    case 'reload': await page.reload({ waitUntil: 'load' }); break;
    case 'fill': await page.locator(value[0]).fill(value[1]); break;
    case 'select': await page.locator(value[0]).selectOption({ value: value[1] }); break;
    case 'waitFor': {
      const { selector, timeoutMs } = typeof value === 'string' ? { selector: value } : value;
      await page.locator(selector).waitFor({ state: 'visible', timeout: timeoutMs });
      break;
    }
    case 'press': await page.keyboard.press(value); break;
    case 'tap': if (touch) await page.locator(value).tap(); else await page.locator(value).click(); break;
    case 'click':
    case 'dblclick':
    case 'hover': await page.locator(value)[action](); break;
    case 'expect': return match(page, value);
    case 'download': return download(page, value, touch, backup);
    case 'restore': return backup.restore(page, value, touch);
    default: throw new Error('Unsupported journey action');
  }
  return null;
}

export const pendingChecks = (journey) => journey.checks.map(({ step }) => ({ step, status: 'unreached' }));

export async function playJourney(page, journey, record, snap, target = page.url()) {
  const results = record.checks;
  const backup = journey.backups?.length ? backupFor(target) : null;
  let index = 0;
  for (const [i, step] of journey.steps.entries()) {
    const action = Object.keys(step)[0];
    const isCheck = action === 'expect' || action === 'download';
    let outcome;
    try {
      if (backup && !backup.sameApp(page.url())) outcome = { error: 'Restore needs the original local app for every step.' };
      else outcome = await perform(page, step, record.touch, action === 'restore' || journey.backups?.includes(i) ? backup : null);
    } catch (error) {
      const why = error.name === 'TimeoutError' ? 'timed out' : 'could not run';
      outcome = { error: `Step ${i + 1} (${action}) ${why}. Check the control and the page.` };
    }
    if (outcome?.error) {
      const problem = stepFailure(outcome.error);
      await snap(`step-${i + 1}-failed`, [problem]);
      results[index] = { ...results[index], status: isCheck ? 'failed' : 'unreached', detail: outcome.error, state: record.states.length - 1 };
      return;
    }
    // Record completed actions separately from the author's check label.
    // Never carry selectors, filenames, typed values or the backup forward.
    if (action === 'reload' || action === 'restore') {
      (results[index].precededBy ??= []).push(action);
    }
    if (i === 0 && action === 'waitFor') await snap('initial');
    if (isCheck) {
      const confirm = action === 'expect' ? () => confirmExpectation(page, step.expect) : undefined;
      const problem = await snap(`check-${index + 1}`, [], { confirm });
      if (problem) {
        results[index] = { ...results[index], status: 'failed', detail: problem.detail, state: record.states.length - 1 };
        return;
      }
      results[index] = { ...results[index], status: 'passed', ...outcome, state: record.states.length - 1 };
      index += 1;
    }
  }
}

export function summarizeJourney(journey, views) {
  let passed = 0;
  for (const view of views) {
    view.checks ??= pendingChecks(journey); // a viewport deadline can interrupt even the first navigation
    passed += view.checks.filter(({ status }) => status === 'passed').length;
  }
  return { title: journey.title, checks: journey.checks, passed, total: views.length * journey.checks.length };
}
