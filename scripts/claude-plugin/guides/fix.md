# Fix the bug the owner sees

State the action, the wrong result and the expected result in the owner’s terms. Look for an existing proof of the same task before opening a new one. Use the smallest repeatable case that exercises the real behavior. Preserve the owner’s existing changes.

## Before editing

Read `references/trust.md`. Inspect the intended Node entry, imports and effects. Get approval for the exact check and its repetitions. With an approved local cart example, the reproduction could look like this.

1. `100x claude proof start fix "Coupon adds money to the cart"`
2. `100x claude proof try "Apply SAVE10 to the cart" --argv '["node","scripts/cart-total.mjs","SAVE10"]' --expect '$44.10' --before --expect-before '$53.90'`

Use `--expect-before` when the exact old result is known from the reported case. The CLI checks the old output without storing it. A failure to start or a missing prerequisite cannot demonstrate the bug. Show that the wrong outcome is the one the owner described. If you cannot reproduce it, explain what you tried and the missing condition. Never introduce a defect or discard existing work to manufacture a before-case.

## Fix and repeat

Trace the incorrect result to the first incorrect decision. Change that code. Keep the inputs, expected answer and reproduction identical. Drop only the before flags. With multiple proofs use the same `--id <id>` for every operation after start.

1. `100x claude proof try "Apply SAVE10 to the cart" --argv '["node","scripts/cart-total.mjs","SAVE10"]' --expect '$44.10'`
2. `100x claude proof try "Apply HALF to the cart" --argv '["node","scripts/cart-total.mjs","HALF"]' --expect '$24.50'`
3. `100x claude proof try "Open the cart without a coupon" --argv '["node","scripts/cart-total.mjs"]' --expect '$49.00'`
4. `100x claude proof try "Run the cart tests" --check --argv '["node","--test","checks/cart.mjs"]'`

Test the closest adjacent case and the project regression that would catch a recurrence. Choose expectations independently of the current output. A project test marked `--check` supplements a real use. For a visual bug, follow `references/shots.md` and supply `--shot` with separate project PNGs on the two tries. Use the same description, viewport, input and state, adding `--before` only to the first. Inspect both pictures.

## Leave a receipt

If files changed since a try, inspect what changed and explicitly repeat each affected check within the approved scope. For rules already tracked in the project, see `references/properties.md`. Never run a command stored in project state.

Use `100x claude proof done --not-checked "Browser layout and form interaction"` with the real gap. Check `100x claude proof show`. Give the observed before and after, the check count and the path printed for the receipt in `.100x/claude-proof/`. Say when Git comparison or a second look was unavailable.
