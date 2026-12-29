# Choose how much work to do

Talk about the job, the time available and the checks that matter. Never infer a subscription, read an account or recommend a paid service. A quick fix usually needs the proof path alone. For a full run, `100x claude config preset` lists the available budgets without changing them.

| Preset | Polish passes | Usual review round ceiling, if requested |
|---|---:|---:|
| lite | 1 | 2 |
| standard | 1 | 2 |
| medium | 2 | 3 |
| full | 3 | 5 |

Standard restores the defaults for those choices. Lite sets them explicitly. A preset changes the effort budget only. A shorter owner limit always wins. One requested look ends after one look, even if a further round would be needed for a fully reviewed result. Explain the gap.

Only after an explicit request, apply a choice such as `100x claude config preset full --local`. Use `--keep-mine` with the local preset when preserving explicit settings. Changes go only to `.100x/claude-config.json`. Confirm the result with `100x claude config validate` and the affected single-value reads.

## What can change

- `polish.passes` and `polish.dudPasses` cover the usual and needs-work cases.
- `review.rounds` and `review.grind` limit the review process. An explicit `review.enabled` of false blocks separate review. Leaving the setting unset keeps review off by default while allowing a direct request in this chat. A saved true never grants permission.
- `core.enabled`, `verify.enabled` and `test.budget` describe the desired checks. Never change them to get past a failure. Record the impact of an owner-requested limit.

Read `references/apps.md` before a review. Unavailable capability means an honest gap, never a different provider or a change to the owner’s machine.
