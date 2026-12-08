# Exact provider setup and verification recipes

Use only the recipe for the capability selected in the setup workflow. This reference supplies entry URLs, inputs, commands, expected evidence, and failure handling. Checked **2026-12-06** against the linked first-party documentation/source and local Codex CLI **0.160.1** help. Documentation verification did not install packages, connect accounts, expose credentials, call data tools, or activate plans. Dashboard controls behind login remain untested until the actual setup; save the observed labels and date when using them.

## Review, install, and load one skill

This example selects `internal-linking` from [Illyism/seo-skills](https://github.com/Illyism/seo-skills), whose exact file is [seo/internal-linking/SKILL.md](https://github.com/Illyism/seo-skills/blob/main/seo/internal-linking/SKILL.md). Use `proof-kb` through [seo/proof-kb/SKILL.md](https://github.com/Illyism/seo-skills/blob/main/seo/proof-kb/SKILL.md) when evidence organization is the missing capability. Keep the existing 32-label catalogue and its reviewed order; installing both is not a prerequisite for every app.

1. In the target app repository, inspect existing discovery locations and the existing skill's `name` before adding a duplicate. Read the source skill, its referenced files, license, and executable dependencies. A source advertising publication or paid data does not authorize those actions.
2. Inspect the runtime using `node --version` and `npm --version`. The [skills 1.10.1 manifest](https://github.com/vercel-labs/skills/blob/main/package.json) requires Node **22.20.0+**. If below this, use the project's existing runtime manager. For an already installed and approved `nvm`, the concrete route is `nvm install 22`, `nvm use 22`, then `node --version`; inspect the selected patch before executing the installer. If no runtime change is authorized, read the skill directly and record installation pending.
3. For an authorized source checkout, use a new temporary directory and retain the actual reviewed revision:

```bash
seo_review_dir="$(mktemp -d "${TMPDIR:-/tmp}/seo-skill-review.XXXXXX")"
git clone --filter=blob:none https://github.com/Illyism/seo-skills.git "$seo_review_dir/repo"
seo_review_rev="$(git -C "$seo_review_dir/repo" rev-parse HEAD)"
git -C "$seo_review_dir/repo" show --no-patch --format=fuller "$seo_review_rev"
cat "$seo_review_dir/repo/LICENSE.md"
cat "$seo_review_dir/repo/seo/internal-linking/SKILL.md"
rg --files "$seo_review_dir/repo/seo/internal-linking"
```

4. Read each referenced helper before running it. Record the real `seo_review_rev`, selected skill, license, intended host and project/global scope in the setup record. The [installer command reference](https://github.com/vercel-labs/skills/blob/main/docs/commands.md) documents the `owner/repo@REF` pin and `--rename` contract. After source/runtime review, the single-skill Codex project install is:

```bash
npx skills@1.10.1 add "Illyism/seo-skills@$seo_review_rev" --skill internal-linking -a codex
npx skills@1.10.1 list
```

5. Inspect the installer's reported path, usually `.agents/skills/internal-linking/SKILL.md`, and read it. Preserve `skills-lock.json` if generated. If `internal-linking` already exists from another source, reuse it when appropriate or choose a reviewed distinct name, for example add `--rename illyism-internal-linking` to the **one-skill** install. Never overwrite a different procedure merely to make discovery succeed.
6. Reload the agent's skill discovery if necessary, explicitly invoke `$internal-linking` (or `$illyism-internal-linking` after renaming), and ask it to **identify its source and propose an internal-link inventory without editing files**. Verify the intended procedure loaded. A Markdown file installed successfully does not establish a provider connection.

For the whole pack only when requested, use the same reviewed revision with `--skill '*' -a codex`. Select `-a claude-code` or `-a cursor` for that host; use `-g` only for intended global installation. The [supported-agent table](https://github.com/vercel-labs/skills/blob/main/docs/agents.md) supplies current discovery paths. In a host without filesystem discovery, read/provide the selected Markdown and dependencies and record “loaded directly,” not “installed.”

**Done:** the installed or directly loaded source, real revision, path, host, relevant references, name resolution and harmless load result are recorded. No unfinished runtime or data connection is reported as complete.

## Host configuration and first read

For a selected remote provider, use the existing connection when it already works. Otherwise run the matching `codex mcp add` command in [MCP connections](mcp-connections.md#configure-the-actual-host), then inspect the saved entry using `codex mcp get NAME --json`, replacing `NAME` with its exact chosen name. Keep secrets out of copied output. Reload the actual client and inspect its live tools. An entry in config is not proof of a live connection.

| Selected provider | Exact entry and setup sequence | First permitted read and completion |
| --- | --- | --- |
| LinkDR GSC | Open [Google import](https://linkdr.com/gsc); sign in to the intended LinkDR account if requested. Use the visible Google connection, select the Google identity that owns the property, inspect the read-only Search Console grant and choose the intended sites. Register `https://linkdr.com/mcp` only if this route is needed. The source route is [the provider's GSC skill](https://github.com/Illyism/seo-skills/blob/main/seo/google-search-console/SKILL.md), not its paid backlink checkout. | Inspect and call `linkdr_list_my_gsc_properties` with no arguments. Match its returned property to the actual production host; retain the exact `siteUrl`. Empty imports mean return to `/gsc`, not fabricate a property. Then inspect the live schema before one bounded analytics read. |
| AI SEO Tracker | Open [MCP instructions](https://aiseotracker.com/docs/mcp) and the existing project's **Settings → Agent**. Copy its displayed URL; production is `https://aiseotracker.com/api/agent/mcp`. Register that URL without a hand-written Authorization header. Use `codex mcp login aiseotracker` when needed; sign in and inspect the browser grant. [Connected-agent management](https://aiseotracker.com/account/agents) is the documented revocation route. | Call `aiseo_list_projects` first, with no arguments; select the returned `projectSlug`. Inspect the current `aiseo_get_scan` schema and read that project before interpreting results. No project means pending setup; creating one or adding tracked prompts is a separate write and may start consumption. |
| Scribiz | Read [MCP setup](https://scribiz.com/video-mcp) and [connection modes](https://scribiz.com/docs/mcp). Register `https://scribiz.com/mcp`. The documented no-key mode can consume its free allowance; a paid/key-backed route is separate. For that route, open [dashboard API keys](https://scribiz.com/dashboard?tab=keys), sign in, create a key with the documented `mcp` scope and use the host's bearer-token environment-variable mechanism, not a token URL. | Inspect `get_video_context`'s live schema. For the documented current schema, a short public test is `{"url":"https://www.youtube.com/watch?v=jNQXAC9IVRw","detail":"brief","include":["summary"],"watch":false}`; it is the provider's 19-second example. Verify the live schema before calling it once. Inspect returned cost, mode, timestamp accuracy and job state. Use `get_job` with `{"job_id":"RETURNED_JOB_ID"}` for an unfinished job, waiting its returned `retry_after_seconds`; do not repeatedly start it. Check the quoted passage against the actual recording. A “read” may process media and consume minutes. |
| Awesome Tools | Read [the provider repository](https://github.com/Illyism/awesome-tools-mcp) and [submission entry](https://awesome.tools/submit) to separate research from submission. Register `https://awesome.tools/mcp`; the current source says no account/key is required. | Inspect and call `list_categories` with no arguments. Read returned slugs; optionally inspect `search_tools` and make one bounded public search. `submit_tool`, `verify_my_backlink` and feedback are separate actions, not connection checks. |

A remote 401 with OAuth metadata can mean authentication is required, not that a valid endpoint is broken. Use only that provider's documented auth mode; Awesome Tools' no-auth setup should not receive an invented token. For other clients, use their matching transport/container: Cursor `mcpServers`, VS Code `servers`, or the client's connector form. The AI SEO Tracker source documents **Customize → Connectors → + Add → Add custom connector** for supported Claude surfaces; use the displayed production URL and browser sign-in. Controls and plan eligibility can vary by host.

For a failed local **stdio** process, inspect the actual binary path and runtime before changing transport. `command -v node`, `node -p 'process.execPath'`, and `command -v npx` identify the terminal's paths. A GUI may have a different PATH. Give it the actual executable/runtime path through that host's supported configuration; never assume a generic `mcpServers` JSON object is valid Codex TOML. The [SEOmator Codex adapter](technical-and-store-preflight.md#use-the-actual-stdio-mcp-contract) uses `codex mcp add NAME -- COMMAND ARGS` instead.

**Done:** actual tool discovery and one intended scoped read work; record configured-but-untested, auth failure, successful-empty or connected-and-tested separately. Record the selected account/property, source date, limits and costs. No provider's marketing claim or tool count is a measurement on our app.

## Optional Brave Search MCP

This adds a **search tool for an agent**. It is separate from [Brave's URL submission form](https://search.brave.com/submit-url), and it does not prove which search provider native Claude uses. For the URL-submission experiment, return to [the launch workflow](../../launch-app-seo/references/ai-discovery-and-investigation.md#optional-brave-and-claude-discovery-experiment).

### 1. Select account, plan and request budget

Open [Brave API dashboard](https://api-dashboard.search.brave.com/), sign in/create the intended account and complete any email verification. Open [Subscriptions](https://api-dashboard.search.brave.com/app/subscriptions/subscribe) and select **Search** for `brave_web_search`; **Answers** is a different plan. The [official quickstart](https://api-dashboard.search.brave.com/documentation/quickstart) currently says activating a plan requires a card even with monthly credits. Check the displayed terms and an enforceable usage limit before activation; retain the zero-new-spend rule unless the user approves a budget. Public documentation does not verify the account's effective charge ceiling.

Open [API keys](https://api-dashboard.search.brave.com/app/keys), choose **Add API Key**, name it for this host/project and select the intended Search subscription. Store the result outside the repository. A plan, generated key and working tool are three separate milestones. [Brave's Claude setup guide](https://brave.com/search/api/guides/use-with-claude-desktop-with-mcp/) documents the dashboard controls; they were not exercised behind login in this update.

### 2. Review the server and choose its package version

Read the official [server README](https://github.com/brave/brave-search-mcp-server), [package manifest](https://github.com/brave/brave-search-mcp-server/blob/main/package.json) and [configuration implementation](https://github.com/brave/brave-search-mcp-server/blob/main/src/config.ts). On the check date, the manifest identifies **2.2.0**, binary `brave-search-mcp-server`, and `dist/index.js`. The implementation supports `BRAVE_API_KEY_FILE`, stdio, and a tool allow-list. This was a source review, not an installation or verification of published npm bytes.

During a later authorized setup, inspect the published version before running it:

```bash
node --version
npm view @brave/brave-search-mcp-server@2.2.0 version engines dist.integrity repository.url
```

If that version is unavailable or its contract differs, stop and review the actual release; do not silently run a different version. `npm view` fetches public metadata; `npx` below downloads and executes software. Use the reviewed, compatible runtime. A shared Node runtime satisfying the instruction installer's **22.20+** requirement is sufficient for these examples, subject to actual package dependency checks.

### 3. Save the API key without echoing it

For a local macOS/Linux setup, this Python recipe creates a new mode-0600 key file under a mode-0700 directory and refuses to replace an existing key. Run it interactively in a terminal; paste the key at its hidden prompt. It prints only the destination path. A managed secret mount can supply the same file instead.

```bash
python3 - <<'PY'
import getpass
import os
from pathlib import Path

key_dir = Path.home() / '.config' / 'seo-tooling-secrets'
key_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
os.chmod(key_dir, 0o700)
key_path = key_dir / 'brave-search.key'
if key_path.exists():
    raise SystemExit('Key already exists; reuse it or perform an explicit rotation.')
key_value = getpass.getpass('Brave Search API key (hidden): ').strip()
if not key_value:
    raise SystemExit('No key provided; nothing written.')
descriptor = os.open(key_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(descriptor, 'w') as handle:
    handle.write(key_value + '\n')
print('Created private key file:', key_path)
PY
```

Keep this file outside version control and copied reports. File protection is not encryption; use the platform's approved secret storage where required. Rotate/revoke in the API-key dashboard when needed. A missing/unreadable file is a setup failure, not empty search data.

### 4. Register the selected host

For **Codex**, use the CLI contract checked locally. The environment value below is only a file path, so inspecting the configuration does not expose the key. Enable one tool for the first test:

```bash
brave_key_file="$HOME/.config/seo-tooling-secrets/brave-search.key"
test -s "$brave_key_file" || { printf '%s\n' 'Create or select the private key file first.' >&2; exit 1; }
codex mcp add brave-search --env "BRAVE_API_KEY_FILE=$brave_key_file" -- npx --yes @brave/brave-search-mcp-server@2.2.0 --transport stdio --enabled-tools brave_web_search
codex mcp get brave-search --json
```

For **Claude Desktop**, open **Settings → Developer → Edit Config** as documented in Brave's tutorial. Back up the existing file and merge one `brave-search` entry into its existing `mcpServers` object. Preserve other servers. The macOS file is `~/Library/Application Support/Claude/claude_desktop_config.json`; on Windows it is `%APPDATA%\Claude\claude_desktop_config.json`. Replace all three absolute paths below using the actual machine's output from `command -v npx`, `node -p 'process.execPath'` and the created secret path. The PATH entry must include the directory containing the actual Node binary, not its full filename. This avoids a GUI silently using a different runtime.

```json
{
  "mcpServers": {
    "brave-search": {
      "command": "/absolute/path/to/npx",
      "args": ["--yes", "@brave/brave-search-mcp-server@2.2.0", "--transport", "stdio", "--enabled-tools", "brave_web_search"],
      "env": {
        "PATH": "/absolute/directory/containing/node:/usr/bin:/bin",
        "BRAVE_API_KEY_FILE": "/absolute/path/to/brave-search.key"
      }
    }
  }
}
```

For a supported **VS Code** client, use its `servers` container instead of `mcpServers`; for another stdio client supply the same actual command, arguments and secret-file environment value through its documented form. Windows requires Windows absolute paths and its appropriate PATH format, rather than the POSIX example above.

### 5. Restart, inspect and make one bounded search

1. Restart/reload the actual client. Inspect its loaded MCP server/tool list. A saved config without `brave_web_search` discovery remains untested. If startup fails, inspect missing runtime, inaccessible file and package version first; share sanitized error categories only.
2. Inspect the loaded `brave_web_search` input schema. For the documented current schema, a bounded example is `{"query":"site:brave.com Search API","country":"US","search_lang":"en","count":3,"offset":0}`. Ask the agent to call **that tool once**, show the returned titles/URLs and preserve failures. A general request to “search” can use another provider and is not verification of this connection.
3. Check actual results against the public destination and check usage in the API dashboard. Record timestamp, query, country/language, returned URL, call count and actual cost/remaining credit. A valid empty response differs from bad credentials, wrong plan or rate limiting. Do not automatically retry paid failures.
4. Keep only the needed tool enabled. Broader tools or Answers/research modes require inspecting their schema, plan and separate request budget before enabling them. When done, retain the selected connection only if it fills the recorded evidence gap; revoke the key/remove the entry if abandoning it.

**Done:** one actual Brave-tool search succeeds under the chosen account and budget. Until that happens, report “instructions verified; connection not tested.” This experiment measures API-backed search results, not native Claude recommendation placement or guaranteed indexing.
