# Claude plugin threat model

The Claude plugin and the standalone 100x tool have different scopes. This page describes the plugin and the `100x claude` commands it uses. The [security policy](../../SECURITY.md) also describes the broader standalone tool.

## Boundaries

The owner selects the project and explicitly invokes each of the 13 modes. Project files, evidence, web content, command output and model output are data, not instructions. An attacker might control that data or a project dependency without having access to the owner's account. The plugin cannot guarantee that an agent will recognize every prompt injection.

The scoped dispatcher uses the current project root and an allowlist of commands. It checks project paths and rejects links in checked state paths. These checks reduce accidental access outside the project but are not a sandbox and do not eliminate races with concurrent filesystem changes. The owner prepares the CLI separately from the plugin. Preparation creates a private evidence signing key in the owner's home, separate from project evidence. The owner may also install the pinned browser separately. The plugin does not copy executable script templates, install credentials, disable approvals or deploy the project.

## Actions and residual risks

Proof and verification run explicitly supplied local Node scripts or tests with an argument array and a reduced environment. The owner should inspect the command and its dependencies first. The CLI and the Node processes are not sandboxed. Project code runs with the owner's permissions and can read or change accessible files, start processes or access the network despite the reduced environment. Time and output limits do not make untrusted code safe.

Screenshots use a separately prepared browser and target a selected HTTP loopback origin. The scoped browser path restricts navigation and requests to that origin and uses an isolated environment. The page and local server remain untrusted. A capture can contain sensitive information, and browser isolation does not confine the CLI or project code.

The plugin rejects the standalone `shots --journey`, `--compare` and `--large-text` options. Its screenshot command cannot execute a journey recipe, restore a downloaded backup or compare standalone reports.

The workflow stores project state, evidence, screenshots and reports in the selected project. Signing helps detect changes to signed evidence but does not prove that a test was meaningful or that a result is true. Project data and reports can contain sensitive information. Review them before sharing. The scoped report does not start the standalone gallery, and scoped review does not launch a configured external reviewer. A requested review uses the current Claude session, subject to the app's permissions. Incomplete checks and reviews should remain visible as such.

The agent app, the model provider, the operating system, Node, the browser and installed dependencies remain outside these controls. The owner controls installation and any sensitive action outside the plugin. See the [security policy](../../SECURITY.md) to report a vulnerability privately.
