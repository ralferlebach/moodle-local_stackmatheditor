#!/usr/bin/env python3
"""Scope a Psalm JSON report to the plugin (#121 AK04).

Psalm also analyses the Moodle files the plugin includes (config.php, lib/...). Those are Moodle's
code, not this plugin's: they are reported as a count, the plugin's own findings in full. Exit 1
when the plugin has a finding, 2 when the report is missing, empty or not Psalm's.

    psalm-filter.py <report.json> <plugin-dir>
    psalm-filter.py --fixtures <report.json> <fixtures-dir>

With --fixtures every fixture names what it must produce in a "// @expect <IssueType>|none" line:
an unsafe fixture without its finding, or a safe one with any, fails the run (exit 1).
"""
import re
import json
import os
import sys


def fixtures(report, folder):
    try:
        issues = json.load(open(report, encoding='utf-8'))
    except (OSError, ValueError) as e:
        print('psalm-filter: no usable report: %s' % e)
        return 2
    folder = os.path.realpath(folder)
    found = {}
    for i in issues:
        found.setdefault(os.path.realpath(i.get('file_path', '')), set()).add(i.get('type'))
    bad, checked = 0, 0
    for name in sorted(os.listdir(folder)):
        if not name.endswith('.php'):
            continue
        path = os.path.join(folder, name)
        m = re.search(r'^// @expect (\w+)$', open(path, encoding='utf-8').read(), re.M)
        if not m:
            print('FAIL %s: no "// @expect" line' % name)
            bad += 1
            continue
        want, got = m.group(1), found.get(path, set())
        ok = (not got) if want == 'none' else (want in got)
        checked += 1
        print('%s %s: expected %s, got %s' % ('ok  ' if ok else 'FAIL', name, want, ', '.join(sorted(got)) or 'none'))
        bad += 0 if ok else 1
    if checked == 0:
        print('psalm-filter: no fixtures in %s' % folder)
        return 2
    print('psalm-filter: %d of %d fixture(s) as expected' % (checked - bad, checked))
    return 1 if bad else 0


def main(argv):
    if len(argv) == 4 and argv[1] == '--fixtures':
        return fixtures(argv[2], argv[3])
    if len(argv) < 3:
        print(__doc__)
        return 2
    report, plugin = argv[1], os.path.realpath(argv[2])
    try:
        issues = json.load(open(report, encoding='utf-8'))
    except (OSError, ValueError) as e:
        print('psalm-filter: no usable report: %s' % e)
        return 2
    if not isinstance(issues, list):
        print('psalm-filter: not a Psalm JSON report')
        return 2
    mine, theirs = [], 0
    for i in issues:
        path = os.path.realpath(i.get('file_path', ''))
        if path.startswith(plugin + os.sep) and i.get('severity') == 'error':
            mine.append(i)
        elif i.get('severity') == 'error':
            theirs += 1
    for i in mine:
        rel = os.path.relpath(os.path.realpath(i['file_path']), plugin)
        print('%s:%s %s %s' % (rel, i.get('line_from'), i.get('type'), i.get('message')))
    print('psalm-filter: %d finding(s) in %s, %d in included Moodle code (not this plugin, not counted)'
          % (len(mine), plugin, theirs))
    return 1 if mine else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
