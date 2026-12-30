import { parseArgs } from 'node:util';
import { inClaude } from '../claude-scope.mjs';
import { formatCheck, presentChecks, runDoctor } from '../doctor.mjs';
import { CliError } from '../errors.mjs';

export const CLAUDE_DOCTOR_USAGE = '100x claude doctor [--quiet] [--json]\n\nChecks Node, the installed CLI, and Claude project settings. Exit code 1 when a check fails.';

const usage = `
100x doctor [--quiet] [--json] [--deep]

Checks Node, ~/.100x, the config, the skill links, the pinned unslop-text, Playwright and Chromium.
--quiet prints only warnings and failures. A judge warning is printed first, skill links that fail the same way are one row, and the last line is a tally. --json keeps every check. --deep also launches Chromium once. Exit code 1 when anything fails.
`;

export default {
  name: 'doctor',
  summary: 'Check that the install and its tools are healthy.',
  usage,
  async run(argv) {
    const scoped = inClaude();
    if (scoped && argv.length === 1 && ['--help', '-h'].includes(argv[0])) return console.log(CLAUDE_DOCTOR_USAGE);
    const options = { quiet: { type: 'boolean' }, json: { type: 'boolean' } };
    if (!scoped) options.deep = { type: 'boolean' };
    let values;
    try {
      ({ values } = parseArgs({ args: argv, options }));
    } catch (error) {
      if (!scoped) throw error;
      throw new CliError('Use `100x claude doctor --help` for the supported options.');
    }
    const checks = await runDoctor({ deep: values.deep });
    if (values.json) {
      console.log(JSON.stringify(checks, null, 2));
    } else {
      const { first, rows, tally } = presentChecks(checks);
      if (first.length) console.log(`Read this first\n${first.map(formatCheck).join('\n')}\n`);
      for (const c of rows) {
        if (values.quiet && c.status === 'ok') continue;
        console.log(formatCheck(c));
      }
      console.log(`\n${tally}`);
    }
    if (checks.some((c) => c.status === 'fail')) process.exitCode = 1;
    return undefined;
  },
};
