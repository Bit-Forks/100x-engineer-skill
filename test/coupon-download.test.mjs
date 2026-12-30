import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../', import.meta.url));
const script = 'scripts/coupon-download.mjs';
const download = 'docs/examples/100x-coupon.zip';
const checksum = `${download}.sha256`;
const sources = [
  ['LICENSE', 'LICENSE'],
  ['README.md', 'docs/examples/coupon/README.md'],
  ['checks/cart.mjs', 'docs/examples/coupon/checks/cart.mjs'],
  ['package.json', 'docs/examples/coupon/package.json'],
  ['scripts/cart-total.mjs', 'docs/examples/coupon/scripts/cart-total.mjs'],
  ['scripts/start.mjs', 'docs/examples/coupon/scripts/start.mjs'],
  ['src/cart.mjs', 'docs/examples/coupon/src/cart.mjs'],
  ['src/server.mjs', 'docs/examples/coupon/src/server.mjs'],
];

test('the download contains exactly the coupon example and the license', () => {
  const zip = readFileSync(join(root, download));
  const sha256 = createHash('sha256').update(zip).digest('hex');
  assert.equal(readFileSync(join(root, checksum), 'utf8'), `${sha256}  100x-coupon.zip\n`);

  const endOffset = zip.length - 22;
  const end = zip.subarray(endOffset);
  assert.equal(end.readUInt32LE(0), 0x06054b50);
  assert.equal(end.readUInt32LE(4), 0);
  assert.equal(end.readUInt16LE(8), sources.length);
  assert.equal(end.readUInt16LE(10), sources.length);
  assert.equal(end.readUInt16LE(20), 0);
  const centralStart = end.readUInt32LE(16);
  assert.equal(centralStart + end.readUInt32LE(12), endOffset);

  let localOffset = 0;
  let centralOffset = centralStart;
  for (const [member, source] of sources) {
    const local = zip.subarray(localOffset, localOffset + 30);
    const central = zip.subarray(centralOffset, centralOffset + 46);
    assert.equal(local.readUInt32LE(0), 0x04034b50);
    assert.equal(central.readUInt32LE(0), 0x02014b50);
    assert.deepEqual(central.subarray(6, 32), local.subarray(4));
    assert.equal(local.readUInt16LE(4), 10);
    assert.equal(local.readUInt16LE(6), 0);
    assert.equal(local.readUInt16LE(8), 0);
    assert.equal(local.readUInt16LE(10), 0);
    assert.equal(local.readUInt16LE(12), 0x21);
    assert.equal(local.readUInt16LE(28), 0);
    assert.equal(central.readUInt16LE(4), 0x0314);
    assert.equal(central.readUInt32LE(32), 0);
    assert.equal(central.readUInt16LE(36), 0);
    assert.equal(central.readUInt32LE(38) >>> 16, 0o100644);
    assert.equal(central.readUInt32LE(42), localOffset);

    const name = Buffer.from(`100x-coupon/${member}`);
    assert.equal(local.readUInt16LE(26), name.length);
    const dataStart = localOffset + 30 + name.length;
    assert.deepEqual(zip.subarray(localOffset + 30, dataStart), name);
    const nextCentralOffset = centralOffset + 46 + name.length;
    assert.deepEqual(zip.subarray(centralOffset + 46, nextCentralOffset), name);

    const size = local.readUInt32LE(18);
    assert.equal(local.readUInt32LE(22), size);
    const data = zip.subarray(dataStart, dataStart + size);
    let expected = readFileSync(join(root, source));
    if (member === 'README.md') {
      const link = 'https://github.com/DeadInternetStudios/100x-engineer-skill/blob/2740a3cb6700a30cae7a89842afc5b0d2abb074d/docs/examples/fix-receipt.md';
      expected = Buffer.from(expected.toString('utf8').replace('](../fix-receipt.md#historical-receipt)', `](${link})`));
      assert.ok(data.toString('utf8').includes(`](${link})`));
    }
    assert.deepEqual(data, expected, member);
    const gzip = gzipSync(data); // The GZIP trailer contains an independently computed CRC-32.
    assert.equal(local.readUInt32LE(14), gzip.readUInt32LE(gzip.length - 8), member);
    localOffset = dataStart + size;
    centralOffset = nextCentralOffset;
  }
  assert.equal(localOffset, centralStart);
  assert.equal(centralOffset, endOffset);
});

test('the generator is reproducible and --check detects stale files without writing', (t) => {
  const copy = mkdtempSync(join(tmpdir(), '100x-coupon-download-'));
  t.after(() => rmSync(copy, { recursive: true, force: true }));
  for (const file of [script, ...sources.map(([, source]) => source)]) {
    const destination = join(copy, file);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(join(root, file), destination);
    utimesSync(destination, 1_000_000, 1_000_000);
  }
  writeFileSync(join(copy, 'docs/examples/coupon/unlisted.txt'), 'This file must stay out of the ZIP.');
  const run = (...args) => spawnSync(process.execPath, [join(copy, script), ...args], {
    cwd: join(copy, 'scripts'),
    encoding: 'utf8',
    env: { ...process.env, TZ: 'Pacific/Auckland' },
  });
  const generated = run();
  assert.equal(generated.status, 0, generated.stderr);
  for (const file of [download, checksum]) {
    assert.deepEqual(readFileSync(join(copy, file)), readFileSync(join(root, file)));
  }
  const current = run('--check');
  assert.equal(current.status, 0, current.stderr);

  const checksumFile = join(copy, checksum);
  const archiveFile = join(copy, download);
  const badChecksum = `${'0'.repeat(64)}  100x-coupon.zip\n`;
  writeFileSync(checksumFile, badChecksum);
  const bad = run('--check');
  assert.equal(bad.status, 1, bad.stderr);
  assert.match(bad.stderr, /Stale coupon download files: 100x-coupon\.zip\.sha256\./);
  assert.equal(readFileSync(checksumFile, 'utf8'), badChecksum);
  const repaired = run();
  assert.equal(repaired.status, 0, repaired.stderr);

  const oldArchive = readFileSync(archiveFile);
  const oldChecksum = readFileSync(checksumFile);
  appendFileSync(join(copy, 'docs/examples/coupon/src/cart.mjs'), '\n');
  const drift = run('--check');
  assert.equal(drift.status, 1, drift.stderr);
  assert.match(drift.stderr, /Stale coupon download files: 100x-coupon\.zip, 100x-coupon\.zip\.sha256\./);
  assert.deepEqual(readFileSync(archiveFile), oldArchive);
  assert.deepEqual(readFileSync(checksumFile), oldChecksum);
});
