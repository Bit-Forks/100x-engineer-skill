import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { findSh, runProgram } from '../lib/proc.mjs';
import { fakeBin, ROOT } from './helpers.mjs';

const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
const scriptFor = (name) => workflow.match(new RegExp(`- name: ${name}\n(?:.*\n)*? {8}run: \\|\n((?: {10}.*\n| *\n)+)`))?.[1]?.replace(/^ {10}/gm, '');
const checksum = (data) => crypto.createHash('sha256').update(data).digest('hex');
const TAG_OBJECT = '1'.repeat(40);
const REPO = 'studio/tool';

function fixture(t, version = '9.9.9') {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'provenance-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, 'bin');
  const base = `100x-engineer-skill-${version}`;
  const archive = `dist/${base}.tgz`;
  const provenance = `dist/${base}.intoto.jsonl`;
  const bytes = 'release archive';
  const sums = `${checksum(bytes)}  ${base}.tgz\n`;
  const bundle = '{"mediaType":"application/vnd.dev.sigstore.bundle.v0.3+json"}\n';
  const tag = `v${version}`;
  fs.mkdirSync(path.join(dir, 'dist'));
  fs.writeFileSync(path.join(dir, archive), bytes);
  fs.writeFileSync(path.join(dir, 'dist', 'SHA256SUMS'), sums);
  fs.writeFileSync(path.join(dir, 'bundle.jsonl'), bundle);
  fs.writeFileSync(path.join(dir, 'release.json'), JSON.stringify({
    tag_name: tag, draft: false, published_at: '2026-01-01T10:00:00Z',
    assets: [[archive, bytes], ['dist/SHA256SUMS', sums], [provenance, bundle]].map(([file, contents]) => ({
      name: path.basename(file), state: 'uploaded', digest: `sha256:${checksum(contents)}`,
    })),
  }));

  fakeBin(bin, 'gh', `
    import fs from 'node:fs';
    const args = process.argv.slice(2);
    fs.appendFileSync('gh.log', JSON.stringify(args) + '\\n');
    if (args[0] === 'api' && args[1].includes('/git/ref/tags/')) console.log(process.env.REMOTE_TAG);
    else if (args[0] === 'api' && args[1].includes('/releases/tags/')) {
      const release = JSON.parse(fs.readFileSync('release.json', 'utf8'));
      if (process.env.BAD_ASSET === '1') release.assets[0].digest = 'sha256:wrong';
      if (process.env.DRAFT === '1') release.draft = true;
      console.log(JSON.stringify(release));
    } else if (args[0] === 'release' && args[1] === 'create') {
      if (process.env.FAIL_PUBLISH === '1') process.exitCode = 1;
    } else process.exitCode = 2;
  `);
  fakeBin(bin, 'npm', `
    import fs from 'node:fs';
    fs.appendFileSync('npm.log', JSON.stringify(process.argv.slice(2)) + '\\n');
  `);

  const bash = process.platform === 'win32' ? path.join(path.dirname(findSh()), 'bash.exe') : 'bash';
  const env = {
    PATH: [bin, ...(path.isAbsolute(bash) ? [path.dirname(bash)] : []), process.env.PATH].join(path.delimiter),
    TAG: tag, VERSION_TAG: tag, REPO, TAG_OBJECT, REMOTE_TAG: TAG_OBJECT,
    ARCHIVE: archive, SHA256: checksum(bytes), BUNDLE: 'bundle.jsonl', GITHUB_OUTPUT: 'output.txt',
  };
  const calls = (command) => {
    const file = path.join(dir, `${command}.log`);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [];
  };
  const run = (step, overrides = {}) => {
    const script = scriptFor(step);
    assert.ok(script, `Missing shell script for ${step}`);
    return runProgram(bash, ['-e', '-o', 'pipefail', '-c', script], { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env, ...overrides } });
  };
  return { dir, tag, archive, provenance, bundle, run, calls };
}

test('GitHub publishes the checked file, checksum and signed provenance in one release operation', (t) => {
  const f = fixture(t);
  const checked = f.run('Check the release archive and checksum');
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(fs.readFileSync(path.join(f.dir, 'output.txt'), 'utf8').trim(), `archive=${f.archive}`);
  const published = f.run('Publish the release');
  assert.equal(published.status, 0, published.stderr);
  const ref = ['api', `repos/${REPO}/git/ref/tags/${f.tag}`, '--jq', '.object.sha'];
  assert.deepEqual(f.calls('gh'), [
    ref,
    ['release', 'create', f.tag, f.archive, 'dist/SHA256SUMS', f.provenance, '--repo', REPO, '--verify-tag', '--title', f.tag, '--generate-notes'],
    ref,
    ['api', `repos/${REPO}/releases/tags/${f.tag}`],
  ]);
  assert.equal(fs.readFileSync(path.join(f.dir, f.provenance), 'utf8'), f.bundle);
  const npm = f.run('Publish the checked file to npm');
  assert.equal(npm.status, 0, npm.stderr);
  assert.deepEqual(f.calls('npm'), [['publish', f.archive, '--provenance', '--ignore-scripts', '--access', 'public', '--tag', 'latest']]);
});

test('a prerelease is marked on GitHub and goes to npm next', (t) => {
  const f = fixture(t, '9.9.9-beta.1');
  const published = f.run('Publish the release');
  assert.equal(published.status, 0, published.stderr);
  assert.equal(f.calls('gh')[1].at(-1), '--prerelease');
  const npm = f.run('Publish the checked file to npm');
  assert.equal(npm.status, 0, npm.stderr);
  assert.deepEqual(f.calls('npm')[0].slice(-2), ['--tag', 'next']);
});

test('a mismatched checksum line or archive fails before attestation or npm publication', (t) => {
  const f = fixture(t);
  assert.notEqual(f.run('Check the release archive and checksum', { SHA256: '0'.repeat(64) }).status, 0);
  fs.appendFileSync(path.join(f.dir, f.archive), 'altered');
  assert.notEqual(f.run('Check the release archive and checksum').status, 0);
  assert.notEqual(f.run('Publish the checked file to npm').status, 0);
  assert.deepEqual(f.calls('gh'), []);
  assert.deepEqual(f.calls('npm'), []);
});

test('a moved tag blocks both paths before either publish command', (t) => {
  const f = fixture(t);
  const moved = { REMOTE_TAG: '2'.repeat(40) };
  assert.notEqual(f.run('Publish the release', moved).status, 0);
  assert.notEqual(f.run('Publish the checked file to npm', moved).status, 0);
  assert.ok(f.calls('gh').every((args) => args[0] === 'api'));
  assert.deepEqual(f.calls('npm'), []);
});

test('an unpublished GitHub release or a missing, mismatched asset makes the publication job red', (t) => {
  const f = fixture(t);
  assert.notEqual(f.run('Publish the release', { FAIL_PUBLISH: '1' }).status, 0);
  assert.notEqual(f.run('Publish the release', { BAD_ASSET: '1' }).status, 0);
  assert.notEqual(f.run('Publish the release', { DRAFT: '1' }).status, 0);
  assert.deepEqual(f.calls('npm'), []);
});

test('the app attests the checked archive and checksum before the release step consumes the bundle', () => {
  assert.match(workflow, /- id: attest\n {8}uses: actions\/attest-build-provenance@[0-9a-f]{40}[^\n]*\n {8}with:\n {10}subject-path: \|\n {12}\$\{\{ steps\.checked\.outputs\.archive \}\}\n {12}dist\/SHA256SUMS\n {6}- name: Publish the release/);
  assert.match(workflow, /BUNDLE: \$\{\{ steps\.attest\.outputs\.bundle-path \}\}/);
  assert.ok(!scriptFor('Publish the release').includes('${{'), 'no workflow expression is pasted into the shell script');
});
