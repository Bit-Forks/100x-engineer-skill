import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CAPTURE_FILE_LIMIT } from './claude-capture.mjs';
import { matchesCaptureBytes, readClaudeEvidence } from './claude-evidence.mjs';
import { claudeRoot, inClaude } from './claude-scope.mjs';
import { load, usualValue } from './config.mjs';
import { stageTags, tagsForRun } from './git.mjs';
import { lookFirst, lookTone, worstReason } from './look-first.mjs';
import { reasonsFor, reasonText, SHORT, shownReasons, whyNotReady } from './why-not.mjs';
import { checkMustNotBreak, checkWords, mustNotBreakList } from './must-not-break.mjs';
import { fileUrl, galleryFile, shellWord } from './paths.mjs';
import { claudeHeroDigest, finalMatrix, matrices, readAsks, runRows, stateFile, targetIsOurs, targetMatchesRun } from './project.mjs';
import { renderReportHtml } from './report-html.mjs';
import { checkTriage, hasClaudeReview } from './review.mjs';
import { unreviewedLabel } from './review-words.mjs';
import { roundsSummary } from './rounds.mjs';
import { claudeLocalFacts, modern } from './runfile.mjs';
import { plural, verdictSay } from './text.mjs';
import { checkLedger } from './verify.mjs';

// A judge that is the model that built the run shares its blind spots, and the report says so.
export const CLAUDE_REVIEWER = 'Claude subagent (session-reported, identity unverified)';
const reviewer = (review) => `${review.model}${review.solo ? ', the same model that built it. A solo run, so no other model looked' : review.sameAsBuilder ? ', the same model that built it' : ''}`;
const reviewCounts = (review) => `${review.flags ?? 0} flagged, ${review.fixed ?? 0} fixed${review.rejected ? `, ${review.rejected} rejected` : ''}${review.deferred ? `, ${review.deferred} deferred` : ''}`;
// A line ends without a period unless it is a full sentence, so a value written as a sentence loses its last one here.
const bare = (text) => String(text ?? '').trim().replace(/\.$/, '');
const unreviewedLine = (run) => {
  const note = bare(run.review?.note);
  return `Review: ${unreviewedLabel(run)}${note ? `, ${note}` : ''}`;
};
const workText = (work) => {
  const span = work.minutes >= 90 ? `${(work.minutes / 60).toFixed(1).replace(/\.0$/, '')} h` : `${work.minutes} min`;
  return `${span} of ${work.totalMinutes >= 90 ? `${Math.round(work.totalMinutes / 60)} h` : `${work.totalMinutes} min`} asked for, ${plural(work.rounds, 'round')}${work.stoppedEarly ? `, stopped early: ${bare(work.stoppedEarly)}` : ''}`;
};
const workLine = (work) => (work ? `Work: ${workText(work)}` : null);
const listed = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
// Five rounds look at three things, so the line names each thing once and not once per round.
const lastWord = (review) => (review.rounds.lastReady === null ? 'the judge did not say' : review.rounds.lastReady ? 'ready to ship' : 'NOT ready to ship');
const roundsDone = (review) => `${review.rounds.held} of ${review.rounds.planned} done, on ${listed([...new Set(review.rounds.lenses)])}${review.rounds.usual ? ` (this project's setting is lower than the usual ${review.rounds.usual})` : ''}`;
const roundsText = (review) => (review?.rounds ? `${roundsDone(review)}${review.rounds.lastReady === null ? ', with no last word from the judge' : `, and the last word was ${lastWord(review)}`}` : null);
const roundsLine = (review) => (roundsText(review) ? `Judge rounds: ${roundsText(review)}` : null);
// A judge that is the builder says so on a line of its own in the chat, where the owner meets it before the good news.
const judgedBy = (review) => (review.solo || review.sameAsBuilder ? [`Judged by: the same model that built it${review.solo ? '. A solo run, so no other model looked' : ''}`] : []);
// In the chat the three things the judge looked at get a line of their own, so the line with the count and the last word stays short.
const roundsChat = (review) => {
  if (!review?.rounds) return [];
  const { held, planned, lenses, usual, lastReady } = review.rounds;
  const looked = listed([...new Set(lenses)]);
  return [
    `Judge rounds: ${held} of ${planned} done${usual ? ` (this project's setting is lower than the usual ${usual})` : ''}${lastReady === null ? ', with no last word from the judge' : `, and the last word was ${lastWord(review)}`}`,
    ...(looked ? [`Looked at: ${looked}`] : []),
  ];
};

// The passes that ran against the number the owner usually asks for, so a run the clock cut short, or a project set to take fewer, says so.
function polishText(root, run) {
  const done = run.polishPasses ?? 0;
  const wanted = run.mode === 'mockup' ? 0 : usualValue(run.verdict === 'dud' ? 'polish.dudPasses' : 'polish.passes', { cwd: root });
  return Number.isInteger(wanted) && done < wanted ? `${done} of ${wanted}` : String(done);
}

// "Must not break: screen sizes passed (0 broken of 212 ...)" in the report and in the final message, the words the page and the ranking use.
const checkLine = (check) => {
  const { kind, sentence } = checkWords(check);
  const said = /^[A-Z][a-z]/.test(sentence) ? sentence.toLowerCase() : sentence;
  const summary = bare(check.summary);
  return `Must not break: ${kind} ${said}${summary ? ` (${summary})` : ''}`;
};
const cell = (text) => String(text ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
// eslint-disable-next-line no-control-regex
const oneLine = (text) => String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, ' ').trim();
const markdownText = (text) => oneLine(text)
  .replace(/[&<>\\[\]`~*_@|]/g, (char) => `&#${char.charCodeAt(0)};`)
  .replace(/:(?=\/\/)/g, '&#58;')
  .replace(/\bwww\./gi, (name) => `${name.slice(0, -1)}&#46;`)
  .replace(/^(?:[+-]|\d+[.)])(?= )/, (marker) => `${marker.slice(0, -1)}\\${marker.at(-1)}`);

export function reviewFacts(root, review) {
  const { review: settings } = load({ cwd: root }).effective;
  const total = settings.rounds;
  const usual = usualValue('review.rounds', { cwd: root });
  const held = roundsSummary(root, total);
  if (held) {
    const rounds = {
      held: held.held,
      planned: held.planned,
      lenses: held.lenses,
      lastReady: held.lastReady,
      ...(usual > total ? { usual } : {}),
      ...(held.lastReady === false ? { why: whyNotReady(stateFile(root)) } : {}),
    };
    return { ...review, flags: held.counts.flags, fixed: held.counts.accepted, rejected: held.counts.rejected, deferred: held.counts.deferred, severities: held.severities, rounds };
  }
  const { summary } = checkTriage(root);
  return { ...review, flags: summary.flags, fixed: summary.accepted, rejected: summary.rejected, deferred: summary.deferred, severities: summary.bySeverity };
}

export function displayRun(root, run) {
  const saved = modern(run) ?? {};
  if (inClaude()) {
    const review = saved.review;
    if (!review) return saved;
    if (review.status !== 'reviewed') return { ...saved, review: { status: 'unreviewed', note: review.note } };
    const note = typeof review.note === 'string' ? review.note : undefined;
    if (saved.mode === 'solo') {
      if (!hasClaudeReview(root) || checkTriage(root).errors.length) return { ...saved, review: { status: 'unreviewed', note: 'No completed self-review was recorded.' } };
      return { ...saved, review: reviewFacts(root, { status: 'reviewed', model: 'self-review', note, solo: true, sameAsBuilder: true }) };
    }
    if (!hasClaudeReview(root)) {
      return { ...saved, review: { status: 'unreviewed', note: 'No current Claude subagent review evidence was recorded.' } };
    }
    return { ...saved, review: reviewFacts(root, { status: 'reviewed', model: CLAUDE_REVIEWER, note }) };
  }
  // Older mockups identify their mode with the file in the project folder.
  if (root && !saved.mode && saved.review?.status === 'unreviewed' && fs.existsSync(path.join(root, 'MOCKUP.md'))) {
    return { ...saved, mode: 'mockup' };
  }
  return saved;
}

export function claudeReportEvidence(root, run) {
  const captures = matrices(root);
  let matrix = typeof run.matrixSkipped === 'string' && run.matrixSkipped.trim() ? null : finalMatrix(root, captures);
  if (matrix && (!matrix.sealed || !targetIsOurs(root, matrix.target) || !targetMatchesRun(matrix.target, run))) matrix = null;
  const checks = mustNotBreakList(run);
  const mustNotBreak = checks.map((check) => {
    try {
      const { errors } = checkMustNotBreak(root, { ...run, mustNotBreak: [check] }, { captures });
      const properties = check.kind === 'properties' && check.status === 'pass';
      if (!errors.length && (!properties || !checkLedger(root, { required: 'properties' }).errors.length)) return check;
    } catch {
      // The report remains readable while the owner repairs incomplete project evidence.
    }
    return { kind: check.kind, status: 'unverified', summary: 'No current evidence for the recorded result.' };
  });
  return { ...claudeLocalFacts(run), matrix, mustNotBreak };
}

const checkedForAlerts = (checks) => checks.some(({ status }) => status === 'unverified') ? checks.filter(({ status }) => status === 'fail') : checks;

// What both pages draw from, read once from the run folder.
export function reportModel(root, run) {
  const scoped = inClaude();
  run = displayRun(root, run);
  if (scoped) run = claudeReportEvidence(root, run);
  const { asks } = readAsks(root);
  const matrix = scoped ? run.matrix : finalMatrix(root);
  const checks = mustNotBreakList(run);
  const forAlerts = scoped ? checkedForAlerts(checks) : checks;
  // The folder goes with the command, because the page may be read, and the command pasted, from anywhere.
  const command = !scoped && typeof run.runCmd === 'string' && run.runCmd.trim() ? `cd ${shellWord(root)} && ${run.runCmd}` : null;
  return { run, name: path.basename(root), matrix, asks, closed: asks.filter((a) => a.status !== 'open').length, rows: runRows(root), tags: tagsForRun(stageTags(root), run.tagPrefix), checks, alerts: lookFirst(run, matrix, forAlerts), tone: lookTone(run, matrix, forAlerts), worst: worstReason(run, matrix, forAlerts), reasons: reasonsFor({ ...run, path: scoped ? null : root }), table: checkRows(root, run, matrix, checks), command };
}

// The checks as rows for the page: a label, a badge that is red when it has to stop the reader, and the words. The markdown
// report spells the same facts as lines.
const CHECK_TONE = { pass: 'ship', fail: 'dud', skipped: 'fine' };
const JUDGE_WORD = { true: { text: 'Ready to ship', tone: 'ship' }, false: { text: 'Not ready to ship', tone: 'dud' }, null: { text: 'No word', tone: 'fine' } };

function checkRows(root, run, matrix, checks) {
  // A run with no verdict has not got to the end, so what it has not recorded yet is not a failure and is not shown as one.
  const notYet = !run.verdict;
  const rows = checks.length
    ? checks.map((check) => {
        const { kind, sentence } = checkWords(check);
        return { label: `Must not break, ${kind}`, badge: { text: sentence, tone: CHECK_TONE[check.status] ?? 'fine' }, text: typeof check.summary === 'string' ? check.summary : Number.isFinite(check.summary) ? String(check.summary) : '' };
      })
    : [{ label: 'Must not break', text: notYet ? 'Not recorded yet.' : 'No check recorded.' }];
  rows.push(
    matrix
      ? {
          label: 'Screen sizes',
          link: !inClaude() && fs.existsSync(stateFile(root, 'shots', matrix.label, 'contact-sheet.html')) ? { href: `shots/${encodeURIComponent(matrix.label)}/contact-sheet.html`, text: 'Open the contact sheet' } : undefined,
          badge: matrix.totals.broken ? { text: 'Broken', tone: 'dud' } : matrix.totals.weak ? { text: 'Weak', tone: 'fine' } : { text: 'Clean', tone: 'ship' },
          text: `Broken ${matrix.totals.broken}, weak ${matrix.totals.weak} across ${plural(matrix.viewports, 'size')} and ${plural(matrix.states, 'state')}. ${plural(matrix.examined, 'element')} looked at. Pictures in .100x/shots/${matrix.label}.`,
        }
      : { label: 'Screen sizes', text: run.matrixSkipped ? `Skipped, ${run.matrixSkipped}` : notYet ? 'Not recorded yet.' : 'Not run.' },
  );
  const review = run.review;
  rows.push(
    review?.status === 'reviewed'
      ? { label: 'Review', text: `${reviewer(review)}. ${reviewCounts(review)}.${review.note ? ` ${review.note}` : ''}` }
      : notYet
        ? { label: 'Review', text: 'Not recorded yet.' }
        : { label: 'Review', badge: { text: unreviewedLabel(run), tone: 'dud', wrap: true }, text: typeof review?.note === 'string' && review.note.trim() ? review.note : 'No reason given.' },
  );
  if (review?.rounds) rows.push({ label: 'Judge rounds', badge: JUDGE_WORD[review.rounds.lastReady], text: roundsDone(review) });
  rows.push({ label: 'Polish passes', text: polishText(root, run) });
  if (run.work) rows.push({ label: 'Work', text: workText(run.work) });
  if (run.ship) rows.push({ label: 'Ship', text: `${run.ship.preview ?? 'no preview deploy'}${run.ship.note ? `. ${run.ship.note}` : ''}` });
  return rows;
}

// The same report as a page to read, next to the markdown. The picture is the copy of the hero that finish leaves in .100x.
export function buildReportHtml(root, saved) {
  const model = reportModel(root, saved);
  const { run } = model;
  if (inClaude()) {
    // Embed the copied PNG so opening the page has no filesystem or network dependency for its picture.
    let hero = null;
    if (run.heroRel === '.100x/hero.png') {
      try {
        const png = readClaudeEvidence(stateFile(root, 'hero.png'), CAPTURE_FILE_LIMIT);
        const skipped = typeof run.matrixSkipped === 'string' && run.matrixSkipped.trim();
        const digest = skipped ? null : claudeHeroDigest(root, path.resolve(root, run.hero), run);
        if (png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && (skipped || (digest && matchesCaptureBytes(png, digest)))) {
          hero = `data:image/png;base64,${png.toString('base64')}`;
        }
      } catch {
        // A removed picture is shown as missing.
      }
    }
    return renderReportHtml(model, { staticReport: true, hero, heroGone: Boolean(run.heroRel) && !hero });
  }
  const heroName = run.heroRel ? path.basename(run.heroRel) : null;
  return renderReportHtml(model, { gallery: pathToFileURL(galleryFile()).href, hero: heroName && fs.existsSync(stateFile(root, heroName)) ? heroName : null, heroGone: Boolean(heroName) && !fs.existsSync(stateFile(root, heroName)) });
}

export function buildReport(root, saved) {
  const scoped = inClaude();
  const text = scoped ? markdownText : (value) => value;
  const { run, matrix, asks, closed, rows, tags, alerts, reasons } = reportModel(root, saved);
  const lines = [`# ${text(run.title ?? 'Untitled')}`, '', text(run.pitch ?? ''), ''];
  // A markdown viewer joins lines that sit next to each other into one paragraph, so every fact is its own paragraph or list item.
  lines.push(`Verdict: ${text(run.verdict ? verdictSay(run.verdict) : 'unknown')}. ${text(run.verdictWhy ?? '')}`.trim(), '');
  if (alerts.length) lines.push(`Look first: ${text(alerts.join('. '))}`, '');
  if (reasons.length) lines.push('Why not ready to ship:', '', ...reasons.map((reason) => `- ${text(reasonText(reason))}`), '');
  lines.push(`The moment: ${text(bare(run.moment) || 'not named')}`);
  lines.push('', scoped ? `Run: ${text(run.runCmd ?? 'unknown')}` : `Run: \`${run.runCmd ?? 'unknown'}\`${run.url ? `, then open ${run.url}` : ''}`);
  if (run.tryFirst?.length) lines.push('', 'Try first:', '', ...run.tryFirst.map((step, i) => `${i + 1}. ${text(step)}`));

  lines.push('', '## Checks', '');
  const checkLines = [];
  checkLines.push(
    matrix
      ? `Screen sizes: ${matrix.totals.broken} broken, ${matrix.totals.weak} weak across ${plural(matrix.viewports, 'size')} and ${plural(matrix.states, 'state')}, ${plural(matrix.examined, 'element')} looked at, pictures in .100x/shots/${matrix.label}`
      : `Screen sizes: ${run.matrixSkipped ? `skipped, ${bare(run.matrixSkipped)}` : 'not run'}`,
  );
  const checks = mustNotBreakList(run);
  if (checks.length === 0) checkLines.push('Must not break: no check recorded');
  for (const check of checks) checkLines.push(checkLine(check));
  if (run.review?.status === 'reviewed') {
    checkLines.push(`Review (${reviewer(run.review)}): ${reviewCounts(run.review)}${run.review.note ? `. ${bare(run.review.note)}` : ''}`);
  } else {
    checkLines.push(unreviewedLine(run));
  }
  if (roundsLine(run.review)) checkLines.push(roundsLine(run.review));
  checkLines.push(`Polish passes: ${polishText(root, run)}`);
  if (workLine(run.work)) checkLines.push(workLine(run.work));
  if (run.ship) checkLines.push(`Ship: ${run.ship.preview ?? 'no preview deploy'}${run.ship.note ? `, ${bare(run.ship.note)}` : ''}`);

  lines.push(...checkLines.map((line) => `- ${text(line)}`));

  // A run with no asks and no decisions on record has no such section, because "0 of 0" reads as missing data.
  if (asks.length) {
    lines.push('', '## Asks', '', `${closed} of ${asks.length} closed.`, '');
    for (const ask of asks) lines.push(`- ${ask.status === 'done' ? 'done' : ask.status === 'dropped' ? 'dropped' : 'OPEN'}. ${text(ask.text)}`);
  }

  if (run.features?.length) {
    lines.push('', '## Features and how to cut them', '', '| Feature | Cut hint |', '|---|---|');
    const quoteCell = scoped ? text : cell;
    for (const feature of run.features) lines.push(`| ${quoteCell(feature.name)} | ${quoteCell(feature.cutHint)} |`);
  }
  if (run.nextAsks?.length) lines.push('', '## Next likely asks', '', ...run.nextAsks.map((ask) => `- ${text(ask)}`));

  if (rows.length) {
    lines.push('', '## Trail', '', `${rows.length} decisions in \`.100x/decisions.tsv\`. Last ${Math.min(10, rows.length)} below.`, '');
    for (const row of rows.slice(-10)) lines.push(`- ${text(row.phase)}. ${text(row.decision)} (${text(row.result)})`);
  }
  if (tags.length) lines.push('', `Stage tags. ${text(tags.join(', '))}`);
  return `${lines.join('\n')}\n`;
}

// The final message is read in a few seconds, so it answers one question at a time, in blocks with a blank line between them: did it ship, what do I do,
// what was checked, where is the rest. A list is one item a line. The pitch stays in the report and the gallery, which keep it for the reader who wants it.
export function chatSummary(entry) {
  const root = claudeRoot() ?? entry.path;
  entry = displayRun(root, entry);
  if (inClaude()) entry = claudeReportEvidence(root, entry);
  const m = entry.matrix;
  const checks = mustNotBreakList(entry);
  const alerts = lookFirst(entry, m, inClaude() ? checkedForAlerts(checks) : checks);
  const { first, more } = shownReasons(reasonsFor(inClaude() ? { ...entry, path: null } : entry));
  const list = (label, items) => (items.length ? [`${label}:`, ...items] : []);
  const blocks = [
    [
      `${entry.title}: ${verdictSay(entry.verdict)}.`,
      ...(entry.verdictWhy ? [entry.verdictWhy] : []),
      ...(alerts.length ? [`Look first: ${alerts.join('. ')}`] : []),
      ...list('Why not ready to ship', [...first.map((reason, i) => `${i + 1}) ${reasonText(reason, SHORT)}`), ...(more ? [`and ${more} more in the report`] : [])]),
    ],
    [
      `The moment: ${bare(entry.moment)}`,
      `Run: ${entry.runCmd}`,
      ...(!inClaude() && entry.url ? [`Open: ${entry.url}`] : []),
      ...list('Try first', (entry.tryFirst ?? []).map(bare).filter(Boolean).map((step, i) => `${i + 1}) ${step}`)),
    ],
    [
      ...checks.map(checkLine),
      entry.review?.status === 'reviewed'
        ? `Review (${entry.review.model}): ${reviewCounts(entry.review)}`
        : unreviewedLine(entry),
      ...(entry.review?.status === 'reviewed' ? judgedBy(entry.review) : []),
      ...roundsChat(entry.review),
      m ? `Screen sizes: ${m.totals.broken} broken, ${m.totals.weak} weak, ${plural(m.viewports, 'size')} and ${plural(m.examined, 'element')} checked` : `Screen sizes: ${entry.matrixSkipped ? `skipped, ${bare(entry.matrixSkipped)}` : 'not run'}`,
      ...(entry.asks.total ? [`Asks: ${entry.asks.closed} of ${entry.asks.total} closed`] : []),
      ...(workLine(entry.work) ? [workLine(entry.work)] : []),
    ],
    [
      `Report: ${fileUrl(path.join(root, '.100x', 'REPORT.html'))}`,
      ...(entry.nextAsks?.length ? [`Next likely asks: ${entry.nextAsks.slice(0, 3).join('; ')}${entry.nextAsks.length > 3 ? `; and ${entry.nextAsks.length - 3} more in the report` : ''}`] : []),
    ],
  ];
  return blocks.filter((block) => block.length).map((block) => block.map(oneLine).join('\n')).join('\n\n');
}
