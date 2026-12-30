import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { SPONSOR } from '../scripts/readme-banners.mjs';
import { BENCHMARK_NOTICE } from '../scripts/trust-badges.mjs';
import { ROOT } from './helpers.mjs';

const EMAIL = 'numbers@deadinternet.com';
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const TRANSLATIONS = fs.readdirSync(path.join(ROOT, 'docs/i18n'))
  .filter((name) => /^README\.([a-z]{2})\.md$/.test(name)).map((name) => name.split('.')[1]).sort();
const PAGES = [['README.md', null], ...TRANSLATIONS.map((code) => [`docs/i18n/README.${code}.md`, code])];
const CARDS = JSON.parse(read('scripts/readme-banners.i18n.json'));
const localeOf = (code) => code ? JSON.parse(read(`docs/readme/locales/${code}.json`)) : undefined;
const slug = (heading) => heading.slice(3).trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
const xml = (label) => label.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const attributes = (tag) => Object.fromEntries([...tag.matchAll(/\s([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]));

const pngSize = (file) => {
  const head = fs.readFileSync(path.join(ROOT, file)).subarray(0, 24);
  assert.equal(head.subarray(1, 4).toString('latin1'), 'PNG', `${file} is a PNG`);
  return [head.readUInt32BE(16), head.readUInt32BE(20)];
};

test('one responsive sponsor banner follows the opening actions and links to the local sponsor details', () => {
  assert.equal(PAGES.length, 20);
  for (const [file, code] of PAGES) {
    const readme = read(file);
    const locale = localeOf(code);
    const parent = code ? `../img/readme/${code}` : 'docs/img/readme';
    const wide = `${parent}/sponsor.lg.svg`;
    const narrow = `${parent}/sponsor.sm.svg`;
    const artwork = locale?.artwork ?? { sponsorLabel: 'Sponsors', bannerHere: 'your banner here' };
    const sponsorHeading = locale?.text.sponsors ?? '## Sponsors wanted';
    const quickStart = locale?.text.start ?? '## Quick start';
    const cook = locale?.text.cookHead ?? '## Let it cook';
    const benchmarkNotice = locale?.text.benchmarkNotice ?? BENCHMARK_NOTICE;

    const urls = [...readme.matchAll(/(?:srcset|src)="([^"]+\/sponsor\.(?:lg|sm)\.svg)"/g)].map(([, url]) => url);
    assert.deepEqual(urls, [wide, narrow], `${file}: one desktop banner and one fallback`);
    assert.doesNotMatch(readme, /\/banners\/(?:[a-z]{2}\/)?sponsors\.png/, `${file}: the promotional card is out of the README`);

    const link = [...readme.matchAll(/<a\b([^>]*)>\s*<picture\b[^>]*>([\s\S]*?)<\/picture>\s*<\/a>/g)]
      .find(([, , picture]) => picture.includes(narrow));
    assert.ok(link, `${file}: the sponsor picture is clickable`);
    assert.equal(attributes(link[1]).href, `#${slug(sponsorHeading)}`, `${file}: the sponsor details are the link target`);
    assert.ok(readme.split('\n').includes(sponsorHeading), `${file}: the linked heading exists`);

    const sources = link[2].match(/<source\b[^>]*>/g) ?? [];
    const images = link[2].match(/<img\b[^>]*>/g) ?? [];
    assert.equal(sources.length, 1, `${file}: one responsive source`);
    assert.equal(images.length, 1, `${file}: one fallback image`);
    const { media, srcset } = attributes(sources[0]);
    assert.deepEqual([media, srcset], ['(min-width: 760px)', wide], `${file}: desktop source`);
    const { src, width, alt } = attributes(images[0]);
    assert.match(artwork.sponsorLabel ?? '', /\S/, `${file}: the sponsor label is translated`);
    assert.match(artwork.bannerHere ?? '', /\S/, `${file}: the banner label is translated`);
    assert.doesNotMatch(artwork.bannerHere, /[[\]\r\n]/, `${file}: the banner label is stored without brackets`);
    const label = xml(artwork.sponsorLabel);
    const placeholder = xml(`[${artwork.bannerHere}]`);
    assert.deepEqual([src, width, alt], [narrow, '840', `${label} · ${placeholder}`], `${file}: fallback and alt text`);

    const nav = [...readme.matchAll(/^.+$/gm)].find(([line]) =>
      line.includes(`](#${slug(cook)})`) && line.includes(`](#${slug(quickStart)})`));
    assert.ok(nav, `${file}: opening actions are present`);
    const [notice, ...afterNotice] = readme.slice(nav.index + nav[0].length, link.index).trimStart().split('\n');
    assert.equal(notice, benchmarkNotice, `${file}: the benchmark notice follows the actions`);
    assert.match(afterNotice.join('\n'), /^\s*(?:<p\b[^>]*>\s*)?$/, `${file}: the banner follows the benchmark notice`);
    const opening = readme.indexOf('<div align="center">');
    const title = readme.indexOf('\n# 100x ENGINEER SKILL\n');
    const setup = readme.indexOf('`$100x-setup`');
    const award = readme.indexOf('trendshift.io/repositories/378317');
    const badges = readme.indexOf('/badges/100x-engineer-skill/');
    const close = readme.indexOf('</div>', opening);
    const start = readme.indexOf(`\n${quickStart}\n`);
    const positions = [opening, title, setup, nav.index, link.index, award, badges, close, start];
    assert.ok(positions.every((at, index) => at >= 0 && (index === 0 || at > positions[index - 1])),
      `${file}: title, setup, actions, banner, award and badges are in order before Quick start`);

    for (const url of urls) {
      const svg = read(path.join(path.dirname(file), url));
      const labels = [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map(([, text]) => text);
      assert.ok(labels.includes(label) && labels.includes(placeholder), `${url}: both sponsor labels are visible`);
      assert.doesNotMatch(svg, /@keyframes|\banimation\s*:|<animate/i, `${url}: the banner is static`);
    }
  }
});

test('the language links stay between the job and report sections in all 20 pages', () => {
  for (const [file, code] of PAGES) {
    const readme = read(file);
    const locale = localeOf(code);
    const bars = [...readme.matchAll(/^<sub>[^\n]*README\.[a-z]{2}\.md[^\n]*<\/sub>$/gm)];
    assert.equal(bars.length, 1, `${file}: one language bar`);
    const [bar] = bars;
    const jobs = readme.indexOf(`\n${locale?.text.jobHead ?? '## One job at a time'}\n`);
    const report = readme.indexOf(`\n${locale?.text.workflow ?? '## What you get'}\n`);
    assert.ok(jobs >= 0 && jobs < bar.index && bar.index < report, `${file}: the language bar stays in its section`);

    const targets = [...bar[0].matchAll(/<a href="([^"]+)">[^<]+<\/a>/g)].map(([, href]) => href);
    const expected = TRANSLATIONS.filter((language) => language !== code)
      .map((language) => `${code ? '' : 'docs/i18n/'}README.${language}.md`);
    if (code) expected.push('../../README.md');
    assert.deepEqual(targets.sort(), expected.sort(), `${file}: all other languages are linked`);
    assert.equal((bar[0].match(/<b>[^<]+<\/b>/g) ?? []).length, 1, `${file}: the active language is marked`);
    if (!code) assert.ok(bar[0].includes('<b>English</b>'));
  }
});

test('the sponsor section says what the money pays for, what a sponsor gets, and where to write', () => {
  for (const [file, code] of PAGES) {
    const readme = read(file);
    const locale = localeOf(code);
    const heading = locale?.text.sponsors ?? '## Sponsors wanted';
    const sections = readme.split(/(?=^## )/m).filter((section) => section.startsWith(`${heading}\n`));
    assert.equal(sections.length, 1, `${file}: one sponsor details section`);
    const [section] = sections;
    if (locale) {
      for (const key of ['funding', 'costs', 'inference', 'testing', 'ci', 'maintenance', 'offer', 'banner', 'contact', 'email', 'thanks']) {
        assert.ok(section.split('\n').includes(locale.text[key]), `${file}: includes the localized ${key} copy`);
      }
    } else {
      for (const cost of ['Inference', 'Testing', 'CI/CD', 'Maintenance']) {
        assert.ok(section.includes(`**${cost}** ·`), `${cost} is a cost it names`);
      }
      assert.match(section, /banner, on the README of every skill I publish, translations included, for a reasonable monthly fee/);
      assert.match(section, /looking for sponsors/);
    }
    assert.ok(section.includes(`[${EMAIL}](mailto:${EMAIL})`), `${file}: the address is a mailto link`);
    assert.equal(readme.split(EMAIL).length - 1, 2, `${file}: the address appears once as text and once as the link target`);
  }
});

test('the sponsor share cards keep their dimensions and copy in all 20 languages', () => {
  assert.deepEqual(Object.keys(CARDS).sort(), TRANSLATIONS, 'one set of cards for each translation');
  assert.deepEqual(SPONSOR.slice(0, 3), ['sponsors', 'SPONSORS', 'Looking for sponsors']);
  for (const [, code] of PAGES) {
    const file = `docs/img/banners/${code ? code + '/' : ''}sponsors.png`;
    assert.deepEqual(pngSize(file), [1520, 480], file);
    if (!code) continue;
    for (const part of ['label', 'title', 'line']) {
      assert.ok(typeof CARDS[code].sponsors?.[part] === 'string' && CARDS[code].sponsors[part].trim(), `${code} has a ${part} for the sponsor share card`);
    }
  }
});
