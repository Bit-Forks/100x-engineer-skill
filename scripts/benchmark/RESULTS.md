# From approvals to reviewed copies

Run `node tools/operator.mjs status` for an inventory. It reads only verified approvals. Do not infer missing grades, fill missing costs with zeros or use product verdicts as observations. Bring inconsistencies back to the operator.

The generator always includes a status for all 18 planned cells. Rehearsals stay excluded. One mismatched builder, effort, client, image or frozen configuration removes the group from same-configuration totals. Keep the attempt visible. Use the first four groups in order for an interim headline only if all twelve cells qualify. Otherwise report individual observations until the full series qualifies. Display the first failure, C1 and C8 separately, then the remaining checks, time, interruptions and costs. Preserve losses and successes equally. Costs require equivalent measured coverage.

## Public fields

In the draft's `publication` section write only short, reviewed text. Fill `publicFirstFailure`, `publicStop`, `publicObservations` keyed by check and every `publicDeviations` entry. Describe omissions in `exclusions`. These are separate from the private observations. If willing to release the listed fields, set `approvedForSummary` true before approval. To clear a previously private record later, use `node tools/operator.mjs clearance <id>`. Review `clearances/<id>.json`, fill its publication fields, sign and date it, then use `node tools/operator.mjs clear <id>`. The original approval remains unchanged.

The allowlist includes attempt ID, disposition, approval date and manifest digest, actual model labels and efforts, rounds, interventions, timing, numeric usage and cost with coverage, grades and approved summaries. Only use safe public labels. Links, machine inventory, notes, client output, raw files, transcripts and media do not belong in free text. Text screening cannot replace human review. Keep any uncertain record private and withhold the export until resolved.

Run `node tools/operator.mjs export review-01` only after approval. Each export needs a new simple name. Inspect `exports/review-01/docs/comparison.md`, the method, individual attempts and `README-block.md`. Review all links, numbers, denominators, mismatches, cost coverage, omissions and the exact package identity. Keep release, registry and local builds distinct. A public freeze requires a dated public record.

No raw evidence is automatically exported. For any proposed additional file, keep a separate allowlist of public filenames, hashes and rights. Inspect content and metadata for identifiers, paths, credentials, private instructions and third-party material. Omit history, machine configuration, dependencies and unsafe material. Record why material is withheld. The operator must confirm any cleaned runnable copy still represents the scored work. Never publish from the evidence directory. Only the owner can release a reviewed copy.
