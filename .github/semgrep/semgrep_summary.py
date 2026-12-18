#!/usr/bin/env python3
"""Summarise Semgrep JSON reports (#122 D02): files and languages scanned, skipped files, errors
and findings by rule and file. Exit 2 when a report is missing, unreadable or carries an error,
0 otherwise (the blocking verdict is semgrep's own --error exit code).

    semgrep_summary.py <report.json> [<report.json> ...]
"""
import collections
import json
import os
import sys

LANGS = {'.php': 'php', '.js': 'javascript', '.mjs': 'javascript', '.ts': 'typescript',
         '.jsx': 'javascript (JSX)', '.tsx': 'typescript (TSX)', '.mustache': 'mustache (generic)'}


def summarise(path):
    try:
        report = json.load(open(path, encoding='utf-8'))
    except (OSError, ValueError) as e:
        print('%s: no usable report (%s)' % (path, e))
        return 2
    scanned = report.get('paths', {}).get('scanned', [])
    skipped = report.get('paths', {}).get('skipped', []) or []
    langs = collections.Counter(LANGS.get(os.path.splitext(p)[1], 'other (generic rules only)')
                                for p in scanned)
    print('== %s' % os.path.basename(path))
    print('   files scanned: %d (%s)' % (len(scanned), ', '.join('%s %d' % kv for kv in sorted(langs.items()))))
    if skipped:
        print('   files skipped: %d' % len(skipped))
        for s in skipped:
            print('     %s: %s' % (s.get('path'), s.get('reason')))
    errors = report.get('errors', [])
    for e in errors:
        print('   ERROR %s %s: %s' % (e.get('level', ''), e.get('type', ''), str(e.get('message', ''))[:300]))
    results = report.get('results', [])
    print('   findings: %d' % len(results))
    for r in results:
        print('     %s:%s %s' % (r.get('path'), r.get('start', {}).get('line'), r.get('check_id')))
    by_rule = collections.Counter(r.get('check_id') for r in results)
    for rule, n in sorted(by_rule.items()):
        print('     %4d  %s' % (n, rule))
    return 2 if errors else 0


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    rc = 0
    for path in argv[1:]:
        rc = max(rc, summarise(path))
    return rc


if __name__ == '__main__':
    sys.exit(main(sys.argv))
