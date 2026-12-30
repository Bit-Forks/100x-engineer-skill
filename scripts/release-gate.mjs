import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge as judgeCodeRabbit } from './coderabbit-gate.mjs';
import { plain } from './plain.mjs';

const SHA = /^[0-9a-f]{40}$/;
const TAG = /^refs\/tags\/v\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const LOGIN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i;
const CI = '.github/workflows/ci.yml';
const MATRIX = [
  'test (ubuntu-latest, 22)', 'test (ubuntu-latest, 24)',
  'test (macos-latest, 22)', 'test (macos-latest, 24)',
  'test (windows-latest, 22)',
];
const TEST_STEPS = [
  'Run npm run test:fast',
  'Run node scripts/test-packed-install.mjs',
  'Run node bin/100x.mjs validate --prose',
];
const REQUIRED_JOBS = new Map([
  ...MATRIX.map((leg) => [leg, TEST_STEPS]),
  ['lint', ['Run npm run lint']],
  ['skill-lint', ['Run node scripts/skill-lint.mjs']],
  ['scorecard', ['Run node scripts/scorecard-gate.mjs --mode local']],
  ['coderabbit', ['Run node scripts/coderabbit-gate.mjs --sha "$HEAD_SHA" --pr "$PR_NUMBER" --timeout 2100']],
  ['ci-green', ['Run node scripts/ci-green.mjs --expect test,lint,skill-lint,scorecard,coderabbit']],
]);

function requireEvidence(ok, message) {
  if (!ok) throw new Error(message);
}

const gitHubId = (id) => Number.isSafeInteger(id) && id > 0;
const completed = (entry) => entry?.status === 'completed' && entry.conclusion === 'success';
const account = (user) => user?.login?.toLowerCase();
const repository = (record) => record?.full_name?.toLowerCase();

function gitHub({ repo, token, fetchImpl }) {
  async function get(route) {
    // Only repository API paths and the query parameters used by this gate.
    if (!/^\/[A-Za-z0-9._/-]+(?:\?[A-Za-z0-9_=&]+)?$/.test(route) || route.split('/').some(part => part === '.' || part === '..')) {
      throw new Error('Invalid release evidence route.');
    }
    const response = await fetchImpl(`https://api.github.com/repos/${repo}${route}`, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
    });
    requireEvidence(response.ok, `GitHub ${route} returned ${response.status}.`);
    return response.json();
  }

  async function list(route, field) {
    const all = [];
    const separator = route.includes('?') ? '&' : '?';
    for (let page = 1; page <= 20; page += 1) {
      const body = await get(`${route}${separator}per_page=100&page=${page}`);
      const items = field ? body?.[field] : body;
      requireEvidence(Array.isArray(items), `GitHub ${route} did not return a list.`);
      all.push(...items);
      if (items.length < 100) {
        requireEvidence(!field || body.total_count === all.length, `GitHub ${route} returned an incomplete list.`);
        return all;
      }
    }
    throw new Error(`GitHub ${route} returned too many entries to verify.`);
  }

  return { get, list };
}

async function tagTarget(api, ref) {
  const tag = await api.get(`/git/ref/${ref.slice('refs/'.length)}`);
  requireEvidence(tag?.ref === ref && SHA.test(tag.object?.sha), 'GitHub did not return the exact release tag.');
  let object = tag.object;
  // Annotated tags name a tag object, which has to be peeled before comparison with main.
  for (let depth = 0; object?.type === 'tag' && depth < 5; depth += 1) {
    requireEvidence(SHA.test(object.sha), 'The release tag points to an invalid Git object.');
    const annotated = await api.get(`/git/tags/${object.sha}`);
    requireEvidence(annotated?.sha === object.sha, 'GitHub did not return the requested annotated tag.');
    object = annotated.object;
  }
  requireEvidence(object?.type === 'commit' && SHA.test(object.sha), 'The release tag does not resolve to a commit.');
  return { revision: object.sha, tagObject: tag.object.sha };
}

async function mainCi(api, repo, revision) {
  const runs = await api.list(`/actions/workflows/ci.yml/runs?event=push&branch=main&head_sha=${revision}`, 'workflow_runs');
  requireEvidence(runs.every((run) => gitHubId(run?.run_number)), 'GitHub returned an invalid CI run number.');
  const run = runs.sort((a, b) => b.run_number - a.run_number)[0];
  requireEvidence(run?.path?.split('@')[0] === CI && run.event === 'push' && run.head_branch === 'main'
    && run.head_sha === revision && repository(run.repository) === repo && repository(run.head_repository) === repo
    && gitHubId(run.id) && gitHubId(run.run_attempt), 'No CI push run from this repository on the exact main revision.');
  requireEvidence(completed(run), `CI on the release revision is ${run.conclusion ?? run.status}, not successful.`);

  const jobs = await api.list(`/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs`, 'jobs');
  const byName = new Map();
  for (const job of jobs) {
    requireEvidence(job?.run_id === run.id && job.head_sha === revision && completed(job) && !byName.has(job.name),
      `CI job ${job?.name ?? '(unknown)'} did not complete successfully on that run and revision.`);
    byName.set(job.name, job);
  }
  for (const [name, steps] of REQUIRED_JOBS) {
    const job = byName.get(name);
    requireEvidence(job, `CI attempt is missing ${name}. A full run is required.`);
    for (const step of steps) {
      const matches = job.steps?.filter((item) => item?.name === step);
      requireEvidence(matches?.length === 1 && completed(matches[0]), `CI job ${name} did not complete ${step}.`);
    }
  }
  return run.id;
}

async function mergedPull(api, repo, revision) {
  const isOrigin = (pull) => pull?.merge_commit_sha === revision && pull.state === 'closed' && !!pull.merged_at
    && pull.base?.ref === 'main' && repository(pull.base.repo) === repo;
  const pulls = (await api.list(`/commits/${revision}/pulls`)).filter(isOrigin);
  requireEvidence(pulls.length === 1 && gitHubId(pulls[0].number), 'The release revision needs one originating merged pull request into this repository’s main.');
  const pull = await api.get(`/pulls/${pulls[0].number}`);
  requireEvidence(isOrigin(pull) && pull.number === pulls[0].number && pull.merged === true && pull.draft === false
    && SHA.test(pull.head?.sha) && account(pull.user) && Number.isFinite(Date.parse(pull.merged_at)), 'GitHub did not confirm the originating pull request and its final head.');
  return pull;
}

async function codeOwners(api, revision, pull) {
  const commit = await api.get(`/git/commits/${revision}`);
  const parents = commit?.parents;
  requireEvidence(commit?.sha === revision && Array.isArray(parents) && SHA.test(parents[0]?.sha)
    && (parents.length === 1 || (parents.length === 2 && parents[1].sha === pull.head.sha)), 'Could not identify the main-side parent of the merged pull request.');
  // Use main before the merge, so changes in this pull request cannot grant authority to its own reviewer.
  const file = await api.get(`/contents/.github/CODEOWNERS?ref=${parents[0].sha}`);
  requireEvidence(file?.type === 'file' && file.encoding === 'base64' && typeof file.content === 'string', 'Could not read the base CODEOWNERS file.');
  const rules = Buffer.from(file.content, 'base64').toString('utf8').split(/\r?\n/)
    .map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  const [pattern, ...owners] = (rules[0] ?? '').split(/\s+/);
  requireEvidence(rules.length === 1 && pattern === '*' && owners.length > 0 && owners.every((owner) => owner.startsWith('@') && LOGIN.test(owner.slice(1))),
    'The release gate requires the repository’s single wildcard CODEOWNERS rule with individual users.');
  return new Set(owners.map((owner) => owner.slice(1).toLowerCase()));
}

async function ownerApproval(api, pull, owners, reviews, requiredCount) {
  const opinions = new Map();
  // GitHub returns reviews in chronological order. Comments do not supersede a decision.
  for (const review of reviews) {
    const login = account(review?.user);
    if (login === account(pull.user) || !owners.has(login) || review.user.type !== 'User') continue;
    if (['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(review.state)) opinions.set(login, review);
  }
  const approved = [];
  for (const [login, review] of opinions) {
    requireEvidence(review.state !== 'CHANGES_REQUESTED', `Code owner ${login} has an open changes-requested review.`);
    if (review.state !== 'APPROVED' || review.commit_id !== pull.head.sha || !(Date.parse(review.submitted_at) <= Date.parse(pull.merged_at))) continue;
    const access = await api.get(`/collaborators/${login}/permission`);
    if (account(access?.user) === login && ['admin', 'write'].includes(access.permission)) approved.push(login);
  }
  requireEvidence(approved.length >= requiredCount, `Pull request #${pull.number} lacks the required code-owner approval on its final head before merge.`);
  return approved;
}

function codeRabbitPullLink(check, pull) {
  if (typeof check.details_url !== 'string') return false;
  const url = URL.parse(check.details_url);
  return url?.origin === 'https://app.coderabbit.ai' && !url.username && !url.password &&
    url.pathname.toLowerCase() === `/change-stack/${repository(pull.base.repo)}/pull/${pull.number}`;
}

async function verifyReviews(api, revision, pull) {
  const [owners, reviews, allChecks, rules] = await Promise.all([
    codeOwners(api, revision, pull),
    api.list(`/pulls/${pull.number}/reviews`),
    api.list(`/commits/${pull.head.sha}/check-runs?filter=all`, 'check_runs'),
    api.list('/rules/branches/main'),
  ]);
  const ownerRules = rules.filter((rule) => rule?.type === 'pull_request' && rule.parameters?.require_code_owner_review === true);
  const requiredCount = Math.max(0, ...ownerRules.map((rule) => rule.parameters.required_approving_review_count));
  requireEvidence(gitHubId(requiredCount), 'Main has no active ruleset requiring code-owner approval.');
  // GitHub can omit the check run's PR association. A review on this head
  // or the genuine check's own link to this PR establishes the association.
  const botReview = reviews.some((review) => account(review?.user) === 'coderabbitai[bot]' && review.user.type === 'Bot'
    && review.commit_id === pull.head.sha && Date.parse(review.submitted_at) <= Date.parse(pull.merged_at)
    && ['APPROVED', 'CHANGES_REQUESTED', 'COMMENTED'].includes(review.state));
  const checkRuns = allChecks.filter((run) => run?.name === 'CodeRabbit' && run.app?.slug === 'coderabbitai' && run.head_sha === pull.head.sha);
  const latest = checkRuns.sort((a, b) => (b.id ?? 0) - (a.id ?? 0))[0];
  const linked = latest?.pull_requests?.some((entry) => entry?.number === pull.number && entry.head?.sha === pull.head.sha);
  const appLinked = latest?.pull_requests?.length === 0 && (botReview || codeRabbitPullLink(latest, pull));
  requireEvidence(gitHubId(latest?.id) && (linked || appLinked),
    'Missing a real CodeRabbit check linked to the pull request and its final head.');
  const verdict = judgeCodeRabbit({ checkRuns: [latest], reviews });
  requireEvidence(verdict.state === 'passed' && Date.parse(latest.completed_at) <= Date.parse(pull.merged_at),
    `CodeRabbit on pull request #${pull.number} must finish successfully before merge. ${verdict.reason}.`);
  return ownerApproval(api, pull, owners, reviews, requiredCount);
}

export async function verifyRelease({ repo, ref, sha, event, token, fetchImpl = fetch }) {
  requireEvidence(event === 'push' && TAG.test(ref) && SHA.test(sha), 'A release requires a pushed v<version> tag with a full commit SHA.');
  requireEvidence(/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') && !!token, 'GitHub repository and read token are required.');
  const api = gitHub({ repo, token, fetchImpl });
  const [{ revision, tagObject }, main] = await Promise.all([tagTarget(api, ref), api.get('/git/ref/heads/main')]);
  requireEvidence(sha === revision || sha === tagObject, 'The remote release tag no longer matches the workflow event.');
  requireEvidence(main?.ref === 'refs/heads/main' && main.object?.type === 'commit' && main.object.sha === revision,
    'The release tag must point to the current main revision.');
  const [run, pull] = await Promise.all([mainCi(api, repo.toLowerCase(), revision), mergedPull(api, repo.toLowerCase(), revision)]);
  const approved = await verifyReviews(api, revision, pull);
  return { revision, tagObject, run, pull: pull.number, approved };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await verifyRelease({
      repo: process.env.GITHUB_REPOSITORY,
      ref: process.env.GITHUB_REF,
      sha: process.env.GITHUB_SHA,
      event: process.env.GITHUB_EVENT_NAME,
      token: process.env.GITHUB_TOKEN,
    });
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `revision=${result.revision}\ntag-object=${result.tagObject}\n`);
    console.log('Release revision passed CI, CodeRabbit and code-owner review.');
  } catch (error) {
    console.error(`Release gate failed. ${plain(error.message)}`);
    process.exitCode = 1;
  }
}
