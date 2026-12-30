# Security audits

The Security badge says passed only when both Trust Hub and Socket pass the skill. It turns red when Trust Hub fails the skill, and amber when either one warns or is still pending. Socket gives the badge only a count of alerts, so any Socket alert shows as amber and a Socket failure can only be seen on its own page. A dash means a result could not be read.

| Report | What it covers |
| --- | --- |
| [Gen Agent Trust Hub](https://www.skills.sh/deadinternetstudios/100x-engineer-skill/100x/security/agent-trust-hub) | Skill audit |
| [Socket Security](https://www.skills.sh/deadinternetstudios/100x-engineer-skill/100x/security/socket) | Skill audit |

## What the badge leaves out

The two reports above cover the main `100x` skill. Other skills have their own results. On 26 December 2026, the [Snyk report for Cook](https://www.skills.sh/deadinternetstudios/100x-engineer-skill/100x-cook/security/snyk) listed W013 as Medium. It flagged changes to local settings and a scheduled message that can restart work.

A timed run can ask a supported client to schedule that message. To disable new ones by default, use `100x config set watchdog.mode off --global`. Check `100x config get watchdog.mode` in the project for an override. Remove any existing scheduled message in the client. [What runs on your machine](../../SECURITY.md#what-the-tool-does-on-your-machine)

## Other reports

These reports do not affect the Security badge.

| Report | What it covers |
| --- | --- |
| [GitHub Actions](https://github.com/DeadInternetStudios/100x-engineer-skill/actions/workflows/ci.yml) | Tests on the main branch |
| [SonarCloud](https://sonarcloud.io/summary/new_code?id=DeadInternetStudios_100x-engineer-skill) | Code quality gate |
| [OpenSSF Best Practices](https://www.bestpractices.dev/projects/17870) | Project practices |

The [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/DeadInternetStudios/100x-engineer-skill) is a separate rating. The [CodeRabbit review count](https://coderabbit.ai) measures activity. Neither affects the number of checks that passed.

[Back to the README](../../README.md)

## Header buttons

The build and sponsor buttons use these images. The build button links to the repository checks. The sponsor button opens GitHub Sponsors.

| Button | Large | Small |
| --- | --- | --- |
| Build | [Build](https://deadinternet.com/badges/100x-engineer-skill/build.svg?row=lg&v=2) | [Build](https://deadinternet.com/badges/100x-engineer-skill/build.svg?row=sm) |
| Sponsor | [Sponsor](https://deadinternet.com/badges/100x-engineer-skill/sponsor.svg?row=lg&v=2) | [Sponsor](https://deadinternet.com/badges/100x-engineer-skill/sponsor.svg?row=sm) |
