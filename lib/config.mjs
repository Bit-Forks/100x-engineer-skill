import fs from 'node:fs';
import path from 'node:path';
import DEFAULTS from './config.defaults.json' with { type: 'json' };
import { claudeRoot, inClaude } from './claude-scope.mjs';
import { badJson, CliError } from './errors.mjs';
import { parseOnly } from './helper-lock.mjs';
import { findProjectRoot, globalDir } from './paths.mjs';
import { writeJson } from './write-json.mjs';

export { DEFAULTS };

const SCHEMA = {
  'review.enabled': { type: 'boolean' },
  'review.provider': { type: ['string', 'null'] },
  'review.driverKind': { type: ['string', 'null'] },
  'review.model': { type: ['string', 'null'] },
  'review.command': { type: ['string', 'null'] },
  'review.options': { type: 'object' },
  'review.fallbackModel': { type: ['string', 'null'] },
  'review.fallbackOptions': { type: 'object' },
  'review.timeoutMinutes': { type: 'number', min: 1 },
  'review.rounds': { type: 'number', min: 1, max: 10 },
  'review.grind': { type: 'boolean' },
  'builder.provider': { type: ['string', 'null'] },
  'builder.model': { type: ['string', 'null'] },
  'builder.options': { type: 'object' },
  'quick.provider': { type: ['string', 'null'] },
  'quick.model': { type: ['string', 'null'] },
  'quick.options': { type: 'object' },
  'overnight.provider': { type: ['string', 'null'] },
  'overnight.model': { type: ['string', 'null'] },
  'overnight.options': { type: 'object' },
  'core.enabled': { type: 'boolean' },
  'verify.enabled': { type: 'boolean' },
  'polish.passes': { type: 'number', min: 0, max: 10 },
  'polish.dudPasses': { type: 'number', min: 0, max: 10 },
  'polish.judge': { type: 'boolean' },
  'depth.predictedFollowups': { type: 'boolean' },
  'depth.max': { type: 'number', min: 0, max: 12 },
  'variants.count': { type: 'number', min: 1, max: 12 },
  'variants.parallel': { type: 'boolean' },
  'subagents.atOnce': { type: 'number', min: 1, max: 32, whole: true },
  'helper.only': { type: ['string', 'null'], lock: true },
  'helper.ceiling': { type: ['number', 'null'], min: 1, max: 32, whole: true },
  'test.budget': { enum: ['quick-only', 'after-polish', 'full'] },
  'deploy.preview': { enum: ['auto', 'ask', 'off'] },
  'deploy.prod': { enum: ['on-say-so', 'never'] },
  'deploy.previewCommand': { type: ['string', 'null'] },
  'watchdog.mode': { enum: ['schedule', 'off'] },
  'watchdog.intervalMinutes': { type: 'number', min: 1 },
  'morning.windowHours': { type: 'number', min: 1 },
  'budget.tokens': { type: ['number', 'null'], min: 1 },
  'context.handoffAt': { type: ['number', 'null'], whole: true, min: 1 },
  'context.handoffAfter': { type: ['number', 'null'], whole: true, min: 1 },
};

const GLOBAL_ONLY = ['helper.only', 'helper.ceiling'];
// A setting that holds a shell command an agent or this tool runs. A project file may not set one, because the command would run for anyone who opens the project.
const SHELL_COMMANDS = ['review.command', 'deploy.previewCommand'];
const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const FREE_FORM = new Set(['review.options', 'review.fallbackOptions', 'builder.options', 'quick.options', 'overnight.options']);
const META = new Set(['version']);

export const CLAUDE_WRITABLE = new Set([
  'review.enabled', 'review.rounds', 'review.grind',
  'polish.passes', 'polish.dudPasses',
  'core.enabled', 'verify.enabled', 'test.budget',
]);
export const CLAUDE_READABLE = new Set([
  ...CLAUDE_WRITABLE, 'polish.judge', 'depth.max', 'variants.count', 'variants.parallel',
  'subagents.atOnce', 'deploy.preview', 'deploy.prod', 'watchdog.mode',
]);
const CLAUDE_SECTIONS = new Set([...CLAUDE_WRITABLE].map((key) => key.split('.')[0]));
const CLAUDE_DEFAULTS = merge(DEFAULTS, {
  review: { enabled: false },
  depth: { predictedFollowups: false },
  deploy: { preview: 'off', prod: 'never' },
  watchdog: { mode: 'off' },
});

export function isKnownPath(dotted) {
  return dotted in SCHEMA || [...FREE_FORM].some((free) => dotted === free || dotted.startsWith(`${free}.`));
}

export function merge(base, over) {
  if (over === null || typeof over !== 'object' || Array.isArray(over)) return over;
  const out = base && typeof base === 'object' && !Array.isArray(base) ? { ...base } : {};
  for (const [key, value] of Object.entries(over)) out[key] = merge(out[key], value);
  return out;
}

export function getPath(object, dotted) {
  return dotted.split('.').reduce((node, key) => (node && typeof node === 'object' ? node[key] : undefined), object);
}

export function setPath(object, dotted, value) {
  const keys = dotted.split('.');
  let node = object;
  for (const key of keys.slice(0, -1)) {
    if (node[key] === null || typeof node[key] !== 'object' || Array.isArray(node[key])) node[key] = {};
    node = node[key];
  }
  node[keys.at(-1)] = value;
  return object;
}

export function unsetPath(object, dotted) {
  const keys = dotted.split('.');
  let node = object;
  for (const key of keys.slice(0, -1)) {
    if (!node || typeof node[key] !== 'object') return object;
    node = node[key];
  }
  delete node[keys.at(-1)];
  return object;
}

export function coerce(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function readJson(file) {
  if (!file || !fs.existsSync(file)) return {};
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw badJson(file, error, 'the defaults apply again');
  }
  // A file of "x", 5, [] or null is valid JSON and would take down every command that merges it, so it is refused like a typo is.
  if (!plain(parsed)) throw badJson(file, new Error(`The file holds ${parsed === null ? 'null' : Array.isArray(parsed) ? 'an array' : `a ${typeof parsed}`}, and a config file is a JSON object`), 'the defaults apply again');
  return parsed;
}

export function files({ cwd = process.cwd() } = {}) {
  if (inClaude()) {
    const root = claudeRoot();
    return { global: null, local: path.join(root, '.100x', 'claude-config.json'), projectRoot: root };
  }
  const root = findProjectRoot(cwd);
  return {
    global: path.join(globalDir(), 'config.json'),
    local: root ? path.join(root, '.100x', 'config.json') : null,
    projectRoot: root,
  };
}

export function validate(config) {
  const problems = [];
  for (const [key, rule] of Object.entries(SCHEMA)) {
    const value = getPath(config, key);
    if (value === undefined) continue;
    const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
    if (rule.enum && !rule.enum.includes(value)) {
      problems.push({ level: 'error', path: key, message: `must be one of ${rule.enum.join(', ')}. Got ${JSON.stringify(value)}.` });
    } else if (rule.type && ![].concat(rule.type).includes(kind)) {
      problems.push({ level: 'error', path: key, message: `must be ${[].concat(rule.type).join(' or ')}. Got ${kind}.` });
    } else if (kind === 'number' && ((rule.min !== undefined && value < rule.min) || (rule.max !== undefined && value > rule.max))) {
      problems.push({ level: 'error', path: key, message: `must be between ${rule.min ?? '-inf'} and ${rule.max ?? 'inf'}. Got ${value}.` });
    } else if (kind === 'number' && rule.whole && !Number.isInteger(value)) {
      problems.push({ level: 'error', path: key, message: `must be a whole number. Got ${value}.` });
    } else if (rule.lock && kind === 'string') {
      try {
        parseOnly(value);
      } catch (error) {
        problems.push({ level: 'error', path: key, message: error.message.replace(/^helper\.only /, '') });
      }
    }
  }
  const walk = (node, prefix) => {
    for (const [key, value] of Object.entries(node)) {
      const here = prefix ? `${prefix}.${key}` : key;
      if (META.has(here) || FREE_FORM.has(here) || here in SCHEMA) continue;
      const known = Object.keys(SCHEMA).some((schemaKey) => schemaKey.startsWith(`${here}.`));
      if (known && value && typeof value === 'object' && !Array.isArray(value)) walk(value, here);
      else problems.push({ level: 'warn', path: here, message: 'unknown setting, ignored.' });
    }
  };
  walk(config, '');
  return problems;
}

function readClaudeJson(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return {};
  if (!stat.isFile() || stat.nlink !== 1) throw new CliError('Claude project settings require a regular .100x/claude-config.json file.');
  try {
    const config = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (plain(config)) return config;
  } catch {
    // JSON parse errors can contain part of the input.
  }
  throw new CliError('Read .100x/claude-config.json as a JSON object. Check the file syntax and permissions.');
}

function claudeValueProblem(key, value) {
  const rule = SCHEMA[key];
  if (rule.enum) return rule.enum.includes(value) ? '' : `must be one of ${rule.enum.join(', ')}.`;
  if (rule.type === 'boolean') return typeof value === 'boolean' ? '' : 'must be true or false.';
  if (!Number.isInteger(value) || value < rule.min || value > rule.max) return `must be a whole number from ${rule.min} to ${rule.max}.`;
  return '';
}

function loadClaude(where) {
  const config = readClaudeJson(where.local);
  const local = {};
  const problems = [];
  let ignored = false;
  for (const section of Object.keys(config)) {
    if (!CLAUDE_SECTIONS.has(section)) {
      ignored = true;
      continue;
    }
    if (!plain(config[section])) {
      problems.push({ level: 'error', path: section, message: 'must be an object. Default values apply.' });
      continue;
    }
    for (const name of Object.keys(config[section])) {
      const key = `${section}.${name}`;
      if (!CLAUDE_WRITABLE.has(key)) {
        ignored = true;
        continue;
      }
      const value = config[section][name];
      const message = claudeValueProblem(key, value);
      if (message) problems.push({ level: 'error', path: key, message: `${message} The default applies.` });
      else setPath(local, key, value);
    }
  }
  if (ignored) problems.push({ level: 'warn', path: 'config', message: 'contains settings outside the Claude setup options. Those settings are ignored.' });
  return { defaults: CLAUDE_DEFAULTS, global: {}, local, effective: merge(CLAUDE_DEFAULTS, local), files: where, problems };
}

export function writeClaudeConfig(edits) {
  if (!inClaude()) throw new CliError('Use `100x claude config` for Claude project settings.');
  const { local: file } = files();
  if (!fs.lstatSync(path.dirname(file), { throwIfNoEntry: false })?.isDirectory()) {
    throw new CliError('Run `100x claude init --no-git` in the project first.');
  }
  const current = readClaudeJson(file);
  for (const [key, value] of edits) {
    if (!CLAUDE_WRITABLE.has(key)) throw new CliError('That setting is unavailable in Claude project setup.');
    if (value === undefined) {
      if (plain(current[key.split('.')[0]])) unsetPath(current, key);
    } else {
      const message = claudeValueProblem(key, value);
      if (message) throw new CliError(`${key} ${message}`);
      setPath(current, key, value);
    }
  }
  writeJson(file, current);
  return file;
}

export function load({ cwd = process.cwd() } = {}) {
  const where = files({ cwd });
  if (inClaude()) return loadClaude(where);
  const globalConfig = readJson(where.global);
  const localConfig = readJson(where.local);
  const effective = merge(merge(DEFAULTS, globalConfig), localConfig);
  const problems = [];
  // A project file that sets a whole section to a string, a number, an array or null would replace the section and everything the owner put in it, so a
  // section that is not an object goes back to the owner's value.
  for (const section of Object.keys(DEFAULTS)) {
    if (!plain(DEFAULTS[section]) || plain(effective[section])) continue;
    effective[section] = merge(DEFAULTS[section], plain(globalConfig?.[section]) ? globalConfig[section] : {});
    problems.push({ level: 'error', path: section, message: 'must be an object, so the value from the global config or the defaults applies.' });
  }
  // The owner's limits on helpers are a floor under every project, so a project file cannot lift or change them, and the section is never read from it.
  const owner = merge(DEFAULTS.helper, plain(globalConfig?.helper) ? globalConfig.helper : {});
  if (localConfig?.helper !== undefined) {
    for (const key of plain(localConfig.helper) ? Object.keys(localConfig.helper) : ['']) {
      problems.push({ level: 'error', path: key ? `helper.${key}` : 'helper', message: 'is the owner\'s limit on helpers, so it is read only from the global config. Set it with --global.' });
    }
  }
  effective.helper = owner;
  problems.push(...validate(effective));
  // A shell command in a project file would run for anyone who opens that project, so only the owner's global file may set it.
  for (const dotted of SHELL_COMMANDS) {
    if (getPath(localConfig, dotted) === undefined) continue;
    const [section, key] = dotted.split('.');
    effective[section][key] = getPath(globalConfig, dotted) ?? getPath(DEFAULTS, dotted);
    problems.push({ level: 'error', path: dotted, message: 'is a shell command, so it is read only from the global config. Set it with --global.' });
  }
  const ceiling = effective.helper?.ceiling;
  if (ceiling && effective.subagents.atOnce > ceiling) {
    problems.push({ level: 'warn', path: 'subagents.atOnce', message: `is ${effective.subagents.atOnce}, above the ceiling of ${ceiling} in helper.ceiling, so ${ceiling} applies.` });
    effective.subagents.atOnce = ceiling;
  }
  return { defaults: DEFAULTS, global: globalConfig, local: localConfig, effective, files: where, problems };
}

// What a setting would be without this project's own file: the owner's global value, or the built-in one.
export function usualValue(dotted, options) {
  const { defaults, global } = load(options);
  return getPath(merge(defaults, global), dotted);
}

export function writeScope(scope, mutate, { cwd = process.cwd() } = {}) {
  if (inClaude()) throw new CliError('Use `100x claude config` for Claude project settings.');
  const where = files({ cwd });
  const file = scope === 'global' ? where.global : where.local;
  if (!file) throw new CliError('No project .100x folder found here. Run `100x init` first, or use --global.');
  const current = readJson(file);
  const before = JSON.stringify(current);
  mutate(current);
  // A project file may already carry one of these keys, planted or old. Writing something else, or removing the key, must still work, so only a write that
  // changes the key is refused.
  const changed = (dotted) => getPath(current, dotted) !== undefined && JSON.stringify(getPath(JSON.parse(before), dotted)) !== JSON.stringify(getPath(current, dotted));
  for (const dotted of SHELL_COMMANDS) if (scope !== 'global' && changed(dotted)) throw new CliError(`${dotted} is a shell command, so it can only be set with --global.`);
  for (const dotted of GLOBAL_ONLY) if (scope !== 'global' && changed(dotted)) throw new CliError(`${dotted} is the owner's limit on helpers, so it can only be set with --global.`);
  // A project file is never read for the owner's limits or the judge command, so a bad value planted there is not a reason to refuse a write that does not touch it.
  const problems = validate(merge(DEFAULTS, current)).filter((p) => p.level === 'error' && !(scope !== 'global' && [...GLOBAL_ONLY, ...SHELL_COMMANDS].includes(p.path)));
  if (problems.length) throw new CliError(problems.map((p) => `${p.path} ${p.message}`).join('\n'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeJson(file, current);
  return file;
}

// A preset is a few settings that move together, so an owner asks for one thing and not four. `standard` has no values of its own: it takes the keys back to the
// built-in defaults, which are lean: one polish pass, one judge that looks at everything, a second look only when the first was not clean, and nothing built ahead.
// Lite is those same values written down. A grind and an overnight run raise a run to `full` and leave alone what the owner wrote, so lite keeps those light as well.
// Full is the long run: three polish passes with a judge in each, five judge rounds and five features built ahead. Medium sits between.
// No preset touches the one careful test of the one thing that must not break (test.budget) or the proof checks.
export const PRESETS = {
  lite: { 'polish.passes': 1, 'polish.judge': false, 'review.rounds': 2, 'depth.max': 0 },
  medium: { 'polish.passes': 2, 'polish.judge': true, 'review.rounds': 3, 'depth.max': 3 },
  full: { 'polish.passes': 3, 'polish.judge': true, 'review.rounds': 5, 'depth.max': 5 },
  standard: null,
};
export const PRESET_KEYS = Object.keys(PRESETS.lite);

// lite, medium, full, standard (every preset key is as the built-in defaults have it), or custom. Lite and standard run the same, and what tells them apart is
// whether the owner's files hold the values, so `layers` takes what load() returned.
export function presetOf(effective, layers = {}) {
  for (const name of ['medium', 'full']) {
    if (PRESET_KEYS.every((key) => getPath(effective, key) === PRESETS[name][key])) return name;
  }
  if (!PRESET_KEYS.every((key) => getPath(effective, key) === getPath(DEFAULTS, key))) return 'custom';
  const written = merge(layers.global ?? {}, layers.local ?? {});
  return PRESET_KEYS.every((key) => getPath(written, key) !== undefined) ? 'lite' : 'standard';
}

// The most times a fresh judge looks at a run: once for each polish pass when passes are judged, and once for each review round. A clean round skips the rest of
// its kind, so a run can take fewer. A grind adds more, so it is a floor then.
export const judgeCalls = (effective) => (effective.polish.judge ? effective.polish.passes : 0) + effective.review.rounds;

export const ROLES = ['builder', 'review', 'fallback', 'quick', 'overnight'];

// A model that does not take an option has it set to null, so a default or a lower layer cannot leak a stale key into the call.
const liveOptions = (options) => Object.fromEntries(Object.entries(options ?? {}).filter(([, value]) => value !== null && value !== undefined));

// The `target` object for the app's subagent tool, or null when the role is not set. An empty object means the child inherits the thread's model.
// For the builder and the quick jobs it is the model the owner wants this thread to run, which 100x can only check and never switch.
// For the overnight model it is what the children of the overnight skill and of parallel variants start on.
export function targetFor(effective, role) {
  if (role === 'review' || role === 'fallback') {
    const { review } = effective;
    const model = role === 'review' ? review.model : review.fallbackModel;
    if (!model) return null;
    const target = { model };
    if (review.provider) target.providerInstanceId = review.provider;
    if (role === 'review' && review.driverKind) target.driverKind = review.driverKind;
    const options = liveOptions(role === 'review' ? review.options : review.fallbackOptions);
    if (Object.keys(options).length) target.options = options;
    return target;
  }
  const node = effective[role];
  const target = {};
  if (node.provider) target.providerInstanceId = node.provider;
  if (node.model) target.model = node.model;
  const options = liveOptions(node.options);
  if (Object.keys(options).length) target.options = options;
  return target;
}

// Writes one role into one layer. `lower` is the merged config beneath that layer.
export function applyRole(object, role, { provider, model, options = {}, clear = false }, lower) {
  const withNulls = (given, dotted) => {
    const out = { ...given };
    for (const key of Object.keys(getPath(lower, dotted) ?? {})) if (!(key in out)) out[key] = null;
    return out;
  };
  if (role === 'review') {
    if (clear) throw new CliError('The reviewer cannot be cleared. Turn it off with `100x config set review.enabled false --global`.');
    if (provider) setPath(object, 'review.provider', provider);
    setPath(object, 'review.model', model);
    setPath(object, 'review.options', withNulls(options, 'review.options'));
  } else if (role === 'fallback') {
    setPath(object, 'review.fallbackModel', clear ? null : model);
    setPath(object, 'review.fallbackOptions', withNulls(clear ? {} : options, 'review.fallbackOptions'));
  } else {
    const base = role;
    setPath(object, `${base}.provider`, clear ? null : provider ?? null);
    setPath(object, `${base}.model`, clear ? null : model);
    setPath(object, `${base}.options`, withNulls(clear ? {} : options, `${base}.options`));
  }
}
