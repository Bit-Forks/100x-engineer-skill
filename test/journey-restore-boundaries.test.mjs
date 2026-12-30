import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { BIN, browserSkip as skip, sandbox } from './helpers.mjs';

const execute = promisify(execFile);
const marker = 'fixture-private-restore-value';
const filename = 'fixture-private-restore-name.json';
const payload = JSON.stringify({ value: marker });
const receiverReady = 'File receiver is ready';
const fileReceived = 'A file reached the receiver';
const frameInputClicked = 'The embedded file input was clicked';
const save = { download: { selector: '#save', label: 'Save', extension: 'json', open: true } };
const restore = { restore: '#open' };
const restored = { expect: { label: 'Restored', selector: '#status', text: 'Imported' } };
const next = { click: '#next' };

const blobSave = `<button id="save">Save settings</button>
  <script>
    document.querySelector('#save').onclick = () => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([${JSON.stringify(payload)}], { type: 'application/json' }));
      link.download = ${JSON.stringify(filename)};
      link.click();
    };
  </script>`;

const fileInput = `<input id="file" type="file" accept="application/json,.json" hidden>
  <script>
    const input = document.querySelector('#file');
    if (window !== window.top) {
      input.addEventListener('click', () => window.top.showFrameInput());
    }
    input.addEventListener('change', async () => {
      const [file] = input.files;
      if (!file) return;
      window.top.showFileReceived();
      if (await file.text() === ${JSON.stringify(payload)}) window.top.showImported();
    });
    window.top.showReceiverReady();
  </script>`;

function receiver(frame) {
  const chooserDocument = frame ? "document.querySelector('iframe').contentDocument" : 'document';
  return `<button id="open">Restore settings</button>
    <p id="status">Preparing the file receiver</p>
    <p id="received" hidden>${fileReceived}</p>
    <p id="frame-click" hidden>${frameInputClicked}</p>
    <script>
      const restoreStatus = document.querySelector('#status');
      window.showReceiverReady = () => { restoreStatus.textContent = ${JSON.stringify(receiverReady)}; };
      window.showImported = () => { restoreStatus.textContent = 'Imported'; };
      window.showFileReceived = () => { document.querySelector('#received').hidden = false; };
      window.showFrameInput = () => { document.querySelector('#frame-click').hidden = false; };
      document.querySelector('#open').onclick = () => ${chooserDocument}.querySelector('#file').click();
    </script>
    ${frame ? `<iframe title="Embedded file receiver" src="${frame}"></iframe>` : fileInput}`;
}

function page(body) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="icon" href="data:,">
    <title>Settings</title>
    <style>body{font:18px system-ui;padding:20px}button,a{display:inline-block;font:inherit;padding:12px}iframe{height:60px}</style>
    <main><h1>Settings</h1>${body}</main></html>`;
}

async function serve(t, routes) {
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    if (!Object.hasOwn(routes, request.url)) {
      response.writeHead(404).end();
      return;
    }
    const route = routes[request.url];
    if (typeof route === 'function') route(response);
    else response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(route);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { origin: `http://127.0.0.1:${server.address().port}`, requests };
}

async function runJourney(t, target, steps, box = sandbox()) {
  t.after(box.cleanup);
  const recipe = path.join(box.project, 'journey.json');
  const out = path.join(box.project, 'report');
  fs.writeFileSync(recipe, JSON.stringify({ title: 'Restore settings', steps: [...steps, restore, restored] }));
  const args = ['shots', target, '--journey', recipe, '--out', out, '--viewports', '800x600', '--json'];
  const result = await execute(process.execPath, [BIN, ...args], {
    cwd: box.project, env: { ...process.env, ...box.env }, timeout: 60000,
  }).then(
    ({ stdout, stderr }) => ({ code: 0, stdout, stderr }),
    (error) => {
      if (typeof error.code !== 'number') throw error;
      return { code: error.code, stdout: error.stdout, stderr: error.stderr };
    },
  );
  assert.ok(result.stdout.startsWith('{'), result.stderr || result.stdout);
  const matrix = JSON.parse(result.stdout);
  const report = fs.readFileSync(path.join(out, 'journey.html'), 'utf8');
  const texts = fs.readFileSync(path.join(out, 'texts.txt'), 'utf8');
  for (const secret of [marker, filename, Buffer.from(payload).toString('base64')]) {
    assert.ok(![result.stdout, result.stderr, report, texts].some((value) => value.includes(secret)), 'the journey exposed its input');
  }
  return { code: result.code, view: matrix.viewports[0], texts };
}

function assertBlocked({ code, view, texts }) {
  assert.equal(code, 1);
  assert.ok(!view.checks.some(c => c.precededBy?.includes('restore')), 'never claim a blocked transfer');
  assert.notEqual(view.checks.at(-1).status, 'passed');
  assert.ok(texts.includes(receiverReady), 'the receiver loaded');
  assert.ok(!texts.includes(fileReceived), 'the receiver must never see a selected file');
}

test('a same-origin page can restore the recorded JSON after navigation', { skip }, async (t) => {
  const app = await serve(t, {
    '/': page(`${blobSave}<a id="next" href="/receiver">Continue to restore</a>`),
    '/receiver': page(receiver()),
  });
  const result = await runJourney(t, `${app.origin}/`, [save, next]);
  assert.equal(result.code, 0, JSON.stringify(result.view.checks));
  assert.equal(result.view.checks[0].status, 'passed');
  assert.equal(result.view.checks.at(-1).status, 'passed');
  assert.ok(app.requests.includes('/receiver'));
  assert.ok(result.texts.includes(fileReceived));
});

test('restore rejects a receiver on another loopback port', { skip }, async (t) => {
  const other = await serve(t, { '/receiver': page(receiver()) });
  const app = await serve(t, {
    '/': page(`${blobSave}<a id="next" href="${other.origin}/receiver">Continue to restore</a>`),
  });
  const result = await runJourney(t, `${app.origin}/`, [save, next]);
  assert.equal(result.view.checks[0].status, 'passed');
  assert.ok(other.requests.includes('/receiver'));
  assertBlocked(result);
});

test('restore rejects a different local file page', { skip }, async (t) => {
  const box = sandbox();
  const target = path.join(box.project, 'start.html');
  fs.writeFileSync(target, page(`${blobSave}<a id="next" href="receiver.html">Continue to restore</a>`));
  fs.writeFileSync(path.join(box.project, 'receiver.html'), page(receiver()));
  const result = await runJourney(t, target, [save, next], box);
  assert.equal(result.view.checks[0].status, 'passed');
  assertBlocked(result);
});

test('restore rejects an attachment downloaded from a different origin', { skip }, async (t) => {
  const other = await serve(t, {
    '/export': (response) => response.writeHead(200, {
      'content-type': 'application/json', 'content-disposition': `attachment; filename="${filename}"`,
    }).end(payload),
  });
  const app = await serve(t, { '/': page(`<a id="save" href="${other.origin}/export">Save settings</a>${receiver()}`) });
  const result = await runJourney(t, `${app.origin}/`, [save]);
  assert.ok(other.requests.includes('/export'), 'Chromium requested the attachment');
  assert.equal(result.view.checks[0].detail, 'Restore needs a download from the original local app.');
  assertBlocked(result);
});

test('restore rejects a chooser opened by a same-origin iframe', { skip }, async (t) => {
  const app = await serve(t, {
    '/': page(`${blobSave}${receiver('/frame')}`),
    '/frame': page(fileInput),
  });
  const result = await runJourney(t, `${app.origin}/`, [save]);
  assert.equal(result.view.checks[0].status, 'passed');
  assert.ok(app.requests.includes('/frame'));
  assert.ok(result.texts.includes(frameInputClicked), 'the button reached the framed file input');
  assertBlocked(result);
});

test('restore rejects a different origin reached by an initial redirect', { skip }, async (t) => {
  const other = await serve(t, { '/landed': page(`${blobSave}${receiver()}`) });
  const app = await serve(t, {
    '/': (response) => response.writeHead(302, { location: `${other.origin}/landed` }).end(),
  });
  const result = await runJourney(t, `${app.origin}/`, [save]);
  assert.ok(app.requests.includes('/'));
  assert.ok(other.requests.includes('/landed'));
  assertBlocked(result);
});
