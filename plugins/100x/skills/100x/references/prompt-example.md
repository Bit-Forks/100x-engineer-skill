# A worked plan

This fictional project already has a local expense table. The user wants a way to export precisely the rows they see.

## Brief

Let me export filtered expenses to a CSV and see how many rows I saved.

## Goal

Export exactly the visible expenses, in display order, so a person can compare the saved file with the table.

## Read first

- `src/filter.mjs` returns the visible rows in order.
- `fixtures/trips.json` has four synthetic expenses and a note spanning two lines.

## Rules

- Use the existing filter result as the only source of row order.
- Preserve integer cents and the original calendar date.
- Show a zero count and disable export for an empty result.

## Riskiest unknown

Will a note containing quotes, a comma and a line break survive a round trip? Parse the exported fixture independently and compare every field. If one changes, fix quoting before styling the button.

## Asks

- [ ] 1. Export only the two visible rows after filtering. Compare IDs and order on reimport.
- [ ] 2. Preserve amounts, dates and embedded punctuation. Compare all fields.
- [ ] 3. Report the exact saved count. Check zero, one and several matches with keyboard input.

## Scope

One local table and its CSV export on phone and laptop. No cloud synchronization.

## Test material

Use the four synthetic trips. Keep the input unchanged. The output is a disposable local test result.

## Do not

Never open a personal expense file or use a spreadsheet account.

## Assumptions

An empty filter result means there is no file to save.

## Must not break

The exported IDs and amounts must match the filtered rows. Kind is properties.

## Properties

- State holds rows, a filter and a display order.
- Changing the filter updates the visible IDs. Exporting leaves them unchanged.
- For every nonempty selection, parsing the CSV yields exactly the visible values in order.
- A completed save reports the number of data rows, excluding the header.

## Moment

After narrowing a month of travel to two trips, the person gets a file with those two trips and sees “2 expenses saved”.

## Judge focus

- What happens if a filter hides all four trips?
- Does the two-line note turn one expense into two?
