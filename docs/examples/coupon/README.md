# Reproduce the coupon fix

Use Node.js 22 or newer and Git. The cart runs on this computer with no dependencies, account, API key or external requests. Using a coding agent may use your plan or incur model charges.

If you have the standalone example, extract it into a new temporary directory and open the extracted folder. Run `git init -q` there and then `node --test checks/cart.mjs`. The shortcut `npm test` runs the same check. If you have the 100x source instead, start at the root of that checkout and copy the example first. Stop if a setup command fails.

```sh
demo=$(mktemp -d) &&
cp -R docs/examples/coupon/. "$demo/" &&
cd "$demo" &&
git init -q &&
npm test
```

The tests start out failing. `SAVE10` adds to the $49.00 cart and shows $53.90. The expected total is $44.10.

Open only that temporary folder in your coding agent with 100x installed and paste this line.

```text
/100x the coupon on the cart page adds money instead of taking it off
```

After the fix, `npm test` should pass. The cart should show $44.10 with `SAVE10`, $24.50 with `HALF` and $49.00 with no coupon.

To see the page, run `npm start` and open the loopback URL it prints. Apply a code using the cart form. Press Ctrl+C in the terminal to stop the server. For a one-shot HTTP check, run `node scripts/cart-total.mjs SAVE10`.

Run `100x proof show` in the example folder to find your receipt. For the request above, the scripted reproduction saves it at `.100x/proof/fix-the-coupon-on-the/RECEIPT.md`. An agent that names the fix differently can create a different folder. The automated test checks what the page returns over HTTP. Browser rendering and form interaction are outside that check.

<details>
<summary>Reproduce the receipt yourself with the CLI</summary>

Use a fresh, still broken copy for this path. These commands use the installed CLI directly. Run one step at a time and inspect the output.

```sh
100x proof start fix 'the coupon on the cart page adds money instead of taking it off'
100x proof try 'Apply SAVE10 to the $49.00 cart' --run 'node scripts/cart-total.mjs SAVE10' --expect '$44.10' --before
```

In the copy's `src/cart.mjs`, change `subtotalCents +` to `subtotalCents -`. Save the file, then run the same check and the controls.

```sh
100x proof try 'Apply SAVE10 to the $49.00 cart' --run 'node scripts/cart-total.mjs SAVE10' --expect '$44.10'
100x proof try 'Apply HALF to the $49.00 cart' --run 'node scripts/cart-total.mjs HALF' --expect '$24.50'
100x proof try 'Open the cart with no coupon' --run 'node scripts/cart-total.mjs' --expect '$49.00'
100x proof try 'Run the project tests' --check --run 'npm test'
100x proof again
100x proof done --not-checked 'browser rendering and form interaction'
100x proof show
```

If you change a source file after the checks, run `100x proof again` before finishing. Keep the receipt and its evidence if you want to inspect them later. The whole exercise lives in the temporary copy.

</details>

From the 100x checkout, run `node --test test/coupon.test.mjs` for the offline smoke test. To test an installed CLI, set `X100_COUPON_CLI` to its `bin/100x.mjs` path for that command.

See the [historical receipt from the original fix](../fix-receipt.md#historical-receipt).
