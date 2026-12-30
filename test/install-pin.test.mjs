import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { listFiles, PLUGIN_DIR } from '../lib/claude-plugin.mjs';
import { PINS } from '../lib/pins.mjs';
import { pinOnPage } from '../scripts/release-pin.mjs';
import { ROOT } from './helpers.mjs';
import { assertInstallPin, assertReadmeInstallPolicy, PUBLISHED_PIN } from './readme-install-policy.mjs';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const { version } = JSON.parse(read('package.json'));
const PLUGIN_README = `${PLUGIN_DIR}/README.md`;
const INSTALL_PAGE = 'docs/install.md';
const SHA256 = /\b[0-9a-f]{64}\b/gi;
const TRANSLATIONS = fs.readdirSync(path.join(ROOT, 'docs', 'i18n'))
  .filter((name) => /^README\.[a-z-]+\.md$/.test(name))
  .sort()
  .map((name) => `docs/i18n/${name}`);
const READMES = ['README.md', ...TRANSLATIONS];

// The plugin README is inside the plugin folder the directory scans, so it holds no download command, no npm install and no checksum of its own.
// It points to the install page, which carries the pinned release and the check.
test('the install step in the plugin README points to the install page and carries no download or checksum of its own', () => {
  const readme = read(PLUGIN_README);
  assert.ok(readme.includes('docs/install.md#install-a-pinned-release'), 'the README links to the page with the pinned release');
  const links = [...readme.matchAll(/\]\(([^)]+\/docs\/install\.md#[^)]+)\)/g)].map(([, url]) => url);
  assert.equal(links[0], 'https://github.com/DeadInternetStudios/100x-engineer-skill/blob/main/docs/install.md#cli-only-for-the-claude-marketplace',
    'the first installation link goes straight to the recipe that creates no skill links');
  assert.match(read(INSTALL_PAGE), /^### CLI only for the Claude marketplace$/m);
  assert.match(readme, /CLI-only/);
  assert.match(readme, /100x claude version/);
  assert.doesNotMatch(readme, /\b100x install\b|--also\b|omit .?--also/);
  assert.deepEqual(readme.match(SHA256) ?? [], [], 'the plugin README holds no 64-hex string');
  assert.doesNotMatch(readme, /\b(?:curl|wget|npx|bunx)\b|\bnpm\s+(?:install|i|add|exec)\b|releases\/(?:latest\/)?download/i,
    'the plugin README gives no download, npm install or package launcher command');
  assert.match(read(INSTALL_PAGE), /^### Install a pinned release$/m, 'and that link lands on a heading');
});

test('the pinned install page checks the release and links Claude only after a successful install', () => {
  assertInstallPin(read(INSTALL_PAGE), version, { releaseCandidate: process.env.X100_RELEASE_CANDIDATE === '1' });
});

test('the English and translated READMEs use the same pinned release policy', () => {
  assert.equal(READMES.length, 20, 'the English README and all 19 translations');
  for (const file of READMES) assertReadmeInstallPolicy(read(file), file);
});

const bash = (...lines) => ['```bash', ...lines, '```'].join('\n');

test('every README route admits just the exact two-command recipe for an explicitly verified npm version', () => {
  const verified = '1.2.3';
  const install = `npm install -g --ignore-scripts 100x-engineer-skill@${verified}`;
  const linkClaude = '100x install --also claude';
  const permitted = bash(install, linkClaude);
  const rejected = [
    '[Get it](https://github.com/owner/project/releases/download/v1.2.3/package.tgz)',
    '[Get it](https://example.test/100x-engineer-skill-1.2.3.tgz)',
    '[Get it](https://www.npmjs.com/package/100x-engineer-skill)',
    'curl https://example.test/package.tgz',
    'wget https://example.test/package.tgz',
    'gh release download v1.2.3',
    '`npx --yes 100x-engineer-skill@1.2.3 install`',
    '`npx skills add DeadInternetStudios/100x-engineer-skill`',
    '`pnpm add --global 100x-engineer-skill@1.2.3`',
    '`yarn global add 100x-engineer-skill@1.2.3`',
    '`bunx 100x-engineer-skill@1.2.3 install`',
    `\`${install}\` then \`${linkClaude}\``,
    bash(install, '100x install'),
    bash(install, '100x install --also cursor'),
    bash(install),
    bash(install.replace('--ignore-scripts ', ''), linkClaude),
    bash(install.replace('install -g', 'i -g'), linkClaude),
    bash(install.replace('install -g', '--global install'), linkClaude),
    bash(install.replace('npm install', 'sudo npm install'), linkClaude),
    bash(install.replace('-g ', ''), linkClaude),
    bash(install.replace('install -g ', 'install  -g '), linkClaude),
    bash(install.replace(verified, '9.9.9'), linkClaude),
    bash(install.replace(verified, '<version>'), linkClaude),
    bash(install.replace(verified, '^1.2.3'), linkClaude),
    bash(install.replace(verified, 'latest'), linkClaude),
    bash(install.replace(verified, 'next'), linkClaude),
    bash(install.replace(`@${verified}`, ''), linkClaude),
    bash(install.replace(`100x-engineer-skill@${verified}`, 'another-package@1.2.3'), linkClaude),
    bash(install.replace(`100x-engineer-skill@${verified}`, 'https://example.test/package.tgz'), linkClaude),
    bash(`${install} another-package@1.2.3`, linkClaude),
    bash(`${install} && echo extra`, linkClaude),
    bash(install, `${linkClaude}; echo extra`),
    bash(install, linkClaude, 'echo extra'),
    ['````bash', permitted, 'echo extra', '````'].join('\n'),
    `${permitted}\n\n${permitted}`,
  ];
  for (const file of READMES) {
    const target = file === 'README.md' ? 'docs/install.md' : '../install.md';
    const pinned = `[Install](${target}#install-a-pinned-release)\n\n`;
    assertReadmeInstallPolicy(pinned, file);
    assertReadmeInstallPolicy(pinned, file, verified);
    assertReadmeInstallPolicy(pinned + permitted, file, verified);
    assertReadmeInstallPolicy(pinned + permitted.replace(verified, '1.2.3-rc.1'), file, '1.2.3-rc.1');
    assert.throws(() => assertReadmeInstallPolicy(pinned + permitted, file), /registry or launcher command/);
    assert.throws(() => assertReadmeInstallPolicy(`<!-- ${pinned} -->`, file), /links to the pinned release/);
    assert.throws(() => assertReadmeInstallPolicy(bash(pinned), file), /links to the pinned release/);
    assert.throws(() => assertReadmeInstallPolicy(pinned + permitted, file, 'latest'), /exact release version/);
    assert.throws(() => assertReadmeInstallPolicy(pinned + permitted, file, '1.2.3-rc.01'), /exact release version/);
    for (const attempt of rejected) {
      assert.throws(() => assertReadmeInstallPolicy(pinned + attempt, file, verified),
        /download commands|registry or launcher command|at most once/, `${file} accepted ${attempt}`);
    }
  }
});

// A translation that names one app fewer than the English README sends a reader down a path the English page already dropped, and the one
// step that was missing there for three releases was the `--also opencode` line, so both are pinned here rather than left to review.
test('every translated README names the same apps as the English one and carries the OpenCode step', () => {
  const APPS = ['Claude', 'Cursor', 'Codex', 'Pi', 'OpenCode', 'Grok'];
  const english = read('README.md');
  for (const app of APPS) assert.ok(english.includes(app), `the English README names ${app}`);
  assert.ok(english.includes('`100x install --also opencode`'), 'the English README carries the OpenCode step');
  for (const file of TRANSLATIONS) {
    const text = read(file);
    for (const app of APPS) assert.ok(text.includes(app), `${file} names ${app}, as the English README does`);
    assert.ok(text.includes('`100x install --also opencode`'), `${file} carries the OpenCode step`);
  }
});

function repin(page, replacement) {
  const original = pinOnPage(page);
  return page.replaceAll(original.version, replacement.version).replaceAll(original.sha256, replacement.sha256);
}

test('the development pin stays verified and a release candidate matches the package version', () => {
  const published = repin(read(INSTALL_PAGE), PUBLISHED_PIN);
  const changedDigest = { ...PUBLISHED_PIN, sha256: 'a'.repeat(64) };
  const candidatePin = { version: '0.2.1', sha256: 'b'.repeat(64) };
  const candidate = repin(published, candidatePin);

  assert.deepEqual(assertInstallPin(published, '0.2.1'), PUBLISHED_PIN);
  assert.deepEqual(assertInstallPin(candidate, '0.2.1', { releaseCandidate: true }), candidatePin);
  assert.throws(() => assertInstallPin(repin(published, changedDigest), '0.2.1'), /last verified published pin/);
  assert.throws(() => assertInstallPin(published, '0.2.2'), /must match package.json/);
  assert.throws(() => assertInstallPin(published, '0.2.1', { releaseCandidate: true }), /must match package.json/);
  assert.throws(() => assertInstallPin(repin(published, { ...candidatePin, version: '0.1.9' }), '0.2.1'), /must match package.json/);
});

test('the pinned recipe policy rejects planted checksum, npm status and link command changes', () => {
  const page = read(INSTALL_PAGE);
  const { version: pinVersion } = pinOnPage(page);
  for (const [before, after, detected] of [
    ['shasum -a 256 -c - &&', 'shasum -a 256 -c -\ntrue &&', /Bash checks/],
    ['.tgz &&\nx100_npm_root', '.tgz\nx100_npm_root', /Bash checks/],
    ['--ignore-scripts ./', './', /Bash checks/],
    ['install --also claude\n```', 'install\n```', /Bash checks/],
    ['.Hash -ne ', '.Hash -eq ', /PowerShell checks/],
    ['npm install -g --ignore-scripts $x100Archive', 'npm install -g $x100Archive', /PowerShell checks/],
    ["if ($LASTEXITCODE -ne 0) { throw 'npm install failed.", "if ($LASTEXITCODE -eq 0) { throw 'npm install failed.", /PowerShell checks/],
    ['install --also claude\n  if', 'install\n  if', /PowerShell checks/],
    ["if ($LASTEXITCODE -ne 0) { throw '100x could not finish", "if ($LASTEXITCODE -eq 0) { throw '100x could not finish", /PowerShell checks/],
    ['claude version\n```', 'install\n```', /CLI-only Bash/],
    ['claude version\n  if', 'install\n  if', /CLI-only PowerShell/],
    ["if ($LASTEXITCODE -ne 0) { throw 'This version does not", "if ($LASTEXITCODE -eq 0) { throw 'This version does not", /CLI-only PowerShell/],
  ]) {
    const planted = page.replace(before, after);
    assert.notEqual(planted, page, `the guide has the recipe text ${before}`);
    assert.throws(() => assertInstallPin(planted, pinVersion, { releaseCandidate: true }), detected);
  }
});

test('no step in the plugin folder or the install docs installs code from a branch, a bare name or a latest tag', () => {
  const under = (dir) => listFiles(path.join(ROOT, dir)).map((rel) => `${dir}/${rel}`);
  const files = [...under(PLUGIN_DIR), ...under('skills'), 'README.md', INSTALL_PAGE];
  for (const rel of files.filter((file) => file.endsWith('.md'))) {
    const text = read(rel);
    assert.doesNotMatch(text, /npm (install|i|add) [^\n]*github:/, `${rel} installs from a branch`);
    assert.doesNotMatch(text, /@latest\b/, `${rel} installs a latest tag`);
    assert.doesNotMatch(text, /\|\s*(ba)?sh\b/, `${rel} pipes a download into a shell`);
    if (rel.startsWith(PLUGIN_DIR)) assert.doesNotMatch(text, /\bnpx\s/, `${rel} runs a package that is not pinned`);
  }
});

test('the docs name the versions of Playwright and the Cursor SDK where each is installed', () => {
  for (const rel of [PLUGIN_README, INSTALL_PAGE]) {
    const text = read(rel);
    assert.ok(text.includes(`Playwright ${PINS.playwright.version}`), `${rel} names Playwright ${PINS.playwright.version}`);
  }
  assert.ok(read(INSTALL_PAGE).includes(`@cursor/sdk\` ${PINS['@cursor/sdk'].version}`), `${INSTALL_PAGE} names @cursor/sdk ${PINS['@cursor/sdk'].version}`);
  assert.doesNotMatch(read(PLUGIN_README), /@cursor\/sdk/, 'the plugin ships without the Cursor SDK');
});
