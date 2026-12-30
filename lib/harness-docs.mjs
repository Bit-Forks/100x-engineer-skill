// One page and one README section, both computed from lib/apps.mjs. A harness added to the table moves the page and the count, and
// test/harness-adaptation.test.mjs fails until the files on disk are written again.
//
//   node scripts/harnesses-docs.mjs            write docs/harnesses.md and the README section
//   node scripts/harnesses-docs.mjs --check    fail when either is out of date, writing nothing
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALIASES, APPS, appIds, appName, callSource as callSourceUrl, callText, installable, isVendor, names, PORTABLE_KEYS, readsAgents, shownDir } from './apps.mjs';

const HOME_SHARED = '~/.agents/skills';
const REPO_SHARED = '.agents/skills';
const repoFolder = (id) => APPS[id].inRepo?.join('/');
const repoShared = () => appIds().filter((id) => repoFolder(id) === REPO_SHARED);
const repoOwn = () => appIds().filter((id) => repoFolder(id) && repoFolder(id) !== REPO_SHARED);
const noRepo = () => appIds().filter((id) => !repoFolder(id));
const projectOnly = () => appIds().filter((id) => APPS[id].project);
const shared = () => installable().filter(readsAgents);
const needsLink = () => installable().filter((id) => !readsAgents(id));

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PAGE = path.join(ROOT, 'docs', 'harnesses.md');
export const README = path.join(ROOT, 'README.md');
// The two markers the README section lives between. The section is written by this file and never edited in place.
export const START = '<!-- harnesses:start -->';
export const END = '<!-- harnesses:end -->';

export const total = () => installable().length;
export const ownCount = () => needsLink().length;
export const sharedCount = () => shared().length;
export const projectCount = () => projectOnly().length;
export const vendorCount = () => appIds().filter(isVendor).length;

const source = (id) => (isVendor(id) ? 'its own docs' : 'the shared table');
// The call column names the page that states the form, so a reader can check it and the page can be corrected.
const callSource = (id) => {
  const doc = callSourceUrl(id);
  return callText(id) ? '[' + callText(id) + '](' + doc + ')' : 'not stated by a source';
};
const cell = (text) => '`' + text + '`';
const row = (id, folder, extra = []) => '| ' + [
  appName(id) + ' (' + cell(id) + ')', callSource(id), cell(folder), source(id), ...extra,
].join(' | ') + ' |';
const byName = (a, b) => appName(a).localeCompare(appName(b)) || a.localeCompare(b);
const projectCommand = (id) => repoFolder(id) === REPO_SHARED
  ? '100x install --project'
  : '100x install --project --project-apps ' + id;

// The page. Every count here is computed, and a test compares each one with the table.
export function renderPage() {
  const lines = [];
  const push = (...next) => lines.push(...next);
  push(
    '# Harnesses',
    '',
    '100x runs in apps that load ' + cell('SKILL.md') + ' folders and can run shell commands. The installer has ' + total() + ' user-level install targets and ' + projectCount() + ' project-only targets. Alongside Claude Code and Codex, you can install for ' + installable().filter((id) => !['claude', 'codex'].includes(id)).length + ' other user-level targets. These tables come from ' + cell('lib/apps.mjs') + '.',
    '',
    'Of these, ' + sharedCount() + ' use the shared folder ' + cell(HOME_SHARED) + '. Use ' + cell('100x install') + '. The other ' + ownCount() + ' need an app-specific link via ' + cell('--also <id>') + '. For Claude Code, use ' + cell('100x install --also claude') + '.',
    '',
    '## What compatibility means here',
    '',
    '- **Skills folder** · The folder in which the app looks for skill folders. The tables show the default install location for each target.',
    '- **Call form** · The app may use a slash (' + cell('/100x') + '), a dollar sign (' + cell('$100x') + '), an at sign (' + cell('@100x') + '), a prefix such as ' + cell('/skill:') + ' in Pi, or the bare skill name. The Call column links to the documentation where a form is stated.',
    '- **The format.** Every skill here is plain ' + cell('SKILL.md') + ': ' + cell('name') + ' and ' + cell('description') + ' in the front matter, a body under 500 lines, and the first 200 characters of the description carrying the words that make it fire. No harness-specific key, and no ' + cell('allowed-tools') + ', whose tool names differ from app to app and which some apps do not read.',
    '- **The tool.** The skills call ' + cell('100x') + ', which needs Node 22 or newer and git, and nothing an app injects. A judge or a helper is a separate process, so an app that cannot run commands cannot run 100x.',
    '',
    '### Front matter that does not travel',
    '',
    'A skill folder can carry keys that only some apps read. None of the skills here carries one, because a key an app ignores is a promise the skill breaks silently:',
    '',
    '| Key | Who reads it | Why it is not used here |',
    '|---|---|---|',
    ...PORTABLE_KEYS.map((row) => '| ' + cell(row.key) + ' | ' + row.read + ' | ' + row.why + ' |'),
    '',
    'The front matter these skills do carry is ' + ['name', 'description', 'license', 'compatibility', 'metadata'].map(cell).join(', ') + ', which every app in the tables reads.',
    '',
    '## How the install reaches an app',
    '',
    '| Route | What it does | For |',
    '|---|---|---|',
    '| ' + cell('100x install') + ' | Links the skills into ' + cell(HOME_SHARED) + ' | An app that reads the shared folder |',
    '| ' + cell('100x install --also <id>') + ' | Also links the skills into the named app’s own folder | An app such as Claude Code (' + cell('claude') + ') |',
    '| ' + cell('100x install --also all') + ' | Links the skills for detected apps that need an app-specific link | Several apps with existing app directories |',
    '| ' + cell('100x install --also-dir <folder>') + ' | Also links the skills into the specified path | An app with a custom skills folder |',
    '| ' + cell('100x install --project [<dir>]') + ' | Copies the skills into ' + cell('<dir>/.agents/skills') + ' | A cloud or sandboxed agent that reads the repository |',
    '| ' + cell('100x install --project --project-apps <id,...>') + ' | Also copies the skills into the specified apps’ repository folders, such as ' + cell('.claude/skills') + ' | An app that reads its own skills folder in a checkout |',
    '',
    'Find app IDs in the tables below. ' + cell('--also all') + ' detects targets from existing app directories and may link several clients. ' + cell('100x install --dry-run') + ' previews the destinations.',
    '',
    'For DeepSeek Harness, install the [DSH bundle](dsh.md). It loads the skills and supplies the ' + cell('100x') + ' command inside DSH.',
    '',
    '## Apps that need an app-specific link',
    '',
    'These ' + ownCount() + ' user-level targets need an app-specific link.',
    '',
    '| App | Call | Skills folder | Folder from |',
    '|---|---|---|---|',
    ...needsLink().sort(byName).map((id) => row(id, shownDir(id))),
    '',
    '## Apps that read ' + cell(HOME_SHARED),
    '',
    'The default install reaches these ' + sharedCount() + ' targets through the shared folder. For OpenCode, ' + cell('100x install --also opencode') + ' optionally adds its own folder at ' + cell(shownDir('opencode')) + '.',
    '',
    '| App | Call | Skills folder | Folder from |',
    '|---|---|---|---|',
    ...shared().sort(byName).map((id) => row(id, HOME_SHARED)),
    '',
    '## Project and cloud agents',
    '',
    'A cloud agent, a CI job or a container usually reads the repository and not the home folder. ' + cell('100x install --project [<dir>]') + ' copies every skill into ' + cell('<dir>/.agents/skills') + ', the folder the shared-agents standard names, and records each copy it made. ' + cell('100x install --uninstall') + ' removes the whole install, these copies with it, and leaves a copy you edited and a folder it did not make. A copy and not a link, because a repository is opened on other machines.',
    '',
    'These ' + projectCount() + ' targets read skills from the checkout.',
    '',
    '| Project-only app | Call | Project skills folder | Folder from | Install command |',
    '|---|---|---|---|---|',
    ...projectOnly().sort(byName).map((id) => row(id, repoFolder(id), [cell(projectCommand(id))])),
    '',
    'The skills CLI names some of these apps differently from this table. ' + cell('--also') + ' takes either spelling, so ' + cell('--also claude-code') + ' and ' + cell('--also claude') + ' link the same folder. When a page you found names an app by its skills CLI id, one of these is the row: ' + Object.entries(ALIASES).map(([alias, id]) => cell(alias) + ' for ' + appName(id)).slice(0, 10).join(', ') + ', and the rest are in ' + cell('lib/apps.mjs') + '.',
    '',
    'A repository folder is the shared one for ' + repoShared().length + ' of them. The other ' + repoOwn().length + ' read a folder of their own inside a checkout, and ' + noRepo().length + ' name no repository folder at all. ' + cell('--project') + ' writes the shared folder; ' + cell('--project --project-apps <id,...>') + ' writes the folder that app reads as well, and ' + cell('--project-apps all') + ' writes every folder that is not the shared one.',
    '',
    '## What is not claimed',
    '',
    '- **Run here.** Cursor and Claude Code have had full 100x runs by the author. A folder on this machine proves the installer writes the right path, not that 100x was used inside the app. Where the folder comes from a document, the last column says which document.',
    '- **Every app version.** A folder can move between releases. This page was checked against the sources below on 9 December 2026. When a row looks wrong, that app\'s own page is the one to read.',
    '- **Windows and Linux.** Every path here is relative to the home folder, so the same path holds on each system. The link itself is the only app-specific part, and it already becomes a junction on Windows.',
    '',
    '## Sources',
    '',
    'The ' + vendorCount() + ' rows marked "its own docs" were read from that app\'s own page. The rest come from the shared table, checked against the compatibility matrix where it has a row. All of them were read on 9 December 2026:',
    '',
    '- https://raw.githubusercontent.com/vercel-labs/skills/main/docs/agents.md, the per-app folder table: every row not marked "its own docs"',
    '- https://agentskills.io/specification, the `SKILL.md` contract every row depends on',
    '- https://codylindley.github.io/ai-harness-engineering-compatibility-matrix/, which of the listed products read `.agents/skills`, `.claude/skills`, `.cursor/skills` and `.codex/skills`',
    '- https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/cli/creating-skills.md, Gemini CLI and its `.agents/skills` alias',
    '- https://opencode.ai/docs/skills/, OpenCode and its compatibility folders',
    '',
  );
  return lines.join('\n');
}

// The README section, between the markers, in the same words the page uses.
export function renderSection() {
  const examples = names(shared().filter((id) => APPS[id].call).slice(0, 6));
  return [
    START,
    '## Works with your agent',
    '',
    '100x supports ' + total() + ' user-level install targets and ' + projectCount() + ' project-only targets.',
    '',
    '- **' + sharedCount() + ' use the shared folder** · ' + cell('100x install') + ' links into ' + cell(HOME_SHARED) + ' for apps including ' + examples,
    '- **' + ownCount() + ' need an app-specific link** · Use ' + cell('100x install --also claude') + ' for Claude Code or ' + cell('100x install --also <id>') + ' for another target. ' + cell('100x install --also all') + ' uses existing app directories and may link several clients',
    '- **Custom folders and projects** · Use ' + cell('100x install --also-dir <folder>') + ' for a custom path or ' + cell('100x install --project') + ' for a repository copy. Add ' + cell('--project-apps <id>') + ' for an app-specific folder in the checkout',
    '- **OpenCode** · ' + cell('100x install --also opencode') + ' optionally links its own skills folder. Call the skill with ' + cell('@100x'),
    '- **DeepSeek Harness** · Install the [DSH bundle](docs/dsh.md)',
    '',
    '[Find your agent’s skills folder and call form](docs/harnesses.md)',
    END,
  ].join('\n');
}

// Reads the section back out of the README, or null when the markers are missing.
export function readSection(text) {
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start === -1 || end === -1 || end < start) return null;
  return text.slice(start, end + END.length);
}

// Check the counting terms where they are stated so a registry change cannot leave a stale claim.
export const COUNTS = [
  ['README.md', /\b\d+(?= user-level install targets\b)/, total, 'user-level install targets'],
  ['README.md', /\b\d+(?= project-only targets\b)/, projectCount, 'project-only targets'],
  ['docs/install.md', /\b\d+(?= apps read that folder\b)/i, sharedCount, 'apps that read ~/.agents/skills'],
  ['docs/install.md', /(?<=\bthe other )\d+(?= need an app-specific link\b)/i, ownCount, 'apps that need an app-specific link'],
  // The compatibility line stamped into every SKILL.md, which agents read and the page never shows.
  ['lib/skill-meta.mjs', /(?<=\bthe installer knows )\d+(?= of them\b)/, () => appIds().length, 'apps the installer knows'],
];

// `read` is replaced in a test, which is how the check is shown to fail on a wrong number rather than only to pass.
export function countProblems(read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8')) {
  const problems = [];
  for (const [file, pattern, expected, what] of COUNTS) {
    let text;
    try {
      text = read(file);
    } catch {
      problems.push(file + ' cannot be read');
      continue;
    }
    const match = text.match(pattern);
    if (match === null) {
      problems.push(file + ' no longer states ' + what + ' where a test can read it');
      continue;
    }
    const found = Number(match[0]);
    const count = expected();
    if (found !== count) {
      problems.push(file + ' says ' + found + ' ' + what + ', and lib/apps.mjs has ' + count);
    }
  }
  return problems;
}

export function check() {
  const problems = [];
  const page = fs.existsSync(PAGE) ? fs.readFileSync(PAGE, 'utf8') : null;
  if (page === null) problems.push(path.relative(ROOT, PAGE) + ' does not exist');
  else if (page !== renderPage()) problems.push(path.relative(ROOT, PAGE) + ' is out of date. Run: node scripts/harnesses-docs.mjs');
  const readme = fs.readFileSync(README, 'utf8');
  const section = readSection(readme);
  if (section === null) problems.push('README.md has no harnesses section. Run: node scripts/harnesses-docs.mjs');
  else if (section !== renderSection()) problems.push('the harnesses section in README.md is out of date. Run: node scripts/harnesses-docs.mjs');
  problems.push(...countProblems());
  return problems;
}

// Replace only the count, preserving the words around it. Returns the files whose count changed.
export function fixCounts(read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8'), save = (file, text) => fs.writeFileSync(path.join(ROOT, file), text)) {
  const fixed = new Set();
  for (const [file, pattern, expected, what] of COUNTS) {
    let text;
    try {
      text = read(file);
    } catch {
      continue;
    }
    const match = text.match(pattern);
    const count = expected();
    if (match === null || Number(match[0]) === count) continue;
    save(file, text.replace(pattern, String(count)));
    fixed.add(file + ' (' + what + ')');
  }
  return [...fixed];
}

export function write() {
  fs.writeFileSync(PAGE, renderPage());
  const readme = fs.readFileSync(README, 'utf8');
  const section = readSection(readme);
  if (section === null) throw new Error('README.md has no harnesses markers, so there is nowhere to write the section');
  fs.writeFileSync(README, readme.replace(section, renderSection()));
  fixCounts();
  return [PAGE, README];
}
