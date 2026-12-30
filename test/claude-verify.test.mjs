import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { readHistory, readLedger, writeLedger } from '../lib/verify.mjs';
import { cli, noFileLinks, sandbox, symlink, write } from './helpers.mjs';

const ID = 'cart-total';
const ARGV = JSON.stringify(['node', 'checks/cart.mjs']);
const ADD = ['add', ID, '--kind', 'invariant', '--property', 'A cart total is always nonnegative', '--level', 'exhaustive'];
const EVIDENCE = 'The current checker is the inspected local Node test.';

function succeeds(result) {
  assert.equal(result.code, 0, result.out + result.err);
  return result.out;
}

function refused(result, reason) {
  assert.equal(result.code, 1, result.out + result.err);
  assert.match(result.out + result.err, reason);
}

function fixture(t) {
  const box = sandbox();
  t.after(box.cleanup);
  const at = (...parts) => path.join(box.project, ...parts);
  const invoke = (...args) => cli(args, { cwd: box.project, env: { ...box.env, LEDGER_CHECK_SECRET: 'parent-only' } });
  const verify = (...args) => invoke('claude', 'verify', ...args);
  const stage = () => invoke('claude', 'finish', '--check', '--stage', 'must-not-break');
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Tester', '-c', 'user.email=test@example.test', ...args], {
    cwd: box.project, env: { ...process.env, ...box.env }, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8',
  }).trim();
  const cover = 'src/cart.mjs';
  write(at(cover), 'export const total = 0;\n');
  write(at('checks/cart.mjs'), 'import assert from "node:assert/strict";\nimport { total } from "../src/cart.mjs";\nassert.ok(total >= 0);\n');
  git('init', '-q', '-b', 'main');
  git('add', '--', cover);
  git('commit', '-qm', 'Cart fixture');
  const add = (argv = ARGV, covers = cover) => verify(...ADD, '--covers', covers, '--argv', argv);
  const run = (argv = ARGV) => verify('run', ID, '--argv', argv);
  return { box, at, invoke, verify, stage, git, cover, add, run };
}

test('scoped property evidence keeps the red, stale and sync gates', (t) => {
  const { at, verify, stage, cover, add, run } = fixture(t);
  write(at('.100x/run.json'), JSON.stringify({ mustNotBreak: { kind: 'properties' }, polishPasses: 0, matrixSkipped: 'This example has no screen.' }));
  succeeds(verify('waive', 'checks/cart.mjs', '--why', 'This file runs the check and contains no application logic.'));
  assert.match(succeeds(add()), /added cart-total/);
  refused(stage(), /property cart-total is unchecked/);
  assert.match(succeeds(run()), /pass {2}cart-total/);
  refused(verify('status'), /unproven.*cart-total.*no failing run/);
  refused(stage(), /property cart-total is unproven/);
  write(at('verify/red/cart-total.txt'), 'FAIL cart total was negative\n');
  assert.match(succeeds(verify('status')), /^holds\s+cart-total/m);
  assert.match(succeeds(stage()), /must-not-break gate passed/);
  assert.match(succeeds(verify('cover', cover)), /covered\s+src\/cart\.mjs\s+by cart-total/);

  fs.appendFileSync(at(cover), '// Reviewed change\n');
  refused(stage(), /property cart-total is stale.*100x claude verify run/);
  refused(verify('sync', ID, '--note', EVIDENCE), /changed after the last green run/);
  succeeds(run());
  succeeds(verify('sync', ID, '--note', EVIDENCE));
  assert.match(succeeds(stage()), /must-not-break gate passed/);
  assert.deepEqual(readHistory(at()).map((row) => row.event), ['waive', 'add', 'run', 'run', 'sync']);
});

test('scoped runs keep command arguments and check output out of their ledger', (t) => {
  const { at, add, run, verify } = fixture(t);
  const literal = '$(touch SHOULD-NOT-EXIST); literal-argument';
  const args = JSON.stringify(['node', 'checks/cart.mjs', literal]);
  write(at('checks/cart.mjs'), `
import assert from 'node:assert/strict';
assert.equal(process.env.LEDGER_CHECK_SECRET, undefined);
assert.deepEqual(process.argv.slice(2), [${JSON.stringify(literal)}]);
console.log('child-output-should-stay-private');
`);
  succeeds(add(args));
  refused(run(), /differs from the arguments registered/);
  for (const result of [run(args), verify('history', ID)]) {
    assert.doesNotMatch(succeeds(result), /child-output-should-stay-private|literal-argument/);
  }
  for (const file of ['ledger.tsv', 'history.tsv']) {
    assert.doesNotMatch(fs.readFileSync(at('verify', file), 'utf8'), /child-output-should-stay-private|literal-argument|\["node"/);
  }
  assert.match(readLedger(at())[0].command, /^claude-argv-v1:[0-9a-f]{64}$/);
  assert.equal(fs.existsSync(at('SHOULD-NOT-EXIST')), false);
});

test('scoped runs enforce checker markers and refuse covered files moving during a run', (t) => {
  const { at, add, run, verify } = fixture(t);
  succeeds(add());
  write(at('checks/cart.mjs'), 'console.log("BOUNDED limit reached");\n');
  refused(run(), /exhaustive.*reported BOUNDED/);
  succeeds(verify('amend', ID, '--level', 'bounded', '--evidence', 'The model intentionally stops at a finite search limit.'));
  succeeds(run());
  write(at('checks/cart.mjs'), 'console.log("FAIL example");\n');
  refused(run(), /exit 0 but the output has a FAIL line/);
  const before = fs.readFileSync(at('verify/history.tsv'), 'utf8');
  write(at('checks/cart.mjs'), 'import fs from "node:fs";\nfs.appendFileSync("src/cart.mjs", "// Changed during the check\\n");\n');
  refused(run(), /changed during the check/);
  assert.equal(readLedger(at())[0].status, 'broken');
  assert.equal(fs.readFileSync(at('verify/history.tsv'), 'utf8'), before);
});

test('scoped ledger requires explicit per-property execution and can migrate a legacy command', (t) => {
  const { at, box, invoke, verify, cover, add, run } = fixture(t);
  write(at('checks/old.mjs'), 'import fs from "node:fs";\nfs.writeFileSync("old-check-ran", "yes");\n');
  succeeds(invoke('verify', ...ADD, '--covers', cover, '--command', 'node checks/old.mjs'));
  refused(verify('run'), /exactly one property id/);
  refused(verify('run', ID), /explicit --argv/);
  refused(verify('run', ID, '--all', '--argv', ARGV), /--all/);
  refused(verify('run', ID, '--run', 'node checks/old.mjs'), /--run/);
  refused(verify('status', '--root=' + box.home), /--root/);
  refused(verify('mutate', ID), /supports/);
  refused(run(), /amend.*explicit --argv/);
  assert.equal(fs.existsSync(at('old-check-ran')), false);
  assert.equal(readLedger(at())[0].status, 'unchecked');
  refused(verify('amend', ID, '--argv', JSON.stringify(['node', '-e', 'process.exit(0)']), '--evidence', EVIDENCE), /--argv/);
  refused(add(JSON.stringify(['sh', '-c', 'exit 0'])), /--argv/);

  succeeds(verify('amend', ID, '--argv', ARGV, '--evidence', EVIDENCE));
  succeeds(run());
  refused(invoke('verify', 'run', ID), /explicit arguments/);
  refused(invoke('verify', 'mutate', '--all'), /explicit arguments/);
  assert.equal(fs.existsSync(at('old-check-ran')), false);
});

test('scoped status, finish and stage validation deny external stored paths and invalid ids', (t) => {
  const { at, box, invoke, verify, stage, add, run } = fixture(t);
  const external = path.join(box.dir, 'external.txt');
  write(external, 'FAIL external-sentinel\n');
  refused(add(ARGV, '../external.txt'), /relative to the selected Claude project/);
  refused(verify('cover', external), /leaves the selected Claude project/);
  refused(verify('waive', external, '--why', 'A file with no property to state'), /leaves the selected Claude project/);
  refused(add(JSON.stringify(['node', external])), /leaves the selected Claude project/);
  write(at('.100x/run.json'), JSON.stringify({ mustNotBreak: { kind: 'properties' }, polishPasses: 0, matrixSkipped: 'This example has no screen.' }));
  write(at('.100x/project.md'), '# Cart\n\n## Asks\n- [x] Check the cart total\n');
  succeeds(add());
  succeeds(run());
  const [saved] = readLedger(at());
  writeLedger(at(), [{ ...saved, id: '../../../external', red: '' }]);
  refused(verify('status'), /Property ids must be lowercase/);
  refused(stage(), /Property ids must be lowercase/);
  writeLedger(at(), [{ ...saved, red: '../external.txt' }]);
  refused(verify('status'), /inside verify\/red/);
  refused(stage(), /inside verify\/red/);
  writeLedger(at(), [{ ...saved, kind: 'waived', covers: '../external.txt', red: '' }]);
  refused(invoke('claude', 'finish', '--check'), /relative to the selected Claude project/);
  assert.equal(fs.readFileSync(external, 'utf8'), 'FAIL external-sentinel\n');
});

test('scoped ledger refuses linked cover components and linked evidence', { skip: noFileLinks }, (t) => {
  const { at, box, verify, add, run } = fixture(t);
  const dir = path.join(box.dir, 'elsewhere');
  write(path.join(dir, 'external.mjs'), 'export const secret = "outside";\n');
  symlink(dir, at('src/linked'));
  refused(add(ARGV, 'src/linked/external.mjs'), /without links/);
  refused(add(ARGV, 'src'), /without links/);
  succeeds(add());
  succeeds(run());
  const external = path.join(dir, 'red.txt');
  write(external, 'FAIL outside evidence\n');
  fs.mkdirSync(at('verify/red'));
  fs.linkSync(external, at('verify/red/cart-total.txt'));
  refused(verify('status'), /without links/);
  assert.equal(fs.readFileSync(external, 'utf8'), 'FAIL outside evidence\n');
});

test('scoped coverage lists tracked, changed and untracked code with no false clean result', (t) => {
  const { at, git, verify, cover, add } = fixture(t);
  succeeds(add());
  succeeds(verify('waive', 'checks/cart.mjs', '--why', 'This is only a local test fixture.'));
  succeeds(verify('gaps'));
  git('checkout', '-qb', 'branch');
  write(at('src/commit.mjs'), 'export const committed = true;\n');
  git('add', 'src/commit.mjs');
  git('commit', '-qm', 'Committed change');
  write(at('src/stage.mjs'), 'export const staged = true;\n');
  git('add', 'src/stage.mjs');
  fs.appendFileSync(at(cover), '// Working change\n');
  write(at('src/untracked.mjs'), 'export const untracked = true;\n');
  write(at('src/ignored.mjs'), 'export const ignored = true;\n');
  fs.appendFileSync(at('.git/info/exclude'), '\n/src/ignored.mjs\n');
  const result = verify('gaps', '--base', 'main');
  assert.equal(result.code, 1, result.err + result.out);
  for (const file of [cover, 'src/commit.mjs', 'src/stage.mjs', 'src/untracked.mjs']) assert.ok(result.out.includes(file), result.out);
  assert.doesNotMatch(result.out, /ignored\.mjs|coverage could not be established/);
  refused(verify('gaps', '--base', 'missing-revision'), /coverage could not be established/);
});
