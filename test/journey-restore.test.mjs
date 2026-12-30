import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { readJourney } from '../lib/journey.mjs';
import { browserSkip as skip, cli, sandbox } from './helpers.mjs';

const save = { download: { label: 'Save a sketch', selector: '#save', extension: 'json', open: true } };
const restore = { restore: '#import' };
const result = { expect: { label: 'The old sketch is back', selector: '#status', text: 'North Pier' } };
const marker = 'private-backup-marker';
const filename = 'original-private-filename';

function recipe(box, steps) {
  const file = path.join(box.project, 'restore.json');
  fs.writeFileSync(file, JSON.stringify({ title: 'Reopen a sketch', steps }));
  return file;
}

test('restore only consumes a checked JSON download once and needs an observable result', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const next = { download: { ...save.download, label: 'Next sketch' } };
  const last = { expect: { ...result.expect, label: 'The second sketch is back' } };
  const raw = { download: { ...save.download, open: undefined } };
  for (const steps of [
    [restore, result], [save, { restore: ' ' }, result], [save, { restore: ['#file', marker] }, result],
    [save, { restore: { selector: '#file', path: marker } }, result],
    [save, restore, result, restore, last], [raw, restore, result], [save, restore], [save, restore, next],
    [save, { download: { ...next.download, extension: 'png' } }, restore, result],
    [{ download: { ...save.download, extension: ['json', 'png'] } }, restore, result],
  ]) {
    assert.throws(() => readJourney(recipe(box, steps)), (error) => {
      assert.match(error.message, /restore|selector|expect/i);
      assert.ok(!error.message.includes(marker));
      return true;
    });
  }
  const ok = recipe(box, [save, { reload: true }, restore, result, next, restore, last]);
  assert.equal(readJourney(ok).checks.length, 4);
  for (const url of ['https://example.invalid/', 'http://localhost.example.invalid/', 'file://example.invalid/index.html',
    'http://user:pass@127.0.0.1:51345/', 'ftp://127.0.0.1/']) {
    assert.throws(() => readJourney(ok, url), /local|loopback/i);
  }
  for (const url of ['http://127.0.0.1:51345/', 'http://[::1]:51011/', 'http://localhost/', 'file:///sketch.html']) {
    assert.doesNotThrow(() => readJourney(ok, url));
  }
});

test('restore hands the app the downloaded bytes on each screen and a broken import still fails', { skip }, (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const target = path.join(box.project, 'sketch.html');
  const out = path.join(box.project, 'result');
  const file = recipe(box, [save, { tap: '#clear' }, { reload: true },
    { expect: { label: 'The sketch was cleared', selector: '#status', text: 'Untitled' } },
    restore, result, { reload: true }, { expect: { ...result.expect, label: 'The sketch stays saved' } }]);
  fs.writeFileSync(target, `<!doctype html><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body,button{font:18px sans-serif}button{min-height:44px}</style>
    <p id="status"></p><button id="save">Save</button>
    <button id="clear">Clear</button><button id="import">Import</button>
    <input hidden id="chooser" type="file">
    <script>
      const view = document.querySelector('#status');
      view.textContent = localStorage.getItem('title') ?? 'North Pier';
      // Preserve the BOM, whitespace and Unicode. A parsed and reserialized copy would differ.
      const bytes = title => new TextEncoder().encode('\\uFEFF{ "name": "' + title + '", "id": "${marker}-☀-' + innerWidth + '" }\\r\\n');
      document.querySelector('#save').onclick = () => {
        const a = document.createElement('a');
        a.download = '${filename}.json';
        a.href = URL.createObjectURL(new Blob([bytes(view.textContent)], { type: 'application/json' }));
        a.click();
      };
      document.querySelector('#clear').onclick = () => {
        localStorage.setItem('title', 'Untitled');
        location.hash = 'cleared';
      };
      const chooser = document.querySelector('#chooser');
      document.querySelector('#import').onclick = () => chooser.click();
      chooser.onchange = async () => {
        const file = chooser.files[0];
        if (file.name !== 'backup.json' || file.type !== 'application/json') return;
        const actual = new Uint8Array(await file.arrayBuffer());
        const expected = bytes('North Pier');
        if (expected.length !== actual.length || !expected.every((byte, i) => byte === actual[i])) return;
        view.textContent = innerWidth === 800 ? 'Import failed' : JSON.parse(await file.text()).name;
        localStorage.setItem('title', view.textContent);
      };
    </script>`);
  const command = cli(['shots', target, '--journey', file, '--out', out, '--json', '--viewports', '390x844,1440x900,800x600'],
    { cwd: box.project, env: box.env });
  assert.ok(command.out.startsWith('{'), command.err || command.out);
  const matrix = JSON.parse(command.out);
  assert.equal(command.code, 1);
  assert.equal(matrix.journey.passed, 10);
  assert.equal(matrix.journey.total, 12);
  for (const v of matrix.viewports.slice(0, 2)) assert.ok(v.checks.every(({ status }) => status === 'passed'));
  assert.deepEqual(matrix.viewports[2].checks.map(({ status }) => status), ['passed', 'passed', 'failed', 'unreached']);
  const html = fs.readFileSync(path.join(out, 'journey.html'), 'utf8');
  for (const view of matrix.viewports) {
    assert.deepEqual(view.checks[1].precededBy, ['reload']);
    assert.deepEqual(view.checks[2].precededBy, ['restore']);
    assert.deepEqual(view.checks[3].precededBy, view.checks[3].status === 'unreached' ? undefined : ['reload']);
  }
  assert.match(html, /Sent the checked JSON to the file chooser · Displayed text matched/);
  assert.match(html, /Sent the checked JSON to the file chooser · The visible element did not match/);
  for (const output of [command.out, command.err, html, ...fs.readdirSync(out)]) {
    assert.ok(!output.includes(marker) && !output.includes(filename));
    assert.ok(!output.includes(Buffer.from(marker).toString('base64')));
  }
  assert.ok(!fs.existsSync(path.join(out, 'backup.json')));
});
