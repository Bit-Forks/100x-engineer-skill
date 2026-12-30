# Open a full run

Check that the working directory is the exact project root selected by the owner. If Git is present, use the repository’s own root. A parent checkout or linked Git metadata requires the owner to select a suitable local checkout. Do not create a repository or move a project.

A full run can check coverage across the entire project. On the main branch or without a comparison base, that can include unchanged files. Get permission for this scope before starting. A narrow task can use an individual proof.

For a screen, including a mockup, confirm the owner has prepared the evidence key, the browser is ready and the owner can run the app on an approved local test port. Read `references/shots.md` first. Missing evidence leaves the run unfinished.

1. Restate the job as an action and an observable result. Identify the risky unknown and the tightest device, time or resource limit. Define which project files, tests and local app are in scope. Read `references/trust.md`.
2. Check for an existing run. `100x claude status` reads this folder only. If a run already exists, preserve it. Confirm whether the owner wants that work resumed before any mutation. Never reset an unrelated run for a new brief.
3. For an authorized new full run use `100x claude init --no-git`. It creates local state in `.100x/`. Check the result for earlier work. Use `100x claude log --start cart-totals` with a short, unique, non-sensitive run name once, at the beginning. Do this before captures, review or setting a clock. For a mockup, immediately after the start row set `100x claude run set mode mockup` and start the agreed clock, normally `100x claude clock set +15m`, before step 4. Never restart a clock to gain time.
4. Keep `.100x/STATE.md` current. It has one line each for Stage, Next and Open risks. Write the brief and plan using `references/prompt.md`. A requested mockup follows its short procedure. A requested Solo run starts in Solo and stays there.
5. Tell the owner what you will verify, what needs their permission and what will remain local. Record a choice only when the evidence or consequence matters. See `references/decisions.md`.

A small fix or feature can start directly with a proof. A read-only answer needs neither an initialized project nor a new run.
