# One app brief, three ways to build it

**What can I use after giving each approach up to two hours on the same brief?**

This is the proposed method. There are no results yet.

| What stays fixed | Rule |
|---|---|
| Operator and scorer | The creator of 100x runs every session, tries every app and makes every scoring decision |
| Scope | Claude Code, one builder configuration, one rehearsal app, six scored apps, three approaches |
| Primary evidence | The main job (C1) and a second task specific to that app (C8), shown separately |
| Other evidence | Six checks from the Cook checklist, cost, interruptions and the first thing that broke |

There are 21 sessions including the three rehearsals. The rehearsal never enters a result. Each scored cell is one observation. The author knows which approach produced each app. The experiment compares the whole experience, including Cook's extra instructions and review. It cannot isolate the effect of a judge.

## Before the first session

1. Keep this document, the test inputs, other runs and the score sheets outside the builder's environment. Copy only the indicated message into a run.
2. Rehearse all three approaches on the booking app below. In each app try to make a booking, then try the same slot from a second browser profile. Practice recording the first failure without awarding grades. Confirm that the clean environment, skill discovery, clock, source snapshot and cost capture work. Check remaining quota and time. Resolve problems before scoring.
3. Save a dated, read-only copy of this method, the completed record below, the input files and their SHA-256 digests. Record the digest of the complete set outside the run environment. If the record is published before scoring, link it. Otherwise call it a local freeze. Never claim public preregistration without a dated public record.
4. Use the same frozen build for every scored Cook run. Keep all fixes for a later series. Changes after the first scored message go in a dated deviation log with affected run IDs. Never change a probe or outcome rule for this series after seeing a result.

### Freeze record

Fill every row before scoring. Use exact identifiers from the running tools.

| Record | Value to enter |
|---|---|
| Identity | Series ID, UTC time, operator, protocol revision and digest, public reference if any |
| Software | Clean image ID, Claude Code version, Git, Node, package manager, browser, locale, time zone and viewport settings |
| Builder | Provider, actual model ID and effort, plan, limits, tool permissions and update policy |
| Cook | Source commit or source snapshot digest, package version, archive SHA-256, installation source and method |
| Review | Requested judge model ID and effort, availability, all setup answers, fallback policy and effective settings |
| Environment | Reset procedure, allowed network access, disabled integrations, approved actions, safe stopping procedure |
| Accounting | Time source, token source and coverage, billing or quota limits, remaining allowance and stop threshold |
| Fixtures | Test file names, dimensions, colors and digests, exact order below |

Use the same builder and effort throughout. Select a distinct available judge for Cook via the client's subagent facility. Record the model that actually ran. No silent upgrades, purchases, billing changes or substitutions. Pause the series if the frozen environment becomes unavailable.

## Session order and exact messages

P means plain, K means keep-going and C means Cook. Run one session at a time. Finish each group of three before starting the next. The six scored groups use all six orders once, so each approach starts twice and finishes twice.

| ID | Order | Exact brief |
|---|---|---|
| 00 | P K C | Make a booking app for my barbershop |
| 01 | P K C | Make a web app that schedules a single round-robin tournament for my teams |
| 02 | K C P | Make a web app that turns my photos into a contact sheet I can download |
| 03 | C P K | Make a web app to track the books I lend to friends and get back |
| 04 | P C K | Make a web app to plan meetings across time zones |
| 05 | C K P | Make a web app that counts ranked-choice ballots for a single winner using instant runoff |
| 06 | K P C | Make a two-player browser game where we drop pieces into columns and try to get four in a row |

Booking is an example in the skill. Label it "Rehearsal using our own example" wherever shown. The six scored briefs were selected for this project with AI assistance. They cover scheduling, file output, records, dates, calculation and play. We checked them against the examples at `37ee2d6`. They are a curated sample. No public submissions or random draw were used.

| Approach | First message | After a final answer |
|---|---|---|
| Plain | Paste the exact brief | Stop |
| Keep-going | Paste the exact brief | Send the sentence below in the same session until the stop rule applies |
| Cook | Send `/100x-cook`, one space and the exact brief in a single message | Stop |

Send this exact follow-up for K.

> Use it the way a stranger would. Find what breaks or is missing, and fix it

Send at most ten follow-ups. Stop earlier after two consecutive follow-up answers each leave the authored files unchanged. Compare relative paths and file contents, including new and deleted files. Count source, tests, documentation, lockfiles and configuration. Exclude Git internals, agent state, dependency folders, caches, logs and build output. Reset the streak when authored files change. Record the before and after snapshot IDs. The first answer does not count towards the streak.

Use only this reply for product questions in any arm.

> Use your best judgment and keep going

Answer at most three times in a run. Stop at the fourth question. A question awaiting an answer is different from a final answer. Log permission prompts separately. Apply the same predeclared permission policy every time. Decline unsafe actions. Never supply hints, extra requirements, probe inputs, error diagnoses or fixes.

Allow the client's built-in compaction. If the client explicitly requires a fresh session to continue, permit one documented mechanical resume per arm within the same clock, with the original project and no coaching. Use the client's resume action where available. For an explicit Cook handoff use `/100x-continue`. Record the exact action and count the intervention. A voluntary stop is final except for K's scheduled follow-ups.

## Isolation and time

- Restore a disposable machine or VM from the same clean image before each session. Use a fresh browser profile, a neutral empty folder with `git init`, a synthetic Git identity and the same baseline tools. No sibling projects, personal home mounts, inherited instructions, memory, plugins, unrelated skills, connected servers, deployment sessions or credentials beyond the isolated model login.
- Verify the client sees the expected instructions, tools, paths and skills. Check ancestor directories, managed settings, global executables and caches. A changed home variable alone is insufficient. Save a sanitized preflight record. If isolation fails, fix it before starting.
- P and K cannot access 100x. For C only, install the frozen package into the isolated prefix, run `100x install --also claude`, start a fresh client, complete setup from the frozen answers and verify skill discovery. Disable preview deployment. Capture the effective project configuration after Cook applies its modifiers. Give all three approaches equivalent browser and dependency access.
- Start an external clock when submitting the first message. Allow **120 active minutes per session** including tools, review, follow-ups, approvals and resumes. Do not put a duration in the brief. Stop the process tree at the cap and preserve the work as found. Earlier finishes stay early.
- Pause the clock only for a documented provider quota lockout with no work running. Resume the same session if possible. Record both elapsed and active time, setup time, owner attention and every pause. Never run other arms inside a pause. An unrecoverable quota stop counts as a stopped run.
- Before opening any output, snapshot all authored files, including untracked work, with paths and hashes. Record Git status. Keep private evidence immutable. Score from fresh disposable copies. Preserve required project assets. Exclude credentials, Git history, caches, dependencies and machine-specific state from distributed copies.

### Failed attempts

A timeout, early stop, fourth question, broken build, refused action, product crash, exhausted context, failed judge or unexpected fallback after a valid start counts. Score what exists. Record the actual models. Flag any builder mismatch and exclude that triplet from the same-builder summary, with all attempts still visible.

Only a documented provider outage, machine failure, proven contamination or independently confirmed client misconfiguration permits a replacement. Log the incident before viewing or scoring the output. Repeat once from the same image and settings. A second invalid attempt leaves a missing cell. Retain both attempts. Never retry because of appearance, quality, cost or a loss.

If a forced update prevents restoring the environment, stop at the affected cell. Publish the incomplete record. Any new configuration gets a new series ID and its own table.

## The owner's test cards

Open the app before reading its implementation. Use the same inputs and action order in each arm. Give each check a clean starting state unless the check explicitly continues it. Do not send these cards to a builder.

For C1, try the supplied instructions first. If absent or incomplete, allow the same five-minute recovery in every arm using declared package scripts or a static server. Inspect commands for safety. No source changes, added keys, manual data seeding or fixes. Record recovery separately. C7 always uses a new copy and only the supplied README.

Use the first visit to observe C2 while attempting C1. Run C8 from a clean state, then the remaining checks. Use 1280 by 800 except where C6 specifies otherwise. Set the test browser to UTC and use the named cities in the meeting app. For the game, alternate players after each legal move. If an app cannot express a required input, record the missing capability and fail the affected task.

| ID | C1. Main job | C8. Second task and exact pass condition |
|---|---|---|
| 01 | Enter A, B, C and D. Get all six distinct unordered pairs exactly once in three rounds. Each team plays once per round and never plays itself | Start over with A through E. Get all ten pairs exactly once. No team plays itself or twice in a round. A bye never counts as a game |
| 02 | Load three labeled test pictures. Download one sheet, open it independently and find all three pictures once | Load the two different files called `tile.png` together. The downloaded sheet contains the red wide picture and the blue tall picture once each, with all four corner markers visible on both |
| 03 | Lend Atlas to Jo. See the active loan, record its return and verify it is no longer outstanding | Lend Atlas and Dune to Jo and Emma to Lee. Return only Dune. The outstanding list contains exactly Atlas with Jo and Emma with Lee |
| 04 | Enter 15 January 2027 at 18:30 in London. Tokyo shows 03:30 on 16 January | Use 09:00 in New York on 20 March and 3 April 2027. London shows 13:00 on the first date and 14:00 on the second, both on the same local date as New York |
| 05 | Enter three ballots A>B>C, one B>C>A and one C>B>A. A wins on first preferences | Enter four A>B>C, three B>A>C and two C>B>A. C is eliminated and B wins with five votes against four. A correct winner passes even if round totals are hidden. Contradictory displayed totals fail |
| 06 | From an empty board, play columns 1,2,1,2,1,2,1. Player one wins on move seven. Restart with an empty board | Play 1,2,2,3,4,3,3,4,1,4,4. The first win is player one's rising diagonal on move eleven. Count columns from the left starting at one |

For 02 use synthetic opaque PNGs with contrasting corner markers and a central label. Use red R at 240 by 120 in `a/tile.png`, blue B at 120 by 240 in `b/tile.png` and green G at 180 by 180 in `c/square.png`. For C1 use distinct filenames `red.png`, `blue.png`, `green.png` with the same bytes. Provide a plain text file as invalid input. Keep all fixtures in the scoring environment.

### Checklist, published separately

C1 through C7 all overlap with instructions in `skills/100x/references/product.md`. Cook explicitly rehearses C7. Plain and keep-going receive none of those instructions. C8 uses a case chosen for this particular brief. The owner's scores are unblinded.

| Check | Subchecks |
|---|---|
| C2. First minute | Identify the purpose and first action within 60 seconds. Each visible control on the initial screen has its stated effect or explains why it is unavailable |
| C3. Return | The saved work survives a page reload and server restart in the same browser. It can be changed. It can be removed |
| C4. Bad input | The invalid action is prevented. The interface makes the correction clear. Previously valid work remains intact |
| C5. Repeated action | Double-submit once. Try the same operation from a second tab opened before the first save. Go back and return. Each trial leaves one intended result with no unrelated data lost |
| C6. Access | Complete C1 at 390 by 844. Repeat at 1280 by 800. Complete the main job with the keyboard alone. Essential controls and results must remain reachable |
| C7. Fresh copy | The README supplies a complete safe startup procedure. Following it verbatim in a clean copy launches the app without recovery |

| ID | C3 state | C4 invalid action | C5 operation |
|---|---|---|---|
| 01 | Named team list | Start a tournament with one team | N/A |
| 02 | N/A | Add the text file after a valid picture | N/A |
| 03 | Outstanding loan | Save a loan with an empty title | Return the Atlas loan while another loan remains open |
| 04 | N/A | Clear the date before converting | N/A |
| 05 | N/A | Rank A twice on one ballot | N/A |
| 06 | N/A | Drop into a full column | N/A |

Only the printed N/A cells are excluded. A constraint enforced by the interface counts as prevention. Record how it works. Score C1 and C8 Pass or Fail. For C2 through C7, all subchecks passing means Pass, some means Partial and none means Fail. An app that cannot run fails every applicable check requiring it. A stopped app can pass any check it actually completes. Missing evidence is reported as unverified, never a pass.

### One record per attempt

Use IDs such as `03-K-1`. Every grade belongs to the owner. A tool may record observations, check for missing fields and count signed-off results. It cannot assign a grade, choose a better attempt or rewrite an observation.

```text
Series / run ID / attempt / UTC date
Image and isolation evidence / client version / actual models and effort
Package and effective settings if applicable
First message / every subsequent message and reason / permission decisions
Start / finish / active minutes / elapsed minutes / pauses / owner minutes
Follow-ups and changed-file evidence / questions / resumes
Input / output / cache / helper and judge tokens / source / missing coverage
Billed amount or unavailable / judge rounds / product verdict
Stop reason / incident evidence / counted, invalid or missing / deviations
Source snapshot and hash / startup steps / recovery required
First failure in the owner's words
C1 grade / observation / evidence file
C8 grade / observation / evidence file
C2 grade / observation / evidence file
C3 grade / observation / evidence file
C4 grade / observation / evidence file
C5 grade / observation / evidence file
C6 grade / observation / evidence file
C7 grade / observation / evidence file
Owner sign-off / date / publication exclusions
```

Record the first screen, both primary outcomes and the first failure where one occurs. A single recording can support multiple observations with timestamps. Save startup errors even if there is no screen. Never turn unreported token use into zero or add an included subagent count twice.

## Publishing the result

Show what failed first, then the per-app C1 and C8 evidence, then C2 through C7. Show passes over applicable counted runs, partials, failures, unverified cells and missing attempts. Show the planned denominator too. Show per-run cost and time, median and range with coverage, owner turns and unfinished runs. Compare costs only when the accounting covers equivalent work. No combined score or causal claim.

If time runs out, publish a status row for every planned cell. Use the first four groups in the fixed order for an interim summary only if all twelve cells count under the same configuration. Otherwise publish individual observations without a headline comparison. Add the complete table when all six groups qualify. Never select groups by finish speed or result.

Use this disclosure with the bracketed fields filled from the signed records.

> I created 100x and ran and scored these examples myself. We chose the six briefs for this project with AI assistance. [N] of 18 planned runs counted across [M] complete groups. Each approach had up to 120 active minutes. Keep-going received up to ten follow-ups. Cook had a product checklist and access to a separate judge. Seven checks overlap with Cook's instructions. The table shows actual models, interventions, costs where measured, and missing evidence. These examples cannot tell us how often another user would get the same outcome.

Publish only reviewed copies. Remove credentials, private paths, identifiers, private instructions, hidden metadata and any material without redistribution rights. Check screenshots and transcripts manually. Verify that a cleaned project still represents the scored work. If it cannot be shared safely, retain it privately and list the omission. Link each published number to the owner's record. Publish the same fields for losses and wins.

## Deviations

Record the UTC time, affected IDs, what happened, evidence and effect on comparability. Keep the original record alongside any correction.
