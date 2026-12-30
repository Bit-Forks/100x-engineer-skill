import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { appIds, appName, installable } from '../lib/apps.mjs';
import { ROOT } from './helpers.mjs';

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const entries = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true });
const codes = entries('docs/readme/locales').filter((entry) => entry.isFile() && /^[a-z]{2}\.json$/.test(entry.name))
  .map((entry) => entry.name.slice(0, 2));
const pages = [['en', 'README.md'], ...codes.map((code) => [code, `docs/i18n/README.${code}.md`])];
const otherInstallable = installable().filter((id) => id !== 'claude' && id !== 'codex');
const lowerBound = Math.floor(otherInstallable.length / 10) * 10;
const clientNames = appIds().flatMap((id) => [id, appName(id)])
  .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const CLIENT_NAME = new RegExp(`\\b(?:${clientNames.join('|')})\\b`, 'i');
const blank = (text) => text.replace(/[^\n]/g, ' ');
const withoutComments = (markdown) => markdown.replaceAll('\r\n', '\n').replace(/<!--[\s\S]*?-->/g, blank);
const FENCES = /^ {0,3}(`{3,}|~{3,})[^\n]*\n([\s\S]*?)^ {0,3}\1[ \t]*$/gm;
const withoutFences = (markdown) => markdown.replace(FENCES, '');
const DETAILS = /<details\b([^>]*)>[\s\S]*?<\/details\s*>/gi;
const OPEN = /(?:^|\s)open(?:\s|=|$)/i;
const withoutTags = (markdown) => markdown.replace(/<[^>\n]+>/g, blank);
const LINKS = /!?\[([^\]\n]+)\]\(([^)\s]+)\)/g;
const FULL_STOP = /[.。．｡।۔][\p{Pe}\p{Pf}"']*$/u;
const plainLabel = (label) => withoutTags(label.replace(LINKS, '$1')).replaceAll('&nbsp;', ' ').replace(/[*_`]/g, '').trim();
const OS_NAME = /\b(?:mac(?:\s*os(?:\s*x)?)?|windows|linux|ubuntu|unix|darwin|freebsd|chromeos|android|ios|wsl)\b|\boperating systems?\b|윈도우|리눅스|ウィンドウズ|リナックス|ويندوز|لينكس|विंडोज़?|लिनक्स|উইন্ডোজ|লিনাক্স|วินโดวส์|ลินุกซ์|Линукс|Винд(?:оус|овс)|視窗系統|视窗系统|操作系統|操作系统/iu;

// The exercise asks people to work in a disposable copy. Match that instruction in its own language.
const temporaryFolder = {
  en: /\btemp(?:orary)? (?:folder|directory)\b/i, ar: /مجلد مؤقت/u, bn: /অস্থায়ী ফোল্ডার/u,
  de: /temporär\w* (?:Ordner|Verzeichnis)/iu, es: /(?:carpeta|directorio) temporal/iu,
  fr: /(?:dossier|répertoire) temporaire/iu, hi: /अस्थायी (?:फ़ोल्डर|फोल्डर|निर्देशिका)/u,
  id: /(?:folder|direktori) sementara/iu, it: /(?:cartella|directory) temporanea/iu,
  ja: /一時(?:フォルダ|ディレクトリ)/u, ko: /임시 (?:폴더|디렉터리)/u, nl: /tijdelijke (?:map|directory)/iu,
  pl: /katalog\p{L}* tymczasow/iu, pt: /pasta temporária|diretório temporário/iu,
  ru: /временн\p{L}* (?:папк|каталог)/iu, th: /โฟลเดอร์ชั่วคราว/u, tr: /geçici (?:klasör|dizin)/iu,
  uk: /тимчасов\p{L}* (?:папц|папк|каталоз|каталог)/iu, vi: /thư mục tạm/iu, zh: /临时(?:目录|文件夹)/u,
};

function names(dir, type) {
  return new Set(entries(dir).filter((entry) => entry[type]()).map((entry) => entry.name));
}

test('all 19 localized README bridges link to the matching file with exact casing', () => {
  assert.equal(codes.length, 19);
  const directories = names('.', 'isDirectory');
  assert.ok(directories.has('docs') && directories.has('i18n'), 'expected docs/ and i18n/ on disk');
  assert.ok(names('docs', 'isDirectory').has('i18n'), 'expected docs/i18n/ on disk');
  const bridges = names('i18n', 'isFile');
  const translations = names('docs/i18n', 'isFile');
  for (const code of codes) {
    const name = `README.${code}.md`;
    assert.ok(bridges.has(name), `expected i18n/${name} on disk`);
    assert.ok(translations.has(name), `expected docs/i18n/${name} on disk`);
    const { bridge } = JSON.parse(read(`docs/readme/locales/${code}.json`));
    const markdown = withoutFences(withoutComments(read(`i18n/${name}`)));
    const links = [...markdown.matchAll(LINKS)].map(([link]) => link);
    assert.deepEqual(links, [`[${bridge}](../docs/i18n/${name})`], `i18n/${name} has a localized link to its README`);
    assert.doesNotMatch(plainLabel(bridge), FULL_STOP, `i18n/${name} bridge label`);
  }
});

function promptBlock(section, command) {
  return [...section.matchAll(FENCES)].find(([, , body]) =>
    body.trim().startsWith(`${command} `) && !body.trim().includes('\n'));
}

const textLinks = (markdown) => [...withoutTags(markdown).replace(/`[^`\n]+`/g, blank).matchAll(LINKS)]
  .filter(([link]) => !link.startsWith('!'));
const linkPosition = (markdown, target) => textLinks(markdown).find(([, , url]) => url === target)?.index ?? -1;
const sectionAnchor = (section) => '#' + section.split('\n', 1)[0].replace(/^##[ \t]+/, '')
  .trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-');

function assertInOrder(file, items) {
  let previous = -1;
  for (const [label, position] of items) {
    assert.ok(position > previous, `${file} has a missing or misplaced ${label}`);
    previous = position;
  }
}

for (const [code, file] of pages) {
  test(`${file} opens with the receipt, setup, coupon exercise and Cook opt-out in order`, () => {
    const locale = code === 'en' ? null : JSON.parse(read(`docs/readme/locales/${code}.json`)).text;
    const markdown = withoutComments(read(file)).replace(DETAILS, (block, attrs) => OPEN.test(attrs) ? block : blank(block));
    const visibleHeadings = markdown.replace(FENCES, blank);
    const boundaries = [0, ...[...visibleHeadings.matchAll(/^##[ \t]+/gm)].map(({ index }) => index)];
    const [top, quickStart = '', ...later] = boundaries.map((start, index) => markdown.slice(start, boundaries[index + 1]));
    const docs = code === 'en' ? 'docs/' : '../';
    const opening = withoutFences(top);
    const openingText = withoutTags(opening);
    const links = textLinks(opening);
    const checksum = links.find(([, label, target]) => label.includes('SHA-256') &&
      target === `${docs}install.md#install-a-pinned-release`);
    const receipt = [...openingText.matchAll(/^\*\*[^\n]+?\*\*[^\n]*$/gm)].find(([line]) =>
      linkPosition(line, `${docs}examples/fix-receipt.md#historical-receipt`) >= 0);
    const setup = openingText.indexOf('`$100x-setup`');
    assertInOrder(file, [
      ['receipt claim', receipt?.index ?? -1],
      ['Node 22+', openingText.search(/\bNode 22\+/)],
      ['Git', openingText.search(/\bGit\b/)],
      ['the pinned checksum link', checksum?.index ?? -1],
      ['Claude install', openingText.indexOf('`100x install --also claude`')],
      ['slash setup', openingText.indexOf('`/100x-setup`')],
      ['dollar setup', setup],
    ]);
    assert.ok(setup < opening.indexOf('trendshift.io/repositories/378317') &&
      setup < opening.indexOf('/badges/100x-engineer-skill/'), `${file} shows setup before the award and badges`);

    const [hookMarkup = '', ...intro] = opening.slice(0, receipt.index)
      .replace(/^ {0,3}#{1,6}[ \t]+.*$/gm, '').replace(/!\[[^\]\n]*\]\([^)\n]+\)|`[^`\n]+`/g, '')
      .split(/\n[ \t]*\n/).filter((paragraph) => plainLabel(paragraph));
    const hook = plainLabel(withoutTags(hookMarkup));
    assert.match(hook, /(?<![0-9])100(?![0-9x×])/iu, `${file} opens with a hook using literal 100`);
    assert.doesNotMatch(hook, /100\s*[x×]/iu, `${file} keeps the multiplier out of the hook`);
    const purposeMarkup = intro.find((paragraph) => plainLabel(paragraph).startsWith('Claude Code · Codex · '));
    assert.ok(purposeMarkup, `${file} lists the supported agents before the receipt`);
    const [clientLine, description = ''] = purposeMarkup.split(/<br\s*\/?>/i);
    assert.match(plainLabel(description), /^100x\b/, `${file} separates the client line from the 100x description with a <br>`);
    const clients = plainLabel(clientLine).split(/\s*·\s*/);
    assert.equal(clients.length, 3, `${file} shows Claude Code, Codex and one count of other clients`);
    const remaining = clients[2];
    assert.deepEqual(remaining.match(/\p{Nd}+\+/gu), [`${lowerBound}+`], `${file} rounds down the remaining user-installable targets`);
    assert.doesNotMatch(remaining, CLIENT_NAME, `${file} refers to the remaining clients by count`);
    const purpose = plainLabel(withoutTags(purposeMarkup));
    if (locale) {
      assert.equal(hook, plainLabel(locale.hook), `${file} opens with the translated hook`);
      assert.equal(purpose, plainLabel(withoutTags(locale.purpose)), `${file} shows the translated purpose in the opening`);
    } else {
      assert.equal(remaining, `${lowerBound}+ others`, `${file} labels the remaining client count`);
      assert.match(hook, /\b(?:finished|complete|shipped)\b.*\b(?:product|app)\b.*\bdemos?\b/i,
        `${file} compares a finished product with demos`);
      assert.match(purpose, /\bskill\b.*\b(?:CLI|command[- ]line)\b/i, `${file} introduces the skill and CLI`);
      assert.match(purpose, /\bagent\b.*\b(?:finish|complete|ship)\b.*\b(?:app|product)\b/i,
        `${file} tells readers what the skill helps their agent do`);
    }

    const coupon = promptBlock(quickStart, '/100x');
    assert.ok(coupon, `${file} Quick start has the one-line coupon prompt`);
    const beforeCoupon = withoutTags(withoutFences(quickStart.slice(0, coupon.index)));
    const couponGuide = `${docs}examples/coupon/README.md`;
    const couponInstructions = beforeCoupon.split('\n').find((line) => linkPosition(line, couponGuide) >= 0);
    assert.ok(couponInstructions, `${file} links the coupon exercise before its prompt`);
    assertInOrder(file, [
      ['direct installation guide', linkPosition(beforeCoupon, `${docs}install.md#install-a-pinned-release`)],
      ['direct slash setup', beforeCoupon.indexOf('`/100x-setup`')],
      ['direct dollar setup', beforeCoupon.indexOf('`$100x-setup`')],
      ['raw coupon ZIP download', linkPosition(beforeCoupon, `${docs}examples/100x-coupon.zip?raw=1`)],
      ['coupon ZIP checksum sidecar', linkPosition(beforeCoupon, `${docs}examples/100x-coupon.zip.sha256`)],
      ['coupon exercise instructions', beforeCoupon.indexOf(couponInstructions)],
    ]);
    assertInOrder(file, [
      ['Git initialization', couponInstructions.indexOf('`git init -q`')],
      ['initial test run', couponInstructions.indexOf('`node --test checks/cart.mjs`')],
    ]);
    assert.match(couponInstructions, temporaryFolder[code], `${file} asks for a temporary folder for the coupon exercise`);
    const result = withoutFences(quickStart.slice(coupon.index));
    assert.match(result, /`SAVE10`[\s\S]*`100x proof show`/, `${file} explains the coupon result and receipt before Cook`);

    const cookSection = later.find((section) => promptBlock(section, '/100x-cook'));
    assert.ok(cookSection, `${file} has a Cook prompt after the coupon exercise`);
    const cook = promptBlock(cookSection, '/100x-cook');
    const standalone = [...cookSection.slice(0, cook.index).matchAll(FENCES)].find(([, , body]) => body.trim() === '/100x-cook');
    assert.ok(standalone, `${file} shows /100x-cook alone in a fence before the scratch prompt`);
    const beforeCook = withoutTags(withoutFences(cookSection.slice(0, standalone.index)));
    const finishGuide = `${docs}finish-an-app.md`;
    const cost = locale ? beforeCook.indexOf(locale.cookCost) : beforeCook.search(/\bhours?\b[^\n]*\b(?:plan|quota|allowance)\b/i);
    assertInOrder(file, [
      ['Cook cost explanation', cost],
      ['Cook preview opt-out', beforeCook.indexOf('`100x config set deploy.preview off --global`')],
      ['existing-project guide', linkPosition(beforeCook, finishGuide)],
      ['Codex Cook command', beforeCook.search(/\bCodex\b.*`\$100x-cook`|`\$100x-cook`.*\bCodex\b/)],
    ]);

    const nav = links.filter(([, , target]) => target.startsWith('#')).slice(0, 2);
    assert.deepEqual(nav.map(([, , target]) => target), [sectionAnchor(cookSection), sectionAnchor(quickStart)],
      `${file} links to Cook and Quick start first in the opening navigation`);
    const navLabels = locale
      ? ['#let-it-cook', '#quick-start'].map((anchor) => textLinks(locale.nav).find(([, , target]) => anchor === target)?.[1])
      : ['Finish my app', 'Try a fix'];
    assert.deepEqual(nav.map(([, label]) => plainLabel(label)), navLabels.map((label = '') => plainLabel(label)),
      `${file} names both first actions`);

    const faq = later.find((section) => section.split('\n', 1)[0].trim() === (locale?.faq ?? '## FAQ'));
    assert.ok(faq && linkPosition(withoutFences(faq), finishGuide) >= 0, `${file} links the existing-project guide in the FAQ`);
  });
}

const modeRows = (markdown) => [...markdown.matchAll(/^\|\s*`(\/100x(?:-[\w-]+)?)`\s*\|/gm)].map(([, mode]) => mode);

test('each README shows three primary modes and keeps the other eleven in one closed details block', () => {
  const primary = ['/100x', '/100x-cook', '/100x-mockup'];
  const other = entries('skills').filter((entry) => entry.isDirectory() && /^100x(?:-[a-z-]+)?$/.test(entry.name))
    .map((entry) => `/${entry.name}`).filter((mode) => !primary.includes(mode)).sort();
  assert.equal(other.length, 11);
  for (const [, file] of pages) {
    const markdown = withoutFences(withoutComments(read(file)));
    assert.deepEqual(modeRows(markdown.replace(DETAILS, '')), primary, `${file}: visible modes`);
    const modeDetails = [...markdown.matchAll(DETAILS)].filter(([block]) => modeRows(block).length > 0);
    assert.equal(modeDetails.length, 1, `${file}: one details block holds the other modes`);
    const [[block, attributes]] = modeDetails;
    assert.doesNotMatch(attributes, OPEN, `${file}: additional modes start collapsed`);
    assert.deepEqual(modeRows(block).sort(), other, `${file}: collapsed modes`);
  }
});

const attributeLabels = (tag) => [...tag.matchAll(/\b(?:alt|title)=("|')([^\n]*?)\1/gi)].map(([, , label]) => label);
const PROMPT_PREFIX = /^(?:\/(?:skill:|100x-engineer:)?|[$@])100x(?=[\s\p{P}]|$)/u;

function labelsAndPrompts(markdown) {
  const prose = withoutFences(markdown);
  const labels = [
    ...[...prose.matchAll(/^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/gm)].map(([, label]) => label),
    ...[...prose.matchAll(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi)].map(([, label]) => label),
    ...[...prose.matchAll(/^(?:[-+*] |\|[^|\n]*\| )\*\*([^*\n]+)\*\*([.。．｡।۔])?/gm)]
      .map(([, label, stop = '']) => label + stop),
    ...[...prose.matchAll(/^\*\*([^*\n]+)\*\*(?=[ \t]*(?:·|$))/gm)].map(([, label]) => label),
    ...[...prose.matchAll(/(?:^\| |^\*\*| · |!)\[([^\]\n]+)\]\([^)\s]+\)/gm)].map(([, label]) => label),
    ...[...prose.matchAll(/^\| `\/100x(?:-[\w-]+)?` \| ([^|\n]+) \|/gm)].map(([, label]) => label),
    ...[...prose.matchAll(/<[^>\n]+>/g)].flatMap(([tag]) => attributeLabels(tag)),
  ];
  for (const [, header] of prose.matchAll(/^(\|[^\n]+\|)\n\|(?:[ \t]*:?-+:?[ \t]*\|)+[ \t]*$/gm)) {
    labels.push(...header.slice(1, -1).split(/(?<!\\)\|/));
  }
  // The unstyled cost label is the line immediately before the sponsor list.
  const sponsorSection = prose.split(/(?=^##[ \t]+)/m).find((section) => section.includes('](mailto:numbers@deadinternet.com)'));
  const costLabel = sponsorSection?.match(/^([^\n]+)\n\n- \*\*/m)?.[1];
  if (costLabel) labels.push(costLabel);

  const prompts = [
    ...markdown.split('\n').map((line) => line.trim().replace(/^>[ \t]*/, '')),
    ...[...prose.matchAll(/`([^`\n]+)`/g)].map(([, snippet]) => snippet),
  ].filter((line) => PROMPT_PREFIX.test(line));
  return [...labels, ...prompts].map(plainLabel);
}

test('README prompts and labels omit trailing full stops', () => {
  for (const [, file] of pages) {
    const markdown = withoutComments(read(file));
    const found = labelsAndPrompts(markdown).filter((label) => FULL_STOP.test(label));
    assert.deepEqual(found, [], `${file}: trailing full stops in prompts or labels`);
  }
});

test('reader-facing README text never names an operating system, including the sponsor copy', () => {
  for (const file of [...pages.map(([, file]) => file), ...codes.map((code) => `i18n/README.${code}.md`)]) {
    const text = withoutComments(read(file)).replace(LINKS, '$1')
      .replace(/<[^>\n]+>/g, (tag) => attributeLabels(tag).join(' '))
      .replace(/(?:https?|file):\/\/[^\s<>()`"']+/g, '');
    for (const [line, copy] of text.split('\n').entries()) {
      assert.doesNotMatch(copy, OS_NAME, `${file}:${line + 1} mentions an operating system: ${copy.trim()}`);
    }
  }
});

test('the English README and its unique local images weigh at most 600 KiB', () => {
  const markdown = read('README.md');
  const images = new Set([...markdown.matchAll(/(?:srcset="|src="|\]\()((?:\.\/)?docs\/[^"\s)]+\.(?:png|svg|jpe?g|webp))(?=[")])/gi)]
    .map(([, image]) => image));
  let bytes = Buffer.byteLength(markdown);
  for (const image of images) bytes += fs.statSync(path.join(ROOT, image)).size;
  assert.ok(bytes <= 600 * 1024, `README.md weighs ${bytes} bytes`);
});
