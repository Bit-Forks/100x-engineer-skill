import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { pendingChecks, playJourney } from '../lib/journey.mjs';
import { resolvePlaywright } from '../lib/playwright.mjs';
import { browserSkip as skip, sandbox } from './helpers.mjs';

const download = { label: 'Save the receipt', selector: '#save', extension: 'json' };
const journey = {
  steps: [{ download }],
  checks: [{ step: 1, kind: 'download', label: download.label }],
};

const waitForFile = (page, name) => page.waitForEvent('download', {
  predicate: (file) => file.suggestedFilename() === name,
});

async function enableAfterEarlierDownload(page) {
  const control = page.locator(download.selector);
  await Promise.all([
    waitForFile(page, 'earlier.json'),
    page.locator('#earlier').evaluate((link) => link.click()),
  ]);
  assert.equal(await control.isDisabled(), true);
  await control.evaluate((button) => { button.disabled = false; });
}

async function receiptCheck(t, browser, { control, script = '', filename, during, touch = false }) {
  const box = sandbox();
  t.after(box.cleanup);
  const target = path.join(box.project, 'receipt.html');
  await fs.writeFile(target, `<!doctype html>
    ${control}
    <a hidden id="earlier" download="earlier.json" href="data:application/octet-stream,%7B%7D"></a>
    <script>${script}</script>`);

  const page = await browser.newPage({ acceptDownloads: true, hasTouch: touch });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(pathToFileURL(target).href);
    const record = { checks: pendingChecks(journey), states: [], touch };
    const snap = async (name) => { record.states.push({ name }); };
    await Promise.all([
      waitForFile(page, filename),
      playJourney(page, journey, record, snap),
      during?.(page),
    ]);
    return record.checks[0];
  } finally {
    await page.close();
  }
}

const saveButton = (filename) => `document.querySelector('#save').onclick = () => {
  const link = document.createElement('a');
  link.download = ${JSON.stringify(filename)};
  link.href = 'data:application/octet-stream,%7B%7D';
  link.click();
};`;

test('a journey attributes each download to its requested control', { skip }, async (t) => {
  const browser = await resolvePlaywright().playwright.chromium.launch();
  t.after(() => browser.close());

  await t.test('a button that downloads the requested format passes', async (t) => {
    const check = await receiptCheck(t, browser, {
      control: '<button id="save">Save receipt</button>', script: saveButton('receipt.json'), filename: 'receipt.json',
    });
    assert.equal(check.status, 'passed', check.detail);
    assert.equal(check.format, 'json');
  });

  await t.test('tapping a download link passes', async (t) => {
    const check = await receiptCheck(t, browser, {
      control: '<a id="save" download="receipt.json" href="data:application/octet-stream,%7B%7D"><span>Save receipt</span></a>',
      filename: 'receipt.json', touch: true,
    });
    assert.equal(check.status, 'passed', check.detail);
  });

  await t.test('a download while the button is disabled cannot mask its wrong format', async (t) => {
    const check = await receiptCheck(t, browser, {
      control: '<button id="save" disabled>Save receipt</button>', script: saveButton('wrong.txt'), filename: 'wrong.txt',
      during: enableAfterEarlierDownload,
    });
    assert.equal(check.status, 'failed', check.detail);
    assert.match(check.detail, /did not end in \.json/);
  });

  await t.test('an independent page download after the click does not pass', async (t) => {
    const check = await receiptCheck(t, browser, {
      control: '<button id="save">Save receipt</button>',
      script: "document.querySelector('#save').onclick = (event) => { event.target.dataset.clicked = 'yes'; };",
      filename: 'earlier.json',
      async during(page) {
        await page.locator('#save[data-clicked=yes]').waitFor();
        await page.locator('#earlier').evaluate((link) => link.click());
      },
    });
    assert.equal(check.status, 'failed', check.detail);
    assert.match(check.detail, /could not confirm that the selected control produced the download/i);
  });
});
