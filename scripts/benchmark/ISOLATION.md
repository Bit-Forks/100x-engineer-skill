# Clean machine checklist

Use one disposable VM or a dedicated resettable machine. The operator stays on a separate machine or host. The scripts do not create an image or prove isolation. A new home variable or an empty directory on a working desktop is insufficient. Verify the following in person before every start.

## Golden image

- Create an unprivileged user on a fresh machine with no host shares, sibling projects, cloud sync, clipboard history, forwarded sockets, SSH agent, connected drives, browser profile or deployment login. Lock down access to host and private addresses. No personal data or production credentials. Block unapproved services. Decide in advance which model, dependency and browser endpoints are allowed. Keep that list and the permission policy identical.
- Pin and record the actual client, builder, effort, plan, limits, Git, Node, package manager, baseline compilers, browser, language and time zone. Disable automatic substitutions, memory and unrelated plugins, helpers, hooks, instructions, extra skills, integrations and MCP servers. Check system policy and client settings, including any inherited settings outside the home folder. Verify equivalent dependency and browser access in every arm. Use UTC for the test browser. Record both viewports.
- Use only the dedicated isolated model login. Avoid stored secrets in environment variables or dotfiles. Prepare login separately if it cannot be reset. Recheck account, remaining allowance and stop threshold. Never enter payment details for this study. Verify the stop action can freeze every guest process, including children. Practice a timed stop on a disposable empty project only.
- Create an empty, neutral project in a neutral parent. From the guest user account run the commands below once per restore. The same paths, identity and tool access apply in all arms. Snapshot a clean baseline before installing any treatment. Confirm the snapshot has no command, global package, source, plugin, instructions, client project history, cached download or state for 100x.

```sh
mkdir "$HOME/work" && cd "$HOME/work" &&
git init -q &&
git config --local user.name 'Example Operator' &&
git config --local user.email operator@example.invalid
```

## Preflight after every reset

Pass only the standalone `tools/environment.mjs` on detachable read-only media before the client can see it. Use a neutral path, for example `/media/check`. No protocol, score sheet, fixtures, private notes or other kit files may reach the builder. Run `node /media/check/environment.mjs base "$HOME/work"`. Stop on any issue. Remove the media and confirm that it is inaccessible. Save the sanitized output and your manual observations outside the guest. The script inspects a limited set of locations and never runs client tools. It cannot certify login, permissions, background services, all caches or the absence of other mounts.

For P and K leave the guest clean. Check command lookup, executable directories, ancestor folders, global packages, caches, personal and managed instructions, plugins, available skills and tools in the actual client. Do not mount a volume containing the package. Check for any unrelated history or integration. Do not send a discovery prompt in a run.

## C only

Before launching the builder, attach separate read-only media with just `environment.mjs`, `package-files.json`, `@@NAME@@` and `@@NAME@@.sha256` from this kit. Use a new prefix. At each line check for success and stop at any discrepancy. Verify the digest against the independent value in [Start here](START-HERE.md). The example assumes `shasum` and the POSIX npm layout. Use `sha256sum -c` in place of `shasum -a 256 -c` if needed.

```sh
cd /media/check
shasum -a 256 -c @@NAME@@.sha256
export PATH="$HOME/runtime/bin:$HOME/.local/bin:$PATH"
npm install --global --prefix "$HOME/runtime" --ignore-scripts --offline --no-audit --no-fund "./@@NAME@@"
cd "$HOME"
command -v 100x
100x version
100x install --also claude --dry-run
100x install --also claude
100x config set deploy.preview off --global
```

Expect version `@@VERSION@@`. Check the router, setup and Cook in the direct skills folder and verify that the effective PATH belongs to that prefix. Detach the media. Use a fresh client outside the project. Send `/100x-setup` alone, giving the same predeclared five answers. Choose the distinct available judge through the client. Save globally. Check saved roles, effort and fallback. An available command alone cannot confirm a working judge. Close setup. Check that it left no memory, unrelated instructions, project files or deployment permissions.

```sh
cd "$HOME/work"
100x config validate
100x config print
100x doctor --json
```

Review locally. Keep only the relevant sanitized fields. With the client closed, briefly reattach the limited check media and run `node /media/check/environment.mjs installed "$HOME/work" "$HOME/runtime" /media/check/package-files.json`. Detach it. Confirm the browser and dependency access match the other arms. Open a new client session in the project. Confirm direct skill discovery, the builder and effort before the first message. Record effective project settings after modifiers, requested and actual judge, rounds, any fallback and the product verdict independently.

## Operator boundary

Start each arm with a new restored guest, a fresh session and a new test profile. Keep the operator clock and evidence offline and outside every guest. At an answer boundary or stop, quiesce the guest and use a consistent, read-only view of its disk from the host or a dedicated extraction machine. Do not expose host paths back into the guest. If a VM cannot provide this, use an offline clone of the stopped disk. Preserve Git metadata for the private capture. Do not follow project links or execute scripts on the host.

Before submission, check quota and safety again. Verify the model, settings, allowed actions, expected client files and lack of contamination yourself. Record the observation, image identifier and outcome in the private evidence directory. Resolve any ambiguity before sending the first message. If a forced change prevents restoration, halt the series. Use a new series and a separate table for a changed setup.
