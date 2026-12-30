import fs from 'node:fs';
import path from 'node:path';
import { readClaudeEvidence } from './claude-evidence.mjs';
import { inClaude } from './claude-scope.mjs';
import { CliError } from './errors.mjs';
import { posix } from './paths.mjs';
import { readAsks, runRows, stateFile } from './project.mjs';
import { buildReceipt, listProofs, receiptFile, stateOf } from './proof.mjs';

// A small proof can be the only state in this project. A full run always takes
// precedence, including the planning stage before it has written run.json.
export function receiptContext(root) {
  if (!inClaude() || fs.existsSync(stateFile(root, 'run.json'))) return null;
  if (runRows(root).length || readAsks(root).asks.length) return null;
  const proofs = listProofs(root);
  const proof = proofs.at(-1);
  if (!proof) return null;
  const state = stateOf(proof);
  const updatedAt = proof.dropped?.at ?? proof.finishedAt ?? proof.tries.at(-1)?.at ?? proof.startedAt;
  let receipt = null;
  let text = null;
  if (state === 'proven') {
    const file = receiptFile(root, proof.id);
    text = buildReceipt(proof, { full: true });
    const size = Buffer.byteLength(text);
    if (fs.lstatSync(file, { throwIfNoEntry: false })?.size !== size || !readClaudeEvidence(file, size).equals(Buffer.from(text))) {
      throw new CliError('The saved receipt is missing or changed. Use 100x claude proof show --id ' + proof.id + ' to read the signed facts.');
    }
    receipt = posix(path.relative(root, file));
  }
  const status = {
    name: path.basename(root), root, stage: 'Proof', id: proof.id, state,
    proofCount: proofs.length, tries: proof.tries.length, finished: state === 'proven',
    startedAt: proof.startedAt, updatedAt, finishedAt: proof.finishedAt ?? null,
    reviewStatus: proof.review?.native ? 'reviewed' : 'unreviewed', receipt,
  };
  return { status, text };
}

export function describeReceipt(status) {
  const review = status.reviewStatus === 'reviewed' ? 'Claude review reported by the session' : 'UNREVIEWED';
  return [
    `Proof      ${status.id}  ${status.state}`,
    `Tries      ${status.tries}`,
    `Review     ${review}`,
    `Updated    ${status.updatedAt}`,
    status.receipt ? `Receipt    ${status.receipt}` : 'No receipt yet',
  ].join('\n');
}
