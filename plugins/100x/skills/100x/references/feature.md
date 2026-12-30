# Add one feature to an existing product

Start with the exact change in behavior. Find the shortest path a real user will take and the nearest existing path that must keep working. Read the relevant code and tests. Agree on any change to stored data or access before making it.

1. Start a small proof with `100x claude proof start feature "Export visible expenses to CSV"`, using the actual request. Keep the proof ID. Use `--id <id>` with that same ID on each try, review, done and show command if more than one proof exists. This is separate from a full run.
2. Build the first usable path in the existing style. Include the empty and error states that the request entails. An interrupted write should leave the old data intact.
3. Exercise the result with a realistic local fixture. Read `references/trust.md` and get permission for the specific entry and arguments first. For example, an approved local export check could use `100x claude proof try "Export only the two filtered expenses" --argv '["node","checks/export.mjs","trips"]' --expect "matched IDs 7,9 in order with date, amount and memo"`. Inspect the check first. It must compare the exact expected rows, fields and order and exit unsuccessfully on any mismatch. The receipt omits raw output.
4. Try a difficult input and a neighboring path. Mark general regression tests `--check`. For a visual interaction, follow `references/shots.md` and record a real project PNG with `--shot`. Revisit affected properties in `references/properties.md`.
5. Check what changed, then take a second look from the user’s perspective. Recheck all affected tries after further edits. A separate review needs the owner’s explicit request in this chat and host permission as described in `references/apps.md`.

For an authorized second look, use `100x claude proof review --native`. Check the prepared material locally. Give the read-only Claude reviewer only the approved evidence, record the returned result in the location the CLI names and use `100x claude proof done --native --not-checked "Large exports"` with the actual limits. If no separate review took place, say so explicitly, for example `100x claude proof done --no-review "No separate review requested" --not-checked "Large exports"`.

Read `100x claude proof show` and give the shortest way to try the feature, evidence for what worked, the second-look status and the remaining gap. An incomplete proof stays open.
