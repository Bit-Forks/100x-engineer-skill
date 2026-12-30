import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { CliError } from './errors.mjs';
import { globalDir } from './paths.mjs';
import { INSTALLS, PINS } from './pins.mjs';

function candidateBases(cwd) {
  const bases = [];
  if (process.env.X100_PLAYWRIGHT_FROM) bases.push(process.env.X100_PLAYWRIGHT_FROM);
  bases.push(cwd, globalDir());
  return bases;
}

export function resolvePlaywright(cwd = process.cwd()) {
  for (const base of candidateBases(cwd)) {
    try {
      const require = createRequire(path.join(base, 'resolve.js'));
      let dir = path.dirname(require.resolve('playwright'));
      while (!fs.existsSync(path.join(dir, 'package.json'))) dir = path.dirname(dir);
      const playwright = require('playwright');
      if (playwright?.chromium) {
        return { base, root: dir, version: JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version, playwright };
      }
    } catch {
      // try the next base
    }
  }
  return null;
}

export function browserCacheDir() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH && process.env.PLAYWRIGHT_BROWSERS_PATH !== '0') return process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (process.platform === 'win32') return path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'ms-playwright');
  return process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright') : path.join(os.homedir(), '.cache', 'ms-playwright');
}

export function chromiumBuilds() {
  try {
    return fs.readdirSync(browserCacheDir()).filter((name) => name.startsWith('chromium'));
  } catch {
    return [];
  }
}

export const INSTALL_HINT = `Run \`100x browsers\` once. It installs Playwright ${PINS.playwright.version}, checked against its pinned hash, and the Chromium build that version names into ~/.100x.`;

// The Claude browser lives separately from standalone and project installs. Keep this revision
// in sync with the Chromium headless shell named by the Playwright pin in pins.mjs.
const CLAUDE_CHROMIUM = '1255';
// The pinned core tarball's extracted tree, using sorted relative names and each file's SHA-256.
const CLAUDE_CORE_TREE = '0cb17fe1af7a6d42333ed8e14066ddbc6616cdb4e458b18926e30702adeb401f';
const HEADLESS_FOLDERS = {
  'darwin-x64': 'mac-x64',
  'darwin-arm64': 'mac-arm64',
  'linux-x64': 'linux64',
  'linux-arm64': 'linux-arm64',
  'win32-x64': 'win64',
  'win32-arm64': 'win64',
};

export const CLAUDE_BROWSER_HINT = 'Only the owner can add a browser. See the plugin README for optional setup.';
export const claudeBrowserDir = () => path.join(fs.realpathSync(os.homedir()), '.100x', 'claude-browser');
export const claudeBrowserCache = (dir) => path.join(dir, 'builds');

function ordinary(file, isDirectory = false) {
  const stat = fs.lstatSync(file);
  return isDirectory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1;
}

// Readiness only inspects the isolated owner's lock and version, plus the paths. No require,
// installer, write, project resolution or environment override belongs in this check.
export function inspectClaudeBrowser(dir = claudeBrowserDir()) {
  try {
    const appleSilicon = process.platform === 'darwin' && os.cpus().some((cpu) => cpu.model.includes('Apple'));
    const platform = HEADLESS_FOLDERS[`${process.platform}-${appleSilicon ? 'arm64' : process.arch}`];
    if (!platform || fs.realpathSync(dir) !== dir) return null;
    const modules = path.join(dir, 'node_modules');
    const lockPath = path.join(modules, '.package-lock.json');
    if (!ordinary(modules, true) || !ordinary(lockPath)) return null;
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    for (const name of INSTALLS.playwright) {
      const module = path.join(modules, name);
      if (!ordinary(module, true)) return null;
      const manifest = path.join(module, 'package.json');
      if (!ordinary(manifest)) return null;
      const saved = lock.packages?.[`node_modules/${name}`];
      const { version, integrity } = PINS[name];
      if (saved?.version !== version || saved.integrity !== integrity || JSON.parse(fs.readFileSync(manifest, 'utf8')).version !== version) return null;
    }
    const core = path.join(modules, 'playwright-core');
    const metadata = path.join(core, 'browsers.json');
    if (!ordinary(metadata)) return null;
    const chromium = JSON.parse(fs.readFileSync(metadata, 'utf8')).browsers.find((browser) => browser.name === 'chromium-headless-shell');
    if (chromium?.revision !== CLAUDE_CHROMIUM) return null;
    const build = path.join(claudeBrowserCache(dir), `chromium_headless_shell-${CLAUDE_CHROMIUM}`);
    const executable = path.join(build, `chrome-headless-shell-${platform}`, `chrome-headless-shell${process.platform === 'win32' ? '.exe' : ''}`);
    if (!ordinary(path.join(build, 'INSTALLATION_COMPLETE')) || !ordinary(executable) || fs.realpathSync(executable) !== executable) return null;
    fs.accessSync(executable, fs.constants.X_OK);
    return { core, build, executable, version: PINS.playwright.version, revision: chromium.revision };
  } catch {
    return null;
  }
}

function checkInstalledTree(dir, hash, prefix = '') {
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name);
    const relative = `${prefix}${name}`;
    if (name !== 'node_modules' && ordinary(file, true)) {
      checkInstalledTree(file, hash, `${relative}/`);
    } else {
      if (!ordinary(file)) throw new CliError(`The Claude browser installation contains an unexpected link or dependency. ${CLAUDE_BROWSER_HINT}`);
      if (hash) hash.update(relative).update('\0').update(createHash('sha256').update(fs.readFileSync(file)).digest());
    }
  }
}

export function loadClaudeBrowser(dir) {
  const found = inspectClaudeBrowser(dir);
  if (!found) throw new CliError(`The pinned Claude browser is unavailable. ${CLAUDE_BROWSER_HINT}`);
  const coreHash = createHash('sha256');
  checkInstalledTree(found.core, coreHash);
  if (coreHash.digest('hex') !== CLAUDE_CORE_TREE) throw new CliError('The installed Claude Playwright files differ from the pin. Leave them intact for the owner to inspect.');
  checkInstalledTree(found.build);
  return { ...found, playwright: createRequire(import.meta.url)(path.join(found.core, 'index.js')) };
}
