# made by 100x verify mutate
# command: node --test test/readme-locales.test.mjs test/trust-badges.test.mjs
# defect: scripts/readme-locales.mjs:63 edit: accept an out-of-date translation
# exit: 1
# digest: 818fec117f96fb0d
FAIL  readme-locales. a planted defect made the check fail at scripts/readme-locales.mjs:63: edit: accept an out-of-date translation (exit 1)
✔ the 19 translated READMEs and all their images match the reviewed sources (46.168875ms)
✔ each translation retains the example, release instructions, results and every mode (19.626417ms)
✖ a stale translation, replaced command or altered link fails before writing (1.742542ms)
✔ two rows under the English title preserve the reports and both responsive sizes (4.258792ms)
✔ all localized badge links, image sources and row breaks match English (2.144959ms)
✔ one OpenSSF badge stands for both levels this project earned, and it sits in the security row (0.085709ms)
✔ the security row holds the gates that watch the code and two skills.sh audits, and each badge has a row that is known (0.083083ms)
✔ each skills.sh audit badge shows the file that audit-status writes for that partner, and links to the report of skills.sh (0.252417ms)
✔ every badge belongs to this repository, and the repository is the one in package.json (0.1815ms)
✔ the Scorecard badge reads the result the Scorecard gate reads (0.101125ms)
✔ the SonarCloud badge reads the project that SonarCloud analyses, and links to the page that shows its gate (0.043458ms)
✔ withBadges puts the main badges under the ci badge and the security row after that line, and a second run changes nothing (0.274792ms)
✔ withBadges replaces an old copy of a badge wherever it is, removes a retired badge, and keeps every other line (0.151125ms)
✔ a security badge that sat in the line of the other badges moves to its own paragraph, and the blank lines do not pile up (0.163834ms)
✔ withBadges refuses a page with no ci badge, naming the line it looked for (0.229458ms)
ℹ tests 15
ℹ suites 0
ℹ pass 14
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 434.501708

✖ failing tests:

test at test/readme-locales.test.mjs:47:1
✖ a stale translation, replaced command or altered link fails before writing (1.742542ms)
  AssertionError [ERR_ASSERTION]: Missing expected exception.
      at TestContext.<anonymous> (file://<project>/test/readme-locales.test.mjs:49:10)
      at Test.runInAsyncScope (node:internal/test_runner/test:897:14)
      at Test.run (node:internal/test_runner/test:1447:25)
      at Test.processPendingSubtests (node:internal/test_runner/test:1019:18)
      at Test.postRun (node:internal/test_runner/test:1587:19)
      at Test.run (node:internal/test_runner/test:1512:12)
      at async Test.processPendingSubtests (node:internal/test_runner/test:1019:7) {
    generatedMessage: false,
    code: 'ERR_ASSERTION',
    actual: undefined,
    expected: /stale/,
    operator: 'throws',
    diff: 'simple'
  }
