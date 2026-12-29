#!/usr/bin/env python3
"""What the CodeQL analyses found, and whether all of them really ran (#179).

    codeql_findings.py <directory with one SARIF per language> <triage.json> [source root]

A green CodeQL workflow only says that the analyses ran. This reads their SARIF reports and fails
(exit 1) when

  - a language of LANGUAGES has no report, or more than one,
  - a report comes from another tool, without rules, without a list of results, from a run that does
    not say it was successful, or one that did not extract every file CodeQL expected,
  - a rule of a report has no severity that can be read,
  - a finding cannot be placed: a rule the report does not describe, two different rules, no file and
    line, an unknown level. It is not known to be harmless, so no triage entry accepts it,
  - a finding of high severity (security-severity 7.0 or more, or "error" as the problem severity of
    its rule or the level of the finding itself) is not in the triage list, with its rule, its file
    and the text of its line. An entry accepts one place: the same text on a second line is a
    finding of its own.

Every other finding is listed, one by one. An entry of the triage list that matches nothing any more
is listed too: it can go. Exit 2 on a triage list or a report that cannot be read.

Only the standard library.
"""
import json
import os
import re
import sys

# The languages the workflow analyses, by the name CodeQL gives the report's category.
LANGUAGES = ('actions', 'javascript-typescript', 'python')
HIGH = 7.0
# CodeQL's own severities of a rule; a query that only counts something (its kind) has none.
SEVERITIES = ('error', 'warning', 'recommendation')
COUNTING = ('metric', 'diagnostic')
# SARIF's levels of a result; a result without one has the level of its rule.
RESULT_LEVELS = ('none', 'note', 'warning', 'error')
# The prefix of a language in CodeQL's notifications about files.
PREFIXES = {'actions': 'actions', 'javascript-typescript': 'js', 'python': 'py'}


def fail(message):
    print('::error::' + message)
    sys.exit(2)


def load(path):
    try:
        with open(path, encoding='utf-8') as handle:
            return json.load(handle)
    except (OSError, ValueError) as error:
        fail('%s cannot be read: %s' % (path, error))


def part_of(thing, key):
    """The object under a key; an empty one when there is none."""
    value = thing.get(key) if isinstance(thing, dict) else None
    return value if isinstance(value, dict) else {}


def list_of(thing, key):
    """The objects of the list under a key."""
    value = thing.get(key) if isinstance(thing, dict) else None
    return [item for item in value if isinstance(item, dict)] if isinstance(value, list) else []


def reports(directory):
    """The SARIF files below the directory by language, from the category each run carries."""
    found = {}
    for folder, _, files in sorted(os.walk(directory)):
        for name in sorted(files):
            if not name.endswith('.sarif'):
                continue
            path = os.path.join(folder, name)
            report = load(path)
            runs = report.get('runs') if isinstance(report, dict) else None
            if not isinstance(runs, list) or not runs or not all(isinstance(run, dict) for run in runs):
                fail('%s is no SARIF report with a run' % path)
            for run in runs:
                category = str(part_of(run, 'automationDetails').get('id', ''))
                match = re.match(r'/?language:([a-z-]+)', category)
                found.setdefault(match.group(1) if match else 'unknown', []).append((path, run))
    return found


def rules_of(run):
    """The rules the report describes: id => properties."""
    tool = part_of(run, 'tool')
    return {rule.get('id'): part_of(rule, 'properties')
            for part in [part_of(tool, 'driver')] + list_of(tool, 'extensions') for rule in list_of(part, 'rules')}


def files_of(run, notification):
    """The files a kind of notification names."""
    return {part_of(part_of(place, 'physicalLocation'), 'artifactLocation').get('uri')
            for invocation in list_of(run, 'invocations') for note in list_of(invocation, 'toolExecutionNotifications')
            if part_of(note, 'descriptor').get('id') == notification for place in list_of(note, 'locations')}


def problems(language, run, rules):
    """Why this report is no evidence of an analysis; empty when it is one."""
    driver = part_of(part_of(run, 'tool'), 'driver').get('name')
    if driver != 'CodeQL':
        yield 'the report comes from %r, not from CodeQL' % driver
    if not rules:
        yield 'no query was run'
    for name, rule in sorted(rules.items(), key=str):
        if severity(rule) is None and rule.get('kind') not in COUNTING:
            yield 'the rule %s has no severity that can be read' % name
    if not list_of(run, 'artifacts'):
        yield 'no file was analysed'
    results = run.get('results')
    if not isinstance(results, list) or not all(isinstance(result, dict) for result in results):
        yield 'the report has no list of results'
    invocations = list_of(run, 'invocations')
    if not invocations or not all(invocation.get('executionSuccessful') is True for invocation in invocations):
        yield 'the run does not say it was successful'
    for invocation in invocations:
        for note in list_of(invocation, 'toolExecutionNotifications'):
            if note.get('level') == 'error':
                yield 'the run reports an error: %s' % ' '.join(str(part_of(note, 'message').get('text')).split())[:200]
    extracted = files_of(run, PREFIXES[language] + '/diagnostics/successfully-extracted-files')
    if not extracted:
        yield 'no file of the language was extracted'
    missing = files_of(run, PREFIXES[language] + '/baseline/expected-extracted-files') - extracted
    if missing:
        yield '%d expected file(s) were not extracted: %s' % (len(missing), ', '.join(sorted(map(str, missing))[:10]))


def severity(rule):
    """(is high, text) of a rule; None when it says nothing that can be read."""
    score = rule.get('security-severity')
    level = rule.get('problem.severity')
    if level not in SEVERITIES:
        return None
    if score is None:
        return level == 'error', level
    try:
        number = float(score)
    except (TypeError, ValueError):
        return None
    # Not a number and infinity compare as wrong here.
    if not 0.0 <= number <= 10.0:
        return None
    return number >= HIGH or level == 'error', '%s %s' % (level, score)


def place_of(run, rules, result):
    """(rule, path, line, is high, severity as text, why the finding cannot be placed or None)."""
    rule = result.get('ruleId', part_of(result, 'rule').get('id'))
    place = part_of((list_of(result, 'locations') or [{}])[0], 'physicalLocation')
    path = part_of(place, 'artifactLocation').get('uri')
    line = part_of(place, 'region').get('startLine')
    wrong = None
    known = severity(rules[rule]) if isinstance(rule, str) and rule in rules else None
    if known is None:
        wrong = 'the report describes no such rule'
    elif part_of(result, 'rule').get('id', rule) != rule or named_rule(run, result) not in (None, rule):
        wrong = 'it names two rules'
    elif not isinstance(path, str) or not path or type(line) is not int or line < 1:
        wrong = 'it names no line of a file'
    elif result.get('level', 'none') not in RESULT_LEVELS:
        wrong = 'its level is %r' % (result.get('level'),)
    high, text = known or (True, 'level %s' % result.get('level', '-'))
    if result.get('level') == 'error' and not high:
        high, text = True, text + ', level error'
    return rule, path if isinstance(path, str) else '?', line, high, text, wrong


def named_rule(run, result):
    """The rule a result refers to by its number, where it does: '?' for a number without a rule."""
    reference = part_of(result, 'rule')
    index = result.get('ruleIndex', reference.get('index'))
    if index is None:
        return None
    tool = part_of(run, 'tool')
    component = part_of(reference, 'toolComponent').get('index')
    parts = [part_of(tool, 'driver')] if component is None else list_of(tool, 'extensions')
    try:
        return list_of(parts[component or 0], 'rules')[index].get('id') if index >= 0 else '?'
    except (IndexError, TypeError):
        return '?'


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
    triage = load(argv[1])
    accepted = triage.get('accepted') if isinstance(triage, dict) else None
    if not isinstance(accepted, list):
        fail('%s has no list "accepted"' % argv[1])
    for entry in accepted:
        if not isinstance(entry, dict) or not all(
                isinstance(entry.get(key), str) and entry[key].strip() for key in ('rule', 'path', 'line', 'reason')):
            fail('%s: an entry without rule, path, line or reason: %r' % (argv[1], entry))
    # Entry of the triage list => the line it was used for.
    used = {}
    bad = 0
    found = reports(argv[0])
    print('| Language | Queries | Files | Findings | Open (high or not classified) |\n|---|---|---|---|---|')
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
        for problem in problems(language, run, rules):
            details.append('::error::%s: %s' % (language, problem))
            bad += 1
        open_high = 0
        for result in list_of(run, 'results'):
            rule, path, line, high, text, wrong = place_of(run, rules, result)
            here = None if wrong else source_line(root, path, line)
            match = next((i for i, entry in enumerate(accepted)
                          if (entry['rule'], entry['path'], entry['line'].strip()) == (rule, path, here)
                          and used.get(i, line) == line), None)
            if wrong:
                verdict = 'NOT CLASSIFIED: ' + wrong
                open_high += 1
            elif match is not None:
                used[match] = line
                verdict = 'accepted: ' + accepted[match]['reason']
            elif high:
                verdict = 'NOT TRIAGED'
                open_high += 1
            else:
                verdict = 'to look at'
            details.append('%s%s:%s: %s (%s) - %s' % ('::error::' if verdict.startswith('NOT ') else '- ',
                                                      path, line, rule, text, verdict))
        bad += open_high
        print('| %s | %d | %d | %d | %d |' % (language, len(rules), len(list_of(run, 'artifacts')),
                                             len(list_of(run, 'results')), open_high))
    print()
    for i, entry in enumerate(accepted):
        if i not in used:
            details.append('- the triage entry %s in %s matches no finding any more: remove it' % (entry['rule'], entry['path']))
    print('\n'.join(details) if details else 'No finding.')
    print('\nCodeQL: %s' % ('%d problem(s)' % bad if bad else 'all %d analyses ran, nothing high is open' % len(LANGUAGES)))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
