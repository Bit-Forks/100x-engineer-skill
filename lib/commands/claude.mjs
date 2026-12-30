import fs from 'node:fs';
import path from 'node:path';
import { receiptContext } from '../claude-receipt.mjs';
import { checkClaudeGit } from '../git.mjs';
import { checkClaudeHome, checkClaudeProject, claudeHint, claudeRoot, withClaude } from '../claude-scope.mjs';
import { CliError } from '../errors.mjs';
import { requireUntrackedClaudeState } from '../init.mjs';
import { signingKey } from '../seal.mjs';
import { REPO_ROOT } from '../paths.mjs';
import { stateFile } from '../project.mjs';
import { claudeVerifyUsage } from '../claude-verify.mjs';
import check from '../claude-check.mjs';
import brief from './brief.mjs';
import browsers from './browsers.mjs';
import clock from './clock.mjs';
import config, { CLAUDE_CONFIG_USAGE } from './config.mjs';
import doctor, { CLAUDE_DOCTOR_USAGE } from './doctor.mjs';
import finish from './finish.mjs';
import handoff from './handoff.mjs';
import init from './init.mjs';
import log from './log.mjs';
import port from './port.mjs';
import prompt from './prompt.mjs';
import proof, { claudeProofUsage } from './proof.mjs';
import report from './report.mjs';
import run from './run.mjs';
import shots from './shots.mjs';
import solo from './solo.mjs';
import status from './status.mjs';
import triage from './triage.mjs';
import verify from './verify.mjs';

// This is deliberately separate from the complete command table. Adding a standalone
// command must never make that command callable through the marketplace plugin.
const local = new Map([brief, check, clock, config, doctor, finish, handoff, init, log, port, prompt, proof, report, run, shots, solo, status, triage, verify].map((c) => [c.name, c]));

const usage = `
100x claude version
100x claude doctor [--quiet] [--json]
100x claude prepare                  owner creates a private key once for signed evidence
100x claude browsers [--check]       check the browser without installing
100x claude browsers --install       optional owner-only download of the pinned browser
100x claude init --no-git            create .100x in the current folder
100x claude status [--json]          inspect the run or latest proof
100x claude report [--print]         build a static report or locate the current receipt
100x claude handoff status           inspect the current project's handoff
100x claude handoff resume --confirmed
100x claude log --start <run-id> | --tail <count>
100x claude run show | set <key> <value> | push <key> <value> | unset <key>
100x claude prompt check [--json]
100x claude clock [--json] | set <when> [--fill] | stop "<reason>"
100x claude solo new <challenge> | check
100x claude config path | validate | get <key>
100x claude config set <key> <value> --local
100x claude config preset <lite|standard|medium|full> --local
100x claude proof start <fix|feature> "<task>"
100x claude proof try "<action>" --argv '["node","checks/cart.mjs"]' [--expect <text>] [--before] [--check]
100x claude proof try "<action>" --shot <project.png> [--before]
100x claude proof review --native    prepare evidence for a requested Claude review
100x claude proof done [--native | --no-review "<why>"] --not-checked "<limit>"
100x claude proof list | show [--id <id>]
100x claude verify run <id> --argv '["node","--test","checks/cart.mjs"]'
100x claude check fresh <sample.json> [--field <name>] [--max-age-hours 24] [--array items]
100x claude check assets <folder>     inspect local media files
100x claude brief [--native]          use --native for a requested Claude review, omit it in Solo
100x claude triage [--native]         record a completed round, with the same review scope
100x claude shots http://127.0.0.1:<port> --label final --matrix all
100x claude shots http://127.0.0.1:<port> --label play --matrix phone --steps '[{"click":"text=Start"},{"shot":"playing"}]'
100x claude finish [--check] [--stage must-not-break] [--show]

Run at the selected project's root. Commands use only that project's .100x and verification ledger.
An explicitly supplied test runs as your account. Review it and its dependencies first.
Review uses the current Claude session. Nothing here starts another provider or a gallery.
Project commands: ${[...local.keys()].join(', ')}.
`;

// Some standalone commands accept output files, lookup roots or defaults that cross project
// boundaries. Block them before delegating, including the --name=value spelling.
function checkInvocation(name, args) {
  const has = (flag) => args.some((arg) => arg === flag || arg.startsWith(flag + '='));
  if (name === 'shots' && has('--journey')) throw new CliError('--journey is not available in Claude shots. Use inline --steps.');
  if (name === 'shots' && has('--compare')) throw new CliError('--compare is only available in standalone 100x shots.');
  if (name === 'shots' && has('--large-text')) throw new CliError('--large-text is only available in standalone 100x shots.');
  if (name === 'init' && (!has('--no-git') || args.some((arg) => !['--no-git', '--json'].includes(arg)))) {
    throw new CliError('Use 100x claude init --no-git in the current project. Existing runs are kept.');
  }
  if ((name === 'log' && has('--file')) || (name === 'brief' && has('--out')) || (name === 'prompt' && (args[0] !== 'check' || args.slice(1).some((a) => a !== '--json')))) {
    throw new CliError('Claude project commands keep their inputs and outputs in this project.');
  }
  if (name === 'proof' && !['start', 'try', 'show', 'list', 'review', 'done', 'drop'].includes(args[0] ?? 'show')) {
    throw new CliError('Supply the action explicitly with 100x claude proof try. Saved commands are never replayed.');
  }
}

function hasOption(args, flag) {
  for (const arg of args) {
    if (arg === '--') break;
    if (arg === flag || arg.startsWith(flag + '=')) return true;
  }
  return false;
}

// Only skip known booleans. Any option that could take a value makes the
// subcommand ambiguous, so it gets the same protection as a write.
function firstWord(args, booleans) {
  const index = args.findIndex((arg) => !booleans.includes(arg));
  return args[index === -1 || args[index] !== '--' ? index : index + 1];
}

const proofWrites = new Set(['try', 'review', 'done', 'drop']);
const ledgerOnly = new Set([undefined, 'status', 'cover', 'gaps', 'history', 'add', 'sync', 'amend', 'waive', 'retire']);

// Leave reads to their usual handlers and check ambiguous forms before dispatch.
// Init and proof start check tracking themselves before creating the ignore rule.
function writesPrivateState(root, name, args) {
  const [action, ...rest] = args;
  switch (name) {
    case 'check':
    case 'doctor':
    case 'init':
    case 'port':
    case 'prompt':
    case 'status':
      return false;
    case 'brief':
      return !hasOption(args, '--print');
    case 'clock':
      return ![undefined, 'status'].includes(firstWord(args, ['--json', '--fill']));
    case 'config':
      if ([undefined, 'summary', 'get', 'path', 'validate'].includes(action)) return false;
      if (['set', 'unset', 'preset'].includes(action) && !hasOption(rest, '--local')) return false;
      return action !== 'preset' || firstWord(rest, ['--local']) !== undefined;
    case 'finish':
      return !['--check', '--show', '--stage'].some((flag) => hasOption(args, flag));
    case 'handoff': {
      const sub = firstWord(args, ['--json', '--cancel', '--confirmed']);
      if (sub === 'resume' && !hasOption(args, '--confirmed')) return false;
      return sub !== undefined && sub !== 'status';
    }
    case 'log':
      return !hasOption(args, '--tail');
    case 'proof':
      return proofWrites.has(action) && (action !== 'review' || hasOption(rest, '--native'));
    case 'report':
      return (fs.existsSync(stateFile(root, 'run.json')) || fs.existsSync(stateFile(root, 'project.md'))) && !receiptContext(root);
    case 'run':
      if (['set', 'push'].includes(action) && rest.length < 2) return false;
      return action !== undefined && action !== 'show';
    case 'solo':
      return ![undefined, 'check'].includes(firstWord(args, ['--json']));
    case 'verify':
      return !ledgerOnly.has(action); // verify run uses a temporary home under .100x.
    default:
      return true;
  }
}

function requireKey() {
  if (!signingKey({ create: false })) throw new CliError('Evidence signing is not set up. Ask the owner to run 100x claude prepare once.');
}

async function scoped(name, args) {
  if (name === 'version' && !args.length) {
    return console.log(JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')).version);
  }
  if (name === 'prepare' && !args.length) {
    signingKey({ create: true });
    return console.log('The private evidence key in ~/.100x/audit.key is ready. No skills were installed.');
  }
  if (name === 'browsers') {
    checkClaudeHome();
    return browsers.run(args);
  }
  const command = local.get(name);
  if (!command) throw new CliError('Unsupported Claude command. Run 100x claude --help.');
  checkInvocation(name, args);
  checkClaudeProject({ readState: name !== 'check' });
  if (!['doctor', 'port', 'check'].includes(name)) checkClaudeGit();
  const root = claudeRoot();
  if (writesPrivateState(root, name, args)) {
    requireUntrackedClaudeState(root, { comparison: name === 'proof' && ['try', 'review', 'done'].includes(args[0]) });
  }
  if (['shots', 'brief', 'triage'].includes(name) || (name === 'proof' && (args[0] === 'start' || proofWrites.has(args[0])))) requireKey();
  if (name === 'shots' && !fs.existsSync(path.join(root, '.100x'))) throw new CliError('Run 100x claude init --no-git in this project before taking screenshots.');
  try {
    return await command.run(args);
  } catch (error) {
    if (error instanceof CliError) throw new CliError(claudeHint(error.message), error.exitCode);
    throw error;
  }
}

export default {
  name: 'claude',
  summary: 'Work in the selected Claude project without installing shared skills.',
  usage,
  help([topic]) {
    const topics = new Map([['doctor', CLAUDE_DOCTOR_USAGE], ['config', CLAUDE_CONFIG_USAGE], ['proof', claudeProofUsage], ['verify', claudeVerifyUsage], ['check', check.usage]]);
    return (topics.get(topic) ?? usage).trim();
  },
  async run([name, ...args]) {
    if (!name) return console.log(usage.trim());
    return withClaude(() => scoped(name, args), { prepare: name === 'prepare' });
  },
};
