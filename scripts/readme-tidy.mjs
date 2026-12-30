// Run after the studio build. Keep the responsive cover, links and alt text in sync.
//   the anchor for the top of the page goes, and the star card at the foot stops linking to it, because no heading has that name
//   the list cards get a description in whole sentences. The one the card system writes joins the rows with long dashes, which the
//   prose check refuses. When the words on one of these cards change in docs/readme/readme.spec.json, change them here as well
// Running it twice changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ALT = {
  asked: 'What you typed: a booking app, for my barbershop',
  needed: 'What it also has to handle. Two people, one slot: only one of them gets it. A dropped signal: nothing they typed is lost. Someone else’s bookings: nobody can read or change them. A forgotten password: there’s a way back in. A new customer on a phone: it’s clear what to do first. A fresh copy of the code: the README gets it running',
  norules: 'You get no receipt if the bug was never shown, something still fails, or the code changed since',
};

export function tidy(markdown) {
  let text = markdown
    .replace('<a id="top"></a>\n\n', '')
    // Keep setup within the first screen while retaining the responsive and reduced-motion cover.
    .replace(/(<img src="docs\/img\/readme\/100x\.sm\.svg")(?: width="[^"]*")?/, '$1 width="840"')
    .replace(/(<img src="docs\/img\/readme\/100x\.sm\.svg"[^>]* alt=")[^"]*"/, (_, start) => {
      const cover = fs.readFileSync(new URL('../docs/img/readme/100x.sm.svg', import.meta.url), 'utf8');
      return start + cover.match(/<desc id="d">([^<]+)<\/desc>/)[1] + '"';
    })
    .replace(/alt="([^"\n]*?)\."/g, 'alt="$1"')
    .replace(/ *<a href="#top">\n +(<img src="docs\/img\/readme\/star\.svg"[^\n]*)\n *<\/a>/, '  $1');
  for (const [name, alt] of Object.entries(ALT)) {
    text = text.replace(new RegExp('(<img src="docs/img/readme/' + name + '\\.svg"[^>]* alt=")[^"]*"'), (_, start) => start + alt + '"');
  }
  return text;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'README.md');
  const before = fs.readFileSync(file, 'utf8');
  const after = tidy(before);
  if (after !== before) fs.writeFileSync(file, after);
  console.log(after === before ? 'README.md is tidy already' : 'tidied README.md');
}
