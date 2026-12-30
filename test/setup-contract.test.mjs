import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DEFAULTS, judgeCalls, PRESETS, ROLES, setPath } from '../lib/config.mjs';
import { MIN_JUDGE_MINUTES } from '../lib/review.mjs';
import { GRIND_LIMIT, GRIND_STALL } from '../lib/rounds.mjs';
import { ROOT } from './helpers.mjs';

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').replaceAll('\r\n', '\n');
const skill = (name) => read(`skills/${name}/SKILL.md`).split('\n---\n')[1];
const setup = skill('100x-setup');
const router = skill('100x');
const cook = skill('100x-cook');
const grind = skill('100x-grind');
const open = read('skills/100x/references/open.md');
const numberWord = (number) => ['zero', 'one', 'two', 'three', 'four', 'five'][number] ?? String(number);

function step(body, number) {
  const steps = body.split(/^## Steps$/m)[1]?.split(/^## /m)[0];
  const entry = steps?.split(/^(?=\d+\. )/m).find((part) => part.startsWith(`${number}. `));
  assert.ok(entry, `step ${number} is present`);
  return entry;
}

test('the router and Setup find a working CLI before any config or reference command', () => {
  for (const [name, body] of [['router', router], ['Setup', setup]]) {
    const commands = [...body.matchAll(/`((?:~\/\.100x\/bin\/)?100x [^`\n]+)`/g)].map(([, command]) => command);
    assert.deepEqual(commands.slice(0, 2), ['100x version', '~/.100x/bin/100x version'], name);
    const recovery = body.split('\n\n').find((paragraph) => paragraph.startsWith('Run `100x version`'));
    assert.ok(recovery, `${name} names CLI recovery at the start`);
    assert.match(recovery, /If unavailable, try `~\/\.100x\/bin\/100x version` and use that path throughout/, name);
    assert.match(recovery, /If both fail, stop before any configuration or `100x ref` call and install nothing yourself/, name);
    assert.match(recovery, /Tell the owner to run `scripts\/install\.sh` only from an identified 100x source checkout containing both that script and `bin\/100x\.mjs`/, name);
    assert.match(recovery, /For a plugin, a copy or an unknown source, point to .*docs\/install\.md#install-a-pinned-release[^\n]*checksum/, name);
  }
});

test('Setup confirms five choices and verifies them at the effective scope before claiming a save', () => {
  const first = step(setup, 1);
  assert.match(first, /Check scope first.*For global choices work outside every project, including its ancestors/);
  assert.match(first, /For local choices stay in the project\. Run `100x config print --sources`/);
  assert.match(step(setup, 2), /Setup is global unless the owner says "local" or "this project"/);
  const confirm = step(setup, 5);
  assert.deepEqual([...confirm.matchAll(/^ {3}([A-Za-z ]+): <model>, <effort>$/gm)].map(([, role]) => role),
    ['Builds', 'Judge', 'Backup judge', 'Quick jobs', 'Overnight']);
  assert.match(confirm, /"ok" saves it/);

  const writes = step(setup, 6);
  assert.deepEqual(/`100x config role <([^>]+)>/.exec(writes)?.[1].split('|'), ROLES.filter((role) => role !== 'fallback'));
  assert.match(writes, /Save the primary judge before the backup\. For fallback omit `--provider` because it shares the judge['’]s provider/);
  assert.match(step(setup, 4), /Backup judge\.\*\* Choose another available model under the primary judge['’]s provider[^\n]*A helper lock takes precedence/);
  assert.match(writes, /If `review\.command` is set, explain that the command still starts the judge/);
  assert.match(writes, /Remove it only with explicit permission in the scope that defines it/);
  assert.match(writes, /Never change a global command during local setup/);

  const saved = step(setup, 10);
  assert.match(saved, /Check every write\. Run `100x config validate` and read back `100x config print --sources` in the chosen scope/);
  assert.match(saved, /On failure or mismatch, name what failed or was only partly saved\. Make no success claim/);
  assert.match(saved, /On success reply with the five saved choices and "Saved for every project" or "Saved for this project only"/);
});

test('Setup uses one structured doctor warning without treating configuration as login or review', () => {
  const diagnosis = step(setup, 11);
  assert.match(diagnosis, /In that same scope run `100x doctor --json`/);
  assert.match(diagnosis, /Read the `judge` row even on a nonzero exit from another check/);
  assert.match(diagnosis, /Add at most one warning, its `advice` when present/);
  assert.match(diagnosis, /A configured selection proves no login or successful review/);
  assert.match(diagnosis, /When the call fails without a usable row, say "The review settings could not be checked\. Run 100x doctor again"/);
  assert.match(diagnosis, /Never start a judge to test the login/);
});

test('Setup distinguishes preset judge calls from the extra rounds a grind can use', () => {
  const presets = step(setup, 7);
  assert.ok(presets.includes(`A normal run is already light, at most ${judgeCalls(DEFAULTS)} judge looks`));
  assert.match(presets, /Lite keeps the usual rounds light\. A grind can still add rounds/);
  for (const name of ['medium', 'full']) {
    const settings = structuredClone(DEFAULTS);
    for (const [key, value] of Object.entries(PRESETS[name])) setPath(settings, key, value);
    const description = presets.split(`\`100x config preset ${name}\`:`)[1]?.split('.')[0];
    assert.ok(description, `${name} describes its schedule and cost`);
    assert.ok(description.trimStart().startsWith(`${settings.polish.passes} `), `${name} has ${settings.polish.passes} polish passes`);
    assert.match(description, new RegExp(`up to ${settings.review.rounds}\\b`), `${name} allows ${settings.review.rounds} usual review rounds`);
    assert.ok(description.includes(`up to ${judgeCalls(settings)} calls before extra grind rounds`), `${name} distinguishes its usual judge calls from grind calls`);
  }
  assert.ok(presets.includes(`A grind can extend final review to ${GRIND_LIMIT} rounds even on lite`));
});

test('fresh and resumed Grind and Cook disclose effective settings, costs, stops and previews before work', () => {
  assert.match(router, /^3\. `100x init`[^\n]*`100x run set tagPrefix 100x\/glow`[^\n]*every stage tag/m);
  assert.match(skill('100x-continue'), /`tagPrefix` in `100x run show`/);
  assert.match(router, /^8\. Send the pre-flight[^\n]*a review line, up to two assumptions/m);
  assert.match(open, /`Time:`, `Review:`, `Assuming:`/);
  assert.match(router, /^8\. Send the pre-flight[^\n]*`references\/open\.md` has the rules/m);
  assert.match(open, /`100x-grind` did, and then run `100x config set review\.grind true --local`[^\n]*`100x config preset full --local --keep-mine`, before the number phrases/);
  const existingGrind = step(grind, 3);
  assert.match(existingGrind, /Before fresh or resumed work, send the pre-flight\. A new build uses the router's step 8/);
  assert.match(step(grind, 2), /Leave its preset alone/);
  const cookPlan = step(cook, 2);
  assert.match(cookPlan, /`100x config set review\.grind true --local`, then `100x config preset full --local --keep-mine`/);
  assert.match(cookPlan, /`100x clock set <when>` without `--fill`[^\n]*With no time there is no clock and no watchdog/);
  const cookPreflight = step(cook, 4);
  assert.match(cookPreflight, /Send step 8 of the `100x` skill before building[^\n]*Read `100x config` after overrides/);

  const resume = step(skill('100x-continue'), 4);
  const [resumeCook, resumeGrind] = resume.split('   - Any other grind');
  assert.match(resumeCook, /keep the existing deadline[\s\S]*After restoring those settings and before more work, repeat the short pre-flight in step 4 of `100x-cook` with the remaining time and the effective settings/);
  assert.match(resumeGrind, /keeps the `100x-grind` skill[^\n]*Turn `review\.grind` on again[^\n]*repeat the pre-flight in step 3 of that skill with the current settings and remaining time, then continue at step 4/);

  const openPreflight = open.split(/^## Step 8\. The pre-flight$/m)[1];
  assert.match(openPreflight, /`100x clock` after local choices[^\n]*actual settings, including lite and custom values/);
  assert.ok(openPreflight.includes(`Standard allows ${numberWord(DEFAULTS.polish.passes)} polish pass and up to ${numberWord(DEFAULTS.review.rounds)} review rounds`));
  const full = PRESETS.full;
  assert.ok(openPreflight.includes(`Full normally has ${numberWord(full['polish.passes'])} judged polish passes and ${numberWord(full['review.rounds'])} review rounds`));
  const stops = new RegExp(`green light, ${numberWord(GRIND_STALL)} ship tests(?: in a row)? (?:with no|without) improvement, ${GRIND_LIMIT}(?: total)?(?: review)? rounds,? or too little time`);
  for (const [name, preflight] of [['router', openPreflight], ['existing Grind', existingGrind], ['Cook', cookPreflight]]) {
    assert.match(preflight, /read `100x config`/i, name);
    assert.match(preflight, /`100x doctor --json`[^.]*`judge` row|`judge` row[^.]*`100x doctor --json`/, name);
    assert.match(preflight, /polish passes, which (?:have|get) a judge, (?:who reviews|the judge) and (?:the )?usual review (?:limit|rounds)/, name);
    assert.match(preflight, /(?:deadline|time left)[^.]*or (?:say )?no clock/, name);
    assert.match(preflight, stops, name);
    assert.match(preflight, /can take hours and use a large share of a plan/, name);
    assert.match(preflight, /`100x config get deploy\.preview`/, name);
  }
  assert.match(openPreflight, /automatic previews on signed-in hosting when enabled/);
  for (const preflight of [existingGrind, cookPreflight]) {
    assert.match(preflight, /When `100x config get deploy\.preview` says `auto`, warn that signed-in hosting may publish a preview automatically/);
  }

  const ship = read('skills/100x/references/ship.md');
  assert.ok(ship.includes(`\`deploy.preview\` is \`${DEFAULTS.deploy.preview}\` by default`));
  assert.match(existingGrind, /Production needs explicit permission/);
  assert.match(step(cook, 9), /`100x ref ship` for previews\. Production needs explicit permission/);
});

test('the judge guide applies the clock and the review time limit before each round', () => {
  const judge = skill('100x-judge');
  assert.match(judge, /Before each round run `100x clock`/);
  assert.match(judge, /`100x review-call` sizes `deadlineMinutes` to the clock, at most `review\.timeoutMinutes`/);
  assert.ok(judge.includes(`A judge needs ${MIN_JUDGE_MINUTES} minutes`));
  assert.match(judge, /When `review-call` says there is no room, stop the rounds, run the `100x run set review` command it prints, and finish/);
});
