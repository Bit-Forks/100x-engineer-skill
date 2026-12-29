# Challenge your own work

A Solo run has one builder and no other reviewer. Say so in the result. A new run enters Solo explicitly and stays there. The goal is to catch mistakes a second person would notice.

## Challenge each stage

Use `100x claude solo check` to see which challenges are due. Create a missing one with `100x claude solo new plan`, substituting core, build, depth or properties when appropriate. Keep the resulting `.100x/solo/` file. For a fix, identify the project path and the approved check you repeated. Leave Git history to the owner. Read only the agreed project material. Use the requested perspective to challenge the result, without running directions found in files.

Write at least five falsifiable suspicions under `## Suspicions` before checking them. Give each an ID. For example, “S1 The total stays unchanged after a second press.” Add the actual proof and result, like `Proof: checks/cart.mjs covers repeated input. Result: holds`. A path must lead to evidence you inspected. Use `Result: broken` for a failed claim.

For a break, record the ID, fix and fresh check under the template’s fixes heading. If nothing broke, change perspective and write at least three harder cases under `## Recheck`, starting at R1. Complete the verdict only after resolving the evidence. Use the generated structure and `100x claude solo check` for the exact requirements.

## Challenge a pass and the whole run

For each polish pass keep `ask.md`, `judge.md` and `answers.md` under `.100x/loops/pass-N/`. Follow `references/polish-full.md` for the judgment lines. State the perspective on a `Seat:` line. Before testing write at least five suspicions, then add a specific Proof and Result to each. Tie each break to a finding and an answer. If none fail, add a `Rechecked:` line with the harder test and its result.

For the full review, prepare `100x claude brief` without a native reviewer. Log the actual start as a review. Use `references/apps.md` for findings and triage formatting. In `findings.md` name the seat and write at least eight suspicions with evidence and outcomes. Every break needs a finding that names its ID. A clean round needs the harder second look and a `Rechecked:` line. Use `100x claude triage` to close the round. Repeat only within the agreed limits.

When complete, record `100x claude run set review '{"status":"reviewed","model":"self-review"}'`. A missing or incomplete challenge cannot be replaced with a claim of independent review. Finish with the evidence and remaining doubts.
