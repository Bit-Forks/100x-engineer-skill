import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { browserSkip as skip, cli, sandbox } from './helpers.mjs';

function run(t, markup, expectations, viewports = '800x600', setup = []) {
  const box = sandbox();
  t.after(box.cleanup);
  const target = path.join(box.project, 'private-journey-fixture.html');
  const recipe = path.join(box.project, 'journey.json');
  const out = path.join(box.project, 'result');
  fs.writeFileSync(target, `<!doctype html><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <p>Order desk</p>${markup}`);
  fs.writeFileSync(recipe, JSON.stringify({
    title: 'Review the order', steps: [...setup, ...expectations.map((expect) => ({ expect }))],
  }));
  const command = cli(['shots', target, '--journey', recipe, '--out', out, '--viewports', viewports, '--json'],
    { cwd: box.project, env: box.env });
  assert.ok(command.out.startsWith('{'), command.err || command.out);
  return { code: command.code, matrix: JSON.parse(command.out), out, target };
}

test('fully clipped and offscreen fixed elements fail a visible check', { skip }, (t) => {
  const { code, matrix } = run(t, `<style>
      .frame { position: relative; overflow: clip; width: 250px; height: 50px; }
      #receipt { position: absolute; top: 50px; }
      @media (min-width: 700px) { #receipt { position: fixed; top: -80px; } }
    </style>
    <div class="frame"><output id="receipt">Order confirmed</output></div>`,
  [{ label: 'See the receipt', selector: '#receipt', visible: true }], '400x600,800x600');
  assert.deepEqual(matrix.viewports.map(({ width, checks: [check] }) => [width, check?.status]),
    [[400, 'failed'], [800, 'failed']]);
  assert.equal(code, 1);
});

test('a journey can scroll to a list item and see a partially clipped disabled control', { skip }, (t) => {
  const { code, matrix } = run(t, `<style>
      ul { height: 90px; overflow: auto; }
      li { min-height: 48px; }
      .frame { position: relative; overflow: clip; width: 120px; height: 48px; }
      button { position: absolute; left: 30px; width: 120px; transform: translateX(5px); }
    </style>
    <ul><li>Order number</li><li>Item list</li><li>Delivery address</li><li id="last-item">Order total</li></ul>
    <output id="position">At the top</output>
    <div class="frame"><button disabled>Print receipt</button></div>
    <script>
      const list = document.querySelector('ul');
      list.addEventListener('scroll', () => {
        if (list.scrollTop > 0) document.querySelector('#position').textContent = 'List scrolled';
      });
    </script>`,
  [
    { label: 'Find the total', selector: '#last-item', text: 'Order total' },
    { label: 'The list has moved', selector: '#position', text: 'List scrolled' },
    { label: 'See the print button', selector: 'button', visible: true },
  ]);
  assert.deepEqual(matrix.viewports[0].checks.map(({ status }) => status), ['passed', 'passed', 'passed']);
  assert.equal(code, 0, JSON.stringify(matrix.summary));
});

test('a replaced status can settle during a check and still has to show the expected text', { skip }, (t) => {
  const { code, matrix } = run(t, `<button>Open saved order</button>
    <output id="receipt">Old order</output>
    <script>
      document.querySelector('button').onclick = () => {
        let left = 20;
        const update = () => {
          const current = document.querySelector('#receipt');
          const next = current.cloneNode();
          next.textContent = --left ? 'Reading…' : innerWidth === 390 ? 'Imported' : 'Unreadable';
          current.replaceWith(next);
          if (left) requestAnimationFrame(update);
        };
        update();
      };
    </script>`,
  [{ label: 'The order was imported', selector: '#receipt', text: 'Imported' }],
  '390x844,800x600', [{ tap: 'button' }]);
  const [yes, no] = matrix.viewports.map(({ checks }) => checks[0]);
  assert.equal(yes.status, 'passed', yes.detail);
  assert.equal(no.status, 'failed');
  assert.match(no.detail, /did not match/);
  assert.equal(code, 1);
});

test('a brief success cannot pass when the captured receipt has changed', { skip }, (t) => {
  const { code, matrix, out } = run(t, `<button>Save order</button>
    <output id="private-receipt">Open</output>
    <script>
      document.querySelector('button').onclick = () => {
        const receipt = document.querySelector('output');
        receipt.textContent = 'Order accepted';
        receipt.animate([{ opacity: .8 }, { opacity: 1 }], 1250).finished.then(() => {
          const settled = receipt.cloneNode(true);
          if (innerWidth < 700) settled.textContent = 'Payment declined';
          receipt.replaceWith(settled);
        });
      };
    </script>`, [
    { label: 'Save the order', selector: '#private-receipt', text: 'Order accepted' },
    { label: 'View the order', selector: 'output', visible: true },
  ], '390x844,800x600', [{ tap: 'button' }]);
  assert.deepEqual(matrix.viewports.map(({ checks }) => checks.map(({ status }) => status)),
    [['failed', 'unreached'], ['passed', 'passed']]);
  assert.equal(code, 1);
  const { checks, states } = matrix.viewports[0];
  const { state, detail } = checks[0];
  assert.match(detail, /changed.*captur/i);
  assert.ok(states[state].shot);
  assert.deepEqual(states[state].findings.find(({ check }) => check === 'stepFailed'),
    { check: 'stepFailed', severity: 'broken', sel: '', text: '', detail });
  const html = fs.readFileSync(path.join(out, 'journey.html'), 'utf8');
  for (const value of ['#private-receipt', 'Order accepted', 'Payment declined']) {
    assert.ok(!JSON.stringify(checks).includes(value));
    assert.ok(!html.includes(value));
  }
});

test('displayed text is case sensitive and its failure diagnostic keeps inputs private', { skip }, (t) => {
  const selector = '#private-receipt-status';
  const expected = 'Private Order Identifier';
  const actual = expected.toUpperCase();
  const { code, matrix, out, target } = run(t,
    `<p id="${selector.slice(1)}" style="text-transform: uppercase">${expected}</p>`,
    [
      { label: 'Exact display', selector, text: actual },
      { label: 'Expected receipt', selector, text: expected },
    ]);
  assert.equal(code, 1);
  const { checks, states } = matrix.viewports[0];
  assert.deepEqual(checks.map(({ status }) => status), ['passed', 'failed']);
  const { detail, state } = checks[1];
  assert.match(detail, /only in capitalization/i);
  const finding = states[state].findings.find(({ check }) => check === 'stepFailed');
  assert.deepEqual(finding, { check: 'stepFailed', severity: 'broken', sel: '', text: '', detail });
  const html = fs.readFileSync(path.join(out, 'journey.html'), 'utf8');
  assert.match(html, /only in capitalization/i);
  for (const privateInput of [selector, expected, actual, pathToFileURL(target).href]) {
    assert.ok(!JSON.stringify({ checks, finding }).includes(privateInput));
    assert.ok(!html.includes(privateInput));
  }
});
