# Grind

Repeat a requested review and repair cycle. Agree on the target, authorized fixes, whether Claude may delegate a read-only review, and a hard limit in rounds or time. A request for review alone does not authorize edits. For an audit without fixes use `references/apps.md` once.

Start from the current product. Record one measurable defect or unresolved claim. Reproduce it, fix the cause, repeat the same approved check, inspect the adjacent behavior and log the evidence. Then ask the next approved reviewer to try to disprove the fix as well as finding new problems.

For an existing run use the numbered rounds in `references/apps.md`. Read `references/plans.md` before a requested setting change. Use `100x claude config set review.grind true --local` only when the owner asks for that project setting. Never increase a limit to keep going.

Stop at the earliest of a clean result, the agreed cap, three consecutive release checks with no improvement, a denied review or a blocker outside scope. The CLI has its own ceiling too. A missing reviewer leaves the result UNREVIEWED. End with the change in findings, the remaining risk and what to try. Follow `references/finish.md` when the whole run is ready.
