# Choose and test a scheduler

Read this at stage 20, after a successful manual collection and an explicit request to schedule work. These are alternative adapters. Updating or loading this file enables none of them. Preserve the decision and deliverable procedure in [monitoring and decisions](monitoring-and-decisions.md); scheduling collection alone does not perform research or improve a page.

## Select the actual runtime

| Available runtime | Use it for | Entry point |
| --- | --- | --- |
| Codex desktop scheduling tools | An agent reads data, investigates and prepares one supported deliverable | Ask in the current chat; manage the resulting task in **Scheduled**. [Official scheduling guide](https://learn.chatgpt.com/docs/automations?surface=app) |
| A logged-in Mac with GumCLI | A small, bounded read-only snapshot using the existing Keychain-backed profile | Terminal, `launchd`, and the adapter below. The Mac must be available; this is not cloud hosting. |
| Existing server/CI scheduler | A project that already has unattended credentials and an owned job | Use its current supported contract and secret store. A Mac Keychain profile is not automatically available on a remote runner. |

Record the property, timezone, cadence, runner owner, credential location, output folder, Google/provider read budget, notification destination and permitted actions. Choose one owner per property/job. Keep automatic publication and outreach outside a read-only reporting job.

## A. Codex desktop: an agent-driven weekly review

1. Open the app's project chat. Run the proposed prompt once manually and inspect the report and proposed deliverable.
2. When the user requests recurrence, discover the available scheduling tool, currently `automation_update`. Inspect its live schema before calling it. Inspect existing schedules and update a matching task instead of creating a duplicate. Prefer continuing this chat unless the user asks for independent runs; select a project for project-scoped standalone work.
3. Use a clear request such as the following, replacing the property and project with the verified values. This is a prompt example, not a schedule created by this skill:

```text
Every Monday at 09:00 Asia/Kolkata, use $launch-app-seo for the selected project and exact Search Console property sc-domain:example.com. Reuse the existing read-only seo GumCLI profile. Read the prior private record. Collect comparable finalized periods with at most eight Google reads and no URL inspections or paid providers. Validate access and coverage; inspect one meaningful issue and prepare one evidence-backed brief, correction or draft, or explain why observation is appropriate. Save the report and next decision in the project's private SEO record. Do not publish, send outreach, change accounts or spend money. Report collection failures separately from traffic changes. Return to this chat with the artifact and any required action.
```

4. Have the scheduling tool configure the human-readable cadence and timezone using its current schema. Keep the prompt under the host's limit. Keep notification policy in the task setting, not hidden in the prompt. Read the persisted task; record its ID, destination, cadence, timezone, next run, enabled state and access requirements.
5. In **Scheduled**, inspect the task. Use **Run now** if available, or observe its first scheduled execution. Inspect the actual artifact and access result. Verify a controlled collection-failure case reaches the chosen destination, then restore the correct configuration. A manual successful prompt alone does not prove the unattended task works.
6. Use the same scheduling tool or **Scheduled** to pause/update/delete the matching task. Keep the local app and project available when local execution is required. If the runtime lacks an authorized data connection, record that dependency rather than claiming it ran.

The entry point and tool names were checked on 2026-12-06 against the current tool catalogue and [official scheduling documentation](https://learn.chatgpt.com/docs/automations?surface=app). Availability and UI labels depend on the installed app/workspace. No task was created during skill preparation.

## B. macOS: a concrete read-only GumCLI snapshot

This option wraps the existing collector with a private, atomic report file, one successful collection per finalized end date, a nonblocking process lock, a 300-second process timeout and a safe last-run record. Its default budget is eight Search Analytics reads: two periods × four views. It performs no URL inspections, writing to Google, content analysis, publication or outreach. The configured GumCLI executable must be named `gum`.

### 1. Verify the prerequisites in Terminal

```bash
command -v python3
command -v gum
gum --version
gum --profile seo read searchconsole.sites.list --output json
```

Use the exact returned property. Read [GumCLI](gumcli.md) if access is missing. Run the existing collector manually first. A GUI-login success is not proof that Keychain access works unattended; the launchd test below checks that separately.

### 2. Prepare private paths and a configuration file

Set `SEO_APP_ID` to a stable filename-safe app ID and retain it for this job. Choose one output directory per property. The following commands prepare files only; the example property must be replaced before collection.

```bash
SEO_APP_ID=magnify
SEO_SKILL_DIR="${CODEX_HOME:-$HOME/.codex}/skills/launch-app-seo"
SEO_REVIEW_DIR="$HOME/Library/Application Support/SEO Reviews/$SEO_APP_ID"
SEO_PYTHON="$(command -v python3)"
SEO_GUM="$(command -v gum)"
mkdir -p "$SEO_REVIEW_DIR/reports"
chmod 700 "$SEO_REVIEW_DIR" "$SEO_REVIEW_DIR/reports"
python3 - "$SEO_REVIEW_DIR" "$SEO_GUM" <<'PY'
import json, os, pathlib, sys
os.umask(0o077)
folder=pathlib.Path(sys.argv[1])
config={"app": folder.name, "profile": "seo", "siteUrl": "sc-domain:example.com",
        "gumBin": sys.argv[2], "outputDir": str(folder/"reports"), "searchType": "web"}
path=folder/"config.json"
if path.exists(): raise SystemExit("Configuration exists; inspect and edit it instead of replacing it.")
path.write_text(json.dumps(config, indent=2)+"\n")
PY
open -e "$SEO_REVIEW_DIR/config.json"
```

In the editor, replace `siteUrl` with the exact property and save. Keep `profile` as the tested profile. `searchType` accepts `web` or `image`; create separate output directories if collecting both. Python needs its standard `zoneinfo` database. The collector chooses an end date three calendar days before today in Pacific Time; run cadence/timezone is a separate concern.

### 3. Test the wrapper before scheduling

```bash
"$SEO_PYTHON" "$SEO_SKILL_DIR/scripts/run_search_review.py" \
  --config "$SEO_REVIEW_DIR/config.json" --dry-run
"$SEO_PYTHON" "$SEO_SKILL_DIR/scripts/run_search_review.py" \
  --config "$SEO_REVIEW_DIR/config.json"
cat "$SEO_REVIEW_DIR/reports/last-run.json"
```

Dry-run prints the proposed command/path/budget without calling Google. The actual run must produce `state: collected` and a JSON snapshot with the exact property and both windows. Successful empty data is valid; a failed collector produces `state: failed`, exits nonzero and creates no success snapshot. A second successful run for the same finalized date skips collection. This idempotency covers collection only. Read the stored report before attempting a page change.

### 4. Connect and test a failure alert when selected

Follow [the Apps Script recipe](google-console-recipes.md#deploy-the-optional-apps-script-alert-adapter) or reuse the app's existing delivery path. For the provided adapter, add this object to `config.json`, using the deployed `/exec` URL and a private, permission-600 file containing only the matching shared secret:

```json
"alert": {
  "url": "https://script.google.com/macros/s/DEPLOYMENT_ID/exec",
  "secretFile": "/absolute/private/path/alert-secret.txt"
}
```

The wrapper uses the adapter's fixed safe payload, does not print secrets or provider stderr, and records `accepted`, `failed` or `not_configured`. Acceptance still requires actual mailbox receipt verification. To test safely, copy the configuration to `failure-test.json`, give it a separate private output directory and change `profile` to an intentionally nonexistent profile. Run that copied configuration once, confirm its nonzero exit, failed status and actual alert receipt. Restore/use the original successful configuration; do not revoke the working token or break production for a test. Test endpoint failure separately with a local mock or an authorized test endpoint. Keep failure-test records out of published source.

### 5. Create a launchd property list

The example runs Monday at 09:00 in the Mac's system timezone. `StartCalendarInterval` has no separate timezone field. Confirm the system clock/timezone in **System Settings → General → Date & Time**; use an explicitly timezone-aware scheduler if this differs from the requested timezone. A user LaunchAgent runs in that logged-in user's context. Sleeping, logged-out or powered-off machines affect execution; this is not a guaranteed always-on service.

```bash
SEO_JOB_LABEL="local.seo.$SEO_APP_ID"
SEO_PLIST="$HOME/Library/LaunchAgents/$SEO_JOB_LABEL.plist"
mkdir -p "$HOME/Library/LaunchAgents"
python3 - "$SEO_PLIST" "$SEO_JOB_LABEL" "$SEO_PYTHON" "$SEO_SKILL_DIR" "$SEO_REVIEW_DIR" <<'PY'
import os, pathlib, plistlib, sys
path=pathlib.Path(sys.argv[1])
if path.exists(): raise SystemExit("Job file exists; inspect the existing job before editing.")
os.umask(0o077)
job={"Label":sys.argv[2],
     "ProgramArguments":[sys.argv[3],sys.argv[4]+"/scripts/run_search_review.py",
                         "--config",sys.argv[5]+"/config.json"],
     "StartCalendarInterval":{"Weekday":1,"Hour":9,"Minute":0},
     "StandardOutPath":sys.argv[5]+"/launchd.out.log",
     "StandardErrorPath":sys.argv[5]+"/launchd.err.log",
     "Umask":63}
path.write_bytes(plistlib.dumps(job))
PY
plutil -lint "$SEO_PLIST"
```

`ProgramArguments` stores separate literal arguments, so paths with spaces work without shell expansion. Credentials stay in the existing GumCLI store or private secret file; they do not belong in the plist. `KeepAlive` and `RunAtLoad` are intentionally absent to avoid restart loops and unintended immediate reads.

### 6. Enable only within the requested scheduling scope, then verify

Inspect whether the same label is already loaded. If it exists, update it rather than enabling a duplicate:

```bash
launchctl print "gui/$(id -u)/$SEO_JOB_LABEL"
```

For a new requested job:

```bash
launchctl bootstrap "gui/$(id -u)" "$SEO_PLIST"
launchctl kickstart "gui/$(id -u)/$SEO_JOB_LABEL"
launchctl print "gui/$(id -u)/$SEO_JOB_LABEL"
cat "$SEO_REVIEW_DIR/reports/last-run.json"
```

Kickstart returns before job completion. Inspect `last-run.json` and private logs after completion. A same-day snapshot may be skipped because the manual collection succeeded; to prove an actual collection in the LaunchAgent context, use an isolated test output directory or observe the next due window. Preserve that evidence and the separate failed-job/alert test before calling the pipeline verified. The label is the job ID. launchctl shows persisted state, but does not promise a portable next-run field; record the calendar schedule and expected next local occurrence with the actual timezone.

To stop the requested job:

```bash
launchctl bootout "gui/$(id -u)" "$SEO_PLIST"
```

Bootout unloads it for the current login. For permanent removal, move this exact owned plist out of `~/Library/LaunchAgents` after unloading; keep the reports/configuration according to the retention policy. To edit an existing loaded job, unload it, edit its owned plist, lint it and bootstrap the same label. A runner that cannot access the login Keychain records a failure; renew/repair access interactively rather than copying tokens into a plist.

Verified on 2026-12-06: local `launchctl help bootstrap`, `launchctl help kickstart` and `man launchd.plist`; plist generation/lint and isolated report-runner fixtures. [Apple's LaunchAgent guide](https://developer.apple.com/library/archive/documentation/MacOSX/Conceptual/BPSystemStartup/Chapters/CreatingLaunchdJobs.html) is an archived conceptual reference; current command syntax was checked locally. No LaunchAgent was installed or activated during this skill update.
