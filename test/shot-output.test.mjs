import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { browserSkip as skip, cli, ROOT, sandbox, write } from './helpers.mjs';

test('shots reports how many broken findings are omitted from its preview', { skip }, (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const target = path.join(ROOT, 'test', 'fixtures', 'many-clipped.html');
  const out = path.join(box.dir, 'out');
  const result = cli(['shots', target, '--viewports', '390x844@3', '--out', out, '--fail-on-broken'], { cwd: box.project, env: box.env });

  assert.equal(result.code, 1, result.err);
  assert.match(fs.readFileSync(path.join(out, 'matrix.md'), 'utf8'), /^## Broken \(30\)$/m);
  assert.equal(result.out.match(/^ {2}BROKEN /gm)?.length, 12);
  assert.match(result.out, /^ {2}18 more broken in matrix\.md$/m);
});

test('shots counts all findings represented by a displayed group', { skip }, (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const target = path.join(box.project, 'grouped.html');
  write(target, `<!doctype html>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      p, button { display: block; width: 60px; overflow: hidden; white-space: nowrap; }
    </style>
    <p>A deliberately clipped paragraph</p>
    ${'<button>A deliberately clipped button</button>'.repeat(14)}
  `);
  const result = cli(['shots', target, '--viewports', '390x844', '--out', path.join(box.dir, 'out')], { cwd: box.project, env: box.env });

  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /^broken 14 {2}weak /m);
  assert.equal(result.out.match(/^ {2}BROKEN /gm)?.length, 12);
  assert.match(result.out, /^ {2}BROKEN truncated .*\. 3 more elements with text cut off$/m);
  assert.doesNotMatch(result.out, /more broken in matrix\.md/);
});
