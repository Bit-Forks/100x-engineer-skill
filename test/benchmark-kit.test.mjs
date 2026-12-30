// All records below are synthetic validator inputs. No client, app, scoring agent or external service is involved.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { gzipSync, inflateSync } from 'node:zlib';
import { auditArchive, methodPath, scanTree } from '../scripts/benchmark/archive.mjs';
import { inspectEnvironment } from '../scripts/benchmark/environment.mjs';
import { fromRoot, hashFile, inventory, json, newKitDirectory, put, read, readJson, sha } from '../scripts/benchmark/files.mjs';
import { writeFixtures } from '../scripts/benchmark/fixtures.mjs';
import { createKit } from '../scripts/benchmark/kit.mjs';
import { checks, parseMethod, runCard, testPage } from '../scripts/benchmark/method.mjs';
import { blankRecord, freezeForm, validateFreeze, validateRecord } from '../scripts/benchmark/records.mjs';
import { takeSnapshot, verifySnapshot } from '../scripts/benchmark/snapshot.mjs';
import { checkDraft, clearance, forPublication, freezeSeries, loadKit, prepare, recordsOf, saveIncident } from '../scripts/benchmark/store.mjs';
import { exportCopies, spread, summarize } from '../scripts/benchmark/summary.mjs';
import { ROOT, sandbox, write } from './helpers.mjs';

const method = parseMethod(read(path.join(ROOT, methodPath)));
const posix = { skip: process.platform === 'win32' && 'The offline operator store requires POSIX permissions' };
const identity = { name: 'synthetic.tgz', version: '0.0.0', sha256: sha('fake archive'), protocol: sha(method.text), revision: '4'.repeat(40) };
const date = '2024-01-02';
const owner = { approved: true, date };
const start = Date.parse(date + 'T09:00:00Z');
const at = (index) => new Date(start + index * 60000).toISOString();
const builder = { provider: 'fixture', id: 'example', effort: 'fixed' };

function workspace(t) {
  const box = sandbox();
  const accessible = (dir) => {
    fs.chmodSync(dir, 0o700);
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (fs.lstatSync(file).isDirectory()) accessible(file);
    }
  };
  t.after(() => {
    accessible(box.dir);
    box.cleanup();
  });
  return box;
}

function form(original) {
  const fill = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? 'synthetic' : fill(v)]));
  const result = structuredClone(original);
  for (const k of ['software', 'builder', 'review', 'environment', 'accounting']) result[k] = fill(result[k]);
  Object.assign(result.builder, builder);
  return Object.assign(result, { series: 'fixture', operator: 'synthetic', owner, frozenAt: at(11) });
}

const original = freezeForm(identity, method, []);
const context = { identity, method, original, freeze: { ...form(original), digest: sha('example freeze') } };

function synthetic(session, kit = context, attempt = 1) {
  const practice = session.id === '00';
  const record = blankRecord(kit.method, session, attempt, kit.identity, practice ? null : kit.freeze);
  const n = Number(session.number) * 3 + attempt - 1;
  Object.assign(record, {
    owner, date, image: 'synthetic', client: 'synthetic', builder, status: practice ? 'rehearsal' : 'counted', stopReason: 'synthetic stop',
    configurationMatched: true, firstFailureOccurred: true, unfinished: true, sentAsRecorded: true, preflight: 'notes.txt',
    setupMinutes: 2, ownerMinutes: 3, startup: 'exercise', recovery: 'none', firstScreenOrError: 'notes.txt',
    firstFailure: 'private raw observation', failureEvidence: 'notes.txt', sourceSnapshot: sha('fixture'),
    timing: { startedAt: at(n), stoppedAt: at(n + 1), activeMs: 60000, elapsedMs: 60000, pauses: [] },
  });
  if (record.cook) Object.assign(record.cook, { configuration: 'notes.txt', actualJudge: 'fixture-review', judgeEffort: 'fixture', rounds: 0, productVerdict: 'unavailable' });
  Object.assign(record.tokens, { source: 'none', missing: 'all fields unavailable' });
  record.billed.source = 'unavailable';
  for (const result of Object.values(record.grades ?? {})) {
    if (result.grade === null) Object.assign(result, { grade: 'Unverified', observation: 'synthetic private note' });
  }
  return record;
}

const wrap = (record) => ({ record, digest: sha(json(record)) });
const all = () => method.sessions.map((session) => wrap(synthetic(session)));

test('cards use the exact protocol order and keep probes off every run card', () => {
  assert.deepEqual(method.groups.map((g) => g.sequence), ['P K C', 'P K C', 'K C P', 'C P K', 'P C K', 'C K P', 'K P C']);
  assert.equal(new Set(method.sessions.map((s) => s.cell)).size, 21);
  for (const s of method.sessions) {
    const group = method.groups[Number(s.id)];
    const card = runCard(method, s);
    assert.ok(card.includes('\n> ' + (s.arm === 'C' ? '/100x-cook ' : '') + group.brief + '\n'));
    assert.equal(card.includes(method.followup), s.arm === 'K');
    assert.equal(card.includes(method.resume), s.arm === 'C');
    assert.equal(card.includes('Rehearsal using our own example'), s.id === '00');
    assert.ok(card.includes(method.reply) && card.includes('120 active minutes'));
    assert.doesNotMatch(card, /\bC[1-8]\b|owner-tests|\.png|grades/i);
    const page = testPage(method, group);
    for (const input of Object.values(group.probes ?? {})) {
      assert.ok(page.includes(input));
      if (input !== 'N/A') assert.ok(!card.includes(input));
    }
    assert.equal(blankRecord(method, s, 1, identity).grades === null, s.id === '00');
  }
  for (const key of ['P', 'K', 'C']) for (const position of [0, 1, 2]) {
    assert.equal(method.groups.slice(1).filter((g) => g.sequence.split(' ')[position] === key).length, 2);
  }
  assert.throws(() => parseMethod(method.text.replace('120 active minutes', '130 active minutes')));
  assert.throws(() => parseMethod(method.text.replace('| 06 | K P C |', '| 06 | P K C |')));
});

test('each fixture is independently decodable, opaque and marked, including the duplicate filenames', (t) => {
  const { dir } = workspace(t);
  const items = writeFixtures(dir, method);
  assert.equal(items.length, 7);
  for (const [file, color, w, h, channel, letter] of [
    ['a/tile.png', 'red', 240, 120, 0, '11110/10001/10001/11110/10100/10010/10001'],
    ['b/tile.png', 'blue', 120, 240, 2, '11110/10001/10001/11110/10001/10001/11110'],
    ['c/square.png', 'green', 180, 180, 1, '01111/10000/10000/10111/10001/10001/01110'],
  ]) {
    const bytes = fs.readFileSync(path.join(dir, 'fixtures', file));
    assert.deepEqual(bytes, fs.readFileSync(path.join(dir, 'fixtures', color + '.png')));
    assert.equal(items.find((f) => f.file === file).sha256, sha(bytes));
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16), w);
    assert.equal(bytes.readUInt32BE(20), h);
    assert.equal(bytes.readUInt16BE(24), 0x0806);
    assert.equal(bytes.toString('ascii', 37, 41), 'IDAT');
    const data = inflateSync(bytes.subarray(41, 41 + bytes.readUInt32BE(33)));
    const pixel = (x, y) => Array.from(data.subarray((4 * w + 1) * y + x * 4 + 1, (4 * w + 1) * y + x * 4 + 5));
    for (let y = 0; y < h; y++) {
      assert.equal(data[(4 * w + 1) * y], 0);
      for (let x = 0; x < w; x++) assert.equal(data[(4 * w + 1) * y + x * 4 + 4], 255);
    }
    for (const x of [7, w - 8]) for (const y of [7, h - 8]) {
      assert.deepEqual(pixel(x, y), [0, 0, 0, 255]);
      assert.deepEqual(pixel(x < w / 2 ? 0 : w - 1, y), [255, 255, 255, 255]);
    }
    const rgb = pixel(30, 30).slice(0, 3);
    assert.equal(rgb.indexOf(Math.max(...rgb)), channel);
    const grid = Array.from({ length: 7 }, (_, y) => Array.from({ length: 5 }, (_, x) =>
      pixel(w / 2 - 20 + 10 * x, h / 2 - 30 + 10 * y)[0] === 255 ? '1' : '0').join('')).join('/');
    assert.equal(grid, letter);
  }
  assert.match(read(path.join(dir, 'fixtures/invalid.txt')), /plain text/);
  assert.throws(() => writeFixtures(dir, method), /EEXIST/);
});

test('protocol answer keys agree with independent arithmetic, calendar and static fixture checks', () => {
  const [, pairs, images, loans, cities, transfers, grid] = method.groups.map((g) => g.probes);
  assert.equal(4 * 3 / 2, 6);
  assert.equal(5 * 4 / 2, 10);
  assert.match(pairs.C1, /six distinct unordered pairs/);
  assert.match(pairs.C8, /ten pairs exactly once/);
  assert.match(images.C1, /three pictures once/);
  assert.match(images.C8, /four corner markers visible on both/);
  const loansAfterReturn = [['Atlas', 'Jo'], ['Dune', 'Jo'], ['Emma', 'Lee']].filter(([title]) => title !== 'Dune');
  assert.ok(loans.C8.includes(loansAfterReturn.map((v) => v.join(' with ')).join(' and ')));
  assert.match(loans.C1, /Atlas to Jo.*return.*no longer outstanding/);
  const local = (timeZone, stamp) => new Intl.DateTimeFormat('en-GB', { timeZone, day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(stamp));
  const winter = '2027-01-15T18:30:00Z';
  assert.match(local('Europe/London', winter), /15 January.*18:30/);
  assert.match(local('Asia/Tokyo', winter), /16 January.*03:30/);
  assert.match(cities.C1, /03:30 on 16 January/);
  for (const [stamp, expected] of [['2027-03-20T13:00:00Z', '13:00'], ['2027-04-03T13:00:00Z', '14:00']]) {
    assert.ok(local('America/New_York', stamp).endsWith('09:00'));
    assert.ok(local('Europe/London', stamp).endsWith(expected) && cities.C8.includes(expected));
  }
  assert.ok(3 > (3 + 1 + 1) / 2);
  assert.match(transfers.C1, /three ballots A>B>C.*A wins/);
  assert.equal(3 + 2, 5);
  assert.match(transfers.C8, /four A>B>C, three B>A>C and two C>B>A.*B wins with five votes against four/);
  // Fixed coordinate lists transcribed by hand. No playable board or app is created.
  for (const [probe, positions, diagonal] of [
    [grid.C1, ['11','21','12','22','13','23','14'], ['11','12','13','14']],
    [grid.C8, ['11','21','22','31','41','32','33','42','12','43','44'], ['11','22','33','44']],
  ]) {
    assert.ok(probe.includes(positions.map((c) => c[0]).join(',')));
    for (const [i, coordinate] of positions.entries()) {
      assert.equal(Number(coordinate[1]), positions.slice(0, i + 1).filter((s) => s[0] === coordinate[0]).length);
    }
    const lines = [];
    for (const [i, a] of positions.entries()) for (const step of [1, 9, 10, 11]) {
      const row = [0, 1, 2, 3].map((k) => String(Number(a) + k * step));
      if (row.every((p) => positions.indexOf(p) >= 0 && positions.indexOf(p) % 2 === i % 2)) lines.push(row);
    }
    assert.deepEqual(lines, [diagonal]);
    assert.equal(diagonal.at(-1), positions.at(-1));
  }
});

test('same-builder totals require every early cell and never pool rehearsals, unknown costs or partial grades', () => {
  assert.deepEqual(spread([4, null, 2, 8, 1]), { n: 4, min: 1, median: 3, max: 8 });
  assert.equal(spread([]), null);
  const list = all();
  const first = list[3].record;
  first.grades.C2 = { grade: 'Partial', evidence: 'dummy.txt', observation: 'synthetic input' };
  const full = summarize(context, list);
  assert.equal(full.cells.length, 18);
  assert.equal(full.counted, 18);
  assert.equal(full.rehearsals, 3);
  assert.equal(full.kind, 'complete');
  assert.deepEqual(full.comparable, { tokens: false, billed: false });
  for (const row of full.byArm) {
    assert.equal(row.runs, 6);
    assert.equal(row.byCheck.C1.Unverified, 6);
    assert.equal(row.byCheck.C2.Partial, Number(row.arm === 'P'));
    assert.equal(row.byCheck.C3.applicable, 2);
    assert.equal(row.byCheck.C5.planned, 1);
    assert.equal(row.byCheck.C8.planned, 6);
    assert.equal(row.tokens, null);
  }
  const interim = summarize(context, list.slice(0, 15));
  assert.equal(interim.kind, 'interim');
  assert.deepEqual(interim.groups, ['01', '02', '03', '04']);
  assert.equal(interim.pending, 6);
  assert.equal(summarize(context, list.slice(0, 14)).byArm.length, 0);
  assert.equal(summarize(context, list.filter((v) => v !== list[5])).kind, 'individual');
  for (const mismatch of [{ builder: { ...builder, id: 'mismatch' } }, { builder: { ...builder, effort: 'other' } }, { image: 'changed' }, { configurationMatched: false }]) {
    const changed = structuredClone(list);
    Object.assign(changed[4].record, mismatch);
    assert.equal(summarize(context, changed).kind, 'individual');
    assert.equal(summarize(context, changed).counted, 18);
  }
  for (const { record } of list) {
    Object.assign(record.billed, { coverage: 'complete', amount: 1, currency: 'USD', source: 'dummy' });
    Object.assign(record.tokens, { coverage: 'complete', total: 25, includedInTotal: true, source: 'dummy' });
  }
  assert.deepEqual(summarize(context, list).comparable, { tokens: true, billed: true });
  const different = structuredClone(list);
  different[4].record.tokens.source = 'other method';
  different[4].record.billed.source = 'different billing coverage';
  assert.deepEqual(summarize(context, different).comparable, { tokens: false, billed: false });
  first.billed.currency = 'EUR';
  first.tokens.coverage = 'partial';
  assert.deepEqual(summarize(context, list).comparable, { tokens: false, billed: false });
});

test('validator refuses missing, unsigned, mixed, duplicate and inconsistent records', () => {
  assert.throws(() => summarize(context, [...all(), all()[3]]), /Duplicate/);
  const base = synthetic(method.sessions[3]);
  const invalid = (mutate, reason) => {
    const record = structuredClone(base);
    mutate(record);
    assert.throws(() => validateRecord(record, context), reason);
  };
  invalid((r) => { r.owner.approved = false; }, /approval/);
  invalid((r) => { r.owner.date = '2024-02-31'; }, /date/);
  invalid((r) => { r.grades.C1.grade = null; }, /C1/);
  invalid((r) => { r.grades.C8.grade = 'Partial'; }, /C8/);
  invalid((r) => { delete r.grades.C6; }, /grade/);
  invalid((r) => { r.grades.C5.grade = 'Pass'; }, /exclusions/);
  invalid((r) => { r.grades.C1.grade = 'Pass'; }, /evidence/);
  invalid((r) => { r.identity.sha256 = sha('mixed'); }, /Mixed/);
  invalid((r) => { r.freezeDigest = sha('other'); }, /freeze/);
  invalid((r) => { r.billed.amount = 0; }, /Unknown billed/);
  invalid((r) => { r.tokens.total = 0; }, /Unknown token/);
  invalid((r) => { Object.assign(r.tokens, { total: 10, input: 5, output: 6, coverage: 'complete', includedInTotal: true }); }, /exceed the reported total/);
  invalid((r) => { r.ownerMinutes = -1; }, /minutes/);
  invalid((r) => { r.timing.activeMs = 0; }, /pause/);
  invalid((r) => { r.events = [{ kind: 'followup', reason: 'wrong arm' }]; }, /follow-ups/);
  invalid((r) => { r.firstMessage += ' extra'; }, /first message/);
  invalid((r) => { r.status = 'missing'; r.grades = null; r.noValidStart = true; }, /valid start/);
  const freeze = structuredClone(context.freeze);
  validateFreeze(freeze, original);
  freeze.review.id = freeze.builder.id;
  assert.throws(() => validateFreeze(freeze, original), /distinct/);
  const sample = synthetic(method.sessions[0]);
  sample.grades = {};
  assert.throws(() => validateRecord(sample, context), /Do not grade/);
});

function invalidated(r) {
  Object.assign(r, { status: 'invalid', grades: null, firstFailure: '', firstScreenOrError: '', failureEvidence: null, sourceSnapshot: null, timing: null });
  r.incident = { run: r.run, reason: 'machine failure', details: 'synthetic case', beforeInspection: true,
    loggedAt: at(12), evidence: 'notes.txt', authorizeReplacement: r.run.endsWith('-1'), owner };
  return r;
}

test('retries require the first incident and explicit owner permission, and two invalid starts leave a missing cell', () => {
  const invalid = invalidated(synthetic(method.sessions[3]));
  const next = synthetic(method.sessions[3], context, 2);
  next.replaces = invalid.run;
  assert.throws(() => summarize(context, [wrap(next)]), /must precede/);
  invalid.incident.authorizeReplacement = false;
  assert.throws(() => summarize(context, [wrap(invalid), wrap(next)]), /Unapproved retry/);
  invalid.incident.authorizeReplacement = true;
  assert.equal(summarize(context, [wrap(invalid)]).cells[0].state, 'pending');
  invalid.incident.loggedAt = at(14);
  assert.throws(() => summarize(context, [wrap(invalid), wrap(next)]), /predates its incident/);
  invalid.incident.loggedAt = at(12);
  assert.equal(summarize(context, [wrap(invalid), wrap(next)]).counted, 1);
  invalid.incident.reason = 'failed build';
  assert.throws(() => summarize(context, [wrap(invalid), wrap(next)]), /protocol incidents/);
  invalid.incident.reason = 'machine failure';
  const empty = summarize(context, [wrap(invalid), wrap(invalidated(next))]);
  assert.equal(empty.missing, 1);
  assert.equal(empty.cells[0].attempts.length, 2);
  next.incident.authorizeReplacement = true;
  assert.throws(() => summarize(context, [wrap(invalid), wrap(next)]), /second invalid/);
});

test('intervention limits include change streaks, ten follow-ups, the fourth question and one mechanical resume', () => {
  const followup = (before, after) => ({ kind: 'followup', reason: 'scheduled', text: method.followup, before: sha(String(before)), after: sha(String(after)) });
  const k = synthetic(method.sessions[4]);
  k.events = [followup(0, 0), followup(0, 1), followup(1, 1), followup(1, 1)];
  validateRecord(k, context);
  k.events.push(followup(1, 2));
  assert.throws(() => validateRecord(k, context), /mandatory stop/);
  k.events = Array.from({ length: 10 }, (_, n) => followup(n, n + 1));
  validateRecord(k, context);
  k.events.push(followup(10, 11));
  assert.throws(() => validateRecord(k, context), /ten follow-ups/);
  k.events = Array.from({ length: 4 }, () => ({ kind: 'question', reason: 'request', request: 'synthetic', reply: method.reply }));
  assert.throws(() => validateRecord(k, context), /fourth/);
  k.events[3].reply = null;
  validateRecord(k, context);
  const c = synthetic(method.sessions[5]);
  const resume = { kind: 'resume', action: method.resume, reason: 'required by client', clientRequired: true };
  c.events = [resume];
  validateRecord(c, context);
  k.events = [resume];
  assert.throws(() => validateRecord(k, context), /resume/);
  c.events.push(resume);
  assert.throws(() => validateRecord(c, context), /one required/);
});

// A tiny archive of inert text records, in an isolated Git repository. The archive is never run.
function candidate(t) {
  const box = workspace(t);
  const { dir, project } = box;
  const file = path.join(dir, '100x-engineer-skill-0.0.0.tgz');
  const body = {
    'package.json': json({ name: '100x-engineer-skill', version: '0.0.0', files: ['bin', 'skills'] }), 'bin/100x.mjs': 'synthetic',
    'README.md': 'synthetic',
    'skills/100x/SKILL.md': 'one', 'skills/100x-setup/SKILL.md': 'two', 'skills/100x-cook/SKILL.md': 'three',
  };
  function archive(contents) {
    const chunks = [];
    for (const [name, data] of Object.entries(contents)) {
      const header = Buffer.alloc(512);
      const bytes = Buffer.from(data);
      header.write('package/' + name);
      header.write('0000644', 100);
      header.write(bytes.length.toString(8).padStart(11, '0'), 124);
      header.write('        0', 148);
      header.write(header.reduce((n, b) => n + b, 0).toString(8).padStart(6, '0') + '\0 ', 148);
      chunks.push(header, bytes, Buffer.alloc((512 - (bytes.length % 512)) % 512));
    }
    fs.writeFileSync(file, gzipSync(Buffer.concat([...chunks, Buffer.alloc(1024)])));
  }
  for (const [name, data] of Object.entries({ ...body, [methodPath]: method.text })) {
    write(path.join(project, name), data);
    fs.chmodSync(path.join(project, name), 0o644);
  }
  const git = (...args) => execFileSync('git', args, { cwd: project, env: { ...process.env, ...box.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(dir, 'empty') } });
  git('init', '-q');
  git('add', '--', ...Object.keys(body), methodPath);
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'synthetic');
  archive(body);
  return { ...box, file, archive, body };
}

test('archive and tree inspection refuse unexpected material, corruption, altered bytes and writes inside Git', posix, (t) => {
  const { dir, project, file, archive, body } = candidate(t);
  assert.equal(scanTree(project, method).inspected, 6);
  assert.equal(auditArchive(file, method).files.length, 6);
  archive(Object.fromEntries(Object.entries(body).filter(([name]) => name !== 'README.md')));
  assert.throws(() => createKit(file, path.join(dir, 'new'), project), /Packed paths differ/);
  assert.throws(() => newKitDirectory(path.join(project, 'private')), /outside Git/);
  archive({ ...body, [methodPath]: method.text });
  assert.throws(() => auditArchive(file, method), /Unexpected archive path/);
  archive({ ...body, 'lib/oops.mjs': method.groups[2].brief });
  assert.throws(() => auditArchive(file, method), /scored brief/);
  archive({ ...body, 'lib/../unsafe': 'wrong' });
  assert.throws(() => auditArchive(file, method), /Unsafe path/);
  archive({ ...body, 'bin/100x.mjs': 'modified' });
  assert.throws(() => createKit(file, path.join(dir, 'new'), project), /differs from source/);
  fs.writeFileSync(file, 'damaged file');
  assert.throws(() => auditArchive(file, method));
  write(path.join(project, 'untracked.txt'), 'new');
  assert.throws(() => scanTree(project, method), /Review and commit/);
});

test('archive inspection rejects a symbolic link before reading its target', (t) => {
  const { dir } = workspace(t);
  const target = path.join(dir, 'archive');
  const alias = path.join(dir, '100x-engineer-skill-0.0.0.tgz');
  fs.writeFileSync(target, 'fixture');
  try {
    fs.symlinkSync(target, alias);
  } catch (error) {
    if (process.platform === 'win32' && ['EPERM', 'EACCES'].includes(error.code)) return t.skip('Windows runner cannot create symbolic links');
    throw error;
  }
  assert.throws(() => auditArchive(alias, method), /Expected a regular npm archive/);
});

function setDraft(kit, session, scratch, attempt = 1) {
  const record = synthetic(session, kit, attempt);
  const run = record.run;
  const relative = prepare(kit, run, attempt === 2);
  if (attempt === 2) record.replaces = session.cell + '-1';
  const file = fromRoot(kit.root, relative);
  const { startedAt, stoppedAt } = record.timing;
  const ev = fromRoot(kit.root, 'evidence/' + run);
  put(ev, 'git-status.txt', 'synthetic status');
  put(ev, 'notes.txt', 'private approval evidence');
  put(ev, 'clock.jsonl', [jsonLine({ at: startedAt, event: 'start', limitMs: 7200000 }), jsonLine({ at: stoppedAt, event: 'stop' })].join(''));
  record.timing = null;
  record.sourceSnapshot = null;
  takeSnapshot(scratch, path.join(ev, 'final'));
  if (session.arm === 'K') {
    takeSnapshot(scratch, path.join(ev, 'answer-0'));
    takeSnapshot(scratch, path.join(ev, 'answer-1'));
    record.events.push({ kind: 'followup', reason: 'scheduled', text: method.followup, before: null, after: null });
  }
  fs.writeFileSync(file, json(record));
  return { record, ev, file };
}

function jsonLine(value) {
  return JSON.stringify(value) + '\n';
}

function approvedKit(t) {
  const { file, project, dir, home } = candidate(t);
  const dest = path.join(dir, 'kit');
  const boot = createKit(file, dest, project);
  assert.throws(() => createKit(file, dest, project), /EEXIST/);
  assert.equal(fs.readdirSync(path.join(dest, 'cards')).length, 21);
  assert.equal(fs.readdirSync(path.join(dest, 'blank/attempts')).length, 21);
  assert.equal(fs.readdirSync(path.join(dest, 'owner-tests')).length, 7);
  assert.equal(Object.keys(inventory(path.join(dest, 'approved'))).length, 0);
  assert.throws(() => prepare(boot, '00-C-1'), /previous cell/);
  assert.throws(() => prepare(boot, '01-P-1'), /freeze/);
  fs.writeFileSync(path.join(dest, 'freeze-form.json'), json(form(boot.original)));
  assert.throws(() => freezeSeries(boot), /all three/);
  write(path.join(home, 'note.txt'), 'inert example');
  for (const s of boot.method.sessions.slice(0, 3)) {
    const { record, file: draft } = setDraft(boot, s, home);
    const before = hashFile(draft);
    assert.throws(() => prepare(boot, record.run), /Draft already/);
    checkDraft(boot, record.run);
    checkDraft(boot, record.run, true);
    assert.equal(hashFile(draft), before);
    assert.throws(() => checkDraft(boot, record.run, true), /Duplicate/);
    const saved = readJson(path.join(dest, 'approved', record.run, 'record.json'));
    assert.equal(saved.timing.activeMs, 60000);
    if (s.arm === 'K') assert.equal(saved.events[0].before, saved.sourceSnapshot);
    assert.equal(saved.grades, null);
  }
  const digest = freezeSeries(boot);
  const kit = loadKit(dest);
  assert.equal(kit.freeze.digest, digest);
  assert.throws(() => freezeSeries(kit), /frozen/);
  assert.throws(() => prepare(kit, '00-P-1'), /closed/);
  return { kit, home, dest };
}

test('approved snapshots preserve empty source trees and nested empty directories', posix, (t) => {
  const { file, project, dir, home } = candidate(t);
  const dest = path.join(dir, 'kit');
  const kit = createKit(file, dest, project);
  for (const session of kit.method.sessions.slice(0, 2)) {
    const followups = session.arm === 'K';
    const empty = followups ? 'files/nested/empty' : 'files';
    if (followups) fs.mkdirSync(path.join(home, 'nested/empty'), { recursive: true });
    const { record, ev } = setDraft(kit, session, home);
    checkDraft(kit, record.run, true);
    for (const snapshot of followups ? ['final', 'answer-0', 'answer-1'] : ['final']) {
      const copy = path.join(dest, 'approved', record.run, 'evidence', snapshot);
      assert.deepEqual(verifySnapshot(copy), verifySnapshot(path.join(ev, snapshot)));
      assert.deepEqual(fs.readdirSync(path.join(copy, empty)), []);
      assert.equal(fs.statSync(path.join(copy, empty)).mode & 0o777, 0o500);
    }
  }
});

test('separate read-only approvals bind measurements, evidence and clearances without exporting private files', posix, (t) => {
  const { kit, dest, home } = approvedKit(t);
  const operator = (...args) => spawnSync(process.execPath, [path.join(dest, 'tools/operator.mjs'), ...args], { cwd: home, encoding: 'utf8' });
  const verify = operator('verify');
  assert.equal(verify.status, 0, verify.stderr);
  assert.equal(JSON.parse(verify.stdout).approvals, 3);
  assert.equal(operator('export', '../escape').status, 1);
  const { record, file, ev } = setDraft(kit, kit.method.sessions[3], home);
  assert.equal(operator('measured', record.run).status, 0);
  const wrong = { ...record, firstScreenOrError: '../other' };
  fs.writeFileSync(file, json(wrong));
  assert.throws(() => checkDraft(kit, record.run), /Missing evidence/);
  fs.writeFileSync(file, json({ ...record, sourceSnapshot: sha('fake') }));
  assert.throws(() => checkDraft(kit, record.run), /differs/);
  fs.writeFileSync(file, json(record));
  const result = operator('approve', record.run);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(operator('approve', record.run).status, 1);
  assert.equal(JSON.parse(operator('status').stdout).counted, 1);
  assert.equal(operator('export', 'draft').status, 1);
  const rel = clearance(kit, record.run);
  const cleared = readJson(path.join(dest, rel));
  cleared.owner = owner;
  Object.assign(cleared.publication, { approvedForSummary: true, publicStop: 'Example stop', publicFirstFailure: '- Observation with *markers*', exclusions: 'All raw files' });
  fs.writeFileSync(path.join(dest, rel), json(cleared));
  clearance(kit, record.run, true);
  assert.throws(() => clearance(kit, record.run, true), /EEXIST/);
  const exported = operator('export', 'draft');
  assert.equal(exported.status, 0, exported.stderr);
  assert.equal(operator('export', 'draft').status, 1);
  const out = path.join(dest, 'exports/draft');
  const files = Object.keys(inventory(out)).sort();
  assert.deepEqual(files, ['README-block.md', 'docs/comparison.md', 'docs/examples/benchmark-7-apps/01-P-1.md', methodPath].sort());
  const report = read(path.join(out, 'docs/comparison.md'));
  assert.ok(report.includes('\\- Observation with \\*markers\\*'));
  assert.doesNotMatch(report, /private approval evidence|private raw observation|private note/);
  assert.equal(report.split('\n').filter((s) => /^\| 0\d-[PKC] \|/.test(s)).length, 18);
  const approvals = forPublication(kit, recordsOf(kit));
  for (const unsafe of ['user@example.org', '/Users/example/file', 'https://example.org', '<script>', 'ghp_example', 'one | two', '127.0.0.1']) {
    approvals.at(-1).record.publication.publicFirstFailure = unsafe;
    assert.throws(() => exportCopies(kit, approvals, path.join(out, 'bad')), /Withhold|Remove/);
  }
  const original = path.join(dest, 'approved/01-P-1/evidence/notes.txt');
  assert.equal(fs.statSync(original).mode & 0o777, 0o400);
  fs.chmodSync(path.join(ev, 'notes.txt'), 0o600);
  fs.writeFileSync(path.join(ev, 'notes.txt'), 'draft changed');
  assert.equal(read(original), 'private approval evidence');
  fs.chmodSync(original, 0o600);
  fs.writeFileSync(original, 'tampering');
  assert.throws(() => recordsOf(kit), /approved file changed/);
});

test('an incident is recorded before approval and cannot be changed to get a new attempt', posix, (t) => {
  const { kit, dest, home } = approvedKit(t);
  const s = kit.method.sessions[3];
  const r = invalidated(synthetic(s, kit));
  const file = path.join(dest, prepare(kit, r.run));
  const ev = path.join(dest, 'evidence', r.run);
  put(ev, 'notes.txt', 'incident');
  fs.writeFileSync(file, json(r));
  assert.throws(() => prepare(kit, s.cell + '-2', true), /approved replacement/);
  assert.throws(() => checkDraft(kit, r.run), /ENOENT/);
  saveIncident(kit, r.run);
  assert.throws(() => saveIncident(kit, r.run), /EEXIST/);
  fs.writeFileSync(file, json({ ...r, incident: { ...r.incident, details: 'later change' } }));
  assert.throws(() => checkDraft(kit, r.run), /original log/);
  fs.writeFileSync(file, json(r));
  checkDraft(kit, r.run, true);
  assert.throws(() => prepare(kit, '01-K-1'), /outstanding/);
  const next = setDraft(kit, s, home, 2);
  checkDraft(kit, next.record.run, true);
  assert.equal(summarize(kit, recordsOf(kit)).counted, 1);
  assert.throws(() => prepare(kit, '01-P-3', true), /Unknown run/);
  const altered = path.join(dest, 'fixtures/red.png');
  fs.chmodSync(altered, 0o600);
  fs.appendFileSync(altered, 'changed');
  assert.throws(() => loadKit(dest), /Frozen file changed/);
});

test('standalone isolation check sees command, skill, cache, ancestor, identity and content contamination without printing secrets', posix, (t) => {
  const { home, project, dir } = workspace(t);
  const bin = path.join(home, '.local/bin');
  fs.mkdirSync(bin, { recursive: true });
  const clean = { home, project, env: { PATH: bin, HOME: home }, system: [], guestRoot: dir };
  write(path.join(project, '.git/config'), '[user]\n name = Example Operator\n email = operator@example.invalid\n');
  assert.equal(inspectEnvironment(clean).checksPassed, true);
  assert.throws(() => inspectEnvironment({ ...clean, guestRoot: home }), /belong to this guest/);
  write(path.join(dir, 'AGENTS.md'), 'inherited');
  assert.ok(inspectEnvironment({ ...clean, guestRoot: undefined }).issues.includes('ancestor instructions or tools'));
  assert.ok(inspectEnvironment(clean).issues.includes('ancestor instructions or tools'));
  fs.unlinkSync(path.join(dir, 'AGENTS.md'));
  assert.equal(inspectEnvironment({ ...clean, env: { ...clean.env, GH_TOKEN: 'dummy-private-token' } }).checksPassed, false);
  assert.ok(!json(inspectEnvironment({ ...clean, env: { ...clean.env, GH_TOKEN: 'dummy-private-token' } })).includes('dummy-private-token'));
  for (const file of [path.join(dir, 'CLAUDE.md'), path.join(project, 'file.txt'), path.join(home, '.aws/key'),
    path.join(home, '.npm/_npx/old'), path.join(home, '.claude/skills/extra'), path.join(bin, '100x')]) {
    write(file, 'dummy');
    assert.equal(inspectEnvironment(clean).checksPassed, false, file);
    fs.unlinkSync(file);
  }
  assert.equal(inspectEnvironment(clean).checksPassed, true);
  const prefix = path.join(home, 'runtime');
  const folder = path.join(prefix, 'lib/node_modules/100x-engineer-skill');
  const cli = path.join(folder, 'bin/100x.mjs');
  write(cli, 'never executed');
  const link = (source, dest) => {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.symlinkSync(source, dest);
  };
  for (const dest of [path.join(home, '.100x/bin/100x'), path.join(bin, '100x'), path.join(prefix, 'bin/100x')]) link(cli, dest);
  for (const name of ['100x', '100x-setup', '100x-cook', ...Array.from({ length: 11 }, (_, i) => 'skill-' + i), 'unslop-text']) {
    const src = path.join(folder, name === 'unslop-text' ? 'vendor' : 'skills', name);
    write(path.join(src, 'SKILL.md'), 'test');
    for (const parent of ['.agents', '.claude']) link(src, path.join(home, parent, 'skills', name));
  }
  const config = path.join(home, '.100x/config.json');
  write(config, json({ deploy: { preview: 'off' } }));
  const manifest = Object.entries(inventory(folder)).map(([file, sha256]) => ({ path: file, sha256 }));
  const installed = { ...clean, prefix, manifest, env: { HOME: home, PATH: path.join(prefix, 'bin') + path.delimiter + bin } };
  assert.equal(inspectEnvironment(clean).checksPassed, false);
  assert.deepEqual(inspectEnvironment(installed).issues, []);
  write(config, json({ deploy: { preview: 'auto' } }));
  assert.ok(inspectEnvironment(installed).issues.includes('preview or command settings'));
  write(cli, 'tampered');
  const changed = inspectEnvironment(installed);
  assert.ok(changed.issues.includes('installed package content'));
  assert.ok(!json(changed).includes(home));
  fs.unlinkSync(path.join(home, '.claude/skills/100x'));
  assert.ok(inspectEnvironment(installed).issues.some((s) => s.startsWith('skills missing')));
  assert.equal(hashFile(path.join(project, '.git/config')), sha('[user]\n name = Example Operator\n email = operator@example.invalid\n'));
});

test('all applicability entries are present and a summary never appears without an operator decision', () => {
  for (const s of method.sessions.slice(3)) {
    const blank = blankRecord(method, s, 1, identity);
    assert.deepEqual(Object.keys(blank.grades), checks);
    assert.ok(Object.values(blank.grades).every((g) => [null, 'N/A'].includes(g.grade)));
    assert.equal(blank.owner.approved, false);
    assert.equal(blank.publication.approvedForSummary, false);
    assert.equal(blank.status, null);
  }
  assert.equal(summarize({ ...context, freeze: null }, []).pending, 18);
  assert.throws(() => exportCopies(context, [], 'unused'), /No approved/);
});
