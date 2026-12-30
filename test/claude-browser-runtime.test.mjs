import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { claudeShotTarget, stageClaudeShots } from '../lib/claude-browser.mjs';
import { isWindows, stopBrowserWorker } from '../lib/proc.mjs';

const fixture = process.env.X100_CLAUDE_BROWSER_FIXTURE;
const skip = !fixture && 'Set X100_CLAUDE_BROWSER_FIXTURE to a prepared isolated Claude browser folder.';
const phone = { name: 'phone', w: 390, h: 844, dpr: 1 };
const options = (url) => ({
  url, matrixName: 'custom', viewports: [phone], steps: [], checks: true, settleMs: 150, timeoutMs: 20000,
});

async function localServer(t, handler) {
  const server = http.createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return `http://127.0.0.1:${server.address().port}`;
}

function readEvidence(staged) {
  const read = (file) => fs.readFileSync(path.join(staged, file), 'utf8');
  const matrix = read('matrix.json');
  const text = fs.existsSync(path.join(staged, 'texts.txt')) ? read('texts.txt') : '';
  return {
    matrix: JSON.parse(matrix),
    evidence: [matrix, read('matrix.md'), read('contact-sheet.html'), text].join('\n'),
  };
}

test('Claude screenshot targets reject ports that cannot be recorded explicitly', () => {
  for (const address of ['http://127.0.0.1/', 'http://127.0.0.1:0/', 'http://127.0.0.1:80/', 'http://127.0.0.1:00080/']) {
    assert.throws(() => claudeShotTarget(address), /needs an http:\/\/127\.0\.0\.1:PORT target/);
  }
  assert.equal(claudeShotTarget('http://127.0.0.1:81/route?next=1#part'), 'http://127.0.0.1:81/route?next=1#part');
});

test('the browser supervisor stops its worker and the browser it starts', { timeout: 10000 }, async (t) => {
  const browser = "process.stdout.write('browser ready'); setInterval(() => {}, 1000);";
  const worker = spawn(process.execPath, ['-e', `
    require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(browser)}], {
      detached: process.platform !== 'win32', stdio: ['ignore', 'inherit', 'inherit'],
    });
    setInterval(() => {}, 1000);
  `], { detached: !isWindows, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  t.after(() => stopBrowserWorker(worker));
  const closed = once(worker, 'close');
  // The browser inherits the output pipe. It must exit before the worker's close event can fire.
  const [message] = await once(worker.stdout, 'data');
  assert.match(message.toString(), /browser ready/);
  stopBrowserWorker(worker);
  await closed;
});

test('scoped evidence retains routes and diagnostic counts without browser payloads', { skip, timeout: 20000 }, async (t) => {
  const requests = [];
  const url = await localServer(t, (req, res) => {
    requests.push(req.url);
    if (req.url.startsWith('/missing')) return res.writeHead(404).end();
    if (req.url.startsWith('/drop')) return req.socket.destroy();
    if (req.url.startsWith('/next')) return res.end('<!doctype html><main>Next view</main>');
    res.setHeader('content-type', 'text/html');
    res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
      <main id="route">First view</main><img src="/missing?token=image-secret" alt="Example image">
      <script>
        if (location.hash === '#initial-fragment-secret') document.querySelector('#route').textContent = 'Fragment used';
        console.error('console-secret');
        console.error('console-secret');
        throw new Error('page-error-secret');
      </script>`);
  });
  const target = `${url}/start?token=initial-query-secret#initial-fragment-secret`;
  const steps = [
    { goto: '/next?token=step-query-secret#step-fragment-secret' },
    { shot: 'next' },
    { goto: '/drop?token=failed-query-secret#failed-fragment-secret' },
  ];
  const { matrix, evidence } = await stageClaudeShots({ ...options(target), steps }, fixture, readEvidence);
  assert.equal(matrix.target, `${url}/start`);
  assert.deepEqual(matrix.recipe.steps, [{ goto: `${url}/next` }, { shot: 'next' }, { goto: `${url}/drop` }]);
  assert.match(evidence, /Fragment used/);
  assert.doesNotMatch(evidence, /(?:console|page-error|image|query|fragment)-secret/);
  assert.ok(requests.includes('/start?token=initial-query-secret'));
  assert.ok(requests.includes('/next?token=step-query-secret'));
  const [initial, next, failed] = matrix.viewports[0].states;
  assert.equal(next.name, 'next');
  assert.equal(failed.shot, null);
  assert.equal(failed.findings[0].check, 'stepFailed');
  const counts = Object.fromEntries(initial.findings.filter(({ check }) => check === 'console').map(({ detail, count }) => [detail, count]));
  assert.equal(counts['console.error'], 2);
  assert.equal(counts.pageerror, 1);
  assert.equal(counts['HTTP error response'], 1);
  assert.ok(initial.findings.some(({ check, detail }) => check === 'brokenImage' && detail === 'image did not load'));
});

test('a viewport deadline lets scoped capture continue to the next size', { skip, timeout: 35000 }, async (t) => {
  let visits = 0;
  const url = await localServer(t, (req, res) => {
    if (req.url === '/' && ++visits === 1) return;
    res.end('<!doctype html><main>Responsive view</main>');
  });
  const viewports = [phone, { ...phone, name: 'tablet', w: 820, h: 1180 }];
  const { matrix } = await stageClaudeShots({ ...options(url), viewports, viewportTimeoutMs: 8000 }, fixture, readEvidence);
  assert.match(matrix.viewports[0].states[0].findings[0].detail, /took longer than 8 s/);
  assert.equal(matrix.viewports[1].states[0].name, 'initial');
  assert.equal(visits, 2);
});

test('the scoped worker deadline stops a hung run before publication', { skip, timeout: 20000 }, async (t) => {
  let opened = false;
  const url = await localServer(t, () => { opened = true; });
  let published = false;
  await assert.rejects(stageClaudeShots(options(url), fixture, () => { published = true; }, 8000), /Claude shots exceeded its 8 s time limit/);
  assert.ok(opened);
  assert.equal(published, false);
});
