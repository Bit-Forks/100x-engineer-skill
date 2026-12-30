import fs from 'node:fs';
import path from 'node:path';
import { CAPTURE_FILE_LIMIT } from './claude-capture.mjs';
import { matchesCaptureBytes, readClaudeEvidence } from './claude-evidence.mjs';
import { checkProjectPath, claudeHint, inClaude } from './claude-scope.mjs';
import { clockSpan, clockStatus, fillGate } from './clock.mjs';
import { load } from './config.mjs';
import { checkMustNotBreak, mustNotBreakList, mustNotBreakOutcome } from './must-not-break.mjs';
import { CliError } from './errors.mjs';
import { git, stageTags, tagsForRun, validTagPrefix } from './git.mjs';
import { inspectImage } from './image.mjs';
import { claudeHeroDigest, finalMatrix, hasPassPicture, matrices, passNames, readAsks, readRun, runRows, stateFile, startedAt, targetIsOurs, targetMatchesRun, writeFinished, writeRun } from './project.mjs';
import { damagedSentence, readPending } from './handoff.mjs';
import { checkPrompt, verifyOn } from './prompt.mjs';
import { runId, upsert } from './registry.mjs';
import { runCmdProblem } from './run-command.mjs';
import { checkLedger } from './verify.mjs';
import { claudeFieldProblems, listProblems, validPassCount } from './runfile.mjs';
import { buildReport, buildReportHtml, chatSummary, displayRun, reviewFacts } from './report.mjs';
import { checkTriage, hasClaudeReview, judgeRoom, pointsAtSomething, reviewCall } from './review.mjs';
import { REPO_ROOT } from './paths.mjs';
import { LENSES, closeRound, editedAfterClose, lensFor, nextSlot, pendingEntry, plannedFor, plannedRounds, roundStatus } from './rounds.mjs';
import { lateClock, soloProblems } from './solo-check.mjs';

export const VERDICTS = ['ship', 'fine', 'dud'];
const REVIEW_STATUS = ['reviewed', 'unreviewed'];
const present = (value) => typeof value === 'string' && value.trim().length > 0;
const within = (parent, child) => child === parent || child.startsWith(`${parent}${path.sep}`);

function checkHero(root, run) {
  const { hero, matrixSkipped } = run;
  const errors = [];
  const warnings = [];
  if (!present(hero)) return { errors: ['hero is missing, give the path of a screenshot'], warnings };
  let real;
  let home;
  let digest;
  if (inClaude()) {
    home = root;
    try {
      real = checkProjectPath(path.resolve(root, hero));
    } catch (error) {
      return { errors: [`hero must be a screenshot inside the project. ${error.message}`], warnings };
    }
    const stat = fs.lstatSync(real, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > CAPTURE_FILE_LIMIT) return { errors: [`hero ${hero} is not a readable screenshot`], warnings };
    if (!present(matrixSkipped)) {
      digest = claudeHeroDigest(root, real, run);
      if (!digest) return { errors: [`hero ${hero} needs an intact screenshot from this run. Use a picture captured by \`100x claude shots\`.`], warnings };
    }
  } else {
    try {
      home = fs.realpathSync(root);
      real = fs.realpathSync(path.resolve(root, hero));
    } catch {
      return { errors: [`hero ${hero} does not exist`], warnings };
    }
  }
  if (!within(home, real)) return { errors: [`hero ${hero} is outside the project folder. Copy the screenshot into the project first`], warnings };
  const image = inspectImage(real);
  for (const problem of image.problems) errors.push(`hero ${hero} ${problem}`);
  // Only a PNG the checker can read says whether the page was blank, and 100x shots writes exactly that.
  if (!image.problems.length && image.type !== 'png') errors.push(`hero ${hero} is a ${image.type.toUpperCase()}. A hero is a PNG screenshot, because only a PNG can be checked for a blank page. Pick one from .100x/shots/final, or take it with \`100x shots\``);
  else if (!image.problems.length && image.dominantShare === undefined) errors.push(`hero ${hero} is a PNG this check cannot read (16 bit, interlaced or with a palette), so it cannot tell a blank page from a real one. Use a screenshot \`100x shots\` wrote, from .100x/shots/final`);
  if (!within(path.join(home, '.100x', 'shots'), real)) warnings.push(`hero ${hero} is not one of the 100x shots screenshots. Pick it from the final matrix when you can`);
  return { errors, warnings, digest };
}

function checkMatrix(root, run, matrix, errors, warnings) {
  if (!matrix) {
    if (present(run.matrixSkipped)) warnings.push(`no resolution matrix, skipped because ${run.matrixSkipped.trim()}`);
    else errors.push('no resolution matrix. Run `100x shots <url> --label final --matrix all`. A project with no screen records the reason with `100x run set matrixSkipped "<reason>"`');
    return null;
  }
  if (inClaude() && !matrix.sealed) {
    errors.push(matrix.capture?.checks === false
      ? `the ${matrix.label} matrix skipped page checks. Run \`100x claude shots\` with checks enabled.`
      : `the ${matrix.label} matrix was not written by \`100x claude shots\` for this project and run, or its pictures or seal changed. Capture it again.`);
    return matrix;
  }
  if (!matrix.sealed) errors.push(`the ${matrix.label} matrix was not written by \`100x shots\`, or it was changed after it was, so it does not count. Run \`100x shots <url> --label ${matrix.label} --matrix all\` again. The tool signs what it measures`);
  if (matrix.sealed && targetIsOurs(root, matrix.target, run) && !targetMatchesRun(matrix.target, run)) errors.push(inClaude()
    ? `the ${matrix.label} matrix looked at a different origin from run.url. Record the project's loopback address, then capture that address with \`100x claude shots\`.`
    : `the ${matrix.label} matrix looked at ${matrix.target}, but run.json says the app opens at ${run.url}. The screens have to be of what the owner opens. Run \`100x shots ${run.url} --label ${matrix.label} --matrix all\` against the running app, or correct the address with \`100x run set url\``);
  if (matrix.sealed && !targetIsOurs(root, matrix.target, run)) errors.push(inClaude()
    ? `the ${matrix.label} matrix needs a capture from this project's HTTP server on 127.0.0.1 with an explicit port. Use \`100x claude shots\` with that address.`
    : `the ${matrix.label} matrix looked at ${matrix.target ?? 'no page'}, which is not this project. A screen run has to look at a file inside the project or a page served from this machine. Run \`100x shots <your address> --label ${matrix.label} --matrix all\` on the prototype`);
  if (!inClaude() && matrix.startedAt && Date.parse(matrix.startedAt) < Date.parse(startedAt(root))) errors.push(`the ${matrix.label} matrix ran at ${matrix.startedAt}, before this run started, so it measured other code. Run \`100x shots\` again`);
  if (matrix.totals.broken > 0) {
    if (run.verdict === 'ship') errors.push(`verdict is ship but the ${matrix.label} matrix has ${matrix.totals.broken} broken findings. Fix them, or call the verdict fine`);
    else warnings.push(`the ${matrix.label} matrix still has ${matrix.totals.broken} broken findings`);
  }
  return matrix;
}

// What a fill clock got done: how long it ran, how many rounds were logged, and why it stopped early if it did.
export function workSummary(root, now = new Date()) {
  const status = clockStatus(root, now);
  if (!status.fill) return null;
  const rounds = runRows(root).filter((row) => row.phase === 'round' && Date.parse(row.ts) >= Date.parse(status.setAt)).length;
  const minutes = Math.max(0, Math.min(status.totalMinutes, Math.round((now - Date.parse(status.setAt)) / 60000)));
  return { minutes, rounds, totalMinutes: status.totalMinutes, stoppedEarly: status.stopped?.reason ?? null };
}

// The judge's rounds. Every planned round has to be held, unless the clock has no room for another one. A clean round skips
// the rest of its lens, which nextSlot already knows.
function checkRounds(root, now) {
  const config = load({ cwd: root }).effective;
  const triage = checkTriage(root);
  const result = { errors: [], warnings: [] };
  const edited = editedAfterClose(root);
  if (edited.length) result.warnings.push(`the findings of ${edited.length === 1 ? 'round' : 'rounds'} ${edited.join(', ')} were changed after ${edited.length === 1 ? 'it' : 'they'} closed. The counts are the ones from the close`);
  if (triage.errors.length) return result;
  const status = roundStatus(root, plannedRounds(root, config.review));
  const pending = pendingEntry(root, plannedRounds(root, config.review), triage);
  const entries = pending ? [...status.entries, pending] : status.entries;
  // With grind on, the round about to close can be the green one, or one that asks for another, so the plan is worked out after it.
  const total = plannedFor(entries, config.review);
  const next = nextSlot(entries, total);
  if (next !== null) {
    if (judgeRoom(root, config, now).noRoom) result.warnings.push(`the judge held ${entries.length} of ${total} rounds. The clock had no room for round ${next}`);
    else {
      const step = inClaude() ? 'Complete the next self-review or check the owner’s scope before requesting another Claude subagent review.' : 'Run `100x brief`, start the judge, triage, fix, and ask again';
      result.errors.push(`the judge held ${entries.length} of ${total} rounds. Round ${next} (${LENSES[lensFor(next, total)]}) is next. ${step}`);
    }
  }
  return result;
}

// The owner reads these first, on the report page and in the final message. Real runs wrote 400 characters of numbers and
// file names into them, so the limits are generous and the refusal says how to cut. The numbers belong in the report.
const READABLE = { pitch: 240, verdictWhy: 320, moment: 240 };
const TITLE_MAX = 70;
const STEP_MAX = 200;
const STEPS_MAX = 4;
const SUMMARY_MAX = 400;

export function readableFacts(run) {
  const errors = [];
  const title = String(run.title ?? '').trim().length;
  if (title > TITLE_MAX) errors.push(`title is ${title} characters, ${TITLE_MAX} at most. It is a name: it heads the card and the page, and on a phone it wraps over several lines. Put the rest in the pitch. Cut it with \`100x run set title "<shorter>"\``);
  for (const [key, max] of Object.entries(READABLE)) {
    const length = String(run[key] ?? '').trim().length;
    if (length > max) errors.push(`${key} is ${length} characters, ${max} at most. The owner reads it first, on the report page and in the final message. Say it in one or two plain sentences and keep the numbers for the report. Cut it with \`100x run set ${key} "<shorter>"\``);
  }
  const long = (Array.isArray(run.tryFirst) ? run.tryFirst : []).map((step, index) => [index + 1, String(step).trim().length]).filter(([, length]) => length > STEP_MAX);
  if (long.length) errors.push(`tryFirst step ${long.map(([number, length]) => `${number} (${length} characters)`).join(' and ')} is over ${STEP_MAX}. One action a step, in words a stranger follows. Write the list again with \`100x run set tryFirst '["step one","step two"]'\``);
  for (const check of mustNotBreakList(run)) {
    const length = String(check.summary ?? '').trim().length;
    if (length > SUMMARY_MAX) errors.push(`the must-not-break summary for ${check.kind ?? 'the check'} is ${length} characters, ${SUMMARY_MAX} at most. Keep the numbers and the red run, and leave the story to .100x/must-not-break/${check.kind ?? '<kind>'}.txt. Write it again with \`100x run set mustNotBreak '<json>'\``);
  }
  return errors;
}

const MOCKUP_CLOCK_MAX = 45;
const MOCKUP_SET_WITHIN = 20;
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// A mockup is the idea as running code, in minutes. It skips the judges and the polish by design, so a run that was polished
// has no use for the name. Without this a stuck run could call itself a mockup and keep its moment with nobody having looked.
function checkMockup(root, run, passes) {
  const errors = [];
  if (passes.length || (validPassCount(run.polishPasses) && run.polishPasses > 0)) errors.push(`run.json says mode mockup, but this run has polish passes (${passes.length ? passes.join(', ') : `polishPasses ${run.polishPasses}`}). A mockup has none. A run that was polished is a normal run: take the flag off with \`100x run unset mode\`, and a judge looks at it`);
  const record = path.join(root, 'MOCKUP.md');
  const hasRecord = inClaude() ? fs.lstatSync(record, { throwIfNoEntry: false })?.isFile() : fs.existsSync(record);
  if (!hasRecord) errors.push(inClaude()
    ? 'a mockup records its question, verdict, run command and what is simulated in MOCKUP.md.'
    : 'a mockup writes MOCKUP.md in the project folder: the question, the verdict, the run command, what is fake. The 100x-mockup skill has the list');
  // A mockup sets its short clock in its first minutes. A clock that is long, late or missing belongs to a run that did not start as one.
  const clock = clockSpan(root);
  const late = clock ? Math.round((clock.setAt - Date.parse(startedAt(root))) / 60000) : 0;
  if (!clock) errors.push('a mockup keeps its own short clock, and this run has none. A mockup starts with `100x clock set +15m`');
  else if (clock.minutes > MOCKUP_CLOCK_MAX || late > MOCKUP_SET_WITHIN) errors.push(`a mockup keeps a short clock set when it starts (\`100x clock set +15m\`). This run's clock is ${clock.minutes} minutes and was set ${Math.max(0, late)} minutes after the run began, so the run did not start as a mockup`);
  return errors;
}

const sameAsBuilder = (root, review) => Boolean(review?.model && review.model === load({ cwd: root }).effective.builder?.model);

// run.json counts more polish passes than .100x holds folders for, under shots or loops.
const passCountProblem = (run, passes) => `run.json says ${plural(run.polishPasses, 'polish pass', 'polish passes')} but .100x holds ${passes.length ? `${plural(passes.length, 'pass', 'passes')} (${passes.join(', ')})` : 'none'}. A pass leaves its shots in .100x/shots/pass-N, or its notes or judge in .100x/loops/pass-N. Say what really ran with \`100x run set polishPasses ${passes.length}\`, or run the missing passes`;

const missingRecord = () => inClaude()
  ? '.100x/run.json does not exist. Set the required facts with `100x claude run set`.'
  : '.100x/run.json does not exist. Create it with `100x run set title "<title>"` and the other keys. The list is in ' + path.join(REPO_ROOT, 'skills', '100x', 'references', 'finish.md') + '.';

function checkPolishTags(root, { tagPrefix, polishPasses }, warnings) {
  if (!validPassCount(polishPasses) || !polishPasses) return;
  const tags = stageTags(root);
  const numbers = new Set();
  for (const tag of tagsForRun(tags, tagPrefix)) {
    const number = /^polish-([1-9]\d*)$/.exec(tag.split('/').at(-1))?.[1];
    if (number && Number(number) <= polishPasses) numbers.add(number);
  }
  if (numbers.size === polishPasses) return;
  const ambiguous = tagPrefix === undefined ? tags.some((tag) => /^100x\/[^/]+\/polish-[1-9]\d*$/.test(tag)) : !validTagPrefix(tagPrefix);
  const note = ambiguous ? '. The prefix of this run is unknown. To count its named tags, record it with `100x run set tagPrefix 100x/<run>`' : '';
  warnings.push(`run.json says ${polishPasses} polish passes but git has ${numbers.size} polish tags${note}`);
}

function checkPassCount(root, run, errors) {
  if (!validPassCount(run.polishPasses)) errors.push('polishPasses must be a whole number from zero up. Record it with `100x run set polishPasses <n>`');
  const passes = passNames(root);
  if (validPassCount(run.polishPasses) && run.polishPasses > passes.length) errors.push(passCountProblem(run, passes));
  return passes;
}

function checkPictures(root, run, passes, errors, stage) {
  // Always check the passes on disk. A sparse sequence may hide an earlier missing pass.
  // Even an enormous claim can require at most one more lookup than there are folders to prove it wrong.
  const required = new Set(passes);
  if (validPassCount(run.polishPasses)) {
    const limit = Math.min(run.polishPasses, passes.length + 1);
    for (let n = 1; n <= limit; n += 1) required.add(`pass-${n}`);
  }
  for (const name of required) {
    if (hasPassPicture(root, name, run)) continue;
    const problem = !stage && fs.existsSync(stateFile(root, 'loops', name)) ? 'a loop folder and no pictures' : 'no pictures';
    errors.push(`polish ${name} has ${problem}. A project with a screen shoots each pass, \`100x shots <url> --label ${name}\`. A project with no screen records why with \`100x run set matrixSkipped "<reason>"\``);
  }
}

function checkProperties(root, run, errors, warnings, stage = false) {
  const mockup = run.mode === 'mockup';
  const verifying = !mockup && verifyOn(root);
  const required = mustNotBreakList(run).some((check) => check.kind === 'properties') ? 'properties' : verifying ? 'any' : false;
  const ledger = checkLedger(root, { required, verifying, stage });
  if (!verifying && !mockup) warnings.push(inClaude()
    ? 'verify. property checks are switched off for this project (verify.enabled false).'
    : 'verify. property checks are switched off (verify.enabled false), so nothing was verified and the report must say so');
  errors.push(...ledger.errors.map((error) => `verify. ${error}`));
  warnings.push(...ledger.warnings.map((warning) => `verify. ${warning}`));
}

// What the end of a stage asks before the run goes on, because it is cheap to fix there and the finish asks it again three stages later, after
// the review. One stage today. Must-not-break is where the properties are extracted, right after the last polish pass was shot, so it asks
// for the ledger as the finish reads it, with code that has no rule as an error (a property or a waiver is one command away there), and for
// the pictures of every polish pass, so a missing one costs a `100x shots` and not another judge round.
export const STAGE_GATES = ['must-not-break'];

function validationResult(errors, warnings, run) {
  if (!inClaude()) return { errors, warnings, run };
  return { errors: errors.map(claudeHint), warnings: warnings.map(claudeHint), run };
}

export function checkStage(root, stage) {
  if (!STAGE_GATES.includes(stage)) {
    const command = inClaude() ? '100x claude' : '100x';
    throw new CliError(`--stage takes ${STAGE_GATES.join(', ')}, the stage a --check stops at, as in \`${command} finish --check --stage ${STAGE_GATES[0]}\``);
  }
  const errors = [];
  const warnings = [];
  const run = readRun(root);
  if (!run) return validationResult([missingRecord()], warnings, null);
  checkProperties(root, run, errors, warnings, true);
  const passes = checkPassCount(root, run, errors);
  if (!present(run.matrixSkipped)) checkPictures(root, run, passes, errors, true);
  checkPolishTags(root, run, warnings);
  return validationResult(errors, warnings, run);
}

export function validateRun(root, { now = new Date() } = {}) {
  const scoped = inClaude();
  const errors = [];
  const warnings = [];
  // A pending handoff is unfinished work: the fresh session has to resume it before anything closes the run.
  const handoff = readPending(root);
  if (handoff.state === 'pending') errors.push(scoped ? 'A handoff is pending. Ask the owner to resolve the project handoff before finishing.' : 'A handoff is pending. Resume it in a fresh session first (`100x handoff resume`).');
  else if (handoff.state === 'damaged') errors.push(`A handoff is pending. ${damagedSentence(root, handoff.reason)}`);
  const gate = fillGate(root, now);
  if (!gate.ok) errors.push(gate.message);
  const work = workSummary(root, now);
  if (work?.stoppedEarly) warnings.push(`the fill clock was stopped early. ${work.stoppedEarly}`);
  else if (work && work.rounds < Math.floor(work.minutes / 120)) warnings.push(scoped
    ? `${work.minutes} minutes of work with ${work.rounds} judged rounds logged. Check the build and polish decisions for evidence of the work.`
    : `${work.minutes} minutes of work but only ${work.rounds} rounds logged. Log each round with \`100x log round "<lens>" "<what changed or why nothing>" "<evidence>"\``);
  const run = readRun(root);
  if (!run) return validationResult([...errors, missingRecord()], warnings, null);
  // The lists below are walked by the report and the page, so a list that holds the wrong thing is named before anything else is read.
  const shape = listProblems(run);
  if (shape.length) return validationResult([...errors, ...shape], warnings, null);
  const need = (ok, message) => ok || errors.push(message);

  need(present(run.title), 'title is missing');
  need(present(run.pitch), 'pitch is missing, write one sentence');
  need(VERDICTS.includes(run.verdict), `verdict must be one of ${VERDICTS.join(', ')}`);
  need(present(run.verdictWhy), 'verdictWhy is missing, write one sentence with the evidence');
  need(present(run.moment), 'moment is missing, name the signature moment');
  need(present(run.runCmd), 'runCmd is missing');
  const fieldProblems = scoped ? claudeFieldProblems(run) : {};
  errors.push(...Object.values(fieldProblems));
  const unrunnable = present(run.runCmd) && !fieldProblems.runCmd ? runCmdProblem(root, run.runCmd) : null;
  if (unrunnable) {
    const why = scoped ? 'The recorded command has to work from the project folder.' : 'The report page runs it in the project folder, so it has to start the prototype from there.';
    errors.push(`runCmd (${run.runCmd}) ${unrunnable}. ${why} Fix the command with \`100x run set runCmd "<command>"\`, or add what it needs`);
  }
  // The report page and the final message hand this to the owner, who does not have your free port. A cold start wrote `PORT=$(100x port) npm start`.
  if (/(^|[\s;&|(`])100x\s/.test(run.runCmd ?? '')) {
    const hint = 'runCmd runs 100x. Write the project\'s own start command, the one the owner types in the project folder, for example `100x run set runCmd "npm start"`, and the address it opens at by default with `100x run set url http://localhost:4173`.';
    errors.push(scoped ? 'Record the project’s own local start instruction, without starting 100x or selecting a port dynamically.' : `${hint} The report page sets the port itself`);
  }
  need(Array.isArray(run.tryFirst) && run.tryFirst.filter(present).length >= 2, 'tryFirst needs at least 2 short steps');
  const stepCount = Array.isArray(run.tryFirst) ? run.tryFirst.filter(present).length : 0;
  need(stepCount <= STEPS_MAX, `tryFirst has ${stepCount} steps, ${STEPS_MAX} at most. The owner reads them on one screen. Keep the steps that reach the moment fastest`);
  errors.push(...readableFacts(run));
  const passes = checkPassCount(root, run, errors);
  need(run.review && REVIEW_STATUS.includes(run.review.status), 'review.status must be reviewed or unreviewed');
  const mockup = run.mode === 'mockup';
  // A solo run is judged by the model that built it, in writing, and starts no other model. Its own checks come first.
  const solo = run.mode === 'solo';
  const nativeReviewed = scoped && !solo && run.review?.status === 'reviewed' && hasClaudeReview(root);
  if (solo) errors.push(...soloProblems(root, run));
  if (mockup) errors.push(...checkMockup(root, run, passes));
  else {
    // The pipeline's promise is a number of judged polish passes. A run that did fewer is not the run the verdict describes.
    const { polish } = load({ cwd: root }).effective;
    const floor = run.verdict === 'dud' ? polish.dudPasses : polish.passes;
    if (passes.length < floor) {
      const left = `${passes.length ? plural(passes.length, 'polish pass', 'polish passes') : 'no polish passes'} behind`;
      // At 80 percent of the clock the unattended rules hand the run to wrap up, so the passes that did not fit are not a refusal. The report says how many ran.
      const clock = clockStatus(root, now);
      if (['running', 'passed'].includes(clock.state) && clock.usedPercent >= 80) warnings.push(`this run left ${left} and a run takes ${floor}, but ${clock.usedPercent} percent of the clock was used, so wrap up took over. The report says ${passes.length} of ${floor}`);
      else errors.push(`this run left ${left} and ${run.verdict === 'dud' ? `a run that needs work takes ${floor} (\`polish.dudPasses\`)` : `a run takes ${floor} (\`polish.passes\`)`}. Run the missing ${plural(floor - passes.length, 'pass', 'passes')}${polish.judge && (!scoped || nativeReviewed || solo) ? ', each with its judge' : ''} (stage 4). A run on a clock may finish with fewer once 80 percent of the clock is used. When the owner asked for fewer, \`100x config set polish.passes <n> --local\` says so, and the report shows it`);
    }
  }
  if (run.review?.status === 'unreviewed') {
    need(present(run.review.note), 'an unreviewed run needs review.note with the reason');
    // A dud variant ends with no review, as the variants guide says, and that holds in a solo run too.
    const owesRound = solo && run.verdict !== 'dud';
    if (owesRound) {
      const { noRoom } = judgeRoom(root, load({ cwd: root }).effective, now);
      if (!noRoom) errors.push(scoped
        ? 'review.status is unreviewed. A solo run owes a documented self-review unless its original clock left no room.'
        : 'review.status is unreviewed, but a solo run judges itself, so no judge can fail to start. Run stage 6 yourself: `100x brief`, `100x review-call`, and the round procedure in `100x ref solo`. UNREVIEWED is for a clock with no room for a round, and the note says so');
      else if (lateClock(root)) errors.push(scoped
        ? 'review.status is unreviewed. The clock was started too far from the beginning of the run to excuse the missing self-review.'
        : `review.status is unreviewed, but ${lateClock(root)}`);
    } else if (!scoped && !solo && !mockup) {
      // The standalone workflow tries a configured judge before recording an unreviewed run.
      let call = { enabled: false };
      try {
        call = reviewCall(root, load({ cwd: root }).effective, { now });
      } catch (error) {
        if (!(error instanceof CliError)) throw error;
      }
      const tried = runRows(root).some((row) => row.phase === 'review');
      if (call.enabled && call.configured && !tried && !call.noRoom) errors.push(`review.status is unreviewed, but a judge is set up (via ${call.via}) and no review attempt is logged. Run stage 6: \`100x review-call\`, start the judge, log it. UNREVIEWED is for a judge that failed to start, with the failure in the note. Nothing limits how many agents you may start for the judge.`);
    }
  }
  if (run.review?.status === 'reviewed') {
    need(present(run.review.model), 'a reviewed run needs review.model');
    need(runRows(root).some((row) => row.phase === 'review'), 'a reviewed run has no review row in the decision log. Log the judge start with `100x log review "<what the judge looks at>" "<why>" "<where it runs>"`, as stage 6 says');
    if (scoped && !solo && !nativeReviewed) errors.push('There is no current Claude subagent review evidence. Record review.status as unreviewed and give the reason in review.note.');
    if (scoped && solo && !hasClaudeReview(root)) errors.push('A Solo verdict needs a current self-review with its own brief, findings and triage.');
    else {
      if (!scoped && !solo && sameAsBuilder(root, run.review)) warnings.push(`the judge (${run.review.model}) is the same model as the builder in your settings, so it shares the builder's blind spots. The report and the final message say so`);
      for (const error of checkTriage(root).errors) errors.push(`review. ${error}`);
      const rounds = checkRounds(root, now);
      errors.push(...rounds.errors.map((error) => `review. ${error}`));
      warnings.push(...rounds.warnings);
    }
  }

  // Each fill round (a round row) is judged, and so is each polish pass (a pass-N folder under shots or loops) when polish.judge is on or a judge was asked. It needs its ask,
  // the judge's findings and the builder's answers, or one model grades its own work and drifts.
  const captures = scoped && !present(run.matrixSkipped) ? matrices(root) : undefined;
  const matrix = scoped && present(run.matrixSkipped) ? null : finalMatrix(root, captures);
  {
    const config = load({ cwd: root }).effective;
    const judging = solo || (scoped ? nativeReviewed : config.review.enabled);
    if (scoped ? !present(run.matrixSkipped) : judging && matrix) checkPictures(root, run, passes, errors, false);
    if (judging) {
      const rounds = runRows(root).filter((row) => row.phase === 'round').length;
      const judged = passes.filter((name) => solo || config.polish.judge || fs.existsSync(stateFile(root, 'loops', name, 'ask.md')) || fs.existsSync(stateFile(root, 'loops', name, 'judge.md')));
      const loops = [...judged, ...Array.from({ length: rounds }, (_, i) => `round-${i + 1}`)];
      for (const name of loops) {
        const files = ['ask.md', 'judge.md', 'answers.md'].map((file) => stateFile(root, 'loops', name, file));
        if (!files.every((file) => fs.existsSync(file) && fs.statSync(file).size > 0)) {
          if (scoped) errors.push(`loop ${name} needs a written ask, ${solo ? 'a self-review with its own checks' : 'findings from the requested Claude subagent review'}, and answers, in .100x/loops/${name}/.`);
          else errors.push(solo
            ? `loop ${name} has no challenge. Write .100x/loops/${name}/ask.md, run \`100x review-call --loop ${name}\` for the steps, write judge.md in another chair, then answer every finding in answers.md.`
            : `loop ${name} has no judge. Write .100x/loops/${name}/ask.md, start the judge with \`100x review-call --loop ${name}\`, answer every finding in answers.md. A loop the builder grades itself does not count.`);
        } else {
          const judged = fs.readFileSync(files[1], 'utf8');
          if (!/^Judged by:/im.test(judged) || !/^Drifting: (yes|no)$/im.test(judged) || !/^Better: (yes|no)$/im.test(judged)) {
            errors.push(`loop ${name} judge.md does not show how it judged. It must start with a "Judged by:" line (looking, running, numbers or words) and end with the Drifting and Better lines. A judge that only read the builder's notes does not count.`);
          } else if (/^Better: no$/im.test(judged) || /^Drifting: yes$/im.test(judged)) {
            // Polish has no gate but its judge, so finish says what the judge said and leaves the call to the owner.
            warnings.push(`loop ${name}: its judge ended ${/^Better: no$/im.test(judged) ? 'Better: no' : 'Drifting: yes'}. Finish does not refuse on that. Read .100x/loops/${name}/judge.md before you ship.`);
          }
        }
      }
    }
  }

  const hero = checkHero(root, run);
  errors.push(...hero.errors);
  warnings.push(...hero.warnings);

  // A mockup needs no must-not-break check, because only its moment has to work. One that is recorded is still checked.
  if (!(mockup && mustNotBreakList(run).length === 0)) errors.push(...checkMustNotBreak(root, run, { after: scoped ? 0 : Date.parse(startedAt(root)), captures }).errors);

  // The ledger travels with the branch. A property whose covered code changed after its last sync, or whose last run failed, is a claim nobody backs.
  checkProperties(root, run, errors, warnings);

  const { found, asks } = readAsks(root);
  if (!found || asks.length === 0) errors.push('project.md has no "## Asks" ledger. List every ask as "- [ ] text" and close each one.');
  const unfinished = checkPrompt(root).problems.filter((problem) => problem.section !== 'Asks' || (found && asks.length > 0));
  if (unfinished.length) errors.push(scoped ? 'The prompt in .100x/project.md is incomplete.' : 'The prompt in project.md is not finished. references/prompt.md in the skill says how to write it.', ...unfinished.map((problem) => problem.message));
  const open = asks.filter((ask) => ask.status === 'open');
  if (open.length) errors.push(`${open.length} of ${asks.length} asks are still open. ${open.map((ask) => `"${ask.text.slice(0, 48)}"`).join('; ')}`);
  for (const ask of asks.filter((a) => a.status === 'dropped' && !/dropped:/i.test(a.text))) errors.push(`ask "${ask.text.slice(0, 48)}" is dropped without a reason. Write "(dropped: reason)".`);
  for (const ask of asks.filter((a) => a.status === 'done')) {
    const at = ask.text.search(/evidence:/i);
    if (at < 0) errors.push(`ask "${ask.text.slice(0, 48)}" is closed without evidence. Write "(evidence: where to look)".`);
    else if (!pointsAtSomething(ask.text.slice(at + 'evidence:'.length))) errors.push(`ask "${ask.text.slice(0, 48)}" has evidence that points at nothing a reader can check. Name a commit, a file, a command in backticks or a number, for example "(evidence: shots/final, 0 broken)".`);
  }

  checkMatrix(root, run, matrix, errors, warnings);
  if (run.verdict === 'ship' && mustNotBreakOutcome(run) === 'fail') errors.push('verdict is ship but a must-not-break check fails. Fix it, or call the verdict fine');
  if (run.features?.some((feature) => !present(feature.cutHint))) warnings.push('some features have no cutHint');
  if (run.verdict === 'dud') warnings.push('verdict is needs work, the report says what failed and the one change most likely to fix it');

  if (git(root, ['rev-parse', '--git-dir'])) {
    const dirty = git(root, ['status', '--porcelain']);
    if (dirty) {
      const count = dirty.split('\n').length;
      const note = `${count} file${count === 1 ? ' has' : 's have'} uncommitted changes.`;
      warnings.push(scoped ? note : `${note} Commit before finish so the run can be rebuilt`);
    }
    checkPolishTags(root, run, warnings);
  }
  return { ...validationResult(errors, warnings, run), matrix, heroDigest: hero.digest };
}

export function finishRun(root) {
  const scoped = inClaude();
  const { errors, warnings, run, matrix: validatedMatrix, heroDigest } = validateRun(root);
  if (errors.length) throw new CliError(`Cannot finish. ${errors.length} problem${errors.length === 1 ? '' : 's'}.\n${errors.map((e) => `- ${e}`).join('\n')}`);
  const scopedHero = scoped ? checkProjectPath(path.resolve(root, run.hero)) : null;
  const picture = scoped ? readClaudeEvidence(scopedHero, CAPTURE_FILE_LIMIT) : null;
  if (heroDigest && !matchesCaptureBytes(picture, heroDigest)) throw new CliError('The hero capture changed during finish. Choose a current screenshot and finish again.');
  // A second finish rewrites the run, so the old marker goes before anything is written. If this finish then stops partway, the run reads as
  // not finished, and `finish --show` cannot pair the new run.json with the reports of the first finish.
  fs.rmSync(stateFile(root, 'finished.json'), { force: true });
  if (run.review?.status === 'reviewed') closeRound(root, plannedRounds(root, load({ cwd: root }).effective.review), checkTriage(root));
  const heroSource = scopedHero ?? fs.realpathSync(path.resolve(root, run.hero));
  const heroRel = scoped ? 'hero.png' : `hero${path.extname(heroSource) || '.png'}`;
  const heroCopy = stateFile(root, heroRel);
  if (!fs.existsSync(heroCopy) || fs.realpathSync(heroCopy) !== heroSource) {
    if (scoped) fs.writeFileSync(checkProjectPath(heroCopy), picture);
    else fs.copyFileSync(heroSource, heroCopy);
  }
  const started = startedAt(root);
  const matrix = scoped ? validatedMatrix : finalMatrix(root);
  const { asks } = readAsks(root);
  const solo = run.mode === 'solo';
  let review = run.review;
  if (scoped) review = displayRun(root, run).review;
  else if (review.status === 'reviewed') review = { ...reviewFacts(root, review), ...(solo || sameAsBuilder(root, review) ? { sameAsBuilder: true } : {}), ...(solo ? { solo: true } : {}) };
  const finishedAt = new Date().toISOString();
  const entry = {
    ...run,
    mustNotBreak: mustNotBreakList(run),
    review,
    id: runId(root, started),
    path: root,
    heroRel: `.100x/${heroRel}`,
    startedAt: started,
    finishedAt,
    matrix: matrix && { label: matrix.label, matrix: matrix.matrix, totals: matrix.totals, viewports: matrix.viewports, states: matrix.states, examined: matrix.examined },
    asks: { total: asks.length, closed: asks.filter((a) => a.status !== 'open').length, dropped: asks.filter((a) => a.status === 'dropped').length },
    decisions: runRows(root).length,
    tags: tagsForRun(stageTags(root), run.tagPrefix),
    work: workSummary(root),
  };
  writeRun(root, entry);
  fs.writeFileSync(stateFile(root, 'REPORT.md'), buildReport(root, entry));
  fs.writeFileSync(stateFile(root, 'REPORT.html'), buildReportHtml(root, entry));
  if (!scoped) upsert(entry);
  // The marker goes last: a finish that failed partway leaves no marker, so `finish --show` cannot point at a report that was never written.
  writeFinished(root, { runId: entry.id, finishedAt, verdict: entry.verdict });
  const reminders = [];
  if (!scoped) {
    try {
      const watchdog = JSON.parse(fs.readFileSync(stateFile(root, 'watchdog.json'), 'utf8'));
      reminders.push(`A watchdog is armed${watchdog.scheduledTaskId ? ` as ${watchdog.scheduledTaskId}` : ''}. Delete that scheduled task with your app's own tool, then run \`100x watchdog clear\`.`);
    } catch {
      if (fs.existsSync(stateFile(root, 'watchdog.json'))) reminders.push('A watchdog record is in .100x/watchdog.json. Delete its scheduled task, then run `100x watchdog clear`.');
    }
  }
  return { entry, warnings, reminders, summary: chatSummary(entry) };
}
