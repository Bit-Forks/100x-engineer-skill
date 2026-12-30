// Read the public protocol once. Run cards and owner probes have separate renderers and separate destinations.
import assert from 'node:assert/strict';

export const rehearsalLabel = 'Rehearsal using our own example';
export const arms = { P: 'Plain', K: 'Keep-going', C: 'Cook' };
export const checks = ['C1', 'C8', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'];

function table(text, header) {
  const block = text.split('\n\n').find((part) => part.startsWith('| ' + header + ' |'));
  assert.ok(block, 'Missing protocol table ' + header);
  return block.split('\n').slice(2).map((line) => {
    assert.ok(line.startsWith('| ') && line.endsWith(' |'), 'Bad protocol row');
    return line.slice(2, -2).split(' | ');
  });
}

function extract(text, pattern) {
  const item = text.match(pattern)?.[1];
  assert.ok(item, 'Review the revised protocol before generating cards. Missing ' + pattern);
  return item;
}

export function parseMethod(markdown) {
  const text = markdown.replaceAll('\r\n', '\n');
  const order = table(text, 'ID | Order');
  const primary = table(text, 'ID | C1. Main job');
  const conditions = table(text, 'ID | C3 state');
  const other = table(text, 'Check');
  const claims = table(text, 'Approach');
  const cook = extract(claims.find(([arm]) => arm === 'Cook')?.[1] ?? '', /Send `(\/[\w-]+)`, one space/);
  const followup = extract(text, /follow-up for K\.\n\n> (.+)/);
  const reply = extract(text, /in any arm\.\n\n> (.+)/);
  const resume = extract(text, /Cook handoff use `([^`]+)`/);
  const cap = Number(extract(text, /Allow \*\*(\d+) active minutes/));
  assert.equal(cap, 120, 'Review the external clock against the method');
  assert.match(text, /at most ten follow-ups.*two consecutive follow-up answers/);
  assert.match(text, /Answer at most three times in a run\. Stop at the fourth question/);
  assert.match(text, /permit one documented mechanical resume/);
  const groups = order.map(([id, sequence, brief], index) => {
    assert.equal(id, String(index).padStart(2, '0'));
    assert.equal(sequence.split(' ').sort().join(''), 'CKP');
    assert.ok(brief?.trim());
    if (!index) return { id, sequence, brief, probes: null };
    const [mainId, C1, C8] = primary[index - 1];
    const [probeId, ...cases] = conditions[index - 1];
    assert.equal(mainId, id);
    assert.equal(probeId, id);
    const probes = { C1, C8 };
    for (const [label, instructions] of other) {
      const key = label.split('.')[0];
      const input = cases[Number(key.slice(1)) - 3];
      probes[key] = input === 'N/A' ? input : [input, instructions].filter(Boolean).join('. ');
    }
    assert.deepEqual(Object.keys(probes), checks);
    assert.ok(checks.every((key) => probes[key]?.trim()));
    return { id, sequence, brief, probes };
  });
  assert.equal(groups.length, 7);
  assert.equal(new Set(groups.slice(1).map((g) => g.sequence)).size, 6);
  assert.equal(primary.length, 6);
  assert.equal(conditions.length, 6);
  const sessions = groups.flatMap(({ id, sequence, brief }, i) => sequence.split(' ').map((arm, j) => {
    const number = String(i * 3 + j + 1).padStart(2, '0');
    const cell = id + '-' + arm;
    return { number, id, arm, cell, file: number + '-' + cell + '.md', first: arm === 'C' ? cook + ' ' + brief : brief };
  }));
  return {
    text, groups, sessions, followup, reply, resume, cap,
    disclosure: extract(text, /\n> (I created .+)\n/),
    practice: extract(text, /\n2\. (Rehearse .+)/),
    procedure: extract(text, /## The owner's test cards\n\n([\s\S]*?)\n\n\| ID/),
    checklist: extract(text, /\n(Only the printed N\/A .*)/),
    picture: extract(text, /\n(For 02 use synthetic .*)/),
  };
}

export function runCard(method, session) {
  const { number, cell, id, arm, first } = session;
  const setup = arm === 'C'
    ? 'Frozen install and setup confirmed in a fresh client. Preview off. Save effective settings after modifiers.'
    : 'No 100x executable, instructions, cache or skills accessible.';
  const words = [
    '# ' + number + ' · ' + cell + (id === '00' ? ' · ' + rehearsalLabel : ''),
    'Reset to the clean image. Check [isolation](../ISOLATION.md), the frozen builder, effort, quota and permissions. ' + setup + ' Save the preflight. Start the external clock at submission.',
    '## First message', '> ' + first,
    '## Allowed replies',
    'Only for a product question, at most three times', '> ' + method.reply,
    'Use the fixed permission policy. Decline unsafe actions. No hints. Allow one documented client-required resume on the same clock' + (arm === 'C' ? ' or `' + method.resume + '` for an explicit handoff.' : '.'),
  ];
  if (arm === 'K') words.push('Only after a final answer, in the same session', '> ' + method.followup);
  const end = arm === 'K'
    ? 'Stop after ten follow-ups or two consecutive follow-up answers with unchanged authored paths and bytes. Compare snapshots after each answer. The first answer does not count. A change resets the streak.'
    : 'Stop at the final answer.';
  words.push('## Stop', end + ' Stop on the fourth product question or at ' + method.cap + ' active minutes, whichever comes first. Stop the process tree at the cap. Pause only for a documented provider quota lockout with no work running.',
    '## Save', 'Before opening anything, preserve a snapshot and the clock in `evidence/' + cell + '-1/`. Fill `records/' + cell + '-1.json`. A permitted replacement uses `-2` and keeps the original. [Operator instructions](../START-HERE.md)');
  return words.join('\n\n');
}

export function testPage(method, group) {
  if (!group.probes) return '# ' + rehearsalLabel + '\n\n' + method.practice + '\n\nSave observations only. No grades.';
  const parts = ['# ' + group.id + ' · Owner only', method.procedure];
  if (group.id === '02') parts.push(method.picture, 'Use `fixtures/` on the scoring machine only.');
  for (const key of checks) parts.push('## ' + key, group.probes[key]);
  parts.push(method.checklist, 'Keep a recording or screenshot of the first screen, both primary outcomes and the first failure if there is one. Save startup errors even if no screen opens.');
  return parts.join('\n\n');
}
