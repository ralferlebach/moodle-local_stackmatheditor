#!/usr/bin/env python3
# This file is part of Moodle - https://moodle.org/
#
# Moodle is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# Moodle is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with Moodle.  If not, see <https://www.gnu.org/licenses/>.
"""The lines of the shipped MathQuill bundle that are the fork's own changes (#132 AK01).

    python3 -I tools/mathquill_fork_lines.py <upstream build/mathquill.js> [<fork build>] > \
        tests/jest/mathquill_fork_changes.json

The upstream build is mathquill/mathquill at the base commit named in thirdparty/readme_moodle.txt,
built with the fork's own build ("npm ci && make"); the fork build defaults to the shipped
thirdparty/mathquill/mathquill.js. Every line of the fork build that the upstream build does not
have (a line added or changed by the fork's commits) is listed, as ranges, with the SHA-256 of both
files, so a later bundle that no longer matches the inventory is noticed
(tests/jest/mathquill_fork_coverage.js refuses it).
"""
import difflib
import hashlib
import json
import os
import sys


def sha256(path):
    with open(path, 'rb') as handle:
        return hashlib.sha256(handle.read()).hexdigest()


def main(argv):
    if len(argv) not in (2, 3):
        sys.stderr.write(__doc__)
        return 2
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    upstream = argv[1]
    fork = argv[2] if len(argv) == 3 else os.path.join(root, 'thirdparty', 'mathquill', 'mathquill.js')
    with open(upstream, encoding='utf-8') as handle:
        old = handle.read().split('\n')
    with open(fork, encoding='utf-8') as handle:
        new = handle.read().split('\n')
    ranges = []
    matcher = difflib.SequenceMatcher(None, old, new, autojunk=False)
    for tag, _i1, _i2, j1, j2 in matcher.get_opcodes():
        if tag in ('insert', 'replace') and j2 > j1:
            ranges.append([j1 + 1, j2])
    json.dump({
        'what': 'Lines of thirdparty/mathquill/mathquill.js that the fork changed or added (1-based, inclusive)',
        'upstream': 'mathquill/mathquill bb9974ab, built with the fork build (npm ci && make)',
        'fork': 'ralferlebach/mathquill f7a7ddceb62eaf22ef75b3a8dac054823caf27c4 (0.10.1-sme.9)',
        'upstreamsha256': sha256(upstream),
        'bundlesha256': sha256(fork),
        'lines': sum(j2 - j1 + 1 for j1, j2 in ranges),
        'ranges': ranges,
    }, sys.stdout, indent=1)
    sys.stdout.write('\n')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
