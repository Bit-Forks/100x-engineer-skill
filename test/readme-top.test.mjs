import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { ROOT } from './helpers.mjs';

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const FILES = ['README.md', ...fs.readdirSync(path.join(ROOT, 'docs/i18n')).filter((name) => /^README\.[a-z]{2}\.md$/.test(name)).sort().map((name) => `docs/i18n/${name}`)];

test('the title is written with a plain x, in the README and in each translation', () => {
  assert.equal(FILES.length, 20, 'the README and the 19 translations');
  for (const file of FILES) {
    const text = read(file);
    assert.equal(text.split('\n').find((line) => line.startsWith('# ')), '# 100x ENGINEER SKILL', `${file}: the title`);
    assert.ok(!/100\s*×/.test(text), `${file} writes 100x with the multiplication sign`);
  }
});

test('every language shows the build and sponsor buttons over two rows of tiles and drops historical awards', () => {
  for (const file of FILES) {
    const text = read(file);
    assert.doesNotMatch(text, /upstar|gitnova|img\.shields\.io/i);
    const opening = text.slice(0, text.indexOf('\n</div>'));
    const badges = [...opening.matchAll(/<p\b[^>]*>[\s\S]*?<\/p>/g)]
      .find(([paragraph]) => paragraph.includes('/badges/100x-engineer-skill/'))?.[0];
    assert.ok(badges, `${file}: badge group in the opening`);
    const [award, ...tiles] = badges.split('<br>');
    assert.match(award, /trendshift\.io\/repositories\/378317[^"]*"[^>]*rel="noopener noreferrer"/, `${file}: the award links to Trendshift`);
    assert.match(award, /<img src="[^"]*trendshift\.webp" alt="DeadInternetStudios\/100x-engineer-skill \| Trendshift" width="250" height="55"\s*\/?>/, `${file}: the award is the attached picture`);
    const rows = tiles.map(row => [...new Set([...row.matchAll(/\/([a-z]+)\.svg\?row=lg/g)].map(m => m[1]))]);
    assert.deepEqual(rows, [['build','sponsor'],['release','node','license','stars'],['reviews','security','scorecard']], file);
    assert.equal((text.match(/deadinternet\.com\/badges\//g) || []).length, 27, file);
    assert.equal((badges.match(/<source media="\(max-width: 540px\)" srcset="[^"]+row=lg&v=2"/g) || []).length, 9, `${file}: every badge is large on a phone`);
    const phoneWidths = [...badges.matchAll(/<source media="\(max-width: 540px\)" srcset="[^"]+" width="(\d+)">/g)];
    assert.deepEqual(phoneWidths.map(m => Number(m[1])), [284,284,140,140,140,140,140,140,140], `${file}: matched phone rows`);
    assert.doesNotMatch(badges, /row=xs/, `${file}: no tiny phone badge`);
    assert.match(badges, /Trust Hub.*Socket|Socket.*Trust Hub/);
  }
});

test('Example apps follows Let it cook with two static coming-soon pictures', () => {
  for (const file of FILES) {
    const readme = read(file);
    const code = file.match(/README\.([a-z]{2})\.md$/)?.[1];
    const locale = code ? JSON.parse(read(`docs/readme/locales/${code}.json`)) : undefined;
    const heading = locale ? locale.text.exampleApps : '## Example apps';
    const cookHeading = locale?.text.cookHead ?? '## Let it cook';
    const jobHeading = locale?.text.jobHead ?? '## One job at a time';
    assert.match(heading ?? '', /^## \S/, `${file}: the Example apps heading is translated`);

    const sections = readme.split(/(?=^## )/m);
    const cook = sections.findIndex((section) => section.startsWith(`${cookHeading}\n`));
    const examples = sections.findIndex((section) => section.startsWith(`${heading}\n`));
    assert.ok(cook >= 0 && examples === cook + 1, `${file}: Example apps follows Let it cook`);
    assert.ok(sections[cook].trimEnd().split('\n').at(-1).includes('`UNREVIEWED`'), `${file}: the Cook verdict comes before Example apps`);
    assert.ok(sections[examples + 1]?.startsWith(`${jobHeading}\n`), `${file}: the jobs section follows Example apps`);
    assert.equal(sections.filter((section) => section.startsWith(`${heading}\n`)).length, 1, `${file}: one Example apps section`);

    const section = sections[examples];
    assert.doesNotMatch(section, /<(?:a|button)\b|\]\(/i, `${file}: the slots have no links or buttons`);
    const images = section.match(/<img\b[^>]*>/g) ?? [];
    assert.equal(images.length, 2, `${file}: two example slots`);
    const artwork = locale ? locale.artwork.comingSoon : 'coming soon';
    assert.match(artwork ?? '', /\S/, `${file}: coming soon is translated`);
    assert.doesNotMatch(artwork, /[[\]\r\n]/, `${file}: coming soon is stored without brackets`);
    const label = `[${artwork}]`.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
    const parent = code ? `../img/readme/${code}` : 'docs/img/readme';
    for (const name of ['arcade', 'desk']) {
      const url = `${parent}/${name}.svg`;
      const picture = images.find((image) => image.includes(`src="${url}"`));
      assert.ok(picture, `${file}: the ${name} placeholder is in Example apps`);
      assert.equal(readme.split(`src="${url}"`).length - 1, 1, `${file}: one ${name} placeholder`);
      assert.match(picture, /\bwidth="400"/, `${file}: the ${name} placeholder fits beside the other slot`);
      const alt = picture.match(/\balt="([^"]*)"/)?.[1];
      assert.ok(alt?.includes(label), `${file}: the ${name} alt text says ${label}`);

      const svg = read(path.join(path.dirname(file), url));
      const captions = [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map(([, caption]) => caption);
      assert.ok(captions.includes(label), `${url}: the illustration says ${label}`);
      assert.doesNotMatch(svg, /@keyframes|\banimation\s*:|<animate|<a\b/i, `${url}: the illustration is static and has no click target`);
    }
  }
});

test('the plugin README omits the sponsor and example-apps showcases', () => {
  const plugin = read('plugins/100x/README.md');
  assert.doesNotMatch(plugin, /^## (?:Sponsors wanted|Example apps)$|\[(?:your banner here|coming soon)\]|\/(?:sponsors\.png|sponsor\.(?:lg|sm)\.svg|arcade\.svg|desk\.svg)/im);
});

test('the claims about token use and monthly PRs are not in the README, nor in any translation', () => {
  for (const file of FILES) {
    const text = read(file);
    assert.ok(!text.includes('tokens-30-days'), `${file}: the token picture is gone`);
    assert.ok(!/136B|\$250k/.test(text), `${file}: the token line is gone`);
    const tagline = text.split('\n').find((line) => line.startsWith('**') && line.includes('examples/fix-receipt.md#historical-receipt'));
    assert.ok(tagline, `${file} has a tagline`);
    assert.ok(!tagline.includes('<br>') && !/1[ ,.]?000|2\s?%/.test(tagline), `${file}: the tagline says what 100x is and makes no claim about PRs a month or a rollback rate`);
  }
  assert.ok(!fs.existsSync(path.join(ROOT, 'docs', 'img', 'proof', 'tokens-30-days.jpg')), 'the picture is deleted');
});

test('the README and each translation open with the argument, with no dictionary entry for "100x engineer" in front of it', () => {
  for (const file of FILES) {
    const text = read(file);
    assert.ok(!/hən-drəd|hundred ordinary engineers/.test(text), `${file}: the dictionary entry is gone`);
    const after = text.slice(text.indexOf('</div>'));
    assert.ok(!/^> /m.test(after.slice(0, 800)), `${file}: no block quote between the top block and the first paragraph`);
  }
});
