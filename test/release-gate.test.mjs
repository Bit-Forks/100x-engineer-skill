import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyRelease } from '../scripts/release-gate.mjs';

const REPO = 'studio/tool';
const REF = 'refs/tags/v1.2.3-beta.1';
const SHA = '1'.repeat(40);
const HEAD = '2'.repeat(40);
const BASE = '3'.repeat(40);
const OTHER = '4'.repeat(40);
const TAG_OBJECT = '5'.repeat(40);
const APPROVED_AT = '2026-01-01T10:00:00Z';
const MERGED_AT = '2026-01-01T11:00:00Z';
const LATER = '2026-01-01T12:00:00Z';
const REPO_INFO = { full_name: REPO };
const OWNER = { login: 'other-owner', type: 'User' };
const AUTHOR = { login: 'pr-author', type: 'User' };
const SUCCESS = { status: 'completed', conclusion: 'success' };
const PR = 42;
const CI_RUN = 123;
const CODEOWNERS = '/contents/.github/CODEOWNERS';
const CI_RUNS = '/actions/workflows/ci.yml/runs';
const CI_JOBS = `/actions/runs/${CI_RUN}/attempts/2/jobs`;
const CHECKS = `/commits/${HEAD}/check-runs`;
const PULLS = `/commits/${SHA}/pulls`;
const REF_PATH = '/git/ref/tags/v1.2.3-beta.1';
const REVIEWS = `/pulls/${PR}/reviews`;

function fixture() {
  const pull = {
    number: PR, state: 'closed', merged: true, draft: false, merged_at: MERGED_AT, merge_commit_sha: SHA,
    base: { ref: 'main', repo: REPO_INFO }, head: { sha: HEAD }, user: AUTHOR,
  };
  const run = {
    id: CI_RUN, run_number: 4, run_attempt: 2, path: '.github/workflows/ci.yml@main',
    event: 'push', head_branch: 'main', head_sha: SHA, repository: REPO_INFO, head_repository: REPO_INFO,
    ...SUCCESS,
  };
  const job = (name, commands) => ({
    name, run_id: CI_RUN, head_sha: SHA, ...SUCCESS,
    steps: commands.map((command) => ({ name: `Run ${command}`, ...SUCCESS })),
  });
  const matrix = ['ubuntu-latest, 22', 'ubuntu-latest, 24', 'macos-latest, 22', 'macos-latest, 24', 'windows-latest, 22'];
  const jobs = [
    ...matrix.map((leg) => job(`test (${leg})`, ['npm run test:fast', 'node scripts/test-packed-install.mjs', 'node bin/100x.mjs validate --prose'])),
    job('lint', ['npm run lint']),
    job('skill-lint', ['node scripts/skill-lint.mjs']),
    job('scorecard', ['node scripts/scorecard-gate.mjs --mode local']),
    job('coderabbit', ['node scripts/coderabbit-gate.mjs --sha "$HEAD_SHA" --pr "$PR_NUMBER" --timeout 2100']),
    job('ci-green', ['node scripts/ci-green.mjs --expect test,lint,skill-lint,scorecard,coderabbit']),
  ];
  const check = {
    id: 21, app: { slug: 'coderabbitai' }, name: 'CodeRabbit', head_sha: HEAD,
    pull_requests: [{ number: PR, head: { sha: HEAD } }],
    output: { title: 'Finished' }, completed_at: APPROVED_AT, ...SUCCESS,
  };
  const review = { user: OWNER, state: 'APPROVED', commit_id: HEAD, submitted_at: APPROVED_AT };
  const responses = {
    [REF_PATH]: { ref: REF, object: { type: 'commit', sha: SHA } },
    '/git/ref/heads/main': { ref: 'refs/heads/main', object: { type: 'commit', sha: SHA } },
    [`/git/commits/${SHA}`]: { sha: SHA, parents: [{ sha: BASE }] },
    [PULLS]: [pull],
    [`/pulls/${PR}`]: pull,
    [CI_RUNS]: { total_count: 1, workflow_runs: [run] },
    [CI_JOBS]: { total_count: jobs.length, jobs },
    [REVIEWS]: [review],
    [CHECKS]: { total_count: 1, check_runs: [check] },
    '/rules/branches/main': [{ type: 'pull_request', parameters: { require_code_owner_review: true, required_approving_review_count: 1 } }],
    [CODEOWNERS]: { type: 'file', encoding: 'base64', content: Buffer.from('# Both owners\n* @pr-author @other-owner\n').toString('base64') },
    '/collaborators/other-owner/permission': { user: OWNER, permission: 'write' },
  };
  const calls = [];
  async function fetchImpl(url) {
    const request = new URL(url);
    assert.equal(request.origin, 'https://api.github.com');
    assert.match(request.pathname, new RegExp(`^/repos/${REPO}/`));
    const route = request.pathname.slice(`/repos/${REPO}`.length);
    calls.push(route);
    if (route === CODEOWNERS) assert.equal(request.searchParams.get('ref'), BASE);
    if (route === CI_RUNS) {
      assert.equal(request.searchParams.get('event'), 'push');
      assert.equal(request.searchParams.get('branch'), 'main');
      assert.equal(request.searchParams.get('head_sha'), SHA);
    }
    if (route === CHECKS) assert.equal(request.searchParams.get('filter'), 'all');
    const response = responses[route];
    if (!response) return { ok: false, status: 404 };
    return { ok: true, json: async () => typeof response === 'function' ? response(request.searchParams) : response };
  }
  const verify = (fields = {}) => verifyRelease({ repo: REPO, sha: SHA, ref: REF, event: 'push', token: 'fixture', fetchImpl, ...fields });
  return { responses, calls, pull, run, jobs, check, review, verify };
}

test('a squash-merged revision uses its main CI and distinct PR head reviews', async () => {
  const f = fixture();
  assert.deepEqual(await f.verify(), { revision: SHA, tagObject: SHA, run: CI_RUN, pull: PR, approved: ['other-owner'] });
  assert.ok(f.calls.includes(CI_JOBS));
  assert.ok(f.calls.includes(CHECKS));
  assert.ok(f.calls.includes(CODEOWNERS));
});

test('an annotated tag resolves to the same approved commit, including for a merge commit', async () => {
  const f = fixture();
  f.responses[REF_PATH].object = { type: 'tag', sha: TAG_OBJECT };
  f.responses[`/git/tags/${TAG_OBJECT}`] = { sha: TAG_OBJECT, object: { type: 'commit', sha: SHA } };
  f.responses[`/git/commits/${SHA}`].parents.push({ sha: HEAD });
  assert.equal((await f.verify({ sha: TAG_OBJECT })).tagObject, TAG_OBJECT);
  f.responses[`/git/commits/${SHA}`].parents[1].sha = OTHER;
  await assert.rejects(f.verify(), /main-side parent/);
});

test('dispatch, nonrelease refs, bad hashes, moved tags and stale main revisions fail closed', async () => {
  const f = fixture();
  await assert.rejects(f.verify({ event: 'workflow_dispatch' }), /pushed v<version> tag/);
  await assert.rejects(f.verify({ ref: 'refs/heads/main' }), /pushed v<version> tag/);
  await assert.rejects(f.verify({ sha: '123abc' }), /full commit SHA/);
  assert.deepEqual(f.calls, []);
  await assert.rejects(f.verify({ sha: OTHER }), /tag no longer matches/);
  f.responses['/git/ref/heads/main'].object.sha = OTHER;
  await assert.rejects(f.verify(), /current main revision/);
  f.responses[REF_PATH].object.sha = 'bad-remote-hash';
  await assert.rejects(f.verify(), /exact release tag/);
});

test('a direct push, unrelated merge, foreign repository or unknown pull head cannot establish origin', async () => {
  const f = fixture();
  f.responses[PULLS] = [];
  await assert.rejects(f.verify(), /originating merged pull request/);
  f.responses[PULLS] = [{ ...f.pull, merge_commit_sha: OTHER }];
  await assert.rejects(f.verify(), /originating merged pull request/);
  f.responses[PULLS] = [{ ...f.pull, base: { ref: 'main', repo: { full_name: 'fork/tool' } } }];
  await assert.rejects(f.verify(), /originating merged pull request/);
  f.responses[PULLS] = [{ ...f.pull }];
  f.pull.head.sha = '';
  await assert.rejects(f.verify(), /final head/);
});

test('an older successful run cannot supersede a newer failed run or a different workflow, branch or revision', async () => {
  const f = fixture();
  const candidates = f.responses[CI_RUNS];
  candidates.workflow_runs.push({ ...f.run, run_number: 5, conclusion: 'failure' });
  candidates.total_count = 2;
  await assert.rejects(f.verify(), /CI on the release revision is failure/);
  candidates.workflow_runs.pop();
  candidates.total_count = 1;
  for (const [field, value] of [['event', 'pull_request'], ['path', '.github/workflows/similar.yml'], ['head_branch', 'unrelated'], ['head_sha', OTHER], ['head_repository', { full_name: 'fork/tool' }]]) {
    const previous = f.run[field];
    f.run[field] = value;
    await assert.rejects(f.verify(), /No CI push run from this repository on the exact main revision/);
    f.run[field] = previous;
  }
});

test('every job and required matrix step must succeed in the same full CI attempt', async () => {
  const f = fixture();
  for (const conclusion of ['skipped', 'neutral', 'failure', 'cancelled']) {
    f.jobs[0].conclusion = conclusion;
    await assert.rejects(f.verify(), /CI job test \(ubuntu-latest, 22\) did not complete successfully/);
  }
  f.jobs[0].conclusion = 'success';
  f.jobs[0].head_sha = OTHER;
  await assert.rejects(f.verify(), /on that run and revision/);
  f.jobs[0].head_sha = SHA;
  f.jobs[0].steps[1].conclusion = 'skipped';
  await assert.rejects(f.verify(), /did not complete Run node scripts\/test-packed-install\.mjs/);
  f.jobs[0].steps[1].conclusion = 'success';
  f.jobs.splice(4, 1);
  await assert.rejects(f.verify(), /returned an incomplete list/);
  f.responses[CI_JOBS].total_count -= 1;
  await assert.rejects(f.verify(), /missing test \(windows-latest, 22\)/);
});

test('CodeRabbit must be genuine, successful and linked to this PR head before merge', async () => {
  const f = fixture();
  for (const [field, value] of [['app', { slug: 'imitation' }], ['head_sha', OTHER], ['pull_requests', [{ number: 12, head: { sha: HEAD } }]]]) {
    const previous = f.check[field];
    f.check[field] = value;
    await assert.rejects(f.verify(), /Missing a real CodeRabbit check/);
    f.check[field] = previous;
  }
  f.check.completed_at = LATER;
  await assert.rejects(f.verify(), /must finish successfully before merge/);
  f.check.completed_at = APPROVED_AT;
  const checks = f.responses[CHECKS];
  checks.check_runs.push({ ...f.check, id: 22, output: { title: 'Review skipped: bot user not eligible for review' }, conclusion: 'skipped' });
  checks.total_count += 1;
  await assert.rejects(f.verify(), /must finish successfully before merge/);
  checks.check_runs.pop();
  checks.total_count -= 1;
  f.check.pull_requests = [];
  const bot = { user: { login: 'coderabbitai[bot]', type: 'Bot' }, state: 'COMMENTED', commit_id: HEAD, submitted_at: APPROVED_AT };
  f.responses[REVIEWS].push(bot);
  await f.verify();
  f.check.pull_requests = [{ number: 12, head: { sha: HEAD } }];
  await assert.rejects(f.verify(), /Missing a real CodeRabbit check/);
  f.check.pull_requests = [];
  bot.state = 'CHANGES_REQUESTED';
  await assert.rejects(f.verify(), /changes requested/);
});

test('a clean CodeRabbit review can link its exact PR in the check details', async () => {
  const f = fixture();
  f.check.pull_requests = [];
  const details = `https://app.coderabbit.ai/change-stack/Studio/Tool/pull/${PR}?scope=review`;
  f.check.details_url = details;
  await f.verify();

  for (const url of [
    '',
    details.replace('https:', 'http:'),
    details.replace('app.coderabbit.ai', 'app.coderabbit.ai.example.org'),
    details.replace('app.coderabbit.ai', 'user@app.coderabbit.ai'),
    details.replace('Studio/Tool', 'another/tool'),
    details.replace(`/pull/${PR}`, `/pull/${PR}0`),
  ]) {
    f.check.details_url = url;
    await assert.rejects(f.verify(), /Missing a real CodeRabbit check/);
  }

  f.check.details_url = details;
  f.check.pull_requests = [{ number: 12, head: { sha: HEAD } }];
  await assert.rejects(f.verify(), /Missing a real CodeRabbit check/);
  f.check.pull_requests = [];
  f.check.app.slug = 'imitation';
  await assert.rejects(f.verify(), /Missing a real CodeRabbit check/);
});

test('the latest code-owner approval needs the final head, premerge date and current write access', async () => {
  const f = fixture();
  for (const patch of [{ commit_id: OTHER }, { submitted_at: LATER }, { state: 'DISMISSED' }, { user: AUTHOR }, { user: { login: 'guest', type: 'User' } }, { user: { ...OWNER, type: 'Bot' } }]) {
    f.responses[REVIEWS] = [{ ...f.review, ...patch }];
    await assert.rejects(f.verify(), /required code-owner approval/);
  }
  f.responses[REVIEWS] = [f.review, { ...f.review, state: 'COMMENTED' }];
  await f.verify();
  f.responses[REVIEWS].push({ ...f.review, state: 'CHANGES_REQUESTED' });
  await assert.rejects(f.verify(), /open changes-requested review/);
  f.responses[REVIEWS].pop();
  f.responses['/collaborators/other-owner/permission'].permission = 'read';
  await assert.rejects(f.verify(), /required code-owner approval/);
  f.responses['/rules/branches/main'] = [];
  await assert.rejects(f.verify(), /no active ruleset/);
});

test('a missing GitHub response or a later page with a dismissed review fails closed', async () => {
  const f = fixture();
  delete f.responses[CI_JOBS];
  await assert.rejects(f.verify(), /returned 404/);
  f.responses[CI_JOBS] = { total_count: f.jobs.length, jobs: f.jobs };
  f.responses[REVIEWS] = (query) => query.get('page') === '1'
    ? [f.review, ...Array.from({ length: 99 }, () => ({ ...f.review, state: 'COMMENTED' }))]
    : [{ ...f.review, state: 'DISMISSED' }];
  await assert.rejects(f.verify(), /required code-owner approval/);
});
