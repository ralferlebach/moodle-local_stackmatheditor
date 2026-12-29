#!/usr/bin/env python3
"""npm audit over every npm lock file of the repository (#179). Fail-closed.

    npm_audit.py [repository root]

SCOPES names each lock file and what its packages are used for; none of them is shipped with the
plugin. A lock file that is not named, or a named one that is missing, fails: a new npm scope never
goes without an audit. Each scope is audited from its lock file alone - nothing is installed - and
an advisory of any severity fails. A registry that does not answer, or an answer without figures, is
no result: it is asked three times, then the job fails as well.

What npm answers is believed only when it agrees with itself: whole, non-negative figures for every
severity and their sum; a described finding behind each of them, with the severity it is counted
under; the exit code of the same result; and as many packages looked at as the lock file has. "clean"
and "advisories" are results; everything else is "not audited".

An advisory without a fix is a decision for the maintainer (docs/DEPENDENCY-AUDIT.md); there is no
list of exceptions here.

Only the standard library and npm. Exit 1 on an advisory or a wrong scope, 2 when a scope could not
be audited.
"""
import json
import os
import subprocess
import sys
import time

SCOPES = {
    'tests/jest': 'unit tests (Jest)',
    'tests/jest/amd-transform': 'unit tests (Babel for ES modules)',
    'tests/playwright': 'browser tests (Playwright, NVDA)',
}
LEVELS = ('critical', 'high', 'moderate', 'low', 'info')
REPORT_VERSION = 2
ATTEMPTS = 3


def lock_files(root):
    """Directories with an npm lock file, relative to the root; dependencies do not count."""
    found = set()
    for folder, folders, files in os.walk(root):
        folders[:] = [name for name in folders if name not in ('node_modules', '.git', 'vendor')]
        if 'package-lock.json' in files or 'npm-shrinkwrap.json' in files:
            found.add(os.path.relpath(folder, root).replace(os.sep, '/'))
    return found


def is_count(value):
    """A whole number from 0 on; true and false are none."""
    return isinstance(value, int) and not isinstance(value, bool) and value >= 0


def flat(value):
    """Text of the answer for one line of the log."""
    return ' '.join(str(value).split())[:300]


def wrong_finding(name, finding, names):
    """Why this entry of the answer is no finding, or None."""
    if not isinstance(finding, dict) or finding.get('name') != name:
        return 'is not described'
    if finding.get('severity') not in LEVELS:
        return 'has the severity %r' % (finding.get('severity'),)
    causes = finding.get('via')
    if not isinstance(causes, list) or not causes:
        return 'has no advisory'
    for cause in causes:
        # An advisory of its own, or the name of another finding it comes from.
        if not (cause in names if isinstance(cause, str) else isinstance(cause, dict) and cause.get('severity') in LEVELS):
            return 'names a cause that is not in the answer'
    return None


def problem_of(answer, returncode, packages):
    """Why this answer is no result, or None. packages: the number the lock file has."""
    if not isinstance(answer, dict):
        return 'an answer that is no object'
    if answer.get('error') or answer.get('message'):
        return json.dumps(answer.get('error') or answer.get('message'))
    if answer.get('auditReportVersion') != REPORT_VERSION:
        return 'a report of version %r, not %d' % (answer.get('auditReportVersion'), REPORT_VERSION)
    metadata = answer.get('metadata')
    counts = metadata.get('vulnerabilities') if isinstance(metadata, dict) else None
    if not isinstance(counts, dict) or set(counts) != set(LEVELS) | {'total'}:
        return 'an answer without figures'
    if not all(is_count(value) for value in counts.values()):
        return 'figures that are no numbers of advisories: %s' % json.dumps(counts)
    if sum(counts[level] for level in LEVELS) != counts['total']:
        return 'the severities do not add up to the total: %s' % json.dumps(counts)
    findings = answer.get('vulnerabilities')
    if not isinstance(findings, dict):
        return 'an answer without findings'
    for name, finding in findings.items():
        wrong = wrong_finding(name, finding, findings)
        if wrong:
            return 'the finding %s %s' % (name, wrong)
    for level in LEVELS:
        described = sum(finding['severity'] == level for finding in findings.values())
        if described != counts[level]:
            return '%d %s in the figures, %d described' % (counts[level], level, described)
    # npm's exit code says the same as its figures, or neither is believed.
    if returncode != (1 if counts['total'] else 0):
        return 'exit code %d with %d advisories' % (returncode, counts['total'])
    looked = metadata.get('dependencies')
    looked = looked.get('total') if isinstance(looked, dict) else None
    if not is_count(looked) or looked != packages:
        return '%s packages looked at, %d in the lock file' % (looked, packages)
    return None


def packages_of(folder):
    """The number of packages in the lock file, or a text that says why there is none."""
    try:
        with open(os.path.join(folder, 'package-lock.json'), encoding='utf-8') as handle:
            packages = json.load(handle).get('packages')
    except (OSError, ValueError, AttributeError) as error:
        return 'the lock file cannot be read: %s' % type(error).__name__
    if not isinstance(packages, dict) or '' not in packages:
        return 'the lock file has no packages'
    return len(packages) - 1


def audit(folder, packages):
    """(counts by level, advisories) of one scope, or a text that says why there is no result."""
    problem = 'npm gave no answer'
    for attempt in range(ATTEMPTS):
        if attempt:
            time.sleep(float(os.environ.get('NPM_AUDIT_PAUSE', '10')))
        try:
            run = subprocess.run(['npm', 'audit', '--package-lock-only', '--json'], cwd=folder,
                                 capture_output=True, text=True, timeout=180)
            answer = json.loads(run.stdout)
        except (OSError, subprocess.TimeoutExpired, ValueError) as error:
            problem = '%s: %s' % (type(error).__name__, str(error)[:200])
            continue
        problem = problem_of(answer, run.returncode, packages)
        if problem is None:
            return answer['metadata']['vulnerabilities'], answer['vulnerabilities']
    return problem


def main(argv):
    root = argv[0] if argv else '.'
    found = lock_files(root)
    rc = 0
    for folder in sorted(found ^ set(SCOPES)):
        print('::error::%s: %s' % (folder, 'a lock file without a scope in npm_audit.py' if folder in found
                                   else 'the lock file is missing'))
        rc = 1
    print('| Scope | Used for | Packages | %s | Result |' % ' | '.join(LEVELS))
    print('|---|---|---|%s---|' % ('---|' * len(LEVELS)))
    details = []
    for folder in sorted(found & set(SCOPES)):
        packages = packages_of(os.path.join(root, folder))
        result = packages if isinstance(packages, str) else audit(os.path.join(root, folder), packages)
        if isinstance(result, str):
            print('| %s | %s | %s | %s | not audited |' % (
                folder, SCOPES[folder], '-' if isinstance(packages, str) else packages, ' | '.join('-' * len(LEVELS))))
            details.append('::error::%s could not be audited: %s' % (folder, flat(result)))
            rc = 2
            continue
        counts, advisories = result
        total = counts['total']
        print('| %s | %s | %d | %s | %s |' % (folder, SCOPES[folder], packages,
                                              ' | '.join(str(counts[level]) for level in LEVELS),
                                              'advisories' if total else 'clean'))
        for name, entry in sorted(advisories.items()):
            causes = [cause.get('url') or 'advisory %s' % cause.get('source') if isinstance(cause, dict) else 'through ' + cause
                      for cause in entry['via']]
            details.append('::error::%s: %s (%s) %s; fix: %s' % (
                folder, flat(name), entry['severity'], flat(' '.join(causes)), 'available' if entry.get('fixAvailable') else 'none'))
        if total and rc == 0:
            rc = 1
    print()
    print('\n'.join(details) if details else 'No advisory.')
    return rc


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
