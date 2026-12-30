// Read ordinary npm pack archives in memory. Never unpack or execute anything from a candidate.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { git } from '../../lib/git.mjs';
import { sha } from './files.mjs';

export const methodPath = 'docs/examples/benchmark-7-apps.md';
const privatePath = (file) => file.startsWith('scripts/benchmark/') || file === methodPath ||
  file === 'test/benchmark-kit.test.mjs' || file.startsWith('docs/examples/benchmark-7-apps/');
const product = /^(?:bin|lib|skills|vendor|evals|dsh)\//;
const other = ['package.json', 'LICENSE', 'NOTICE.md', 'README.md', 'docs/upstream.md', 'scripts/install.sh'];
const normalize = (s) => s.toLowerCase().replace(/[\W_]+/g, ' ').trim();
const MAX_ARCHIVE_BYTES = 128 * 1024 * 1024;

function probeStrings(method) {
  return [
    ...method.groups.slice(1).flatMap(({ brief, probes }) => [brief, probes.C1, probes.C8]),
    method.followup, method.disclosure, method.picture, 'the owner’s test cards', 'C8. Second task and exact pass condition',
  ].map(normalize);
}

// Keep concept matches separate from exact test leaks. Generic phrases require a human reading.
const concepts = [
  /round[ -]?robin|tournament schedul/i, /contact sheet|photo (?:grid|sheet)/i,
  /lend (?:my )?books?|book lend|book loans?|library loan/i, /(?:meeting.*time ?zone|time ?zone.*meeting|world clock)/i,
  /ranked[ -]?choice|instant[ -]?runoff/i, /four[ -]in[ -]a[ -]row|connect[ -]?four|connect ?4/i,
];

function inspectText(report, file, bytes, probes) {
  if (bytes.includes(0)) return;
  const text = bytes.toString('utf8');
  const cleaned = normalize(text);
  if (probes.some((needle) => cleaned.includes(needle))) report.exact.push(file);
  for (const [index, concept] of concepts.entries()) if (concept.test(text)) {
    report.related.push({ file, group: String(index + 1).padStart(2, '0') });
  }
}

export function scanTree(root, method) {
  const query = (...args) => {
    const result = git(root, args, { trim: false });
    assert.notEqual(result, null, 'Could not inspect the reviewed Git checkout');
    return result.trimEnd();
  };
  assert.equal(query('status', '--porcelain', '--untracked-files=normal'), '', 'Review and commit the source before freezing');
  const report = { revision: query('rev-parse', 'HEAD'), inspected: 0, related: [], exact: [] };
  const needles = probeStrings(method);
  for (const file of query('ls-files', '-z').split('\0').filter(Boolean)) {
    if (privatePath(file)) continue;
    const target = path.join(root, file);
    if (!fs.lstatSync(target).isFile()) continue;
    inspectText(report, file, fs.readFileSync(target), needles);
    report.inspected++;
  }
  assert.deepEqual(report.exact, [], 'Scored briefs or probes in source outside the method and its tools');
  return report;
}

function readArchive(archive) {
  const expected = fs.lstatSync(archive, { bigint: true });
  assert.ok(expected.isFile() && expected.size <= BigInt(MAX_ARCHIVE_BYTES), 'Expected a regular npm archive no larger than 128 MiB');
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0);
  const descriptor = fs.openSync(archive, flags);
  try {
    const stat = fs.fstatSync(descriptor, { bigint: true });
    assert.ok(stat.isFile() && stat.dev === expected.dev && stat.ino === expected.ino && stat.size === expected.size,
      'Archive changed during inspection');
    const size = Number(stat.size);
    const buffer = Buffer.alloc(size + 1);
    let length = 0;
    while (length < buffer.length) {
      const read = fs.readSync(descriptor, buffer, length, buffer.length - length, null);
      if (!read) break;
      length += read;
    }
    assert.equal(length, size, 'Archive changed during inspection');
    return buffer.subarray(0, length);
  } finally {
    fs.closeSync(descriptor);
  }
}

export function auditArchive(archive, method) {
  const name = path.basename(archive);
  assert.match(name, /^100x-engineer-skill-[\w.+-]+\.tgz$/, 'Use the versioned npm pack archive');
  const packed = readArchive(archive);
  const bytes = gunzipSync(packed, { maxOutputLength: MAX_ARCHIVE_BYTES });
  const files = [];
  const paths = new Set();
  const report = { related: [], exact: [] };
  const probes = probeStrings(method);
  let pkg;
  let offset = 0;
  while (offset + 512 <= bytes.length && bytes[offset] !== 0) {
    const header = bytes.subarray(offset, offset + 512);
    const read = (at, length) => header.toString('utf8', at, at + length).split('\0')[0].trim();
    const octal = (at, size) => {
      const field = read(at, size);
      assert.match(field, /^[0-7]+$/, 'Bad tar entry');
      return Number.parseInt(field, 8);
    };
    const sum = header.reduce((n, byte, i) => n + (i >= 148 && i < 156 ? 32 : byte), 0);
    assert.equal(sum, octal(148, 8), 'Corrupt tar header');
    assert.ok([0, 48].includes(header[156]) && !read(345, 155), 'Only regular npm pack files with short paths are accepted');
    const name = read(0, 100);
    assert.match(name, /^package\//);
    const file = name.slice(8);
    assert.ok(!/[\\\r\n]/.test(file) && file.split('/').every((part) => part && part !== '.' && part !== '..'), 'Unsafe path');
    assert.ok(!paths.has(file.toLowerCase()), 'Duplicate archive path');
    paths.add(file.toLowerCase());
    assert.ok(!privatePath(file) && (product.test(file) || other.includes(file)), 'Unexpected archive path ' + file);
    const mode = octal(100, 8);
    const size = octal(124, 12);
    offset += 512;
    assert.ok(offset + size <= bytes.length, 'Truncated archive');
    const body = bytes.subarray(offset, offset + size);
    inspectText(report, file, body, probes);
    if (file === 'package.json') pkg = JSON.parse(body);
    files.push({ path: file, mode, size, sha256: sha(body) });
    offset += Math.ceil(size / 512) * 512;
  }
  assert.ok(offset + 1024 <= bytes.length && !bytes.subarray(offset).some(Boolean), 'Unexpected trailing data');
  assert.equal(pkg?.name, '100x-engineer-skill');
  assert.equal(name, pkg.name + '-' + pkg.version + '.tgz');
  for (const file of ['bin/100x.mjs', 'skills/100x/SKILL.md', 'skills/100x-setup/SKILL.md', 'skills/100x-cook/SKILL.md']) assert.ok(paths.has(file.toLowerCase()), 'Missing ' + file);
  assert.deepEqual(report.exact, [], 'A scored brief or probe occurs in the package');
  files.sort((a, b) => a.path < b.path ? -1 : Number(a.path !== b.path));
  return { name, version: pkg.version, sha256: sha(packed), files, packed, ...report };
}
