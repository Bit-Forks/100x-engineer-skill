import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CliError } from './errors.mjs';

// Scope is tied to this invocation. Project files, environment variables and subprocesses cannot
// select it, turn it off or apply it to a concurrent use of the normal CLI.
const scope = new AsyncLocalStorage();
export const inClaude = () => scope.getStore() !== undefined;
export const claudeRoot = () => scope.getStore()?.root ?? null;
export const preparingClaude = () => scope.getStore()?.prepare === true;
export const withClaude = (fn, { prepare = false } = {}) => scope.run({ root: fs.realpathSync(process.cwd()), prepare }, fn);

// Shared validators can suggest a corrective command. Keep those examples
// in the same project scope as the invocation that produced the error.
export const claudeHint = (message) => message.replace(/\b100x (brief|clock|config|finish|handoff|log|prompt|run|shots|solo|triage|verify)\b/g, '100x claude $1');

function checkEntry(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat && !stat.isDirectory() && !(stat.isFile() && stat.nlink === 1)) {
    throw new CliError('Claude project files must be ordinary files or folders without links. Check ' + file);
  }
  return stat;
}

// Check every existing component, including the final one and dangling links. Callers must use
// the returned, normalized path. A path check is not a sandbox against concurrent changes.
export function checkProjectPath(file) {
  const root = claudeRoot();
  if (!root || typeof file !== 'string' || !file || file.includes('\0')) throw new CliError('Expected a file in the selected Claude project.');
  const full = path.resolve(root, file);
  const rel = path.relative(root, full);
  if (path.isAbsolute(rel) || rel === '..' || rel.startsWith('..' + path.sep)) throw new CliError('The path leaves the selected Claude project.');
  let at = root;
  if (rel) for (const part of rel.split(path.sep)) {
    if (process.platform === 'win32' && (part.includes(':') || /[ .]$/.test(part))) throw new CliError('Use an ordinary project path.');
    at = path.join(at, part);
    if (!checkEntry(at)) break;
  }
  return full;
}

// Many older readers accept a path under the state folder without another check, e.g. a
// per-round archive or a PNG. Never follow a pre-existing link through those readers.
export function checkTree(dir) {
  const folders = [dir];
  while (folders.length) {
    const current = folders.pop();
    for (const name of fs.readdirSync(current)) {
      const file = path.join(current, name);
      if (checkEntry(file)?.isDirectory()) folders.push(file);
    }
  }
}

function ownerHome() {
  const home = os.homedir();
  if (!path.isAbsolute(home)) throw new CliError('Use an absolute home directory outside the selected project.');
  // The key and verified browser installation must never come from the checkout.
  // Resolve the closest existing parent even when HOME itself has not been created.
  let base = home;
  while (!fs.existsSync(base) && path.dirname(base) !== base) base = path.dirname(base);
  const real = path.resolve(fs.realpathSync(base), path.relative(base, home));
  const within = path.relative(claudeRoot(), real);
  if (within && !path.isAbsolute(within) && within !== '..' && !within.startsWith('..' + path.sep)) {
    throw new CliError('Use a home directory outside the selected project.');
  }
  return real;
}

export function checkClaudeHome() {
  const dir = path.join(ownerHome(), '.100x');
  checkEntry(dir);
  checkEntry(path.join(dir, 'audit.key'));
}

export function checkClaudeProject({ readState = true } = {}) {
  const root = claudeRoot();
  const home = ownerHome();
  const tool = path.join(home, '.100x');
  if (root === path.parse(root).root || root === home || root === tool || root.startsWith(tool + path.sep)) {
    throw new CliError('Run 100x claude from the intended project folder.');
  }
  if (fs.existsSync(checkProjectPath('.100x/install.json'))) throw new CliError('This is a 100x installation folder. Select a project instead.');
  if (!readState) return;
  for (const dir of ['.100x', 'verify']) {
    const file = checkProjectPath(dir);
    if (fs.existsSync(file)) {
      if (!fs.statSync(file).isDirectory()) throw new CliError(`${dir} must be a directory.`);
      checkTree(file);
    }
  }
  checkProjectPath('package.json');
}
