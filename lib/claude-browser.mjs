import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CliError } from './errors.mjs';
import { isWindows, killTree, stopBrowserWorker, windowsSystemDirectory } from './proc.mjs';

const LOOPBACK = '127.0.0.1';
const TARGET = /^http:\/\/127\.0\.0\.1:[0-9]{1,5}(?=[/?#]|$)/;

export function claudeShotTarget(value, base) {
  try {
    if (typeof value !== 'string' || /[\s\\]/u.test(value) || (!base && !TARGET.test(value))) throw new Error();
    const parsed = new URL(value, base);
    if (parsed.protocol !== 'http:' || parsed.hostname !== LOOPBACK || !parsed.port || parsed.port === '0' || parsed.username || parsed.password || (base && parsed.origin !== new URL(base).origin)) throw new Error();
    return parsed.href;
  } catch {
    throw new CliError(base ? 'A goto step must stay on the selected loopback origin and use no credentials.' : 'Claude shots needs an http://127.0.0.1:PORT target without credentials. Use a port other than 0 or 80.');
  }
}

export function claudeEvidenceUrl(value, base) {
  const { origin, pathname } = new URL(value, base);
  return origin + pathname;
}

const SELECTOR_STEPS = new Set(['click', 'tap', 'dblclick', 'hover', 'press', 'waitFor']);
const isWait = (value) => Number.isInteger(value) && value >= 0 && value <= 10000;

export function claudeShotOptions({ steps: inline, wait, label = 'run', out, sound, 'init-script': initScript }, url) {
  if (out !== undefined || initScript !== undefined || sound) throw new CliError('Claude shots writes muted captures to .100x/shots using --label. --out, --init-script and --sound are unavailable.');
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(label) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(label)) throw new CliError('Use a screenshot label with letters, digits, hyphens or underscores.');
  if (wait !== undefined && (/^\d+$/.test(wait) ? !isWait(Number(wait)) : !wait.trim())) throw new CliError('--wait needs a selector or a delay of at most 10000 ms.');
  let steps = [];
  if (inline !== undefined) {
    if (!/^\s*\[/.test(inline)) throw new CliError('Claude shots needs an inline JSON array for --steps.');
    try {
      steps = JSON.parse(inline);
    } catch {
      throw new CliError('Claude shots needs a valid inline JSON array for --steps.');
    }
  }
  for (const [index, step] of steps.entries()) {
    const [[action, value] = [], ...extra] = Object.entries(step ?? {});
    const text = typeof value === 'string';
    let valid = false;
    if (action === 'goto') valid = Boolean(claudeShotTarget(value, url));
    else if (SELECTOR_STEPS.has(action) || action === 'shot') valid = text && Boolean(value.trim());
    else if (action === 'fill') valid = Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === 'string');
    else if (action === 'type') valid = text;
    else if (action === 'wait') valid = isWait(value);
    else if (action === 'scroll') valid = Number.isFinite(value) || value === 'top' || value === 'bottom';
    else if (action === 'viewport') valid = text && /^[1-9]\d{0,3}x[1-9]\d{0,3}$/.test(value);
    if (!valid || extra.length) throw new CliError(`Unsupported or invalid Claude shots action at step ${index + 1}. Use goto, click, tap, dblclick, hover, fill, press, type, wait, waitFor, scroll, viewport or shot.`);
  }
  return { label, steps };
}

// A fresh environment also keeps Playwright's Selenium, proxy, debug and browser-path
// overrides from taking effect. Browser state and artifacts live in an invocation directory.
export function browserEnvironment(home) {
  const system = windowsSystemDirectory();
  if (isWindows && !system) throw new CliError('Could not locate the Windows System32 directory for the Claude browser.');
  const node = path.dirname(process.execPath);
  return {
    HOME: home, USERPROFILE: home, TMPDIR: home, TMP: home, TEMP: home,
    XDG_CACHE_HOME: home, XDG_CONFIG_HOME: home, XDG_RUNTIME_DIR: home, LOCALAPPDATA: home,
    PATH: (system ? [system, node] : [node, '/usr/bin', '/bin']).join(path.delimiter),
    ...(system ? { SystemRoot: path.dirname(system), ComSpec: path.join(system, 'cmd.exe') } : {}),
  };
}

const workerPath = fileURLToPath(new URL('./matrix.mjs', import.meta.url));
const RUN_TIMEOUT_MS = 600_000;

async function waitForWorker(child, payload, timeoutMs) {
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (text) => { stderr += text.slice(0, Math.max(0, 8192 - stderr.length)); });
  child.stdin.on('error', () => {}); // The worker may exit while its input is in flight.
  const closed = once(child, 'close');
  let deadline;
  let interrupt;
  let terminate;
  const stopped = new Promise((_, reject) => {
    deadline = setTimeout(() => reject(new CliError(`Claude shots exceeded its ${timeoutMs / 1000} s time limit.`)), timeoutMs);
    interrupt = () => reject(new CliError('Claude shots was interrupted.', 130));
    terminate = () => reject(new CliError('Claude shots was interrupted.', 143));
    process.once('SIGINT', interrupt);
    process.once('SIGTERM', terminate);
  });
  child.stdin.end(payload);
  try {
    const [status] = await Promise.race([closed, stopped]);
    if (status !== 0) throw new CliError(stderr.trim() || 'The Claude screenshot browser stopped.');
  } catch (error) {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      stopBrowserWorker(child);
      let grace;
      try {
        await Promise.race([closed.catch(() => {}), new Promise((resolve) => { grace = setTimeout(resolve, 2000); })]);
      } finally {
        clearTimeout(grace);
        if (child.exitCode === null && child.signalCode === null) killTree(child.pid, { signal: 'SIGKILL', groupOnly: true });
      }
    }
    throw error;
  } finally {
    clearTimeout(deadline);
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', terminate);
    child.stdin.destroy();
    child.stderr.destroy();
    child.unref();
  }
}

export async function stageClaudeShots(options, installDir, publish, timeoutMs = RUN_TIMEOUT_MS) {
  const temp = fs.realpathSync(isWindows ? os.tmpdir() : '/tmp');
  const home = fs.mkdtempSync(path.join(temp, '100x.claude-shots-'));
  try {
    const outDir = path.join(home, 'shots');
    const payload = JSON.stringify({ ...options, outDir, claudeBrowser: installDir });
    const child = spawn(process.execPath, [workerPath, '--claude-worker'], {
      cwd: home, env: browserEnvironment(home), windowsHide: true,
      detached: !isWindows, stdio: ['pipe', 'ignore', 'pipe'],
    });
    await waitForWorker(child, payload, timeoutMs);
    return await publish(outDir);
  } finally {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  }
}

function proxyHeaders(headers, target, websocket) {
  const clean = { ...headers, host: target.host };
  delete clean.authorization;
  delete clean['proxy-authorization'];
  delete clean['proxy-connection'];
  if (!websocket) {
    delete clean.connection;
    delete clean.upgrade;
  }
  return clean;
}

// Keep every browser HTTP request within the selected origin, including requests that Playwright
// interception misses (such as the later hops of a redirect). The listener only lives for this run.
export async function claudeShotProxy(url) {
  const target = new URL(claudeShotTarget(url));
  const port = Number(target.port);
  const sockets = new Set();
  const tunnels = new WeakSet();
  const watch = (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    socket.on('error', () => {});
  };
  const destination = (request, websocket) => {
    try {
      const parsed = new URL(request.url, tunnels.has(request.socket) ? target : undefined);
      const protocol = websocket && parsed.protocol === 'ws:' ? 'http:' : parsed.protocol;
      if (protocol !== 'http:' || parsed.hostname !== LOOPBACK || Number(parsed.port || 80) !== port || parsed.username || parsed.password) return null;
      const local = new URL(target.origin);
      local.pathname = parsed.pathname;
      local.search = parsed.search;
      return local;
    } catch {
      return null;
    }
  };
  // Keep the connection address independent of the browser's request target.
  const forward = (request, local, websocket = false) => http.request({
    hostname: LOOPBACK, port, path: local.pathname + local.search,
    method: request.method, agent: false,
    headers: proxyHeaders(request.headers, target, websocket),
  });
  const server = http.createServer((request, response) => {
    const local = destination(request, false);
    if (!local || tunnels.has(request.socket)) return response.destroy();
    const upstream = forward(request, local);
    upstream.on('response', (incoming) => {
      const { location } = incoming.headers;
      if (location && incoming.statusCode >= 300 && incoming.statusCode < 400) {
        try {
          claudeShotTarget(location, local.href);
        } catch {
          incoming.destroy();
          response.destroy();
          return;
        }
      }
      response.writeHead(incoming.statusCode, incoming.headers);
      incoming.pipe(response);
      incoming.on('error', () => response.destroy());
    });
    upstream.on('error', () => response.destroy());
    response.once('close', () => upstream.destroy());
    request.pipe(upstream);
  });
  server.on('connection', watch);
  server.on('upgrade', (request, socket, head) => {
    const local = destination(request, true);
    if (!local || request.headers.upgrade?.toLowerCase() !== 'websocket') return socket.destroy();
    const upstream = forward(request, local, true);
    upstream.on('upgrade', (response, remote, pending) => {
      watch(remote);
      const headers = Object.entries(response.headersDistinct).flatMap(([name, values]) => values.map((value) => `${name}: ${value}`));
      socket.write(['HTTP/1.1 101 Switching Protocols', ...headers, '', ''].join('\r\n'));
      if (pending.length) socket.write(pending);
      if (head.length) remote.write(head);
      socket.once('close', () => remote.destroy());
      remote.once('close', () => socket.destroy());
      socket.pipe(remote).pipe(socket);
    });
    upstream.on('error', () => socket.destroy());
    upstream.on('response', (response) => {
      response.destroy();
      socket.destroy();
    });
    upstream.end();
  });
  server.on('connect', (request, socket, head) => {
    // Chromium can tunnel even a plain WebSocket through an HTTP proxy. Only an HTTP
    // upgrade on the selected port can proceed through this tunnel. TLS and HTTP are refused.
    if (request.url !== `${LOOPBACK}:${port}` || tunnels.has(socket)) return socket.destroy();
    tunnels.add(socket);
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head.length) socket.unshift(head);
    server.emit('connection', socket);
  });
  server.listen(0, LOOPBACK);
  await once(server, 'listening');
  return {
    address: `http://${LOOPBACK}:${server.address().port}`,
    close() {
      server.close();
      for (const socket of sockets) socket.destroy();
    },
  };
}
