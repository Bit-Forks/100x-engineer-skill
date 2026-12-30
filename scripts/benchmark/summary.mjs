import assert from 'node:assert/strict';
import { arms, checks } from './method.mjs';
import { validateRecord } from './records.mjs';
import { freshDirectory, put, sealDirectory } from './files.mjs';

export function spread(values) {
  const nums = values.filter(Number.isFinite).sort((a, b) => a - b);
  const mid = Math.floor(nums.length / 2);
  if (!nums.length) return null;
  return { n: nums.length, min: nums[0], median: nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2, max: nums.at(-1) };
}

function totals(method, records, arm, groupIds) {
  const selected = records.filter((r) => r.run[3] === arm && groupIds.includes(r.run.slice(0, 2)));
  const byCheck = {};
  for (const key of checks) {
    const statuses = selected.map((r) => r.grades[key].grade).filter((grade) => grade !== 'N/A');
    const planned = method.groups.filter((g) => groupIds.includes(g.id) && g.probes[key] !== 'N/A').length;
    byCheck[key] = { planned, applicable: statuses.length };
    for (const status of ['Pass', 'Partial', 'Fail', 'Unverified']) byCheck[key][status] = statuses.filter((s) => s === status).length;
  }
  return {
    arm, runs: selected.length, byCheck,
    active: spread(selected.map((r) => r.timing.activeMs / 60000)),
    elapsed: spread(selected.map((r) => r.timing.elapsedMs / 60000)),
    attention: spread(selected.map((r) => r.ownerMinutes)),
    setup: spread(selected.map((r) => r.setupMinutes)),
    turns: spread(selected.map(turns)),
    unfinished: selected.filter((r) => r.unfinished).length,
    tokens: spread(selected.filter((r) => r.tokens.coverage === 'complete').map((r) => r.tokens.total)),
    billed: new Set(selected.map((r) => r.billed.currency).filter(Boolean)).size === 1
      ? spread(selected.filter((r) => r.billed.coverage === 'complete').map((r) => r.billed.amount)) : null,
  };
}

function turns(r) {
  return r.events.filter((e) => e.kind !== 'question' || e.reply !== null).length;
}

export function summarize(kit, approvals) {
  const { method } = kit;
  const seen = new Map();
  for (const entry of approvals) {
    const id = entry.record.run;
    assert.ok(!seen.has(id), 'Duplicate attempt ' + id);
    seen.set(id, entry.record);
  }
  const eligible = new Set();
  for (const record of seen.values()) {
    const previous = seen.get(record.run.slice(0, -1) + '1');
    const result = validateRecord(record, { ...kit, previous });
    if (result.eligible) eligible.add(record.run);
  }
  const cells = method.sessions.filter((s) => s.id !== '00').map((session) => {
    const attempts = [1, 2].map((n) => seen.get(session.cell + '-' + n)).filter(Boolean);
    const counted = attempts.filter((r) => r.status === 'counted');
    assert.ok(counted.length <= 1, 'Multiple counted attempts');
    const record = counted[0] ?? null;
    const pending = !attempts.length || (attempts.length === 1 && attempts[0].status === 'invalid' && attempts[0].incident.authorizeReplacement);
    const state = record ? 'counted' : pending ? 'pending' : 'missing';
    return { cell: session.cell, id: session.id, arm: session.arm, attempts, record, state, eligible: eligible.has(record?.run) };
  });
  const planned = method.groups.slice(1).map((g) => g.id);
  const complete = planned.filter((id) => cells.filter((c) => c.id === id && c.eligible).length === 3);
  const interim = planned.slice(0, 4);
  const groupIds = complete.length === 6 ? planned : interim.every((id) => complete.includes(id)) ? interim : [];
  const counted = cells.filter((c) => c.record).map((c) => c.record);
  const selected = counted.filter((r) => groupIds.includes(r.run.slice(0, 2)));
  const comparable = {
    tokens: selected.length > 0 && selected.every((r) => r.tokens.coverage === 'complete') && new Set(selected.map((r) => r.tokens.source)).size === 1,
    billed: selected.length > 0 && selected.every((r) => r.billed.coverage === 'complete') && new Set(selected.map((r) => r.billed.currency)).size === 1 && new Set(selected.map((r) => r.billed.source)).size === 1,
  };
  return {
    cells, planned: cells.length, counted: counted.length, missing: cells.filter((c) => c.state === 'missing').length,
    pending: cells.filter((c) => c.state === 'pending').length, rehearsals: [...seen.values()].filter((r) => r.run.startsWith('00-')).length,
    complete, groups: groupIds, comparable, currency: comparable.billed ? selected[0].billed.currency : null,
    kind: groupIds.length === 6 ? 'complete' : groupIds.length === 4 ? 'interim' : 'individual',
    byArm: groupIds.length ? Object.keys(arms).map((arm) => totals(method, counted, arm, groupIds)) : [],
    disclosure: method.disclosure.replace('[N]', String(counted.length)).replace('[M]', String(complete.length)),
  };
}

const value = (n) => !Number.isFinite(n) ? 'unavailable' : String(Number(n.toFixed(5)));
const link = (r) => '[' + r.run + '](examples/benchmark-7-apps/' + r.run + '.md)';
const distribution = (stat, n) => stat ? value(stat.median) + ' (' + value(stat.min) + '–' + value(stat.max) + ', ' + stat.n + '/' + n + ')' : 'unavailable';
const money = (r) => r.billed.coverage === 'unknown' ? 'unavailable' : String(r.billed.amount) + ' ' + r.billed.currency + ' (' + r.billed.coverage + ')';
const tokens = (r) => value(r.tokens.total) + ' (' + r.tokens.coverage + ')';

// Free text enters a public copy only from dedicated, owner-reviewed fields. Do not copy raw records or evidence.
function clean(text) {
  assert.ok(typeof text === 'string' && text.trim() && text.length <= 500, 'Supply a concise reviewed public description');
  assert.ok(!/(?:^|\s)(?:\.{0,2}\/|~\/)|\b\w+\.(?:com|org|net|io|dev|app)\b|\b(?:\d{1,3}\.){3}\d{1,3}\b|@|:\/\/|&#/iu.test(text), 'Remove links, addresses and paths from reviewed text');
  assert.ok(!/[\p{C}<>`|[\]\\]|(?:https?:|file:|\/(?:Users|home|var|etc|tmp)\/|[a-z]:\/|\.\.\/)|(?:sk-|gh[pousr]_|github_pat_|Bearer\s|BEGIN [A-Z ]*KEY|password\s*=|secret\s*=)/iu.test(text), 'Withhold private or active material');
  return text.replace(/(?:[\\*_~]|^[#+-])/g, '\\$&');
}

function publicationRow(record, digest) {
  const p = record.publication;
  assert.equal(p?.approvedForSummary, true, 'Owner must clear each summary for publication');
  const stop = clean(p.publicStop);
  const first = record.status === 'counted' ? clean(p.publicFirstFailure) : 'No counted outcome';
  assert.ok(Array.isArray(p.publicDeviations) && p.publicDeviations.length === record.deviations.length, 'Review each deviation');
  assert.match(digest, /^[a-f0-9]{64}$/);
  const lines = [
    '# ' + record.run, 'Owner approval ' + record.owner.date + ' · Private manifest SHA-256 `' + digest + '`',
    'Disposition · ' + record.status + ' · ' + stop, 'First failure · ' + first,
  ];
  if (record.status === 'invalid') lines.push('Incident · ' + record.incident.reason + ' · Replacement authorized ' + (record.incident.authorizeReplacement ? 'yes' : 'no'));
  if (record.replaces) lines.push('Replaces [' + record.replaces + '](' + record.replaces + '.md)');
  if (record.status === 'counted') {
    const { timing, builder, cook } = record;
    lines.push('Builder · ' + [builder.provider, builder.id, builder.effort].map(clean).join(' · '));
    if (cook) lines.push('Judge · ' + clean(cook.actualJudge) + ' · ' + clean(cook.judgeEffort) + ' · ' + cook.rounds + ' rounds');
    const rows = checks.map((key) => {
      const result = record.grades[key];
      const summary = p.publicObservations[key];
      const evidence = result.grade === 'N/A' ? '—' : summary ? clean(summary) : 'Withheld';
      return '| ' + [key, result.grade, evidence].join(' | ') + ' |';
    });
    lines.push(['| Check | Owner grade | Reviewed observation |', '|---|---|---|', ...rows].join('\n'));
    lines.push('Active / elapsed / setup / owner minutes · ' + [timing.activeMs / 60000, timing.elapsedMs / 60000, record.setupMinutes, record.ownerMinutes].map(value).join(' / '),
      'Owner interventions after the first message · ' + turns(record) + ' · ' + ['followup', 'permission', 'question', 'resume'].map((kind) => kind + ' ' + record.events.filter((e) => e.kind === kind).length).join(' · '),
      'Finished · ' + (record.unfinished ? 'no' : 'yes') + ' · Pauses ' + timing.pauses.length,
      'Tokens · ' + tokens(record) + ' · Billed ' + money(record),
      'Token fields · ' + ['input', 'output', 'cacheRead', 'cacheWrite', 'helpers', 'judge'].map((key) => key + ' ' + value(record.tokens[key])).join(' · '),
      'Totals come from the provider. Helper and judge counts are never added a second time.');
  }
  lines.push('Deviations · ' + (p.publicDeviations.map(clean).join(' / ') || 'None recorded'),
    'Omissions · ' + clean(p.exclusions), '[Comparison](../../comparison.md)');
  return { stop, first, text: lines.join('\n\n') + '\n' };
}

function breakdown(result) {
  if (!result.groups.length) return 'Individual observations only. The first four groups do not all qualify for a same-builder comparison.';
  const lines = ['## ' + (result.kind === 'complete' ? 'Six complete groups' : 'Interim summary of the first four groups'),
    '', 'Included groups · ' + result.groups.join(', ') + '. A builder or configuration mismatch excludes the whole group. Partial results remain separate.',
    '', '| Approach | Check | Passes / applicable | Planned | Partial | Fail | Unverified |', '|---|---|---|---|---|---|---|'];
  for (const key of checks) for (const row of result.byArm) {
    const v = row.byCheck[key];
    lines.push('| ' + [arms[row.arm], key, v.Pass + '/' + v.applicable, v.planned, v.Partial, v.Fail, v.Unverified].join(' | ') + ' |');
  }
  lines.push('', '### Time and cost', '', 'Medians with ranges and coverage. Time is in minutes. Costs are comparable only with complete, equivalent coverage.',
    '', '| Approach | Active | Elapsed | Setup | Owner | Interventions | Unfinished | Tokens | Billed |', '|---|---|---|---|---|---|---|---|---|');
  for (const row of result.byArm) {
    const stat = (key) => distribution(row[key], row.runs);
    lines.push('| ' + [arms[row.arm], stat('active'), stat('elapsed'), stat('setup'), stat('attention'), stat('turns'), row.unfinished,
      result.comparable.tokens ? stat('tokens') : 'incomplete coverage', result.comparable.billed ? stat('billed') + ' ' + result.currency : 'incomplete or different coverage'].join(' | ') + ' |');
  }
  return lines.join('\n');
}

export function exportCopies(kit, approvals, destination) {
  const result = summarize(kit, approvals);
  const visible = approvals.filter((item) => !item.record.run.startsWith('00-'));
  assert.ok(kit.freeze && visible.length, 'No approved scored series to export');
  const rows = new Map(visible.map(({ record, digest }) => [record.run, publicationRow(record, digest)]));
  const table = ['| Cell | First failure | C1 | C8 | Status / attempts | Same configuration |', '|---|---|---|---|---|---|'];
  for (const cell of result.cells) {
    const r = cell.record;
    table.push('| ' + [cell.cell, r ? rows.get(r.run).first : '—', r?.grades.C1.grade ?? '—', r?.grades.C8.grade ?? '—',
      [cell.state, ...cell.attempts.map(link)].join(' '), r ? cell.eligible ? 'yes' : 'no' : '—'].join(' | ') + ' |');
  }
  const summary = result.byArm.map((row) => {
    const { C1, C8 } = row.byCheck;
    return arms[row.arm] + ' · C1 ' + C1.Pass + '/' + C1.applicable + ' · C8 ' + C8.Pass + '/' + C8.applicable;
  });
  const evidence = '[Owner observations and costs](docs/comparison.md)';
  const report = [
    '# What failed first', table.join('\n'), result.disclosure,
    result.missing + ' missing cells and ' + result.pending + ' pending. Rehearsals are excluded. [Method](examples/benchmark-7-apps.md)',
    'Tested package · `' + kit.identity.name + '` · SHA-256 `' + kit.identity.sha256 + '` · Source `' + kit.identity.revision + '`',
    'Local freeze · SHA-256 `' + kit.freeze.digest + '`. The method compares the whole experience. It cannot isolate the effect of the judge.',
    breakdown(result),
    '## Per-attempt costs and stops',
    ['| Record | Active min | Owner turns | Tokens | Billed | Stop |', '|---|---|---|---|---|---|',
      ...result.cells.flatMap((c) => c.attempts.map((r) => '| ' + [link(r), Number.isFinite(r.timing?.activeMs) ? value(r.timing.activeMs / 60000) : '—',
        turns(r), tokens(r), money(r), rows.get(r.run).stop].join(' | ') + ' |'))].join('\n'),
    'Owner-approved descriptions only. Source copies, media, transcripts and private records are withheld from this export.',
  ];
  freshDirectory(destination);
  for (const [run, row] of rows) put(destination, 'docs/examples/benchmark-7-apps/' + run + '.md', row.text);
  put(destination, 'docs/comparison.md', report.join('\n\n') + '\n');
  put(destination, 'docs/examples/benchmark-7-apps.md', kit.method.text);
  put(destination, 'README-block.md', ['## Same briefs, three approaches', result.kind === 'individual' ? 'Individual records only' : result.kind === 'interim' ? 'Interim results for the first four groups' : 'All six groups', ...summary, evidence].join('\n\n') + '\n');
  sealDirectory(destination);
  return result.kind;
}
