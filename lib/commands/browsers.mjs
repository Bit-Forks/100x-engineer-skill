import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { browserEnvironment } from '../claude-browser.mjs';
import { inClaude } from '../claude-scope.mjs';
import { CliError } from '../errors.mjs';
import { globalDir } from '../paths.mjs';
import { runProgram } from '../proc.mjs';
import { CLAUDE_BROWSER_HINT, chromiumBuilds, claudeBrowserCache, claudeBrowserDir, inspectClaudeBrowser, resolvePlaywright } from '../playwright.mjs';
import { INSTALLS, PINS, pinned, verifyPinned } from '../pins.mjs';

const usage = `
100x browsers [--check]

Installs Playwright and Chromium into ~/.100x when nothing on this machine provides them. Playwright is pinned to one version and the SHA-512 hash of its package,
and Chromium is the build that version names. A package whose hash differs is removed and nothing runs.
Does nothing when 100x shots can already find a browser. --check only reports, exit code 1 when missing.
Run it in the foreground and let it finish. A download left in the background dies when its shell call returns.
The installers' progress lines are kept and shown only when one of them fails.
`;

// The installers print a progress line for every 10 percent, which buries the answer for an agent. Keep the output, show it on failure.
export function install(label, command, args, options) {
  const result = runProgram(command, args, { ...options, encoding: 'utf8' });
  if (result.status === 0) return;
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim().split('\n').slice(-15).join('\n');
  throw new CliError(`${label} failed${result.status === null ? ` (${result.error?.message ?? 'did not start'})` : ` with exit code ${result.status}`}.\n${output}`);
}

function installClaudeBrowser(check) {
  const dir = claudeBrowserDir();
  const found = inspectClaudeBrowser(dir);
  if (found) {
    console.log(`Claude browser available. Playwright ${found.version}, Chromium build ${found.revision}.`);
    return;
  }
  if (check) {
    console.log(`Claude browser unavailable. ${CLAUDE_BROWSER_HINT}`);
    process.exitCode = 1;
    return;
  }
  const parent = path.dirname(dir);
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
  if (fs.realpathSync(parent) !== parent || fs.lstatSync(dir, { throwIfNoEntry: false })) throw new CliError('An unexpected Claude browser folder already exists. Leave it intact for the owner to inspect.');
  const staged = fs.mkdtempSync(path.join(parent, 'claude-browser-install-'));
  try {
    const env = browserEnvironment(staged);
    const opts = { cwd: staged, env };
    const npm = path.join(path.dirname(process.execPath), process.platform === 'win32' ? 'node_modules/npm/bin/npm-cli.js' : 'npm');
    const userNpmrc = path.join(staged, 'user.npmrc');
    const globalNpmrc = path.join(staged, 'global.npmrc');
    fs.writeFileSync(userNpmrc, '');
    fs.writeFileSync(globalNpmrc, '');
    console.log(`Installing pinned Playwright ${PINS.playwright.version} and its Chromium build for Claude shots.`);
    install('Installing Claude Playwright', process.execPath, [npm, 'install', '--prefix', staged, '--registry=https://registry.npmjs.org', '--userconfig', userNpmrc, '--globalconfig', globalNpmrc, '--no-audit', '--no-fund', '--no-update-notifier', '--ignore-scripts', '--save-exact', ...INSTALLS.playwright.map(pinned)], opts);
    verifyPinned(staged, INSTALLS.playwright);
    const browserCli = path.join(staged, 'node_modules', 'playwright', 'cli.js');
    install('Installing Claude Chromium', process.execPath, [browserCli, 'install', 'chromium', '--only-shell'], { ...opts, env: { ...env, PLAYWRIGHT_BROWSERS_PATH: claudeBrowserCache(staged) } });
    if (!inspectClaudeBrowser(staged)) throw new CliError('Playwright did not install the pinned Claude Chromium build.');
    fs.rmSync(path.join(staged, '.npm'), { recursive: true, force: true });
    fs.rmSync(userNpmrc);
    fs.rmSync(globalNpmrc);
    fs.renameSync(staged, dir);
    console.log('Claude browser ready.');
  } finally {
    fs.rmSync(staged, { recursive: true, force: true, maxRetries: 3 });
  }
}

export default {
  name: 'browsers',
  summary: 'Install Playwright and Chromium into ~/.100x if they are missing.',
  usage,
  async run(argv) {
    if (inClaude()) {
      if (argv.length > 1 || (argv.length && !['--check', '--install'].includes(argv[0]))) {
        throw new CliError('Use 100x claude browsers --check to inspect the browser. Only the owner runs the separate --install step.');
      }
      return installClaudeBrowser(argv[0] !== '--install');
    }
    const { values } = parseArgs({ args: argv, options: { check: { type: 'boolean' } } });
    const found = resolvePlaywright();
    if (found && chromiumBuilds().length) {
      console.log(`already available. Playwright ${found.version} via ${found.base}`);
      return undefined;
    }
    if (values.check) {
      console.log('not available');
      process.exitCode = 1;
      return undefined;
    }
    fs.mkdirSync(globalDir(), { recursive: true });
    console.log(`Installing Playwright ${PINS.playwright.version} into ${globalDir()}. This takes a minute or two, and the output is kept unless it fails.`);
    install('Installing Playwright', 'npm', ['install', '--prefix', globalDir(), '--no-audit', '--no-fund', '--ignore-scripts', '--save-exact', ...INSTALLS.playwright.map(pinned)]);
    verifyPinned(globalDir(), INSTALLS.playwright);
    console.log(`Installing the Chromium build that Playwright ${PINS.playwright.version} names. The download is large.`);
    install('Installing Chromium', path.join(globalDir(), 'node_modules', '.bin', process.platform === 'win32' ? 'playwright.cmd' : 'playwright'), ['install', 'chromium']);
    console.log('installed Playwright and Chromium into', globalDir());
    return undefined;
  },
};
