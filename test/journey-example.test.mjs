import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { inspectImageBytes } from '../lib/image.mjs';
import { readMembers } from './zip-members.mjs';

const examples = new URL('../docs/examples/', import.meta.url);
const filename = '100x-coupon-browser.zip';
const viewports = { '390 × 844 @3×': [1170, 2532], '1440 × 900': [1440, 900] };
const beforeStatuses = ['Passed', 'Failed', 'Not reached', 'Not reached', 'Not reached'];

test('The coupon example is a self-contained comparison of both checkout runs', () => {
  const zip = readFileSync(new URL(filename, examples));
  const digest = createHash('sha256').update(zip).digest('hex');
  assert.equal(readFileSync(new URL(filename + '.sha256', examples), 'utf8'), digest + '  ' + filename + '\n');
  const members = readMembers(zip, '');
  assert.deepEqual([...members.keys()], ['comparison.html']);

  const images = [];
  const markup = members.get('comparison.html').toString('utf8').replace(/<img\b[^>]*>/gi, (tag) => {
    const source = /\ssrc="data:image\/(png|webp);base64,([A-Za-z0-9+/]+={0,2})"/.exec(tag);
    assert.ok(source, 'Each picture embeds a PNG or WebP');
    const { type, width, height, problems } = inspectImageBytes(Buffer.from(source[2], 'base64'));
    assert.equal(type, source[1]);
    assert.deepEqual(problems, []);
    const index = images.push([width, height]) - 1;
    return tag.replace(source[0], ' data-picture="' + index + '"');
  });
  assert.equal(images.length, 14, 'Four before pictures and ten after pictures');
  assert.ok(markup.includes('content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"'),
    'The report restricts content to its embedded pictures and styles');
  assert.doesNotMatch(markup, /<(?:script|iframe|object|embed|link|base)\b|\s(?:on\w+|src|srcset|href|action|formaction|poster)\s*=|@import\b|\burl\s*\(/i,
    'The report contains no scripts or external resources');
  assert.doesNotMatch(markup, /\b(?:https?|file):|\/\/[a-z\d]|\b(?:localhost|(?:\d{1,3}\.){3}\d{1,3})\b|\[::1\]/i,
    'The report omits target addresses');
  assert.doesNotMatch(markup, /(?:^|[\s"'>(=])(?:[a-z]:[\\/]|\/[a-z.][\w.-]*\/)/im,
    'The report omits absolute paths');

  const { title, steps } = JSON.parse(readFileSync(new URL('coupon-journey.json', examples), 'utf8'));
  const labels = steps.flatMap(({ expect }) => expect ? [expect.label] : []);
  assert.equal(markup.match(/<h1\b[^>]*>([^<]+)<\/h1>/)?.[1], title);
  const totals = [...markup.matchAll(/<p>(Before|After)<strong\b[^>]*>([^<]+)<\/strong>/g)];
  assert.deepEqual(totals.map((match) => match.slice(1)), [['Before', '2/10 passed'], ['After', '10/10 passed']]);

  const sections = [...markup.matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/g)].map(([, body]) => ({
    label: body.match(/<h2\b[^>]*>([^<]+)<\/h2>/)?.[1],
    body,
  }));
  assert.deepEqual(sections.map(({ label }) => label).sort(), [...labels].sort());
  for (const [index, label] of labels.entries()) {
    const { body } = sections.find((section) => section.label === label);
    const views = [...body.matchAll(/<h3\b[^>]*>([^<]+)[\s\S]*?<\/h3>([\s\S]*?)(?=<h3\b|$)/g)];
    assert.deepEqual(views.map(([, view]) => view).sort(), Object.keys(viewports).sort(), label);
    for (const [, view, frames] of views) {
      const figures = [...frames.matchAll(/<figure\b[^>]*>([\s\S]*?)<\/figure>/g)];
      const description = label + ' · ' + view;
      assert.equal(figures.length, 2, description);
      const sides = [['Before', beforeStatuses[index]], ['After', 'Passed']];
      for (const [side, [phase, status]] of sides.entries()) {
        const figure = figures[side][1];
        const caption = figure.match(/<figcaption><span>([^<]+)<\/span><span\b[^>]*>(?:✓ )?([^<]+)<\/span>/);
        assert.deepEqual(caption?.slice(1), [phase, status], description);
        const pictures = [...figure.matchAll(/<img\b[^>]*\sdata-picture="(\d+)"/g)];
        assert.deepEqual(pictures.map(([, picture]) => images[picture]),
          status === 'Not reached' ? [] : [viewports[view]], description + ' · ' + phase);
      }
    }
  }
});
