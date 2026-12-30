import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { readJourney } from '../lib/journey.mjs';
import { inspectImage } from '../lib/image.mjs';
import { finalMatrix, hasPassPicture, passNames, stateFile } from '../lib/project.mjs';
import { browserSkip, cli, sandbox } from './helpers.mjs';
import { makeProject, matrixJson, runJson, seal, writeShot } from './projects.mjs';

const run = (box, ...args) => cli(args, { cwd: box.project, env: box.env });
const stage = (box) => run(box, 'finish', '--check', '--stage', 'must-not-break');
const shotDir = (box, label) => stateFile(box.project, 'shots', label);
const task = (passed) => ({ title: 'Check the print', checks: [{ step: 1, kind: 'visible', label: 'Print is ready' }], passed, total: 1 });

function signedMatrix(box, label, extras = {}) {
  const shot = writeShot(box.project, label);
  const result = matrixJson({ viewports: 1 });
  result.viewports[0].states = [{ name: 'initial', shot: path.basename(shot) }];
  const file = path.join(shotDir(box, label), 'matrix.json');
  fs.writeFileSync(file, JSON.stringify({ ...result, ...extras }));
  seal(box, file);
}

test('a journey folder alone cannot back a polish pass when screen checks are skipped', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  makeProject(box, { matrix: false, loops: false, run: runJson({ polishPasses: 2, matrixSkipped: 'This prototype has no screen.' }) });
  signedMatrix(box, 'pass-1', { matrix: 'custom', journey: task(1) });
  writeShot(box.project, 'pass-2');

  assert.equal(hasPassPicture(box.project, 'pass-2'), true);
  const check = stage(box);
  assert.equal(check.code, 1, check.out + check.err);
  assert.match(check.out, /run\.json says 2 polish passes but \.100x holds 1 pass \(pass-2\)/);

  fs.mkdirSync(stateFile(box.project, 'loops', 'pass-1'), { recursive: true });
  assert.deepEqual(passNames(box.project), ['pass-1', 'pass-2']);
  assert.equal(stage(box).code, 0);
});

test('a journey marker excludes a matrix even when its dimensions are marked all-rotate', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  makeProject(box, { checkFiles: {} });
  signedMatrix(box, 'final');
  const normal = run(box, 'finish', '--check');
  assert.equal(normal.code, 0, normal.out + normal.err);

  signedMatrix(box, 'final', { journey: task(1) });
  const journey = run(box, 'finish', '--check');
  assert.equal(journey.code, 1, journey.out + journey.err);
  assert.match(journey.out, /no all-rotate screen run backs it up/);
  assert.match(journey.out, /no resolution matrix/);
});

test('actual successful and failed journeys cannot supply stage pictures, a final matrix or review sheets', { skip: browserSkip }, async (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const target = path.join(box.project, 'print.html');
  makeProject(box, { matrix: false, checkFiles: {}, run: runJson({ url: pathToFileURL(target).href, polishPasses: 1 }) });
  fs.writeFileSync(target, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Print shop</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body{margin:0;background:#f1f5f9;color:#142f49;font:18px/1.5 sans-serif}main{padding:24px;background:#d6e5f3;min-height:180px}</style>
    <main><h1 class="display">Print shop</h1><p class="display" id="status">Ready</p></main>`);
  const recipe = path.join(box.project, 'journey.json');
  const capture = (out, selector, expected) => {
    fs.writeFileSync(recipe, JSON.stringify({ title: 'Check the print', steps: [{ expect: { label: 'Print is ready', selector, visible: true } }] }));
    const result = run(box, 'shots', target, '--journey', recipe, '--out', out, '--viewports', '400x300', '--json');
    assert.equal(result.code, expected, result.out + result.err);
    const matrix = JSON.parse(result.out);
    assert.equal(matrix.journey.passed, 1 - expected);
    assert.equal(matrix.journey.total, 1);
    const image = inspectImage(path.join(out, matrix.viewports[0].states[0].shot));
    assert.equal(image.type, 'png');
    assert.notEqual(image.dominantShare, undefined);
    assert.deepEqual(image.problems, []);
    assert.ok(fs.existsSync(path.join(out, 'matrix.json.seal')));
    assert.ok(fs.existsSync(path.join(out, 'contact-sheet.html')));
  };
  capture(shotDir(box, 'pass-1'), '#status', 0);
  const elsewhere = path.join(box.dir, 'failed-journey');
  capture(elsewhere, '.display', 1);
  fs.cpSync(elsewhere, shotDir(box, 'final'), { recursive: true });

  await t.test('the polish gate still needs a picture', () => {
    const result = stage(box);
    assert.equal(result.code, 1, result.out + result.err);
    assert.match(result.out, /polish pass-1 has no pictures/);
  });

  await t.test('final proof still needs a resolution matrix', () => {
    assert.equal(finalMatrix(box.project), null);
  });

  await t.test('the review brief links the ordinary contact sheet', () => {
    const screen = run(box, 'shots', target, '--label', 'core', '--viewports', '400x300');
    assert.equal(screen.code, 0, screen.out + screen.err);
    const brief = run(box, 'brief');
    assert.equal(brief.code, 0, brief.out + brief.err);
    const notes = fs.readFileSync(stateFile(box.project, 'review', 'brief.md'), 'utf8');
    assert.match(notes, /core[\\/]contact-sheet\.(?:png|html)/);
    assert.doesNotMatch(notes, /(?:pass-1|final)[\\/]contact-sheet/);
    assert.equal(finalMatrix(box.project)?.label, 'core');
  });
});

test('journey metadata errors do not reveal the rejected path', (t) => {
  const box = sandbox();
  t.after(box.cleanup);
  const file = path.join(box.project, 'private-recipe.json');
  try {
    fs.symlinkSync(file, file);
  } catch (error) {
    if (error.code === 'EPERM') return t.skip('Cannot create a symlink here');
    throw error;
  }
  assert.throws(() => readJourney(file), { message: 'Could not read the journey. Check the file and its JSON.' });
});
