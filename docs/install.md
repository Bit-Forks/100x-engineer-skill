# Install, in full

The short version is in the [README](../README.md#install). To install one file with a checksum you can read first, go to [Install a pinned release](#install-a-pinned-release). This page has every option and every file the installer touches.

100x is two parts. The skills are folders an agent reads. They call one command line tool, `100x`, for what a prompt cannot do: the clock, the screenshots, the judge, the checks and the report. Both parts are in this repo. You need Node 22 or newer. For standalone use, Playwright is found in the project or in `~/.100x`. If neither has it, `100x browsers` installs it into `~/.100x`.

Install from a clone or from a pinned release. If you already manage the skills with skills.sh, install the CLI and keep your copies.

**Using DeepSeek Harness?** Install 100x as a DSH bundle. DSH loads adapted copies of all 14 skills and puts its own `100x` command on the PATH for its tools. [Install the DSH bundle](dsh.md)

### From a clone

Clone or download this repo and `cd` into it. These commands preview and install the shared skills.

```bash
./scripts/install.sh --dry-run   # preview
./scripts/install.sh
```

The installer makes symlinks, a few small files and the folders for them.

- `~/.100x/` with the CLI link in `bin/`, `repo` (where this checkout lives), `config.json`, `profile.md` and a record of what it made (`install.json`).
- `~/.local/bin/100x`, so `100x` works in any shell that has that folder on its PATH.
- One link for each skill in `~/.agents/skills`, including `100x` and its modes `100x-cook`, `100x-mockup`, `100x-wrapup`, `100x-overnight`, `100x-report`, `100x-setup`, `100x-continue`, `100x-judge`, `100x-grind`, `100x-solo`, `100x-status`, `100x-adhd` and `100x-bakeoff`. 23 apps read that folder. The other 49 need an app-specific link or a project copy. The compatibility table lists the folders and invocation for each app. [Supported harnesses](harnesses.md)
- One more link, for the helper skill `unslop-text`. It points at the pinned copy in `vendor/`, and the run uses it as `100x text`. A link you made to your own copy is kept unless you pass `--force`. Pass `--unslop-text <dir>` to link a checkout, or `--no-unslop` to skip it. An older install that linked `unslop-design` loses that link the next time you run the installer, and gets back the one you had made before.

For a direct Claude Code install, run `./scripts/install.sh --also claude --dry-run` and then `./scripts/install.sh --also claude`. This also links the skills into `~/.claude/skills`. Add any other app by ID, such as `--also claude,devin`. Use `--also-dir <folder>` for a custom skills folder. Use `100x install --project` to copy skills into a checkout's `.agents/skills`. Add `--project-apps claude` to copy into the checkout's `.claude/skills` as well.

`--also all` discovers existing known app folders that need their own links. That can change several folders in one run. Preview with `--dry-run` before using it. Name your app explicitly if you want its skill links to be required for the install to succeed, including when you only have its executable on PATH.

The same checkout can be installed again. The installer reports `unchanged` for entries that already match. Use `--dry-run` to see exact destinations and conflicts before retrying. Review the paths before using `--force` to replace an eligible symlink. An install leaves existing skill files and folders intact.

### Install a pinned release

Each release has one file, `100x-engineer-skill-<version>.tgz`. The commands below verify SHA-256 and install only on a match. Stop if any command fails. Use a new empty directory for the download. No clone is needed.

- Version: `0.2.1`
- SHA-256: `04a3de2e358d80e32d4df63188458c1978be6d96915ad04b7a827ba4647158f9`

**Using the Claude marketplace plugin?** Skip the standalone commands below. [Use the CLI-only steps](#cli-only-for-the-claude-marketplace). Check that the release above matches the plugin before you download anything. If it differs, wait for a matching verified release.

**Installing the full standalone skills?** These commands link the shared skills and select Claude Code.

On macOS and Linux:

```bash
curl -fsSLO https://github.com/DeadInternetStudios/100x-engineer-skill/releases/download/v0.2.1/100x-engineer-skill-0.2.1.tgz &&
echo "04a3de2e358d80e32d4df63188458c1978be6d96915ad04b7a827ba4647158f9  100x-engineer-skill-0.2.1.tgz" | shasum -a 256 -c - &&
npm install -g --ignore-scripts ./100x-engineer-skill-0.2.1.tgz &&
x100_npm_root="$(npm root -g)" &&
node "$x100_npm_root/100x-engineer-skill/bin/100x.mjs" install --also claude
```

The check prints `100x-engineer-skill-0.2.1.tgz: OK`. Each line runs only if the one before it worked, so a wrong checksum stops the chain and nothing is installed. If the check fails, on either system, delete the file and download it again. If it fails a second time, do not run it, and open an issue.

On Windows, in PowerShell:

```powershell
& {
  curl.exe -fsSLO https://github.com/DeadInternetStudios/100x-engineer-skill/releases/download/v0.2.1/100x-engineer-skill-0.2.1.tgz
  if ($LASTEXITCODE -ne 0) { throw 'Download failed. Nothing was installed.' }
  $x100Archive = '.\100x-engineer-skill-0.2.1.tgz'
  if ((Get-FileHash $x100Archive -Algorithm SHA256 -ErrorAction Stop).Hash -ne '04a3de2e358d80e32d4df63188458c1978be6d96915ad04b7a827ba4647158f9') {
    throw 'The checksum does not match. Nothing was installed.'
  }
  npm install -g --ignore-scripts $x100Archive
  if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }
  $x100NpmRoot = npm root -g
  if ($LASTEXITCODE -ne 0 -or -not $x100NpmRoot) { throw 'Could not locate the npm package.' }
  node (Join-Path $x100NpmRoot '100x-engineer-skill\bin\100x.mjs') install --also claude
  if ($LASTEXITCODE -ne 0) { throw '100x could not finish linking the skills. Review the paths above.' }
}
```

Both recipes check the download, install with package scripts disabled, then run the CLI from the npm package they just installed. The install command selects Claude Code explicitly. To update, repeat the recipe with the newer release and its published checksum.

Check the paths in the output, especially with older releases that can leave a conflicting folder untouched. Verify that `100x`, `100x-setup` and `100x-cook` each have a readable `SKILL.md` in the folder your client uses. Open a new session to check that the client offers those skills and that setup saves the choices you gave it.

### CLI only for the Claude marketplace

The [marketplace plugin](../plugins/100x/README.md) already contains the Claude skills. Use only this section for its CLI. It installs the verified package in your global npm prefix and checks its version directly, without running the shared skill installer or linking skills into any app.

Before starting, compare your plugin version with the [pinned release](#install-a-pinned-release) above. **Stop if they differ.** Use a new empty directory outside your projects. Stop on any failed command.

On macOS and Linux:

```bash
curl -fsSLO https://github.com/DeadInternetStudios/100x-engineer-skill/releases/download/v0.2.1/100x-engineer-skill-0.2.1.tgz &&
echo "04a3de2e358d80e32d4df63188458c1978be6d96915ad04b7a827ba4647158f9  100x-engineer-skill-0.2.1.tgz" | shasum -a 256 -c - &&
npm install -g --ignore-scripts ./100x-engineer-skill-0.2.1.tgz &&
x100_npm_root="$(npm root -g)" &&
node "$x100_npm_root/100x-engineer-skill/bin/100x.mjs" claude version
```

The check prints `100x-engineer-skill-0.2.1.tgz: OK`. Each line runs only if the one before it worked, so a wrong checksum stops the chain and nothing is installed. If the check fails, on either system, delete the file and download it again. If it fails a second time, do not run it, and open an issue.

On Windows, in PowerShell:

```powershell
& {
  curl.exe -fsSLO https://github.com/DeadInternetStudios/100x-engineer-skill/releases/download/v0.2.1/100x-engineer-skill-0.2.1.tgz
  if ($LASTEXITCODE -ne 0) { throw 'Download failed. Nothing was installed.' }
  $x100Archive = '.\100x-engineer-skill-0.2.1.tgz'
  if ((Get-FileHash $x100Archive -Algorithm SHA256 -ErrorAction Stop).Hash -ne '04a3de2e358d80e32d4df63188458c1978be6d96915ad04b7a827ba4647158f9') {
    throw 'The checksum does not match. Nothing was installed.'
  }
  npm install -g --ignore-scripts $x100Archive
  if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }
  $x100NpmRoot = npm root -g
  if ($LASTEXITCODE -ne 0 -or -not $x100NpmRoot) { throw 'Could not locate the npm package.' }
  node (Join-Path $x100NpmRoot '100x-engineer-skill\bin\100x.mjs') claude version
  if ($LASTEXITCODE -ne 0) { throw 'This version does not provide the required Claude CLI.' }
}
```

Confirm that `100x claude version` on your PATH prints the same version. Stop if it does not. In your chosen project run `100x claude doctor`. For signed evidence, run `100x claude prepare` once to create or reuse the private key in `~/.100x/audit.key`. A screenshot check is optional. Only you run `100x claude browsers --install` to add the pinned browser. Both `100x claude browsers` and `100x claude browsers --check` just check readiness.

The [Claude privacy guide](claude-privacy.md) describes the local files, network access and removal. The remaining installation options on this page refer to the standalone skills.

### Resolve an install conflict

Find the CLI your current shell runs with `command -v 100x` on macOS and Linux, or `Get-Command 100x -All` in PowerShell. Use `npm prefix -g` to see the npm prefix for this shell. If another installation is in the way, the installer reports the conflicting path. Use the original prefix when updating. To change prefixes, preview the old installation's removal with `100x install --uninstall --dry-run` using its CLI and its original home. Remove its links with `100x install --uninstall`, then ensure the intended CLI comes first on PATH and preview the new install. If you use `--home` or `X100_HOME`, use the same setting when inspecting or removing that install.

Uninstall uses `install.json` to remove recorded links, untouched project copies, installer-created defaults, and the package copy in `~/.100x/pkg` when the installer owns it. It keeps existing app content, modified copies, edited config and profiles, run data, reports, browser files, and a package installed globally by npm.

For versions published to npm, use `npm view 100x-engineer-skill@<version> dist.integrity` to inspect the registry's checksum for that version. The package page links any npm provenance to the workflow run and commit that built it.

What 100x downloads later is pinned too. `100x browsers` installs Playwright 1.65.1 and `100x helper setup` installs `@cursor/sdk` 1.4.2. The tool holds an exact version and the npm integrity hash (SHA-512) for every package in both: Playwright and playwright-core, and the SDK with its dependencies, its zod peer and the platform package for your machine. It asks npm for each of them by exact name, so a range that the SDK publishes cannot pick a newer release. It installs with package scripts off (`--ignore-scripts`), so nothing from a package runs during the install, and checks every hash right after. Only then does it run a browser download or the helper. On a mismatch it deletes the package from `node_modules`, from the prefix's `package.json` and from both lockfiles, so a later install cannot bring it back, and stops. The browser build is the one that Playwright version names.

### Check where a release was built

The checksum says the file is the one this page names. It does not say who built it. A release built by the [release workflow](../.github/workflows/release.yml) also carries a signed build provenance attestation, made by GitHub's `actions/attest-build-provenance` for the file and for `SHA256SUMS`. It records which workflow, in which repository, built the file from which commit. With the GitHub CLI:

```bash
gh attestation verify 100x-engineer-skill-<version>.tgz \
  --repo DeadInternetStudios/100x-engineer-skill \
  --signer-workflow DeadInternetStudios/100x-engineer-skill/.github/workflows/release.yml
```

It reports where the file came from, and exits with an error when no attestation matches. A file you changed, or one that another repository or workflow built, does not match. The commit is in the attestation: add `--format json` to read the whole verified result.

Since 0.1.4 the release also holds the attestation as a file, `100x-engineer-skill-<version>.intoto.jsonl`. Download it next to the tarball and the command below checks the file against it, still requiring that the release workflow made it.

```bash
gh attestation verify 100x-engineer-skill-<version>.tgz \
  --repo DeadInternetStudios/100x-engineer-skill \
  --signer-workflow DeadInternetStudios/100x-engineer-skill/.github/workflows/release.yml \
  --bundle 100x-engineer-skill-<version>.intoto.jsonl
```

The file for 0.1.4 was added to that release after it was published. It is the attestation the workflow made when it built that release, taken with `gh attestation download`.

What it proves: this file was built by that workflow from that commit. What it does not prove: that the code at that commit is safe or reviewed. It is the same provenance claim any other release makes, and the code is public so you can read it. Releases built by hand have none. That is every release up to and including 0.1.3, and for those the command fails, usually with an HTTP 404 error. Use the checksum above.

The workflow builds with `npm pack` and refuses to publish a file whose SHA-256 differs from the one on this page. [SECURITY.md](../SECURITY.md) says what is checked and what is not.

### Link from a copy of the package

The installer links the skills and the `100x` command to the folder it runs from. From a clone, or after `npm install -g`, that folder stays. A launcher's cache does not. `npx` unpacks a package into npm's cache (`<npm cache>/_npx/<hash>/node_modules/<package>`) for one run, and `rm -rf ~/.npm` or a cleaner app empties it, so links into it would point at nothing. When the installer sees that it runs from there, it copies the package to `~/.100x/pkg` (inside `X100_HOME` when you set one) and links from there. The skills, the `100x` command and `100x doctor` all read that copy, and they keep working after npm's cache is gone.

The installer detects `npx` by itself. `pnpm dlx` runs the code from pnpm's own store, at a path that does not say it is a cache (measured), so it needs `--copy`, and so do `bunx` and `yarn dlx`. `--copy` does the same from a clone, which links the skills to a copy of the package and not to the clone. This page does not tell you to install through a launcher: the release above is the one that is checked against a checksum.

The copy holds what npm publishes (`package.json`, the README, the LICENSE and the folders listed in `files`) and nothing else. It is swapped in as a whole, so `pkg` is the old package or the new one and never half of either. If the copy fails, the install that was there stays as it was, and the message says why. Two installs at once take turns.

To update, run `100x install --copy` from the newer release. The copy is replaced in place and the links, which point at `~/.100x/pkg`, do not change. Run it again with the same package and everything reports `unchanged`. A file you edit inside `~/.100x/pkg` is gone after the next update. Keep your own changes in `~/.100x/config.json` and `~/.100x/profile.md`, which an update leaves alone, or install from a clone, which you can edit and `git pull`.

To remove it, run `100x install --uninstall`. It removes the recorded package copy and any empty folders the installer made.

An install that an older `npx` run made links into npm's cache itself. `100x doctor` says so (`npx cache`, a warning), and `100x install --copy --force` moves it to the copy. Without `--force` the installer leaves those links alone, as it does for any link that points somewhere else, and says `Not finished`. `100x install --uninstall` does not give a link into the cache back.

What has not been measured: Windows, `bunx` and `yarn dlx` were not run, and `npx` was run against an offline tarball, not against the registry.

### On Windows

Use the PowerShell recipe above to install a pinned release on Windows.

- **A POSIX shell.** The commands you set for a judge or a prototype, such as `review.command`, are written for `sh` with `$VARIABLES`. 100x runs them with the `sh.exe` that Git for Windows installs. It looks on PATH and in the usual Git folders, and `X100_SH` names another one. Claude Code needs Git for Windows too, so you probably have it already.
- **Links.** Windows lets only an administrator, or a machine in Developer Mode, make a symlink. The installer tries one and, when Windows refuses, makes a junction for each skill folder, which the agent apps read the same way. The `100x` program is two small launchers that run `node` on this checkout, `100x.cmd` for cmd and PowerShell and `100x` for Git Bash. The installer says which kind it made. `100x doctor` counts all three as installed, and `--uninstall` removes them. `X100_NO_SYMLINK=1` asks for the junction and launcher path even where symlinks work.
- **Folders.** The launchers go to `%USERPROFILE%\.local\bin`, which is not on PATH until you add it in Windows Settings (search for "environment variables"). `npm install -g` puts `100x` on PATH by itself. Playwright keeps its browsers in `%LOCALAPPDATA%\ms-playwright`.

A `git pull` in this repo updates the install, because the junctions and launchers point at this checkout.

### With skills.sh

[skills.sh](https://skills.sh) is a directory of skills and a command line tool, `skills`, that copies them into the apps you use. There is nothing to submit: a repo is listed once people install it with that tool.

```bash
npx skills add DeadInternetStudios/100x-engineer-skill --skill '*' -g   # copy all 100x skills into your global skills folder
npx skills add DeadInternetStudios/100x-engineer-skill --list         # what is in the repo, installing nothing
npx skills update -g                                                  # bring the copies up to date
```

The `skills` tool installs skills and nothing else, so the `100x` tool still has to come from one of the two ways above. Run `100x install` after it: it sees the copies, reports `present`, and does not touch them. `100x doctor` says whether each copy holds the same files as the checkout the tool runs from, because a skill written for a newer tool can call a command an older one does not have.

Every skill is complete in its own folder, so one installed alone is not broken. It names the other skills by their names and prints the guides they share with `100x ref <name>`, and `100x validate` fails on any skill that points at a file outside its own folder. The `skills` tool counts installs anonymously. `DISABLE_TELEMETRY=1` turns that off.
