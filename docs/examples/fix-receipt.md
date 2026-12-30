# A real receipt from a fix

Back to the [README](../../README.md).

You can [try the coupon fix on a fresh copy](coupon/README.md) with the current proof CLI. The receipt below is from the original run.

## Historical receipt

**[Compare the cart before and after the fix](../journeys.md#compare-two-runs)** on phone and desktop. Those pictures come from a fresh run of the same exercise. The original receipt follows below.

We planted a coupon bug in a tiny shop. Applying `SAVE10` to a $49.00 cart raised the total to $53.90. It should have lowered the total to $44.10. A fresh agent got this request.

```text
/100x the coupon on the cart page adds money instead of taking it off
```

The bug was one sign. This is the fix the agent made in `src/cart.mjs`:

```diff
-  return Math.round(sum + (sum * percent) / 100);
+  return Math.round(sum - (sum * percent) / 100);
```

This is the receipt `100x proof done` wrote, as it was saved. `100x` ran every command in it. The run was a test of the instructions, and it is one run on one small project, so it shows what a receipt looks like and not how often a fix works. After it we made the guide for fixes shorter: a fix like this one no longer adds files under `verify/`.

---

**Fixed, and here is the proof**

**Asked:** the coupon on the cart page adds money instead of taking it off

| Tried | Before | After |
|---|---|---|
| open /cart, apply SAVE10, read the total (subtotal is $49.00, so 10% off is $44.10) | the output lacks "$44.10", `id="total">$53.90` | works, `id="total">$44.10` |
| open /cart, apply HALF, read the total (50% off $49.00 is $24.50) | not tried | works, `id="total">$24.50` |
| open /cart with no coupon, the total stays $49.00 | not tried | works, `id="total">$49.00` |

**The project's own checks:** `npm test` passes

**Changed:** 6 files, `src/cart.mjs`, `test/cart.test.mjs`, `verify/history.tsv`, `verify/ledger.tsv`, `verify/mutation/coupon-total.txt`, `verify/red/coupon-total.txt`

**Not checked:** a real browser: the cart page was requested with curl

100x ran each command and recorded the result.

## The commands

- open /cart, apply SAVE10, read the total (subtotal is $49.00, so 10% off is $44.10)

      PORT=$(100x port); export PORT; node src/server.mjs & S=$!; curl -s --retry 30 --retry-connrefused --retry-delay 1 "http://localhost:$PORT/cart?coupon=SAVE10" | grep -o 'id="total">[^<]*'; kill $S

- open /cart, apply HALF, read the total (50% off $49.00 is $24.50)

      PORT=$(100x port); export PORT; node src/server.mjs & S=$!; curl -s --retry 30 --retry-connrefused --retry-delay 1 "http://localhost:$PORT/cart?coupon=HALF" | grep -o 'id="total">[^<]*'; kill $S

- open /cart with no coupon, the total stays $49.00

      PORT=$(100x port); export PORT; node src/server.mjs & S=$!; curl -s --retry 30 --retry-connrefused --retry-delay 1 "http://localhost:$PORT/cart?" | grep -o 'id="total">[^<]*'; kill $S
