#!/usr/bin/env python3
"""Read bounded entries from the packaged December SEO reviews."""

import argparse
import json
from pathlib import Path


RESOURCES = Path(__file__).resolve().parents[1] / "resources"
ARTICLES = ("programmatic", "stack", "reddit", "llmstxt")


def read_json(name):
    return json.loads((RESOURCES / name).read_text())


def source_details(entry, social, articles):
    if entry["id"].startswith("social:"):
        return next(record for record in social["records"] if record["number"] == entry["number"])
    location = entry["record_location"]
    details = articles[location["key"]]
    prefix = location.get("claim_prefix")
    if prefix is None:
        return details
    selected = {
        key: details[key]
        for key in ("checked_date", "scope", "sources", "workflow_comparison", "limitations")
        if key in details
    }
    selected["claims"] = [claim for claim in details["claims"] if claim["id"].startswith(prefix)]
    if prefix == "P":
        selected["page_families"] = details["page_families"]
    else:
        selected["additional_live_observations"] = [
            claim for claim in details["claims"] if claim["id"].startswith("L")
        ]
        selected["public_check_summary"] = details["public_check_summary"]
        selected["public_checks"] = []
        useful_headers = {"content-type", "x-robots-tag", "content-location", "link", "vary", "cache-control"}
        for check in details["public_checks"]:
            compact = {
                key: check[key]
                for key in ("url", "checked_utc", "status", "final_url", "bytes", "sha256")
                if key in check
            }
            compact["headers"] = {
                key: value for key, value in check.get("headers", {}).items()
                if key.casefold() in useful_headers
            }
            selected["public_checks"].append(compact)
        selected["cached_images"] = details["cached_images"]
    return selected


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument("--source", type=int, choices=range(1, 22), metavar="1..21")
    selection.add_argument("--article", choices=ARTICLES)
    parser.add_argument("--search", help="Case-insensitive search across review notes")
    parser.add_argument("--limit", type=int, default=5, help="Maximum entries, 1 to 25")
    parser.add_argument("--details", action="store_true", help="Include the selected full review notes")
    args = parser.parse_args()
    if not 1 <= args.limit <= 25:
        parser.error("--limit must be between 1 and 25")

    index = read_json("supplement-index-2026-12-06.json")
    social = read_json("supplement-social-2026-12-06.json")
    articles = read_json("supplement-articles-2026-12-06.json")
    matches = []
    for entry in index["records"]:
        if args.source is not None and entry["id"] != f"social:{args.source}":
            continue
        if args.article is not None and entry["id"] != f"article:{args.article}":
            continue
        details = None
        if args.search is not None:
            details = source_details(entry, social, articles)
            haystack = json.dumps([entry, details], ensure_ascii=False).casefold()
            if args.search.casefold() not in haystack:
                continue
        result = {key: value for key, value in entry.items() if key != "record_location"}
        result["full_record_resource"] = "resources/" + entry["record_location"]["file"]
        if args.details:
            result["review_notes"] = details if details is not None else source_details(entry, social, articles)
        matches.append(result)
    print(json.dumps({
        "reviewed_on": index["reviewed_on"],
        "usage": index["usage"],
        "workflow_requirement": "llms.txt and public Markdown are required by this user's workflow; historical source assessments do not override that requirement.",
        "matching_records": len(matches),
        "returned_records": min(len(matches), args.limit),
        "records": matches[:args.limit],
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
