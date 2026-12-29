#!/usr/bin/env bash
# Tests of the status checks main requires (#179): each is reported once and cannot be skipped
# (rule R7 of check_workflows.py), npm audit fails closed (.github/tools/npm_audit.py), and the
# CodeQL evaluation needs every language and names every high finding
# (.github/tools/codeql_findings.py). Both also refuse a result that contradicts itself or that they
# cannot place. npm is a stand-in here: the cases do not depend on the network.
#
# Run from the plugin root: bash tests/security/required_checks_test.sh
set -u
cd "$(dirname "$0")/../.." || exit 2
root="$PWD"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
pass=0
fail=0

# expect <what> <exit code> <text the output has> <command…>
expect() {
    local what="$1" want="$2" text="$3" out rc
    shift 3
    out="$("$@" 2>&1)"
    rc=$?
    if [ "$rc" -eq "$want" ] && grep -qF -- "$text" <<<"$out"; then
        pass=$((pass + 1)); printf 'ok    %s\n' "$what"
    else
        fail=$((fail + 1)); printf 'FAIL  %s (exit %s, wanted %s with "%s")\n%s\n' "$what" "$rc" "$want" "$text" "$out"
    fi
}

echo '# R7: the required checks of main'
rules="$root/.github/tools/check_workflows.py"
# copy: a repository with these workflows, changed by one sed expression in one file.
variant() {
    rm -rf "$work/repo"
    mkdir -p "$work/repo/.github"
    cp -r "$root/.github/workflows" "$work/repo/.github/workflows"
    if [ $# -eq 2 ]; then
        sed -i -E "$2" "$work/repo/.github/workflows/$1"
        if cmp -s "$root/.github/workflows/$1" "$work/repo/.github/workflows/$1"; then
            fail=$((fail + 1)); echo "FAIL  the variant changes nothing: $2"
        fi
    fi
}
in_repo() { (cd "$work/repo" && python3 -I "$rules"); }
main=moodle-plugin-ci-main.yml
variant
expect 'the workflows as they are' 0 '0 violation(s)' in_repo
variant moodle-plugin-ci-dev.yml 's/name: CI complete \(development\)/name: CI complete/'
expect 'a second "CI complete" in the development pipeline' 1 'R7 "CI complete" is reported by moodle-plugin-ci-dev.yml' in_repo
variant "$main" 's/name: npm audit$/name: Audit/'
expect 'a required check nobody reports' 1 'R7 "npm audit" is reported by no job' in_repo
variant "$main" '/name: Static rules/,/steps:/{/if: /d}'
expect 'an aggregate that is skipped when its jobs fail' 1 'job static-rules has needs without if: always()' in_repo
variant "$main" "s/^    name: Workflow lint/&\\n    if: github.actor != 'x'/"
expect 'a required job with a condition' 1 'job workflow-security has a condition' in_repo
variant "$main" 's/^    name: npm audit/&\n    continue-on-error: true/'
expect 'a required job excused from failing' 1 'job npm-audit is excused by continue-on-error' in_repo
variant codeql.yml '/pull_request:/,/schedule:/s/^      - main$/      - other/'
expect 'CodeQL not on pull requests to main' 1 '"CodeQL" does not run on every pull request to main' in_repo
variant codeql.yml "/pull_request:/,/schedule:/s/^    branches:/    paths:\\n      - 'amd\/**'\\n&/"
expect 'CodeQL with a path filter' 1 '"CodeQL" does not run on every pull request to main' in_repo
variant codeql.yml "s/github.event_name == 'pull_request' && 'CodeQL' \|\| format\('CodeQL \(\{0\}\)', github.event_name\)/github.event_name/"
expect 'CodeQL under another name' 1 'R7 "CodeQL" is reported by no job' in_repo

echo '# npm audit'
mkdir -p "$work/bin"
cat > "$work/bin/npm" <<'SH'
#!/usr/bin/env bash
# Stand-in: the answer and the exit code of the scope's directory name, or the default.
name="$(basename "$PWD")"
[ -f "$NPM_ANSWERS/$name" ] || name=default
echo x >> "$NPM_ANSWERS/calls"
cat "$NPM_ANSWERS/$name"
exit "$(cat "$NPM_ANSWERS/$name.rc" 2>/dev/null || echo 0)"
SH
chmod +x "$work/bin/npm"
# answer <python expression that changes the dictionary a of a real npm answer>; two findings with "hit()"
answer() {
    CHANGE="${1:-pass}" python3 -I - <<'PY'
import json, os
a = {'auditReportVersion': 2, 'vulnerabilities': {}, 'metadata': {
    'vulnerabilities': {'info': 0, 'low': 0, 'moderate': 0, 'high': 0, 'critical': 0, 'total': 0},
    'dependencies': {'prod': 1, 'dev': 1, 'optional': 0, 'peer': 0, 'peerOptional': 0, 'total': 1}}}
counts = a['metadata']['vulnerabilities']
found = a['vulnerabilities']
def hit():
    # A package with an advisory, and one that is affected through it.
    found['a'] = {'name': 'a', 'severity': 'high', 'via': [{'source': 1, 'severity': 'high',
                  'url': 'https://example.invalid/GHSA-x'}], 'fixAvailable': True}
    found['b'] = {'name': 'b', 'severity': 'low', 'via': ['a'], 'fixAvailable': False}
    counts.update(high=1, low=1, total=2)
exec(os.environ['CHANGE'])
print(json.dumps(a))
PY
}
clean="$(answer)"
tree() {
    rm -rf "$work/tree" "$work/answers"
    mkdir -p "$work/tree/tests/jest/amd-transform" "$work/tree/tests/playwright" "$work/answers"
    for scope in tests/jest tests/jest/amd-transform tests/playwright; do
        echo '{"packages":{"":{},"node_modules/a":{}}}' > "$work/tree/$scope/package-lock.json"
    done
    echo "$clean" > "$work/answers/default"
}
audit() { NPM_ANSWERS="$work/answers" NPM_AUDIT_PAUSE=0 PATH="$work/bin:$PATH" python3 -I "$root/.github/tools/npm_audit.py" "$work/tree"; }
tree
expect 'three clean scopes' 0 '| tests/playwright | browser tests (Playwright, NVDA) | 1 | 0 | 0 | 0 | 0 | 0 | clean |' audit
tree
answer "found['a'] = {'name': 'a', 'severity': 'low', 'via': [{'severity': 'low', 'url': 'https://example.invalid/GHSA-x'}], 'fixAvailable': True}; counts.update(low=1, total=1)" > "$work/answers/playwright"
echo 1 > "$work/answers/playwright.rc"
expect 'one advisory of low severity in one scope' 1 'tests/playwright: a (low) https://example.invalid/GHSA-x; fix: available' audit
expect '... is an advisory, not a failed audit' 0 '| tests/playwright | browser tests (Playwright, NVDA) | 1 | 0 | 0 | 0 | 1 | 0 | advisories |' \
    bash -c "$(declare -f audit); root='$root' work='$work'; audit; true"
answer 'hit()' > "$work/answers/playwright"
expect 'a finding through another one' 1 'tests/playwright: b (low) through a; fix: none' audit
tree
echo '{"message":"request to https://registry.npmjs.org failed","error":{"code":"ENOTFOUND"}}' > "$work/answers/default"
echo 1 > "$work/answers/default.rc"
expect 'a registry that does not answer' 2 'tests/jest could not be audited' audit
expect '... is asked three times per scope' 0 '9' wc -l "$work/answers/calls"
tree
answer "a['metadata'] = {}" > "$work/answers/default"
expect 'an answer without figures' 2 'an answer without figures' audit
# contradiction <what> <text> <change of the answer> [exit code of npm]
contradiction() {
    tree
    answer "$3" > "$work/answers/playwright"
    echo "${4:-0}" > "$work/answers/playwright.rc"
    expect "$1" 2 "tests/playwright could not be audited: $2" audit
}
contradiction 'a finding, a total of one and every severity zero' 'the severities do not add up to the total' \
    "hit(); counts.update(high=0, low=0, total=1)"
contradiction 'findings beside figures that are all zero' '0 high in the figures, 1 described' \
    "hit(); counts.update(high=0, low=0, total=0)"
contradiction 'figures without the findings' '1 high in the figures, 0 described' 'hit(); found.clear()' 1
contradiction 'no total' 'an answer without figures' "del counts['total']"
contradiction 'a severity nobody knows' 'an answer without figures' "counts['severe'] = 1"
contradiction 'a severity that is missing' 'an answer without figures' "del counts['info']"
contradiction 'negative figures that cancel each other out' 'figures that are no numbers of advisories' "counts.update(high=1, low=-1)"
contradiction 'true and false as figures' 'figures that are no numbers of advisories' "counts.update(high=False)"
contradiction 'a fraction' 'figures that are no numbers of advisories' "counts.update(high=0.0)"
contradiction 'figures as text' 'figures that are no numbers of advisories' "counts.update(high='0')"
contradiction 'a finding counted under another severity' '0 critical in the figures, 1 described' "hit(); found['a']['severity'] = 'critical'" 1
contradiction 'a finding with an unknown severity' "the finding a has the severity 'severe'" "hit(); found['a']['severity'] = 'severe'" 1
contradiction 'a finding without an advisory' 'the finding a has no advisory' "hit(); found['a']['via'] = []" 1
contradiction 'a finding through one that is not there' 'the finding b names a cause that is not in the answer' "hit(); found['b']['via'] = ['c']" 1
contradiction 'findings that are no object' 'an answer without findings' "a['vulnerabilities'] = []"
contradiction 'a report of another version' 'a report of version 1, not 2' "a['auditReportVersion'] = 1"
contradiction 'advisories with exit code 0' 'exit code 0 with 2 advisories' 'hit()'
contradiction 'an exit code npm audit does not have' 'exit code 7 with 0 advisories' pass 7
contradiction 'fewer packages looked at than the lock file has' '0 packages looked at, 1 in the lock file' \
    "a['metadata']['dependencies']['total'] = 0"
contradiction 'no word about the packages' 'None packages looked at, 1 in the lock file' "del a['metadata']['dependencies']"
contradiction 'an error beside clean figures' '{"code": "E500"}' "a['error'] = {'code': 'E500'}"
tree
echo '[]' > "$work/answers/playwright"
expect 'an answer that is no object' 2 'an answer that is no object' audit
tree
echo '{"packages":' > "$work/tree/tests/playwright/package-lock.json"
expect 'a lock file that cannot be read' 2 'tests/playwright could not be audited: the lock file cannot be read' audit
tree
echo '{"lockfileVersion":1,"dependencies":{}}' > "$work/tree/tests/playwright/package-lock.json"
expect 'a lock file without packages' 2 'tests/playwright could not be audited: the lock file has no packages' audit
tree
echo 1 > "$work/answers/default.rc"
expect 'an exit code that contradicts the figures' 2 'exit code 1 with 0 advisories' audit
tree
: > "$work/answers/default"
expect 'an empty answer' 2 'could not be audited' audit
tree
mkdir -p "$work/tree/tools/new" "$work/tree/tests/jest/node_modules/b"
cp "$work/tree/tests/jest/package-lock.json" "$work/tree/tests/jest/node_modules/b/"
cp "$work/tree/tests/jest/package-lock.json" "$work/tree/tools/new/"
expect 'a lock file nobody named (a dependency has one too, that is none)' 1 '::error::tools/new: a lock file without a scope' audit
tree
rm "$work/tree/tests/playwright/package-lock.json"
expect 'a scope whose lock file is gone' 1 'tests/playwright: the lock file is missing' audit

echo '# CodeQL'
# reports <python expression that changes the dictionary r of the three reports>
reports() {
    rm -rf "$work/sarif"; mkdir -p "$work/sarif" "$work/src"
    printf 'a\n  bad(1);\nb\nbad(1);\n' > "$work/src/x.js"
    CHANGE="${1:-pass}" python3 -I - "$work/sarif" <<'PY'
import json, os, sys
def result(rule, line=2):
    return {'ruleId': rule, 'locations': [{'physicalLocation': {'artifactLocation': {'uri': 'x.js'}, 'region': {'startLine': line}}}]}
r = {}
def note(name, *files):
    return {'descriptor': {'id': name}, 'level': 'none', 'message': {'text': ''}, 'locations': [
        {'physicalLocation': {'artifactLocation': {'uri': file}}} for file in files]}
for lang, prefix in (('actions', 'actions'), ('javascript-typescript', 'js'), ('python', 'py')):
    r[lang] = {'tool': {'driver': {'name': 'CodeQL'}, 'extensions': [{'rules': [
        {'id': 'high', 'properties': {'security-severity': '7.8', 'problem.severity': 'warning'}},
        {'id': 'error', 'properties': {'problem.severity': 'error'}},
        {'id': 'low', 'properties': {'security-severity': '5.0', 'problem.severity': 'warning'}}]}]},
        'artifacts': [{'location': {'uri': 'x.js'}}], 'results': [],
        'invocations': [{'executionSuccessful': True, 'toolExecutionNotifications': [
            note('%s/diagnostics/successfully-extracted-files' % prefix, 'x.js', 'y.js'),
            note('js/baseline/expected-extracted-files', *(['x.js'] if prefix == 'js' else ['other.js']))]}],
        'automationDetails': {'id': '/language:%s/' % lang}}
js = r['javascript-typescript']
rules = js['tool']['extensions'][0]['rules']
exec(os.environ['CHANGE'])
for lang, run in r.items():
    folder = os.path.join(sys.argv[1], 'codeql-' + lang)
    os.mkdir(folder)
    json.dump({'runs': [run]}, open(os.path.join(folder, lang + '.sarif'), 'w'))
PY
}
triage="$work/triage.json"
echo '{"accepted":[{"rule":"high","path":"x.js","line":"bad(1);","reason":"because"}]}' > "$triage"
findings() { python3 -I "$root/.github/tools/codeql_findings.py" "$work/sarif" "$triage" "$work/src"; }
reports
expect 'three analyses without a finding' 0 'all 3 analyses ran, nothing high is open' findings
expect '... an entry that matches nothing is named' 0 'matches no finding any more: remove it' findings
reports "del r['python']"
expect 'a language that was not analysed' 1 'python: 0 report(s), expected 1' findings
reports "r['python']['automationDetails'] = {'id': '/language:actions/'}"
expect 'a language reported twice, another missing' 1 'actions: 2 report(s), expected 1' findings
reports "r['python']['artifacts'] = []"
expect 'an analysis without files' 1 'python: no file was analysed' findings
reports "r['python']['tool']['extensions'] = []"
expect 'an analysis without queries' 1 'python: no query was run' findings
reports "r['actions']['invocations'][0]['executionSuccessful'] = False"
expect 'an analysis that failed' 1 'actions: the run does not say it was successful' findings
reports "del r['actions']['invocations'][0]['executionSuccessful']"
expect 'an analysis that does not say how it ended' 1 'actions: the run does not say it was successful' findings
reports "r['actions']['invocations'] = []"
expect 'an analysis without a run' 1 'actions: the run does not say it was successful' findings
reports "del js['results']"
expect 'a report without a list of results' 1 'javascript-typescript: the report has no list of results' findings
reports "js['results'] = ['bad']"
expect 'results that are none' 1 'javascript-typescript: the report has no list of results' findings
reports "js['invocations'][0]['toolExecutionNotifications'][0] = note('js/diagnostics/successfully-extracted-files', 'y.js')"
expect 'an expected file that was not extracted' 1 'javascript-typescript: 1 expected file(s) were not extracted: x.js' findings
reports "del js['invocations'][0]['toolExecutionNotifications']"
expect 'no word about the files' 1 'javascript-typescript: no file of the language was extracted' findings
reports "js['invocations'][0]['toolExecutionNotifications'].append({'level': 'error', 'message': {'text': 'query failed'}})"
expect 'an error during the analysis' 1 'javascript-typescript: the run reports an error: query failed' findings
reports "rules.append({'id': 'odd', 'properties': {'security-severity': 'nan', 'problem.severity': 'warning'}})"
expect 'a rule whose severity is no number' 1 'javascript-typescript: the rule odd has no severity that can be read' findings
reports "rules.append({'id': 'odd', 'properties': {'security-severity': '1.0'}})"
expect 'a rule without a problem severity' 1 'javascript-typescript: the rule odd has no severity that can be read' findings
reports "rules.append({'id': 'lines', 'properties': {'kind': 'metric'}})"
expect 'a query that only counts has none' 0 'all 3 analyses ran, nothing high is open' findings
reports "r['actions']['tool']['driver']['name'] = 'Other'"
expect 'a report of another tool' 1 "comes from 'Other'" findings
reports "js['results'] = [result('high')]"
expect 'a high finding that was looked at' 0 'accepted: because' findings
reports "js['results'] = [result('high', 1)]"
expect 'the same rule on another line' 1 'x.js:1: high (warning 7.8) - NOT TRIAGED' findings
reports "js['results'] = [result('error')]"
expect 'a finding of severity error' 1 'x.js:2: error (error) - NOT TRIAGED' findings
reports "js['results'] = [result('low')]"
expect 'a finding below the threshold is listed' 0 'x.js:2: low (warning 5.0) - to look at' findings
reports "js['results'] = [result('low'), result('low', 3)]"
expect '... each one by itself' 0 'x.js:3: low (warning 5.0) - to look at' findings
# finding <what> <text> <change of the finding x of the rule "high" on the accepted line>
finding() {
    reports "x = result('high'); js['results'] = [x]; $3"
    expect "$1" 1 "$2" findings
}
finding 'a rule the report does not describe, level error' \
    'x.js:2: unknown (level error) - NOT CLASSIFIED: the report describes no such rule' "x['ruleId'] = 'unknown'; x['level'] = 'error'"
finding '... without a level' 'NOT CLASSIFIED: the report describes no such rule' "x['ruleId'] = 'unknown'"
finding 'a finding without a rule' 'NOT CLASSIFIED: the report describes no such rule' "del x['ruleId']"
finding 'a low rule, but the finding is an error' 'x.js:2: low (warning 5.0, level error) - NOT TRIAGED' \
    "x['ruleId'] = 'low'; x['level'] = 'error'"
finding 'two names for one rule' 'NOT CLASSIFIED: it names two rules' "x['rule'] = {'id': 'low'}"
finding 'the number of another rule' 'NOT CLASSIFIED: it names two rules' \
    "x['rule'] = {'id': 'high', 'index': 2, 'toolComponent': {'index': 0}}"
finding 'the number of no rule' 'NOT CLASSIFIED: it names two rules' "x['ruleIndex'] = 9"
finding 'an unknown level' "NOT CLASSIFIED: its level is 'fatal'" "x['level'] = 'fatal'"
finding 'a finding without a place' 'NOT CLASSIFIED: it names no line of a file' "x['locations'] = []"
finding 'a finding without a line' 'NOT CLASSIFIED: it names no line of a file' \
    "del x['locations'][0]['physicalLocation']['region']"
finding 'the accepted text on a second line' 'x.js:4: high (warning 7.8) - NOT TRIAGED' \
    "js['results'].append(result('high', 4))"
reports "x = result('high'); x.update(ruleIndex=0, rule={'id': 'high', 'index': 0, 'toolComponent': {'index': 0}}, level='warning'); js['results'] = [x, x]"
expect 'the accepted finding with every reference that fits, twice on its line' 0 'accepted: because' findings
echo '[]' > "$work/sarif/codeql-python/python.sarif"
expect 'a file that is no report' 2 'is no SARIF report with a run' findings
echo '{"runs":[]}' > "$work/sarif/codeql-python/python.sarif"
expect 'a report without a run' 2 'is no SARIF report with a run' findings
reports
echo '{"accepted":["high"]}' > "$triage"
expect 'a triage entry that is no entry' 2 'an entry without rule, path, line or reason' findings
echo '{"accepted":[{"rule":"high","path":"x.js","line":"bad(1);","reason":" "}]}' > "$triage"
expect 'an accepted finding without a reason' 2 'an entry without rule, path, line or reason' findings
echo '{}' > "$triage"
expect 'a triage list without entries' 2 'has no list "accepted"' findings
echo '# The repository: the triage list names lines that exist'
python3 -I - <<'PY'
import json, sys
bad = [e for e in json.load(open('.github/codeql/triage.json'))['accepted']
       if e['line'].strip() not in (line.strip() for line in open(e['path'], encoding='utf-8'))]
print(bad)
sys.exit(1 if bad else 0)
PY
if [ $? -eq 0 ]; then pass=$((pass + 1)); echo 'ok    every accepted line is in its file'; else fail=$((fail + 1)); echo 'FAIL  a triage entry without its line'; fi

echo "required checks: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
