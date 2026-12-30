import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { inspectClaudeBrowser } from '../lib/playwright.mjs';

const BIN = fileURLToPath(new URL('../bin/100x.mjs', import.meta.url));
const BROWSER_FIXTURE = process.env.X100_CLAUDE_BROWSER_FIXTURE;

function box(t) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), '100x-claude-shots-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const home = path.join(dir, 'home');
  const project = path.join(dir, 'project');
  fs.mkdirSync(home);
  fs.mkdirSync(project);
  const env = {
    PATH: process.env.PATH, HOME: home, USERPROFILE: home,
    ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    X100_HOME: path.join(dir, 'ignored-home'),
    PLAYWRIGHT_BROWSERS_PATH: path.join(dir, 'ignored-browser-cache'),
    X100_PLAYWRIGHT_FROM: project,
    PLAYWRIGHT_HOST_PLATFORM_OVERRIDE: 'ignored-platform',
  };
  const run = async (...args) => {
    const child = spawn(process.execPath, [BIN, 'claude', ...args], { cwd: project, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', (data) => { out += data; });
    child.stderr.on('data', (data) => { err += data; });
    const [code] = await once(child, 'close');
    return { code, out, err };
  };
  return { dir, home, project, run, env };
}

async function ready(run) {
  for (const args of [['prepare'], ['init', '--no-git']]) {
    const result = await run(...args);
    assert.equal(result.code, 0, result.err);
  }
}

async function localServer(t, handler) {
  const server = http.createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const { port } = server.address();
  return { server, url: `http://127.0.0.1:${port}`, ws: `ws://127.0.0.1:${port}` };
}

function fakeProjectPlaywright(project) {
  const fake = path.join(project, 'node_modules', 'playwright');
  fs.mkdirSync(fake, { recursive: true });
  fs.writeFileSync(path.join(fake, 'package.json'), '{"name":"playwright","version":"1.65.1"}');
  fs.writeFileSync(path.join(fake, 'index.js'), 'require("fs").writeFileSync("playwright-ran", "bad"); module.exports = { chromium: {} };');
}

test('Claude browser checking has no side effects and ignores project and environment candidates', async (t) => {
  const { home, project, dir, run } = box(t);
  fakeProjectPlaywright(project);
  const checked = await run('browsers', '--check');
  assert.equal(checked.code, 1, checked.err);
  assert.match(checked.out, /browser unavailable/);
  assert.deepEqual(fs.readdirSync(home), []);
  assert.ok(!fs.existsSync(path.join(project, 'playwright-ran')));
  await ready(run);
  const shot = await run('shots', 'http://127.0.0.1:1234', '--viewports', '390x844@3');
  assert.equal(shot.code, 1);
  assert.match(shot.err, /pinned Claude browser is unavailable/);
  assert.ok(!fs.existsSync(path.join(project, 'playwright-ran')));
  assert.deepEqual(fs.readdirSync(path.join(project, '.100x', 'shots')), []);
  assert.ok(!fs.existsSync(path.join(dir, 'ignored-home')));
});

test('Claude shots rejects unsafe destinations, steps and explicit output paths before requiring a browser', async (t) => {
  const { dir, project, run } = box(t);
  await ready(run);
  const local = 'http://127.0.0.1:1234/';
  const foreign = 'http://127.0.0.1:1235/';
  const file = path.join(dir, 'steps.json');
  fs.writeFileSync(file, '[{"shot":"fixture"}]');
  for (const args of [
    ['/tmp'], ['file:///tmp/index.html'], ['http://localhost:1234/'], ['http://127.0.0.1/'], ['http://127.0.0.1:0/'], ['http://user:pass@127.0.0.1:1234/'],
    [local, '--steps', file], [local, '--init-script', file], [local, '--out', dir], [local, '--label', '../out'],
    [local, '--steps', JSON.stringify([{ goto: foreign }])], [local, '--steps', '[{"goto":"file:///tmp/index.html"}]'],
    [local, '--steps', '[{"eval":"throw new Error()"}]'], [local, '--steps', '[{"setInputFiles":["#file","/tmp/file"]}]'],
    [local, '--steps', '[{"shot":"x","click":"body"}]'], [local, '--viewports', ',,'], [local, '--viewports', '390x844,390x844@1'],
  ]) {
    const shot = await run('shots', ...args);
    assert.equal(shot.code, 1, args.join(' '));
    assert.doesNotMatch(shot.err, /browser is unavailable/, args.join(' '));
  }
  assert.deepEqual(fs.readdirSync(path.join(project, '.100x', 'shots')), []);
  assert.equal(fs.readFileSync(file, 'utf8'), '[{"shot":"fixture"}]');
});

test('Claude uses the isolated pin and captures app states without reaching another loopback origin', {
  skip: BROWSER_FIXTURE ? false : 'Set X100_CLAUDE_BROWSER_FIXTURE to a prepared isolated Claude browser folder.',
}, async (t) => {
  const { home, project, run, env } = box(t);
  await ready(run);
  const dir = path.join(home, '.100x', 'claude-browser');
  fs.cpSync(BROWSER_FIXTURE, dir, { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
  assert.ok(inspectClaudeBrowser(dir));
  fakeProjectPlaywright(project);
  const received = [];
  const other = await localServer(t, (req, res) => {
    received.push(req.url);
    res.end('other');
  });
  other.server.on('upgrade', (req, socket) => { received.push(req.url); socket.destroy(); });
  other.server.on('connect', (req, socket) => { received.push(req.url); socket.destroy(); });
  env.SELENIUM_REMOTE_URL = other.url;
  const localRequests = [];
  const app = await localServer(t, (req, res) => {
    localRequests.push({ url: req.url, authorization: req.headers.authorization });
    if (req.url === '/redirect-out') { res.writeHead(302, { location: `${other.url}/redirected` }).end(); return; }
    if (req.url === '/redirect-in') { res.writeHead(302, { location: '/ok' }).end(); return; }
    if (req.url === '/credentials') { res.writeHead(302, { location: `http://user:pass@${app.url.split('//')[1]}/never` }).end(); return; }
    if (req.url === '/ok') { res.end('Same origin response'); return; }
    if (req.url === '/style.css') { res.writeHead(200, { 'content-type': 'text/css' }).end('button { min-height: 48px; color: teal; }'); return; }
    res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html>
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Local screenshot fixture</title><link rel="stylesheet" href="/style.css">
      <main><p id="status">Fixture ready</p><p id="socket"></p><button id="go">Show detail</button><input id="field" aria-label="Search"></main>
      <script>
        const status = document.querySelector('#status');
        document.querySelector('#go').onclick = () => { status.textContent = 'Fixture detail'; };
        fetch('/redirect-in', { headers: { authorization: 'Bearer fixture' } }).then(r => r.text()).then(s => { status.textContent = s; });
        fetch('/redirect-out').catch(() => {});
        fetch('/credentials').catch(() => {});
        fetch('${other.url}/fetch').catch(() => {});
        new Image().src = '${other.url}/image';
        const socket = new WebSocket('${app.ws}/local-socket');
        socket.onmessage = ({ data }) => { document.querySelector('#socket').textContent = data; socket.close(); };
        new WebSocket('${other.ws}/external-socket');
      </script>`);
  });
  app.server.on('upgrade', (req, socket) => {
    localRequests.push({ url: req.url, authorization: req.headers.authorization });
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const message = Buffer.from('Same origin WebSocket');
    socket.write(Buffer.concat([Buffer.from([0x81, message.length]), message]));
    socket.end(Buffer.from([0x88, 0]));
  });
  const marker = path.join(home, 'core-loaded');
  const browserIndex = path.join(dir, 'node_modules', 'playwright-core', 'index.js');
  const originalIndex = fs.readFileSync(browserIndex);
  fs.writeFileSync(browserIndex, `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'loaded');`);
  const checked = await run('browsers', '--check');
  assert.equal(checked.code, 0, checked.err);
  const changed = await run('shots', `${app.url}/`, '--viewports', '390x844');
  assert.equal(changed.code, 1, changed.err);
  assert.match(changed.err, /Playwright files differ from the pin/);
  assert.ok(!fs.existsSync(marker));
  fs.writeFileSync(browserIndex, originalIndex);
  const steps = JSON.stringify([{ click: '#go' }, { fill: ['#field', 'Fixture search'] }, { waitFor: 'text=Fixture detail' }, { shot: 'detail' }]);
  const shot = await run('shots', `${app.url}/`, '--steps', steps, '--label', 'final', '--viewports', '390x844@3,844x390@2', '--resize-test', '--json');
  assert.equal(shot.code, 0, shot.err);
  const result = JSON.parse(shot.out);
  assert.deepEqual(result.viewports.map((view) => [view.width, view.height, view.dpr]), [[390, 844, 3], [844, 390, 2]]);
  assert.deepEqual(result.viewports[0].states.map((state) => state.name), ['initial', 'detail', 'rotated-844x390']);
  const out = path.join(project, '.100x', 'shots', 'final');
  for (const file of ['matrix.json', 'matrix.md', 'matrix.json.seal', 'contact-sheet.html', 'contact-sheet.png', 'texts.txt']) assert.ok(fs.statSync(path.join(out, file)).size > 0, file);
  const shotFile = path.join(out, result.viewports[0].states[1].shot);
  assert.equal(fs.readFileSync(shotFile).subarray(1, 4).toString(), 'PNG');
  assert.equal(result.claudeCapture.checks, true);
  assert.equal(result.claudeCapture.label, 'final');
  assert.equal(result.claudeCapture.artifacts[path.basename(shotFile)].sha256, createHash('sha256').update(fs.readFileSync(shotFile)).digest('hex'));
  const words = fs.readFileSync(path.join(out, 'texts.txt'), 'utf8');
  assert.match(words, /Fixture detail/);
  assert.match(words, /Same origin response/);
  assert.match(words, /Same origin WebSocket/);
  assert.ok(localRequests.some(({ url }) => url === '/style.css'));
  assert.ok(localRequests.some(({ url }) => url === '/local-socket'));
  assert.ok(localRequests.every(({ authorization }) => authorization === undefined));
  assert.ok(!localRequests.some(({ url }) => url === '/never'));
  assert.deepEqual(received, []);
  const redirect = await run('shots', `${app.url}/redirect-out`, '--label', 'blocked', '--viewports', '390x844', '--json');
  assert.equal(redirect.code, 1, redirect.err);
  assert.equal(JSON.parse(redirect.out).viewports[0].states[0].findings[0].check, 'navigation');
  assert.deepEqual(received, []);
  assert.ok(!fs.existsSync(path.join(project, 'playwright-ran')));
  const unrelated = path.join(out, 'reference.png');
  fs.copyFileSync(shotFile, unrelated);
  const retake = await run('shots', `${app.url}/`, '--label', 'final', '--viewports', '390x844@3', '--no-checks', '--json');
  assert.equal(retake.code, 0, retake.err);
  const screenshotOnly = JSON.parse(retake.out);
  assert.equal(screenshotOnly.claudeCapture.checks, false);
  assert.equal(screenshotOnly.claudeCapture.run, result.claudeCapture.run);
  assert.ok(!fs.existsSync(shotFile));
  assert.ok(!fs.existsSync(path.join(out, 'texts.txt')));
  assert.ok(fs.existsSync(unrelated));
  const initial = path.join(out, screenshotOnly.viewports[0].states[0].shot);
  fs.copyFileSync(unrelated, initial);
  const replaced = fs.readFileSync(initial);
  const previousSeal = fs.readFileSync(path.join(out, 'matrix.json.seal'), 'utf8');
  const collision = await run('shots', `${app.url}/`, '--label', 'final', '--viewports', '390x844@3', '--no-checks');
  assert.equal(collision.code, 1, collision.err);
  assert.match(collision.err, /contains an existing .*\.png outside its approved capture/);
  assert.deepEqual(fs.readFileSync(initial), replaced);
  assert.equal(fs.readFileSync(path.join(out, 'matrix.json.seal'), 'utf8'), previousSeal);
  assert.ok(!fs.existsSync(path.join(out, '.publishing')));
  assert.deepEqual(received, []);
});
