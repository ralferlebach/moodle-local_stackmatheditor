#!/usr/bin/env python3
"""What the CodeQL analyses found, and whether all of them really ran (#179).

    codeql_findings.py <directory with one SARIF per language> <triage.json> [source root]

A green CodeQL workflow only says that the analyses ran. This reads their SARIF reports and fails
(exit 1) when

  - a language of LANGUAGES has no report, or more than one,
  - a report comes from another tool, without rules, without an analysed file, or from a run that
    says it failed,
  - a finding of high severity (security-severity 7.0 or more, or the problem severity "error") is
    not in the triage list, with its rule, its file and the text of its line.

Every other finding is listed. An entry of the triage list that matches nothing any more is listed
too: it can go. Exit 2 on a triage list or a report that cannot be read.

Only the standard library.
"""
import json
import os
import re
import sys

# The languages the workflow analyses, by the name CodeQL gives the report's category.
LANGUAGES = ('actions', 'javascript-typescript', 'python')
HIGH = 7.0


def fail(message):
    print('::error::' + message)
    sys.exit(2)


def load(path):
    try:
        with open(path, encoding='utf-8') as handle:
            return json.load(handle)
    except (OSError, ValueError) as error:
        fail('%s cannot be read: %s' % (path, error))


def reports(directory):
    """The SARIF files below the directory by language, from the category each run carries."""
    found = {}
    for folder, _, files in sorted(os.walk(directory)):
        for name in sorted(files):
            if not name.endswith('.sarif'):
                continue
            path = os.path.join(folder, name)
            for run in load(path).get('runs') or [{}]:
                category = str((run.get('automationDetails') or {}).get('id', ''))
                match = re.match(r'/?language:([a-z-]+)', category)
                found.setdefault(match.group(1) if match else 'unknown', []).append((path, run))
    return found


def rules_of(run):
    tool = run.get('tool') or {}
    rules = {}
    for part in [tool.get('driver') or {}] + (tool.get('extensions') or []):
        for rule in part.get('rules') or []:
            rules[rule.get('id')] = rule.get('properties') or {}
    return rules


def problems(run, rules):
    """Why this report is no evidence of an analysis; empty when it is one."""
    driver = ((run.get('tool') or {}).get('driver') or {}).get('name')
    if driver != 'CodeQL':
        yield 'the report comes from %r, not from CodeQL' % driver
    if not rules:
        yield 'no query was run'
    if not run.get('artifacts'):
        yield 'no file was analysed'
    for invocation in run.get('invocations') or []:
        if invocation.get('executionSuccessful') is False:
            yield 'the run says it was not successful'


def severity(rule):
    """(is high, text) of a rule."""
    score = rule.get('security-severity')
    level = rule.get('problem.severity', '')
    try:
        number = float(score)
    except (TypeError, ValueError):
        number = 0.0
    return number >= HIGH or level == 'error', '%s%s' % (level or '-', ' %s' % score if score else '')


def source_line(root, path, number):
    try:
        with open(os.path.join(root, path), encoding='utf-8', errors='replace') as handle:
            return handle.read().split('\n')[number - 1].strip()
    except (OSError, IndexError):
        return ''


def main(argv):
    if len(argv) not in (2, 3):
        fail('usage: codeql_findings.py <sarif directory> <triage.json> [source root]')
    root = argv[2] if len(argv) == 3 else '.'
    accepted = load(argv[1]).get('accepted')
    if not isinstance(accepted, list):
        fail('%s has no list "accepted"' % argv[1])
    for entry in accepted:
        if not all(str(entry.get(key, '')).strip() for key in ('rule', 'path', 'line', 'reason')):
            fail('%s: an entry without rule, path, line or reason: %r' % (argv[1], entry))
    used = set()
    bad = 0
    found = reports(argv[0])
    print('| Language | Queries | Files | Findings | High, not triaged |\n|---|---|---|---|---|')
    details = []
    for language in LANGUAGES + tuple(sorted(set(found) - set(LANGUAGES))):
        runs = found.get(language, [])
        if len(runs) != 1 or language not in LANGUAGES:
            details.append('::error::%s: %d report(s), expected %d' % (language, len(runs), language in LANGUAGES))
            print('| %s | - | - | - | - |' % language)
            bad += 1
            continue
        run = runs[0][1]
        rules = rules_of(run)
        for problem in problems(run, rules):
            details.append('::error::%s: %s' % (language, problem))
            bad += 1
        open_high = 0
        for result in run.get('results') or []:
            place = ((result.get('locations') or [{}])[0].get('physicalLocation') or {})
            path = (place.get('artifactLocation') or {}).get('uri', '?')
            line = (place.get('region') or {}).get('startLine', 1)
            rule = result.get('ruleId') or (result.get('rule') or {}).get('id')
            high, text = severity(rules.get(rule, {}))
            here = source_line(root, path, line)
            match = next((i for i, entry in enumerate(accepted)
                          if (entry['rule'], entry['path'], entry['line'].strip()) == (rule, path, here)), None)
            if match is not None:
                used.add(match)
                verdict = 'accepted: ' + accepted[match]['reason']
            elif high:
                verdict = 'NOT TRIAGED'
                open_high += 1
            else:
                verdict = 'to look at'
            details.append('%s%s:%s: %s (%s) - %s' % ('::error::' if verdict == 'NOT TRIAGED' else '- ',
                                                      path, line, rule, text, verdict))
        bad += open_high
        print('| %s | %d | %d | %d | %d |' % (language, len(rules), len(run.get('artifacts') or []),
                                             len(run.get('results') or []), open_high))
    print()
    for i, entry in enumerate(accepted):
        if i not in used:
            details.append('- the triage entry %s in %s matches no finding any more: remove it' % (entry['rule'], entry['path']))
    print('\n'.join(details) if details else 'No finding.')
    print('\nCodeQL: %s' % ('%d problem(s)' % bad if bad else 'all %d analyses ran, nothing high is open' % len(LANGUAGES)))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
