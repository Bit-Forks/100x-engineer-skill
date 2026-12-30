import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { formatCheck, repoSkills, runDoctor } from '../doctor.mjs';
import { allAppsHere, appName, callText, canonical, names } from '../apps.mjs';
import { CliError } from '../errors.mjs';
import { appsHere, inRepoDir, install, projectSkillsDir, recoverInstall, uninstall } from '../install.mjs';
import { LINK_NOTES } from '../links.mjs';
import { copyDir, copyPackage, inLauncherCache, lockInstall, recoverFirstCopy, runsFromCopy } from '../package-copy.mjs';
import { globalDir, REPO_ROOT } from '../paths.mjs';

const usage = `
100x install [--uninstall] [--force] [--dry-run] [--copy] [--no-unslop] [--no-bin] [--json] [--also <app,...>|all]
             [--project [<dir>] [--project-apps <app,...>]] [--also-dir <dir>] [--unslop-text <dir>] [--bin-dir <dir>]
             [--home <dir>] [--skills-dir <dir>]

Links every skill of this repository into the agent skills folder (~/.agents/skills), links the pinned copy of
unslop-text that ships in vendor/, creates ~/.100x (CLI link, config.json, profile.md) and puts \`100x\` on
PATH through ~/.local/bin. From a clone, everything is a symlink or a small file, so a git pull there updates the install.
Safe to run again. Nothing outside these paths is touched, and a real folder or file is never replaced. A link you made
to your own copy of unslop-text is kept, unless you pass --force.
--unslop-text <dir> links that checkout's skills folder instead of the pinned copy.

An install that runs from npm's npx cache, a folder npm owns and that \`rm -rf ~/.npm\` empties, first copies the
package to ~/.100x/pkg and links from there. To update, run \`100x install --copy\` from the newer release.
--copy       do that from anywhere, for a launcher that is not npx (\`pnpm dlx\`, \`bunx\`, \`yarn dlx\`), or from a clone
--uninstall  remove only what this command made, read from ~/.100x/install.json. Files you edited stay.
--no-unslop  do not link unslop-text
--no-bin     do not put \`100x\` on PATH
--json       print the result as JSON
--also       require the skills in the folders of the named agent apps as well. all tries existing app folders that
             need links in addition to ~/.agents/skills. Review the destinations with --dry-run. The app ids are
             listed in docs/harnesses.md. Custom folders use --also-dir. The skills CLI id works too, so
             --also claude-code and --also claude link the same folder.
--project    copy the skills into <dir>/.agents/skills, for an app that reads the repository and not your home folder
             (default: the current folder). A copy, not a link, because a repository is opened on other machines.
--project-apps  copy into the folder an app reads inside a repository, which is not .agents/skills for most of them: a
             Claude Code session opened on a checkout reads .claude/skills. Takes the app ids from docs/harnesses.md and
             goes with --project. all fills every folder the table names.
--also-dir   link the skills into this skills folder as well. Repeat it, or separate the folders with commas, for an app
             whose folder is not in the list above
--force      replace a symlink that points somewhere else, and restore it on uninstall
--dry-run    print the plan and change nothing
`;

function print(result, json) {
  if (json) return console.log(JSON.stringify(result, null, 2));
  for (const e of result.events) console.log(`${e.kind.padEnd(5)}  ${e.status.padEnd(13)}  ${e.path}${e.detail ? `  ${e.detail}` : ''}`);
  for (const how of new Set(result.events.map((e) => e.how).filter(Boolean))) console.log(`\n${LINK_NOTES[how]}`);
  return undefined;
}

const UNINSTALLED = 'Uninstalled. Your data in the 100x home folder (runs, gallery, edited files) stays.';

// The lines a real install ends with. A dry run prints them too, marked as a preview, so what a stranger is told to trust shows the ending.
// How to call the skill is named only for the apps that are here or that this install just linked, so nobody is told to type what cannot work for them.
// A machine can hold thirty app folders, and a closing line that names every one of them is not read. The first three are named,
// and the rest are counted, because the command that reaches them all is one flag.
const few = (ids, limit = 3) => (ids.length <= limit ? names(ids) : `${ids.slice(0, limit).map(appName).join(', ')} and ${ids.length - limit} more`);

// The closing lines name the apps by the ids the install resolved, so `--also all` or `--also Claude` reads as the apps it reached.
const reached = (options, result) => ({ ...options, also: result.also ?? options.also, projectApps: result.projectApps ?? options.projectApps });

function installed(options, copied = false, appHome = os.homedir()) {
  // Only the apps this install reached and whose call form a source states: nobody is told to type a command nobody documented.
  const linked = options.also ?? [];
  const ways = linked.map((app) => [app, callText(app)]).filter(([, how]) => how).map(([app, how]) => `${how} in ${appName(app)}`);
  const lines = [`Installed. Call the 100x skill with a brief in a new thread${ways.length ? `. ${ways.join(', ')}` : ' of your agent app'}.`];
  const modes = repoSkills().filter((name) => name.startsWith('100x-'));
  if (modes.length) lines.push(`The other modes are skills of their own, called the same way: ${modes.map((name) => `\`${name}\``).join(', ')}.`);
  // A project copy answers a different question, so it says where it went instead of leaving a reader to scroll the event lines.
  if (options.project) {
    const base = path.resolve(options.project === true ? process.cwd() : options.project);
    const dirs = [...new Set([projectSkillsDir(base), ...(options.projectApps ?? []).map((id) => inRepoDir(canonical(String(id).trim().toLowerCase()), base))].filter(Boolean))];
    const show = (dir) => {
      const rel = path.relative(process.cwd(), dir);
      return '`' + (!rel || rel.startsWith('..') ? dir : rel) + '`';
    };
    lines.push(`${options.dryRun ? 'Would copy' : 'Copied'} the skills into ${names(dirs.map(show))}. A copy, not a link: the folder belongs to the repository, so an app that opens the checkout, or a cloud agent that checks it out, finds the skills in it. Commit the folder with the work it supports, or add it to .gitignore if this checkout is not where the skills belong.`);
  }
  // An app whose own folder is here and that was not linked: name it, and give the one command that reaches it.
  const unlinked = appsHere(appHome).filter((app) => !linked.includes(app));
  // An app that reads ~/.agents/skills is reached already, and saying so is the difference between "works" and "works somewhere else".
  const found = allAppsHere(appHome).filter((app) => !linked.includes(app) && !unlinked.includes(app));
  // A checkout that just received the copies is the case where no app folder exists on this machine, so the line that says
  // no app was found would contradict the line above it.
  if (!options.project && !unlinked.length && !found.length && !linked.length) lines.push('No known agent app folder was found here. For Claude Code, run `100x install --also claude`. For other apps, see docs/harnesses.md or use `--also-dir <folder>`.');
  if (unlinked.length) {
    const command = unlinked.length > 3 ? '100x install --also all' : `100x install --also ${unlinked.join(',')}`;
    lines.push(`Found ${unlinked.length === 1 ? 'a folder' : 'folders'} for ${few(unlinked)}. Run \`${command}\` to link the skills there too.`);
  }
  if (found.length) lines.push(`Found ${found.length === 1 ? 'a folder' : 'folders'} for ${few(found)}. ${found.length === 1 ? 'It reads' : 'They read'} the shared skills in ~/.agents/skills.`);
  if (copied) lines.push('To update, run `100x install --copy` from the newer release. Remove with `100x install --uninstall`.');
  return lines;
}

// A run that left links alone has not installed them, and saying "Installed." over a list of conflicts sends a stranger in a circle.
function unfinished(result) {
  const lines = ['Not finished.'];
  if (result.blocked || result.dryRun) lines.push('Nothing changed.');
  else if (!result.applied && !result.events.some((event) => event.status === 'rollback error')) lines.push('The install changes were rolled back.');
  lines.push('Run the same install command with `--dry-run` to review its destinations before retrying.');
  return lines;
}

function targets(values, flag) {
  const list = (values[flag] ?? []).flatMap((value) => value.split(',')).map((value) => value.trim());
  if (list.includes('')) throw new CliError('Give --' + flag + ' a target. Use --dry-run to check the destinations.');
  return list;
}

function performInstall(options, home, copying, lock) {
  const virtual = copying ? { repo: copyDir(home), from: REPO_ROOT, copying: true } : {};
  // A concurrent first copy can exist before its manifest. Only dry runs
  // may read that intermediate state without waiting for the install lock.
  if (options.dryRun) {
    const previewCopy = copying ? copyPackage({ home, dryRun: true }) : null;
    const plan = install({ ...options, ...virtual, dryRun: true });
    return { result: plan, copy: plan.blocked ? null : previewCopy };
  }

  const madeDirs = [...new Set([...lock.made, ...recoverInstall(home)])];
  recoverFirstCopy(home);
  if (!copying) return { result: install({ ...options, madeDirs }) };
  copyPackage({ home, dryRun: true });
  const ready = install({ ...options, ...virtual, dryRun: true });
  if (ready.blocked) return { result: { ...ready, dryRun: false } };
  const copy = copyPackage({ home, made: madeDirs, deferCommit: true });
  let result;
  try {
    result = install({ ...options, ...virtual, ownsCopy: true, madeDirs: copy.made });
  } finally {
    copy.settle?.(Boolean(result?.applied));
  }
  return { result, copy: result.applied ? copy : null };
}

export default {
  name: 'install',
  summary: 'Link the skills, bootstrap ~/.100x and put 100x on PATH (or undo it).',
  usage,
  async run(argv) {
    // `--project` on its own means the current folder, and parseArgs wants a value after a string option, so the bare flag is
    // given one here and the options below read it like any other.
    const args = argv.map((arg, i) => (arg === '--project' && (argv[i + 1] === undefined || argv[i + 1].startsWith('-')) ? '--project=.' : arg));
    const { values } = parseArgs({
      args,
      options: {
        uninstall: { type: 'boolean' },
        force: { type: 'boolean' },
        'dry-run': { type: 'boolean' },
        copy: { type: 'boolean' },
        project: { type: 'string' },
        'project-apps': { type: 'string', multiple: true },
        'no-unslop': { type: 'boolean' },
        'no-bin': { type: 'boolean' },
        json: { type: 'boolean' },
        'unslop-text': { type: 'string' },
        'bin-dir': { type: 'string' },
        home: { type: 'string' },
        'skills-dir': { type: 'string' },
        also: { type: 'string', multiple: true },
        'also-dir': { type: 'string', multiple: true },
      },
    });
    const options = {
      force: values.force,
      dryRun: values['dry-run'],
      unslop: values['no-unslop'] ? false : undefined,
      unslopText: values['unslop-text'] ?? process.env.X100_UNSLOP_TEXT_REPO,
      binDir: values['no-bin'] ? false : values['bin-dir'],
      home: values.home,
      skills: values['skills-dir'],
      also: targets(values, 'also'),
      project: values.project === undefined ? false : values.project === '.' ? true : values.project,
      projectApps: targets(values, 'project-apps'),
      alsoDirs: targets(values, 'also-dir'),
    };
    const home = path.resolve(values.home ?? globalDir());
    const inCopy = runsFromCopy(home);
    const copying = !inCopy && (values.copy || inLauncherCache());
    // Keep the installed package in place until its doctor has finished reading it.
    const lock = values.uninstall || options.dryRun ? null : lockInstall(home);
    try {
      const { result, copy: shown } = values.uninstall ? { result: uninstall(options) } : performInstall(options, home, copying, lock);
      if (shown) result.events.unshift(shown.event);
      const report = result.blocked && !result.dryRun && !values.json
        ? { ...result, events: result.events.filter(({ status }) => status === 'blocked' || status === 'conflict') }
        : result;
      print(report, values.json);
      if (!values.json) {
        if (!result.ok && !values.uninstall) {
          console.log(`\n${unfinished(result).join('\n')}`);
        } else if (result.dryRun) {
          const ending = values.uninstall ? [UNINSTALLED] : installed(reached(options, result), Boolean(shown) || inCopy, result.appHome ?? os.homedir());
          console.log(`\nDry run. Nothing changed.\nA real ${values.uninstall ? 'uninstall' : 'install'} ends with ${values.uninstall ? 'this line' : 'a check of the result (it runs after the changes, so not now) and these lines'}:\n${ending.map((line) => `  ${line}`).join('\n')}`);
        } else if (values.uninstall) {
          // Nothing recorded means nothing was removed, and saying "Uninstalled." under that line would be false.
          if (result.events.some((event) => event.kind !== 'manifest')) console.log(`\n${UNINSTALLED}`);
        } else {
          process.env.X100_HOME = result.home;
          process.env.X100_SKILLS_DIR = result.skills;
          const check = shown ? (await import(pathToFileURL(path.join(result.repo, 'lib', 'doctor.mjs')).href)).runDoctor : runDoctor;
          const checks = await check();
          console.log('\nDoctor');
          for (const c of checks) if (c.status !== 'ok') console.log(formatCheck(c));
          console.log(`${checks.filter((c) => c.status === 'ok').length} of ${checks.length} checks ok`);
          if (checks.some((c) => c.status === 'fail')) {
            process.exitCode = 1;
            console.log('\nInstall checks failed. The doctor rows above show what to fix.');
          } else {
            console.log(`\n${installed(reached(options, result), Boolean(shown) || inCopy, result.appHome ?? os.homedir()).join('\n')}`);
          }
        }
      }
      if (!result.ok) process.exitCode = 1;
      return undefined;
    } finally {
      lock?.release();
    }
  },
};
