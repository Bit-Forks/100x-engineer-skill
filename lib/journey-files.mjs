import { CliError } from './errors.mjs';

// Chromium exposes the source element and address of a download request as
// navigation starts. Record it while the selected control's click is being
// dispatched, or when that click itself follows a link's default action.
function watchDownloads(control) {
  const view = control.ownerDocument.defaultView;
  const controller = new AbortController();
  const { signal } = controller;
  let click;
  let link;
  const requests = [];
  view.addEventListener('click', (event) => {
    const path = event.composedPath();
    if (!event.isTrusted || !path.includes(control)) return;
    click = event;
    link = path.find((node) => node.matches?.('a[href], area[href]'));
  }, { capture: true, signal });
  view.navigation?.addEventListener('navigate', (event) => {
    if (!event.isTrusted || (event.downloadRequest === null && event.destination.sameDocument)) return;
    const fromClick = click?.eventPhase > 0 || (link && event.sourceElement === link && event.userInitiated);
    requests.push({ event, fromClick: Boolean(fromClick) });
  }, { signal });
  return {
    requests: () => requests.filter(({ event }) => !event.defaultPrevented).map(({ event, fromClick }) => ({
      fromClick,
      url: event.destination.url,
      name: event.downloadRequest,
    })),
    stop: () => controller.abort(),
  };
}

const matchesDownload = (file, request) => file.url() === request.url && (!request.name || file.suggestedFilename() === request.name);

async function controlDownload(page, control, action) {
  const watch = await control.evaluateHandle(watchDownloads);
  const requests = () => watch.evaluate((observer) => observer.requests()).catch(() => []);
  const files = [];
  const remember = (file) => files.push(file);
  page.on('download', remember);
  try {
    await control[action]();
    const activated = (await requests()).filter(({ fromClick }) => fromClick);
    if (activated.length !== 1) return null;
    const match = (file) => matchesDownload(file, activated[0]);
    const file = files.find(match) ?? await page.waitForEvent('download', { predicate: match, timeout: 15000 }).catch((error) => {
      if (error.name === 'TimeoutError') return null;
      throw error;
    });
    if (!file) return null;
    const matching = (await requests()).filter((request) => matchesDownload(file, request));
    if (files.filter(match).length !== 1 || matching.length !== 1 || !matching[0].fromClick) return null;
    return file;
  } finally {
    page.off('download', remember);
    await watch.evaluate((observer) => observer.stop()).catch(() => {});
    await watch.dispose().catch(() => {});
  }
}

export async function fileEvent(page, selector, touch, event) {
  const control = page.locator(selector);
  const action = touch ? 'tap' : 'click';
  await control[action]({ trial: true });
  if (event === 'download') return controlDownload(page, control, action);
  const [file] = await Promise.all([
    page.waitForEvent(event, { timeout: 10000 }),
    control[action](),
  ]);
  return file;
}

// A restore has no path, name or input data in the recipe. It consumes only
// the most recent download, and the next check must inspect the app.
export function backupSteps(steps, target) {
  const planned = [];
  let previous = -1;
  let needsCheck = false;
  for (const [i, step] of steps.entries()) {
    if (step.download) {
      if (needsCheck) throw new CliError('Check the result of restore with an expect step before another download.');
      previous = i;
    }
    if (step.expect) needsCheck = false;
    if (!step.restore) continue;
    const download = steps[previous]?.download;
    const formats = [download?.extension].flat();
    if (download?.open !== true || formats.length !== 1 || formats[0] !== 'json') {
      throw new CliError(`Journey step ${i + 1} needs a new JSON download with open set to true before restore.`);
    }
    planned.push(previous);
    previous = -1;
    needsCheck = true;
  }
  if (needsCheck) throw new CliError('Follow restore with an expect step that checks the result.');
  if (planned.length && target !== undefined && !local(target)) {
    throw new CliError('Restore needs a local file or a loopback web address without credentials.');
  }
  return planned;
}

function parse(address) {
  try {
    return new URL(address);
  } catch {
    return null;
  }
}

function local(address) {
  const url = parse(address);
  if (!url || url.username || url.password) return null;
  if (url.protocol === 'file:') return !url.host ? url : null;
  return ['http:', 'https:'].includes(url.protocol) && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) ? url : null;
}

// Scope is per viewport. A different file is a different app even though
// file URLs all have the same opaque origin. Never forward a local file URL.
export function backupFor(target) {
  const source = local(target);
  const sameApp = (address) => {
    const url = local(address);
    if (!source || !url || source.origin !== url.origin) return false;
    return source.protocol !== 'file:' || source.pathname === url.pathname;
  };
  const allowedDownload = (address) => {
    const url = parse(address);
    if (!url || !source) return false;
    if (url.protocol === 'blob:') return source.origin === url.origin;
    return source.protocol !== 'file:' && sameApp(address);
  };
  let saved;
  return {
    sameApp,
    accepts(page, file) {
      return sameApp(page.url()) && file.page() === page && allowedDownload(file.url());
    },
    keep(bytes) {
      saved = bytes;
    },
    async restore(page, selector, touch) {
      const error = 'Restore needs a file chooser in the original local app, outside any frame.';
      if (!saved || !sameApp(page.url())) return { error };
      const chooser = await fileEvent(page, selector, touch, 'filechooser');
      if (await chooser.element().ownerFrame() !== page.mainFrame() || !sameApp(page.url())) return { error };
      const buffer = saved;
      saved = undefined;
      await chooser.setFiles({ name: 'backup.json', mimeType: 'application/json', buffer });
      return null;
    },
  };
}
