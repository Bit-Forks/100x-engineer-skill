import fs from 'node:fs';
import path from 'node:path';
import { EDITS, leftOut, pluginText } from './claude-plugin-edits.mjs';
import { repositoryUrl } from './skill-meta.mjs';

// The directory ships this folder alone. Only the icon and the user-facing README are
// hand-written here. Build the rest from the package, notices, reviewed skills and
// their Claude adaptations. Nothing in the generated folder is a link to another app.
export const PLUGIN_DIR = path.join('plugins', '100x');
// Not `100x`: the directory refuses a name that looks like another once 1 reads as l and 0 as o (`100x` ~ `loot`, `Loop`). The name is permanent once listed, and
// it is the prefix of every call in Claude Code, so a change goes through `/100x-engineer:` in the skills and the README as well. The test keeps them equal.
export const PLUGIN_NAME = '100x-engineer';
export const DISPLAY_NAME = '100x Engineer';
// The directory takes the listing icon from the first submission only, so it is a file of its own and the build never rewrites it.
export const ICON = '.claude-plugin/icon.png';
export const HAND_WRITTEN = ['README.md', ICON];
export const AUTHOR_NAME = 'Dead Internet Studios';
export const DESCRIPTION =
  'Reproduce a bug, check the fix and keep a receipt. For larger tasks, track each request through tests, screenshots and an optional Claude review. Requires the separate 100x CLI.';

// Local file limits. Passing these checks cannot predict the directory review. See https://claude.com/docs/plugins/pre-submission-checklist
export const LIMITS = { maxFiles: 512, maxTextBytes: 256 * 1024, minReadmeWords: 40 };

export function pluginManifest(pkg) {
  const repository = repositoryUrl(pkg);
  const owner = /github\.com\/([^/]+)\//.exec(repository)?.[1];
  return {
    name: PLUGIN_NAME,
    displayName: DISPLAY_NAME,
    icon: `./${ICON}`,
    version: pkg.version,
    description: DESCRIPTION,
    author: { name: AUTHOR_NAME, url: `https://github.com/${owner}` },
    homepage: repository,
    repository,
    license: pkg.license,
    keywords: ['claude-code', 'software-testing', 'code-review', 'debugging', 'screenshots', 'project-planning'],
  };
}

// Every file under `dir` as a path with `/`, relative to `dir`, sorted. A missing folder has none.
export function listFiles(dir) {
  const out = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const next = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(next);
      else out.push(next);
    }
  };
  if (fs.existsSync(dir)) walk('');
  return out.sort();
}

export const SCRIPT = /\.(mjs|cjs|js|jsx|ts|tsx|sh|bash|zsh|py|rb|ps1|bat|cmd)$/i;

// The files the build owns, as relative path -> contents. The files in HAND_WRITTEN are not among them.
export function generatedFiles(root) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const files = new Map();
  files.set('.claude-plugin/plugin.json', Buffer.from(`${JSON.stringify(pluginManifest(pkg), null, 2)}\n`));
  for (const name of ['LICENSE', 'NOTICE.md']) files.set(name, fs.readFileSync(path.join(root, name)));
  const shipped = listFiles(path.join(root, 'skills')).filter((rel) => !leftOut(rel));
  for (const rel of Object.keys(EDITS)) {
    if (!shipped.includes(rel)) throw new Error(`Missing reviewed Claude plugin source: skills/${rel}`);
  }
  for (const rel of shipped) {
    const source = path.join(root, 'skills', rel);
    if (!rel.endsWith('.md') || !fs.lstatSync(source).isFile()) throw new Error(`Unreviewed Claude plugin source: skills/${rel}`);
    const text = pluginText(rel, fs.readFileSync(source, 'utf8'), { root });
    files.set(`skills/${rel}`, Buffer.from(text));
  }
  return files;
}

// The ways the plugin folder differs from what the build would write: a file that is missing, one that differs, and one the build does not own.
export function pluginProblems(root) {
  const dir = path.join(root, PLUGIN_DIR);
  const want = generatedFiles(root);
  const problems = [];
  for (const [rel, bytes] of want) {
    const file = path.join(dir, rel);
    if (!fs.existsSync(file)) problems.push(`${rel} is missing`);
    else if (!fs.readFileSync(file).equals(bytes)) problems.push(`${rel} differs from its source`);
  }
  for (const rel of listFiles(dir)) if (!want.has(rel) && !HAND_WRITTEN.includes(rel)) problems.push(`${rel} is not written by the build`);
  for (const rel of HAND_WRITTEN) if (!fs.existsSync(path.join(dir, rel))) problems.push(`${rel} is missing`);
  return problems;
}

// Remove every folder under `dir` that holds nothing, deepest first. `dir` itself stays.
function pruneEmptyFolders(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const sub = path.join(dir, entry.name);
    pruneEmptyFolders(sub);
    if (!fs.readdirSync(sub).length) fs.rmdirSync(sub);
  }
}

// Write the plugin folder, and remove what the build no longer owns so a renamed or deleted skill leaves nothing behind, folders included.
export function buildPlugin(root) {
  const dir = path.join(root, PLUGIN_DIR);
  const want = generatedFiles(root);
  let written = 0;
  for (const [rel, bytes] of want) {
    const file = path.join(dir, rel);
    if (fs.existsSync(file) && fs.readFileSync(file).equals(bytes)) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
    written += 1;
  }
  let removed = 0;
  for (const rel of listFiles(dir)) {
    if (want.has(rel) || HAND_WRITTEN.includes(rel)) continue;
    fs.rmSync(path.join(dir, rel));
    removed += 1;
  }
  pruneEmptyFolders(dir);
  return { written, removed };
}
