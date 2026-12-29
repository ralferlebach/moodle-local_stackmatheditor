#!/usr/bin/env bash
# Tests of the workflow rules (#124, OSPS-BR-01.01/01.03): the checker accepts the good fixture and
# refuses each bad one for its own rule; the ref validator accepts plain refs and refuses
# options, revision syntax and shell metacharacters; the repository's own workflows pass.
#
# Run from the plugin root: bash tests/security/workflow_checks_test.sh
set -u
cd "$(dirname "$0")/../.."
fail=0
pass=0
expect() {
    local want="$1"; shift
    "$@" >/tmp/wfcheck.out 2>&1
    local rc=$?
    if [ "$rc" -eq "$want" ]; then
        pass=$((pass + 1)); printf 'ok    %s\n' "$*"
    else
        fail=$((fail + 1)); printf 'FAIL  %s (exit %s, wanted %s)\n' "$*" "$rc" "$want"; cat /tmp/wfcheck.out
    fi
}
checker=".github/tools/check_workflows.py"
fx="tests/security/workflows"
expect 0 python3 -I "$checker" "$fx/good.yml"
for rule in run-expression:R2 unpinned:R1 pinned-without-version:R1 top-write:R3 no-permissions:R3 \
            persisted-credentials:R4 pull-request-target:R5 inline-run:R2 job-write:R6; do
    file="${rule%%:*}"; code="${rule##*:}"
    expect 1 python3 -I "$checker" "$fx/bad-$file.yml"
    if ! grep -q " $code " /tmp/wfcheck.out; then
        fail=$((fail + 1)); printf 'FAIL  bad-%s.yml not refused for %s\n' "$file" "$code"
    fi
done
expect 2 python3 -I "$checker" "$fx/does-not-exist.yml"
# The repository's workflows.
expect 0 python3 -I "$checker"
# #179: the CodeQL upload permission belongs to one job of one workflow. The same right in another
# job or another workflow, and any further right in that job, is refused.
allow="$(mktemp -d)"
trap 'rm -rf "$allow"' EXIT
write_case() {
    # write_case <expected exit> <name> <file name> <sed script on codeql.yml>
    sed "$4" .github/workflows/codeql.yml > "$allow/$3"
    if [ "$1" -eq 1 ] && cmp -s "$allow/$3" .github/workflows/codeql.yml && [ "$3" = codeql.yml ]; then
        fail=$((fail + 1)); printf 'FAIL  %s: the case changes nothing\n' "$2"; return
    fi
    python3 -I "$checker" "$allow/$3" >/tmp/wfcheck.out 2>&1
    if [ $? -eq "$1" ] && { [ "$1" -eq 0 ] || grep -q ' R6 ' /tmp/wfcheck.out; }; then
        pass=$((pass + 1)); printf 'ok    R6: %s\n' "$2"
    else
        fail=$((fail + 1)); printf 'FAIL  R6: %s\n' "$2"; cat /tmp/wfcheck.out
    fi
    rm -f "$allow/$3"
}
write_case 0 "codeql.yml, job analyze, security-events" codeql.yml ''
write_case 1 "a further write right in that job" codeql.yml 's/^      actions: read$/      actions: write/'
write_case 1 "the same right in another workflow" other.yml ''
write_case 1 "the same right in another job of codeql.yml" codeql.yml 's/^  analyze:$/  scan:/; s/needs: \[analyze\]/needs: [scan]/; s/needs\.analyze\./needs.scan./'
# The inventory lists every expression with its trust boundary.
python3 -I "$checker" --inventory > /tmp/wfinventory.tsv
if grep -q $'\trun\t' /tmp/wfinventory.tsv; then
    fail=$((fail + 1)); echo 'FAIL  inventory: an expression is used inside run'
else
    pass=$((pass + 1)); echo 'ok    inventory: no expression inside run'
fi
# #132 D01: every Coveralls upload of a report is preceded, in its job, by check-upload with the
# same flag and file (a report of another commit or under the other flag never goes up).
for wf in .github/workflows/moodle-plugin-ci-dev.yml .github/workflows/moodle-plugin-ci-main.yml; do
    if python3 -I - "$wf" <<'PY'
import re, sys
text = open(sys.argv[1]).read()
uploads = re.findall(r'coverallsapp/github-action@[^\n]*\n(?:[^\n]*\n){0,3}?\s+file: (\S+)\n\s+format: \S+\n\s+flag-name: (\S+)', text)
ok = len(uploads) == 2 and {f for _, f in uploads} == {'phpunit-moodle45', 'jest'}
for file, flag in uploads:
    check = re.search(r'check-upload --flag=' + re.escape(flag) + r' --file=' + re.escape(file) + r'\s', text)
    upload = text.find('file: ' + file)
    ok = ok and check is not None and check.start() < upload
sys.exit(0 if ok else 1)
PY
    then pass=$((pass + 1)); echo "ok    $wf: both Coveralls uploads checked for flag, file and commit"
    else fail=$((fail + 1)); echo "FAIL  $wf: a Coveralls upload without check-upload of its flag and file"
    fi
done
# The release ref validator.
for ref in v1.4.0 refs/tags/v1.4.0 development 192f827de6ee65beb5fbc7beea3d35101b6c8cc4 feature/x-1.2; do
    expect 0 bash .github/tools/valid-ref.sh "$ref"
done
for ref in '' '-oops' '--upload-pack=x' 'a;id' '$(id)' '`id`' 'v1..v2' 'HEAD~1' 'main^' 'a b' "x'y" \
           'refs/heads/' 'x.lock' 'a//b' '/abs' 'v1@{0}' 'x:y' "$(printf 'a\nb')"; do
    expect 1 bash .github/tools/valid-ref.sh "$ref"
done
echo "workflow checks: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
