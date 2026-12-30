import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { claudeShotOptions, claudeShotTarget, stageClaudeShots } from '../claude-browser.mjs';
import { claudeCaptureContext, matchesCaptureArtifact, readClaudeCapture, sealClaudeCapture } from '../claude-capture.mjs';
import { checkProjectPath, claudeRoot, inClaude } from '../claude-scope.mjs';
import { CliError } from '../errors.mjs';
import { checkJourneyOptions, journeyDirectory, readJourney } from '../journey.mjs';
import { changes, comparisonReport } from '../journey-changes.mjs';
import { readPair } from '../journey-history.mjs';
import { MATRICES, parseSteps, parseViewports, resolveTarget, runMatrix, viewportsFor } from '../matrix.mjs';
import { findProjectRoot } from '../paths.mjs';
import { CLAUDE_BROWSER_HINT, claudeBrowserDir, inspectClaudeBrowser } from '../playwright.mjs';
import { signingKey } from '../seal.mjs';

const usage = `
100x shots <url|file|folder> [options]
100x shots --compare <earlier-folder> <later-folder> [--out NEW] [--json]

Opens the target in headless Chromium at many viewports and device pixel ratios, takes a screenshot per state,
and runs mechanical checks. Broken means a real defect (overflow, cut-off text, stretched or blurry canvas,
broken image, console error, failed step, blank page). Weak means a guideline miss (tap target under 44px,
text under 12px on phones, overlapping controls, no viewport meta). Info is context.
It also saves every string the page showed, once each and one per line, in texts.txt next to the screenshots.
Those are the words a person reads, including text a script put there, so \`100x text lint <texts.txt> --profile ui\` checks the real copy.

Options
  --label <name>        Folder under .100x/shots. Default "run". Use core, build, pass-1, pass-2, pass-3, must-not-break, final.
  --out <dir>           Exact output folder. Overrides --label.
  --matrix <name>       ${Object.keys(MATRICES).join(', ')}. Default standard. all-rotate adds a rotate test.
  --viewports <list>    WIDTHxHEIGHT[@DPR] comma list, for example 390x844@3,844x390@3. Overrides --matrix.
  --steps <file|json>   States to reach. [{"click":"text=Start"},{"wait":500},{"shot":"playing"}]
                        Actions. goto click tap dblclick hover fill press type wait waitFor scroll eval viewport shot.
  --journey <file.json> Check a real task and save its pictures in a portable journey.html. Standalone only.
                        Defaults to phone and desktop. Stops at the first missed step per size. Any broken check exits 1.
                        Use a new --out folder or omit it. Read the file first. It operates the app in a fresh browser.
                        {"title":"Save an ink","steps":[{"fill":["#ink","Blue"]},{"tap":"#save"},{"reload":true},
                        {"expect":{"label":"After reload","selector":"#ink","value":"Blue"}}]}
                        Actions. click tap dblclick hover waitFor press fill select reload expect download restore.
                        waitFor takes a selector (10 seconds) or {"selector":"#save","timeoutMs":45000} (1–60000 ms).
                        Restore sends the last opened JSON download back to the same local app. Follow it with expect.
                        Inspect the labels and pictures before sharing the HTML. The rest of the folder is private.
  --compare             Put two earlier --journey runs side by side in comparison.html. No browser needed.
                        Give the original folders in time order. Use the same task and screen settings on this machine.
                        The exit status follows the later run. Allowed with --out and --json only. Standalone only.
  --init-script <file>  JavaScript run before the page loads. Seed localStorage to test late game numbers.
  --wait <ms|selector>  Extra wait after load.
  --large-text          Take one extra picture after the steps at twice the root font size, before rotation.
                        A layout stress test for relative type. Fixed pixel sizes stay fixed. Standalone only.
  --resize-test         After the states, rotate the viewport without reloading and check again.
  --full-page           Full page screenshots instead of the viewport.
  --no-checks           Screenshots only.
  --sound               Leave audio on. Default is muted.
  --fail-on-broken      Exit code 1 when anything is broken.
  --json                Print the whole result as JSON.
`;

function publishClaudeShots(staged, outDir, context, checks, key) {
  const current = claudeCaptureContext(claudeRoot());
  if (current.project !== context.project || current.run !== context.run) throw new CliError('The project started a new run during capture. Take the screenshots again.');
  const result = sealClaudeCapture(staged, context, path.basename(outDir), checks, key);
  const files = new Set([...Object.keys(result.claudeCapture.artifacts), 'matrix.json', 'matrix.json.seal']);
  fs.mkdirSync(checkProjectPath(outDir), { recursive: true });
  const writing = checkProjectPath(path.join(outDir, '.publishing'));
  try {
    fs.mkdirSync(writing);
  } catch (error) {
    if (error.code === 'EEXIST') throw new CliError('A screenshot publish is already in progress for this label.');
    throw error;
  }
  const backedUp = [];
  const published = [];
  try {
    let previous;
    try { previous = readClaudeCapture(outDir, context.project, key)?.manifest; } catch {}
    const owned = new Set();
    if (previous) {
      owned.add('matrix.json.seal');
      owned.add('matrix.json');
      for (const [file, digest] of previous.artifacts) {
        if (matchesCaptureArtifact(path.join(outDir, file), digest)) owned.add(file);
      }
    }
    for (const file of files) {
      const destination = checkProjectPath(path.join(outDir, file));
      if (fs.lstatSync(destination, { throwIfNoEntry: false }) && !owned.has(file)) throw new CliError(`The screenshot label contains an existing ${file} outside its approved capture. Move it or choose another label.`);
    }
    // Hide the old seal first and publish the new one last. Keep the old files until the publish succeeds.
    for (const file of owned) {
      fs.renameSync(checkProjectPath(path.join(outDir, file)), path.join(writing, file));
      backedUp.push(file);
    }
    for (const file of files) {
      fs.copyFileSync(path.join(staged, file), checkProjectPath(path.join(outDir, file)), fs.constants.COPYFILE_EXCL);
      published.push(file);
    }
  } catch (error) {
    try {
      for (const file of published.reverse()) fs.rmSync(checkProjectPath(path.join(outDir, file)), { force: true });
      for (const file of backedUp.reverse()) {
        fs.copyFileSync(path.join(writing, file), checkProjectPath(path.join(outDir, file)), fs.constants.COPYFILE_EXCL);
      }
    } catch {
      throw new CliError('A screenshot publish could not restore its previous files. The backup is in the label folder under .publishing.');
    }
    fs.rmSync(writing, { recursive: true, force: true });
    throw error;
  }
  fs.rmSync(writing, { recursive: true, force: true });
  return result;
}

function compare(values, folders) {
  if (folders.length !== 2 || folders.some(dir => !dir.trim()) ||
    Object.keys(values).some(key => !['compare', 'out', 'json'].includes(key))) {
    throw new CliError('Usage: 100x shots --compare <earlier-folder> <later-folder> [--out NEW] [--json]');
  }
  const pair = readPair(...folders);
  const summary = ({ result }) => {
    const { passed, total } = result.journey;
    const { broken, weak } = result.summary.totals;
    return { passed, total, broken, weak };
  };
  const earlier = summary(pair.earlier);
  const later = summary(pair.later);
  const difference = changes(pair);
  const html = comparisonReport(pair, difference);
  const root = findProjectRoot(process.cwd());
  const dir = journeyDirectory(root ? path.join(root, '.100x', 'journeys') : null, values.out);
  const report = path.join(dir, 'comparison.html');
  fs.writeFileSync(report, html, { flag: 'wx', mode: 0o600 });
  if (values.json) {
    console.log(JSON.stringify({ report, earlier, later, sameTarget: pair.sameTarget, changes: difference.counts }, null, 2));
  } else {
    console.log(`Before ${earlier.passed} of ${earlier.total} passed. After ${later.passed} of ${later.total} passed, ${later.broken} broken.`);
    if (!pair.sameTarget) console.log('The two runs used different addresses.');
    console.log(`Compare ${report}`);
    console.log('Inspect the labels and pictures before sharing this page. Keep both run folders private.');
  }
  if (later.passed < later.total || later.broken) process.exitCode = 1;
}

export default {
  name: 'shots',
  summary: 'Screenshot and check a page across many resolutions and states.',
  usage,
  async run(argv) {
    const { values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        label: { type: 'string' },
        out: { type: 'string' },
        matrix: { type: 'string' },
        viewports: { type: 'string' },
        steps: { type: 'string' },
        journey: { type: 'string' },
        compare: { type: 'boolean' },
        'init-script': { type: 'string' },
        wait: { type: 'string' },
        'large-text': { type: 'boolean' },
        'resize-test': { type: 'boolean' },
        'full-page': { type: 'boolean' },
        'no-checks': { type: 'boolean' },
        sound: { type: 'boolean' },
        'fail-on-broken': { type: 'boolean' },
        json: { type: 'boolean' },
      },
    });
    const scoped = inClaude();
    if (values.compare && scoped) throw new CliError('--compare is only available in standalone 100x shots.');
    if (values.compare) return compare(values, positionals);
    const hasJourney = values.journey !== undefined;
    if (values['large-text'] && scoped) throw new CliError('--large-text is only available in standalone 100x shots.');
    if (values['large-text'] && hasJourney) throw new CliError('Use --journey without --large-text. Run the text size check separately.');
    if (hasJourney && scoped) throw new CliError('--journey is only available in standalone 100x shots.');
    if (hasJourney && positionals.length !== 1) throw new CliError('A journey needs one target. Run `100x shots <target> --journey <file.json>`.');
    if (!positionals[0] || (scoped && positionals.length !== 1)) {
      throw new CliError(scoped ? 'Usage: 100x claude shots http://127.0.0.1:PORT [--label NAME] [--matrix NAME | --viewports LIST] [--steps JSON].' : 'Usage: 100x shots <url|file|folder> [options]. Run `100x help shots`.');
    }
    const cwd = scoped ? claudeRoot() : process.cwd();
    const url = scoped ? claudeShotTarget(positionals[0]) : resolveTarget(positionals[0], cwd);
    const local = scoped ? claudeShotOptions(values, url) : null;
    const pair = hasJourney && values.viewports === undefined && values.matrix === undefined;
    const matrixName = pair ? 'phone-desktop' : values.viewports ? 'custom' : (values.matrix ?? 'standard');
    const viewports = pair ? viewportsFor('standard').filter(({ name }) => name === 'phone' || name === 'desktop')
      : values.viewports ? parseViewports(values.viewports) : viewportsFor(matrixName);
    if (hasJourney) checkJourneyOptions(values, viewports);
    const journey = hasJourney ? readJourney(values.journey, url) : null;
    if (scoped && (!viewports.length || viewports.some(({ w, h, dpr }) => !w || !h || !dpr || !Number.isFinite(dpr)))) throw new CliError('Pass positive viewport dimensions and DPR in --viewports.');
    if (scoped && new Set(viewports.map(({ name, w, h, dpr }) => `${name}-${w}x${h}-${dpr}`)).size !== viewports.length) throw new CliError('Use each viewport size and DPR once in --viewports.');
    const root = scoped ? cwd : findProjectRoot(cwd);
    const base = root ? path.join(root, '.100x', 'shots') : path.join(cwd, '100x-shots');
    const outDir = journey ? journeyDirectory(root ? path.join(root, '.100x', 'journeys') : null, values.out)
      : scoped ? checkProjectPath(path.join(base, local.label)) : path.resolve(cwd, values.out ?? path.join(base, values.label ?? 'run'));
    const options = {
      cwd,
      url,
      outDir,
      matrixName,
      viewports,
      journey,
      steps: scoped ? local.steps : parseSteps(values.steps),
      initScript: values['init-script'] ? fs.readFileSync(values['init-script'], 'utf8') : undefined,
      initScriptFile: values['init-script'] ? path.relative(root ?? cwd, path.resolve(cwd, values['init-script'])).split(path.sep).join('/') : undefined,
      waitFor: values.wait,
      largeText: values['large-text'],
      resizeTest: values['resize-test'] || matrixName === 'all-rotate',
      fullPage: values['full-page'],
      checks: !values['no-checks'],
      sound: values.sound,
      settleMs: 600,
      timeoutMs: 20000,
    };
    let result;
    if (scoped) {
      const installDir = claudeBrowserDir();
      const relative = path.relative(cwd, installDir);
      if (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`)) throw new CliError('The owner’s browser installation must be outside the selected project.');
      if (!inspectClaudeBrowser(installDir)) throw new CliError(`The pinned Claude browser is unavailable. ${CLAUDE_BROWSER_HINT}`);
      const key = signingKey({ create: false });
      if (!key) throw new CliError('Ask the owner to run `100x claude prepare` first.');
      const context = claudeCaptureContext(cwd);
      result = await stageClaudeShots(options, installDir, (staged) => publishClaudeShots(staged, outDir, context, options.checks, key));
    } else {
      result = await runMatrix(options);
    }
    // A page that opened at no size was never measured. Say that first and fail, so nobody reads the rest as a verdict on the page.
    const notOpened = result.viewports.every((viewport) => viewport.states.every((state) => state.findings.some((finding) => finding.check === 'navigation')));
    if (notOpened) process.exitCode = 1;
    if (result.journey && (result.journey.passed < result.journey.total || result.summary.totals.broken)) process.exitCode = 1;
    if (values.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      if (notOpened) console.log(`NOT OPENED at any size. ${result.viewports[0].states[0].findings.find((finding) => finding.check === 'navigation').detail}. Nothing was measured. Start the app or check the address, then shoot again.`);
      const { totals, states, examined } = result.summary;
      console.log(`shots ${result.viewports.length} viewports, ${states} states, ${examined} elements looked at. ${(result.durationMs / 1000).toFixed(1)}s`);
      if (scoped && !options.checks) console.log('Page checks were skipped.');
      console.log(`broken ${totals.broken}  weak ${totals.weak}  info ${totals.info}`);
      if (result.journey) {
        console.log(`journey ${result.journey.passed} of ${result.journey.total} checks passed. Open ${path.join(outDir, 'journey.html')}`);
        console.log('Inspect the labels and pictures before sharing the HTML. Keep the rest of the folder private.');
      }
      let previewLines = 0;
      let shown = 0;
      preview: for (const viewport of result.viewports) {
        for (const state of viewport.states) {
          for (const finding of state.findings) {
            if (finding.severity !== 'broken') continue;
            const count = finding.count ?? 1;
            const occurrences = finding.check === 'console' && count > 1 ? ` (${count} occurrences)` : '';
            console.log(`  BROKEN ${finding.check.padEnd(12)} ${viewport.id} ${state.name}${finding.sel ? ` ${finding.sel}` : ''}. ${finding.detail}${occurrences}`);
            shown += count;
            previewLines += 1;
            if (previewLines === 12) break preview;
          }
        }
      }
      if (totals.broken > shown) console.log(`  ${totals.broken - shown} more broken in matrix.md`);
      if (result.hint) console.log(`  ${result.hint}`);
      console.log(`report ${path.join(outDir, 'matrix.md')}`);
      if (result.strings) console.log(`texts  ${path.join(outDir, 'texts.txt')} (${result.strings} strings the page showed, one per line). Lint the copy with 100x text lint <that file> --profile ui`);
      const tip = result.sheetPng ? 'open the contact-sheet.png beside it to see every shot in one image' : 'PNG overview unavailable, use this HTML sheet';
      console.log(`sheet  ${path.join(outDir, 'contact-sheet.html')} (${tip})`);
    }
    if (values['fail-on-broken'] && result.summary.totals.broken > 0) process.exitCode = 1;
    return undefined;
  },
};
