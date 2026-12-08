# Load instructions or install tools

Use this reference when a selected workflow is missing, an installer is proposed, or the agent cannot discover an existing skill. Check the installed state first. The examples below are setup instructions, not evidence that an installation has occurred.

## Load a skill already available

Read its full `SKILL.md`, then the reference for the task being performed. A catalogue entry or README is enough to compare broad capabilities, but not enough to execute an unread workflow. Read embedded commands as proposed source material before deciding whether they fit the task.

For the existing launch workflow, use `$launch-app-seo`. Its companion `$seo-tooling-setup` handles tool selection and connection work. These local skills remain the source for the user's publishing, measurement, and budget requirements when a third-party procedure makes different assumptions.

## Install a selected instruction pack

For a worked review, revision pin, one-skill installation, name-collision check, and load verification, use [the reproducible installation recipe](provider-execution-recipes.md#review-install-and-load-one-skill). Its commands are executed only during an authorized installation; this skill update did not run them.

The reviewed Illyism pack is [Illyism/seo-skills](https://github.com/Illyism/seo-skills). Its catalogue contained 32 skills when reviewed on 2026-12-05. Use [the catalogue](illyism-catalog.md) to choose the applicable labels, then inspect the current source and revision before installation.

The current [skills installer](https://github.com/vercel-labs/skills) requires Node.js 22.20 or later. Inspect the current runtime and installer requirements. A review on 2026-12-05 found Node 22.19.0 on this machine, which did not meet that requirement. Recheck rather than treating that observation as permanent. Prepare an appropriate runtime update only if software changes are in scope.

```bash
node --version
npx skills add Illyism/seo-skills --list
```

The second command lists skills without installing the skill files. `npx` may still download and run the installer package. For a read-only comparison, read the repository instead.

After reviewing the chosen source, run the appropriate installation from the app repository:

```bash
npx skills add Illyism/seo-skills --skill internal-linking -a codex
npx skills add Illyism/seo-skills --skill proof-kb -a codex
```

If the user requests the whole pack, select all skill labels for the intended agent:

```bash
npx skills add Illyism/seo-skills --skill '*' -a codex
```

Keep the star quoted. Use `-a claude-code` or `-a cursor` when that is the actual host. Project installation is the default. Add `-g` only when a global installation is intended. Avoid `--all` when the intent is one host, because that option selects all skills and all agents.

For a reproducible installation, inspect and record the approved full commit, then use the installer's documented `owner/repo@REF` source form. Keep the generated `skills-lock.json` when the project uses it. A revision pin is an execution detail that must come from a real reviewed revision, not a fabricated example hash.

```bash
npx skills list
npx skills check
```

Inspect the reported locations and read the installed file. Confirm that the intended host can discover it. `skills check` reports available changes; it does not install them. Review a proposed update and local modifications before updating. A source can contain a skill with the same name as one already installed. The installer supports a single-skill `--rename` option when a distinct installed name is needed.

## Use a different host or a manual fallback

The [supported-agent reference](https://github.com/vercel-labs/skills/blob/main/docs/agents.md) maps each agent name to its current discovery locations. For Codex the installer uses `.agents/skills/` in a project and `~/.agents/skills/` globally. The existing personal Codex skills may instead already be available under `~/.codex/skills/`. Reuse a discoverable installation rather than copying a duplicate simply to match an example path.

If a compatible installer is unavailable, inspect one chosen skill folder and copy its `SKILL.md` plus the references or scripts it actually needs into the host's documented discovery location. Preserve relative paths. Review scripts and dependencies before running them. Preserve required license notices when copying upstream files. A copied Markdown procedure still needs separate data access.

In a chat host without filesystem skill discovery, provide the selected Markdown as instructions or read it directly. Use supplied exports and browsing for the required evidence. If the host cannot run a dependency, identify the affected operation and prepare the rest of the work. Do not report that the skill is installed or its provider connected.

## Verify software separately

For GumCLI, use the companion [GumCLI setup](../../launch-app-seo/references/gumcli.md). The executable is `gum`; `gumcli` is not the command. A qualified Homebrew formula avoids a different tool with the same binary name.

For another repository, inspect the exact helper, package manifest, supported runtime, network operations, license, and installation path. A repository's MIT license does not cover paid API calls, hosting, model usage, or third-party images. See [reviewed alternatives](alternatives.md) for the existing static review boundaries.

An installation is complete when the intended files or binary exist, their version or revision is recorded, and the relevant host or command can use them. It is not complete merely because a command printed an optimistic summary.

Sources checked on 2026-12-05: [skills CLI options](https://github.com/vercel-labs/skills/blob/main/docs/commands.md), [Illyism README](https://github.com/Illyism/seo-skills), and installed GumCLI 2.3.3 help. Installer and provider contracts can change, so inspect them before executing a later setup.

## Optional technical crawler or store specialist

For `seo-skills/seo-audit-skill` or `mjmirza/app-store-compliance`, read [technical and store preflight](technical-and-store-preflight.md). It records the exact 2026-12-06 reviewed revisions, source files, runtimes, licenses, host discovery, and the distinct direct-read, binary, skill, plugin, and hook routes. SEOmator's `seo-audit` skill installer defaults to Claude directories; Codex needs an explicit intended discoverable location and an existing-name check. The compliance Codex plugin exposes two skills without a hook, while its classic installer can add a hook. Select one route and verify actual loaded state. A source review alone does not install either repository or authorize running its helpers.
