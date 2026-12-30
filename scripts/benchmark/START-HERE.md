# Start here · private operator copy

**You run, test and score every session, including rehearsals and replacements.** Never give a builder access to this directory. Only the exact message on the current card and the allowed replies go to the client. Nothing here opens an app, logs in, scores work or submits data.

## First booking rehearsal

1. On a private POSIX machine with Node 22+ open a terminal in this directory. Run `node tools/operator.mjs verify` and save the kit digest separately. Keep the whole directory outside Git, shared mounts, sync folders and the builder. [Check isolation and quota](ISOLATION.md) before any message.
2. Read [recording instructions](RECORDING.md). Run `node tools/operator.mjs prepare 00-P-1` once. It creates `records/00-P-1.json` and `evidence/00-P-1/` without overwriting anything. Confirm your external clock and stop mechanism work before starting.
3. Open [01 · booking · plain](cards/01-00-P.md). Start the clock at submission. Stop and snapshot the work before inspecting it. Open the separate [rehearsal test](owner-tests/00.md) yourself. Record what you observe. Leave grades empty.
4. Sign and approve the rehearsal. Use [the ordered index](ORDER.md) for the next two. Restore the image every time. Confirm you can see the expected tools, collect costs, observe failures and stop safely. Resolve problems before scoring.
5. Complete `freeze-form.json` using the running versions, limits, answers and settings you verified. Keep the prefilled identity, fixtures and order. Give a unique neutral series ID, operator and UTC freeze time. Set `owner.approved` to true and enter your explicit UTC approval date. Run `node tools/operator.mjs freeze` and save the printed digest externally. A local freeze has no public timestamp.
6. Continue in order, one session at a time. Use `node tools/operator.mjs status` for the record inventory. Approve an attempt before preparing the next. If blocked see [incidents](RECORDING.md#incidents). Use [results instructions](RESULTS.md) for a private summary or a separately cleared export.

The ceiling for the 21 scheduled sessions is 42 active hours. Allow roughly six more owner-hours for 18 sets of checks at 20 minutes each. Replace this estimate after the pilot. Setup, pauses and any permitted replacements take additional time. Check available quota before every run. Do not spend or upgrade to continue.

## Tested local candidate

| Field | Frozen input |
|---|---|
| Archive | [@@NAME@@](release/@@NAME@@) |
| Version | @@VERSION@@ |
| SHA-256 | `@@SHA@@` |
| Source commit | `@@REVISION@@` |
| Method SHA-256 | `@@PROTOCOL@@` |

[Full method and exceptions](method.md) · [File manifest](release/package-files.json) · [Example overlap audit](release/overlap.json) · [Fixture list](fixtures/index.json)

Keep this exact package throughout. No public release or registry identity is implied. During scoring, leave updated tools or new builds for a new series. Read-only permissions deter mistakes. Keep an encrypted, disconnected backup and a separate note of approval and freeze digests.
