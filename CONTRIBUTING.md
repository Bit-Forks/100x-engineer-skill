# Contributing to 100x

Thanks for helping. Bug reports, fixes, new checks, clearer docs and translation fixes are all welcome. You don't need to ask before sending a small fix.

## Report a bug

For a security problem, use the private route in [SECURITY.md](SECURITY.md). Do not open a public issue with details.

[Choose an issue form](https://github.com/DeadInternetStudios/100x-engineer-skill/issues/new/choose) for a bug, a failed run or something you built. Describe what happened and include a minimal example if you can.

Issues are public. Omit secrets, private data and raw transcripts. You may include short, sanitized excerpts from `100x doctor` or `.100x/STATE.md` if useful; remove private paths and other sensitive details first. Share captures only with permission from everyone shown, and share third-party information only if you have permission.

## Suggest a change

For anything bigger than a fix, like a new mode, a new stage or a change to how judging works, open an issue first. Say what problem it solves. That way we agree on the idea before you spend time on the code.

## Make a change

```bash
git clone https://github.com/DeadInternetStudios/100x-engineer-skill
cd 100x-engineer-skill
./scripts/install.sh               # links your clone, so your edits are live in your agent
100x browsers                      # once, for the screenshot and browser tests
```

While you work:

```bash
npm run test:fast                  # after every change
npm run lint                       # after every change, once npm install has put the linter in node_modules
```

The linter is development only: nothing 100x runs at any time needs it, and the install page's commands work on a clone with no `node_modules`.

Before you open a pull request:

```bash
npm test                           # CLI, browser and static README checks
npm run lint                       # the JavaScript against eslint.config.mjs
node bin/100x.mjs validate --prose # skill structure, links, command names, prose
```

Then open a pull request. Keep it to one change and say how you checked it. CI runs the fast tests and the validator on Ubuntu and macOS with Node 22 and 24, and the linter on Ubuntu with Node 22.

## Where things live

| Folder | What is in it |
|---|---|
| `skills/` | What the agent reads. One folder per mode, each with a `SKILL.md`. Most changes to how a run behaves happen here. |
| `lib/`, `bin/100x.mjs` | The `100x` command line tool: clock, screenshots, judge, proof checks, report. |
| `test/` | Tests, run with `node --test`. New behaviour needs a test. |
| `docs/` | The longer docs the README links to. |
| `plugins/100x/` | The Claude plugin. Edit its README and icon here. Adaptations live in `scripts/claude-plugin/`, `lib/claude-plugin-edits.mjs` and `lib/claude-guide-edits.json`. Run `npm run plugin` to rebuild from the reviewed skills. |
| `vendor/` | A pinned copy of `unslop-text`. Don't edit it here. |

More detail: [inside the skills, and verifying the repo](docs/contributing.md), [CLI and file layout](docs/cli.md), [design notes](docs/design.md).

## Things the tests check for you

- The README's mode table and number phrases match the skills. Add or rename a mode and the tests tell you what else to update.
- The final message shown in the README is the one the code prints.
- Each skill's license and metadata come from `package.json`. After you change them, run `npm run stamp`.
- The [directory edition](docs/contributing.md#the-claude-plugin) matches its reviewed sources, package metadata and notices. Run `npm run plugin`, `node scripts/build-claude-plugin.mjs --check` and `claude plugin validate --profile directory --strict plugins/100x` after a change.
- The report picture in the README is drawn from the current report page. If you change the report, the test failure tells you how to redraw it.

- `skill-lint`, the Scorecard floors, the CodeRabbit gate and the `ci-green` job each have tests with planted failures. What each check proves is in [Inside the skills, and verifying the repo](docs/contributing.md#the-trust-checks). Require `ci-green` in branch protection, and nothing else.

Two rules no test checks:

- **Square corners.** Use square corners in 100x reports, galleries and diagrams. README artwork follows the shared studio theme.
- **Plain words.** Short sentences, no hype. Write for someone who codes with an agent and knows some things.

## Be decent

Be kind, stay on the work, and assume good intent. The [code of conduct](CODE_OF_CONDUCT.md) says what that means and how to report a problem in private. Maintainers may close issues or pull requests that don't follow it.

## License

By contributing, you agree that your work is released under the [MIT license](LICENSE), like the rest of the project.

## Change the English README

To change the cart exercise, edit [the coupon files](docs/examples/coupon/). Run `node scripts/coupon-download.mjs` to rebuild the ZIP and checksum. Run `node scripts/coupon-download.mjs --check` and `node --test test/coupon*.test.mjs` before committing the source and both download files together. Keep the failing cart in its own temporary copy when trying the fix.


Edit [readme.spec.json](docs/readme/readme.spec.json). The English README, three local fallback badges, the Trendshift award picture `docs/img/badges/trendshift.webp` and the SVGs in `docs/img/readme` are generated. The two buttons and seven tiles have two responsive sizes from deadinternet.com. Readers without picture support see the checked-in release, Node and license badges. Use a separate local checkout of the studio's `github-readmes-system` project beside this repository. The generator is not distributed through a package registry.

```sh
npm run harnesses
node scripts/readme-build.mjs
node scripts/readme-locales.mjs --source
node --test test/readme*.test.mjs
```

The wrapper checks the generated harness block, supplies the studio with a temporary root spec, draws the storefront and the paired cards, tidies the output and checks claims from the project root. [The storefront source](scripts/readme-storefront.mjs) uses the studio lettering and mask. The [card layout](scripts/readme-cards.mjs) keeps the text at its original size while matching each pair of heights. If the harness block changed, bring the install block of the spec into sync with `renderSection()` in `lib/harness-docs.mjs`. Review the English export and update translations before running the full README tests. Check the small and wide pictures, including reduced motion. Leave final periods off display lines. Keep evidence, commands and direct quotes verbatim. Keep the sponsor banner after the opening links and the language list after the job examples. Sponsorship inquiries go to [numbers@deadinternet.com](mailto:numbers@deadinternet.com), the address checked in `test/sponsors.test.mjs`.

## Check the README and share cards

Run these commands from the repository root. The first two prepare development dependencies and Chromium.

```sh
npm ci --ignore-scripts
node node_modules/playwright/cli.js install chromium --only-shell
npm run test:readme
```

The fast suite checks the opening against the install registry and the three [share cards](docs/img/share/) against their reviewed hashes. The browser checks run separately in CI. They render every language at 320, 360, 390, 430, 768 and 1280 pixels in light and dark themes. They check image loading, overflow, the client line, setup commands and reduced motion. The renderer uses GitHub-style CSS and offline badge fixtures. It also measures the lettering in each SVG. Set `README_SCREENSHOT_DIR` to an empty directory outside this checkout for full-page captures. Check live badge values and GitHub rendering separately after publishing.

The street is a 320 × 160 Pixelcore scene. To change it, use [friday.mjs](scripts/art/friday.mjs) as the entry point of a Pixelcore still project with its engine alongside. Render frame zero at native resolution. Run `node scripts/art/index-frame.mjs path/to/frame.png` to refresh the lossless grid. The importer uses the PNG reader in this repository. A normal build reads [the grid](scripts/art/friday.txt) without the engine.

The [Night Shift scene](scripts/art/night-shift.mjs) uses a 240 × 112 frame. The first 80 rows hold the bay. The train sits below it on the same sheet. Run `node scripts/art/index-frame.mjs path/to/frame.png night-shift`. The [railway layout](scripts/art/rail.mjs) produces both the moving train and a separate still for readers who prefer reduced motion.

The sponsor sign uses [the desktop layout](docs/img/readme/sponsor.lg.svg) and [the phone layout](docs/img/readme/sponsor.sm.svg). Both link to the sponsorship details in the same README. The two example slots, [arcade](docs/img/readme/arcade.svg) and [desk](docs/img/readme/desk.svg), stay unlinked until the apps are ready. To redraw them, render [showrooms.mjs](scripts/art/showrooms.mjs) at 192 × 152 with the same Pixelcore setup. Import it with `node scripts/art/index-frame.mjs path/to/frame.png showrooms`. The [layout](scripts/art/showcase.mjs) adds the captions and crops out the gap between the scenes.

With a sibling `github-readmes-system` checkout, rebuild the English cards with `node scripts/readme-build.mjs`, then run `node scripts/readme-locales.mjs`. For the five banner sets, run `node scripts/readme-banners.mjs`. The two live badge renderer files are [tiles.mjs](scripts/art/tiles.mjs) and [enamel.mjs](scripts/art/enamel.mjs). Changes here affect offline previews and local fallback tiles. The hosted service has its own release process.

For an intentional share card change, edit [the composition](scripts/art/share.mjs), run `node scripts/art/share.mjs` to rebuild the SVG masters and run `node scripts/export-share-cards.mjs`. Inspect the PNGs in the printed temporary folder at full size and phone size. Fonts can vary across machines. Copy the approved PNGs into `docs/img/share/` and their matching entries from the generated `cards.json` into `test/visual/cards.json`. Rerun `npm run test:readme`. A changed hash calls for review. The browser also measures the face in both formats and checks the lettering for clipping and overlap.

## Translate the README

Edit the matching JSON file in [docs/readme/locales](docs/readme/locales). Run `node scripts/readme-locales.mjs --source` to see the English text, the words on the cards (`artwork`) and the revision. After reviewing changes, translate the affected entries and update the source hash. Keep command names, inline code and link targets intact. Use repository-relative links and English anchors in the JSON. The build adjusts both for the destination page. The translated pages use the English SVG layouts and localize the lettering, including the still frames.

    node scripts/readme-locales.mjs
    node scripts/trust-badges.mjs --check
    node --test test/readme*.test.mjs

Check the rendered text in both banner sizes. Commit the locale file, its generated README and the matching artwork together. The translation build runs locally with Node.js. It never calls a translation service.
