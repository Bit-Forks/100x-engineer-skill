import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { inClaude } from '../claude-scope.mjs';
import { CliError } from '../errors.mjs';
import { isSolo, roundProblems, ROUND_SUSPICIONS, soloProof, suspicionProblems } from '../solo.mjs';
import { load } from '../config.mjs';
import { requireRoot } from '../project.mjs';
import { checkTriage, findingsFile, hasClaudeReview, recordClaudeReview } from '../review.mjs';
import { LENSES, closeRound, grindVerdict, grindWords, lensFor, nextSlot, plannedFor, readState } from '../rounds.mjs';

const usage = `
100x triage [--json]

Checks that every finding in .100x/review/findings.md has a decision in .100x/review/triage.md.
Triage lines look like "F3 accept. fixed in a1b2c3", "F4 reject. the button is hidden on purpose" or "F5 defer. needs a backend".
Every decision needs a reason. A blocker cannot be deferred. Exit code 1 when anything is missing.
When the triage is complete the round is closed and archived, and the output says which round comes next.
With review.grind on (the 100x-grind skill sets it) the output also says whether the judge green lit the work, and the rounds
go on until it does, until three ship tests in a row bring nothing better, or until the round limit.
\`100x finish\` runs the same check for a reviewed run and takes the counts from it.
`;

const pad = (text, width) => String(text).padEnd(width);

export default {
  name: 'triage',
  summary: 'Check that every reviewer finding has a decision and a reason.',
  usage,
  async run(argv) {
    const { values } = parseArgs({ args: argv, options: { json: { type: 'boolean' }, ...(inClaude() && { native: { type: 'boolean' } }) } });
    const root = requireRoot();
    const config = load();
    if (inClaude()) {
      const self = isSolo(root);
      if (self && values.native) throw new CliError('Solo is a self-review.');
      if (!self && (!values.native || config.local.review?.enabled === false)) throw new CliError('Only a requested, permitted Claude review can be recorded using --native.');
      if (!hasClaudeReview(root, { pending: true })) throw new CliError('A current, unchanged Claude review brief is required before triage.');
    }
    const { review } = config.effective;
    const total = plannedFor(readState(root).entries, review);
    const result = checkTriage(root);
    if (inClaude() && result.summary) {
      const text = fs.readFileSync(findingsFile(root), 'utf8');
      if (!/^## Verdict[ \t]*\r?\n+Ready to ship: (yes|no)[ \t]*\r?$/im.test(text)) {
        result.errors.push('Record the returned verdict under "## Verdict" with "Ready to ship: yes" or "Ready to ship: no".');
      }
      if (isSolo(root)) {
        const { problems, broken } = suspicionProblems(text, { min: ROUND_SUSPICIONS }, soloProof);
        result.errors.push(...problems, ...roundProblems(text, result.findings.length));
        if (broken > result.findings.length) result.errors.push('Each broken suspicion needs a finding.');
      }
    }
    const closed = result.errors.length ? null : closeRound(root, total, result);
    if (inClaude() && closed) recordClaudeReview(root, closed.slot, true);
    if (values.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      for (const row of result.rows) console.log(`${pad(row.id, 4)} ${pad(row.severity, 8)} ${pad(row.decision ?? 'UNTRIAGED', 9)} ${row.title}${row.reason ? `. ${row.reason}` : ''}`);
      if (result.summary) {
        const s = result.summary;
        console.log(`${s.flags} findings. ${s.accepted} accepted, ${s.rejected} rejected, ${s.deferred} deferred, ${s.untriaged} untriaged.`);
      }
      for (const warning of result.warnings) console.log(`warn  ${warning}`);
      for (const error of result.errors) console.log(`error ${error}`);
      if (!result.errors.length) {
        console.log('triage complete');
        const entries = readState(root).entries;
        if (closed) console.log(`Round ${closed.slot} of ${total} closed, ${LENSES[closed.lens]}. Ready to ship: ${closed.ready === null ? 'the judge did not say' : closed.ready ? 'yes' : 'no'}.`);
        // The round-status line stays last: the grind reads the last line to pick its next step.
        if (!inClaude()) console.log('Boundary: this round is closed and logged. Before the next round, run `100x handoff check <the used tokens your app reports>` (or with no argument when no number is readable, and with none when no threshold is set). If it says HANDOFF, follow `100x ref handoff` and stop after `100x handoff done`.');
        const planned = plannedFor(entries, review);
        const next = nextSlot(entries, planned);
        const verdict = review.grind ? grindVerdict(entries) : { state: 'go-on' };
        if (inClaude()) return console.log(next !== null
          ? `Round ${next} of ${planned} is pending. Check the owner's scope before another review.`
          : `${grindWords(verdict) ?? 'All planned rounds are complete.'} Fix accepted findings and run 100x claude finish --check.`);
        if (next !== null) console.log(`${review.grind && nextSlot(entries, review.rounds) === null ? 'Not green yet. ' : ''}Next, \`100x brief\` for round ${next} of ${planned}, ${LENSES[lensFor(next, planned)]}.`);
        else if (verdict.state === 'green') console.log(`${grindWords(verdict)} ${entries.length} rounds held. Fix what is accepted, then \`100x finish\`.`);
        else if (grindWords(verdict)) console.log(`${grindWords(verdict)} ${entries.length} rounds held. Stop here and say what the judges keep saying, then \`100x finish\`.`);
        else console.log(`All rounds are done, ${entries.length} of ${planned} held. Fix what is accepted, then \`100x finish\`.`);
      }
    }
    if (result.errors.length) process.exitCode = 1;
    return undefined;
  },
};
