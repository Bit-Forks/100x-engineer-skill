// The studio expects a root-level spec. Keep one editable copy in docs/readme and supply its paths explicitly.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawCards } from './readme-cards.mjs';
import { drawShowcase } from './art/showcase.mjs';
import { rail } from './art/rail.mjs';
import { readSection, renderSection } from '../lib/harness-docs.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = 'docs/readme/readme.spec.json';
const spec = JSON.parse(fs.readFileSync(path.join(root, source), 'utf8'));
const install = spec.blocks.find((block) => block.name === 'install');
if (!install || readSection(install.markdown) !== renderSection()) {
  throw new Error('Sync the harness section in ' + source + ' with renderSection() before building');
}
// The studio starts only when its module URL matches the invoked path.
// Resolve the sibling even when contributors share it through a symlink.
const invoke = (script, ...args) => execFileSync(process.execPath,
  [fs.realpathSync(path.resolve(root, script)), ...args], { cwd: root, stdio: 'inherit' });
const scratch = path.join(root, 'readme.spec.json');
const content = JSON.stringify({ ...spec, claims: 'docs/readme/claims.json' });
fs.writeFileSync(scratch, content, { flag: 'wx' });
try {
  // The studio validates every link in raw Markdown before drawing its
  // own components. These files must exist even on a first build.
  const art = path.join(root, 'docs/img/readme');
  fs.mkdirSync(art, { recursive: true });
  const save = (file, data) => {
    if (fs.existsSync(file)) {
      const current = fs.readFileSync(file, 'utf8');
      if (current === data) return;
      if (!current.includes('<!--github-readmes-->')) throw new Error('Unmanaged artwork ' + file);
    }
    fs.writeFileSync(file, data);
  };
  drawShowcase((name, data) => save(path.join(art, name + '.svg'), data));
  save(path.join(root, 'docs/img/night-shift.svg'), rail());
  save(path.join(root, 'docs/img/night-shift.still.svg'), rail({ still: true }));
  invoke('../github-readmes-system/scripts/studio-build.mjs', '.');
} finally {
  if (fs.readFileSync(scratch, 'utf8') === content) fs.unlinkSync(scratch);
}
drawCards(root, spec);
invoke('scripts/readme-tidy.mjs');
invoke('../github-readmes-system/bin/github-readmes.mjs', 'claims', source, '--root', '.');
