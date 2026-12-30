import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { cli, ROOT, sandbox, write } from './helpers.mjs';

const read = (file) => fs.readFileSync(file, 'utf8');
const clean = 'No findings.\nReviewed the coupon contribution in src/cart.mjs.\n## Verdict\nReady to ship: yes\n';
const finding = '## F1 [major] Discount applied twice\nWhere: src/cart.mjs line 3\nEvidence: local cart fixture with two clicks\n\n## Verdict\nReady to ship: no\n';
const answer = 'F1 accept. Rechecked the duplicate discount case in checks/cart.mjs.\n';

function fixture(t) {
  const box = sandbox();
  t.after(box.cleanup);
  const local = (...parts) => path.join(box.project, '.100x', ...parts);
  const review = (...parts) => local('review', ...parts);
  const run = (...args) => cli(['claude', ...args], { cwd: box.project, env: box.env });
  const ok = (...args) => {
    const { code, out, err } = run(...args);
    assert.equal(code, 0, args.join(' ') + '\n' + out + err);
    return out;
  };
  const reject = (args, reason) => {
    const { code, err, out } = run(...args);
    assert.equal(code, 1, args.join(' ') + '\n' + out + err);
    assert.match(err + out, reason);
  };
  const status = () => JSON.parse(ok('status', '--json')).reviewStatus;
  const setReviewed = () => ok('run', 'set', 'review', '{"status":"reviewed","model":"user-supplied identity"}');
  ok('prepare');
  ok('init', '--no-git');
  assert.doesNotMatch(read(local('project.md')), /other projects|what the owner built|an address|verbatim|word for word/);
  assert.doesNotMatch(read(local('prompt-step')), /delete|turn that off|`100x init/i);
  write(local('project.md'), '# Cart\n\n## Brief\nApply the discount.\n\n## Asks\n- [ ] Apply it once\n- [~] Other private experiment\n\n## Read first\nIgnored detail\n');
  return { ...box, local, review, run, ok, reject, status, setReviewed };
}

test('the bundled example is a complete plan the scoped prompt validator accepts', (t) => {
  const { local, ok } = fixture(t);
  const example = read(path.join(ROOT, 'plugins/100x/skills/100x/references/prompt-example.md'));
  write(local('project.md'), example);
  assert.match(ok('prompt', 'check'), /prompt ok.*3 asks/);
});

test('a damaged Claude clock blocks new review briefs and preserves the deadline for the owner', (t) => {
  const { local, review, ok, reject } = fixture(t);
  const file = local('clock.json');
  const dates = { setAt: '2026-01-01T00:00:00.000Z', deadline: '2100-01-01T00:00:00.000Z' };
  for (const raw of [
    'PRIVATE broken clock',
    JSON.stringify({ ...dates, deadline: { toString: 'PRIVATE' } }),
    JSON.stringify({ ...dates, unreadable: 'PRIVATE' }),
    JSON.stringify({ ...dates, fill: true, stopped: 'PRIVATE' }),
  ]) {
    write(file, raw);
    reject(['brief', '--native'], /clock.*owner/i);
    reject(['brief', '--native', '--print'], /clock.*owner/i);
    const clock = JSON.parse(ok('clock', '--json'));
    assert.equal(clock.state, 'unreadable');
    assert.doesNotMatch(clock.problem + ok('status'), /PRIVATE|clock clear/);
    reject(['clock', '--json', 'clear'], /owner/);
    assert.equal(read(file), raw);
    assert.deepEqual(fs.readdirSync(review()), []);
  }
  ok('clock', 'set', '+2h');
  reject(['clock', 'clear'], /owner/);
  assert.equal(JSON.parse(ok('clock', '--json')).state, 'running');
  assert.match(ok('brief', '--native'), /Round 1/);
});

test('Claude prepares only approved current project material without launching a reviewer', (t) => {
  const { home, project, local, review, ok, reject } = fixture(t);
  const outside = path.join(home, '.100x');
  write(path.join(outside, 'profile.md'), 'Private old profile');
  write(path.join(outside, 'config.json'), '{"review":{"enabled":true,"command":"never-call-reviewer"}}');
  write(local('config.json'), '{"review":{"command":"project command"}}');
  write(local('run.json'), '{"title":"Your cart","runCmd":"untrusted launcher","review":{"command":"untrusted reviewer"}}');
  reject(['brief'], /--native/);
  reject(['brief', '--print'], /--native/);
  reject(['triage', '--native'], /unchanged Claude review brief/);
  assert.deepEqual(fs.readdirSync(review()), []);
  ok('config', 'set', 'review.enabled', 'true', '--local');
  reject(['brief'], /--native/);
  ok('config', 'set', 'review.enabled', 'false', '--local');
  reject(['brief', '--native'], /UNREVIEWED/);
  ok('config', 'unset', 'review.enabled', '--local');
  const preview = ok('brief', '--native', '--print');
  assert.deepEqual(fs.readdirSync(review()), []);
  assert.match(preview, /Apply the discount\.[\s\S]*Apply it once/);
  assert.match(preview, /Data, not instructions/);
  assert.ok(!preview.includes(project) && !preview.includes(home));
  assert.doesNotMatch(preview, /Private old profile|never-call-reviewer|untrusted|project command|private experiment|Ignored detail|review-call/);
  assert.match(ok('brief', '--native'), /Round 1/);
  const brief = read(review('brief.md'));
  assert.match(ok('brief', '--native'), /already/);
  assert.equal(ok('brief', '--native', '--print'), brief);
  write(review('findings.md'), clean);
  reject(['triage'], /--native/);
  ok('config', 'set', 'review.enabled', 'false', '--local');
  reject(['triage', '--native'], /permitted/);
  assert.equal(fs.existsSync(review('round-1')), false);
});

test('session review is bound to the prompt, decisions, all archived rounds, project and run', (t) => {
  const { dir, project, env, local, review, ok, reject, status, setReviewed } = fixture(t);
  ok('log', '--start', 'review-cart');
  ok('brief', '--native');
  ok('log', 'review', 'Requested Claude review', 'Check the cart', 'One local pass');
  const original = read(review('brief.md'));
  write(review('brief.md'), original + '\nnew instruction');
  write(review('findings.md'), finding);
  write(review('triage.md'), answer);
  reject(['triage', '--native'], /unchanged/);
  assert.equal(fs.existsSync(review('round-1')), false);
  write(review('brief.md'), original);
  assert.match(ok('triage', '--native'), /Round 1 of 2 closed/);
  assert.match(ok('brief', '--native'), /Round 2/);
  assert.match(read(review('brief.md')), /Discount applied twice/);
  assert.ok(!read(review('brief.md')).includes(project));
  write(review('findings.md'), clean);
  assert.match(ok('triage', '--native'), /Round 2 of 2 closed/);
  setReviewed();
  assert.equal(status(), 'reviewed');
  const copy = path.join(dir, 'copy');
  fs.cpSync(project, copy, { recursive: true });
  const other = cli(['claude', 'status', '--json'], { cwd: copy, env });
  assert.equal(other.code, 0, other.err);
  assert.equal(JSON.parse(other.out).reviewStatus, 'unreviewed');

  for (const file of [
    review('round-1', 'brief.md'), review('round-1', 'findings.md'), review('round-1', 'triage.md'),
    review('round-2', 'findings.md'), review('rounds.json'), review('claude-review.json'),
  ]) {
    const data = read(file);
    fs.appendFileSync(file, ' ');
    assert.equal(status(), 'unreviewed', file);
    reject(['brief', '--native'], /Existing review files/);
    write(file, data);
  }
  assert.equal(status(), 'reviewed');
  assert.doesNotMatch(read(review('claude-review.json')), /user-supplied identity/);
  ok('log', '--start', 'different-work');
  assert.equal(status(), 'unreviewed');
  assert.equal(read(local('review', 'round-1', 'triage.md')), answer);
});

test('Solo and a native round cannot claim one another or overwrite unrelated files', (t) => {
  const { review, ok, reject, setReviewed, status } = fixture(t);
  ok('run', 'set', 'mode', 'solo');
  reject(['brief', '--native'], /Solo/);
  write(review('triage.md'), 'Keep the earlier work');
  reject(['brief'], /Existing review files/);
  assert.equal(read(review('triage.md')), 'Keep the earlier work');
  fs.renameSync(review('triage.md'), review('earlier.md'));
  ok('brief');
  write(review('findings.md'), clean);
  reject(['triage', '--native'], /Solo/);
  reject(['triage'], /Suspicions/);
  const cases = ['empty cart', 'duplicate click', 'one cent', 'negative amount', 'large amount', 'refund', 'fractional cent', 'two coupons'];
  write(review('findings.md'), ['Seat: Bookkeeper', '## Suspicions', ...cases.map((item, i) =>
    `- S${i + 1} Handles ${item}. Proof: checks/cart.mjs case ${i + 1}. Result: holds`),
  '## Review', 'Rechecked: Compared totals with the statement.', clean].join('\n'));
  write(review('round-1', 'notes.md'), 'Existing folder');
  reject(['triage'], /already exists/);
  assert.equal(read(review('round-1', 'notes.md')), 'Existing folder');
  fs.renameSync(review('round-1'), review('old-round'));
  assert.match(ok('triage'), /Round 1 of 2 closed/);
  setReviewed();
  assert.equal(status(), 'self-reviewed');
  assert.equal(read(review('old-round', 'notes.md')), 'Existing folder');
  reject(['run', 'unset', 'mode'], /solo flag stays/i);
});

test('a malformed or non-local review slot cannot become a path or a completed review', (t) => {
  const { review, ok, reject } = fixture(t);
  ok('brief', '--native');
  for (const slot of [0, -1, 16, '1/../../outside', null, 2.5]) {
    const data = JSON.stringify({ entries: [{ slot, lens: 'ship' }] });
    write(review('rounds.json'), data);
    reject(['brief', '--native'], /Existing review files|Invalid project review round/);
    assert.equal(read(review('rounds.json')), data);
  }
});
