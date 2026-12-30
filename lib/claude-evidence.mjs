import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { checkProjectPath } from './claude-scope.mjs';
import { CliError } from './errors.mjs';

export const evidenceHash = (value) => createHash('sha256').update(value).digest('hex');
export const matchesCaptureBytes = (data, expected) => data.length === expected.bytes && evidenceHash(data) === expected.sha256;

export const readClaudeEvidence = (input, limit) => readBoundedFile(checkProjectPath(input), limit);

// For files in our private capture staging area or already checked project paths.
// Digest-only reads stream even very large captures into a small fixed buffer.
export function readBoundedFile(file, limit, digest = null) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const before = fs.fstatSync(fd);
    if (!before.isFile() || before.nlink !== 1 || before.size > limit || (digest && before.size !== digest.bytes)) {
      throw new CliError('An evidence file is too large or could not be read as an ordinary file.');
    }
    const bytes = Buffer.allocUnsafe(digest ? Math.min(before.size, 64 * 1024) : before.size);
    const sum = digest ? createHash('sha256') : null;
    for (let offset = 0; offset < before.size;) {
      const length = fs.readSync(fd, bytes, digest ? 0 : offset, Math.min(bytes.length, before.size - offset), offset);
      if (!length) throw new CliError('An evidence file changed while it was being read.');
      if (sum) sum.update(bytes.subarray(0, length));
      offset += length;
    }
    const after = fs.lstatSync(file);
    if (after.dev !== before.dev || after.ino !== before.ino || after.size !== before.size || after.ctimeMs !== before.ctimeMs) {
      throw new CliError('An evidence file changed while it was being read.');
    }
    return sum ? { bytes: before.size, sha256: sum.digest('hex') } : bytes;
  } finally {
    fs.closeSync(fd);
  }
}
