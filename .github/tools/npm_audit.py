#!/usr/bin/env python3
"""npm audit over every npm lock file of the repository (#179). Fail-closed.

    npm_audit.py [repository root]

SCOPES names each lock file and what its packages are used for; none of them is shipped with the
plugin. A lock file that is not named, or a named one that is missing, fails: a new npm scope never
goes without an audit. Each scope is audited from its lock file alone - nothing is installed - and
an advisory of any severity fails. A registry that does not answer, or an answer without figures, is
no result: it is asked three times, then the job fails as well.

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
ATTEMPTS = 3


def lock_files(root):
    """Directories with an npm lock file, relative to the root; dependencies do not count."""
    found = set()
    for folder, folders, files in os.walk(root):
        folders[:] = [name for name in folders if name not in ('node_modules', '.git', 'vendor')]
        if 'package-lock.json' in files or 'npm-shrinkwrap.json' in files:
            found.add(os.path.relpath(folder, root).replace(os.sep, '/'))
    return found


def audit(folder):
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
        counts = (answer.get('metadata') or {}).get('vulnerabilities')
        if answer.get('error') or answer.get('message') or not isinstance(counts, dict) \
                or not all(isinstance(counts.get(level), int) for level in LEVELS):
            problem = json.dumps(answer.get('error') or answer.get('message') or 'an answer without figures')[:300]
            continue
        total = sum(counts[level] for level in LEVELS)
        # npm's exit code says the same as its figures, or neither is believed.
        if (run.returncode == 0) != (total == 0):
            problem = 'exit code %d with %d advisories' % (run.returncode, total)
            continue
        return counts, answer.get('vulnerabilities') or {}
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
        with open(os.path.join(root, folder, 'package-lock.json'), encoding='utf-8') as handle:
            packages = len([name for name in json.load(handle).get('packages', {}) if name])
        result = audit(os.path.join(root, folder))
        if isinstance(result, str):
            print('| %s | %s | %d | %s | not audited |' % (folder, SCOPES[folder], packages, ' | '.join('-' * len(LEVELS))))
            details.append('::error::%s could not be audited: %s' % (folder, result))
            rc = 2
            continue
        counts, advisories = result
        total = sum(counts[level] for level in LEVELS)
        print('| %s | %s | %d | %s | %s |' % (folder, SCOPES[folder], packages,
                                              ' | '.join(str(counts[level]) for level in LEVELS),
                                              'advisories' if total else 'clean'))
        for name, entry in sorted(advisories.items()):
            urls = [via.get('url') for via in entry.get('via', []) if isinstance(via, dict) and via.get('url')]
            details.append('::error::%s: %s (%s) %s; fix: %s' % (
                folder, name, entry.get('severity'), ' '.join(urls), 'available' if entry.get('fixAvailable') else 'none'))
        if total and rc == 0:
            rc = 1
    print()
    print('\n'.join(details) if details else 'No advisory.')
    return rc


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
