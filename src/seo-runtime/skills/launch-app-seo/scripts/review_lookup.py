#!/usr/bin/env python3
"""Read a bounded selection of the preserved SEO review without network access."""
import argparse
import json
from pathlib import Path
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', action='append', type=int, metavar='NUMBER')
    parser.add_argument('--search', default='', help='Search source and method notes')
    parser.add_argument('--methods', action='store_true', help='Include preserved method records')
    parser.add_argument('--decision', choices=('use', 'test', 'conditional', 'gated', 'offer_only', 'do_not_adopt'), help='Filter method decisions')
    parser.add_argument('--limit', type=int, default=10, help='Maximum source records returned')
    args = parser.parse_args()
    if args.limit < 1 or args.limit > 156:
        parser.error('--limit must be between 1 and 156')
    if args.source and any(number < 1 or number > 156 for number in args.source):
        parser.error('--source must be between 1 and 156')
    resource_dir = Path(__file__).resolve().parent.parent / 'resources'
    try:
        index = json.loads((resource_dir / 'review-index.json').read_text())
        method_data = json.loads((resource_dir / 'review-methods.json').read_text())
        methods = {record['number']: record['methods'] for record in method_data['sources']}
        query = args.search.casefold()
        results = []
        for source in index['sources']:
            if args.source and source['number'] not in args.source:
                continue
            candidates = methods[source['number']]
            if args.decision:
                candidates = [method for method in candidates if method['decision'] == args.decision]
                if not candidates:
                    continue
            if query and query not in json.dumps({'source': source, 'methods': candidates}, ensure_ascii=False).casefold():
                continue
            selected = {key: source[key] for key in ('number', 'url', 'title', 'plain_explanation', 'verdict', 'workflow_stages', 'playbooks', 'method_count', 'application_status')}
            selected['conditions'] = source['conditions']
            selected['remaining_gaps'] = source['remaining_gaps']
            if args.methods or args.decision:
                selected['methods'] = candidates
            results.append(selected)
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f'Review lookup failed: {error}', file=sys.stderr)
        return 1
    print(json.dumps({'reviewed_on': index['reviewed_on'], 'usage': index['usage'], 'matching_sources': len(results), 'returned_sources': min(len(results), args.limit), 'sources': results[:args.limit]}, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
