import assert from 'node:assert/strict';
import { crc32, inflateRawSync } from 'node:zlib';

const reserved = /^(?:(?:aux|con|prn|nul|com\d|lpt\d)(?:\.|$)|node_modules$)/i;

export function readMembers(zip, prefix) {
  const localHeader = 30;
  const centralHeader = 46;
  const endOffset = zip.length - 22;
  assert.ok(endOffset >= 0, 'Truncated ZIP directory');
  const end = zip.subarray(endOffset);
  assert.equal(end.readUInt32LE(0), 0x06054b50, 'ZIP directory signature');
  assert.equal(end.readUInt32LE(4), 0, 'Single disk');
  assert.equal(end.readUInt16LE(20), 0, 'No ZIP comment');
  const count = end.readUInt16LE(10);
  assert.ok(count > 0 && count <= 2000, 'ZIP entry count');
  assert.equal(end.readUInt16LE(8), count);
  const centralStart = end.readUInt32LE(16);
  assert.equal(centralStart + end.readUInt32LE(12), endOffset);

  const members = new Map();
  const names = new Set();
  let totalSize = 0;
  let previous = '';
  let localOffset = 0;
  let centralOffset = centralStart;
  for (let index = 0; index < count; index++) {
    assert.ok(localOffset + localHeader <= centralStart && centralOffset + centralHeader <= endOffset,
      'Truncated ZIP headers');
    const local = zip.subarray(localOffset, localOffset + localHeader);
    const central = zip.subarray(centralOffset, centralOffset + centralHeader);
    assert.equal(local.readUInt32LE(0), 0x04034b50);
    assert.equal(central.readUInt32LE(0), 0x02014b50);
    assert.deepEqual(central.subarray(6, 32), local.subarray(4, 30));
    assert.equal(local.readUInt16LE(4), 20);
    assert.equal(local.readUInt16LE(6), 0x800, 'UTF-8 flag');
    assert.equal(local.readUInt16LE(10), 0, 'Fixed time');
    assert.equal(local.readUInt16LE(12), 33, 'Fixed date of 1980-01-01');
    assert.equal(local.readUInt16LE(28), 0, 'No local extra fields');
    assert.equal(central.readUInt16LE(4), 0x0314);
    assert.equal(central.readUInt32LE(32), 0, 'No directory extra fields or comment');
    assert.equal(central.readUInt16LE(36), 0);
    assert.equal(central.readUInt32LE(38), 0o100644 * 65536, 'Regular file with fixed permissions');
    assert.equal(central.readUInt32LE(42), localOffset);

    const nameLength = local.readUInt16LE(26);
    const dataStart = localOffset + localHeader + nameLength;
    const packed = local.readUInt32LE(18);
    const nextLocal = dataStart + packed;
    const nextCentral = centralOffset + centralHeader + nameLength;
    assert.ok(nextLocal <= centralStart && nextCentral <= endOffset, 'Truncated ZIP member');
    const nameBytes = zip.subarray(localOffset + localHeader, dataStart);
    assert.deepEqual(zip.subarray(centralOffset + centralHeader, nextCentral), nameBytes);
    const fullName = nameBytes.toString('utf8');
    const name = fullName.slice(prefix.length);
    assert.ok(fullName.startsWith(prefix) && fullName.length <= 200 && name.split('/').every((part) =>
      /^[a-z0-9][a-z0-9_. +@-]*$/i.test(part) && !/[. ]$/.test(part) && !reserved.test(part)),
    `Unsafe ZIP path ${JSON.stringify(fullName)}`);
    const key = name.toLowerCase();
    assert.ok(fullName > previous && !names.has(key), `Unsorted or duplicate ZIP path ${fullName}`);
    previous = fullName;
    names.add(key);

    const method = local.readUInt16LE(8);
    const size = local.readUInt32LE(22);
    totalSize += size;
    assert.ok(totalSize <= 192 * 1024 * 1024, 'Expanded ZIP exceeds 192 MiB');
    assert.ok(method === 0 ? packed === size : method === 8 && packed < size, `Invalid ZIP method or size for ${name}`);
    const body = zip.subarray(dataStart, nextLocal);
    let bytes = body;
    if (method === 8) {
      const result = inflateRawSync(body, { maxOutputLength: size, info: true });
      assert.equal(result.engine.bytesWritten, packed, `Compressed bytes for ${name}`);
      bytes = result.buffer;
    }
    assert.equal(bytes.length, size, `Expanded size for ${name}`);
    assert.equal(crc32(bytes), local.readUInt32LE(14), `CRC-32 for ${name}`);
    members.set(name, bytes);
    localOffset = nextLocal;
    centralOffset = nextCentral;
  }
  assert.equal(localOffset, centralStart);
  assert.equal(centralOffset, endOffset);
  for (const name of names) {
    for (let slash = name.lastIndexOf('/'); slash > 0; slash = name.lastIndexOf('/', slash - 1)) {
      assert.ok(!names.has(name.slice(0, slash)), `File and directory conflict for ${name}`);
    }
  }
  return members;
}
