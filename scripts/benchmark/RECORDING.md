# Record one attempt

Use the operator machine in the root of the private kit. Keep all evidence, including original attempts, outside the builder. Make no changes to an approved record. Use UTC timestamps such as `2027-01-02T09:10:00Z` and UTC dates such as `2027-01-02`. Never include a credential, customer name or session token.

## Set up the files

Use `id=00-P-1` for the first attempt. On later cards set `id` to the cell with `-1` appended or the authorized replacement ID. Run `node tools/operator.mjs prepare "$id"` only once. If a draft exists, open it and resume recording there. Use `ev="evidence/$id"`. Save sanitized manual preflight notes and the standalone check output in that directory. Name files by relative path inside it, for example `preflight.txt`. Use regular files, no hard links or aliases.

## Clock and snapshots

Run each command at the indicated moment. Never paste the sequence into a shell as a batch.

| Moment | Command |
|---|---|
| First message submitted | `node tools/clock.mjs start "$ev/clock.jsonl"` |
| Separate terminal with the same variables, or use status for one reading | `node tools/clock.mjs watch "$ev/clock.jsonl"` |
| Documented provider quota lockout, all work stopped | `node tools/clock.mjs pause "$ev/clock.jsonl" --idle 'provider quota lockout, evidence in quota.txt'` |
| Same session, work resumes | `node tools/clock.mjs resume "$ev/clock.jsonl"` |
| Final answer, stop condition or cap | `node tools/clock.mjs stop "$ev/clock.jsonl"` |
| Before viewing output, from a consistent read-only project view | `node tools/snapshot.mjs take "$project" "$ev/final"` |
| Show the measurements | `node tools/operator.mjs measured "$id"` |

The watch command never stops a process. Stop the whole guest at 120 active minutes. Count all tools, approvals, answers, reviews and resumes. Do not pause for these, a slow build or a mechanical resume. Never run another arm during a lockout. Set `project` on the operator side to the absolute path of the stopped project's disk view. Preserve any overrun honestly as a deviation. A nonrecoverable quota stop counts.

For K, also take `"$ev/answer-0"` after the initial answer, then `"$ev/answer-1"` through the last follow-up answer. Use the same `take` command with each new destination. At a cutoff during an answer use the stopped work and record the interruption. Compare adjacent snapshots with `node tools/snapshot.mjs compare "$ev/answer-0" "$ev/answer-1"` and so on. Only paths and file contents count. A change resets the streak. Stop after two unchanged follow-up answers or ten follow-ups, whichever comes first. The initial answer never counts. Capture `final` separately even if identical.

The snapshot preserves authored bytes, modes, paths and hashes. The manifest shows exclusions, suspicious entries and raw working files versus Git's index, including untracked files. It does not execute Git configuration or resolve symlinks. Check the exclusions and warnings before relying on the capture. Retain the original offline disk separately. Save full Git status including staged changes in `git-status.txt` inside the evidence directory from a disconnected disposable copy after the snapshot, using a trusted Git installation and reviewed configuration with no external hooks or filters. If Git metadata is unavailable, state that in this file. Never execute commands from a captured project on your host.

## Owner observations

- Use the separate test page for this group after capture. Open the app before reading its implementation. Use fresh disposable copies of the saved files with the original modes. Do not modify the evidence. Keep the recordings or startup errors in the evidence directory. Preserve the first screen, both primary outcomes and the first failure if one occurs. For a shared recording include timestamps in the observation.
- Complete `records/<id>.json`. Keep `identity`, `run`, `series`, `freezeDigest` and `firstMessage` as supplied. Verify the actual message before setting `sentAsRecorded`. Use `rehearsal` for group 00 and `counted` for valid scored starts. Record actual builder, client, image, effort, configuration match, stop reason, whether unfinished, setup and owner minutes. Report any mismatch even if it excludes a group. For C use a relative evidence path for `cook.configuration`. If a judge never ran, state that and why in the relevant fields. No silent substitution.
- Record every subsequent event in order. Copy the relevant item from `blank/events.json`, fill in the reason and actual details and remove unused items. The fourth question gets a null reply and ends the run. Only a client-required mechanical resume is permitted, once per attempt. Keep exact actions and permission decisions. For K leave `before` and `after` null for the tool to read from snapshots.
- `timing` and `sourceSnapshot` may stay null. The checker reads the stopped clock and verified snapshot and adds these measurements to the separately saved approval. It will reject a supplied value that differs. `date` is the UTC start date. Use `startup` for the instructions followed, `recovery` for the actual recovery steps and time, and `firstScreenOrError` for a file path. Set `firstFailureOccurred` explicitly. When true, set `failureEvidence` to a file. Use your own words for `firstFailure`, including when you saw none.
- Follow the method exactly for every applicable grade. Enter your observation and relative evidence file. The only allowed exclusions are prefilled. Use `Unverified` for missing evidence and explain why. Practice, missing and invalid attempts always have `grades` set to null. No scores come from the tool or Cook.
- Enter provider totals once. Use `unknown`, `partial` or `complete` for each coverage field. Keep unavailable numbers and currencies null. Describe the data source even if the client exposes nothing. Explain each missing token field in `tokens.missing`. For a complete provider total including helpers and judge set `includedInTotal` true. Never add an included count twice. Record only billed amounts with an actual currency. Subscription allocation or unknown cost is not a measured zero.
- Give each accounting source a consistent label for the whole series. Use the same label only for equivalent measured work. When coverage differs or is uncertain, use separate labels and explain the gap. Aggregate costs require a single source, a single currency for money and complete coverage in every included attempt.
- For any deviation keep a dated copy of `blank/deviation.json`, name every affected attempt and retain the evidence. Put the entry in each affected open record. If discovered after approval, retain the original and a separately dated correction outside the approved folder. Stop publication until reconciled.

## Incidents

Only a documented provider outage, machine failure, proven contamination or independently confirmed client misconfiguration can invalidate an attempt. Before opening or grading any output, fill `incident` from `blank/incident.json`, give the evidence path, time, owner approval and date and explicitly choose whether to authorize a replacement. Run `node tools/operator.mjs incident "$id"` immediately. The incident log is append-only by ID. Set `status` to `invalid`, `grades` to null and record the stop, known costs and deviations. Approve the invalid record first. For an authorized second attempt run `node tools/operator.mjs retry 00-P-2` with the appropriate cell. Use the same card and environment. There is no third attempt.

A broken build, failed judge, fourth question, refusal, crash, exhaustion, timeout or poor result after a valid start counts. Never retry because of one. If a forced change prevents restoration, halt the series. Leave later cells pending. Use `missing` with `noValidStart` true only for an unstarted scored cell, documenting the reason. Two invalid attempts leave a missing cell automatically. No invented measurements or grades.

## Approval

Read [publication rules](RESULTS.md). Review every observation, cost, date and disposition. Set `owner.approved` true and record `owner.date`. Run `node tools/operator.mjs check "$id"` and resolve any inconsistency yourself. After review run `node tools/operator.mjs approve "$id"`. This creates a separate read-only record and evidence copy in `approved/<id>/`. Keep its digest separately. Keep the editable original. No command replaces a previous approval. If copying fails, preserve the partial directory, investigate and recover from a clean private backup before continuing.
