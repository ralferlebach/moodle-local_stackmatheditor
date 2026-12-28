#!/usr/bin/env bash
# Tests of the status checks main requires (#179): each is reported once and cannot be skipped
# (rule R7 of check_workflows.py), npm audit fails closed (.github/tools/npm_audit.py), and the
# CodeQL evaluation needs every language and names every high finding
# (.github/tools/codeql_findings.py). npm is a stand-in here: the cases do not depend on the network.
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
clean='{"vulnerabilities":{},"metadata":{"vulnerabilities":{"info":0,"low":0,"moderate":0,"high":0,"critical":0,"total":0}}}'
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
echo '{"vulnerabilities":{"a":{"severity":"low","via":[{"url":"https://example.invalid/GHSA-x"}],"fixAvailable":true}},"metadata":{"vulnerabilities":{"info":0,"low":1,"moderate":0,"high":0,"critical":0,"total":1}}}' > "$work/answers/playwright"
echo 1 > "$work/answers/playwright.rc"
expect 'one advisory of low severity in one scope' 1 'tests/playwright: a (low) https://example.invalid/GHSA-x; fix: available' audit
tree
echo '{"message":"request to https://registry.npmjs.org failed","error":{"code":"ENOTFOUND"}}' > "$work/answers/default"
echo 1 > "$work/answers/default.rc"
expect 'a registry that does not answer' 2 'tests/jest could not be audited' audit
expect '... is asked three times per scope' 0 '9' wc -l "$work/answers/calls"
tree
echo '{"metadata":{}}' > "$work/answers/default"
expect 'an answer without figures' 2 'an answer without figures' audit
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
    printf 'a\n  bad(1);\nb\n' > "$work/src/x.js"
    CHANGE="${1:-pass}" python3 -I - "$work/sarif" <<'PY'
import json, os, sys
def result(rule, line=2):
    return {'ruleId': rule, 'locations': [{'physicalLocation': {'artifactLocation': {'uri': 'x.js'}, 'region': {'startLine': line}}}]}
r = {}
for lang in ('actions', 'javascript-typescript', 'python'):
    r[lang] = {'tool': {'driver': {'name': 'CodeQL'}, 'extensions': [{'rules': [
        {'id': 'high', 'properties': {'security-severity': '7.8', 'problem.severity': 'warning'}},
        {'id': 'error', 'properties': {'problem.severity': 'error'}},
        {'id': 'low', 'properties': {'security-severity': '5.0', 'problem.severity': 'warning'}}]}]},
        'artifacts': [{}], 'invocations': [{'executionSuccessful': True}], 'results': [],
        'automationDetails': {'id': '/language:%s/' % lang}}
js = r['javascript-typescript']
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
expect 'an analysis that failed' 1 'actions: the run says it was not successful' findings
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
