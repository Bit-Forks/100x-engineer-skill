import path from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { claudeArgvKey, parseClaudeArgv, runClaudeArgv, validateClaudeArgv } from './claude-proof.mjs';
import { checkProjectPath } from './claude-scope.mjs';
import { CliError } from './errors.mjs';
import { hashCovers, historyFile, isClaudeCommand, readLedger, recordRowRun, splitCovers, verdictOf } from './verify.mjs';

export const claudeVerifyUsage = `
100x claude verify status
100x claude verify cover <path>...
100x claude verify gaps [--base <ref>]
100x claude verify add <id> --kind <kind> --property "<sentence>" --covers <paths> --level <level> --argv '<JSON array>'
100x claude verify run <id> --argv '<JSON array>'
100x claude verify sync <id> --note "<what you read>"
100x claude verify amend <id> --evidence "<why>" [--property ...] [--covers ...] [--argv ...] [--level ...]
100x claude verify waive <path>... --why "<why>"
100x claude verify retire <id> --why "<why>"
100x claude verify history [<id>]

Run an inspected local Node test with --argv '["node","--test","test/example.test.mjs"]'.
Each run takes one property id and the same explicit arguments registered for that property.
Failing evidence belongs in verify/red/<id>.txt and needs a FAIL line.
`;

const FLAGS = new Map([
  ['status', []], ['cover', []], ['gaps', ['base']], ['history', []],
  ['add', ['kind', 'property', 'covers', 'argv', 'level']], ['run', ['argv']],
  ['sync', ['note']], ['amend', ['evidence', 'property', 'covers', 'argv', 'level']],
  ['waive', ['why']], ['retire', ['why']],
]);
const REQUIRE_ID = new Set(['add', 'run', 'sync', 'amend', 'retire']);
const REQUIRE_PATH = new Set(['cover', 'waive']);

export function parseScopedVerify(args) {
  const [sub = 'status', ...rest] = args;
  const flags = FLAGS.get(sub);
  if (!flags) throw new CliError('Claude project verification supports ' + [...FLAGS.keys()].join(', ') + '.');
  const options = Object.fromEntries(flags.map((flag) => [flag, { type: 'string' }]));
  const { values, positionals, tokens } = parseArgs({ args: rest, allowPositionals: true, options, tokens: true });
  const supplied = tokens.filter(({ kind }) => kind === 'option').map(({ name }) => name);
  if (supplied.length !== new Set(supplied).size) throw new CliError('Give each verification option once.');
  if (REQUIRE_ID.has(sub) && positionals.length !== 1) throw new CliError('100x claude verify ' + sub + ' takes exactly one property id.');
  if (REQUIRE_PATH.has(sub) && positionals.length === 0) throw new CliError('100x claude verify ' + sub + ' needs at least one project path.');
  if (sub === 'history' && positionals.length > 1) throw new CliError('100x claude verify history takes at most one property id.');
  if ((sub === 'status' || sub === 'gaps') && positionals.length > 0) throw new CliError('100x claude verify ' + sub + ' takes no positional arguments.');
  if ((REQUIRE_ID.has(sub) || sub === 'history') && positionals.length && !/^[a-z0-9][a-z0-9-]*$/.test(positionals[0])) {
    throw new CliError('Property ids must be lowercase words joined by hyphens.');
  }
  if ((sub === 'run' || sub === 'add') && values.argv === undefined) throw new CliError('Give explicit --argv as a JSON array.');
  if (values.base !== undefined && (!values.base || values.base.startsWith('-') || /[\s\0]/.test(values.base))) {
    throw new CliError('--base takes a Git revision in the selected Claude project.');
  }
  const argv = values.argv === undefined ? null : parseClaudeArgv(values.argv);
  return { values, positionals: [sub, ...positionals], argv };
}

export function scopedRelativePath(root, file) {
  const relative = path.relative(root, checkProjectPath(file)).split(path.sep).join('/');
  if (!relative || /^(?:\.git|\.100x)(?:\/|$)/i.test(relative)) throw new CliError('Give a path to code in the selected Claude project.');
  return relative;
}

const commandKey = (argv) => 'claude-argv-v1:' + claudeArgvKey(argv);

export function scopedCommand(root, argv) {
  validateClaudeArgv(root, argv);
  return commandKey(argv);
}

export async function runScopedRow(root, row, rows, argv) {
  if (row.kind === 'waived') throw new CliError('A waived property has no check to run.');
  if (!isClaudeCommand(row.command)) {
    throw new CliError('Register this property with 100x claude verify amend ' + row.id + ' and explicit --argv and --evidence.');
  }
  if (row.command !== commandKey(argv)) throw new CliError('--argv differs from the arguments registered for this property. Amend the property to change its check.');
  historyFile(root);
  const covers = splitCovers(row.covers);
  const before = hashCovers(root, covers);
  if (before.missing.length) throw new CliError('Amend the property covers before the run. A covered path is missing.');
  const seconds = 600;
  const now = new Date();
  const result = await runClaudeArgv(root, argv, { seconds });
  const after = hashCovers(root, covers);
  if (before.hash !== after.hash || after.missing.length || !isDeepStrictEqual(rows, readLedger(root))) {
    throw new CliError('The covered files or ledger changed during the check. Run it again with stable project files.');
  }
  const { exit: status, timedOut, reportedFailure, reportedBounded, outputLimit } = result;
  const verdict = outputLimit
    ? { ok: false, note: 'the check exceeded its output limit' }
    : verdictOf(row, { status, timedOut, seconds, reportedFailure, reportedBounded });
  recordRowRun(root, row, verdict, { now, started: now.getTime(), ranHash: after.hash });
  return verdict;
}
