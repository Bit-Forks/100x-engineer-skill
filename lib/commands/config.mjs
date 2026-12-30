import { parseArgs } from 'node:util';
import { inClaude } from '../claude-scope.mjs';
import * as cfg from '../config.mjs';
import { helperTarget } from '../delegate.mjs';
import { CliError } from '../errors.mjs';
import { UNREVIEWED_FINAL } from '../review-words.mjs';
import { GRIND_LIMIT, GRIND_STALL } from '../rounds.mjs';
import { plural } from '../text.mjs';

const usage = `
100x config
100x config print [--sources]
100x config get <path>
100x config set <path> <value> --global | --local
100x config unset <path> --global | --local
100x config path
100x config validate
100x config role <builder|review|fallback|quick|overnight> --model <id> [--provider <instance>] [--option id=value ...] --global | --local
100x config role <builder|fallback|quick|overnight> --clear --global | --local
100x config target <builder|review|fallback|quick|overnight>
100x config preset [lite|medium|full|standard] --global | --local [--keep-mine]

\`100x config\` alone says in plain words who judges, who builds and how much polish. \`print\` is every setting as the tool reads it, as JSON.

A run can have a judge in polish and still end ${UNREVIEWED_FINAL}

Layers, lowest to highest. Built-in defaults, ~/.100x/config.json (global), <project>/.100x/config.json (local).
Values are JSON when they parse as JSON, otherwise plain strings. Example.
  100x config set review.model <model-id> --global
  100x config set polish.passes 5 --local

A preset changes polish, the usual final review rounds and how many features are built ahead. \`standard\` uses one polish pass and
one final review of everything, with a second review round if the first needs it. \`full\` sets three judged polish passes, five
usual final review rounds and five features built ahead. \`medium\` is in between. \`lite\` keeps the standard settings when a grind
or overnight run would raise them. \`100x config preset\` shows call counts with the current review and grind settings.
--keep-mine preserves preset settings already in your global or project file.
  100x config preset lite --global
  100x config preset full --local --keep-mine

A role is one model and its options. \`role\` writes the whole role in one step, and sets any option the layers below
define but the new model does not take to null, so an old key never reaches the new model. \`target\` prints the
\`target\` object to pass to your app's subagent tool. An empty object means the child uses the thread's own model.
  100x config role review --provider <app-provider> --model <model-id> --option effort=max --option contextWindow=300k --global
  100x config role quick --model <model-id> --local
`;

function parseOptions(list = []) {
  const out = {};
  for (const item of list) {
    const at = item.indexOf('=');
    if (at < 1) throw new CliError(`Option "${item}" must look like id=value, for example effort=max.`);
    const raw = item.slice(at + 1);
    out[item.slice(0, at)] = raw === 'true' ? true : raw === 'false' ? false : raw;
  }
  return out;
}

function scopeOf(values) {
  if (Boolean(values.global) === Boolean(values.local)) throw new CliError('Pick one scope. Use --global or --local.');
  return values.global ? 'global' : 'local';
}

const unreviewedReport = `Runs that finish without a final review show ${UNREVIEWED_FINAL}`;

const CLAUDE_PRESET_KEYS = ['polish.passes', 'review.rounds'];
const CLAUDE_COMMANDS = ['summary', 'get', 'set', 'unset', 'path', 'validate', 'preset'];
export const CLAUDE_CONFIG_USAGE = `
100x claude config
100x claude config get <path>
100x claude config set <path> <value> --local
100x claude config unset <path> --local
100x claude config path
100x claude config validate
100x claude config preset [lite|medium|full|standard] [--local] [--keep-mine]

Settings apply to the current project. Editable settings are ${[...cfg.CLAUDE_WRITABLE].join(', ')}.
Presets adjust polish passes and review rounds. Use --local when applying a preset.
`.trim();
const polishWords = (passes) => `${passes} polish ${passes === 1 ? 'pass' : 'passes'}`;

function claudeArgs(args) {
  try {
    return parseArgs({
      args, allowPositionals: true, options: { local: { type: 'boolean' }, 'keep-mine': { type: 'boolean' } },
    });
  } catch {
    throw new CliError('Use `100x claude config --help` for the supported options.');
  }
}

function claudeReviewSummary(review) {
  if (!review.enabled) return `Independent review is off. ${unreviewedReport}`;
  const limit = review.grind ? GRIND_LIMIT : review.rounds;
  return `Claude-native review is available when the owner requests it for the run and Claude permits it. The limit is ${plural(limit, 'round')}.`;
}

function claudePreset({ effective, defaults, local }) {
  for (const name of ['medium', 'full']) {
    if (CLAUDE_PRESET_KEYS.every((key) => cfg.getPath(effective, key) === cfg.PRESETS[name][key])) return name;
  }
  if (!CLAUDE_PRESET_KEYS.every((key) => cfg.getPath(effective, key) === cfg.getPath(defaults, key))) return 'custom';
  return CLAUDE_PRESET_KEYS.every((key) => cfg.getPath(local, key) !== undefined) ? 'lite' : 'standard';
}

function runClaudeConfig(argv) {
  if (argv.length === 1 && ['--help', '-h'].includes(argv[0])) return console.log(CLAUDE_CONFIG_USAGE);
  const [sub = 'summary', ...rest] = argv;
  if (!CLAUDE_COMMANDS.includes(sub)) throw new CliError('Use `100x claude config --help` for the supported commands.');
  const { values, positionals } = claudeArgs(rest);
  const [key, raw] = positionals;
  const presetWrite = sub === 'preset' && key !== undefined;
  const writing = sub === 'set' || sub === 'unset' || presetWrite;
  const count = sub === 'set' ? 2 : ['get', 'unset'].includes(sub) || presetWrite ? 1 : 0;
  if (positionals.length !== count || (values['keep-mine'] && !presetWrite)) {
    throw new CliError('Use `100x claude config --help` for the supported arguments.');
  }
  if (writing && !values.local) throw new CliError('Use --local to change Claude project settings.');
  if (sub === 'path') return console.log(`local ${cfg.files().local}`);
  if (sub === 'get') {
    if (!cfg.CLAUDE_READABLE.has(key)) throw new CliError('That setting is unavailable in Claude project setup.');
    const value = cfg.getPath(cfg.load().effective, key);
    return console.log(typeof value === 'string' ? value : JSON.stringify(value));
  }
  if (sub === 'set' || sub === 'unset') {
    const file = cfg.writeClaudeConfig([[key, sub === 'set' ? cfg.coerce(raw) : undefined]]);
    const { effective } = cfg.load();
    const value = cfg.getPath(effective, key);
    console.log(`wrote ${file}\n${key} = ${JSON.stringify(value)}`);
    if (key === 'review.enabled') console.log(claudeReviewSummary(effective.review));
    return undefined;
  }
  const loaded = cfg.load();
  const { effective, problems } = loaded;
  if (sub === 'validate') {
    if (!problems.length) return console.log('config ok');
    for (const p of problems) console.log(`${p.level} ${p.path} ${p.message}`);
    if (problems.some((p) => p.level === 'error')) process.exitCode = 1;
    return undefined;
  }
  if (presetWrite) {
    if (!Object.hasOwn(cfg.PRESETS, key)) throw new CliError('Choose a preset from lite, medium, full or standard.');
    const edits = CLAUDE_PRESET_KEYS.filter((setting) => !values['keep-mine'] || cfg.getPath(loaded.local, setting) === undefined);
    const file = cfg.writeClaudeConfig(edits.map((setting) => [setting, cfg.PRESETS[key]?.[setting]]));
    console.log(`wrote ${file}\nPreset ${claudePreset(cfg.load())}`);
    return undefined;
  }
  if (sub === 'preset') {
    const rows = Object.entries(cfg.PRESETS).map(([name, preset]) => {
      const passes = preset?.['polish.passes'] ?? loaded.defaults.polish.passes;
      const rounds = preset?.['review.rounds'] ?? loaded.defaults.review.rounds;
      return `${name} uses ${polishWords(passes)} and up to ${plural(rounds, 'usual review round')}.`;
    });
    console.log(`Current preset is ${claudePreset(loaded)}.\n${rows.join('\n')}`);
    return undefined;
  }
  console.log([
    `Preset ${claudePreset(loaded)}. ${polishWords(effective.polish.passes)} after the build.`,
    claudeReviewSummary(effective.review),
    `Property checks are ${effective.verify.enabled ? 'on' : 'off'}. Test budget is ${effective.test.budget}.`,
  ].join('\n'));
  return undefined;
}

// A setting that changes who looks at the work, or what runs by itself, says so when it is set, where the person or agent
// setting it reads. The report and the final message say the same later. A global setting reaches every project, so its note says that.
function reviewNotes(key, scope) {
  if (key === 'review.command') return ['This command runs by itself with your permissions. Use it on projects you wrote, never on one someone sent you.'];
  const { defaults, global, effective } = cfg.load();
  const here = scope === 'local';
  const now = here ? effective.review : cfg.merge(defaults, global).review;
  const usual = (dotted) => (here ? cfg.usualValue(dotted) : cfg.getPath(defaults, dotted));
  if (key === 'review.enabled' && now.enabled === false && usual(key) !== false) {
    const where = here ? 'for this project' : 'by default for all projects';
    return [`Review is off ${where}. ${unreviewedReport}`];
  }
  if (key === 'review.grind' && now.grind) {
    if (!now.enabled) return ['Review is off. Grind applies when review is on'];
    const stops = `until a ship test says ready without a blocker or major finding, until ${GRIND_STALL} ship tests in a row bring nothing better, or until ${GRIND_LIMIT} rounds are held. That can take hours`;
    return [here ? `This project keeps judging past its usual rounds ${stops}.` : `Every project that does not set its own keeps judging past its usual rounds ${stops}.`];
  }
  const rounds = usual('review.rounds');
  if (key === 'review.rounds' && now.rounds < rounds) {
    return [here ? `This project asks for fewer judge rounds than the usual ${rounds}. The report and the final message say so.` : `Every project that does not set its own asks for fewer judge rounds than the usual ${rounds}. The report and the final message of each run say so.`];
  }
  return [];
}

// Who looks at the work, said the way the report says it.
function judgeWords(effective) {
  const { review } = effective;
  if (!review.enabled) return `Review is off. ${unreviewedReport}`;
  const rounds = review.grind
    ? `Up to ${plural(review.rounds, 'usual review round')}, then extra ship tests as needed, up to ${GRIND_LIMIT} final review rounds.`
    : `Up to ${plural(review.rounds, 'round')} before it ships.`;
  let target;
  try {
    target = helperTarget(effective, 'review', 'judge');
  } catch (error) {
    return `Cannot start a judge. ${error.message}`;
  }
  const locked = target && !review.model ? ' (helper lock)' : '';
  if (review.command) return `A command that runs on this machine${target?.model ? `, model ${target.model}${locked}` : ''}. ${rounds}`;
  if (target?.model) return `${target.model}${target.providerInstanceId ? ` through ${target.providerInstanceId}` : ''}${locked}. ${rounds}`;
  return `Not chosen yet. Call 100x-setup to pick one. ${rounds} Until then the run asks the agent to pick a model from another vendor. ${unreviewedReport}`;
}

const titled = (name) => name[0].toUpperCase() + name.slice(1);
const finalReviewLimit = (review) => (review.grind ? GRIND_LIMIT : review.rounds);
function judgeWord(effective) {
  const { review } = effective;
  if (!review.enabled) return 'no judge calls a run with review off';
  const limit = cfg.judgeCalls(effective) + finalReviewLimit(review) - review.rounds;
  return `at most ${plural(limit, 'judge call')} a run${review.grind ? ' with grind on' : ''}`;
}

function amounts({ polish, review, depth }) {
  const passes = `${polish.passes} polish ${polish.passes === 1 ? 'pass' : 'passes'}${review.enabled && polish.judge ? ' with a judge in each' : ''}`;
  const rounds = review.enabled ? [`up to ${plural(finalReviewLimit(review), 'judge round')}`] : [];
  const features = `${depth.max === 0 ? 'no features' : plural(depth.max, 'feature')} built ahead`;
  return [passes, ...rounds, features].join(', ');
}
const PRESET_LINES = {
  lite: 'Keeps the usual polish and round settings on grinds and overnight runs.',
  medium: 'For a plan with some room.',
  full: 'The long run. A grind and an overnight run use it unless you set your own numbers.',
  standard: 'The usual.',
};

// What an owner decides with, in the words the report uses. `config print` has every setting.
function plainSummary(loaded) {
  const { review, builder, polish, subagents, morning, budget } = loaded.effective;
  const preset = cfg.presetOf(loaded.effective, loaded);
  const plan = preset in PRESET_LINES && preset !== 'standard'
    ? ` ${titled(preset)} is on${review.enabled ? `, so ${judgeWord(loaded.effective)}` : ''}. Tokens the thread itself uses are not counted.`
    : '';
  const lines = [
    `Who judges. ${judgeWords(loaded.effective)}`,
    `Who builds. ${builder.model ?? 'The model of the thread you start it in.'}`,
    `Polish. ${polish.passes === 1 ? '1 pass' : `${polish.passes} passes`} after the build${review.enabled && polish.judge ? ', each with a judge' : ''}.${plan}`,
    `Helpers. At most ${subagents.atOnce} at once.${budget.tokens === null ? '' : ` A run stops starting helpers at ${budget.tokens.toLocaleString('en-US')} tokens.`}`,
    `Report page. The last ${plural(morning.windowHours, 'hour')} of finished runs.`,
    `Files. Yours is ${loaded.files.global}. This project's is ${loaded.files.local ?? 'none, you are not inside a project with .100x'}.`,
  ];
  if (loaded.problems.some((problem) => problem.level === 'error')) lines.push('Problem. A settings file is wrong. `100x config validate` says where.');
  lines.push('', 'Change one with `100x config set <path> <value> --global` (or --local). `100x config print` shows every setting as the tool reads it.');
  return lines.join('\n');
}

export default {
  name: 'config',
  summary: 'Show or change settings (defaults, global, project).',
  usage,
  async run(argv) {
    if (inClaude()) return runClaudeConfig(argv);
    const [sub = 'summary', ...rest] = argv;
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      options: {
        global: { type: 'boolean' },
        local: { type: 'boolean' },
        sources: { type: 'boolean' },
        model: { type: 'string' },
        provider: { type: 'string' },
        option: { type: 'string', multiple: true },
        clear: { type: 'boolean' },
        'keep-mine': { type: 'boolean' },
      },
    });
    const loaded = cfg.load();

    if (sub === 'summary') {
      console.log(plainSummary(loaded));
    } else if (sub === 'print') {
      const body = values.sources ? { files: loaded.files, global: loaded.global, local: loaded.local, effective: loaded.effective } : loaded.effective;
      console.log(JSON.stringify(body, null, 2));
    } else if (sub === 'get') {
      const key = positionals[0];
      if (!key) throw new CliError('Usage: 100x config get <path>');
      const value = cfg.getPath(loaded.effective, key);
      if (value === undefined) throw new CliError(`${key} is not set.`);
      console.log(typeof value === 'string' ? value : JSON.stringify(value));
    } else if (sub === 'set') {
      const [key, value] = positionals;
      if (!key || value === undefined) throw new CliError('Usage: 100x config set <path> <value> --global | --local');
      if (!cfg.isKnownPath(key)) throw new CliError(`${key} is not a known setting. Run \`100x config print\` to see them.`);
      const scope = scopeOf(values);
      const file = cfg.writeScope(scope, (object) => cfg.setPath(object, key, cfg.coerce(value)));
      console.log(`wrote ${file}\n${key} = ${JSON.stringify(cfg.getPath(cfg.load().effective, key))}`);
      for (const note of reviewNotes(key, scope)) console.log(note);
    } else if (sub === 'unset') {
      const [key] = positionals;
      if (!key) throw new CliError('Usage: 100x config unset <path> --global | --local');
      const file = cfg.writeScope(scopeOf(values), (object) => cfg.unsetPath(object, key));
      console.log(`wrote ${file}\n${key} = ${JSON.stringify(cfg.getPath(cfg.load().effective, key))}`);
    } else if (sub === 'role') {
      const [role] = positionals;
      if (!cfg.ROLES.includes(role)) throw new CliError(`Usage: 100x config role <${cfg.ROLES.join('|')}> --model <id> ... --global | --local`);
      if (Boolean(values.clear) === Boolean(values.model)) throw new CliError('Give --model <id>, or --clear to go back to the thread\'s own model.');
      const scope = scopeOf(values);
      if (role === 'fallback' && values.provider) {
        const shared = cfg.getPath(scope === 'global' ? cfg.merge(cfg.DEFAULTS, loaded.global) : loaded.effective, 'review.provider');
        if (values.provider !== shared) {
          throw new CliError(`The fallback reviewer shares the review role's provider${shared ? ` (${shared})` : ', which is not set yet'}. Omit --provider for fallback; to change its provider, set the review role with --provider first.`);
        }
      }
      const lower = scope === 'global' ? cfg.DEFAULTS : cfg.merge(cfg.DEFAULTS, loaded.global);
      const roleSettings = { provider: values.provider, model: values.model, options: parseOptions(values.option), clear: Boolean(values.clear) };
      const file = cfg.writeScope(scope, (object) => cfg.applyRole(object, role, roleSettings, lower));
      const written = cfg.load().effective;
      let shown;
      try {
        shown = JSON.stringify(['review', 'fallback', 'overnight'].includes(role) ? helperTarget(written, role, `${role} role`) : cfg.targetFor(written, role));
      } catch (error) {
        shown = `not a target a helper may start on. ${error.message}`;
      }
      console.log(`wrote ${file}\n${role} = ${shown}`);
    } else if (sub === 'target') {
      const [role] = positionals;
      if (!cfg.ROLES.includes(role)) throw new CliError(`Usage: 100x config target <${cfg.ROLES.join('|')}>`);
      // The builder and the quick jobs are the thread's own model, which 100x only checks. The judges and the overnight children are helpers, so they get what a helper may use.
      console.log(JSON.stringify(['review', 'fallback', 'overnight'].includes(role) ? helperTarget(loaded.effective, role, `${role} role`) : cfg.targetFor(loaded.effective, role)));
    } else if (sub === 'preset') {
      const [name] = positionals;
      if (name === undefined) {
        const lines = Object.entries(PRESET_LINES).map(([key, words]) => {
          const settings = structuredClone(cfg.DEFAULTS);
          settings.review.enabled = loaded.effective.review.enabled;
          settings.review.grind = loaded.effective.review.grind;
          for (const [dotted, value] of Object.entries(cfg.PRESETS[key] ?? {})) cfg.setPath(settings, dotted, value);
          return `${key}. ${titled(amounts(settings))}. ${titled(judgeWord(settings))}. ${words}`;
        });
        console.log(`Now. ${cfg.presetOf(loaded.effective, loaded)}. ${titled(judgeWord(loaded.effective))}.\n\n${lines.join('\n')}\n\nPick one with \`100x config preset <${Object.keys(cfg.PRESETS).join('|')}> --global\` (or --local).`);
        return undefined;
      }
      if (!Object.hasOwn(cfg.PRESETS, name)) throw new CliError(`There is no preset "${name}". The presets are ${Object.keys(cfg.PRESETS).slice(0, -1).join(', ')} and ${Object.keys(cfg.PRESETS).at(-1)}.`);
      const scope = scopeOf(values);
      // A mode that raises a run (grind, overnight) must not write over a number the owner chose, in either file.
      const mine = (key) => Boolean(values['keep-mine']) && [loaded.global, loaded.local].some((layer) => cfg.getPath(layer, key) !== undefined);
      const kept = cfg.PRESET_KEYS.filter(mine);
      const file = cfg.writeScope(scope, (object) => {
        for (const key of cfg.PRESET_KEYS.filter((each) => !mine(each))) {
          if (cfg.PRESETS[name]) cfg.setPath(object, key, cfg.PRESETS[name][key]);
          else cfg.unsetPath(object, key);
        }
      });
      const after = cfg.load();
      const written = scope === 'global' ? cfg.merge(after.defaults, after.global) : after.effective;
      const where = scope === 'global' ? 'for every project that does not set its own' : 'for this project';
      console.log(`wrote ${file}`);
      const said = kept.length === cfg.PRESET_KEYS.length ? 'Nothing changed' : name === 'standard' ? 'The usual is back' : `${titled(name)} is on`;
      console.log(`${said} ${where}. ${titled(amounts(written))}. ${titled(judgeWord(written))}.`);
      if (kept.length) console.log(`Kept what you had set: ${kept.join(', ')}.`);
      console.log('Your models, the one careful test of the one thing that must not break and the proof checks stay as they were.');
    } else if (sub === 'path') {
      console.log(`global ${loaded.files.global}\nlocal  ${loaded.files.local ?? 'none (not inside a project with .100x)'}`);
    } else if (sub === 'validate') {
      if (!loaded.problems.length) return console.log('config ok');
      for (const p of loaded.problems) console.log(`${p.level} ${p.path} ${p.message}`);
      if (loaded.problems.some((p) => p.level === 'error')) process.exitCode = 1;
    } else {
      throw new CliError(`unknown config command "${sub}". Run \`100x help config\`.`);
    }
    return undefined;
  },
};
