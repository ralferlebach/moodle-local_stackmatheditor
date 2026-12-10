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
# The inventory lists every expression with its trust boundary.
python3 -I "$checker" --inventory > /tmp/wfinventory.tsv
if grep -q $'\trun\t' /tmp/wfinventory.tsv; then
    fail=$((fail + 1)); echo 'FAIL  inventory: an expression is used inside run'
else
    pass=$((pass + 1)); echo 'ok    inventory: no expression inside run'
fi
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
