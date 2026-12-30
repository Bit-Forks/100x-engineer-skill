import { inClaude } from './claude-scope.mjs';
import { load } from './config.mjs';
import { reviewCheck } from './doctor.mjs';
import { localWebApp } from './init.mjs';
import { mustNotBreakList } from './must-not-break.mjs';
import { displayRun } from './report.mjs';
import { judgeRoom } from './review.mjs';
import { GRIND_LIMIT, grindVerdict, readState } from './rounds.mjs';

// This is the one optional line after the evidence. Neither validation nor the saved run depends on it.
export function finishAdvice(root, saved, now = new Date()) {
  if (inClaude()) return null;
  const run = displayRun(root, saved);
  if (['mockup', 'solo'].includes(run.mode) || run.review?.solo) return null;
  let settings;
  try {
    settings = load({ cwd: root });
  } catch {
    return reviewCheck(null).advice;
  }
  const check = reviewCheck(settings);
  if (check.advice) return check.state === 'unconfigured' ? check.advice + '. Choose a judge in 100x-setup' : check.advice;
  if (run.review?.status !== 'reviewed') return 'Ask 100x-judge for a final review';
  const config = settings.effective;
  const rounds = run.review.rounds;
  if (rounds?.lastReady === false) {
    const { entries } = readState(root);
    const blocked = 'Read the last judge’s blocker in the report before making another change';
    if (rounds.held >= GRIND_LIMIT || grindVerdict(entries).state !== 'go-on' || judgeRoom(root, config, now).noRoom) return blocked;
    if (!entries.length || entries.length !== rounds.held) return blocked;
    return 'The judge said the work is not ready. Ask 100x-grind to continue the review';
  }
  if (rounds?.lastReady !== true || run.verdict !== 'ship' || run.review.sameAsBuilder || run.matrixSkipped) return null;
  const checks = mustNotBreakList(run);
  if (!checks.length || checks.some(({ status }) => status !== 'pass') || run.matrix?.totals?.broken !== 0) return null;
  if (config.deploy.preview !== 'auto' || config.deploy.previewCommand || settings.problems.some((p) => p.level === 'error')) return null;
  if (run.ship && (typeof run.ship !== 'object' || Object.values(run.ship).some(Boolean))) return null;
  try {
    return localWebApp(root, run.url) ? 'No preview URL was recorded. Ask your agent how to set up a preview' : null;
  } catch {
    // An unreadable project supplies no basis for a hosting suggestion.
    return null;
  }
}
