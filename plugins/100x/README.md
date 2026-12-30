# 100x Engineer

A cart starts at $49.00. Someone types SAVE10 and the total goes **up** to $53.90.

Ask Claude to fix it. 100x records the failure, checks the same cart after the change and leaves a receipt you can inspect. The new total should be **$44.10**. The receipt also says what the check missed.

The plugin supplies 13 skills for Claude Code. For larger tasks, turn a brief into a list of things you can try, check the most important failures and get a local report with screenshots and review results. Each skill starts when you invoke it. The separate 100x CLI records the evidence.

## Install

You need Claude Code with shell access, Node.js 22 or newer and Git. The [single-command marketplace install](https://code.claude.com/docs/en/plugins/install) requires Claude Code 2.1.275 or later. These setup steps are yours. Claude does not perform them.

1. Review the [source](https://github.com/DeadInternetStudios/100x-engineer-skill/tree/main/plugins/100x) and add the plugin in Claude Code.

   ```text
   /plugin install 100x-engineer --marketplace DeadInternetStudios/100x-engineer-skill
   ```

2. Open the [CLI-only instructions](https://github.com/DeadInternetStudios/100x-engineer-skill/blob/main/docs/install.md#cli-only-for-the-claude-marketplace). Before downloading anything, compare the [pinned release](https://github.com/DeadInternetStudios/100x-engineer-skill/blob/main/docs/install.md#install-a-pinned-release) with the version in the plugin manager. Stop if the release is missing or the versions differ. The CLI-only commands check SHA-256 and leave your skills folders alone.
3. In a terminal at the root of your project, run `100x claude version`. It must match the plugin version. Run `100x claude doctor` to check local prerequisites. For signed evidence, run `100x claude prepare` once. It creates a private key at `~/.100x/audit.key` if one is missing. Keep it private.
4. Screenshots are optional for a code fix. A full run for a screen, including a mockup, needs the evidence key, a browser and an approved app running on a local test port. To enable captures, run `100x claude browsers --install` yourself. Check readiness without downloading anything with `100x claude browsers --check`.

Open a new Claude Code session in the project. Try `/100x-engineer:100x-setup` to inspect settings. A missing tool is a reason to stop the affected step. The plugin cannot install it for you.

## Try it

Use a disposable copy of the [coupon exercise](https://github.com/DeadInternetStudios/100x-engineer-skill/tree/main/docs/examples/coupon). Open only that copy. The exercise starts with the bug described above. Use the plugin command here in place of the standalone walkthrough.

```text
/100x-engineer:100x Fix the coupon that adds money. Show the total before and after, then try HALF and no coupon
```

Approve only the specific local checks you have reviewed. Expect SAVE10 to change from $53.90 to $44.10, HALF to give $24.50 and no coupon to leave $49.00. Read the receipt with `100x claude proof show`. It records which expectations matched and leaves out raw command output. A check of the cart response alone leaves the browser interaction untested.

## Try it in your project

- `/100x-engineer:100x-status Which requests are still open, and which check failed last?`
- `/100x-engineer:100x-judge Review the rounding change in src/cart.mjs once. Read only that file and checks/cart.mjs. Give me the strongest counterexample. No edits`
- `/100x-engineer:100x-report Where is the receipt for the last fix?`

If setup stalls, compare `100x claude version` with the version in the plugin manager. A missing command or version mismatch means the owner needs to check the pinned CLI release. With matching versions, run `100x claude doctor` at the project root. For a missing screenshot, check `100x claude browsers --check` and confirm the test app is already running on its approved port. Leave the visual check open until both are ready.

## Choose a workflow

| Skill | When to use it |
|---|---|
| `100x` | Fix a bug, add a feature or build a product and see the evidence. |
| `100x-cook` | Turn an idea into a product someone can use on the first and second visit. |
| `100x-mockup` | Test a visual idea quickly and identify what is simulated. |
| `100x-overnight` | Work through an approved plan in the current session until a specific time or budget. |
| `100x-wrapup` | Close the run or leave a handoff with its unresolved risks. |
| `100x-solo` | Make the builder test its own assumptions in writing. |
| `100x-judge` | Request a separate read-only review in Claude. |
| `100x-grind` | Repeat review and fixes within an agreed limit. |
| `100x-continue` | Inspect a pause and confirm what to resume. |
| `100x-status` | Read the current project’s progress without writing a report. |
| `100x-report` | Find the latest receipt or create a static local report for a full run. |
| `100x-setup` | Inspect or change this project’s settings. |
| `100x-adhd` | Keep updates short and handle one decision at a time. |

Long runs use your Claude plan and may incur charges. Agree on limits first. Grind stops after three unproductive release checks or at its ceiling of 15 rounds. A shorter limit wins. Overnight cannot restart a closed session.

## What changes on your computer

- Setup writes only approved settings to `.100x/claude-config.json` in this project. The scoped CLI ignores standalone global preferences and saved reviewer commands. It creates no links in other apps.
- Claude edits the project files you ask it to change. The CLI writes state, receipts, decisions, screenshots and reports under `.100x/`. A verification ledger and its evidence may be tracked under `verify/`. Review existing Git tracking before saving private material.
- A Git proof compares the whole working tree, including untracked files that Git does not ignore. It keeps file names and hashes. If access is limited to named files, ask for a read-only review of those files in chat.
- A local Node check needs your approval for the specific entry point and arguments. Read its code and dependencies. It runs with your operating-system permissions, including possible file and network access. A reduced environment and temporary home do not sandbox code.
- A requested separate review uses a read-only Claude subagent when your session allows it. Reviewer identity is session-reported. Without a qualifying review the result says **UNREVIEWED**. Solo identifies its own review.
- The plugin never deploys previews or production builds. It leaves installations, external accounts, Git commits, pushes and publication to you. It has no scheduled tasks, automatic restarts, hooks, bundled executable templates or background gallery.

## Network access

- Claude Code obtains the plugin from the marketplace source. You download the verified CLI archive from GitHub Releases. Optional browser setup downloads Playwright 1.65.1 and playwright-core from npm with package scripts disabled. The installer checks the pinned SHA-512 package hashes before downloading the corresponding Chromium build from Playwright’s distribution servers into `~/.100x/claude-browser/`.
- Your model host processes the brief, files, screenshots and tool output shared with your Claude session, including material you authorize for review. The plugin has no analytics or separate review service. Its guides are bundled files.
- Screenshot checks use an approved local test app at `http://127.0.0.1` on one explicit port. The capture browser restricts requests to that origin. The app’s own server and approved test code can have effects beyond the browser. Use synthetic data. Freshness and asset checks read local files. Live integrations and uploads are yours to test separately.

## Privacy and support

Files remain until you remove them. Removing the plugin in Claude Code leaves your separately installed CLI, evidence key, optional browser and project records intact. Read [privacy, retention and removal](https://github.com/DeadInternetStudios/100x-engineer-skill/blob/main/docs/claude-privacy.md) before sharing any report.

[Report a bug](https://github.com/DeadInternetStudios/100x-engineer-skill/issues/new/choose) with a small sanitized example. Use the [private security route](https://github.com/DeadInternetStudios/100x-engineer-skill/blob/main/SECURITY.md) for sensitive reports. Licensed under MIT. See `NOTICE.md` for credits.
