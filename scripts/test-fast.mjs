// X100_FAST leaves out the tests that drive a real browser.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

function run(args, timeout) {
  const result = spawnSync(process.execPath, args, {
    stdio: 'inherit', env: { ...process.env, X100_FAST: '1' }, timeout,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (process.platform === 'win32') {
  // The Windows runner twice stalled between these suites. Give each a
  // separate reporter and deadline so a stuck child identifies its suite.
  const isolated = new Set(['claude-browser-runtime.test.mjs', 'claude-check.test.mjs']);
  for (const name of isolated) {
    console.log('Running test/' + name);
    run(['test/' + name], 180_000);
  }
  const rest = fs.readdirSync('test').filter(name => name.endsWith('.test.mjs') && !isolated.has(name));
  run(['--test', ...rest.map(name => 'test/' + name)]);
} else {
  run(['--test', 'test/*.test.mjs']);
}
