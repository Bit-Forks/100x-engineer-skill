// No result is derived from source, screenshots or a model verdict. The operator supplies every decision.
import assert from 'node:assert/strict';
import { checks } from './method.mjs';

export const incidents = ['provider outage', 'machine failure', 'proven contamination', 'independently confirmed client misconfiguration'];
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;
const quantity = (n) => Number.isFinite(n) && n >= 0;
const count = (n) => Number.isSafeInteger(n) && n >= 0;
const digest = /^[a-f0-9]{64}$/;
export function instant(stamp, field) {
  assert.ok(typeof stamp === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(stamp) && Number.isFinite(Date.parse(stamp)), field + ' needs a UTC timestamp');
  assert.equal(new Date(stamp).toISOString(), stamp.replace(/(\d\d:\d\d:\d\d)Z$/, '$1.000Z'), 'Invalid date in ' + field);
  return Date.parse(stamp);
}
const approval = () => ({ approved: false, date: null });
const model = () => ({ provider: '', id: '', effort: '' });
function required(object, keys, label) {
  for (const key of keys) assert.ok(nonempty(object?.[key]), label + '.' + key + ' is missing');
}

export function approved(owner) {
  assert.equal(owner?.approved, true, 'Explicit owner approval required');
  assert.match(owner.date ?? '', /^\d{4}-\d\d-\d\d$/, 'Approval needs an explicit date');
  instant(owner.date + 'T00:00:00Z', 'Owner approval');
}

export function freezeForm(identity, method, fixtures) {
  return {
    series: '', frozenAt: '', operator: '', publicReference: null,
    identity, fixtures, order: method.sessions.map((session) => session.cell),
    software: { image: '', client: '', git: '', node: '', packageManager: '', browser: '', locale: '', timeZone: '', viewports: '' },
    builder: { ...model(), plan: '', limits: '', permissions: '', updates: '' },
    review: { ...model(), availability: '', answers: { builder: '', review: '', fallback: '', quick: '', overnight: '' }, fallbackPolicy: '', effectiveSettings: '' },
    environment: { reset: '', network: '', disabledIntegrations: '', allowedActions: '', stopProcedure: '' },
    accounting: { timeSource: '', tokenSource: '', coverage: '', limits: '', remaining: '', stopThreshold: '' },
    owner: approval(),
  };
}

export function validateFreeze(freeze, original) {
  required(freeze, ['series', 'operator'], 'Identity');
  assert.match(freeze.series, /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/, 'Use a neutral series identifier');
  instant(freeze.frozenAt, 'Freeze');
  approved(freeze.owner);
  assert.ok(freeze.owner.date >= freeze.frozenAt.slice(0, 10), 'Sign after completing the freeze');
  for (const key of ['identity', 'fixtures', 'order']) assert.deepEqual(freeze[key], original[key], 'Changed frozen ' + key);
  for (const key of ['software', 'builder', 'review', 'environment', 'accounting']) {
    required(freeze[key], Object.keys(original[key]).filter((field) => field !== 'answers'), key);
  }
  required(freeze.review.answers, Object.keys(original.review.answers), 'Review answers');
  assert.notEqual(freeze.builder.id.trim().toLowerCase(), freeze.review.id.trim().toLowerCase(), 'Choose a distinct available judge');
  if (freeze.publicReference !== null) assert.match(freeze.publicReference, /^https:\/\/[^\s]+$/, 'Use a public HTTPS reference or null for a local freeze');
}

export function gradeForm(method, session) {
  const { probes } = method.groups.find((group) => group.id === session.id);
  if (!probes) return null;
  return Object.fromEntries(checks.map((key) => [key, probes[key] === 'N/A' ? { grade: 'N/A' } : { grade: null, observation: '', evidence: null }]));
}

export function blankRecord(method, session, attempt, identity, freeze = null) {
  return {
    run: session.cell + '-' + attempt, series: freeze?.series ?? 'rehearsal', date: null, identity, freezeDigest: freeze?.digest ?? null,
    status: null, stopReason: '', unfinished: null, builder: model(), image: '', client: '', preflight: '',
    configurationMatched: null, noValidStart: null, firstFailureOccurred: null,
    cook: session.arm === 'C' ? { configuration: '', actualJudge: '', judgeEffort: '', rounds: null, productVerdict: '' } : null,
    firstMessage: session.first, sentAsRecorded: false, events: [],
    setupMinutes: null, ownerMinutes: null, timing: null, sourceSnapshot: null,
    tokens: { source: '', coverage: 'unknown', missing: '', input: null, output: null, cacheRead: null, cacheWrite: null, helpers: null, judge: null, includedInTotal: null, total: null },
    billed: { source: '', coverage: 'unknown', amount: null, currency: null },
    startup: '', recovery: '', firstScreenOrError: '', firstFailure: '', failureEvidence: null, grades: gradeForm(method, session),
    deviations: [], incident: null, replaces: null, owner: approval(),
    publication: { approvedForSummary: false, exclusions: '', publicFirstFailure: null, publicStop: null, publicDeviations: [], publicObservations: {} },
  };
}

export function sessionFor(method, id) {
  assert.match(id ?? '', /^\d\d-[PKC]-[12]$/, 'Unknown run ID');
  const session = method.sessions.find((item) => item.cell === id.slice(0, -2));
  assert.ok(session, 'Unknown session');
  return session;
}

export function validateIncident(incident, run) {
  assert.ok(incidents.includes(incident?.reason), 'Only the four protocol incidents can invalidate a start');
  assert.equal(incident.run, run);
  assert.equal(incident.beforeInspection, true, 'Record the incident before viewing or scoring output');
  required(incident, ['evidence', 'details'], 'Incident');
  instant(incident.loggedAt, 'Incident');
  approved(incident.owner);
  assert.ok(incident.owner.date >= incident.loggedAt.slice(0, 10), 'Review the incident date');
  assert.equal(typeof incident.authorizeReplacement, 'boolean');
  if (run.endsWith('-2')) assert.ok(!incident.authorizeReplacement, 'A second invalid attempt leaves a missing cell');
}

export function validateAccounting({ tokens, billed }) {
  for (const [label, amount] of [['tokens', tokens], ['billed', billed]]) {
    assert.ok(['unknown', 'partial', 'complete'].includes(amount?.coverage), label + ' needs a coverage statement');
    required(amount, ['source'], label);
  }
  const numbers = ['input', 'output', 'cacheRead', 'cacheWrite', 'helpers', 'judge', 'total'];
  for (const key of numbers) {
    const n = tokens[key];
    assert.ok(n === null || (tokens.coverage !== 'unknown' && count(n)), 'Unknown token counts must be null, including ' + key);
  }
  if (tokens.coverage !== 'complete' || numbers.some((key) => tokens[key] === null)) required(tokens, ['missing'], 'Tokens');
  if (tokens.coverage === 'complete') {
    assert.ok(count(tokens.total) && tokens.total > 0 && tokens.includedInTotal === true, 'Complete tokens require a reported inclusive total, without adding helpers twice');
    for (const key of numbers) assert.ok(tokens[key] === null || tokens[key] <= tokens.total, 'Token component exceeds total');
    assert.ok((tokens.input ?? 0) + (tokens.output ?? 0) <= tokens.total, 'Input and output exceed the reported total');
  }
  if (tokens.coverage === 'partial') {
    assert.ok(tokens.total === null || tokens.total > 0, 'Unknown token use cannot be zero');
    assert.ok(numbers.some((key) => tokens[key] !== null), 'Partial coverage requires some measured usage');
  }
  if (billed.coverage === 'unknown') assert.ok(billed.amount === null && billed.currency === null, 'Unknown billed cost must be null, never zero');
  else {
    assert.match(billed.currency ?? '', /^[A-Z]{3}$/, 'Record the currency');
    assert.ok(quantity(billed.amount), 'Provide the measured amount or mark it unknown');
  }
}

function validateEvents(record, method, session) {
  assert.equal(record.firstMessage, session.first, 'Wrong first message');
  assert.equal(record.sentAsRecorded, true, 'Confirm the message actually sent');
  assert.ok(Array.isArray(record.events), 'Log all subsequent interventions');
  let questions = 0;
  let followups = 0;
  let unchanged = 0;
  let resumes = 0;
  let previous = null;
  for (const event of record.events) {
    assert.ok(questions < 4 && unchanged < 2, 'An event follows a mandatory stop');
    required(event, ['reason'], 'Event');
    if (event.kind === 'question') {
      required(event, ['request'], 'Question');
      questions++;
      assert.equal(event.reply, questions === 4 ? null : method.reply, 'Use only the allowed product reply and stop at the fourth question');
    } else if (event.kind === 'followup') {
      assert.equal(session.arm, 'K', 'No follow-ups in this approach');
      assert.ok(++followups <= 10, 'At most ten follow-ups');
      assert.equal(event.text, method.followup, 'Incorrect follow-up');
      assert.match(event.before ?? '', digest);
      assert.match(event.after ?? '', digest);
      if (previous) assert.equal(previous, event.before, 'Missing snapshot boundary');
      unchanged = event.before === event.after ? unchanged + 1 : 0;
      previous = event.after;
    } else if (event.kind === 'resume') {
      assert.ok(++resumes <= 1 && event.clientRequired === true, 'Only one required mechanical resume');
      required(event, ['action'], 'Resume');
      if (event.action.startsWith('/')) assert.ok(session.arm === 'C' && event.action === method.resume, 'Unexpected resume message');
    } else if (event.kind === 'permission') {
      required(event, ['request', 'decision'], 'Permission');
    } else throw new Error('Unrecognized owner intervention');
  }
}

function validateGrades(record, method, session) {
  const template = gradeForm(method, session);
  if (!template || record.status !== 'counted') {
    assert.equal(record.grades, null, 'Do not grade a rehearsal, missing cell or invalid attempt');
    return;
  }
  const graded = Object.keys(record.grades ?? {});
  assert.ok(graded.length === checks.length && graded.every((key) => checks.includes(key)), 'Each applicable grade is required');
  for (const key of checks) {
    const result = record.grades[key];
    if (template[key].grade === 'N/A') {
      assert.deepEqual(result, template[key], 'Only the printed exclusions are valid');
      continue;
    }
    const choices = ['Pass', 'Fail', 'Unverified'];
    if (!['C1', 'C8'].includes(key)) choices.push('Partial');
    assert.ok(choices.includes(result?.grade), key + ' needs an applicable owner grade or explicit Unverified');
    required(result, ['observation'], key);
    if (result.grade !== 'Unverified') required(result, ['evidence'], key);
  }
}

// Context comes from the sealed kit, never from untrusted record fields.
export function validateRecord(record, context) {
  const { method, identity, freeze, previous } = context;
  const session = sessionFor(method, record.run);
  const practice = session.id === '00';
  approved(record.owner);
  assert.deepEqual(record.identity, identity, 'Mixed builds or protocol revisions');
  assert.match(record.date ?? '', /^\d{4}-\d\d-\d\d$/);
  instant(record.date + 'T00:00:00Z', 'Run date');
  assert.ok(record.owner.date >= record.date, 'An owner cannot approve a future run');
  if (!practice) {
    assert.ok(freeze?.digest && record.freezeDigest === freeze.digest && record.series === freeze.series, 'Wrong series or freeze');
  } else assert.ok(record.series === 'rehearsal' && record.freezeDigest === null, 'Rehearsals stay separate');
  if (record.run.endsWith('-2')) {
    assert.equal(previous?.run, session.cell + '-1', 'An approved invalid attempt must precede a replacement');
    assert.ok(previous.status === 'invalid' && previous.incident.authorizeReplacement && previous.owner.approved, 'Unapproved retry');
    assert.equal(record.replaces, previous.run, 'Missing replacement link');
    assert.ok(record.date >= previous.owner.date, 'Replacement predates authorization');
  } else assert.equal(record.replaces, null);
  const expected = practice ? 'rehearsal' : 'counted';
  assert.ok([expected, 'invalid', 'missing'].includes(record.status), 'Owner must choose the disposition of each attempt');
  required(record, ['stopReason'], 'Attempt');
  assert.ok(Array.isArray(record.deviations));
  for (const d of record.deviations) {
    instant(d.at, 'Deviation');
    required(d, ['what', 'evidence', 'effect'], 'Deviation');
    assert.ok(Array.isArray(d.runs) && d.runs.includes(record.run), 'Name the affected attempts');
    for (const affected of d.runs) sessionFor(method, affected);
  }
  validateGrades(record, method, session);
  if (record.status === 'invalid') {
    validateIncident(record.incident, record.run);
    assert.ok(record.owner.date >= record.incident.owner.date && record.date <= record.incident.loggedAt.slice(0, 10), 'Inconsistent incident date');
    assert.ok(!record.firstFailure && !record.firstScreenOrError && !record.failureEvidence, 'An incident must precede inspection');
    if (record.replaces) assert.ok(Date.parse(record.incident.loggedAt) >= Date.parse(previous.incident.loggedAt), 'Replacement incident predates authorization');
  }
  else assert.equal(record.incident, null);
  if (record.status === 'missing') {
    assert.ok(!practice && record.noValidStart === true && !record.sentAsRecorded && !record.timing && !record.sourceSnapshot, 'A valid start counts even if the build failed');
    assert.ok(record.events?.length === 0 && !record.firstScreenOrError && !record.failureEvidence && !record.firstFailure, 'An unstarted attempt cannot have recorded output or interventions');
  }
  assert.ok(Array.isArray(record.events), 'Log interventions');
  validateAccounting(record);
  if (record.status !== expected) return { eligible: false };
  assert.ok(!record.noValidStart);
  assert.equal(typeof record.configurationMatched, 'boolean', 'Check the frozen configuration');
  assert.equal(typeof record.firstFailureOccurred, 'boolean', 'Record whether a failure was observed');
  if (record.firstFailureOccurred) required(record, ['failureEvidence'], 'First failure');
  required(record, ['image', 'client', 'preflight', 'startup', 'recovery', 'firstScreenOrError', 'firstFailure'], 'Observation');
  required(record.builder, ['id', 'effort', 'provider'], 'Actual builder');
  assert.equal(typeof record.unfinished, 'boolean', 'Record whether the work was unfinished');
  assert.ok(quantity(record.ownerMinutes) && quantity(record.setupMinutes), 'Owner and setup minutes required');
  const time = record.timing;
  const start = instant(time?.startedAt, 'Start');
  const end = instant(time?.stoppedAt, 'Stop');
  if (record.replaces) assert.ok(start >= Date.parse(previous.incident.loggedAt), 'Replacement predates its incident');
  assert.equal(record.date, time.startedAt.slice(0, 10), 'Run date must be the UTC start date');
  assert.ok(record.owner.date >= time.stoppedAt.slice(0, 10));
  if (!practice) assert.ok(start >= instant(freeze.frozenAt, 'Freeze'), 'Scored start precedes freeze');
  assert.ok(count(time.activeMs) && count(time.elapsedMs) && end - start === time.elapsedMs && time.activeMs <= time.elapsedMs, 'Inconsistent clock');
  assert.ok(Array.isArray(time.pauses) && time.pauses.reduce((sum, p) => sum + p.durationMs, 0) === time.elapsedMs - time.activeMs, 'Missing pause accounting');
  assert.ok(time.activeMs <= method.cap * 60000 || record.deviations.length, 'Record the overrun as a deviation');
  assert.match(record.sourceSnapshot ?? '', digest, 'Snapshot digest required');
  if (session.arm === 'C') {
    required(record.cook, ['configuration', 'actualJudge', 'judgeEffort', 'productVerdict'], 'Cook');
    assert.ok(count(record.cook.rounds), 'Record the actual number of rounds');
  } else assert.equal(record.cook, null, 'Other arms cannot use Cook');
  validateEvents(record, method, session);
  const eligible = !practice && record.configurationMatched && ['id', 'effort', 'provider'].every((key) => record.builder[key] === freeze.builder[key]) &&
    record.image === freeze.software.image && record.client === freeze.software.client;
  return { eligible };
}
