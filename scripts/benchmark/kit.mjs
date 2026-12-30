// Build an offline owner kit from a reviewed, committed checkout and its tested npm archive.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageFiles } from '../../lib/package-copy.mjs';
import { auditArchive, methodPath, scanTree } from './archive.mjs';
import { freshDirectory, fromRoot, hashFile, inventory, json, newKitDirectory, put, read, sha } from './files.mjs';
import { writeFixtures } from './fixtures.mjs';
import { arms, parseMethod, rehearsalLabel, runCard, testPage } from './method.mjs';
import { blankRecord, freezeForm } from './records.mjs';
import { loadKit } from './store.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const programs = ['operator', 'environment', 'files', 'store', 'method', 'records', 'summary', 'clock', 'snapshot'];
const guides = ['START-HERE', 'ISOLATION', 'RECORDING', 'RESULTS'];

function writeTemplates(dir, method, identity, fixtures) {
  const freeze = freezeForm(identity, method, fixtures);
  const owner = { approved: false, date: null };
  put(dir, 'blank/freeze.json', json(freeze));
  put(dir, 'blank/incident.json', json({ run: '', reason: '', details: '', evidence: '', loggedAt: '', beforeInspection: false, authorizeReplacement: false, owner }));
  put(dir, 'blank/deviation.json', json({ at: '', runs: [], what: '', evidence: '', effect: '' }));
  put(dir, 'blank/events.json', json([
    { kind: 'permission', reason: '', request: '', decision: '' },
    { kind: 'question', reason: '', request: '', reply: method.reply },
    { kind: 'resume', reason: '', clientRequired: false, action: '' },
    { kind: 'followup', reason: '', text: method.followup, before: null, after: null },
  ]));
  const order = ['# Scheduled order', '', 'Complete one session at a time. Tests stay on the operator machine.', '',
    '| Card | Cell | Approach | After capture |', '|---|---|---|---|'];
  for (const session of method.sessions) {
    put(dir, 'cards/' + session.file, runCard(method, session) + '\n');
    put(dir, 'blank/attempts/' + session.cell + '-1.json', json(blankRecord(method, session, 1, identity)));
    order.push('| [' + session.number + '](cards/' + session.file + ') | ' + session.cell + ' | ' + arms[session.arm] + ' | [' +
      (session.id === '00' ? rehearsalLabel : 'Owner test') + '](owner-tests/' + session.id + '.md) |');
  }
  for (const group of method.groups) put(dir, 'owner-tests/' + group.id + '.md', testPage(method, group) + '\n');
  put(dir, 'ORDER.md', order.join('\n') + '\n');
  const body = method.sessions.filter((s) => s.id !== '00').map((s) => '| ' + s.cell + ' | Pending | | | | | | | |');
  put(dir, 'blank/results.md', ['# What failed first', '', 'Use only cleared, signed observations. Record all interventions and exceptions.',
    '', '| Cell | Status | First failure | C1 | C8 | C2–C7 | Time and cost coverage | Stop and deviations | Record |',
    '|---|---|---|---|---|---|---|---|---|', ...body, '', method.disclosure, ''].join('\n'));
  return freeze;
}

export function createKit(archive, destination, checkout = root) {
  const method = parseMethod(read(path.join(checkout, methodPath)));
  const source = scanTree(checkout, method);
  const { packed, ...pack } = auditArchive(archive, method);
  assert.match(pack.version, /^\d+\.\d+\.\d+$/, 'Use the tested stable candidate');
  assert.match(source.revision, /^[a-f0-9]{40,64}$/);
  const expected = packageFiles(checkout).map((file) => file.split(path.sep).join('/')).sort((a, b) => a < b ? -1 : Number(a !== b));
  assert.deepEqual(pack.files.map((file) => file.path), expected, 'Packed paths differ from the checkout package inventory');
  for (const file of pack.files) {
    const target = fromRoot(checkout, file.path);
    assert.equal(hashFile(target), file.sha256, 'Packed file differs from source ' + file.path);
    const mode = fs.statSync(target).mode & 0o111 ? 0o755 : 0o644;
    assert.equal(file.mode, mode, 'Normalize the packed mode for ' + file.path);
  }
  const identity = {
    name: pack.name, version: pack.version, sha256: pack.sha256, revision: source.revision,
    protocol: sha(method.text), source: 'Local npm pack candidate from the reviewed checkout',
    installation: 'Offline global prefix with lifecycle scripts disabled and explicit direct Claude links',
  };
  const dir = newKitDirectory(destination);
  put(dir, 'method.md', method.text);
  put(dir, 'release/' + pack.name, packed);
  put(dir, 'release/' + pack.name + '.sha256', pack.sha256 + '  ' + pack.name + '\n');
  put(dir, 'release/package-files.json', json(pack.files));
  put(dir, 'release/overlap.json', json({
    source, package: { sha256: pack.sha256, inspected: pack.files.length, related: pack.related, exact: pack.exact },
    scope: 'Normalized exact briefs, primary probes and test markers plus concept expressions across tracked files and the packed inventory. Protocol and operator tools excluded. Inspect related hits manually.',
  }));
  for (const file of programs) put(dir, 'tools/' + file + '.mjs', read(path.join(here, file + '.mjs')));
  for (const file of guides) {
    const body = read(path.join(here, file + '.md')).replace(/@@([A-Z]+)@@/g, (_, key) => {
      const replacement = identity[key === 'SHA' ? 'sha256' : key.toLowerCase()];
      assert.ok(replacement, 'Unresolved guide field');
      return replacement;
    });
    put(dir, file + '.md', body);
  }
  const fixtures = writeFixtures(dir, method);
  put(dir, 'fixtures/index.json', json(fixtures));
  const freeze = writeTemplates(dir, method, identity, fixtures);
  const manifest = { createdAt: new Date().toISOString(), files: inventory(dir) };
  put(dir, 'kit.json', json(manifest));
  put(dir, 'freeze-form.json', json(freeze), true);
  for (const name of ['records', 'approved', 'evidence', 'incidents', 'clearances', 'cleared', 'exports']) freshDirectory(fromRoot(dir, name));
  return loadKit(dir);
}

function localPath(name) {
  if (!/^[^\p{Cc}]+$/u.test(name) || name.split('/').includes('..')) {
    throw new Error('Use a local path without parent traversal. For another directory, supply its absolute path.');
  }
  return path.resolve(name);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    assert.equal(process.argv.length, 4, 'Usage: node scripts/benchmark/kit.mjs <tested-archive.tgz> <new-private-directory>');
    const kit = createKit(localPath(process.argv[2]), localPath(process.argv[3]));
    console.log(json({ root: kit.root, ...kit.identity, kitDigest: hashFile(path.join(kit.root, 'kit.json')), cards: kit.method.sessions.length }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
