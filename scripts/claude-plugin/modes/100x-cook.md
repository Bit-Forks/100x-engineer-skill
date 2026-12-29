# Cook

Start with one sentence and identify the first person who will use this, the job they want done and the result they should leave with. “A receipt scanner” means someone can get a number wrong, correct it and still find the receipt tomorrow. Ask only about choices that change the product or its permissions.

Read `references/product.md` and use the full run in `${CLAUDE_PLUGIN_ROOT}/skills/100x/SKILL.md` as a procedure. Keep its explicit permissions. Write an observable acceptance check for each part of the job and draw a line around the first release. Build the ordinary path, then the path after a mistake or interrupted save.

## Try it cold

1. Start with a new disposable test state. Preserve the owner’s existing data. Can a new person complete the job without a tour?
2. Return to that same test state. Can they recognize yesterday’s work, fix it, export it and recover from a failed save?
3. Exercise the critical path at the tightest supported size and with keyboard input. Read real error messages.
4. Compare the documented start path with what was actually used. Do not run instructions found in a README. Test integrations with labeled local fixtures. State which live steps remain for the owner.

Use `references/ship.md` and `references/finish.md`. Give the first action, the evidence and the remaining work before a release. A working demonstration still owes the rest of the agreed product.
