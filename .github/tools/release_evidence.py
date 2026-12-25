#!/usr/bin/env python3
"""The dependency audit and the completeness check of release-evidence.yml (#163).

    release_evidence.py audit <repository> <evidence>
        npm audit of every package-lock.json the commit carries, runtime and complete. A result
        counts only when it is one: npm's own report format, matching numbers, every package of the
        lock file looked at. A network error, an empty or a cut-off answer is no result.
        Exit 0: every audit is valid and no runtime dependency has a high or critical finding;
        1: such a finding; 2: an audit is missing or not valid. Findings among development
        dependencies are recorded, not blocking: nothing under tests/ is in the release archive
        (docs/DEPENDENCY-AUDIT.md).

    release_evidence.py verify <evidence> <commit>
        Everything the evidence has to contain is there and is about this commit. Exit 0 or 1.

Standard library only.
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import zipfile

# The lock files a release has to account for. One that is missing, or one the commit carries
# besides, is not passed over in silence.
LOCKS = ('tests/jest', 'tests/jest/amd-transform', 'tests/playwright')
SEVERITIES = ('info', 'low', 'moderate', 'high', 'critical')
KINDS = (('runtime', ['--omit=dev']), ('all', []))
SUMMARY = 'dependency-audit.txt'


def report_name(directory, kind):
    """File name of one audit report."""
    return 'npm-audit-%s-%s.json' % (directory.replace('/', '-'), kind)


def check_report(text, code, packages):
    """Return (counts, None) for a valid npm audit report, or (None, reason)."""
    try:
        data = json.loads(text)
    except ValueError:
        return None, 'the answer is not JSON'
    if not isinstance(data, dict):
        return None, 'the answer is not a report'
    if 'error' in data:
        return None, 'npm reports an error: %s' % str(data.get('message') or data['error'])[:200]
    try:
        counts = data['metadata']['vulnerabilities']
        total = counts['total']
        numbers = [counts[name] for name in SEVERITIES]
        looked_at = data['metadata']['dependencies']['total']
        listed = [entry['severity'] for entry in data['vulnerabilities'].values()]
    except (KeyError, TypeError, AttributeError):
        return None, 'the report is incomplete'
    if data.get('auditReportVersion') != 2:
        return None, 'unknown report version %r' % data.get('auditReportVersion')
    if any(type(number) is not int or number < 0 for number in numbers + [total, looked_at]):
        return None, 'the report has no usable numbers'
    if sum(numbers) != total or [listed.count(name) for name in SEVERITIES] != numbers:
        return None, 'the numbers of the report do not match its findings'
    if looked_at != packages:
        return None, 'the report covers %d packages, the lock file has %d' % (looked_at, packages)
    if code != (1 if total else 0):
        return None, 'npm ended with %s and reports %d findings' % (code, total)
    return {name: counts[name] for name in SEVERITIES}, None


def locked_packages(path):
    """Number of packages in a lock file."""
    with open(path, encoding='utf-8') as handle:
        return sum(1 for name in json.load(handle)['packages'] if name)


def audit(root, evidence):
    """Audit every lock file; see the module text."""
    lines, invalid, blocking = [], [], []
    listed = subprocess.run(['git', '-C', root, 'ls-files', '-z', '--', '*package-lock.json'],
                            capture_output=True, text=True, check=True).stdout
    carried = sorted(os.path.dirname(name) for name in listed.split('\0') if name)
    for directory in sorted(set(LOCKS) - set(carried)):
        invalid.append('%s/package-lock.json is not in the commit' % directory)
    for directory in sorted(set(carried) - set(LOCKS)):
        invalid.append('%s/package-lock.json is not in the list of this script' % (directory or '.'))
    for directory in carried:
        folder = os.path.join(root, directory)
        try:
            packages = locked_packages(os.path.join(folder, 'package-lock.json'))
        except (OSError, ValueError, KeyError, TypeError):
            invalid.append('%s: the lock file cannot be read' % directory)
            continue
        for kind, options in KINDS:
            try:
                run = subprocess.run(['npm', 'audit', '--json'] + options, cwd=folder,
                                     capture_output=True, text=True, timeout=300)
                text, code = run.stdout, run.returncode
            except (OSError, subprocess.TimeoutExpired) as error:
                text, code = '', str(error)
            with open(os.path.join(evidence, report_name(directory, kind)), 'w', encoding='utf-8') as handle:
                handle.write(text)
            counts, reason = check_report(text, code, packages)
            if reason:
                invalid.append('%s (%s): %s' % (directory, kind, reason))
                continue
            lines.append('%s (%s): %d packages, %s' % (directory, kind, packages, ', '.join(
                '%d %s' % (counts[name], name) for name in SEVERITIES if counts[name]) or 'no findings'))
            if kind == 'runtime' and counts['high'] + counts['critical']:
                blocking.append('%s: high or critical finding in a runtime dependency' % directory)
    lines += ['NO VALID AUDIT - ' + reason for reason in invalid] + ['FINDING - ' + reason for reason in blocking]
    lines.append('RESULT: %s' % ('INVALID' if invalid else 'FAIL' if blocking else 'PASS'))
    with open(os.path.join(evidence, SUMMARY), 'w', encoding='utf-8') as handle:
        handle.write('\n'.join(lines) + '\n')
    print('\n'.join(lines))
    return 2 if invalid else 1 if blocking else 0


def verify(evidence, commit):
    """Everything the evidence has to contain is there and about this commit."""
    problems = []

    def read(name):
        try:
            with open(os.path.join(evidence, name), encoding='utf-8') as handle:
                text = handle.read()
        except (OSError, ValueError):
            text = ''
        if not text.strip():
            problems.append('%s is missing or empty' % name)
        return text

    def last_line(text):
        return (text.strip().splitlines() or [''])[-1]

    if not re.fullmatch('[0-9a-f]{40}', commit):
        problems.append('no commit given')
    archive = os.path.join(evidence, 'stackmatheditor.zip')
    digest = None
    try:
        with zipfile.ZipFile(archive) as handle:
            if handle.testzip() or 'stackmatheditor/version.php' not in handle.namelist():
                problems.append('stackmatheditor.zip is damaged or not the plugin')
        with open(archive, 'rb') as handle:
            digest = hashlib.sha256(handle.read()).hexdigest()
    except (OSError, zipfile.BadZipFile):
        problems.append('stackmatheditor.zip is missing or damaged')
    artefact, checklist = read('artefact.txt'), read('manual-checklist.txt')
    read('artefact-contents.txt')
    for name, text in (('artefact.txt', artefact), ('manual-checklist.txt', checklist)):
        if text and not re.search(r'^\s*commit:\s+%s$' % re.escape(commit), text, re.M):
            problems.append('%s is not about %s' % (name, commit))
        if text and digest and digest not in text:
            problems.append('%s does not name the SHA-256 of the archive' % name)
    runs, audits = read('required-runs.txt'), read(SUMMARY)
    if runs and (last_line(runs) != 'RESULT: PASS' or commit not in runs):
        problems.append('required-runs.txt does not show the required runs on %s' % commit)
    if audits and last_line(audits) != 'RESULT: PASS':
        problems.append('%s does not end with a passed audit' % SUMMARY)
    for directory in LOCKS:
        for kind, _ in KINDS:
            read(report_name(directory, kind))
    print('\n'.join('INCOMPLETE - ' + problem for problem in problems) or 'The evidence is complete.')
    return 1 if problems else 0


def main(arguments):
    """Command line."""
    if len(arguments) == 3 and arguments[0] in ('audit', 'verify'):
        return {'audit': audit, 'verify': verify}[arguments[0]](*arguments[1:])
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
