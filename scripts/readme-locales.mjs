// Render translations from the English build. Only human-readable lines have
// locale entries. Links, source code, terminal output and picture layout stay
// in the English template. No network, fonts or third-party packages needed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const english = read('README.md');
const slug = s => s.replace(/^#+ /, '').trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
const xml = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const codes = [...english.matchAll(/href="i18n\/README\.([a-z]{2})\.md"/g)].map(m => m[1]);
const keys = [
  'tagline', 'problem', 'answer', 'origin', 'nav',
  'cookHead', 'cookLine', 'cookWhy', 'cookList', 'cookSlot', 'cookLost', 'cookPhone', 'cookFresh', 'cookJudge', 'cookDone',
  'jobHead', 'jobLine', 'jobTable', 'jobFix', 'jobFeature', 'jobApp', 'receiptHead', 'receiptReal', 'receiptTable', 'receiptRow', 'receiptRules',
  'versusHead', 'versusTable', 'versusType', 'versusShow', 'versusCheck', 'versusStop', 'versusKeep', 'built', 'dollarflow', 'homeAlt',
  'chartAlt', 'otherProjects', 'productHead', 'gold', 'phantom', 'options', 'skynet', 'boneworks',
  'start', 'startSetup', 'firstTask', 'example', 'firstCook', 'syntax', 'runtime', 'sponsorAlt', 'workflow',
  'lastMile', 'report', 'reportAlt', 'ledger', 'verification', 'invariants', 'bill', 'model',
  'why', 'fiction', 'brief', 'split', 'review', 'chart', 'previous', 'memory',
  'evidence', 'sample', 'missed', 'fraction', 'results', 'experiment', 'reproduce', 'original',
  'copy', 'cost', 'quota', 'normalCost', 'lite', 'files', 'permissions', 'providers', 'install',
  'requirements', 'getTool', 'chooseApp', 'pin', 'checksum', 'skillsSite', 'updates', 'setup',
  'plan', 'job', 'repeatExample', 'invoke', 'clone', 'cli', 'uninstall', 'agents',
  'harnesses', 'shared', 'private', 'cloud', 'appTable', 'modes', 'chooseMode', 'modeHead',
  'run', 'cook', 'mockup', 'overnight', 'wrapup', 'solo', 'judge', 'grind', 'status',
  'continue', 'showReport', 'adhd', 'setupMode', 'bakeoff', 'phrases', 'numbers', 'phraseHead',
  'versions', 'hours', 'rounds', 'agentsMax', 'parsed', 'clock', 'faq', 'whyCook', 'resume',
  'oneModel', 'proof', 'settings', 'docs', 'docsHead', 'installDoc', 'harnessDoc', 'usageDoc',
  'verifyDoc', 'pipelineDoc', 'plansDoc', 'settingsDoc', 'cliDoc', 'examplesDoc', 'contributeDoc', 'designDoc',
  'securityDoc', 'contribute', 'issues', 'sponsors', 'funding', 'costs', 'inference', 'testing',
  'ci', 'maintenance', 'offer', 'banner', 'contact', 'email', 'thanks', 'credits',
  'license',
];
const artKeys = 'headline credit plan planNote build buildNote review reviewNote report reportNote payment fail pass beforeA beforeB fix afterA afterB defects original revised same star'.split(' ');
const source = {};
const byLine = new Map();
let fence = false;
const lines = english.split('\n');
for (const [i, line] of lines.entries()) {
  if (line.startsWith('\x60\x60\x60')) { fence = !fence; continue; }
  if (!line || (fence && !line.startsWith('/100x ')) || /^# |^\|---/.test(line)) continue;
  let value = line;
  if (line.trimStart().startsWith('<')) {
    if (line.startsWith('<summary>')) value = line.slice(9, line.indexOf('<br>'));
    else if (/src="(?:readme\/pictures\/|docs\/img\/banners\/)/.test(line)) value = line.match(/alt="([^"]+)"/)[1];
    else continue;
  }
  const key = keys[byLine.size];
  assert.ok(key, 'New text in README.md requires a translation key');
  source[key] = value;
  byLine.set(i, key);
}
assert.equal(byLine.size, keys.length, 'English template changed, review the translation keys');
const artFiles = [...new Set([...english.matchAll(/(?:srcset|src)="docs\/img\/readme\/([\w.-]+\.svg)"/g)].map(m => m[1]))];
const templates = new Map(artFiles.map(file => [file, read('docs/img/readme/' + file)]));
const descriptions = [...templates.values()].map(svg => svg.match(/<desc id="d">([^<]+)<\/desc>/)[1]);
export const revision = createHash('sha256').update(JSON.stringify([source, descriptions])).digest('hex');
const tokens = s => (s.match(/\x60[^\x60]+\x60|\]\([^)]+\)/g) || []).sort((a,b) => a.localeCompare(b, 'en'));

function validate(code, locale) {
  assert.equal(locale.source, revision, code + ' is stale. Review node scripts/readme-locales.mjs --source');
  assert.deepEqual(new Set(Object.keys(locale.text)), new Set(keys), code + ' translation keys');
  for (const [key, en] of Object.entries(source)) {
    const value = locale.text[key];
    assert.ok(typeof value === 'string' && value.trim() && !/[\r\n]/.test(value), code + ' ' + key);
    assert.deepEqual(tokens(value), tokens(en), code + ' changed links or code in ' + key);
    assert.equal(value.match(/^#+ |^- |^\| |^\/100x /)?.[0], en.match(/^#+ |^- |^\| |^\/100x /)?.[0], code + ' layout ' + key);
    if (en.startsWith('| ')) assert.equal(value.split('|').length, en.split('|').length, code + ' table ' + key);
  }
  assert.equal(locale.text.example, locale.text.repeatExample);
  for (const name of artKeys) {
    const value = locale.artwork[name];
    assert.ok(typeof value === 'string' && value.trim() && !/[\r\n]/.test(value) && !/[.。।]$/u.test(value.trimEnd()), code + ' artwork ' + name);
  }
  for (const key of ['release','license','stars','security','reviews']) assert.ok(locale.badges[key]?.trim(), code + ' ' + key);
  assert.ok(locale.artwork.credit.includes('18') && locale.artwork.credit.includes('Cursor/SpaceXSI'));
  assert.ok(locale.artwork.beforeB.includes('pay(1.5)') && locale.artwork.afterB.includes('pay(1.5)'));
}

function altText({ artwork: a, mask }) {
  return {
    '100x': ['100x Engineer Skill', a.headline, a.credit, mask].join(' · '),
    cook: ['plan','build','review','report'].map(k => a[k] + ' — ' + a[k+'Note']).join(' · '),
    payment: [a.payment, a.beforeA + ' ' + a.beforeB, 'FAIL  guard:pay', a.fix + ' · pay', a.afterA + ' ' + a.afterB].join(' · '),
    defects: [a.defects, a.original + ' 77 / 95', a.revised + ' 95 / 95', a.same].join(' · '),
    star: a.star,
  };
}

// A slot carries the matching English text, a locale key and the width
// available in the original drawing. Keep logos, code and counters intact.
function slots(file) {
  const small = file.includes('.sm.');
  switch (file.split('.')[0]) {
    case '100x': return [
      ['One sentence in, finished product out','headline',small ? 566 : 350],
      ['18 months of R&amp;D at Cursor/SpaceXSI','credit',small ? 566 : 345],
    ];
    case 'cook': return ['List','What a finished app needs','Build','All of it, not a demo','Break','A fresh judge attacks it','Repeat','Until a judge says ship']
      .map((label, i) => [label, artKeys[i+2], small ? 248 : 176]);
    case 'payment': return [
      ['A fractional payment','payment',232], ['Failing','fail',57], ['Passing','pass',57],
      ['Without the whole-number check, the','beforeA',284], ['order accepts pay(1.5)','beforeB',284],
      ['Fix · pay','fix',304], ['With the check restored, the order','afterA',284], ['refuses pay(1.5)','afterB',284],
    ].filter(([, key]) => key !== 'fail' || !file.includes('.still.'));
    case 'defects': return [
      ['Planted defects caught','defects',348], ['Original checker','original',267],
      ['Revised checker','revised',267], ['Same order example, same set of edits','same',348],
    ];
    case 'star': return [['<tspan fill="#72C9FF">Star</tspan> this repo to find it again','star',278]];
    default: throw new Error('Untranslated artwork ' + file);
  }
}

function picture(file, svg, code, a, desc) {
  const remaining = new Map(slots(file).map(([label,key,width]) => [label,{key,width}]));
  const name = file.split('.')[0];
  const title = { '100x': '100x Engineer Skill', cook: a.plan + ' → ' + a.report, payment: a.payment, defects: a.defects, star: a.star }[name];
  // Use native script shaping. Embedded Latin subsets would leave a fallback
  // font in the middle of a word and repeat font files on every localized card.
  if (name === 'star') {
    // The English icon is centered with a shorter caption. Reserve a
    // separate column for the translated caption, including the halo.
    svg = svg.replaceAll('translate(99 32)', 'translate(54 32)').replaceAll('cx="99" cy="32"', 'cx="54" cy="32"');
  }
  const rendered = svg.replace('<svg ', '<svg xml:lang="' + code + '" ')
    .replace(/@font-face\{[^}]+\}/g, '')
    .replace(/font-family:"F\d",/g, 'font-family:')
    .replace(/<title id="t">.*?<\/title>/, () => '<title id="t">' + xml(title) + '</title>')
    .replace(/<desc id="d">.*?<\/desc>/, () => '<desc id="d">' + xml(desc) + '</desc>')
    .replace(/<text ([^>]+)>(.*?)<\/text>/g, (original, attrs, label) => {
      if (!remaining.has(label)) return original;
      const {key, width} = remaining.get(label);
      remaining.delete(label);
      const text = a[key] + (key === 'fix' ? ' · pay' : '');
      const middle = key === 'star' || attrs.includes('text-anchor="middle"');
      const rtl = code === 'ar';
      let x = Number(attrs.match(/\bx="([^"]+)"/)[1]);
      if (key === 'star') x = 228;
      if (rtl && !middle) x += width;
      const anchor = middle ? 'middle' : 'start';
      const size = Number(attrs.match(/font-size="([^"]+)"/)[1]);
      const advance = [...text].reduce((w, ch) => w + (/\p{M}/u.test(ch) ? 0 : /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ch) ? 1 : ch === ' ' ? 0.3 : 0.59), 0);
      const fit = advance * size > width * 0.93 ? ' textLength="' + width + '" lengthAdjust="spacingAndGlyphs"' : '';
      const style = attrs.replace(/(?:^| )(?:x|textLength|lengthAdjust|text-anchor|letter-spacing)="[^"]*"/g, '').trim();
      return '<text ' + style + ' x="' + x + '" text-anchor="' + anchor + '" direction="' + (rtl ? 'rtl' : 'ltr') + '" style="font-family:system-ui,sans-serif"' + fit + '>' + xml(text) + '</text>';
    });
  assert.equal(remaining.size, 0, file + ' text slots changed');
  return rendered;
}

function relative(target, headings) {
  if (target.startsWith('#')) {
    assert.ok(headings.has(target), 'unknown anchor ' + target);
    return headings.get(target);
  }
  return /^(https?:|mailto:)/.test(target) ? target : '../' + target;
}

function languageBar(line, code) {
  return line.replace('<b>English</b>', '<a href="../README.md">English</a>')
    .replace(/<a href="i18n\/README\.([a-z]{2})\.md">([^<]+)<\/a>/g, (_, lang, label) =>
      lang === code ? '<b>' + label + '</b>' : '<a href="README.' + lang + '.md">' + label + '</a>');
}

function page(code, { text, badges }, descriptions) {
  const headings = new Map(keys.filter(k => source[k].startsWith('## ')).map(k => ['#' + slug(source[k]), '#' + slug(text[k])]));
  return lines.map((line, i) => {
    const key = byLine.get(i);
    if (line.startsWith('<sub>')) return languageBar(line, code);
    if (line.startsWith('<summary>')) return '<summary>' + xml(text[key]) + '<br>&nbsp;</summary>';
    if (key && !key.endsWith('Alt')) return text[key].replace(/\]\(([^)]+)\)/g, (_, url) => '](' + relative(url,headings) + ')');
    if (!line.trimStart().startsWith('<')) return line;
    const art = line.match(/src="docs\/img\/readme\/(\w+)\./)?.[1];
    const kind = line.match(/deadinternet\.com\/badges\/100x-engineer-skill\/([a-z]+)\.svg/)?.[1];
    return line
      .replace(/(alt|title)="([^"]*)"/g, (_, attr, value) => {
        let local = text[key] ?? descriptions[art] ?? value;
        if (kind === 'release' || kind === 'license') local = value.replace(/^[^:]+/, () => badges[kind]);
        else if (badges[kind]) local = badges[kind];
        return attr + '="' + xml(local) + '"';
      })
      .replace(/(href|src|srcset)="([^"]+)"/g, (_, attr, url) => {
        const to = url.replace('docs/img/readme/', 'docs/img/readme/' + code + '/').replace('banners/sponsors.png','banners/' + code + '/sponsors.png');
        return attr + '="' + relative(to,headings) + '"';
      });
  }).join('\n');
}

export function outputs(code, locale) {
  assert.ok(codes.includes(code));
  validate(code, locale);
  const alt = altText(locale);
  const results = new Map([['i18n/README.' + code + '.md', page(code, locale, alt)]]);
  for (const [name,svg] of templates) {
    const content = picture(name, svg, code, locale.artwork, alt[name.split('.')[0]]);
    results.set('docs/img/readme/' + code + '/' + name, content);
  }
  return results;
}

export function build(check) {
  const changed = [];
  for (const code of codes) {
    const locale = JSON.parse(read('readme/locales/' + code + '.json'));
    for (const [file, content] of outputs(code, locale)) {
      const dest = path.join(root, file);
      if (fs.existsSync(dest) && read(file) === content) continue;
      changed.push(file);
      if (!check) {
        fs.mkdirSync(path.dirname(dest), {recursive: true});
        fs.writeFileSync(dest, content);
      }
    }
  }
  return changed;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--source')) {
    console.log(JSON.stringify({source:revision, text:source, descriptions}, null, 2));
  } else {
    const check = process.argv.includes('--check');
    const changed = build(check);
    console.log(codes.length + ' languages, ' + changed.length + (check ? ' stale files' : ' files updated'));
    if (check && changed.length) {
      console.error(changed.join('\n'));
      process.exitCode = 1;
    }
  }
}
