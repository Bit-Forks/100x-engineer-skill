import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { installable } from '../lib/apps.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url));
const intro = read('README.md').toString().split('## Quick start')[0];
const otherApps = installable().filter(id => id !== 'claude' && id !== 'codex');
const clients = 'Claude Code · Codex · ' + 10 * Math.floor(otherApps.length / 10) + '+ others';
const snapshots = JSON.parse(read('test/visual/cards.json'));

for (const size of ['1280x640', '1200x630', '1080x1080']) {
  test('share card ' + size + ' matches the README and the reviewed export', () => {
    const stem = 'docs/img/share/100x-' + size;
    const source = read(stem + '.svg');
    const svg = source.toString();
    const png = read(stem + '.png');
    const [width, height] = size.split('x').map(Number);
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '"'));
    assert.doesNotMatch(svg, /<(?:script|foreignObject|image|animate)\b|\son\w+\s*=|@import|\bhref="(?!#)|url\((?!#)/i);
    const labels = [...svg.matchAll(/<text\b[^>]*>([^<]+)<\/text>/g)].map(m => m[1].replace(/\s+/g, ' '));
    assert.equal(labels[0], 'ENGINEER SKILL');
    assert.equal(labels.at(-1), clients);
    assert.ok(intro.includes(clients + '<br>'));
    const hook = labels.slice(1, -1).join(' ');
    assert.ok(hook && intro.includes('**' + hook + '**'), 'share headline must match the README');
    assert.ok(svg.includes('<title>100x Engineer Skill · ' + hook + '</title>'));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [width, height]);
    assert.ok(png.length < 1_000_000);
    for (const [extension, bytes] of Object.entries({ svg: source, png })) {
      assert.equal(createHash('sha256').update(bytes).digest('hex'), snapshots[size][extension],
        stem + '.' + extension + ' changed. Inspect the render before updating test/visual/cards.json');
    }
  });
}
