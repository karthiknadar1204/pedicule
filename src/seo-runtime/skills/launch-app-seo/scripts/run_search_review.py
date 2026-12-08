#!/usr/bin/env python3
"""Save one bounded, atomic GSC snapshot per finalized end date (macOS/Linux)."""

import argparse
from datetime import datetime, timedelta, timezone
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo


def save_json(path, value):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as handle:
        temporary = Path(handle.name)
        try:
            json.dump(value, handle, indent=2)
            handle.write("\n")
        except BaseException:
            temporary.unlink(missing_ok=True)
            raise
    try:
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def send_failure(config, run_id):
    alert = config.get("alert")
    if not alert:
        return "not_configured"
    try:
        if not alert["url"].startswith("https://"):
            return "failed"
        secret_path = Path(alert["secretFile"])
        if secret_path.stat().st_mode & 0o077:
            return "failed"
        payload = {
            "secret": secret_path.read_text().strip(),
            "app": config["app"], "environment": "production",
            "category": "seo_collection_failed", "severity": "warning",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "correlationId": run_id,
            "message": "Read-only search collection failed; inspect the local status record.",
        }
        request = Request(alert["url"], data=json.dumps(payload).encode(),
                          headers={"Content-Type": "application/json"}, method="POST")
        with urlopen(request, timeout=15) as response:
            result = json.load(response)
        return "accepted" if result.get("ok") is True else "failed"
    except (OSError, ValueError, KeyError):
        return "failed"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", required=True, type=Path)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    try:
        config = json.loads(args.config.read_text())
        for name in ("app", "profile", "siteUrl", "outputDir", "gumBin"):
            if not isinstance(config.get(name), str) or not config[name]:
                raise ValueError(f"Missing string configuration: {name}")
        output = Path(config["outputDir"])
        gum_bin = Path(config["gumBin"])
        if not output.is_absolute() or not gum_bin.is_absolute() or not gum_bin.is_file():
            raise ValueError("outputDir and an existing gumBin must be absolute paths")
        search_type = config.get("searchType", "web")
        if search_type not in ("web", "image"):
            raise ValueError("searchType must be web or image")
        end_date = (datetime.now(ZoneInfo("America/Los_Angeles")).date()
                    - timedelta(days=3)).isoformat()
        run_id = f"gsc-{search_type}-{end_date}"
        report = output / f"{run_id}.json"
        collector = Path(__file__).with_name("search_console_report.py")
        command = [sys.executable, str(collector), "--profile", config["profile"],
                   "--site-url", config["siteUrl"], "--search-type", search_type,
                   "--end-date", end_date]
        if args.dry_run:
            print(json.dumps({"command": command, "report": str(report),
                              "maximumGoogleReads": 8, "timeoutSeconds": 300}))
            return 0
        output.mkdir(parents=True, exist_ok=True, mode=0o700)
        if output.stat().st_mode & 0o077:
            raise ValueError("outputDir must be private; chmod 700 before running")
        with (output / ".lock").open("a") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                print("Search review already running; skipped.")
                return 0
            if report.exists():
                existing = json.loads(report.read_text())
                if existing.get("siteUrl") != config["siteUrl"]:
                    raise ValueError("Use a separate outputDir for each property")
                print("Finalized window already collected; skipped.")
                return 0
            status = {"runId": run_id, "siteUrl": config["siteUrl"],
                      "at": datetime.now(timezone.utc).isoformat()}
            try:
                environment = {**os.environ, "PATH": str(gum_bin.parent) + os.pathsep
                               + os.environ.get("PATH", os.defpath)}
                result = subprocess.run(command, env=environment, capture_output=True,
                                        text=True, timeout=300)
                if result.returncode:
                    raise RuntimeError("collector_failed")
                payload = json.loads(result.stdout)
                if (payload.get("siteUrl") != config["siteUrl"]
                        or payload.get("dataState") != "final"
                        or set(payload.get("windows", {})) != {"latest", "previous"}):
                    raise RuntimeError("unexpected_report")
                save_json(report, payload)
                save_json(output / "last-run.json", {**status, "state": "collected",
                                                     "report": report.name})
            except (OSError, ValueError, RuntimeError, subprocess.TimeoutExpired):
                delivery = send_failure(config, run_id)
                save_json(output / "last-run.json", {**status, "state": "failed",
                                                     "alert": delivery})
                print("Collection failed. See private last-run.json; no report published.",
                      file=sys.stderr)
                return 1
        print("Read-only snapshot saved; analysis and publication remain separate steps.")
        return 0
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.exit(2, f"Invalid search-review configuration: {type(error).__name__}\n")


if __name__ == "__main__":
    raise SystemExit(main())
