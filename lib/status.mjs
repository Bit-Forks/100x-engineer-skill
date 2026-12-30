import fs from 'node:fs';
import path from 'node:path';
import { inClaude } from './claude-scope.mjs';
import { clockStatus, clockTime, describe } from './clock.mjs';
import { load } from './config.mjs';
import { git, stageTags } from './git.mjs';
import { handoffSummary } from './handoff.mjs';
import { finishedMarker, isCurrentRun, readAsks, readRun, runRows, startedAt, stateFile } from './project.mjs';
import { readRegistry } from './registry.mjs';
import { CLAUDE_REVIEWER } from './report.mjs';
import { checkTriage, findingsFile, hasClaudeReview } from './review.mjs';
import { modern } from './runfile.mjs';
import { verdictSay } from './text.mjs';
import { grindVerdict, grindWords, plannedFor, readState as readRounds } from './rounds.mjs';
import { spendLine } from './spend.mjs';

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function readJson(file) {
  try {
    return JSON.parse(readText(file));
  } catch {
    return null;
  }
}

function started(root) {
  try {
    return startedAt(root);
  } catch {
    return null;
  }
}

// Where the judge rounds stand: how many are held, how many the plan wants, what the last judge said, and for a grind, whether it is green.
function judging(root) {
  const { entries } = readRounds(root);
  if (!entries.length) return null;
  const { review } = load({ cwd: root }).effective;
  return {
    held: entries.length,
    planned: Math.max(plannedFor(entries, review), entries.at(-1).slot),
    lastReady: entries.at(-1).ready,
    grind: Boolean(review.grind),
    words: review.grind ? grindWords(grindVerdict(entries)) : null,
  };
}

export function projectStatus(root) {
  const scoped = inClaude();
  const state = readText(stateFile(root, 'STATE.md'));
  const line = (label) => new RegExp(`^${label}:\\s*(.+)$`, 'mi').exec(state)?.[1]?.trim() ?? null;
  const run = readRun(root);
  const marker = finishedMarker(root, run);
  const finished = Boolean(marker);
  // The marker is the last write. In Claude scope, the saved run facts can show an interrupted finish without consulting the registry.
  const halfFinished = !finished && Boolean(run?.id) && isCurrentRun(root, run)
    && (scoped ? Boolean(run.finishedAt) : readRegistry().some((entry) => entry.id === run.id));
  const solo = run?.mode === 'solo';
  const recordedReview = scoped && run && hasClaudeReview(root);
  const nativeReviewed = !solo && recordedReview;
  const canShowReview = !scoped || recordedReview || (run && hasClaudeReview(root, { pending: true }));
  const triage = canShowReview && fs.existsSync(findingsFile(root)) ? checkTriage(root) : null;
  const selfReviewed = solo && (!scoped || recordedReview) && triage && !triage.errors.length;
  const reviewStatus = run?.review?.status === 'reviewed' && (selfReviewed || nativeReviewed) ? (solo ? 'self-reviewed' : 'reviewed') : 'unreviewed';
  const { asks } = readAsks(root);
  const rows = runRows(root);
  const dirty = git(root, ['status', '--porcelain']);
  const touched = ['STATE.md', 'decisions.tsv', 'project.md', 'run.json'].map((name) => {
    try {
      return fs.statSync(stateFile(root, name)).mtimeMs;
    } catch {
      return 0;
    }
  });
  const stateAt = touched[0];
  const updated = Math.max(...touched);
  const lastAt = rows.length ? Date.parse(rows.at(-1).ts) : 0;
  return {
    name: path.basename(root),
    root,
    // How far STATE.md is behind the last decision. It is written by hand at stage ends, so a run that forgot an update shows here.
    stateBehindMinutes: stateAt && lastAt > stateAt ? Math.round((lastAt - stateAt) / 60000) : 0,
    stage: line('Stage'),
    next: line('Next'),
    risks: line('Open risks'),
    asks: { total: asks.length, open: asks.filter((a) => a.status === 'open').length, dropped: asks.filter((a) => a.status === 'dropped').length },
    decisions: { count: rows.length, last: rows.at(-1) ?? null },
    git: { branch: git(root, ['symbolic-ref', '--short', '-q', 'HEAD']), dirty: dirty ? dirty.split('\n').length : 0, last: git(root, ['log', '-1', '--pretty=format:%h %s']), tags: stageTags(root) },
    review: triage?.summary ?? null,
    rounds: canShowReview ? judging(root) : null,
    spend: spendLine(root),
    finished,
    halfFinished,
    verdict: finished ? modern({ verdict: marker.verdict }).verdict ?? run?.verdict ?? null : run?.verdict ?? null,
    finishedAt: finished ? marker.finishedAt : null,
    ...(scoped ? { reviewStatus } : {
      watchdog: readJson(stateFile(root, 'watchdog.json')),
      watchdogDamaged: fs.existsSync(stateFile(root, 'watchdog.json')) && !readJson(stateFile(root, 'watchdog.json'))?.scheduledTaskId,
    }),
    clock: clockStatus(root),
    handoff: handoffSummary(root, load({ cwd: root }).effective),
    startedAt: started(root),
    updatedAt: updated ? new Date(updated).toISOString() : null,
  };
}

export function ago(iso, now = Date.now()) {
  if (iso == null) return 'unknown';
  const minutes = Math.round((now - new Date(iso).getTime()) / 60000);
  if (Number.isNaN(minutes)) return 'unknown';
  if (minutes < 1) return 'just now';
  if (minutes < 90) return `${minutes} minutes ago`;
  return `${Math.round(minutes / 60)} hours ago`;
}

// The STATE.md lines run to paragraphs. Status is read in a glance, so each is cut and points at the file.
export const STATE_LINE_MAX = 200;
export const STALE_STATE_MINUTES = 30;
const clip = (text) => (text.length > STATE_LINE_MAX ? `${text.slice(0, STATE_LINE_MAX - 1).trimEnd()}… (all of it is in .100x/STATE.md)` : text);

export function formatStatus(s, now = Date.now()) {
  const scoped = inClaude();
  const command = scoped ? '100x claude' : '100x';
  const label = (name, value) => `${name.padEnd(10)} ${value}`;
  const lines = [`${s.name}  ${s.root}`];
  lines.push(label('Stage', clip(s.stage ?? 'not recorded in STATE.md')));
  if (!s.finished) lines.push(label('Next', clip(s.next ?? 'not recorded in STATE.md')));
  if (!s.finished && s.stateBehindMinutes > STALE_STATE_MINUTES) lines.push(label('State', `STATE.md is ${s.stateBehindMinutes} minutes older than the last decision, so Stage and Next may be behind. Read \`${command} log --tail 8\` before you trust them.`));
  if (s.risks && !/^none/i.test(s.risks)) lines.push(label('Risks', clip(s.risks)));
  lines.push(label('Asks', s.asks.total ? `${s.asks.total - s.asks.open} of ${s.asks.total} closed, ${s.asks.open} open` : 'no ledger yet'));
  lines.push(label('Decisions', s.decisions.count ? `${s.decisions.count}. Last, ${s.decisions.last.phase}. ${s.decisions.last.decision.slice(0, 90)}` : 'none yet'));
  lines.push(label('Git', s.git.branch ? `${s.git.branch}, ${s.git.dirty} uncommitted. Last ${s.git.last ?? 'no commits'}` : 'not a git repository'));
  if (s.clock && s.clock.state !== 'none' && !s.finished) lines.push(label('Clock', describe(s.clock)));
  if (s.rounds) {
    const said = s.rounds.lastReady === null ? 'gave no answer on whether it is ready to ship' : `said ${s.rounds.lastReady ? 'ready to ship' : 'NOT ready to ship'}`;
    const grind = s.rounds.grind ? ` Grind on. ${s.rounds.words ?? 'Not green yet.'}` : '';
    lines.push(label('Rounds', `${s.rounds.held} held of ${s.rounds.planned} planned. The last judge ${said}.${grind}`));
  }
  if (s.spend) lines.push(label('Spend', s.spend));
  const review = [];
  if (scoped) review.push(s.reviewStatus === 'reviewed' ? CLAUDE_REVIEWER : s.reviewStatus === 'self-reviewed' ? 'Self-reviewed' : 'UNREVIEWED');
  if (s.review) review.push(`${s.review.flags} findings, ${s.review.untriaged} untriaged`);
  if (review.length) lines.push(label('Review', review.join('. ')));
  const report = scoped ? 'Report in .100x/REPORT.html.' : 'Call `100x-report` to see it with the rest.';
  const interrupted = scoped
    ? 'NOT FINISHED. The local finish marker is missing. Run `100x claude finish` again.'
    : 'NOT FINISHED. A finish stopped partway: the report page lists this run, and it has no finished marker. Run `100x finish` again.';
  lines.push(label('Run', s.finished ? `FINISHED ${ago(s.finishedAt, now)}. Verdict ${verdictSay(s.verdict)}. ${report}` : s.halfFinished ? interrupted : 'NOT FINISHED'));
  if (s.watchdog?.scheduledTaskId) {
    const ends = Number.isNaN(Date.parse(s.watchdog.endsAt)) ? '' : `, ends ${clockTime(new Date(s.watchdog.endsAt))} (${s.watchdog.endsWith})`;
    lines.push(label('Watchdog', `${s.watchdog.scheduledTaskId}${ends}${s.finished ? '. Delete it now.' : '. Delete it at finish, or at its end.'}`));
  } else if (s.watchdogDamaged) {
    lines.push(label('Watchdog', '.100x/watchdog.json cannot be read. If your app still has a scheduled task for this run, delete it by hand, then run `100x watchdog clear`.'));
  }
  if (s.handoff?.damaged) lines.push(label('Handoff', scoped
    ? 'DAMAGED. Preserve the handoff and check the project with the owner.'
    : `DAMAGED: .100x/handoff.json cannot be trusted (${s.handoff.damaged}). Move it aside and continue from STATE.md.`));
  else if (s.handoff?.pending) {
    lines.push(label('Handoff', scoped
      ? 'PENDING. Run `100x claude handoff status` to check this checkpoint.'
      : `PENDING for ${s.handoff.pending.stage}. Open a new clean session and run \`100x-continue\` there. This thread cannot reset itself.`));
  } else if (scoped && s.handoff?.request) lines.push(label('Handoff', 'A handoff request is recorded in this project.'));
  // A grind can go on in a finished run, and it has boundaries, so the request is explained there and not hidden.
  else if (s.handoff?.request && s.finished) lines.push(label('Handoff', 'requested by the owner. This run is finished, so only a grind that is still going has a boundary to stop at. `100x handoff request --cancel` removes it.'));
  else if (s.handoff?.request) lines.push(label('Handoff', s.handoff.request.damaged ? 'requested by the owner (the request file was damaged and is read as a request); the thread stops at the next boundary.' : 'requested by the owner; the thread stops at the next boundary.'));
  else if (s.handoff && (s.handoff.limit != null || s.handoff.after != null)) lines.push(label('Handoff', `${s.handoff.limit != null ? `${s.handoff.limit} tokens` : 'no token limit'}; ${s.handoff.after != null ? `${s.handoff.after} boundaries (${s.handoff.boundariesSince} since the last handoff)` : 'no boundary count'}${s.handoff.last ? `. ${s.handoff.last.used == null ? 'Last reading: none (boundary count only)' : `Last reading ${s.handoff.last.used} tokens`} at ${s.handoff.last.at}` : ''}`));
  if (s.startedAt) lines.push(label('Started', ago(s.startedAt, now)));
  lines.push(label('Updated', ago(s.updatedAt, now)));
  return lines.join('\n');
}
