import fs from 'node:fs';

const types = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  mp4: 'video/mp4', webm: 'video/webm',
  ttf: 'font/ttf', woff: 'font/woff', woff2: 'font/woff2', json: 'application/json',
};

// Only decode known data formats. Never navigate to an exported document.
export function validOpen(open, extensions) {
  if (!extensions.every((ext) => Object.hasOwn(types, ext))) return false;
  if (open === true) return true;
  if (!open || typeof open !== 'object' || Array.isArray(open)) return false;
  const positive = (n) => Number.isSafeInteger(n) && n > 0;
  if (!positive(open.width) || !positive(open.height)) return false;
  if (!Object.keys(open).every((key) => ['width', 'height', 'durationMs'].includes(key))) return false;
  if (open.durationMs !== undefined) return positive(open.durationMs) && extensions.every((ext) => types[ext].startsWith('video/'));
  return extensions.every((ext) => /^(image|video)\//.test(types[ext]));
}

// This function runs only in an empty, offline browser context. Neither the
// app nor any page it opened can see the file input or change the measurements.
async function decode(input, type) {
  const { document, Image, FontFace } = globalThis;
  const file = input.files[0];
  if (type.startsWith('font/')) {
    await new FontFace('Downloaded', await file.arrayBuffer()).load();
    return true;
  }
  const source = URL.createObjectURL(file.slice(0, file.size, type));
  if (type.startsWith('image/')) {
    const image = new Image();
    image.src = source;
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight };
  }
  const clip = document.createElement('video');
  clip.muted = true;
  clip.preload = 'auto';
  const wait = (event) => new Promise((resolve, reject) => {
    clip.onerror = () => reject(new Error('Unreadable video'));
    clip.addEventListener(event, () => resolve(), { once: true });
  });
  const first = wait('loadeddata');
  clip.src = source;
  await first;
  if (!(clip.duration > 0 && Number.isFinite(clip.duration))) throw new Error('Missing duration');
  const last = wait('seeked');
  clip.currentTime = Math.max(clip.duration / 2, clip.duration - 0.05);
  await last;
  if (clip.readyState < 2 || !clip.videoWidth || !clip.videoHeight) throw new Error('Missing frame');
  return { width: clip.videoWidth, height: clip.videoHeight, durationMs: Math.round(clip.duration * 1000) };
}

async function inspect(browser, file, format, keepJson) {
  if (format === 'json') {
    const bytes = fs.readFileSync(file);
    JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    keepJson?.(bytes);
    return true;
  }
  const isolated = await browser.newContext({ offline: true, serviceWorkers: 'block' });
  let timer;
  try {
    const page = await isolated.newPage();
    page.setDefaultTimeout(10000);
    await page.setContent('<input type="file">');
    const input = page.locator('input');
    await input.setInputFiles(file);
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Decoder timed out')), 15000);
    });
    return await Promise.race([input.evaluate(decode, types[format]), deadline]);
  } finally {
    clearTimeout(timer);
    await isolated.close();
  }
}

export async function openDownload(browser, file, measured, expected, keepJson) {
  if (measured.bytes > 32 * 1024 * 1024) return { error: 'The file exceeds the 32 MiB limit for opening downloads.' };
  let opened;
  try {
    opened = await inspect(browser, file, measured.format, keepJson);
  } catch {
    return { error: `Could not open the downloaded ${measured.format.toUpperCase()} file.` };
  }
  let detail = measured.detail + (measured.format === 'json' ? ' · Parsed' : ' · Decoded');
  if (opened !== true) {
    detail += ` · ${opened.width} × ${opened.height}${opened.durationMs === undefined ? '' : ` · ${opened.durationMs} ms`}`;
    if (expected !== true && (opened.width !== expected.width || opened.height !== expected.height)) {
      return { error: `${detail}. Expected ${expected.width} × ${expected.height}.` };
    }
    if (expected.durationMs !== undefined && Math.abs(opened.durationMs - expected.durationMs) > 50) {
      return { error: `${detail}. Expected ${expected.durationMs} ms within 50 ms.` };
    }
  }
  return { ...measured, opened, detail };
}
