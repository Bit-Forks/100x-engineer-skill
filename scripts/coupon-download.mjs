// Run with --check to verify the checked-in download without rewriting it.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = realpathSync(new URL('../', import.meta.url));
const examples = join(root, 'docs', 'examples');
const archiveName = '100x-coupon.zip';
const receipt = 'https://github.com/DeadInternetStudios/100x-engineer-skill/blob/2740a3cb6700a30cae7a89842afc5b0d2abb074d/docs/examples/fix-receipt.md';
const members = [
  'LICENSE',
  'README.md',
  'checks/cart.mjs',
  'package.json',
  'scripts/cart-total.mjs',
  'scripts/start.mjs',
  'src/cart.mjs',
  'src/server.mjs',
];

function readMember(name) {
  const file = name === 'LICENSE' ? join(root, name) : join(examples, 'coupon', name);
  if (!lstatSync(file).isFile() || realpathSync(file) !== file) {
    throw new Error(`Expected a regular coupon source file at ${file}`);
  }
  const bytes = readFileSync(file);
  if (name !== 'README.md') return bytes;
  return Buffer.from(bytes.toString('utf8').replace('](../fix-receipt.md#historical-receipt)', `](${receipt})`));
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeArchive() {
  // Store every file with the same ZIP timestamp and mode on every machine.
  const localRecords = [];
  const centralRecords = [];
  let localSize = 0;
  for (const member of members) {
    const name = Buffer.from(`100x-coupon/${member}`);
    const bytes = readMember(member);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(10, 4); // ZIP 1.0, with compression method 0 (stored).
    local.writeUInt16LE(0x21, 12); // DOS date 1980-01-01. Time is 00:00:00.
    local.writeUInt32LE(crc32(bytes), 14);
    local.writeUInt32LE(bytes.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(name.length, 26);
    localRecords.push(local, name, bytes);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4); // UNIX file attributes, ZIP 2.0 writer.
    local.copy(central, 6, 4); // Shared fields from version needed through extra-field size.
    central.writeUInt32LE(0o100644 * 0x10000, 38);
    central.writeUInt32LE(localSize, 42);
    centralRecords.push(central, name);
    localSize += local.length + name.length + bytes.length;
  }

  const directory = Buffer.concat(centralRecords);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(members.length, 8);
  end.writeUInt16LE(members.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(localSize, 16);
  return Buffer.concat([...localRecords, directory, end]);
}

function main(args) {
  if (args.length > 1 || (args.length === 1 && args[0] !== '--check')) {
    console.error('Usage: node scripts/coupon-download.mjs [--check]');
    process.exitCode = 2;
    return;
  }

  const archive = makeArchive();
  const sha256 = createHash('sha256').update(archive).digest('hex');
  const outputs = [[archiveName, archive], [`${archiveName}.sha256`, Buffer.from(`${sha256}  ${archiveName}\n`)]];
  const stale = outputs.filter(([name, bytes]) => {
    const file = join(examples, name);
    const entry = lstatSync(file, { throwIfNoEntry: false });
    if (entry && !entry.isFile()) throw new Error(`Expected a regular download file at ${file}`);
    return !entry || !readFileSync(file).equals(bytes);
  });
  if (args[0] === '--check' && stale.length) {
    throw new Error(`Stale coupon download files: ${stale.map(([name]) => name).join(', ')}. Run node scripts/coupon-download.mjs.`);
  }
  for (const [name, bytes] of stale) writeFileSync(join(examples, name), bytes);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
