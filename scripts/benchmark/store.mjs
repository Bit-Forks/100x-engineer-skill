// An operator edits one draft. Approval saves a separate immutable copy of the draft and its evidence.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readClock } from './clock.mjs';
import { fromRoot, freshDirectory, hashFile, inventory, json, put, read, readJson, sealRecord, sealedRecord } from './files.mjs';
import { parseMethod } from './method.mjs';
import { approved, blankRecord, sessionFor, validateFreeze, validateIncident, validateRecord } from './records.mjs';
import { verifySnapshot } from './snapshot.mjs';

export function loadKit(root) {
  const manifest = readJson(fromRoot(root, 'kit.json'));
  for (const [file, hash] of Object.entries(manifest.files)) assert.equal(hashFile(fromRoot(root, file)), hash, 'Frozen file changed ' + file);
  const original = readJson(fromRoot(root, 'blank/freeze.json'));
  for (const dir of ['blank', 'tools', 'fixtures', 'cards', 'owner-tests', 'release']) {
    const files = Object.fromEntries(Object.entries(manifest.files).filter(([file]) => file.startsWith(dir + '/')));
    assert.deepEqual(inventory(root, dir), files, 'Unexpected or missing kit file in ' + dir);
  }
  const method = parseMethod(read(fromRoot(root, 'method.md')));
  const identity = original.identity;
  assert.equal(identity.sha256, manifest.files['release/' + identity.name], 'Package mismatch');
  assert.equal(identity.protocol, manifest.files['method.md'], 'Protocol mismatch');
  const kit = { root, method, identity, original, manifest, freeze: null };
  const freeze = fromRoot(root, 'freeze');
  if (fs.existsSync(freeze)) {
    const { record, digest } = sealedRecord(freeze);
    validateFreeze(record, original);
    assert.deepEqual(record.inputs, manifest.files, 'Frozen kit and current kit differ');
    for (const practice of record.practice) {
      assert.equal(readApproved(kit, practice.run)?.digest, practice.digest, 'Rehearsal record changed after freeze');
    }
    kit.freeze = { ...record, digest };
  }
  return kit;
}

function readApproved(kit, run) {
  sessionFor(kit.method, run);
  const dir = fromRoot(kit.root, 'approved/' + run);
  return fs.existsSync(dir) ? sealedRecord(dir) : null;
}

function contextFor(kit, run) {
  const previous = run.endsWith('-2') ? readApproved(kit, run.slice(0, -1) + '1')?.record : null;
  return { ...kit, previous };
}

export function recordsOf(kit) {
  const seen = new Set();
  return fs.readdirSync(fromRoot(kit.root, 'approved')).sort().map((id) => {
    const { record, digest } = readApproved(kit, id);
    assert.ok(record.run === id && !seen.has(id), 'Duplicate or misplaced approval');
    seen.add(id);
    return { record, digest, ...validateRecord(record, contextFor(kit, id)) };
  });
}

export function freezeSeries(kit) {
  assert.ok(!kit.freeze, 'This series is frozen');
  const form = readJson(fromRoot(kit.root, 'freeze-form.json'));
  validateFreeze(form, kit.original);
  const practice = recordsOf(kit).filter(({ record }) => record.status === 'rehearsal');
  assert.equal(new Set(practice.map(({ record }) => record.run.slice(0, -2))).size, 3, 'Complete all three owner rehearsals first');
  assert.ok(practice.every(({ record }) => Date.parse(record.timing.stoppedAt) <= Date.parse(form.frozenAt)), 'Date the freeze after the rehearsals');
  const record = { ...form, inputs: kit.manifest.files, practice: practice.map(({ record, digest }) => ({ run: record.run, digest })) };
  const inputs = Object.fromEntries(Object.entries(kit.manifest.files).filter(([file]) => file === 'method.md' || file.startsWith('fixtures/')));
  return sealRecord(fromRoot(kit.root, 'freeze'), record, kit.root, inputs);
}

function priorSession(kit, session) {
  const index = kit.method.sessions.indexOf(session);
  for (const previous of kit.method.sessions.slice(0, index)) {
    const attempts = ['1', '2'].map((attempt) => readApproved(kit, previous.cell + '-' + attempt)?.record).filter(Boolean);
    assert.ok(attempts.length, 'Preserve the previous cell before preparing another');
    assert.ok(attempts.length !== 1 || attempts[0].status !== 'invalid' || !attempts[0].incident.authorizeReplacement, 'An owner-approved replacement is still outstanding');
  }
}

export function prepare(kit, run, retry = false) {
  const session = sessionFor(kit.method, run);
  assert.equal(run.endsWith('-2'), retry, 'Use the explicit retry command only for a permitted replacement');
  if (session.id !== '00') assert.ok(kit.freeze, 'Finish the freeze before a scored attempt');
  else assert.ok(!kit.freeze, 'Rehearsals are closed');
  priorSession(kit, session);
  assert.ok(!readApproved(kit, run), 'Approved already');
  const record = blankRecord(kit.method, session, retry ? 2 : 1, kit.identity, kit.freeze);
  if (retry) {
    const { previous } = contextFor(kit, run);
    assert.ok(previous?.status === 'invalid' && previous.incident.authorizeReplacement === true, 'No owner-approved replacement');
    validateRecord(previous, kit);
    record.replaces = previous.run;
  }
  const rel = 'records/' + run + '.json';
  assert.ok(!fs.existsSync(fromRoot(kit.root, rel)), 'Draft already exists');
  freshDirectory(fromRoot(kit.root, 'evidence/' + run));
  put(kit.root, rel, json(record), true);
  return rel;
}

function draft(kit, run) {
  sessionFor(kit.method, run);
  const record = readJson(fromRoot(kit.root, 'records/' + run + '.json'));
  assert.equal(record.run, run, 'Record and path must agree');
  return record;
}

export function saveIncident(kit, run) {
  const record = draft(kit, run);
  const incident = record.incident;
  validateIncident(incident, run);
  const evidence = fromRoot(kit.root, 'evidence/' + run);
  const hash = hashFile(fromRoot(evidence, incident.evidence));
  put(kit.root, 'incidents/' + run + '.json', json({ incident, hash, savedAt: new Date().toISOString() }));
}

// Evidence is read, never executed. The operator transfers authored files from the stopped VM before inspecting them.
export function measured(kit, run) {
  sessionFor(kit.method, run);
  const evidence = fromRoot(kit.root, 'evidence/' + run);
  const timing = readClock(fromRoot(evidence, 'clock.jsonl'));
  assert.equal(timing.state, 'stopped', 'Stop the external clock first');
  const snapshot = verifySnapshot(fromRoot(evidence, 'final'));
  const followups = [];
  if (run[3] === 'K') {
    for (let i = 0; i <= 10; i++) {
      const file = fromRoot(evidence, 'answer-' + i);
      if (!fs.existsSync(file)) break;
      followups.push(verifySnapshot(file).id);
    }
  }
  return { timing, sourceSnapshot: snapshot.id, followups };
}

function checkEvidence(kit, record, files, saved) {
  const { run } = record;
  const present = (file) => assert.ok(typeof file === 'string' && Object.hasOwn(files, file), 'Missing evidence ' + String(file));
  for (const d of record.deviations) present(d.evidence);
  if (record.status === 'missing') return;
  if (record.status === 'invalid') {
    const ticket = readJson(fromRoot(kit.root, 'incidents/' + run + '.json'));
    assert.deepEqual(ticket.incident, record.incident, 'Incident differs from the original log');
    assert.equal(ticket.hash, files[record.incident.evidence], 'Incident evidence changed');
    return;
  }
  assert.deepEqual(record.timing, saved.timing, 'Use the measured clock values');
  assert.equal(record.sourceSnapshot, saved.sourceSnapshot, 'Source snapshot differs');
  present(record.preflight);
  present('git-status.txt');
  present(record.firstScreenOrError);
  if (record.failureEvidence !== null) present(record.failureEvidence);
  if (record.cook) present(record.cook.configuration);
  for (const grade of Object.values(record.grades ?? {})) if (grade.evidence) present(grade.evidence);
  if (run[3] === 'K') {
    const events = record.events.filter((e) => e.kind === 'followup');
    if (events.length || saved.followups.length) {
      assert.equal(saved.followups.length, events.length + 1, 'Save the initial answer and each K follow-up');
      events.forEach((event, i) => {
        assert.equal(event.before, saved.followups[i], 'Wrong before snapshot');
        assert.equal(event.after, saved.followups[i + 1], 'Wrong after snapshot');
      });
    }
  }
}

export function checkDraft(kit, run, approve = false) {
  const record = draft(kit, run);
  const context = contextFor(kit, run);
  priorSession(kit, sessionFor(kit.method, run));
  let saved;
  // Fill only measurements from the evidence. Never rewrite a draft, observation or grade.
  if (record.status === 'rehearsal' || record.status === 'counted') {
    saved = measured(kit, run);
    record.timing ??= saved.timing;
    record.sourceSnapshot ??= saved.sourceSnapshot;
    let index = 0;
    for (const event of record.events) if (event.kind === 'followup') {
      event.before ??= saved.followups[index];
      index++;
      event.after ??= saved.followups[index];
    }
  }
  const result = validateRecord(record, context);
  const evidence = fromRoot(kit.root, 'evidence/' + run);
  const emptyDirectories = [];
  const files = inventory(evidence, '', emptyDirectories);
  checkEvidence(kit, record, files, saved);
  const existing = recordsOf(kit);
  assert.ok(!existing.some((item) => item.record.run === run), 'Duplicate approval');
  if (record.timing && record.status !== 'invalid') {
    for (const { record: other } of existing) {
      if (!other.timing) continue;
      assert.ok(Date.parse(other.timing.stoppedAt) <= Date.parse(record.timing.startedAt), 'Sessions overlap or are out of order');
    }
  }
  if (approve) return sealRecord(fromRoot(kit.root, 'approved/' + run), record, evidence, files, emptyDirectories);
  return result;
}

function validateClearance(form, original) {
  assert.equal(form.run, original.record.run);
  assert.equal(form.digest, original.digest, 'Clearance names a different record');
  approved(form.owner);
  assert.ok(form.owner.date >= original.record.owner.date, 'Clearance precedes the original approval');
  assert.equal(form.publication?.approvedForSummary, true, 'Explicit summary clearance required');
}

export function clearance(kit, run, seal = false) {
  const original = readApproved(kit, run);
  assert.ok(original && !run.startsWith('00-'), 'Use an approved scored attempt');
  const rel = 'clearances/' + run + '.json';
  if (!seal) {
    put(kit.root, rel, json({ run, digest: original.digest, owner: { approved: false, date: null }, publication: original.record.publication }), true);
    return rel;
  }
  const form = readJson(fromRoot(kit.root, rel));
  validateClearance(form, original);
  return sealRecord(fromRoot(kit.root, 'cleared/' + run), form, kit.root, {});
}

export function forPublication(kit, approvals) {
  return approvals.map((original) => {
    const dir = fromRoot(kit.root, 'cleared/' + original.record.run);
    if (!fs.existsSync(dir)) return original;
    const form = sealedRecord(dir).record;
    validateClearance(form, original);
    return { ...original, record: { ...original.record, publication: form.publication } };
  });
}
