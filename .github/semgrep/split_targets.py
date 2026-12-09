#!/usr/bin/env python3
"""Split Semgrep's target list by what the release archive ships (#122): a file is development
code when it or one of its directories carries export-ignore in .gitattributes - the attribute
git archive applies. Exit 2 when git cannot answer (no repository: nothing is guessed).

    split_targets.py <targets> <shipped-out> <dev-out>
"""
import os
import subprocess
import sys


def main(argv):
    if len(argv) != 4:
        print(__doc__)
        return 2
    files = [f for f in open(argv[1], encoding='utf-8').read().split('\n') if f and os.path.isfile(f)]
    paths = set()
    for f in files:
        parts = os.path.normpath(f).split(os.sep)
        for i in range(1, len(parts) + 1):
            paths.add('/'.join(parts[:i]))
    try:
        out = subprocess.run(['git', 'check-attr', '--stdin', 'export-ignore'], input='\n'.join(sorted(paths)) + '\n',
                             capture_output=True, text=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError) as e:
        print('split_targets: git check-attr failed: %s' % e)
        return 2
    ignored = set()
    for line in out.splitlines():
        path, _, value = line.rsplit(': ', 2)
        if value == 'set':
            ignored.add(path)
    shipped, dev = [], []
    for f in files:
        parts = os.path.normpath(f).split(os.sep)
        prefixes = ('/'.join(parts[:i]) for i in range(1, len(parts) + 1))
        (dev if any(p in ignored for p in prefixes) else shipped).append(f)
    open(argv[2], 'w', encoding='utf-8').write(''.join(f + '\n' for f in shipped))
    open(argv[3], 'w', encoding='utf-8').write(''.join(f + '\n' for f in dev))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
