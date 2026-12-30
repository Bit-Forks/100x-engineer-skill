# Privacy and local data for 100x Engineer

This notice covers the [Claude marketplace plugin](../plugins/100x/README.md) and its `100x claude` commands. The [standalone skills](../SECURITY.md) have a different set of tools and permissions.

## What you share

Dead Internet Studios operates no 100x collection service or analytics endpoint. The plugin does not require an account with the studio. Your Claude session processes the instructions, files, screenshots and tool output you let Claude see. A separate review needs your request and permission from the host. It uses a read-only Claude subagent with the approved context. Model usage can incur charges. The host’s terms and your account or organization settings govern its processing and retention.

Keep personal information, credentials and production records out of the brief, inputs, logs and screenshots. Use local, synthetic data. Look at a report before sharing it. A screenshot can reveal names even when the underlying test uses no account.

## What stays on disk

| Location | Purpose and contents |
|---|---|
| Project source | The work you requested, such as code, tests, documentation and art. |
| `.100x/claude-config.json` | Project choices such as polish passes and review limits. |
| `.100x/claude-proof/` | Small-task receipts, descriptions, argument fingerprints, results, file names and digests, supplied pictures and any review material. |
| Other files in `.100x/` | Project plan, run state, decisions, timing, handoffs, review findings, checks, captured page text and pictures, static reports and completion records. |
| `verify/` | Property rules, file coverage, results, evidence of failures and changes to the ledger. This directory can be tracked in Git. |
| `~/.100x/audit.key` | Private local key for detecting edits to evidence. Owner setup creates the key if absent. Existing installations may share it. A valid signature cannot prove who reviewed a change. |
| `~/.100x/claude-browser/` | Optional pinned Playwright and Chromium files, installed separately by the owner. |

A new run places an ignore rule inside `.100x/`. An ignore rule does not remove previously tracked files or affect backups, cloud-synced folders or copies. Keep private projects in a suitable location. The plugin never commits, pushes, deploys or uploads a report.

For a proof in a Git project, the CLI reads tracked files and untracked files outside Git’s project ignore rules, excluding `.100x/`. It compares file names and local fingerprints across checks. This includes files that did not change. It does not write their bodies to the proof or to Git objects. File names and hashes can themselves be sensitive. If access is limited to a few files, request a read-only answer in chat and skip project-wide comparison.

## Network and execution

You obtain the plugin through Claude Code and the CLI archive from GitHub Releases. Your package manager installs the verified CLI in its global prefix. Optional browser setup uses the npm registry and Playwright download servers. The CLI ignores project browser packages and environment overrides when selecting this browser. The plugin reads its guides from its own files.

Screenshot checks target your approved HTTP test server on `127.0.0.1` and its selected port. The capture browser restricts requests to that origin. Page content, server-side code, local test code and dependencies are separate things. A server can make its own requests. Local JSON and asset checks read files without fetching a live service.

An approved Node check runs under your operating-system account with explicit arguments, a limited environment and a temporary home. It can still read files available to your account, change data or use the network. Inspect the code, imports and effects before approving a check. Only run code you trust. See the [threat model](security/threat-model.md) for the limits of these controls.

## Retention and removal

Your files remain until you or your tools remove them. There is no scheduled cleanup. To inspect what remains, start with the project’s `.100x/` and `verify/` folders. Save evidence you need before removing anything. Removing tracked project files changes your working tree. Existing repository history and backups have separate retention.

Remove the plugin through Claude Code. The separately installed CLI, project files, optional browser and signing key remain. If the CLI came from the pinned npm archive and you no longer use it, remove that global package with the same package manager and prefix. Remove the optional Claude browser directory only when no other session uses it. Keep the signing key if you need to verify prior records. Removing it can invalidate evidence across multiple projects. Other files in `~/.100x/` may belong to a standalone installation.

## Questions or reports

For general help, [open an issue](https://github.com/DeadInternetStudios/100x-engineer-skill/issues/new/choose) with a minimal, sanitized example. Public issues are visible to others. For a privacy or security concern use the [private reporting route](../SECURITY.md). Omit secrets and personal data from the report.
