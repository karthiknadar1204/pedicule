#!/usr/bin/env python3
"""Read two finalized Search Console windows through an authorized GumCLI profile."""

import argparse
from datetime import date, datetime, timedelta
import json
import subprocess
from zoneinfo import ZoneInfo


REPORT_DIMENSIONS = {
    "totals": (),
    "pages": ("page",),
    "queries": ("query",),
    "page_queries": ("page", "query"),
}


def gum_read(profile, operation, arguments, uncap_items=False):
    command = [
        "gum", "--profile", profile, "read", operation,
        "--args", json.dumps(arguments), "--output", "json",
    ]
    if uncap_items:
        command.extend(["--max-items", "all"])
    result = subprocess.run(
        command,
        stdout=subprocess.PIPE,
        text=True,
        timeout=30,
    )
    if result.returncode:
        raise RuntimeError(f"{operation} failed with exit code {result.returncode}.")
    return json.loads(result.stdout)


def read_grouped_report(profile, site_url, body, max_pages):
    combined = None
    all_rows = []
    reached_page_limit = False
    for page in range(max_pages):
        response = gum_read(
            profile,
            "searchconsole.searchanalytics.query",
            {"siteUrl": site_url, "body": {**body, "startRow": page * body["rowLimit"]}},
            uncap_items=True,
        )
        if not isinstance(response, dict) or (
            response and not {"rows", "responseAggregationType"}.intersection(response)
        ):
            raise RuntimeError("Expected a raw Search Analytics response for pagination.")
        rows = response.get("rows", [])
        if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
            raise RuntimeError("Expected Search Analytics rows to be an array of objects.")
        if len(rows) > body["rowLimit"]:
            raise RuntimeError("Search Analytics returned more rows than the requested limit.")
        if combined is None:
            combined = dict(response)
        all_rows.extend(rows)
        if len(rows) < body["rowLimit"]:
            break
        reached_page_limit = page + 1 == max_pages
    combined["rows"] = all_rows
    combined["pagination"] = {
        "pagesFetched": page + 1,
        "rowLimit": body["rowLimit"],
        "maxPages": max_pages,
        "returnedRows": len(all_rows),
        "reachedPageLimit": reached_page_limit,
    }
    return combined


def read_window(profile, site_url, search_type, end_date, row_limit=1000, max_pages=1):
    start_date = end_date - timedelta(days=27)
    body = {
        "startDate": start_date.isoformat(),
        "endDate": end_date.isoformat(),
        "type": search_type,
        "dataState": "final",
        "rowLimit": row_limit,
    }
    reports = {}
    for name, dimensions in REPORT_DIMENSIONS.items():
        request_body = {**body, "dimensions": list(dimensions)} if dimensions else body
        if dimensions and max_pages > 1:
            reports[name] = read_grouped_report(profile, site_url, request_body, max_pages)
        else:
            reports[name] = gum_read(
                profile,
                "searchconsole.searchanalytics.query",
                {"siteUrl": site_url, "body": request_body},
                uncap_items=row_limit != 1000,
            )
    return {"startDate": body["startDate"], "endDate": body["endDate"], "reports": reports}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", required=True, help="Authorized GumCLI profile")
    parser.add_argument("--site-url", required=True, help="Exact Search Console siteUrl")
    parser.add_argument("--search-type", choices=("web", "image"), default="web")
    parser.add_argument("--end-date", type=date.fromisoformat, help="YYYY-MM-DD in Pacific Time")
    parser.add_argument("--inspect", action="append", default=[], metavar="URL")
    parser.add_argument("--row-limit", type=int, default=1000, help="Rows per request, 1 to 25000")
    parser.add_argument(
        "--max-pages", type=int, default=1,
        help="Maximum pages per grouped report, 1 to 100; default keeps one raw response",
    )
    args = parser.parse_args()

    if not 1 <= args.row_limit <= 25000:
        parser.error("--row-limit must be between 1 and 25000")
    if not 1 <= args.max_pages <= 100:
        parser.error("--max-pages must be between 1 and 100")
    today = datetime.now(ZoneInfo("America/Los_Angeles")).date()
    end_date = args.end_date or today - timedelta(days=3)
    if end_date >= today:
        parser.error("--end-date must be before today in Pacific Time")

    try:
        windows = {
            "latest": read_window(
                args.profile, args.site_url, args.search_type, end_date,
                args.row_limit, args.max_pages,
            ),
            "previous": read_window(
                args.profile, args.site_url, args.search_type, end_date - timedelta(days=28),
                args.row_limit, args.max_pages,
            ),
        }
        inspections = {
            url: gum_read(
                args.profile,
                "searchconsole.urlInspection.index.inspect",
                {"body": {"siteUrl": args.site_url, "inspectionUrl": url}},
            )
            for url in args.inspect
        }
    except (OSError, subprocess.TimeoutExpired, RuntimeError, json.JSONDecodeError) as error:
        parser.exit(1, f"Search Console report failed: {error}\n")
    print(json.dumps({
        "siteUrl": args.site_url,
        "searchType": args.search_type,
        "dataState": "final",
        "windows": windows,
        "inspections": inspections,
    }, indent=2))


if __name__ == "__main__":
    main()
