#!/usr/bin/env python3
"""Read bounded, packaged SEO source assessments without network or account access."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def positive_limit(value):
    number = int(value)
    if not 1 <= number <= 100:
        raise argparse.ArgumentTypeError("limit must be between 1 and 100")
    return number


def lookup(source=None, topic=None, families=False, limit=10):
    if not 1 <= limit <= 100:
        raise ValueError("limit must be between 1 and 100")
    if source and families:
        raise ValueError("source and families are separate lookup modes")
    filename = ("resources/recent-reviews/ai-everywhere-families.json" if families
                else "resources/recent-review-index.json")
    data = json.loads((ROOT / filename).read_text(encoding="utf-8"))
    rows = data["families" if families else "records"]
    if source:
        rows = [row for row in rows if row["id"] == source]
        if not rows:
            raise ValueError("unknown source ID; use --list")
    if topic:
        rows = [row for row in rows if topic.casefold() in
                json.dumps(row, ensure_ascii=False).casefold()]
    return {"mode": "families" if families else "sources", "matched": len(rows),
            "returned": min(len(rows), limit), "limit": limit,
            "records": rows[:limit], "performs_external_actions": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--list", action="store_true", help="list source IDs and titles")
    mode.add_argument("--source", help="stable packaged source ID, not a path")
    mode.add_argument("--families", action="store_true", help="search the complete62-family assessment")
    parser.add_argument("--topic", help="case-insensitive substring in packaged records")
    parser.add_argument("--limit", type=positive_limit)
    args = parser.parse_args()
    try:
        result = lookup(args.source, args.topic, args.families,
                        args.limit if args.limit is not None else (100 if args.list else 10))
    except ValueError as error:
        parser.error(str(error))
    if args.list:
        result["records"] = [{key: row[key] for key in ("id", "title")} for row in result["records"]]
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
