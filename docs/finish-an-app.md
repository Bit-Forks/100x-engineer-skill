# Finish an app you already started

Pick an unfinished project you can open in Claude Code, Codex or another supported agent. Pick one person you’d like to use it. What should they be able to do while you’re out of the room?

Suppose it’s a barber who wants to stop taking bookings by phone. Your demo lets a customer pick the last haircut on Friday. It lets the next customer book it too. One finished product beats 100 demos if the barber can finally put the phone down.

## Choose how much to hand over

| Your situation | After setup, send one message |
|---|---|
| A customer can book an occupied slot | `/100x two customers can book the same slot with the same barber` |
| Customers need to move their appointments | `/100x let a customer reschedule without losing the original slot if the new one is taken` |
| The project is unfinished and you want your agent to work out the rest | Read [the limits](#before-a-long-run) first. Use Cook in the project folder |

The first request is a fix. The second adds a feature. They keep the job narrow. With the Claude marketplace plugin, send either request using `/100x-engineer:100x`. You can [try the proof workflow](examples/coupon/README.md) on a disposable cart first. Cook takes on the larger job of discovering missing requirements and building them. It can change several parts of the project.

## Before a long run

1. **Keep a way back** · Use a clean copy or branch with your work saved. Check how to start it. Use test data and remove access to production credentials, real customer accounts and paid services.
2. **Connect your coding agent**
   - **Standalone skills** · Follow the [pinned installation guide](install.md#install-a-pinned-release). Check that the CLI is on PATH and your agent can see the skills. Start a new session and send `/100x-setup` alone in Claude Code or `$100x-setup` in Codex. Confirm your saved choices and scope. Run `100x doctor` and check that your judge can sign in.
   - **Claude marketplace plugin** · Follow the [plugin installation and CLI-only setup](../plugins/100x/README.md#install). Start a new Claude Code session in the project and send `/100x-engineer:100x-setup` alone. Confirm the settings for this project.
3. **Choose what can go online** · The Claude plugin builds locally and leaves publishing to you. With standalone skills, signed-in hosting can publish a preview automatically. To keep previews off by default, run `100x config set deploy.preview off --global`. Check `100x config get deploy.preview` inside the project. If a local value overrides it, run `100x config set deploy.preview off --local` there and check again. Production needs explicit permission.
4. **Check the cost** · Cook can take hours and use a large share of your plan. With standalone skills, the default full preset asks for three judged passes on look and feel and up to five regular review rounds. Review can extend to 15 rounds in total. Check the actual settings before building. Stop if the scope, permissions or quota do not fit.
5. **Choose a limit** · Without a deadline Cook starts no clock. To set one, include it in your Cook message, for example `by 6am`. Review stops on readiness, three ship tests in a row without an improvement, the round limit or too little time left. A time limit cannot cap a bill. [Plans, reviews and limits](plans-and-setup.md)

With standalone skills and a deadline, a supported client can schedule a message to restart the work. [Check how to disable it and read the audit warning](readme/checks.md#what-the-badge-leaves-out) before leaving a timed run unattended.

## Give Cook the unfinished project

Open the project root and send the command alone. With the Claude marketplace plugin, use `/100x-engineer:100x-cook`. With the standalone skills in Claude Code, use

```text
/100x-cook
```

In Codex use

```text
$100x-cook
```

For other clients use the [invocation table](harnesses.md). With no new idea in the message, [Cook](../skills/100x-cook/SKILL.md) reads what is already there, keeps what works and lists the missing pieces. Look at the assumptions before the agent goes far. If it misunderstood who needs this product, interrupt and correct it.

To resume a 100x run that already has a checkpoint, use the continue skill in the same folder. In the Claude marketplace plugin, send `/100x-engineer:100x-continue` and confirm the next step it proposes. With the standalone skills, use your client’s invocation for `100x-continue`. [How to resume](using.md)

## Hand it to someone else

Cook tries a fresh copy using the README before asking for review. Read `.100x/REPORT.html` for what actually ran, what failed and any skipped review. A green check only covers the behavior it tested. For the barber, ask the following questions before sharing a link.

- Can a new customer make an appointment without your help?
- If two customers try for the same last slot, does just one get it? Can the other choose another time?
- After a cancellation, is the slot available again? Can anyone see another person’s details?
- What survives a restart? Which steps need an external service or your permission?

These questions describe a hypothetical product. They are here to help you choose checks for your own app. For the final handoff give someone the running, safe copy and a task. Watch where they get stuck without coaching. Take the first concrete failure back to `/100x` or `/100x-engineer:100x`, depending on your installation.

[Back to the README](../README.md#let-it-cook) · [What Cook looks for](../skills/100x/references/product.md) · [Review a failed run](../.github/ISSUE_TEMPLATE/failed-run.yml)
