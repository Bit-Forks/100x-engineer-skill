import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { readJourney } from '../lib/journey.mjs';
import { browserSkip as skip, cli, sandbox } from './helpers.mjs';

const selector = '#private-save-control';
const ready = { expect: { label: 'Save is ready', selector, visible: true } };

function writeRecipe(file, waitFor) {
  fs.writeFileSync(file, JSON.stringify({ title: 'Wait for export', steps: [{ waitFor }, ready] }));
}

test('journey waitFor rejects invalid selectors, deadlines and extra keys', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const recipe = path.join(box.project, 'journey.json');
  const invalid = [
    null, [], '  ', {}, { selector }, { timeoutMs: 100 },
    { selector: '  ', timeoutMs: 100 }, { selector: 1, timeoutMs: 100 },
    { selector, timeoutMs: 100, state: 'attached' },
    ...[null, true, '100', -1, 0, 1.5, 60001].map((timeoutMs) => ({ selector, timeoutMs })),
  ];
  for (const waitFor of invalid) {
    writeRecipe(recipe, waitFor);
    assert.throws(() => readJourney(recipe), {
      message: 'Journey step 1 needs a selector or an object with a selector and timeoutMs as an integer from 1 to 60000.',
    }, JSON.stringify(waitFor));
  }
});

test('journey waitFor accepts a selector string and both deadline bounds', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const recipe = path.join(box.project, 'journey.json');
  for (const waitFor of [selector, { selector, timeoutMs: 1 }, { selector, timeoutMs: 60000 }]) {
    writeRecipe(recipe, waitFor);
    assert.deepEqual(readJourney(recipe).steps, [{ waitFor }, ready]);
  }
});

test('an opening waitFor enforces its deadline and captures the initial screen when ready', { skip }, (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const recipe = path.join(box.project, 'journey.json');
  const target = path.join(box.project, 'export.html');
  fs.writeFileSync(target, `<!doctype html><meta charset="utf-8"><title>Export desk</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body{font:18px/1.5 sans-serif}button{font:inherit;min-height:44px}</style>
    <h1>Export desk</h1>
    <button id="${selector.slice(1)}" hidden>Save file</button>
    <script>
      // Wait past the ordinary action timeout before revealing the button.
      window.addEventListener('load', () => {
        setTimeout(() => { document.querySelector('${selector}').hidden = false; }, 12000);
      });
    </script>`);

  const run = (name, timeoutMs) => {
    const out = path.join(box.project, name);
    writeRecipe(recipe, { selector, timeoutMs });
    const command = cli(['shots', target, '--journey', recipe, '--out', out, '--viewports', '800x600', '--json'],
      { cwd: box.project, env: box.env });
    assert.ok(command.out.startsWith('{'), command.err || command.out);
    return { code: command.code, view: JSON.parse(command.out).viewports[0], out };
  };

  const failed = run('short', 100);
  assert.equal(failed.code, 1);
  assert.deepEqual(failed.view.states.map(({ name }) => name), ['step-1-failed']);
  const [failure] = failed.view.states;
  assert.equal(failure.examined.interactive, 0);
  const detail = 'Step 1 (waitFor) timed out. Check the control and the page.';
  assert.deepEqual(failure.findings.find(({ check }) => check === 'stepFailed'),
    { check: 'stepFailed', severity: 'broken', sel: '', text: '', detail });
  assert.deepEqual(failed.view.checks, [{ step: 2, status: 'unreached', detail, state: 0 }]);
  assert.ok(!fs.readFileSync(path.join(failed.out, 'journey.html'), 'utf8').includes(selector));

  const passed = run('long', 20000);
  assert.equal(passed.code, 0, JSON.stringify(passed.view));
  assert.deepEqual(passed.view.states.map(({ name }) => name), ['initial', 'check-1']);
  const [initial] = passed.view.states;
  assert.equal(initial.examined.interactive, 1);
  assert.ok(fs.existsSync(path.join(passed.out, initial.shot)));
  assert.equal(passed.view.checks[0].status, 'passed');
});
