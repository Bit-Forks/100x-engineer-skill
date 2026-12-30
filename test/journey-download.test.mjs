import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { readJourney } from '../lib/journey.mjs';
import { browserSkip as skip, cli, sandbox } from './helpers.mjs';
import { gradientPng } from './png.mjs';

const formats = ['mp4', 'webm'];
const selector = '#save-clip';
const marker = 'fixture-download-marker';
// These tiny files contain only enough bytes to exercise the prefix checks.
const mp4 = Buffer.from('000000186674797069736f6d0000000069736f6d6d703431', 'hex');
const webm = Buffer.from('1a45dfa39f4286810142f7810142f2810442f381084282847765626d4287810442858102', 'hex');

function writeRecipe(box, extension, open) {
  const file = path.join(box.project, 'clip-journey.json');
  fs.writeFileSync(file, JSON.stringify({
    title: 'Clip export',
    steps: [{ download: { label: 'Save the clip', selector, extension, minBytes: 16, open } }],
  }));
  return file;
}

function runFixtures(t, fixtures, extension = formats, open) {
  const box = sandbox();
  t.after(box.cleanup);
  const recipe = writeRecipe(box, extension, open);
  const target = path.join(box.project, 'export.html');
  const out = path.join(box.project, 'report');
  const files = Object.fromEntries(fixtures.map(({ width, suffix, bytes }) => [width, {
    name: `${marker}.${suffix}`,
    url: `data:application/octet-stream;base64,${bytes.toString('base64')}`,
  }]));
  fs.writeFileSync(target, `<!doctype html><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>button{min-height:44px;font:18px sans-serif}</style>
    <button id="save-clip">Save clip</button>
    <script>
      const fixture = ${JSON.stringify(files)}[window.innerWidth];
      document.querySelector('button').onclick = () => {
        const link = document.createElement('a');
        link.download = fixture.name;
        link.href = fixture.url;
        link.click();
      };
    </script>`);
  const viewports = fixtures.map(({ width }) => `${width}x${width < 400 ? 844 : 600}`).join(',');
  const command = cli(['shots', target, '--journey', recipe, '--out', out, '--viewports', viewports, '--json'],
    { cwd: box.project, env: box.env });
  assert.ok(command.out.startsWith('{'), command.err || command.out);
  const html = fs.readFileSync(path.join(out, 'journey.html'), 'utf8');
  assert.ok(![command.out, command.err, html, ...fs.readdirSync(out)].some((value) => value.includes(marker)));
  return { code: command.code, matrix: JSON.parse(command.out), html };
}

test('download extensions accept the original string and ordered lists of one to four', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  for (const extension of ['png', ['webm'], ['webm', 'mp4'], ['mp4', 'webm', 'png', 'pdf']]) {
    const journey = readJourney(writeRecipe(box, extension));
    assert.deepEqual(journey.steps[0].download.extension, extension);
  }
});

test('opening a download is explicit and limited to supported data formats', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  for (const [extension, open] of [
    ['html', true], ['pdf', true], [['png', 'svg'], true], ['exe', true], ['jpg', false],
    ['jpeg', { width: 10 }], ['ttf', { width: 1, height: 2 }],
    ['png', { width: 1, height: 1, durationMs: 200 }], ['mp4', { width: 30, height: -2 }],
    ['webm', { width: 2, height: 2, durationMs: 0 }], ['png', { width: 2, height: 2, path: marker }],
  ]) {
    assert.throws(() => readJourney(writeRecipe(box, extension, open)), /step 1.*open/);
  }
  for (const ext of ['png', 'jpeg', 'jpg', 'ttf', 'woff', 'woff2', 'json', formats]) {
    assert.equal(readJourney(writeRecipe(box, ext, true)).steps[0].download.open, true);
  }
});

test('the exported image must open at the promised size, even if its PNG header is right', { skip }, (t) => {
  const good = gradientPng(108, 135);
  const { code, matrix, html } = runFixtures(t, [
    { width: 390, suffix: 'png', bytes: good },
    { width: 624, suffix: 'png', bytes: gradientPng(135, 108) },
    { width: 800, suffix: 'png', bytes: good.subarray(0, 40) },
  ], 'png', { width: 108, height: 135 });
  assert.equal(code, 1);
  const [yes, wrongSize, corrupt] = matrix.viewports.map((v) => v.checks[0]);
  assert.equal(yes.status, 'passed');
  assert.deepEqual(yes.opened, { width: 108, height: 135 });
  assert.equal(wrongSize.status, 'failed');
  assert.match(wrongSize.detail, /135 × 108.*108 × 135/);
  assert.equal(corrupt.status, 'failed');
  assert.match(corrupt.detail, /could not open.*PNG/i);
  assert.match(html, /108 × 135/);
});

test('the downloaded movie can be decoded and sought, and its duration can fail independently of its dimensions', { skip }, (t) => {
  // Four plain 32×24 frames. ffmpeg -f lavfi -i color=c=0xf6efdc:s=32x24:r=4:d=1
  // -threads 1 -c:v libvpx-vp9 -b:v 0 -crf 38 -an -map_metadata -1 -bitexact solid.webm
  const bytes = fs.readFileSync(new URL('./fixtures/solid.webm', import.meta.url));
  const fixtures = [{ width: 844, suffix: 'webm', bytes }];
  const spec = { width: 32, height: 24, durationMs: 1000 };
  const ok = runFixtures(t, fixtures, formats, spec);
  assert.equal(ok.code, 0);
  assert.deepEqual(ok.matrix.viewports[0].checks[0].opened, spec);
  assert.match(ok.html, /1000 ms/);
  const short = runFixtures(t, fixtures, formats, { ...spec, durationMs: 2000 });
  assert.equal(short.code, 1);
  assert.match(short.matrix.viewports[0].checks[0].detail, /1000 ms.*2000 ms/);
});

test('a downloaded JSON file must parse without putting any of its content in the report', { skip }, (t) => {
  const { matrix, code } = runFixtures(t, [
    { width: 480, suffix: 'json', bytes: Buffer.from(JSON.stringify({ value: marker })) },
    { width: 720, suffix: 'json', bytes: Buffer.from('{"name":"' + marker) },
  ], 'json', true);
  assert.equal(code, 1);
  assert.equal(matrix.journey.passed, 1);
  assert.equal(matrix.viewports[0].checks[0].opened, true);
  assert.match(matrix.viewports[1].checks[0].detail, /could not open.*JSON/i);
});

test('invalid download extension lists fail before running and keep recipe values private', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const invalid = [
    [], ['mp4', 'webm', 'png', 'jpg', 'pdf'], ['mp4', 'mp4'], ['mp4', 'WEBM'],
    ['mp4', ''], ['mp4', 42], ['mp4', null], ['mp4', ['webm']], ['mp4', 'a'.repeat(13)],
    ['mp4', '.webm'], ['mp4', '../' + marker], ['mp4', 'dir/webm'], ['mp4', 'dir\\webm'],
  ];
  for (const extension of invalid) {
    assert.throws(() => readJourney(writeRecipe(box, extension)), (error) => {
      assert.match(error.message, /Journey step 1.*lowercase download extension/);
      assert.ok(!error.message.includes(marker));
      return true;
    }, JSON.stringify(extension));
  }
  const recipe = writeRecipe(box, ['mp4', '../' + marker]);
  const target = path.join(box.project, 'export.html');
  fs.writeFileSync(target, '<!doctype html><p>Clip export</p>');
  const out = path.join(box.project, 'unused');
  const failed = cli(['shots', target, '--journey', recipe, '--out', out], { cwd: box.project, env: box.env });
  assert.equal(failed.code, 1, failed.err);
  assert.match(failed.err, /Journey step 1.*lowercase download extension/);
  assert.ok(!failed.err.includes(marker));
  assert.ok(!fs.existsSync(out));
});

test('one journey measures WebM and MP4 downloads on different screens', { skip }, (t) => {
  const { code, matrix, html } = runFixtures(t, [
    { width: 390, suffix: 'webm', bytes: webm },
    { width: 1024, suffix: 'MP4', bytes: mp4 },
  ]);
  assert.equal(code, 0, JSON.stringify(matrix));
  assert.equal(matrix.journey.passed, 2);
  assert.equal(matrix.journey.total, 2);
  assert.deepEqual(matrix.viewports.map(({ checks: [check] }) => [check.status, check.header, check.bytes, check.detail]), [
    ['passed', 'webm', webm.length, `WEBM header · ${webm.length} bytes`],
    ['passed', 'mp4', mp4.length, `MP4 header · ${mp4.length} bytes`],
  ]);
  assert.match(html, /WEBM header/);
  assert.match(html, /MP4 header/);
});

function mp4WithSize(size) {
  const bytes = Buffer.from(mp4);
  bytes.writeUInt32BE(size);
  return bytes;
}

test('a download needs an allowed suffix, enough bytes and the matching header', { skip }, (t) => {
  const lateTag = Buffer.from('0000001866726565667479700000000069736f6d6d703431', 'hex');
  const { code, matrix, html } = runFixtures(t, [
    { width: 640, suffix: 'zip', bytes: mp4 },
    { width: 704, suffix: 'mp4', bytes: lateTag },
    { width: 768, suffix: 'webm', bytes: mp4 },
    { width: 832, suffix: 'mp4', bytes: mp4WithSize(12) },
    { width: 896, suffix: 'mp4', bytes: mp4WithSize(mp4.length + 4) },
    { width: 960, suffix: 'webm', bytes: webm.subarray(0, 4) },
  ]);
  assert.equal(code, 1, JSON.stringify(matrix));
  assert.equal(matrix.journey.passed, 0);
  assert.equal(matrix.journey.total, 6);
  assert.deepEqual(matrix.viewports.map(({ checks: [check] }) => check.status), Array(6).fill('failed'));
  const details = matrix.viewports.map(({ checks: [check] }) => check.detail);
  assert.match(details[0], /\.mp4.*\.webm/);
  assert.deepEqual(details.slice(1), [
    'The file header did not match MP4.',
    'The file header did not match WEBM.',
    'The file header did not match MP4.',
    'The file header did not match MP4.',
    'The download contained 4 bytes. Expected at least 16.',
  ]);
  assert.match(html, /The file header did not match WEBM\./);
});
