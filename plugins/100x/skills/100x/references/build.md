# Stage 2. Build

Done when each completed ask has evidence, the approved local build works and the quick check is clean. Name any missing check.

## Stack

Use the requested stack when the tools are present. Otherwise choose a suitable installed option with the owner. A responsive static site can use an existing bundler. Leave any missing dependencies to the owner. Add a server only for secrets, data or accounts the brief needs. Phone apps are responsive web unless the brief says native. Few dependencies, all well known.

## Order

1. The pure core. Rules, math and data model as functions of state, with no UI, clock or network. The one thing that must not break in a numbers or game economy project lives here.
2. The moment screen, with the look of the core stage carried over.
3. The remaining screens and flows. Each one closes an ask.
4. Persistence, settings, first run, empty states and error states.

Close each ask in the ledger as it lands. `- [x] the ask (evidence: path or screenshot)`.

## Seams, so cutting is cheap

Every feature outside the core of the moment is a folder or a flag with one import line. Features do not import each other. Keep one registry of features so removing one is deleting a folder and a line. Depth builds on this, and the report lists each cut hint.

## While building

- Real copy and real art from the start. See `references/polish.md` for assets.
- Responsive from the first screen. Viewport meta, fluid units, targets of 44 px or more. Retrofitting costs more than starting right. For phone, touch and game targets, read `references/mobile-web.md` before the first screen.
- A clean console.
- Keep each change small enough to test and explain on its own. Preserve work already present.

## Quick check

With the owner’s local app and permission, follow `references/shots.md` using label `build` and the phone matrix. Inspect the result. Exercise the approved check for the new path and repair any breakage. Full test suites wait for the must-not-break stage.
