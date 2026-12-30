# When comparison evidence is available

Until the operator has signed and cleared records, keep the `benchmark` marker hidden in the [README source](readme.spec.json). The [coupon receipt](../examples/fix-receipt.md) is a separate historical example.

The [method](../examples/benchmark-7-apps.md) covers three approaches, three excluded rehearsals and 18 planned scored sessions. The operator runs and grades every attempt. Keep the protocol and all operator tools away from builders.

## Prepare a kit

Review a clean committed checkout and its tested archive first. On a private POSIX machine run `node scripts/benchmark/kit.mjs <tested-archive.tgz> <new-private-directory-outside-Git>`. Keep the returned digest separately. Open `START-HERE.md` there and check the listed related examples manually. The generator and the kit have no client, upload or grading action. Verify the reset image, clean discovery, tools, quotas and timekeeping with the owner before scoring.

## Publish from a reviewed export

1. Have the operator verify every attempt, approve it with a date and clear a separate public description. The offline tool writes only reviewed fields into a new export. Withhold questionable material. Keep originals, raw recordings and machine information private.
2. Check the source commit, package digest, attempt links, missing cells, configuration mismatches and both primary denominators. Give losses the same space as wins. Use the first four groups for an interim summary only if all twelve cells qualify. Otherwise show individual observations until all six groups qualify.
3. Review the export's `docs/comparison.md`, `docs/examples/benchmark-7-apps/` and the frozen method. Include the first failure, main task, second task, checklist outcomes, time, interventions, cost coverage, deviations and limitations. Give every number a path to an approved record. Do not attribute an outcome to the judge.
4. Insert the approved compact `README-block.md` into the source block. Keep one direct link to the comparison. Update the claims corpus and locale keys. Run `node scripts/readme-build.mjs`, inspect `node scripts/readme-locales.mjs --source`, update the 19 sources and run `node scripts/readme-locales.mjs`. Verify links, counts, responsive rendering and the 600 KiB limit on all 20 pages before the owner publishes.
