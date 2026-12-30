import assert from 'node:assert/strict';
import { pinOnPage } from '../scripts/release-pin.mjs';

const PACKAGE = '100x-engineer-skill';
const RELEASES = 'https://github.com/DeadInternetStudios/100x-engineer-skill/releases/download';
const NUMBER = '(?:0|[1-9]\\d*)';
const PRE = `(?:${NUMBER}|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*)`;
const VERSION = new RegExp(`^${NUMBER}\\.${NUMBER}\\.${NUMBER}(?:-${PRE}(?:\\.${PRE})*)?$`);

// Set this only after verifying the exact npm publication against the GitHub release.
const VERIFIED_NPM_VERSION = null;
const DEVELOPMENT_VERSION = '0.2.1';
export const PUBLISHED_PIN = Object.freeze({
  version: '0.2.0',
  sha256: 'cac676c7317f21c1a6bfa846460b706181edfcc3fbe3ac9e8b719312a50d8ed1',
});

const SHA256 = /\b[0-9a-f]{64}\b/gi;
const FENCES = /^ {0,3}((`|~)\2{2,})([^\n]*)\n((?:[^\n]*\n)*?) {0,3}\1\2*[ \t]*$/gm;
const REGISTRY = /\b(?:npm|npx|npmexec|pnpm|pnpx|yarn|bun|bunx|corepack)\b|\bnpmjs\.(?:com|org)\//i;
const DOWNLOAD = /\b(?:curl|wget|invoke-webrequest|invoke-restmethod|iwr|irm)\b|\bgh\s+release\s+download\b|\/releases\/(?:latest\/)?download\b|\/100x-engineer-skill-[\w.+-]+\.tgz\b/i;

export function assertReadmeInstallPolicy(text, file, verifiedVersion = VERIFIED_NPM_VERSION) {
  const markdown = text.replaceAll('\r\n', '\n');
  const installPage = file === 'README.md' ? 'docs/install.md' : '../install.md';
  const target = `${installPage}#install-a-pinned-release`;
  const prose = markdown.replace(FENCES, '\n').replace(/<!--[\s\S]*?-->/g, ' ');
  const links = [...prose.matchAll(/(?<!!)\[[^\]\n]+\]\(([^)\s]+)\)/g)].map((match) => match[1]);
  assert.ok(links.includes(target), `${file} links to the pinned release at ${target}`);
  assert.doesNotMatch(markdown, SHA256, `${file} keeps release checksums on ${installPage}`);
  assert.doesNotMatch(markdown, DOWNLOAD, `${file} keeps download commands on ${installPage}`);

  let rest = markdown.replace(/^Run: npm run dev$/gm, ''); // The project's example receipt.
  if (verifiedVersion !== null) {
    assert.match(verifiedVersion, VERSION, 'the npm approval must name one exact release version');
    const recipe = `npm install -g --ignore-scripts ${PACKAGE}@${verifiedVersion}\n100x install --also claude\n`;
    let copies = 0;
    rest = rest.replace(FENCES, (block, marker, _character, language, commands) => {
      if (marker !== '```' || !['bash', 'sh'].includes(language) || commands !== recipe) return block;
      copies += 1;
      return '';
    });
    assert.ok(copies <= 1, `${file} gives the verified npm recipe at most once`);
  }
  assert.doesNotMatch(rest, REGISTRY, `${file} contains a registry or launcher command outside the approved recipe`);
}

export function assertInstallPin(text, packageVersion, { releaseCandidate = false } = {}) {
  const page = text.replaceAll('\r\n', '\n');
  const pin = pinOnPage(page);
  assert.match(packageVersion, VERSION, 'package.json has one exact release version');
  assert.match(pin.version ?? '', VERSION, 'the install page names one exact release version');
  assert.match(pin.sha256 ?? '', /^[0-9a-f]{64}$/, 'the install page names a SHA-256');
  assert.deepEqual(page.match(/^- (?:Version|SHA-256):[^\n]*$/gm), [
    `- Version: \`${pin.version}\``, `- SHA-256: \`${pin.sha256}\``,
  ], 'the install page has one complete version line and one complete SHA-256 line');
  assert.deepEqual(page.match(SHA256), Array(5).fill(pin.sha256),
    'the install page lists one checksum and checks it in both recipes for both installation types');

  if (pin.version === PUBLISHED_PIN.version) {
    assert.deepEqual(pin, PUBLISHED_PIN, 'the last verified published pin stays exact');
  }
  const developing = !releaseCandidate && packageVersion === DEVELOPMENT_VERSION && pin.version === PUBLISHED_PIN.version;
  if (!developing) assert.equal(pin.version, packageVersion, 'the install pin must match package.json');

  const sections = page.split(/^### Install a pinned release$/m);
  assert.equal(sections.length, 2, 'the install page has one pinned release section');
  const section = sections[1].split(/^#{1,3} /m)[0];
  const snippets = [...section.matchAll(FENCES)].map((match) => [match[3], match[4].trimEnd()]);
  const archive = `${PACKAGE}-${pin.version}.tgz`;
  const url = `${RELEASES}/v${pin.version}/${archive}`;
  assert.deepEqual(snippets.map(([language]) => language), ['bash', 'powershell'],
    'the pinned section has a Bash and a PowerShell recipe');
  assert.equal(snippets[0][1], [
    `curl -fsSLO ${url} &&`,
    `echo "${pin.sha256}  ${archive}" | shasum -a 256 -c - &&`,
    `npm install -g --ignore-scripts ./${archive} &&`,
    'x100_npm_root="$(npm root -g)" &&',
    'node "$x100_npm_root/100x-engineer-skill/bin/100x.mjs" install --also claude',
  ].join('\n'), 'Bash checks the digest and successful install before linking Claude from the npm package');
  assert.equal(snippets[1][1], powershellRecipe(archive, url, pin.sha256),
    'PowerShell checks the digest and successful install before linking Claude from the npm package');
  const cliOnly = page.split(/^### CLI only for the Claude marketplace$/m);
  assert.equal(cliOnly.length, 2, 'one CLI-only section for the marketplace');
  const only = cliOnly[1].split(/^#{1,3} /m)[0];
  const commands = [...only.matchAll(FENCES)].map((match) => [match[3], match[4].trimEnd()]);
  assert.deepEqual(commands.map(([language]) => language), ['bash', 'powershell']);
  assert.equal(commands[0][1], snippets[0][1].replace(' install --also claude', ' claude version'),
    'CLI-only Bash verifies the same package and creates no skill links');
  assert.equal(commands[1][1], snippets[1][1].replace(' install --also claude', ' claude version')
    .replace('100x could not finish linking the skills. Review the paths above.', 'This version does not provide the required Claude CLI.'),
  'CLI-only PowerShell verifies the same package and creates no skill links');
  assert.doesNotMatch(only, /--also\b|\b100x install\b/);
  assert.ok(section.indexOf('#cli-only-for-the-claude-marketplace') >= 0
    && section.indexOf('#cli-only-for-the-claude-marketplace') < section.indexOf('```bash'), 'marketplace choice precedes the standalone commands');
  return pin;
}

function powershellRecipe(archive, url, sha256) {
  return [
    '& {',
    `  curl.exe -fsSLO ${url}`,
    "  if ($LASTEXITCODE -ne 0) { throw 'Download failed. Nothing was installed.' }",
    `  $x100Archive = '.\\${archive}'`,
    `  if ((Get-FileHash $x100Archive -Algorithm SHA256 -ErrorAction Stop).Hash -ne '${sha256}') {`,
    "    throw 'The checksum does not match. Nothing was installed.'",
    '  }',
    '  npm install -g --ignore-scripts $x100Archive',
    "  if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }",
    '  $x100NpmRoot = npm root -g',
    "  if ($LASTEXITCODE -ne 0 -or -not $x100NpmRoot) { throw 'Could not locate the npm package.' }",
    "  node (Join-Path $x100NpmRoot '100x-engineer-skill\\bin\\100x.mjs') install --also claude",
    "  if ($LASTEXITCODE -ne 0) { throw '100x could not finish linking the skills. Review the paths above.' }",
    '}',
  ].join('\n');
}
