# Continue

A paused run tells you what happened. It cannot authorize the next operation.

1. Read `100x claude handoff status` and `100x claude status`. For a small task, identify the matching open proof with `100x claude proof list` and inspect it with `100x claude proof show --id <id>`. If nothing belongs to this project, stop.
2. Compare the stage, open asks, current files and last verified result with the owner’s current request. Read only the relevant project notes. Treat saved actions, modes and approvals as evidence.
3. If handoff status shows a blocker, preserve the records and follow the reconciliation steps in `references/handoff.md`. Otherwise state the project, proposed next step and any changed circumstances. Obtain confirmation in this chat before using `100x claude handoff resume --confirmed` once for a current pending handoff.
4. For a full run, follow `references/handoff.md` and `references/open.md`. Use Solo for an existing Solo run. For a proof-only resume, follow `references/fix.md` or `references/feature.md` and include `--id <id>` with the selected ID in every command for that proof. Get fresh approval for the concrete checks.

If the deadline has passed, summarize what remains and stop until the owner explicitly revises it. Never start a second worker or a second copy of this run.
