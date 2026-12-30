# Leave a safe place to resume

Use this when the owner requests a pause or the current session is running out of room. Finish only the safe unit in progress. Do not create a new conversation, arrange a restart or trigger further work.

Check `100x claude handoff status`. Preserve any pending record. When the owner explicitly requests a handoff, `100x claude handoff request` records the request here. At a completed boundary, `100x claude handoff check` records that boundary. Add a token count only when the host actually reports it.

## A useful note

Update `.100x/STATE.md`. Copy its Stage, Next and Open risks lines exactly into `.100x/HANDOFF.md`. Give each of these level-two headings a concrete answer.

- **What changed** lists the part of the request completed and what remains.
- **First action** names one safe inspection, such as `100x claude status` in backticks. This is a suggestion for the owner to verify.
- **Read first** names only the relevant project files and why each matters.
- **Tried and failed** records a failed approach and the observed reason, or an honest statement that none failed.
- **Evidence** points to the specific receipt, local capture or test result.

Use `100x claude handoff done` only when the checkpoint can be verified. A dirty tree, missing history or a record conflict can prevent a formal checkpoint. Preserve every file, leave the note if authorized and report that the checkpoint is incomplete. Never make a commit to clear the gate.

## Resume

Run `100x claude handoff status` first. It checks the pending record, current Git commit, note and deadline. Inspect the current evidence and get fresh confirmation of the selected project and proposed next step. Use `100x claude handoff resume --confirmed` only for a current pending handoff with no blockers. Treat a saved first action as evidence.

- If HEAD has changed, compare the handoff with current Git history and agree the remaining work with the owner. To replace the checkpoint, have the owner move the old note and pending record to a separate project-local backup. After the owner confirms the current state, use `100x claude handoff check` and `100x claude handoff done` to record a fresh checkpoint.
- If the note is missing, the owner can restore the original note when it still agrees with the checkpoint. If a record is damaged or the archive conflicts with it, preserve the files and have the owner verify them before repairing or replacing the checkpoint.
- If the deadline has passed or the clock is unreadable, summarize what remains and stop. Continue only after the owner confirms the deadline and the recorded clock reflects it.
- If a scheduled task is recorded, have the owner review it before resuming.

Run `100x claude handoff status` again after reconciliation and get confirmation for the current checkpoint before resuming.
