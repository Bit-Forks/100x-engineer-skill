import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { EDITS, LEFT_OUT, leftOut, NOTE_HEADING, pluginText } from '../lib/claude-plugin-edits.mjs';
import { buildPlugin, HAND_WRITTEN, ICON, LIMITS, listFiles, PLUGIN_DIR, pluginProblems, SCRIPT } from '../lib/claude-plugin.mjs';
import { parseSkillFrontmatter } from '../lib/skill-spec.mjs';
import { ROOT, write } from './helpers.mjs';

// These are the checks of https://claude.com/docs/plugins/pre-submission-checklist that `claude plugin validate` does not run, so a change here cannot
// leave the directory's validation to find it after a push.
const dir = path.join(ROOT, PLUGIN_DIR);
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(dir, '.claude-plugin', 'plugin.json'), 'utf8'));
const files = listFiles(dir);
const markdown = new Map(files.filter((rel) => rel.endsWith('.md')).map((rel) => [rel, fs.readFileSync(path.join(dir, rel), 'utf8')]));
const skillDocs = [...markdown.keys()].filter((rel) => rel.startsWith('skills/'));
const entrypoints = skillDocs.filter((rel) => /^skills\/[^/]+\/SKILL\.md$/.test(rel));
const guides = skillDocs.filter((rel) => rel.startsWith('skills/100x/references/'));
const readme = markdown.get('README.md');
const sources = listFiles(path.join(ROOT, 'skills'));

const IMAGES = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);
const TEXT = new Set(['.md', '.json', '.txt', '.tsv', '.yml', '.yaml', '.html', '.css']);

test('plugins/100x matches the reviewed sources', () => {
  assert.deepEqual(pluginProblems(ROOT), [], 'run `node scripts/build-claude-plugin.mjs`');
});

test('the manifest carries the name, version, license and author the directory reads', () => {
  assert.match(manifest.name, /^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$/);
  assert.equal(manifest.version, pkg.version, 'raise the version with package.json on every release');
  assert.equal(manifest.license, pkg.license);
  assert.ok(manifest.description && manifest.author?.name);
  for (const key of ['hooks', 'mcpServers', 'commands', 'agents']) assert.ok(!(key in manifest), `the README says the plugin has no ${key}`);
});

test('the plugin folder respects directory file type and size limits', () => {
  assert.ok(files.length <= LIMITS.maxFiles, `${files.length} files, at most ${LIMITS.maxFiles}`);
  for (const rel of files) {
    const file = path.join(dir, rel);
    const ext = path.extname(rel).toLowerCase();
    assert.ok(!fs.lstatSync(file).isSymbolicLink(), `${rel} is a symbolic link`);
    assert.ok(!/(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|__MACOSX)(\/|$)/.test(rel), `${rel} is a system file`);
    assert.ok(IMAGES.has(ext) || TEXT.has(ext) || ['LICENSE'].includes(rel), `${rel} is not a text file or an image`);
    if (!IMAGES.has(ext)) assert.ok(fs.statSync(file).size < LIMITS.maxTextBytes, `${rel} is ${LIMITS.maxTextBytes} bytes or more`);
  }
  for (const folder of ['bin', 'hooks', 'commands', 'agents']) assert.ok(!fs.existsSync(path.join(dir, folder)), `${folder}/ stays out: a top-level bin/ stops claude.ai and Cowork from installing the plugin`);
  assert.ok(!fs.existsSync(path.join(dir, '.mcp.json')));
});

// The directory accepts these only from a Verified organization, and the portal blocks the submission for any other: see LOCAL_CODE_FILE_TYPE in its report.
test('the plugin folder holds no script, no package-manager file and none of the file kinds the portal restricts to Verified organizations', () => {
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  const packageFiles = /^(package(-lock)?\.json|npm-shrinkwrap\.json|pnpm-(lock|workspace)\.ya?ml|yarn\.lock|bun\.lockb?|requirements[^/]*\.txt|pyproject\.toml|Pipfile(\.lock)?|poetry\.lock|uv\.lock|Gemfile(\.lock)?|\.npmrc|\.yarnrc(\.yml)?|bunfig\.toml|uv\.toml)$/i;
  for (const rel of files) {
    const name = path.basename(rel);
    const bytes = fs.readFileSync(path.join(dir, rel));
    assert.ok(!SCRIPT.test(name), `${rel} is a script, which the portal takes only from a Verified organization`);
    assert.ok(!packageFiles.test(name), `${rel} is a package manager file`);
    assert.ok(!/^(claude|claude\.local|agents)\.md$/i.test(name), `${rel} is a file Claude Code reads as instructions`);
    assert.ok(!/[:\\<>"|?*]/.test(rel) && !/(^|\/)(con|prn|aux|nul|com\d|lpt\d)(\.|\/|$)/i.test(rel), `${rel} has a name not every computer keeps`);
    if (IMAGES.has(path.extname(rel).toLowerCase())) continue;
    assert.notEqual(bytes.subarray(0, 2).toString('latin1'), '#!', `${rel} starts with #!`);
    assert.ok(!bytes.includes(0), `${rel} holds a NUL byte`);
    assert.doesNotThrow(() => utf8.decode(bytes), `${rel} is not UTF-8`);
    // The upload check has classified a text file containing an SVG tag as an SVG.
    assert.ok(!/<svg\b/i.test(bytes.toString('utf8')), `${rel} holds an SVG tag, which the portal can take for an SVG file under another name`);
    // A content sniffer can classify an import line that ends with a semicolon as Java source.
    assert.ok(!/^import [^\n]*;[ \t]*$/m.test(bytes.toString('utf8')), `${rel} has an import line that ends with a semicolon, which a content sniffer reads as Java source`);
  }
  const inManifestFolder = files.filter((rel) => rel.startsWith('.claude-plugin/'));
  assert.deepEqual(inManifestFolder, ['.claude-plugin/icon.png', '.claude-plugin/plugin.json'], 'only the manifest and the icon go in .claude-plugin');
});

test('every call in the plugin form names the plugin by its manifest name', () => {
  const callForm = /\/([a-z0-9][a-z0-9-]*):(100x(?:-[a-z]+)?)\b/g;
  let seen = 0;
  for (const [rel, text] of markdown) {
    for (const [, prefix, name] of text.matchAll(callForm)) {
      seen += 1;
      assert.equal(prefix, manifest.name, `${rel} calls /${prefix}:${name} but the plugin is ${manifest.name}`);
      assert.ok(entrypoints.includes(`skills/${name}/SKILL.md`), `${rel} calls the unshipped skill ${name}`);
    }
  }
  assert.ok(seen >= 4, 'the README and the skills show how to call the plugin');
  assert.notEqual(manifest.name, '100x', 'the directory refuses 100x as a look-alike of loot, Loop and 1dox');
});

test('the icon is a square PNG of 512 to 2048 pixels under 2 MB, which the directory takes once, at the first submission', () => {
  assert.equal(manifest.icon, `./${ICON}`);
  const bytes = fs.readFileSync(path.join(dir, ICON));
  assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const [width, height] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  assert.equal(width, height);
  assert.ok(width >= 512 && width <= 2048, `${width} px`);
  assert.ok(bytes.length < 2 * 1024 * 1024);
});

test('the README has at least 40 words outside code blocks, and the license is there', () => {
  const words = readme.replace(/```[\s\S]*?```/g, ' ').split(/\s+/).filter(Boolean).length;
  assert.ok(words >= LIMITS.minReadmeWords, `${words} words`);
  assert.ok(files.includes('LICENSE'));
  assert.equal(HAND_WRITTEN.every((rel) => files.includes(rel)), true);
});

test('no file in the plugin starts an agent with a flag that skips permission prompts or turns approvals off', () => {
  const flags = /bypassPermissions|--dangerously-[a-z-]+|--yolo\b|--full-auto\b|--permission-mode\s+(?:bypass|dontAsk|auto|acceptEdits)|--approval-mode\s+(?:yolo|auto)|--ask-for-approval\s+never|danger-full-access|--no-approvals?\b/i;
  for (const rel of files.filter((f) => !IMAGES.has(path.extname(f).toLowerCase()))) {
    const hit = flags.exec(fs.readFileSync(path.join(dir, rel), 'utf8'));
    assert.equal(hit, null, `${rel} shows ${hit?.[0]}`);
  }
});

test('the plugin does not offer a shell command that launches an agent or grants it tools', () => {
  const agent = /^[ \t]*(?:\$[ \t]+)?(?:claude|codex|gemini|agy|opencode|cursor-agent)(?:[ \t]|$)/im;
  for (const [rel, text] of markdown) {
    assert.doesNotMatch(text, /--allowedTools|--allowed-tools|allow(ed)?Tools\s*[:=]|Bash\(/, `${rel} shows a tool allow list`);
    assert.doesNotMatch(text, /--permission-mode|--dangerously-|--yolo\b|bypassPermissions|auto(?:nomous)? mode/i, `${rel} names a permission mode`);
    for (const [, , body] of text.matchAll(/^[ \t]*(`{3,}|~{3,})(?:sh|bash|shell|zsh|text)?[ \t]*\n([\s\S]*?)^[ \t]*\1[ \t]*$/gm)) {
      assert.doesNotMatch(body, agent, `${rel} runs another agent from the shell`);
    }
    assert.doesNotMatch(text, /`(?:claude|codex|gemini|agy|opencode|cursor-agent)\s+[^`\n]+`/i, `${rel} shows an agent command`);
  }
});

test('the plugin keeps all thirteen workflows and thirty-three guides without shipping standalone scripts', () => {
  const sharedSkills = sources.filter((rel) => /^[^/]+\/SKILL\.md$/.test(rel) && rel !== '100x-bakeoff/SKILL.md');
  const sharedGuides = sources.filter((rel) => /^100x\/references\/[^/]+\.md$/.test(rel) && rel !== '100x/references/watchdog.md');
  assert.equal(entrypoints.length, 13);
  assert.equal(guides.length, 33);
  assert.deepEqual(entrypoints, sharedSkills.map((rel) => `skills/${rel}`));
  assert.deepEqual(guides, sharedGuides.map((rel) => `skills/${rel}`));
  assert.deepEqual(files.filter((rel) => rel.startsWith('skills/')), [...entrypoints, ...guides].sort());

  for (const pattern of LEFT_OUT) {
    assert.ok(sources.some((rel) => pattern.test(rel)), `${pattern} names nothing in skills/`);
  }
  for (const rel of ['100x-bakeoff/SKILL.md', '100x/references/watchdog.md']) {
    assert.ok(sources.includes(rel), `skills/${rel} remains available to other installs`);
    assert.ok(!files.includes(`skills/${rel}`), `${rel} is absent from the plugin`);
  }
  for (const rel of skillDocs) {
    assert.ok(!leftOut(rel.slice('skills/'.length)), `${rel} was supposed to be omitted`);
  }

  const scripts = sources.filter((rel) => SCRIPT.test(rel)).map((rel) => path.basename(rel));
  assert.ok(scripts.length >= 6, 'the shared skills keep their script templates');
  for (const [rel, text] of markdown) {
    for (const script of scripts) {
      assert.ok(!text.includes(script), `${rel} refers to the standalone script ${script}`);
    }
    assert.doesNotMatch(text, /\b(?:save|extract|copy)\b[^.\n]*\b(?:code block|fenced code)\b[^.\n]*\b(?:run|execute)\b/i, `${rel} instructs readers to extract and run code`);
  }
});

test('every shipped skill is user-invoked and names its bundled guides', () => {
  for (const rel of entrypoints) {
    const name = rel.split('/')[1];
    const text = markdown.get(rel);
    const front = parseSkillFrontmatter(text);
    assert.ok(front, `${rel} has skill metadata`);
    assert.deepEqual(front.problems, [], rel);
    assert.equal(front.fields.name, name, rel);
    assert.equal(front.fields.license, pkg.license, rel);
    assert.equal(front.metadata?.version, pkg.version, rel);
    assert.match(front.raw, /^disable-model-invocation: true$/m, rel);
    assert.ok(!Object.hasOwn(front.fields, 'user-invocable') || front.fields['user-invocable'] === 'true', `${rel} can be invoked by the user`);
    for (const key of ['allowed-tools', 'hooks', 'agent', 'context', 'model']) {
      assert.ok(!Object.hasOwn(front.fields, key), `${rel} sets ${key}`);
    }
    assert.equal(text.split(NOTE_HEADING).length - 1, 1, `${rel} has the plugin note once`);
    assert.ok(readme.includes(`\`${name}\``), `the README lists ${name}`);
  }

  const linkedGuides = new Set();
  for (const rel of skillDocs) {
    const text = markdown.get(rel);
    for (const [, target] of text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+\.md)/g)) {
      if (target.startsWith('skills/100x/references/')) linkedGuides.add(target);
      assert.ok(files.includes(target), `${rel} names ${target}`);
    }
    for (const [, target] of text.matchAll(/`(references\/[\w-]+\.md)`/g)) {
      assert.ok(rel.startsWith('skills/100x/') && files.includes(`skills/100x/${target}`), `${rel} names ${target}`);
    }
    for (const [, target] of text.matchAll(/\]\(([\w./-]+\.md)(?:#[\w-]+)?\)/g)) {
      assert.ok(files.includes(path.posix.join(path.posix.dirname(rel), target)), `${rel} links to ${target}`);
    }
    assert.doesNotMatch(text, /\]\([ \t]*<?(?:https?:\/\/|\/\/)/i, `${rel} links out of the bundle`);
    // Claude Code expands the plugin path when loading a skill entrypoint.
    if (guides.includes(rel)) assert.ok(!text.includes('CLAUDE_PLUGIN_ROOT'), `${rel} uses a variable in a linked guide`);
  }
  assert.deepEqual([...linkedGuides].sort(), guides, 'the skill entrypoints point to every bundled guide');
});

// Review new CLI capabilities before listing them in an agent-facing guide.
const scopedCommands = new Set([
  '-h', '--help', 'brief', 'browsers', 'check', 'clock', 'config', 'doctor', 'finish', 'handoff', 'init', 'log',
  'port', 'prompt', 'proof', 'report', 'run', 'shots', 'solo', 'status', 'triage', 'verify', 'version',
]);

test('agent instructions use only scoped 100x commands', () => {
  const examples = /`(100x[ \t][^`\n]+)`|^[ \t]*(?:\$[ \t]+)?(100x[ \t][^\n]+)$/gm;
  const seen = new Set();
  for (const rel of skillDocs) {
    const text = markdown.get(rel).replaceAll(/\\\n[ \t]*/g, ' ');
    for (const [, inline, line] of text.matchAll(examples)) {
      const command = inline ?? line.trim();
      const scope = /^100x[ \t]+claude(?:[ \t]+([a-z-]+)(?=\s|$)|$)/.exec(command);
      assert.ok(scope, `${rel} uses the unscoped CLI example ${command}`);
      const [, verb] = scope;
      if (!verb) continue;
      assert.ok(scopedCommands.has(verb), `${rel} shows ${verb}, which is unavailable to the plugin agent`);
      seen.add(verb);
      if (verb === 'browsers') assert.match(command, /^100x claude browsers --check$/, rel);
      if (verb === 'init' && command !== '100x claude init') assert.match(command, /\s--no-git(?:\s|$)/, rel);
      if (/^100x claude proof try[ \t]+\S/.test(command)) {
        assert.match(command, /\s--(?:argv|shot)(?:=|\s)/, `${rel} supplies proof arguments or a local screenshot explicitly`);
        assert.doesNotMatch(command, /\s--run(?:[\s=]|$)/, `${rel} instructs proof to run a shell command`);
      }
      if (/^100x claude verify (?:run|add)[ \t]+\S/.test(command)) {
        assert.match(command, /\s--argv(?:=|\s)/, `${rel} supplies verification arguments explicitly`);
      }
      if (verb === 'shots' && command !== '100x claude shots') {
        assert.match(command, /^100x claude shots ['"]?http:\/\/127\.0\.0\.1:/, `${rel} gives a loopback capture target`);
        assert.doesNotMatch(command, /\s--(?:out|sound|init-script)(?:[\s=]|$)/, `${rel} uses unavailable capture options`);
      }
    }
  }
  for (const verb of ['brief', 'browsers', 'check', 'config', 'doctor', 'finish', 'init', 'proof', 'report', 'shots', 'status', 'triage', 'verify']) {
    assert.ok(seen.has(verb), `workflow docs show 100x claude ${verb}`);
  }
});

test('the plugin omits instructions for standalone providers, remote integrations and background work', () => {
  const forbidden = [
    /\b100x (?:ref|helper|watchdog|night|morning|review-run|review-verify)\b/,
    /@cursor\/sdk|CURSOR_API_KEY|cursor-agent|MAX mode|bake-?off|boneworks|unslop(?:-text|\.mjs)?/i,
    /deploy\.preview|deploy\.prod|review\.command|watchdog\.mode|delegateTask|--also\b/,
    /scripts\/install\.sh|docs\/harnesses\.md|~\/\.100x\/(?:config\.json|profile\.md)/,
    /(?:`|^[ \t]*(?:\$[ \t]+)?)(?:git\s+push|gh\s+pr\s+create|gh\s+auth|vercel\s+deploy|netlify\s+deploy|firebase\s+deploy|(?:npm|pnpm|yarn|bun)\s+(?:i|install|add))(?=[ \t`]|$)/im,
    /\b100x claude (?:proof\s+(?:replay|again|run)|verify\s+all)\b/,
  ];
  for (const rel of skillDocs) {
    for (const pattern of forbidden) assert.doesNotMatch(markdown.get(rel), pattern, rel);
  }
});

test('plugin configuration writes are confined to the selected project', () => {
  const setup = markdown.get('skills/100x-setup/SKILL.md');
  assert.match(setup, /`100x claude init --no-git`/, 'setup initializes a project without creating a repository');
  assert.match(setup, /`100x claude config path`/, 'setup identifies the file it changes');
  assert.match(setup, /\bclaude-config\.json\b/, 'setup identifies the Claude-specific settings file');
  const writers = new Set();
  for (const [rel, text] of markdown) {
    assert.doesNotMatch(text, /(?<![\w-])--global\b/, `${rel} mentions a global CLI scope`);
    assert.doesNotMatch(text, /\b100x claude config (?:role|target)\b/, `${rel} uses standalone model settings`);
    for (const [command, verb] of text.matchAll(/\b100x claude config (set|unset|preset) [^`\n]+/g)) {
      writers.add(verb);
      assert.match(command, /(?:^|\s)--local(?:\s|$)/, `${rel} needs a local scope in ${command}`);
    }
  }
  for (const verb of ['set', 'preset']) assert.ok(writers.has(verb), `docs show how to ${verb} the project configuration`);
});

test('the owner handles CLI installation, private evidence preparation and browser installation', () => {
  assert.match(readme, /^## .*\binstall(?:ation)?\b/im);
  assert.match(readme, /\bpinned release\b/i);
  assert.match(readme, /\bSHA-256\b/);
  assert.match(readme, /\b100x claude prepare\b/);
  assert.match(readme, /\b100x claude browsers --install\b/);
  const ownerActions = [/100x claude prepare\b/, /100x claude browsers\b(?![ \t]+--check\b)/];
  for (const action of ownerActions) {
    for (const rel of skillDocs) assert.doesNotMatch(markdown.get(rel), action, rel);
  }
  assert.match(readme, /\b100x claude version\b/);
  assert.match(readme, /~\/\.100x\/audit\.key/);
  assert.match(readme, /\bPlaywright\b/);
  assert.match(readme, /\bChromium\b/);
  for (const rel of entrypoints) {
    const text = markdown.get(rel);
    const { fields } = parseSkillFrontmatter(text);
    assert.match(fields.compatibility, /\bowner\b/i, rel);
    assert.ok(fields.compatibility.includes(pkg.version), `${rel} names the required CLI version`);
    assert.ok(text.includes('`100x claude version`'), `${rel} checks the installed CLI version`);
    assert.match(text, /\$\{CLAUDE_PLUGIN_ROOT\}\/README\.md/, `${rel} sends install questions to the owner documentation`);
  }
});

test('the coupon guide and README describe only outcomes that the scoped receipt can establish', () => {
  const fix = markdown.get('skills/100x/references/fix.md');
  const trials = [...fix.matchAll(/`100x claude proof try "[^"]+" (.*?)`/g)].map(([, args]) => args);
  assert.equal(trials.length, 5);
  const cart = `--argv '["node","scripts/cart-total.mjs","SAVE10"]' --expect '$44.10'`;
  assert.equal(trials[0], cart + " --before --expect-before '$53.90'");
  assert.equal(trials[1], cart);
  assert.match(trials[2], /"HALF"\]' --expect '\$24\.50'/);
  assert.match(trials[3], /"scripts\/cart-total\.mjs"\]' --expect '\$49\.00'/);
  assert.match(trials[4], /--check --argv '\["node","--test","checks\/cart\.mjs"\]'/);
  for (const value of ['$53.90', '$44.10', '$24.50', '$49.00']) assert.ok(readme.includes(value));
  assert.match(readme, /leaves out raw command output/);
});

test('a narrow review stays in chat and the guides name the scope of project comparisons', () => {
  const judge = markdown.get('skills/100x-judge/SKILL.md');
  assert.match(judge, /permitted files takes precedence even when a run exists/);
  assert.match(judge, /findings in chat and leave no records/);
  const trust = markdown.get('skills/100x/references/trust.md');
  assert.match(trust, /tracked and unignored files across the selected project/);
  assert.match(readme, /whole working tree/);
  assert.match(readme, /full run for a screen, including a mockup, needs the evidence key, a browser/);
  assert.match(markdown.get('skills/100x/references/polish.md'), /polish\.dudPasses/);
});

test('shipping stays local and approvals do not come from saved instructions', () => {
  const noDeploy = /\b(?:no|never|do not|does not|skip)\b[^.\n]*\b(?:deploy\w*|previews?|publish\w*)\b|\b(?:deploy\w*|previews?|publish\w*)\b[^.\n]*\b(?:outside|unavailable|disabled)\b/i;
  const ship = markdown.get('skills/100x/references/ship.md');
  assert.match(ship, noDeploy);
  assert.match(ship, /\b100x claude run set ship\b/, 'the guide records the reason when finishing locally');
  assert.match(readme, noDeploy);
  const trust = markdown.get('skills/100x/references/trust.md');
  assert.match(trust, /\bexplicit permission\b[^.\n]*\b(?:chat|session)\b[^.\n]*\b(?:running|executing)\b/i, 'local command execution requires current permission');
  assert.match(trust, /\bOS permissions\b/i, 'the guide describes the local execution boundary');
  assert.match(trust, /`--argv`[^.\n]*\bJSON\b/i, 'the guide describes literal argument arrays');
  for (const rel of entrypoints) {
    const note = markdown.get(rel).split(NOTE_HEADING)[1] ?? '';
    assert.match(note, /\bonly\b[^.\n]*\bexplicit\b[^.\n]*\b(?:request|approval)\b[^.\n]*\b(?:chat|session)\b/i, rel);
    assert.match(note, /\bsaved command\b[^.\n]*\bno permission\b/i, rel);
    assert.match(note, noDeploy, rel);
    assert.match(note, /\bnever\b[^.\n]*\b(?:use|read|handle) (?:credentials|secrets)\b/i, rel);
    assert.match(note, /\bnever\b[^.\n]*\bschedule\b/i, rel);
    assert.match(note, /\bnever\b[^.\n]*\bshare\b[^.\n]*\b(?:service|provider)\b/i, rel);
  }
  for (const [rel, text] of markdown) {
    assert.doesNotMatch(text, /preview when configured|each preview needs|deploy a preview when the project has a deploy setup|(?:can|may) publish a preview automatically|flag automatic previews|puts a preview online by itself/i, rel);
  }
  const judge = markdown.get('skills/100x-judge/SKILL.md');
  assert.match(judge, /\b(?:owner|user)\b[^\n]*\b(?:request\w*|ask\w*|approv\w*|permission)\b/i, 'judging needs an explicit request in the session');
  assert.match(readme, /\bmodel host\b|\bClaude session\b/i, 'the README describes who receives the conversation');
  assert.match(readme, /\.100x\/|\bproject evidence\b/i, 'the README describes the data stored in the project');
});

test('native review is requested in this chat and does not spill into Solo or Overnight', () => {
  const review = markdown.get('skills/100x/references/apps.md');
  assert.match(review, /\b100x claude brief --native\b/);
  assert.match(review, /\b100x claude triage --native\b/);
  assert.match(review, /\bUNREVIEWED\b/);

  const solo = markdown.get('skills/100x-solo/SKILL.md');
  assert.match(solo, /\bnever delegate\b/i);
  assert.doesNotMatch(solo, /\b100x claude (?:brief|triage) --native\b/);
  const night = markdown.get('skills/100x-overnight/SKILL.md');
  assert.match(night, /\b(?:never|no)\b[^.\n]*\banother session\b/i);
  assert.match(night, /\b(?:never|no)\b[^.\n]*\bbackground job\b/i);
});

test('an edit whose passage was reworded or is there twice stops the build and names the file', () => {
  for (const rel of Object.keys(EDITS)) assert.ok(fs.existsSync(path.join(ROOT, 'skills', rel)), `${rel} has edits and is not in skills/`);
  for (const [rel, passage, reworded] of [
    ['100x/references/variants.md', ' (in Cursor `100x helper run`)', ' (on Cursor `100x helper run`)'],
    [
      '100x/references/core.md',
      'List them with `100x ref looks contents`, then print the rules and the one you pick, `100x ref looks "how to use"` and `100x ref looks "deep sea"`.',
      'Read `100x ref looks contents`, then print the rules and the one you pick, `100x ref looks "how to use"` and `100x ref looks "deep sea"`.',
    ],
    ['100x-setup/SKILL.md', '`100x config preset medium`', '`100x config preset medium --global`'],
    ['100x/references/ship.md', 'Do the preview first and test it quickly. Then deploy to production', 'Publish and test the preview first. Then deploy to production'],
  ]) {
    const source = fs.readFileSync(path.join(ROOT, 'skills', rel), 'utf8');
    assert.ok(source.includes(passage), `${rel} contains the passage under test`);
    assert.doesNotThrow(() => pluginText(rel, source));
    const reports = (count) => (error) => error.message.includes(`skills/${rel} matched ${count} times`);
    assert.throws(() => pluginText(rel, source.replace(passage, reworded)), reports(0));
    assert.throws(() => pluginText(rel, source.replace(passage, `${passage}\n${passage}`)), reports(2));
  }
});

test('a change outside the singled-out passages still requires review', () => {
  const rel = '100x/references/looks.md';
  const source = fs.readFileSync(path.join(ROOT, 'skills', rel), 'utf8');
  assert.throws(() => pluginText(rel, `${source}\nAdded guidance.\n`), (error) =>
    error.message.includes(`skills/${rel}`) && error.message.includes('scripts/claude-plugin/sources.json'));
  assert.equal(pluginText(rel, source.replaceAll('\n', '\r\n')), pluginText(rel, source));
});

function withBuildRoot(run) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), '100x-plugin-'));
  try {
    for (const rel of ['LICENSE', 'NOTICE.md', 'skills', 'scripts/claude-plugin']) {
      fs.cpSync(path.join(ROOT, rel), path.join(root, rel), { recursive: true });
    }
    write(path.join(root, 'package.json'), JSON.stringify({ version: '1.2.3', license: 'MIT', repository: { url: 'git+https://github.com/o/r.git' }, keywords: ['k'] }));
    run(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('a rebuild repairs stale generated files and folders while keeping the hand-written files', () => {
  withBuildRoot((root) => {
    const at = (rel) => path.join(root, PLUGIN_DIR, rel);
    write(at('README.md'), 'mine\n');
    write(at(ICON), 'icon');
    write(at('skills/deleted/SKILL.md'), 'x\n');
    write(at('bin/tool'), 'x\n');
    const stale = pluginProblems(root);
    assert.ok(stale.includes('skills/deleted/SKILL.md is not written by the build'));
    assert.ok(stale.includes('skills/100x/SKILL.md is missing'));
    buildPlugin(root);
    assert.deepEqual(pluginProblems(root), []);
    assert.ok(!fs.existsSync(at('bin')), 'the folder the stale file sat in is gone too');
    assert.ok(!fs.existsSync(at('skills/deleted')));
    assert.equal(fs.readFileSync(at('README.md'), 'utf8'), 'mine\n');
    assert.equal(fs.readFileSync(at(ICON), 'utf8'), 'icon');
    assert.equal(JSON.parse(fs.readFileSync(at('.claude-plugin/plugin.json'), 'utf8')).version, '1.2.3');
    const skill = parseSkillFrontmatter(fs.readFileSync(at('skills/100x/SKILL.md'), 'utf8'));
    assert.equal(skill.metadata.version, '1.2.3');
    assert.match(skill.fields.compatibility, /\b1\.2\.3\b/);
    assert.deepEqual(buildPlugin(root), { written: 0, removed: 0 }, 'a second build changes nothing');
  });
});

test('unreviewed additions to the shared source tree stop the plugin build', () => {
  for (const rel of ['skills/100x/references/new-guide.md', 'skills/100x-new/SKILL.md', 'skills/100x/assets/unknown.mjs']) {
    withBuildRoot((root) => {
      write(path.join(root, rel), 'new source\n');
      assert.throws(() => buildPlugin(root), (error) => error.message.replaceAll('\\', '/').includes(rel));
      assert.ok(!fs.existsSync(path.join(root, PLUGIN_DIR)), 'no plugin is written after an unreviewed addition');
    });
  }
});

test('a removed guide cannot silently disappear from the Claude plugin', () => {
  withBuildRoot((root) => {
    const guide = 'skills/100x/references/trust.md';
    fs.unlinkSync(path.join(root, guide));
    assert.throws(() => buildPlugin(root), (error) => error.message.includes(guide));
    assert.ok(!fs.existsSync(path.join(root, PLUGIN_DIR)));
  });
});

test('.gitattributes stays free of what makes the directory refuse to read the repository', () => {
  const text = fs.readFileSync(path.join(ROOT, '.gitattributes'), 'utf8').replace(/#.*$/gm, '');
  assert.ok(!/export-ignore|export-subst|\bfilter=/.test(text));
});
