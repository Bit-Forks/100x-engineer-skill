# Check a browser journey

Applying `SAVE10` raises the example cart from $49.00 to $53.90. A browser journey catches that bug by entering the coupon, tapping **Apply coupon**, and checking for $44.10 on screen.

## Try the coupon fix

Use Node.js 22 or later and a checkout that includes this guide. If you have the standalone `100x` CLI, check `100x help shots` for `--journey`.

**No CLI yet, or missing that option?** Run `node bin/100x.mjs help shots` at the checkout root. Use `node bin/100x.mjs` in place of `100x` throughout this guide.

If you need to install Playwright or Chromium, run `100x browsers` once. Start a temporary copy of the cart from the checkout root.

```sh
demo=$(mktemp -d) &&
cp -R docs/examples/coupon/. "$demo/" &&
cd "$demo" &&
pwd &&
npm start
```

Leave that terminal running. In a second terminal at the checkout root, run this, then paste the cart URL printed by `npm start` and press Enter. Keep the second terminal open for both captures.

```sh
review=$(mktemp -d) &&
read -r cart_url &&
100x shots "$cart_url" --journey docs/examples/coupon-journey.json --out "$review/before"
```

Open the printed `journey.html` path. On the broken cart, expect 2 of 10 checks to pass. The starting total passes at both sizes. The `SAVE10` check fails with $53.90 on screen, so reload, `HALF`, and coupon removal show **Not reached**.

In the first terminal, stop the server with Ctrl+C. In the copy's `src/cart.mjs`, change `subtotalCents +` to `subtotalCents -`. Restart with `npm start`. In the second terminal, run the next command and paste the new URL.

```sh
read -r cart_url &&
100x shots "$cart_url" --journey docs/examples/coupon-journey.json --out "$review/after"
```

Expect 10 of 10 checks to pass. The cart shows $44.10 after applying `SAVE10` and reloading, $24.50 with `HALF`, and $49.00 after clearing the coupon. Keep the server running for [Write a journey](#write-a-journey). Otherwise you can stop it with Ctrl+C. [Coupon journey JSON](examples/coupon-journey.json) · [Cart exercise](examples/coupon/README.md)

## Compare two runs

**[Download the coupon comparison](examples/100x-coupon-browser.zip?raw=1)** · 351 KiB · [SHA‑256](examples/100x-coupon-browser.zip.sha256)

Extract the ZIP and open `comparison.html` in a browser. Tap either picture to enlarge it. The page has both runs and works offline.

<picture>
  <source media="(max-width: 640px)" srcset="examples/coupon-phone.png">
  <img src="examples/coupon-wide.png" width="940" alt="The same checkout on a phone. Applying SAVE10 raised the total to $53.90 before the fix and lowered it to $44.10 after the fix.">
</picture>

To compare your own two runs from the exercise, use the second terminal.

```sh
100x shots --compare "$review/before" "$review/after" --out "$review/difference"
```

Open `comparison.html` in the new folder. The two pictures of the same phone show why the customer complained. Applying a discount raised the total. The second version brings it down to $44.10.

Two checks went from failing to passing, one per screen size. The starting totals passed both times. Six checks ran only on the second attempt. We learned that reloading worked. We never established whether it was broken before.

Use the original folders in time order. Both runs need the same journey, including labels, selectors and expected values. Screen sizes, pixel ratios, touch input, audio and full-page settings must match too. The address can change while you restart a server. The report tells you if it did and leaves both addresses out.

Comparison reads `matrix.json`, `matrix.json.seal` and `journey.html` in each folder. It checks the local seal and the recorded hashes of the report and its previews. Keep the folders intact. Use the same 100x home that took the pictures. For captures made before `--compare` was available, take a fresh pair. No browser or connection is needed to compare them.

If the later run missed a check or found a broken page, the comparison still opens and the command exits 1. With `--json`, `changes` counts recoveries, regressions, checks reached on only one run and checks with the same status. Review the pictures even when statuses match. A comparison cannot establish why a change happened or satisfy a review or finish requirement.

Each size stops at its first missed step. If a check fails or shows **Not reached**, start with the first missed step at that size. Compare its picture with the expected result or check that the selector finds one usable control. Open the local `matrix.md` for step details and browser errors. Fix the app or the selector and rerun.

## Write a journey

Start with one outcome. Save this as `"$review/journey.json"` and run `100x shots "$cart_url" --journey "$review/journey.json"` in the second terminal while the fixed cart is running. Look for two passing checks and leave the server running for the larger-text check below.

```json
{
  "title": "Apply a checkout coupon",
  "steps": [
    { "fill": ["#coupon", "SAVE10"] },
    { "tap": "button" },
    { "expect": { "label": "The total is $44.10", "selector": "#total", "text": "$44.10" } }
  ]
}
```

Use one action per step. Aim each selector at one element across the chosen screen sizes.

| Step | What it does |
| --- | --- |
| `click`, `tap`, `dblclick`, `hover` | Take a selector. `tap` clicks on sizes with mouse input |
| `waitFor` | Waits up to 10 seconds for a selector to become visible. Put it first to delay the opening picture |
| `press` | Sends a key such as `Enter` to the page's current focus |
| `fill` | Sets a field with `[selector, value]`. Use a string value, including `""` to clear |
| `select` | Chooses a native select option with `[selector, value]`, using the option's string value |
| `reload` | Use `true` to reload in the same browser session |
| `expect` | Checks one visible element using a `label`, `selector`, and one expectation |
| `download` | Uses the selected control and checks the file Chromium receives |
| `restore` | Opens a file chooser and returns the last checked JSON download to the same local app |

For a slow step such as encoding a movie, wait for the download button. `{"waitFor":{"selector":"#save-movie","timeoutMs":45000}}` lets this step take up to 45 seconds. It proceeds as soon as the button appears. Use a whole number from 1 to 60000 milliseconds. The time limit for the full run at that screen size still applies.

For `expect`, use one of `text`, `value`, `checked`, or `visible`. `text` matches the entire displayed text with case preserved and whitespace collapsed. `value` matches an exact string, `checked` takes `true` or `false`, and `visible` takes `true`. Chromium scrolls the element into view. A visible check can pass for a partially clipped or disabled control.

Check a lasting result, like the new order in a list. A brief “Saved” message can disappear while the page settles. After taking the picture, 100x checks the same expectation once more without scrolling. If it no longer matches, the check fails. Add `reload` and another check to see whether a change survives a fresh visit.

A journey file can be up to 128 KiB. Use 1 to 64 steps and finish with an `expect` or `download` check. Give each of the up to 12 checks a unique label. The title and each label take 1 to 160 characters.

The defaults are 390 × 844 at 3× and 1440 × 900 at 1×. Choose either `--viewports 390x844@3,1440x900` or a preset such as `--matrix phone`. Give each custom size and pixel ratio combination once, using positive numbers. Use a regular screenshot run for rotation or for `--steps`, `--init-script`, `--wait`, `--label`, and `--no-checks`.

Use `--out` with a new folder path or let the CLI create a folder under `.100x/journeys/` in an initialized project. Outside a project it uses the system temporary directory.

## Check a download

```json
{
  "download": {
    "label": "The exported image opens at 1080 by 1350",
    "selector": "#export",
    "extension": "png",
    "minBytes": 1024,
    "open": { "width": 1080, "height": 1350 }
  }
}
```

Use one suffix or up to four distinct suffixes for `extension`, such as `["mp4", "webm"]`. Use 1 to 12 lowercase letters or digits without dots. The filename match ignores case. `minBytes` takes a positive integer and defaults to 1. The runner also checks the header for PNG, JPG, JPEG, PDF, TTF, WOFF, WOFF2, WebM, and MP4.

Use a download link or a control that starts the download during its click handler. If Chromium cannot tie the file to that activation, the check reports that it could not confirm the source.

`"open": true` parses UTF-8 JSON or uses offline Chromium to decode PNG, JPG, JPEG, MP4, WebM, TTF, WOFF, and WOFF2. For images and videos, set positive integer `width` and `height` in `open` to require exact pixel dimensions. Videos must decode a frame after seeking and can check `durationMs` within 50 ms. The opening limit is 32 MiB. The runner deletes the temporary file after checking it. Inspect the content separately when it matters.

## Check that a backup works

Export a plan. Move the sofa until it blocks a door. Restore the backup and look for the exact saved position. If you skip the move, an app that ignores the file can look as if it imported the plan.

For this example, the export uses `"extension": "json"` and `"open": true`. Once the warning appears, the next steps open the menu, choose the backup and check the door again.

```json
[
  { "tap": "#plan-menu-button" },
  { "restore": "#plan-menu [data-action='import']" },
  { "expect": {
    "label": "Importing the backup clears the door again",
    "selector": "#fit-bar .fit-banner strong",
    "text": "All 6 pieces fit"
  } }
]
```

Use a visible control that opens a file chooser on the main page. The runner sends the original bytes once as `backup.json`. It accepts no file path. Follow `restore` with an `expect` before another download. The example also waits for the save, reloads and reads the sofa position from the inspector.

Use a local file or a loopback URL without credentials. A local file must keep the same path. A web app must keep the same origin, including the port. The backup must come from that app, such as a browser-created blob or a same-origin download. Read the recipe and use a test app you trust. Once it receives the file, the app controls how it uses the data.

## Read and share the result

The runner checks the task you wrote in headless Chromium and looks for overflow, clipping, browser errors, and other problems at captured states. Any missed check or broken finding gives exit code 1. A caution can appear on a passing run. Check other browsers and devices separately.

Use a test app and sample data. Each size starts with fresh browser storage. Its actions can still submit forms and change server-side data.

`journey.html` opens offline with your title, check labels, results, and embedded screenshots. Check the title, labels, and pictures for sensitive data before sharing. Keep the JSON recipe and the rest of the run private. The matrix and `texts.txt` can contain URLs, errors, and page text. If the 24 MiB picture limit omits a preview, open the original PNG in the run folder.

## Check larger text separately

```sh
100x shots "$cart_url" --viewports 390x844@3,1440x900 --large-text --fail-on-broken
```

This standalone option doubles the computed root font size and takes an extra picture at each size, after regular `--steps` and before rotation. Fixed pixel font sizes stay fixed. Inspect the `large-text` picture and `matrix.md` for clipping and overflow. Stop the cart server with Ctrl+C in the first terminal when you finish. Test browser zoom, system text settings, and assistive technology separately.

## Review and finish a run

Take regular `100x shots` captures for polish passes and the final resolution matrix. The review brief and `100x finish` look for those captures. Use `journey.html` to show how the task behaved at the sizes you ran. [Before review](cli.md#before-review)
