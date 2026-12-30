// Deliberately offline. Every operation applies only to the private kit that contains this script.
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromRoot, hashFile, json } from './files.mjs';
import { checkDraft, clearance, forPublication, freezeSeries, loadKit, measured, prepare, recordsOf, saveIncident } from './store.mjs';
import { exportCopies, summarize } from './summary.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const usage = [
  'node tools/operator.mjs verify | status | freeze',
  'node tools/operator.mjs prepare | measured | check | approve | incident | retry <attempt-id>',
  'node tools/operator.mjs clearance | clear <attempt-id>',
  'node tools/operator.mjs export <new-directory-name>',
].join('\n');

function main(args) {
  const [action, id] = args;
  if (args.length === 1 && action === '--help') return usage;
  assert.equal(args.length, ['verify', 'status', 'freeze'].includes(action) ? 1 : 2, usage);
  const kit = loadKit(root);
  if (action === 'prepare' || action === 'retry') return prepare(kit, id, action === 'retry');
  if (action === 'measured') return measured(kit, id);
  if (action === 'check') {
    checkDraft(kit, id);
    return 'Draft and evidence agree. Owner approval is still a separate action.';
  }
  if (action === 'approve') return { approved: id, digest: checkDraft(kit, id, true) };
  if (action === 'incident') {
    saveIncident(kit, id);
    return 'Private incident entry saved. No replacement selected.';
  }
  if (action === 'freeze') return { digest: freezeSeries(kit) };
  if (action === 'clearance' || action === 'clear') return clearance(kit, id, action === 'clear');
  const records = recordsOf(kit);
  if (action === 'verify') return {
    sha256: kit.identity.sha256, kitDigest: hashFile(fromRoot(root, 'kit.json')), cards: kit.method.sessions.length,
    frozen: kit.freeze?.digest ?? null, approvals: records.length,
  };
  if (action === 'status') {
    const { cells, kind, pending, counted, missing, rehearsals, groups } = summarize(kit, records);
    return {
      rehearsals, kind, counted, missing, pending, groups,
      attempts: records.map(({ record, digest }) => ({ id: record.run, status: record.status, digest })),
      cells: cells.map(({ cell, state, eligible }) => ({ cell, state, eligible })),
    };
  }
  if (action === 'export') {
    assert.match(id, /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/, 'Use a new simple name inside exports');
    return { kind: exportCopies(kit, forPublication(kit, records), fromRoot(root, 'exports/' + id)), folder: 'exports/' + id };
  }
  throw new Error(usage);
}

try {
  const result = main(process.argv.slice(2));
  process.stdout.write(typeof result === 'string' ? result + '\n' : json(result));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
