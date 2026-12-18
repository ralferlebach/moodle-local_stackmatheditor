#!/usr/bin/env python3
"""Inventory of the inline Semgrep exceptions (#122 AK05): every "nosemgrep" names its rule ids
and has a reason in the comment line directly above it. Prints a TSV (file, line, rules, reason);
exit 1 when an exception names no rule or has no reason.

    nosemgrep_inventory.py <file-list>
"""
import re
import sys

MARK = re.compile(r'(?:^|\s)(?://|#|\*|\{\{!)\s*nosemgrep\b(?::\s*([\w.,\s-]+))?')
SOURCES = ('.php', '.js', '.mjs', '.ts', '.mustache')
COMMENT = re.compile(r'^\s*(?://|#|\*|\{\{!)\s*(.*?)\s*(?:\*/|\}\})?\s*$')


def main(argv):
    if len(argv) != 2:
        print(__doc__)
        return 2
    bad = 0
    print('file\tline\trules\treason')
    for path in open(argv[1], encoding='utf-8').read().split('\n'):
        # Source files whose comments Semgrep reads; a shell script or a document that only
        # mentions the word is no exception.
        if not path or not path.endswith(SOURCES):
            continue
        try:
            lines = open(path, encoding='utf-8', errors='replace').read().split('\n')
        except OSError:
            continue
        for i, line in enumerate(lines):
            m = MARK.search(line)
            if not m:
                continue
            rules = ','.join(x for x in re.split(r'[\s,]+', m.group(1) or '') if x)
            above = COMMENT.match(lines[i - 1]) if i > 0 else None
            reason = above.group(1) if above and 'nosemgrep' not in lines[i - 1] else ''
            if not rules or len(reason) < 10:
                bad += 1
                print('%s\t%d\t%s\tMISSING %s' % (path, i + 1, rules or '-', 'RULE ID' if not rules else 'REASON'))
            else:
                print('%s\t%d\t%s\t%s' % (path, i + 1, rules, reason))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
