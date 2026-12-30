import { mustNotBreakOutcome } from './must-not-break.mjs';
import { modern } from './runfile.mjs';

const VERDICT_RANK = { ship: 0, fine: 1, dud: 2 };
const OUTCOME_RANK = { pass: 0, skipped: 1, none: 1, fail: 2 };

// The facts a card is ranked on, in the order they decide. Mockups skip final review by design and rank last. Within each verdict,
// a run with a completed final review or a passing must-not-break check goes before a run with neither.
export function factsOf(entry) {
  entry = modern(entry) ?? {};
  const m = entry.matrix;
  const reviewed = entry.review?.status === 'reviewed';
  const mustNotBreak = mustNotBreakOutcome(entry);
  return {
    mockup: entry.mode === 'mockup',
    verdict: entry.verdict,
    unbacked: !reviewed && mustNotBreak !== 'pass',
    refused: entry.review?.rounds?.lastReady === false,
    mustNotBreak,
    broken: m ? m.totals.broken : null,
    weak: m ? m.totals.weak : null,
    reviewed,
    polish: Number.isInteger(entry.polishPasses) ? entry.polishPasses : 0,
  };
}

const unmeasured = (value) => (value === null ? Infinity : value);

export function compareEntries(a, b) {
  const x = factsOf(a);
  const y = factsOf(b);
  return (
    Number(x.mockup) - Number(y.mockup) ||
    (VERDICT_RANK[x.verdict] ?? 3) - (VERDICT_RANK[y.verdict] ?? 3) ||
    Number(x.unbacked) - Number(y.unbacked) ||
    Number(x.refused) - Number(y.refused) ||
    OUTCOME_RANK[x.mustNotBreak] - OUTCOME_RANK[y.mustNotBreak] ||
    unmeasured(x.broken) - unmeasured(y.broken) ||
    unmeasured(x.weak) - unmeasured(y.weak) ||
    Number(y.reviewed) - Number(x.reviewed) ||
    y.polish - x.polish ||
    Date.parse(b.finishedAt) - Date.parse(a.finishedAt)
  );
}

export const RANKED_BY = 'Mockups come last because final review is skipped by design. The rest go by the builder\'s verdict, from ready to ship through fine to needs work. Within each verdict, runs with a completed final review or a passing must-not-break check go first. A run the judge said no to goes lower. After that come fewer broken things on screen, then more polish, then the newest.';
