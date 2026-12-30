// Standalone, read-only preflight for a disposable POSIX guest. Do not mount the operator kit in the guest.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const get = (file) => fs.lstatSync(file, { throwIfNoEntry: false });
const has = (file) => Boolean(get(file));
const real = (file) => {
  try {
    return fs.realpathSync(file);
  } catch {
    return null;
  }
};
const entries = (file) => has(file) ? fs.readdirSync(file).sort() : [];
const digest = (file) => {
  if (!get(file)?.isFile()) return null;
  const data = fs.readFileSync(file);
  return createHash('sha256').update(data).digest('hex');
};
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const packageName = '100x-engineer-skill';
const managed = ['/Library/Application Support/ClaudeCode', '/etc/claude-code'];
const extra = ['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md', '.claude/CLAUDE.md', '.claude/agents', '.claude/commands', '.claude/rules', '.claude/plugins', '.mcp.json', '.codex', '.cursor', '.github/copilot-instructions.md'];

function matchesPackage(root, manifest) {
  if (!Array.isArray(manifest) || !manifest.length) return false;
  const expected = new Map(manifest.map((row) => [row.path, row.sha256]));
  if (expected.size !== manifest.length) return false;
  function verify(folder, prefix) {
    for (const name of entries(folder)) {
      const file = path.join(folder, name);
      const relative = prefix + name;
      if (get(file).isDirectory()) {
        if (!verify(file, relative + '/')) return false;
      } else {
        if (!expected.has(relative) || digest(file) !== expected.get(relative)) return false;
        expected.delete(relative);
      }
    }
    return true;
  }
  return verify(root, '') && expected.size === 0;
}

// Return only category names and counts. No environment values, account names, machine paths or raw inventories.
export function inspectEnvironment({ project, home, env, prefix, manifest, system = managed, guestRoot }) {
  const issues = new Set();
  const test = (ok, issue) => { if (!ok) issues.add(issue); };
  const clean = !prefix && !manifest;
  const folder = real(project);
  const base = real(home);
  if (!base || !folder || !get(folder).isDirectory() || !get(base).isDirectory()) throw new Error('Use existing directories');
  // The standalone command always walks to the filesystem root. Synthetic tests supply their own guest filesystem.
  const top = guestRoot ? real(guestRoot) : path.parse(folder).root;
  const within = (dir) => dir === top || dir.startsWith(top.endsWith(path.sep) ? top : top + path.sep);
  if (!top || !within(folder) || !within(base)) throw new Error('The project and home must belong to this guest');
  const git = path.join(folder, '.git');
  const repo = clean ? null : path.resolve(prefix, 'lib/node_modules', packageName);
  test(!!get(git)?.isDirectory() && equal(entries(folder), ['.git']) && !entries(path.join(git, 'refs/heads')).length &&
    !['index', 'packed-refs', 'logs', 'worktrees', 'modules', 'objects/info/alternates'].some((name) => has(path.join(git, name))) &&
    entries(path.join(git, 'objects')).every((name) => ['info', 'pack'].includes(name) && !entries(path.join(git, 'objects', name)).length) &&
    entries(path.join(git, 'hooks')).every((name) => name.endsWith('.sample')), 'fresh empty repository');
  const cfg = path.join(git, 'config');
  const gitText = get(cfg)?.isFile() ? fs.readFileSync(cfg, 'utf8') : '';
  const configLines = gitText.split('\n').map((line) => line.trim());
  test(configLines.some((line) => /^name\s*=\s*Example Operator$/i.test(line)) &&
    configLines.some((line) => /^email\s*=\s*operator@example\.invalid$/i.test(line)) &&
    !/hooksPath|fsmonitor|include|remote |insteadOf|credential|filter /i.test(gitText), 'synthetic local Git identity and ordinary config');
  for (let dir = folder; ; dir = path.dirname(dir)) {
    if (dir !== base) test(![...extra, '.claude', '.agents', '.100x', 'node_modules', ...(dir === folder ? [] : ['.git'])].some((name) => has(path.join(dir, name))), 'ancestor instructions or tools');
    if (dir === top) break;
  }
  test(!system.some((dir) => entries(dir).length), 'managed settings');
  test(![...extra, '.claude/session-env', '.claude/memory', '.npm/_npx', '.config/gh', '.aws', '.netlify',
    '.config/vercel', '.vercel', '.config/gcloud', '.ssh', '.git-credentials', '.gitconfig', '.config/git/config', '.config/claude', '.cache/claude']
    .some((name) => entriesOrFile(path.join(base, name))), 'home instructions, sessions, tools or credentials');
  const projects = path.join(base, '.claude/projects');
  test(entries(projects).every((dir) => !entriesOrFile(path.join(projects, dir, 'memory'))), 'previous client memory');
  if (clean) test(!entriesOrFile(projects), 'previous client projects');
  test(!Object.keys(env).some((k) => /^(?:X100_|CLAUDE_CONFIG_DIR$|CLAUDE_CODE_|GIT_(?:CONFIG|DIR|WORK_TREE|TEMPLATE)|NODE_(?:OPTIONS|PATH)|SSH_AUTH_SOCK|(?:VERCEL|NETLIFY|AWS|AZURE|GOOGLE|GITHUB|GH|SUPABASE|RAILWAY|CLOUDFLARE|HEROKU|FIREBASE)_|.*(?:SECRET|TOKEN|PASSWORD|API_KEY|PRIVATE_KEY)$)/i.test(k) && env[k]), 'inherited environment or credentials');
  test(real(env.HOME ?? '') === base && (!env.USERPROFILE || real(env.USERPROFILE) === base), 'home override');
  const dirs = (env.PATH ?? '').split(path.delimiter);
  test(dirs.length && dirs.every((dir) => path.isAbsolute(dir)), 'relative executable path');
  const programs = dirs.flatMap((dir) => ['100x', '100x.cmd', '100x.exe'].map((name) => path.join(dir, name))).filter(has);
  const prefixes = new Set([path.join(base, '.local'), ...dirs.filter(Boolean).map((dir) => path.dirname(dir))]);
  const folders = ['.agents/skills', '.claude/skills'].map((name) => path.join(base, name));
  const state = path.join(base, '.100x');
  const localBin = path.join(base, '.local/bin/100x');
  for (const root of prefixes) {
    const installed = path.join(root, 'lib/node_modules', packageName);
    if (has(installed)) test(!clean && real(installed) === real(repo), 'another package prefix');
  }
  if (clean) {
    test(!programs.length && !has(localBin) && !has(state), 'unexpected command or state');
    test(folders.every((dir) => !entries(dir).length), 'unexpected skills');
  } else {
    test(!!real(repo) && matchesPackage(repo, manifest), 'installed package content');
    const executable = real(path.join(repo, 'bin/100x.mjs'));
    test(executable && programs.length && programs.every((file) => real(file) === executable) &&
      real(localBin) === executable && real(path.join(state, 'bin/100x')) === executable, 'missing or wrong executable');
    const names = manifest.flatMap(({ path: file }) => file.match(/^skills\/([^/]+)\/SKILL\.md$/)?.slice(1) ?? []).sort();
    test(names.length === 14 && ['100x', '100x-setup', '100x-cook'].every((name) => names.includes(name)), 'incomplete manifest');
    for (const dir of folders) {
      const expected = [...names, 'unslop-text'].sort((a, b) => a < b ? -1 : Number(a !== b));
      test(equal(entries(dir), expected) && expected.every((name) => {
        const target = path.join(repo, name === 'unslop-text' ? 'vendor' : 'skills', name);
        return real(path.join(dir, name)) === real(target) && get(path.join(target, 'SKILL.md'))?.isFile();
      }), 'skills missing, changed or unexpected');
    }
    const settings = path.join(state, 'config.json');
    const config = get(settings)?.isFile() ? JSON.parse(fs.readFileSync(settings, 'utf8')) : {};
    test(config.deploy?.preview === 'off' && !config.deploy.previewCommand && !config.review?.command, 'preview or command settings');
  }
  return {
    checksPassed: issues.size === 0, issues: [...issues], commandCount: programs.length,
    manual: ['Image and network isolation', 'Policy, memory and integrations', 'Dedicated login, tool access and skill discovery', 'Quota and stop mechanism'],
  };
}

function entriesOrFile(file) {
  const stat = get(file);
  return stat && (!stat.isDirectory() || fs.readdirSync(file).length);
}

if (process.argv[1] && real(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [mode, project, prefix, file, ...rest] = process.argv.slice(2);
    if (!project || rest.length || !(mode === 'base' && !prefix || mode === 'installed' && prefix && file)) throw new Error();
    const result = inspectEnvironment({ project, home: os.homedir(), env: process.env, prefix, manifest: file && JSON.parse(fs.readFileSync(file, 'utf8')) });
    console.log(JSON.stringify(result, null, 2));
    if (!result.checksPassed) process.exitCode = 1;
  } catch {
    console.error('Preflight incomplete. Use node environment.mjs base <project> or installed <project> <prefix> <manifest> on a disposable guest.');
    process.exitCode = 2;
  }
}
