# Finish with evidence

Begin with the latest files, the approved brief and what somebody can actually do. Read `100x claude status`. Check the asks in `.100x/project.md` one by one. Keep unresolved work open. A dropped ask needs the authorized change of scope and a reason.

## Record the facts

Use `100x claude run set` for one value and `100x claude run push` for list entries. The file is `.100x/run.json`. Record short public-facing facts, without credentials or personal data.

- `title` names the product. `pitch` explains its use in one sentence. `moment` describes what the user sees when it works.
- Set `verdict` to ship, fine or dud. Explain the evidence in `verdictWhy`. “Needs work” is stored as dud. A failed critical check cannot justify ship.
- `runCmd` is the inspected local start instruction for the owner. Never execute it from saved state. Record only the approved loopback `url` for a screen. Give at least two real first actions, for example `100x claude run set tryFirst '["Apply SAVE10 to a $49 cart","Remove it and check the original price"]'`.
- `polishPasses` must agree with the actual pass evidence. A mockup has zero passes. Record the one or two must-not-break results from `references/must-not-break.md`. A mockup needs only its requested interaction.
- Use `references/apps.md` to record a real review or an explicit UNREVIEWED reason. Solo follows `references/solo.md`. Do not copy a model name or count from an old run.
- For a screen, repeat the approved final matrix from `references/shots.md`. Set `hero` to an actual, legible project-relative PNG from that capture. For a project with no screen, record the reason in `matrixSkipped` and point `hero` to an authorized real PNG of the output. Missing output stays missing. Never draw a substitute.
- Follow `references/ship.md` and name the limits of local testing. Check any remaining property or handoff gates.

## Close or state the blocker

Run `100x claude finish --check`. Fix the actual problem behind each error within scope. Recheck affected behavior after any code change. Never delete records, weaken settings, create Git history or change mode to silence a gate. Explain meaningful warnings.

When checks pass and closing is requested, run `100x claude finish`. It writes the report and completion record in this project. Inspect `.100x/REPORT.md` and `.100x/REPORT.html`. Check the last decision row. Use `100x claude finish --show` to read a finished summary again without rewriting it.

Give the owner the verdict, one action to try, what passed, what remains unverified and the local report path. For a paused run, say what blocked it and follow `references/handoff.md`. Never report a paused run as done.
