import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { checkProjectPath, claudeRoot } from './claude-scope.mjs';
import { CliError } from './errors.mjs';

const KB = 1024;
const MB = KB * KB;
const JSON_LIMIT = 4 * MB;
const ASSET_LIMIT = 32 * MB;
const TOTAL_LIMIT = 128 * MB;
const ENTRY_LIMIT = 10000;
const DEPTH_LIMIT = 32;

const usage = [
  '100x claude check fresh <project.json> [--field updated_at] [--max-age-hours 24] [--array items]',
  '100x claude check assets <project-dir> [--max-kb 1024] [--max-total-mb 25] [--min-px 16]',
].join('\n');

const OPTIONS = {
  fresh: { field: 'updated_at', 'max-age-hours': '24', array: undefined },
  assets: { 'max-kb': '1024', 'max-total-mb': '25', 'min-px': '16' },
};

function argumentsFor(check, args) {
  const options = Object.fromEntries(Object.entries(OPTIONS[check]).map(([name, fallback]) => [
    name, { type: 'string', default: fallback },
  ]));
  try {
    const { values, positionals, tokens } = parseArgs({ args, options, allowPositionals: true, tokens: true });
    const flags = tokens.filter((token) => token.kind === 'option').map((token) => token.name);
    if (positionals.length === 1 && new Set(flags).size === flags.length) return [positionals[0], values];
  } catch {
    // Invalid arguments can contain private paths or values.
  }
  throw new CliError('Give one local path and the supported options.\n' + usage);
}

function positive(value, name, maximum, integer = false) {
  const number = Number(value);
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) || !(number > 0) || number > maximum || (integer && !Number.isInteger(number))) {
    throw new CliError('Supply a positive ' + (integer ? 'whole ' : '') + 'number up to ' + maximum + ' for --' + name + '.');
  }
  return number;
}

const SENSITIVE = /(?:^|[^a-z0-9])(?:auth|authorization|api_?keys?|bearer|cookies?|credentials?|creds|id_(?:dsa|ecdsa|ed25519|rsa)|keychains?|keyrings?|keystores?|keys?|oauth|passphrases?|passwords?|private|secrets?|tokens?|service_accounts?|storage_state)(?:[^a-z0-9]|$)/i;
const PROTOTYPE = new Set(['constructor', 'prototype', '__proto__']);

function sensitive(name) {
  const normalized = name.replace(/([A-Z])([A-Z][a-z])/g, '$1_$2')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[- ]/g, '_');
  return SENSITIVE.test(normalized);
}

function publicName(name) {
  return !name.startsWith('.') && name.toLowerCase() !== 'node_modules' && !name.includes(':') &&
    !name.includes('\\') && !Array.from(name).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) &&
    !sensitive(name);
}

function localTarget(input) {
  const root = claudeRoot();
  const absoluteDrive = process.platform === 'win32' && /^[a-z]:[\\/]/i.test(input);
  const localSyntax = !(absoluteDrive ? input.slice(2) : input).includes(':') && !/^[\\/]{2}/.test(input);
  if (!root || !input || input.length > 4096 || !localSyntax || input.split(/[\\/]/).includes('..')) {
    throw new CliError('Use a visible path inside the selected project.');
  }
  const file = path.resolve(root, input);
  const relative = path.relative(root, file);
  if (path.isAbsolute(relative) || (relative && !relative.split(path.sep).every(publicName))) {
    throw new CliError('Use a visible path inside the selected project.');
  }
  return file;
}

function ordinaryStat(file) {
  try {
    const checked = checkProjectPath(file);
    const stat = fs.lstatSync(checked);
    if (fs.realpathSync.native(checked) === checked && (stat.isDirectory() || (stat.isFile() && stat.nlink === 1))) {
      return stat;
    }
  } catch {
    // Filesystem and scope errors can contain private paths.
  }
  throw new CliError('Could not read the selected project input. Use an ordinary local path without links.');
}

function sameEntry(a, b) {
  return a.dev === b.dev && a.ino === b.ino;
}

function sameFile(a, b) {
  return a.isFile() && a.nlink === 1 && sameEntry(a, b) && a.size === b.size && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs;
}

function readFile(file, expected) {
  if (!sameFile(ordinaryStat(file), expected)) throw new CliError('The project file changed during the check.');
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0);
  const fd = fs.openSync(file, flags);
  try {
    if (!sameFile(fs.fstatSync(fd), expected) || !sameFile(ordinaryStat(file), expected)) {
      throw new CliError('The project file changed during the check.');
    }
    const bytes = Buffer.allocUnsafe(expected.size);
    let offset = 0;
    while (offset < bytes.length) {
      const length = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (length === 0) break;
      offset += length;
    }
    if (offset !== bytes.length || !sameFile(fs.fstatSync(fd), expected)) {
      throw new CliError('The project file changed during the check.');
    }
    return bytes;
  } finally {
    fs.closeSync(fd);
  }
}

function fieldPath(field) {
  const parts = field.split('.');
  if (field.length > 512 || parts.length > 32 || parts.some((name) =>
    !/^[a-z0-9][a-z0-9_-]*$/i.test(name) || PROTOTYPE.has(name) || sensitive(name))) {
    throw new CliError('Use a dotted path of visible, non-sensitive JSON keys.');
  }
  return parts;
}

function pick(data, parts) {
  for (const part of parts) {
    if (data === null || typeof data !== 'object' || !Object.hasOwn(data, part)) return undefined;
    data = data[part];
  }
  return data;
}

function timestamp(value) {
  if (Number.isSafeInteger(value)) return new Date(value).getTime();
  if (typeof value !== 'string' || value.length > 35) return Number.NaN;
  const match = /^(\d{4}-\d{2}-(\d{2}))[Tt](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(?:[Zz]|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  if (!match || match[0] !== value || new Date(match[1] + 'T00:00:00Z').getUTCDate() !== Number(match[2])) return Number.NaN;
  return Date.parse(value);
}

function report(name, passed, pass, fail) {
  console.log((passed ? 'pass' : 'FAIL') + '  ' + name + '. ' + (passed ? pass : fail));
  if (!passed) process.exitCode = 1;
}

function fresh(file, options) {
  const field = fieldPath(options.field);
  const array = options.array === undefined ? null : fieldPath(options.array);
  const maxAge = positive(options['max-age-hours'], 'max-age-hours', Number.MAX_SAFE_INTEGER / 3600000) * 3600000;
  if (path.extname(file).toLowerCase() !== '.json') throw new CliError('Give a local .json file for the freshness check.');
  const stat = ordinaryStat(file);
  if (!stat.isFile() || stat.size > JSON_LIMIT) throw new CliError('Give an ordinary JSON file no larger than 4 MB.');
  const bytes = readFile(file, stat);
  let data;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (data === null || typeof data !== 'object') throw new Error();
  } catch {
    return report('json', false, '', 'Expected a JSON object or array in the project file.');
  }
  report('json', true, 'Read valid JSON.');
  const age = Date.now() - timestamp(pick(data, field));
  const problem = !Number.isFinite(age) ? 'Expected an ISO timestamp with a time zone or epoch milliseconds.'
    : age < 0 ? 'The timestamp is in the future.'
    : 'The timestamp is stale.';
  report('fresh', age >= 0 && age <= maxAge, 'The timestamp is within the allowed time window.', problem);
  if (array) {
    const list = pick(data, array);
    report('not-empty', Array.isArray(list) && list.length > 0, 'The selected array contains items.', 'Expected a non-empty array.');
  }
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const JPEG_FRAMES = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const ascii = (bytes, from, to) => bytes.toString('latin1', from, to);

function jpegSize(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    while (bytes[at] === 0xff) at++;
    const marker = bytes[at++];
    if (marker === 0xda || marker === 0xd9 || at + 2 > bytes.length) return null;
    const length = bytes.readUInt16BE(at);
    if (length < 2 || at + length > bytes.length) return null;
    if (JPEG_FRAMES.has(marker)) {
      if (length < 8 || length !== 8 + 3 * bytes[at + 7]) return null;
      return [bytes.readUInt16BE(at + 5), bytes.readUInt16BE(at + 3)];
    }
    at += length;
  }
  return null;
}

function riffEnd(bytes, form) {
  if (bytes.length < 12 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 12) !== form) return 0;
  const end = bytes.readUInt32LE(4) + 8;
  return end <= bytes.length ? end : 0;
}

function webpSize(bytes) {
  const end = riffEnd(bytes, 'WEBP');
  if (end < 20) return null;
  const length = bytes.readUInt32LE(16);
  if (20 + length + (length % 2) > end) return null;
  const form = ascii(bytes, 12, 16);
  if (form === 'VP8X' && length === 10) return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  if (form === 'VP8L' && length >= 5 && bytes[20] === 0x2f) {
    const bits = bytes.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
  }
  if (form === 'VP8 ' && length >= 10 && ascii(bytes, 23, 26) === '\x9d\x01\x2a') {
    return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  }
  return null;
}

const IMAGE_SIZE = new Map([
  ['.png', (bytes) => bytes.length >= 33 && bytes.subarray(0, 8).equals(PNG_SIGNATURE)
    && bytes.readUInt32BE(8) === 13 && ascii(bytes, 12, 16) === 'IHDR'
    ? [bytes.readUInt32BE(16), bytes.readUInt32BE(20)] : null],
  ['.gif', (bytes) => bytes.length >= 13 && ['GIF87a', 'GIF89a'].includes(ascii(bytes, 0, 6))
    ? [bytes.readUInt16LE(6), bytes.readUInt16LE(8)] : null],
  ['.jpg', jpegSize],
  ['.jpeg', jpegSize],
  ['.webp', webpSize],
]);

function markupEnd(text, from, end) {
  const at = text.indexOf(end, from);
  return at === -1 ? -1 : at + end.length;
}

function doctypeEnd(text, from) {
  const token = /"[^"]*"|'[^']*'|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|[[\]>]|[^"'<>[\]]+|<!(?=[A-Za-z])/y;
  token.lastIndex = from;
  let brackets = 0;
  for (let match; (match = token.exec(text));) {
    const [part] = match;
    if (part === '[') brackets++;
    if (part === ']') {
      brackets--;
      if (brackets < 0) return -1;
    }
    if (part === '>' && brackets === 0) return token.lastIndex;
  }
  return -1;
}

function isSvg(bytes) {
  const bom = bytes.length >= 2 ? bytes.readUInt16BE(0) : 0;
  const encoding = bom === 0xfffe ? 'utf-16le' : bom === 0xfeff ? 'utf-16be' : 'utf-8';
  const text = new TextDecoder(encoding).decode(bytes.subarray(0, 16 * KB));
  const space = /[\t\n\r ]*/y;
  const svg = /<(?:[A-Za-z_][\w.-]*:)?svg(?=[\t\n\r />])(?:[^"'<>]|"[^"]*"|'[^']*')*>/y;
  let at = 0;
  while (at >= 0) {
    space.lastIndex = at;
    space.exec(text);
    at = space.lastIndex;
    if (text.startsWith('<?', at)) at = markupEnd(text, at + 2, '?>');
    else if (text.startsWith('<!--', at)) at = markupEnd(text, at + 4, '-->');
    else if (text.startsWith('<!DOCTYPE', at) && /[\t\n\r ]/.test(text.charAt(at + 9))) at = doctypeEnd(text, at + 9);
    else {
      svg.lastIndex = at;
      return svg.test(text);
    }
  }
  return false;
}

function isGlb(bytes) {
  if (bytes.length < 21 || ascii(bytes, 0, 4) !== 'glTF' || bytes.readUInt32LE(8) !== bytes.length) return false;
  const version = bytes.readUInt32LE(4);
  const length = bytes.readUInt32LE(12);
  return length > 0 && length <= bytes.length - 20 &&
    (version === 2 ? ascii(bytes, 16, 20) === 'JSON' : version === 1 && bytes.readUInt32LE(16) === 0);
}

function isMp3(bytes) {
  let at = 0;
  if (ascii(bytes, 0, 3) === 'ID3') {
    if (bytes.length < 10 || bytes[3] < 2 || bytes[3] > 4) return false;
    const size = bytes.subarray(6, 10);
    if (size.some((byte) => byte > 127)) return false;
    at = 10 + size.reduce((length, byte) => length * 128 + byte, 0);
    if (bytes[3] === 4 && (bytes[5] & 16)) at += 10;
  }
  return at + 4 <= bytes.length && bytes[at] === 0xff && (bytes[at + 1] & 0xe6) === 0xe2 &&
    (bytes[at + 1] & 0x18) !== 0x08 && (bytes[at + 2] & 0xf0) !== 0xf0 && (bytes[at + 2] & 0x0c) !== 0x0c;
}

function isOgg(bytes) {
  if (bytes.length < 27 || ascii(bytes, 0, 4) !== 'OggS' || bytes[4] !== 0) return false;
  const end = 27 + bytes[26];
  const payload = bytes.subarray(27, end).reduce((sum, size) => sum + size, 0);
  return end + payload <= bytes.length;
}

const MEDIA_HEADER = new Map([
  ['.svg', isSvg],
  ['.glb', isGlb],
  ['.wav', (bytes) => riffEnd(bytes, 'WAVE') >= 20],
  ['.mp3', isMp3],
  ['.ogg', isOgg],
]);

function assetFiles(folder) {
  const files = [];
  const folders = [[folder, 0]];
  let entries = 0;
  while (folders.length) {
    const [dir, depth] = folders.pop();
    if (depth > DEPTH_LIMIT) throw new CliError('Media check folders can be nested up to 32 levels deep.');
    const before = ordinaryStat(dir);
    if (!before.isDirectory()) throw new CliError('Give an ordinary project folder for the media check.');
    const handle = fs.opendirSync(dir);
    try {
      if (!sameEntry(before, ordinaryStat(dir))) throw new CliError('The project folder changed during the check.');
      for (let entry; (entry = handle.readSync());) {
        if (++entries > ENTRY_LIMIT) throw new CliError('Choose a project folder with at most 10,000 entries.');
        if (!publicName(entry.name)) continue;
        const file = path.join(dir, entry.name);
        if (entry.isSymbolicLink()) throw new CliError('Media checks require ordinary files and folders without links.');
        if (entry.isDirectory()) folders.push([file, depth + 1]);
        else {
          const ext = path.extname(entry.name).toLowerCase();
          if (!IMAGE_SIZE.has(ext) && !MEDIA_HEADER.has(ext)) continue;
          const stat = ordinaryStat(file);
          if (!stat.isFile()) throw new CliError('Media checks require ordinary files.');
          files.push({ file, ext, stat });
        }
      }
    } finally {
      handle.closeSync();
    }
  }
  return files;
}

function assetHeaders(files, minPx) {
  const seen = new Set();
  const frames = new Map();
  let invalid = 0;
  let small = 0;
  let duplicates = 0;
  let mismatched = 0;
  for (const { file, ext, stat } of files) {
    const bytes = readFile(file, stat);
    if (bytes.length > 0) {
      const digest = createHash('sha256').update(bytes).digest('hex');
      if (seen.has(digest)) duplicates++;
      seen.add(digest);
    }
    const size = IMAGE_SIZE.get(ext)?.(bytes);
    if (!size?.every((dimension) => dimension > 0 && dimension <= 0x7fffffff)) {
      if (!MEDIA_HEADER.get(ext)?.(bytes)) invalid++;
      continue;
    }
    if (Math.min(...size) < minPx) small++;
    const stem = path.basename(file, path.extname(file));
    const numbered = /(?:^|\D)(?<number>\d+)$/u.exec(stem);
    if (numbered) {
      const prefix = stem.slice(0, -numbered.groups.number.length).replace(/[-_ ]$/, '');
      const key = path.join(path.dirname(file), prefix + ext);
      const dimensions = size.join('x');
      if (frames.has(key) && frames.get(key) !== dimensions) mismatched++;
      else frames.set(key, dimensions);
    }
  }
  report('opens', invalid === 0, 'Every asset has a recognized header.', 'Some assets lack a recognized header.');
  report('min-size', small === 0, 'Raster images meet the size minimum.', 'Some raster images fall below the size minimum.');
  report('duplicates', duplicates === 0, 'Asset contents are unique.', 'Some assets contain identical bytes.');
  report('sets', mismatched === 0, 'Numbered image frames share dimensions within each set.', 'A numbered image set has mismatched frame dimensions.');
}

function assets(folder, options) {
  const maxFile = positive(options['max-kb'], 'max-kb', ASSET_LIMIT / KB) * KB;
  const maxTotal = positive(options['max-total-mb'], 'max-total-mb', TOTAL_LIMIT / MB) * MB;
  const minPx = positive(options['min-px'], 'min-px', 0x7fffffff, true);
  const files = assetFiles(folder);
  report('found', files.length > 0, 'Found supported media files.', 'No supported media files found.');
  if (files.length === 0) return;
  const fileBudget = files.every(({ stat }) => stat.size <= maxFile);
  const totalBudget = files.reduce((total, { stat }) => total + stat.size, 0) <= maxTotal;
  report('file-budget', fileBudget, 'Assets meet the per-file budget.', 'Some assets exceed the per-file budget.');
  report('total-budget', totalBudget, 'Assets meet the combined size budget.', 'Assets exceed the combined size budget.');
  if (fileBudget && totalBudget) assetHeaders(files, minPx);
}

export default {
  name: 'check',
  summary: 'Check the freshness of local JSON and inspect project media files.',
  usage,
  async run([check, ...args]) {
    if (!check || check === '--help' || check === '-h') return console.log(usage);
    if (!Object.hasOwn(OPTIONS, check)) throw new CliError('Choose fresh or assets.\n' + usage);
    const [input, options] = argumentsFor(check, args);
    try {
      const target = localTarget(input);
      if (check === 'fresh') fresh(target, options);
      else assets(target, options);
    } catch (error) {
      if (error instanceof CliError) throw error;
      throw new CliError('Could not read the selected project input. Use an ordinary local path without links.');
    }
  },
};
