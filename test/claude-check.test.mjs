import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const BIN = fileURLToPath(new URL('../bin/100x.mjs', import.meta.url));
const execute = promisify(execFile);
const NOW = new Date().toISOString();
const CONTENT = JSON.stringify({ updated_at: NOW, items: ['PRIVATE_ITEM'] });
const TEST_OPTIONS = { timeout: 30000 };
const DIRECTORY_LINK = process.platform === 'win32' ? 'junction' : 'dir';

function sandbox(t) {
  const temp = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), '100x-claude-check-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const project = path.join(temp, 'project');
  const home = path.join(temp, 'home');
  const outside = path.join(temp, 'outside');
  fs.mkdirSync(project);
  fs.mkdirSync(home);
  fs.mkdirSync(outside);
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, X100_HOME: path.join(home, '.100x'),
    NODE_OPTIONS: '', X100_DEBUG: 'true',
  };
  delete env.NODE_TEST_CONTEXT;
  async function run(...args) {
    try {
      const { stdout, stderr } = await execute(process.execPath, [BIN, 'claude', 'check', ...args], {
        cwd: project, env, encoding: 'utf8', timeout: 5000, signal: t.signal,
        killSignal: 'SIGKILL', windowsHide: true,
      });
      return { status: 0, output: stdout + stderr };
    } catch (error) {
      if (typeof error.code !== 'number') throw error;
      return { status: error.code, output: error.stdout + error.stderr };
    }
  }
  function put(relative, data) {
    const file = path.join(project, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    return file;
  }
  return { project, home, outside, run, put };
}

function assertCheck(result, status, message) {
  assert.equal(result.status, status, result.output);
  assert.match(result.output, message);
  assert.doesNotMatch(result.output, /PRIVATE_|OPAQUE_|HTTP_SECRET/);
}

function gif(width = 32, height = width) {
  const bytes = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
  bytes.writeUInt16LE(width, 6);
  bytes.writeUInt16LE(height, 8);
  return bytes;
}

test('fresh checks nested local JSON fields and omits the values from its output', TEST_OPTIONS, async (t) => {
  const { put, run, home } = sandbox(t);
  const file = put('data/snapshot.json', JSON.stringify({
    meta: { collectedAt: NOW.replace('Z', '+00:00') },
    results: [{ list: ['PRIVATE_ITEM'] }],
  }));
  const ok = await run('fresh', file, '--max-age-hours=.5', '--field', 'meta.collectedAt', '--array', 'results.0.list');
  assertCheck(ok, 0, /pass {2}not-empty/);
  assert.doesNotMatch(ok.output, /\d{4}-\d{2}-\d{2}/);
  put('snapshot.json', JSON.stringify({ updated_at: Date.now() - 500 }));
  assertCheck(await run('fresh', './snapshot.json'), 0, /pass {2}fresh/);
  assert.deepEqual(fs.readdirSync(home), []);
});

test('fresh fails on stale, future, malformed and empty data without echoing input', TEST_OPTIONS, async (t) => {
  const { put, run } = sandbox(t);
  put('stale.json', JSON.stringify({ updated_at: new Date(Date.now() - 3600001).toISOString() }));
  put('future.json', JSON.stringify({ updated_at: Date.now() + 600000 }));
  put('invalid-date.json', '{"updated_at":"2026-02-31T12:00:00.000Z"}');
  put('invalid.json', '{"updated_at":"PRIVATE_PARSE_ERROR');
  put('invalid-encoding.json', Buffer.concat([Buffer.from('{"updated_at":"' + NOW + '","bad":"'), Buffer.from([255]), Buffer.from('"}')]));
  put('null.json', 'null');
  put('array-type.json', JSON.stringify({ updated_at: NOW, items: 'PRIVATE_NOT_ARRAY' }));
  put('empty.json', JSON.stringify({ updated_at: NOW, items: [] }));
  fs.truncateSync(put('oversized.json', ''), 4 * 1024 * 1024 + 1);
  const cases = [
    [['fresh', 'stale.json', '--max-age-hours', '1'], /timestamp is stale/],
    [['fresh', 'future.json'], /timestamp is in the future/],
    [['fresh', 'invalid-date.json'], /Expected an ISO timestamp/],
    [['fresh', 'invalid.json'], /FAIL {2}json/],
    [['fresh', 'invalid-encoding.json'], /FAIL {2}json/],
    [['fresh', 'null.json'], /FAIL {2}json/],
    [['fresh', 'array-type.json', '--array', 'items'], /Expected a non-empty array/],
    [['fresh', 'empty.json', '--array', 'items'], /Expected a non-empty array/],
    [['fresh', 'oversized.json'], /no larger than 4 MB/],
    [['fresh', 'future.json', '--max-age-hours', 'PRIVATE_INVALID_NUMBER'], /positive number/],
    [['fresh', 'future.json', '--field', 'updated_at', '--field', 'PRIVATE_DUPLICATE'], /supported options/],
    [['fresh', 'future.json', '--PRIVATE_UNKNOWN'], /supported options/],
  ];
  for (const [args, message] of cases) assertCheck(await run(...args), 1, message);
});

test('fresh confines reads to visible regular project files and visible own JSON keys', TEST_OPTIONS, async (t) => {
  const { put, project, outside, run } = sandbox(t);
  const external = path.join(outside, 'OPAQUE_OUTSIDE.json');
  fs.writeFileSync(external, CONTENT);
  fs.symlinkSync(external, path.join(project, 'OPAQUE_LINK.json'), 'file');
  fs.symlinkSync(outside, path.join(project, 'OPAQUE_DIRECTORY'), DIRECTORY_LINK);
  fs.linkSync(external, path.join(project, 'OPAQUE_HARD.json'));
  put('.PRIVATE_HIDDEN.json', CONTENT);
  put('credentials/PRIVATE_CONFIG.json', CONTENT);
  put('serviceAccount.json', CONTENT);
  put('data.json', JSON.stringify({
    updated_at: NOW,
    _PRIVATE_KEY: NOW,
    profile: { apiKey: [1], __proto__: null },
  }));
  const marker = path.join(project, 'ran-code');
  put('fixture.mjs', 'import fs from "node:fs"; fs.writeFileSync(' + JSON.stringify(marker) + ', "ran");');
  const inputs = [
    '../outside/OPAQUE_OUTSIDE.json', external, 'OPAQUE_LINK.json', 'OPAQUE_HARD.json',
    'OPAQUE_DIRECTORY/OPAQUE_OUTSIDE.json', '.PRIVATE_HIDDEN.json', 'credentials/PRIVATE_CONFIG.json',
    'serviceAccount.json', 'dir/../data.json', 'fixture.mjs',
  ];
  const fields = ['_PRIVATE_KEY', 'profile.__proto__.updated_at', 'profile.constructor', 'profile.apiKey'];
  const positive = await run('fresh', 'data.json');
  assertCheck(positive, 0, /pass {2}fresh/);
  for (const input of inputs) assertCheck(await run('fresh', input), 1, /project|local/);
  for (const field of fields) {
    assertCheck(await run('fresh', 'data.json', '--field', field), 1, /visible, non-sensitive JSON keys/);
  }
  assert.equal(fs.existsSync(marker), false);
});

test('fresh and assets make zero requests, including to a local redirect or SVG external reference', TEST_OPTIONS, async (t) => {
  const { put, run } = sandbox(t);
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    if (request.url === '/redirect') {
      response.writeHead(302, { location: '/target' });
      response.end();
    } else {
      response.setHeader('content-type', 'application/json');
      response.end(CONTENT);
    }
  });
  t.after(() => {
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    return closed;
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening', { signal: t.signal });
  const base = 'http://127.0.0.1:' + server.address().port;
  const credentials = base.replace('://', '://user:HTTP_SECRET@');
  put('snapshot.json', JSON.stringify({ updated_at: NOW, url: credentials + '/redirect' }));
  put('media/reference.svg', '<?xml version="1.0"?>\n<!-- comment -->\n' +
    '<!DOCTYPE svg [<!ENTITY example SYSTEM "' + base + '/entity">]>\n' +
    '<svg xmlns="http://www.w3.org/2000/svg"><image href="' + base + '/image"/><text>&example;</text></svg>');
  const cases = [
    [['fresh', base + '/redirect'], 1, /visible path/],
    [['fresh', credentials + '/redirect'], 1, /visible path/],
    [['assets', base + '/redirect'], 1, /visible path/],
    [['fresh', 'snapshot.json'], 0, /pass {2}fresh/],
    [['assets', 'media'], 0, /pass {2}opens/],
  ];
  for (const [args, status, message] of cases) assertCheck(await run(...args), status, message);
  assert.deepEqual(requests, []);
});

test('assets check headers, image size, duplicate content, frame dimensions, and both budgets', TEST_OPTIONS, async (t) => {
  const { put, run } = sandbox(t);
  put('valid/nested/run_01.gif', gif());
  put('valid/nested/run_02.gif', Buffer.concat([gif(), Buffer.from([0])]));
  put('valid/.hidden/PRIVATE_BAD.gif', 'PRIVATE_NOT_MEDIA');
  put('valid/node_modules/PRIVATE_BAD.gif', 'PRIVATE_NOT_MEDIA');
  put('valid/credentials/PRIVATE_BAD.gif', 'PRIVATE_NOT_MEDIA');
  // Header fixtures exercise each decoder without rendering or playing project media.
  put('valid/raster.png', Buffer.from('89504e470d0a1a0a0000000d494844520000002000000010080600000000000000', 'hex'));
  put('valid/raster.jpeg', Buffer.from('ffd8ffe00002ffc0000b080010002001011100ffd9', 'hex'));
  put('valid/raster.webp', Buffer.from('524946461600000057454250565038580a000000000000001f00000f0000', 'hex'));
  put('valid/vector.svg', Buffer.concat([Buffer.from([255, 254]), Buffer.from('<s:svg xmlns:s="http://www.w3.org/2000/svg"/>', 'utf16le')]));
  put('valid/tone.wav', Buffer.from('524946462600000057415645666d74201000000001000100401f0000803e00000200100064617461020000000000', 'hex'));
  put('valid/tone.mp3', Buffer.from('fffb9064', 'hex'));
  const ogg = Buffer.alloc(29);
  ogg.write('OggS');
  ogg[26] = 1;
  ogg[27] = 1;
  put('valid/tone.ogg', ogg);
  const model = Buffer.from('{"asset":{"version":"2.0"}} ');
  const glb = Buffer.alloc(20 + model.length);
  glb.write('glTF');
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(model.length, 12);
  glb.write('JSON', 16);
  model.copy(glb, 20);
  put('valid/model.glb', glb);
  put('wrong-headers/truncated.png', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  put('wrong-headers/inline.svg', '<html><svg/></html>');
  put('wrong-headers/empty.ogg', '');
  put('wrong-headers/broken.webp', 'RIFFbrokenWEBPVP8X');
  put('small/item.gif', gif(8));
  put('duplicate/OPAQUE_FIRST.gif', gif());
  put('duplicate/OPAQUE_SECOND.gif', gif());
  put('frames/run_01.gif', gif());
  put('frames/run_02.GIF', gif(64, 32));
  const oversized = put('file-budget/large.wav', '');
  fs.truncateSync(oversized, 33 * 1024 * 1024);
  put('total-budget/image.gif', gif());
  put('empty/notes.txt', 'no media');
  put(path.join('deep', ...Array(33).fill('sub'), 'picture.gif'), gif());
  const cases = [
    [['valid'], 0, /pass {2}sets/],
    [['wrong-headers'], 1, /FAIL {2}opens/],
    [['small'], 1, /FAIL {2}min-size/],
    [['small', '--min-px', '8'], 0, /pass {2}min-size/],
    [['duplicate'], 1, /FAIL {2}duplicates/],
    [['frames'], 1, /FAIL {2}sets/],
    [['file-budget', '--max-kb', '32768'], 1, /FAIL {2}file-budget/],
    [['total-budget', '--max-total-mb', '.00001'], 1, /FAIL {2}total-budget/],
    [['empty'], 1, /No supported media files found/],
    [['deep'], 1, /up to 32 levels deep/],
    [['valid', '--max-kb', 'Infinity'], 1, /positive number/],
  ];
  for (const [args, status, message] of cases) assertCheck(await run('assets', ...args), status, message);
});

test('assets reject linked files or scanned folders without disclosing their names', TEST_OPTIONS, async (t) => {
  const { put, project, outside, run } = sandbox(t);
  const external = path.join(outside, 'PRIVATE_OUTSIDE.gif');
  fs.writeFileSync(external, gif());
  put('media/ordinary.gif', gif());
  fs.symlinkSync(external, path.join(project, 'media/OPAQUE_SYMLINK.gif'), 'file');
  fs.mkdirSync(path.join(project, 'media-hard'));
  fs.linkSync(external, path.join(project, 'media-hard/OPAQUE_HARD.gif'));
  fs.symlinkSync(outside, path.join(project, 'OPAQUE_OUTSIDE_FOLDER'), DIRECTORY_LINK);
  const cases = ['media', 'media-hard', 'OPAQUE_OUTSIDE_FOLDER', '..'];
  for (const folder of cases) assertCheck(await run('assets', folder), 1, /links|visible path/);
});
