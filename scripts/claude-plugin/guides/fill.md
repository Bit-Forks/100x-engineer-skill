# Work within the owner’s time budget

Distinguish a deadline from a request to spend the available time improving the result. Confirm the duration and end time before unattended work. Respect a shorter host or cost limit. The clock is a local record. It cannot keep the session alive.

For a new timed run, after the start row, set the agreed duration once, for example `100x claude clock set +90m`. Add `--fill` only for an explicit request to use the whole useful budget. Check `100x claude clock` at meaningful boundaries. Never reset an existing deadline just because a session resumed.

1. Get to an end-to-end result early. Verify the riskiest step before adding polish.
2. While there is room, select the weakest observable part of the agreed job. Describe the hypothesis, make one change, repeat the same approved measurement and compare. Record the result as `build` or `polish` as appropriate. Reserve the `round` phase for an authorized judged iteration with its own `.100x/loops/round-N/` ask, judgment and answers, using the format in `references/polish-full.md`. In Solo follow `references/solo.md` too. Preserve any owner work.
3. Reserve enough time for a complete check, correction and honest handoff. At four fifths of a normal deadline, switch to closing work. A fill request can spend its final reserve on the agreed verification, with enough time left to record the outcome.
4. End early when no authorized useful step remains. For a fill clock, `100x claude clock stop "All agreed cases checked"` records the actual reason. A blocked check stays blocked even with time left.

No idle loops, artificial changes or implicit extensions. At the limit give the latest verified state, the strongest evidence and any unfinished work.
