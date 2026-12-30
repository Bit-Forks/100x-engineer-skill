# Inside the skills, and verifying the repo

Back to the [README](../README.md).

## Inside the skills

`skills/100x/` holds the router and the pipeline. `SKILL.md` is the router, `references/` holds the stage guides and the two helpers every run shares, `must-not-break.md` and `watchdog.md`, and `assets/` holds runnable test templates. Each other mode is a folder next to it with its own `SKILL.md`: `100x-cook`, `100x-mockup`, `100x-wrapup`, `100x-overnight`, `100x-report`, `100x-setup`, `100x-continue`, `100x-judge`, `100x-grind`, `100x-solo`, `100x-status`, `100x-adhd` and `100x-bakeoff`. They read what they share with `100x ref <name>`. You never open these. The agent does.

Every skill follows the [Agent Skills specification](https://agentskills.io/specification), the `SKILL.md` format that Claude Code, Codex, Cursor, Pi and the `skills` tool load: a `SKILL.md` with `name` and `description`, then `license`, `compatibility` and `metadata`, with the long guides in `references/` and the runnable files in `assets/`. The license, the compatibility sentence and the metadata come from `package.json`: `node scripts/stamp-skills.mjs` writes them into the 14 files, and `100x validate` fails when one disagrees.
## The Claude plugin

Claude installs only the directory with `.claude-plugin/plugin.json`. In this repository that is `plugins/100x/`. It contains the skills except `100x-bakeoff`, the manifest, README, icon, license and notices. Only the README and icon are hand-written. The directory refuses symbolic links.

Run `node scripts/build-claude-plugin.mjs` after changing a skill, a plugin edit, the version, `LICENSE` or `NOTICE.md`. Commit the generated files. CI checks the result with `node scripts/build-claude-plugin.mjs --check`. Keep install steps and network disclosures in the plugin README in sync with what ships. The skills call the separate `100x` CLI on PATH. The README directs the owner to the verified release. See the [directory checklist](https://claude.com/docs/plugins/pre-submission-checklist) and the local checks below.

### What the plugin leaves out

The directory declined 0.2.0 for behavior that requires a person’s approval. It did not name a particular instruction. The marketplace edition keeps 13 explicitly invoked workflows and the bundled guides. The standalone `skills/` tree keeps the full distribution. The plugin omits executable templates, third-party helpers, the bake-off, deployment steps, cross-project lookups and scheduled work.

The agent uses `100x claude` in the selected project. The allowlist in `lib/commands/claude.mjs` is separate from the standalone commands. The owner installs the CLI separately, prepares the evidence key and may add the browser. Project settings live in `.100x/claude-config.json`. A review requires a current request and host permission to use a read-only Claude subagent. Local Node checks require explicit arguments and approval. See the [threat model](security/threat-model.md) and [privacy guide](claude-privacy.md).

### Update a Claude adaptation

- `lib/claude-plugin-edits.mjs` lists the accepted and excluded sources. `lib/claude-guide-edits.json` holds the exact original and replacement text for the shared guides. For a substantially different workflow, edit the corresponding Markdown in `scripts/claude-plugin/modes/` or `scripts/claude-plugin/guides/`. Never hand-edit the generated skill copies.
- Every literal substitution must match once. The build also compares the source body with its SHA-256 in `scripts/claude-plugin/sources.json`. It normalizes line endings and excludes the versioned skill header. When a shared passage changes, read the diff, update the adaptation first, then accept the new digest printed by the build for that file. New sources require an explicit decision.
- Check every command shown in the plugin against the scoped CLI. Adaptations must keep local settings, owner-only setup and the limits on network, Git and review. Cover new behavior in `test/claude-*.test.mjs`, regenerate and inspect the complete plugin diff. Validate the folder below. A local validation pass cannot predict the separate directory review.

### Test a scoped capture

The browser integration tests need a separate, trusted copy of the pinned browser. The rest of the test suite runs without this fixture. On a development machine, the first two commands below create a temporary home and download the browser packages and Chromium. Skip them if you already have an isolated installation. The last command uses local test pages on loopback.

```sh
fixture_home="$(mktemp -d)" &&
HOME="$fixture_home" node bin/100x.mjs claude browsers --install &&
X100_CLAUDE_BROWSER_FIXTURE="$fixture_home/.100x/claude-browser" npm test
```

Use the fixture variable only for tests. The installed CLI ignores it. The tests exercise the pinned browser, cross-origin redirects, WebSockets, timeouts, redaction and changes to captured evidence. Remove the disposable home when you have finished inspecting the results.

### The marketplace lists plugins/100x and nothing else

`.claude-plugin/marketplace.json` is what people add on claude.ai and in Claude Code. Its one entry must stay `"name": "100x-engineer"`, `"source": "./plugins/100x"`.

- **Never point it at the repository root (`"source": "./"`).** The root holds the CLI in `bin/`. claude.ai and Cowork refuse a plugin with a top-level `bin/`, `hooks/`, `commands/` or `agents/`, and adding the marketplace then says only "1 plugin failed validation". That happened until 0.1.8 ([issue 101](https://github.com/DeadInternetStudios/100x-engineer-skill/issues/101), fixed in pull request 102).
- **`claude plugin validate .` does not catch it.** For `bin/` it prints a note and still says `✔ Validation passed`. The root still prints that note, because the root `.claude-plugin/plugin.json` (name `100x-engineer-skill`) makes the root look like a plugin. The note is expected. The root manifest is not listed anywhere and is not what claude.ai installs.
- **The entry name equals the `name` in `plugins/100x/.claude-plugin/plugin.json`.** The entry name is the install id (`100x-engineer@100x-engineer-skill`) and the prefix of every call (`/100x-engineer:100x`), which the skills and both READMEs use. The old entry was named `100x-engineer-skill`, so Claude Code gave `/100x-engineer-skill:` and the documented commands did not match. Anyone who installed that entry reinstalls under the new id.
- **The name is permanent once the directory lists it.** It is not `100x`, because the directory refuses a name that looks like another (`lib/claude-plugin.mjs` says why). The plugin was submitted to the directory from `plugins/100x` on 2026-12-16. The directory takes the icon from the first submission only.

`test/manifest-versions.test.mjs` enforces the first and third rules: every entry is a folder of its own, holds a manifest of the same name, and has no `bin/`, `hooks/`, `commands/` or `agents/`. If you change the marketplace, the plugin folder or the plugin name:

1. Run `npm test` and `node scripts/build-claude-plugin.mjs --check`.
2. Run `claude plugin validate --profile directory --strict plugins/100x`. It should find nothing to report.
3. In a clean config (`CLAUDE_CONFIG_DIR=$(mktemp -d)`), run `claude plugin marketplace add <clone path>`, then `claude plugin install 100x-engineer@100x-engineer-skill`. It should install from `plugins/100x`.
4. After merging, add the marketplace `DeadInternetStudios/100x-engineer-skill` on claude.ai (on the plugins page). Only claude.ai runs its own validator, so this is the only real check that it installs there.

## Verify the repository

```bash
npm test                      # every test, including the ones that drive a real browser and seeded defects the matrix must catch
npm run test:fast             # the same without the browser tests: run it after every change, and npm test before you commit
100x validate --prose         # skill structure, the Agent Skills spec rules, links, command names, prose lint
npm run validate:spec         # the same 14 skills through `skills-ref`, the specification's own validator
100x doctor --deep            # the install on this machine, including a real browser launch
```

The card GitHub shows when a link to this repository is unfurled is `docs/img/brand/social-preview.png`, drawn by `node scripts/social-card.mjs`. GitHub takes 1280 by 640 and no more than 1 MB, and has no API for it, so the upload is by hand in Settings; `test/social-card.test.mjs` holds the file to that size and to the words on it, so a rebuild that drifts fails in `npm test`.

The picture of the report page at the top of this file is stamped with the page it was drawn from. `npm test` fails when the page changes and the picture does not. `node scripts/readme-picture.mjs <page.html>` redraws it from a page the command in the `morning` row above wrote, and stamps it.

## The trust checks

The `shield` ruleset on `main` requires `ci-green` and code-owner approval. [CODEOWNERS](../.github/CODEOWNERS) lists the reviewers. A bypass cannot supply the independent approval needed for a release. The [CI workflow](../.github/workflows/ci.yml) runs `ci-green` after `test`, `lint`, `skill-lint`, `scorecard` and `coderabbit`. A failure, cancellation or skip in one of those jobs fails the gate. The table describes what each check establishes.

| Check | Proves | Does not prove |
|---|---|---|
| `lint` | the JavaScript obeys the rules in `eslint.config.mjs`, including the unused name and the useless assignment that a test written for behaviour never reaches | that the rule set is the right one, or that code a rule accepts is correct. It is a linter, not review |
| `skill-lint` | the skills hold none of a short list of findings scanners named before: a switch that drops the owner's settings, a switch that turns approvals off, a download piped into a shell, hidden characters, injection phrases, credentials | that Snyk, Socket or Gen Agent Trust Hub pass. It is a guard, not a scanner |
| `scorecard` | OpenSSF Scorecard in local mode, on a clean export of the commit, meets the floors in `.github/scorecard-policy.json` | the checks that need GitHub's API (branch protection, code review, SAST). The published result is judged by `audit-status` |
| `coderabbit` | the CodeRabbit app finished reviewing the head commit, and has no open "changes requested" review | that its comments were read or fixed. `.coderabbit.yaml` sets `fail_commit_status` so an error fails the check. The one exception is a dependabot pull request that touches only dependency files, and the check says when it takes it |

The `fuzz` workflow (`.github/workflows/fuzz.yml`) is not one of those five, on purpose: its build image comes from `gcr.io` and is pinned by digest, so a red run asks to be looked at and does not stop a merge. It runs the targets in `test/fuzz/` with [ClusterFuzzLite](https://google.github.io/clusterfuzzlite/): each one feeds a parser that reads text this repository did not write (a `SKILL.md`, a reviewer's findings, a skills.sh answer, a deadline typed by the owner) with whatever bytes the fuzzer makes. A target fails on a throw or on an answer that breaks what the tool relies on. A pull request that touches `lib/`, `scripts/` or `test/fuzz/` gets two minutes, and every Monday gets ten. The build image gets only the files the targets load, named one by one in `.clusterfuzzlite/Dockerfile`, and `npm ci --ignore-scripts` installs Jazzer.js from its lock file; `test/fuzz-targets.test.mjs` runs every target from exactly those files, so a target that starts to read one more file fails in `npm test` first. Before the workflow was merged, a throwaway pull request put the front matter bug back, and the job went red on it, with the input, about 14 seconds into the run. It proves those parsers survive the inputs it tried. It does not prove they are correct for every input, and the targets run on the Node of the build image, not on the Node the tool asks for. Running the targets by hand before the workflow existed found three bugs, each now fixed and tested where the code lives: a front matter key named `constructor` was called a duplicate, a deadline of `99999999999999999999 days` came back as a date that is not a date, and a triage line that wrote `f2` in lowercase did not count for finding `F2`.

When a check is red, open this first:

- `lint`: run `npm run lint` on your checkout (once `npm install` has put ESLint in `node_modules`). Each line is `file:line  message  rule`.
- `skill-lint`: run `node scripts/skill-lint.mjs`. Each line is `file:line rule: message`, and `why` says which scanner finding the rule guards.
- `scorecard`: run `node scripts/trust.mjs --only scorecard`. The first line says which floor was missed.
- `coderabbit`: open the CodeRabbit review on the pull request. The check ends red for an open "changes requested" review, a review that errored, or no review within 35 minutes. When the app is down or rate limited, there is no finished review, and the gate says so and fails: that is not a pass. Comment `@coderabbitai review` on the pull request to ask again, and re-run the job when the review is done. Do not take the job out of `ci-green` to get past an outage. A failure that says the bot has no seat is the next paragraph.
- `test`: open the failing leg of the matrix, and run `npm run test:fast` on your checkout.
- `ci-green`: it is red because one of the five above is not green. Its first lines list each job and its result.
- `fuzz` (a separate workflow): a crash is reported with the input that caused it. To run a target by hand, work on a copy, because Jazzer.js cannot load a file that starts with `#!` and the build removes that line from `scripts/*.mjs` in its copy:

  ```bash
  copy="$(mktemp -d)" && cp -R . "$copy" && cd "$copy"
  sed -i '1{/^#!/d;}' scripts/*.mjs   # on macOS: sed -i '' '1{/^#!/d;}' scripts/*.mjs
  (cd .clusterfuzzlite && npm ci --ignore-scripts)
  node .clusterfuzzlite/node_modules/@jazzer.js/core/dist/cli.js test/fuzz/fuzz_deadline.js --sync -- -max_total_time=30
  ```

  Add a file of the failing input as the last argument to run just that input. `npm test` also calls every target on its seeds and on the inputs that once broke one (`test/fuzz-targets.test.mjs`).
- `audit-status` (a separate workflow): run `node scripts/audit-status.mjs`. The first line says PASS, NOT VERIFIED or FAIL, and the table shows each skill and partner.
  When the failure is a Scorecard floor in the remote result, look at `SAST` first. SonarCloud is the SAST tool, it is not part of `ci-green`, and nothing stops a merge over a red `SonarCloud Code Analysis` check. On 2026-12-01 a pull request was merged with that check red, Scorecard did not count its commit (`SAST` 9, "29 commits out of 30"), and this workflow stayed red on `main`. Scorecard looks at the last 30 commits, so the score recovers only once that commit is older than the 30 newest on `main`, every commit in the window had a successful SonarCloud check, and Scorecard has published a new result. Fix the SonarCloud finding, or accept it in SonarCloud with the reason, before you merge. A check that never appears counts the same as a red one: on 2026-12-03 SonarCloud skipped the head commit of two pull requests, and `SAST` fell to 8 ("25 commits out of 30"). So look for `SonarCloud Code Analysis` on the pull request before you merge it. When a merged pull request lacks it, open a draft pull request from the same head commit against a temporary branch at its parent. SonarCloud then analyses that commit, and once the `scorecard` workflow has run again on `main` (`gh workflow run scorecard.yml`) the score is back at 10, as it was within minutes that day. Close the draft unmerged and delete the temporary branch. `.sonarcloud.properties` holds the one exception: `.clusterfuzzlite/Dockerfile`, the CI-only fuzz build image, carries docker:S6471 ("might run with root"), which has no fix in the file, so that one file is left out of SonarCloud's scope and the reason is written in that properties file.
  `CI-Tests` fails the same way for the same reason, one window further on. Scorecard counts a merged pull request as tested only when a check run on its head commit finished successfully under a CI app, so a head that never got a `test` leg green counts against the floor: on 2026-12-07 two contributor pull requests were merged from heads whose matrix jobs had been cancelled by macOS runner capacity, `CI-Tests` fell to 7 ("6 out of 8 merged PRs checked by a CI test"), and `audit-status` stayed red on `main`. The same draft-pull-request trick brings CI back: push the bare head commit as its own branch, open a draft pull request against a temporary branch at its parent, and let the matrix run. Once `gh workflow run scorecard.yml --ref main` has run, the score is back. So before merging a pull request, look for a green `test` leg on its head commit and not only on an earlier commit of the same pull request: after `gh api -X PUT .../pulls/<n>/update-branch` the new head starts its own run, and a fork pull request sits at `action_required` until a maintainer approves the run.

Every one of these scripts answers `--help`.

A draft pull request is not reviewed (`drafts: false` in `.coderabbit.yaml`), so `coderabbit` prints SKIPPED for it, says that this is not a pass, and finishes green. A draft cannot be merged, and marking it ready for review starts `ci` again, which then waits for the review. A newer push to a pull request cancels the `ci` run of the older commit.

On a push to `main` there is no pull request to read, so `coderabbit` prints SKIPPED, says that this is not a pass, and finishes green. The review of a change happened on its pull request.

CodeRabbit reviews a pull request only when the account that wrote it has a review seat, and it says so: the check ends `skipped`, with the title `Review skipped: bot user not eligible for review`. The CodeRabbit settings page says that seat assignment is not available on the plan this repository has, so a maintainer cannot give the bot a seat, and dependabot's pull requests can never be reviewed, and a gate that fails every skip would fail every one of them. `scripts/coderabbit-gate.mjs` therefore takes the skip for one case only: the author is `dependabot[bot]`, and every changed file is a dependency file: `package.json`, `package-lock.json`, `.github/dependabot.yml`, a workflow in `.github/workflows`, or `.clusterfuzzlite/Dockerfile`. Both wordings it has used name the seat: `bot user not eligible for review`, and `without an assigned CodeRabbit review seat`. It then prints `PASS (not reviewed)`, says in the line that no review happened, and lists the files, so the run itself records that nobody read the change. Branch protection still asks for one approving review, so a person opens the diff before it merges. Any other author, any other skip (a rate limit, a pause, an error) and any other file still fails. A pull request runs the gate in its own head commit, so a dependabot pull request opened before this change keeps the older gate until its branch moves: `gh pr update-branch <number>`.

GitHub stops a scheduled workflow after 60 days without activity in the repository, and a push to `main` or a run by hand starts `audit-status` again.

`.github/workflows/audit-status.yml` is separate and never runs on a pull request, so a scan that skills.sh owes does not fail a push. Each day and on every push to main it reads the audits skills.sh published for Gen Agent Trust Hub and Socket, judges them against `.github/skills-audit-policy.json` (`100x` must pass Gen Agent Trust Hub and Socket, every other skill must be no worse than its recorded ceiling), reads the Scorecard result published for main, and writes the badge files to the `badges` branch: the two skills.sh verdicts, and the sponsors count, which is the number GitHub reports plus the three sponsors who pay away from GitHub (`scripts/sponsors-status.mjs`). A run that cannot read that number writes no sponsors file, and then nothing is published and the branch keeps the badges it has, because a publish replaces the whole folder with the files it is given. An audit older than the last change to its skill is "pending", a warning for 7 days and a failure after. Socket is judged by its alert count, because its `risk` field does not match the page. A Socket Fail can only be seen on the page. The workflow `.github/workflows/scorecard.yml` publishes the Scorecard result, and follows the rules Scorecard sets for that.

`npm run trust` runs `skill-lint`, the live audit read and the Scorecard local check on your checkout, each with the script CI runs (`scripts/trust.mjs`). Scorecard needs its `scorecard` command on your PATH, or `SCORECARD_BIN`. A check that cannot run, or an audit read that says NOT VERIFIED, is reported as not confirmed, and the headline then says NOT COMPLETE, never PASS. `npm run trust -- --only audit-status` prints one check in full. CodeRabbit is not in it, because it reviews a pull request. The exit code is 1 only when a check failed, so read the first line: NOT COMPLETE exits 0 on purpose, since a skill you just changed shows NOT VERIFIED until skills.sh scans it again, and that is not your failure.

All 20 README pages put the Trendshift award picture above the two rows of badges hosted at deadinternet.com. The award is a local picture that links to the live Trendshift page. The Security count covers Trust Hub and Socket. See the [audit links](readme/checks.md) for what each report measures. Run `node scripts/trust-badges.mjs --check` to check the English badges and all localized pages. [Translation instructions](../CONTRIBUTING.md#translate-the-readme) explain how to refresh the files.

## Make a release

Keep the last verified installation instructions available during development. A maintainer performs the remote steps. Record the source commit, full diff, package inventory and exact archive digest. If a local pack and a workflow pack differ, compare paths, executable bits and hashes of the extracted files. Compression can differ even when all files match.

1. Check tags and registry ownership before choosing a new version. Update `package.json`, both package-lock version fields, the README spec, the root and host plugin manifests and the Claude marketplace entry. Check `test/manifest-versions.test.mjs`. Run `npm run stamp`, `npm run plugin` and `npm run harnesses`. Refresh the README sources, badges, illustrations and all locales. The English README goes into the package. Run the tests and verify the installed archive from a temporary prefix outside the checkout.
2. On the final release branch run `gh workflow run release.yml --ref <branch>`. A manual run builds and uploads the archive and `SHA256SUMS` without publishing. Its `--report` output supplies the checksum to pin. It cannot certify a match. Download that run's artifact and independently verify the checksum and contents.
3. Put the workflow version, archive references and all five digest occurrences in [the install guide](install.md). Keep fetch instructions out of the plugin. Run `node scripts/release-pin.mjs <archive.tgz>` without `--report`, then `node --test test/install-pin.test.mjs` with `X100_RELEASE_CANDIDATE=1`. Exercise both checksum failure paths. Rebuild and recheck when any packaged input changes.
4. Obtain an independent code-owner approval of the final pull request head and a successful CodeRabbit review. Resolve findings. Merge and wait for a complete push CI run on that exact `main` commit. Verify Ubuntu and macOS with Node 22 and 24, Windows with Node 22, each packaged install, lint, skill lint, Scorecard, CodeRabbit and `ci-green`. Check ClusterFuzzLite separately. If a partial rerun lacks a job, rerun the full suite.
5. Tag that approved current main commit `v<version>` only after all checks pass. The [release gate](../scripts/release-gate.mjs) verifies the tag, merged pull request, base code owners, approvals and CI evidence. The tag build must match the pinned digest. The workflow attests the archive and checksums, publishes the GitHub release, then verifies each asset's uploaded digest. The npm job depends on successful GitHub publication and the registry switch below.
6. Download the tagged assets again. Verify [the digest and workflow attestation](install.md#check-where-a-release-was-built), the tag and source commit, and the executable in a clean home. Preserve the verification records separately from the release.

### Publish to npm too

The package is `100x-engineer-skill`. Recheck the public registry and the authenticated owner immediately before publishing. If someone else owns the name, stop and retain the verified GitHub route. Changing to an owned scope requires a new build, lockfile, release filename handling, pins, tests, documentation and attestation.

For the initial manual publication, use the original `v0.2.0` GitHub release archive only. Verify the SHA-256 from the install guide at that tag and the GitHub provenance against the tag commit. A maintainer signed in with two-factor authentication can then publish the exact file with `npm publish ./100x-engineer-skill-0.2.0.tgz --access public --ignore-scripts`. Disclose that the manual upload has no npm provenance. Confirm the downloaded registry archive matches byte for byte before referring people to it.

Set [publishing access](https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification/) to require two-factor authentication and disallow tokens. Close to the first automated release, configure [trusted publishing](https://docs.npmjs.com/trusted-publishers/) for GitHub Actions, owner `DeadInternetStudios`, repository `100x-engineer-skill`, workflow `release.yml`. Enable direct publish only. Check the [two-day validation window](https://docs.npmjs.com/trusted-publishers/#trusted-publisher-configuration-expiry) again before proceeding. Enable the repository variable `NPM_PUBLISH` only once ready. The workflow uses OIDC and provenance, with `next` for prereleases and `latest` for stable versions.

Before advertising a stable registry version, download it to a new directory, compare it byte for byte with the attested GitHub asset, verify npm provenance, and test the command and links in a clean home. Update the approved exact registry command in the README source and policy tests in a separate post-release change. Regenerate and verify all language editions.

If either destination fails, pause promotion. Keep the last working instructions. Reconcile existing drafts and uploads against the approved artifact before recovering a missing destination. Use a new version for a correction, deprecate the bad registry version with a clear migration notice, and keep earlier test results attached to the exact package they used.
