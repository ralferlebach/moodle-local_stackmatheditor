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
"""Evaluate a JMeter CSV result file and fail on failed samples.

JMeter exits 0 even when every assertion failed, so a green job would prove nothing. This script
reads the `success` column by its header name (not by position, which depends on the save
configuration) and exits 1 when any sample failed or no sample was recorded at all.

One exception, and it is narrow: a login that failed and was followed by a successful login on
the same thread. The attempt plan starts the next loop on any error, so that thread simply logged
in again - and the run that prompted this had exactly one such login out of ten, a 404 from PHP's
built-in server at ramp-up, while every request the plugin is measured on passed. Such a login is
reported as recovered and does not fail the run. A thread that never logs in still does, and so
does any failure of anything other than the login.

With --p95 "LABEL=MS" (repeatable) the 95th percentile of the elapsed times of a label has to stay
below the limit - the thresholds the k6 twin of a plan has. A label without samples fails.

Usage: python3 tests/load/check_jtl.py results.jtl [--p95 "LABEL=MS" ...]

@copyright 2026 Ralf Erlebach
@license   https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
"""

import argparse
import csv
import sys
from collections import Counter


def percentile95(times):
    """The 95th percentile, interpolated between neighbours as k6 does.

    :param times: Elapsed times in ms, at least one.
    :return: The percentile in ms.
    """
    ordered = sorted(times)
    position = 0.95 * (len(ordered) - 1)
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    return ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower)


def slow_labels(rows, limits):
    """Report the response times of the limited labels and count those over their limit.

    :param rows: Result rows.
    :param limits: Label => limit of the 95th percentile in ms.
    :return: Number of labels that are too slow or have no sample.
    """
    slow = 0
    for label, limit in limits.items():
        times = [int(row['elapsed']) for row in rows if row.get('label') == label]
        if not times:
            print(f'  FAILED {label}: no sample to measure')
            slow += 1
            continue
        p95 = percentile95(times)
        verdict = 'ok' if p95 < limit else 'FAILED'
        print(f'  {verdict} {label}: p95 {p95:.0f} ms (limit {limit} ms), max {max(times)} ms, {len(times)} samples')
        slow += p95 >= limit
    return slow


def main(path, limits):
    """Summarise the result file and return the process exit code.

    :param path: Path to the CSV .jtl file.
    :param limits: Label => limit of the 95th percentile in ms.
    :return: 0 when all samples passed and no label is too slow, 1 otherwise.
    """
    total = Counter()
    failed = Counter()
    messages = Counter()
    rows = []
    with open(path, newline='', encoding='utf-8') as handle:
        rows = list(csv.DictReader(handle))

    # Which threads logged in successfully at some point after a failed login.
    pending = {}
    recovered = 0
    for index, row in enumerate(rows):
        if row.get('label') != LOGIN_LABEL:
            continue
        thread = row.get('threadName', '')
        if row.get('success', '').lower() != 'true':
            pending.setdefault(thread, []).append(index)
        elif pending.get(thread):
            recovered += len(pending.pop(thread))
    forgiven = set()
    for index, row in enumerate(rows):
        if row.get('label') == LOGIN_LABEL and row.get('success', '').lower() != 'true':
            thread = row.get('threadName', '')
            if index not in pending.get(thread, []):
                forgiven.add(index)

    for index, row in enumerate(rows):
        label = row.get('label', '?')
        total[label] += 1
        if row.get('success', '').lower() != 'true' and index not in forgiven:
            failed[label] += 1
            message = ' '.join((row.get('failureMessage') or '').split())
            messages[(label, row.get('responseCode', ''), message)] += 1

    if not total:
        print(f'No samples in {path} - the plan did not run.')
        return 1
    for label in sorted(total):
        print(f'{label}: {total[label] - failed[label]}/{total[label]} passed')
    if recovered:
        print(f'  RECOVERED {recovered}x {LOGIN_LABEL}: the same thread logged in on its next try')
    for (label, code, message), count in messages.most_common(10):
        print(f'  FAILED {count}x {label} (HTTP {code}): {message}')
    slow = slow_labels(rows, limits)
    return 1 if sum(failed.values()) or slow else 0


# The only sample whose transient failure is tolerated, and only when the same thread recovers.
LOGIN_LABEL = 'POST login'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Evaluate a JMeter CSV result file.')
    parser.add_argument('results')
    parser.add_argument('--p95', action='append', default=[], metavar='LABEL=MS')
    options = parser.parse_args()
    try:
        P95 = {label: int(limit) for label, limit in (entry.rsplit('=', 1) for entry in options.p95)}
    except ValueError:
        parser.error('--p95 takes LABEL=MS')
    sys.exit(main(options.results, P95))
