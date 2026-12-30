import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { build, outputs } from '../scripts/readme-locales.mjs';
import { ROOT } from './helpers.mjs';

const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const english = read('README.md');
const langs = [...english.matchAll(/href="docs\/i18n\/README\.([a-z]{2})\.md"/g)].map(m => m[1]);

test('the 19 translated READMEs and all their images match the reviewed sources', () => {
  assert.equal(new Set(langs).size, 19);
  assert.deepEqual(build(true), []);
});

test('each translation retains the example, release instructions, results and every mode', () => {
  const commands = text => [...text.matchAll(/^\| (`\/100x[\w-]*`) \|/gm)].map(m => m[1]);
  const literal = text => [...text.matchAll(/^```\w+\n([\s\S]*?)\n```/gm)].map(m => m[1]).filter(s => !s.startsWith('/100x '));
  for (const code of langs) {
    const file = 'docs/i18n/README.' + code + '.md';
    const md = read(file);
    assert.deepEqual(commands(md), commands(english), file);
    assert.deepEqual(literal(md), literal(english), file);
    for (const claim of ['pstack', 'dollarflow-home.webp', 'dollarflow-valuation.webp', '18', 'Cursor/SpaceXSI', '77', '95', '$53.90', '$44.10', 'SHA-256', '72', '23', '49', '100x install --also claude', '100x install --also opencode', '@100x', '100x config set deploy.preview off --global']) {
      assert.ok(md.includes(claim), file + ': ' + claim);
    }
    const local = new Set([...md.matchAll(/(?:srcset="|src="|\]\()(\.\.\/[^"\s)]+\.(?:png|svg|jpe?g|webp))(?=[")])/gi)].map(m => m[1]));
    const pictures = [...local].filter(name => name.startsWith('../img/readme/' + code + '/'));
    assert.equal(pictures.length, 18, file);
    let bytes = Buffer.byteLength(md);
    for (const name of local) bytes += fs.statSync(path.join(ROOT, 'docs/i18n', name)).size;
    assert.ok(bytes <= 600 * 1024, file + ' weighs ' + bytes + ' bytes');
    for (const name of pictures) {
      const svg = read('docs/i18n/' + name);
      assert.ok(svg.includes('xml:lang="' + code + '"'), name);
      if (name.endsWith("/star.svg")) {
        assert.match(svg, /<circle cx="54" cy="32" r="25"/);
        assert.match(svg, /transform="translate\(54 32\)"/);
        assert.match(svg, /x="228" text-anchor="middle"/);
      }
      assert.doesNotMatch(svg, /Formal verification for coding agents|What you typed|You get no receipt if|What a finished app needs|Star this repo to find it again|\[coming soon\]|\[your banner here\]/);
    }
  }
});

test('Cook and the permissions section distinguish the Claude plugin from standalone preview defaults', () => {
  assert.match(english, /standalone skills, signed-in hosting can publish a preview automatically\. The Claude plugin keeps builds local\./);
  assert.match(english, /The Claude plugin leaves preview and production uploads to you\. Production requires your explicit request\./);
  assert.match(english, /Install the CLI separately\. The plugin uses `100x claude` and saves settings only in `\.100x\/claude-config\.json` in this project\./);
  assert.match(english, /It skips shared skill links and uses only Claude for requested reviews\./);
  for (const code of langs) {
    const { text } = JSON.parse(read('docs/readme/locales/' + code + '.json'));
    for (const key of ['preview', 'providers', 'plugin']) {
      assert.match(text[key], /Claude/, code + ' ' + key + ' names the Claude exception');
    }
    assert.match(text.plugin, /`100x claude`.*`\.100x\/claude-config\.json`|`\.100x\/claude-config\.json`.*`100x claude`/, code + ' names the scoped CLI and its local file');
  }
});

test('a stale translation, replaced command or altered link fails before writing', () => {
  const original = JSON.parse(read('docs/readme/locales/es.json'));
  assert.throws(() => outputs('es', { ...original, source: 'old' }), /stale/);
  for (const [key, token] of [['pin','100x install'], ['nav','#install']]) {
    const text = { ...original.text, [key]: original.text[key].replace(token, 'wrong') };
    assert.throws(() => outputs('es', { ...original, text }), /changed links or code/);
  }
});
