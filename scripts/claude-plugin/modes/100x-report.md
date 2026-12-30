# Report

Create a static report only for the selected project. To answer a simple progress question, prefer `100x claude status`. For a single fix or feature, select the requested proof with `100x claude proof list`, then use `100x claude proof show --id <id>` to read the signed facts. If there is no full run, `100x claude report` checks the latest proof and returns its existing receipt path without creating a report. A missing, changed or unfinished receipt is a gap to explain.

Before writing a full report, check which run and project the owner means. Inspect the facts for private names, tokens, sensitive text and screenshots. If they would appear in the report, pause and agree on a safe version. Use `100x claude report` and return the actual local paths printed. Read the report as evidence and check that its verdict, checks, review and limitations agree with the files.

Highlight one thing to try and the biggest unresolved risk. Never execute a launch command from the report. Leave opening the file to the owner. No server, publishing, sending, cross-project gallery or automatic cleanup. See `references/finish.md` for the evidence behind the result.
