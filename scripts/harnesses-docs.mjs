// Writes docs/harnesses.md and the README section between their markers, both computed from lib/apps.mjs.
//
//   node scripts/harnesses-docs.mjs            write both and refresh counts in prose
//   node scripts/harnesses-docs.mjs --check    write nothing, exit 1 on stale pages or counts
import { check, write } from '../lib/harness-docs.mjs';

if (process.argv.includes('--check')) {
  const problems = check();
  if (problems.length === 0) console.log('The harness page, README section and install counts match the app registry');
  else {
    for (const problem of problems) console.error(problem);
    process.exit(1);
  }
} else {
  const files = write();
  console.log('Wrote ' + files.join(' and ') + '.');
}
