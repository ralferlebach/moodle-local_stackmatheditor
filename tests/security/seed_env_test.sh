#!/usr/bin/env bash
# The seed hand-over (CI-03): tests/playwright/seed-env.php turns the seed's JSON file into
# KEY=value lines only when every key and value is allowed and every required key is there.
# Run 48556955187 sourced the seed's whole stdout, and a line of Moodle's import output
# ("++ ...") ended the legacy job with "command not found". These cases prove that diagnosis,
# a hostile value, a bad key and a missing fixture are refused with exit 2 and print nothing, and
# that the workflows no longer source a seed's output.
#
#   bash tests/security/seed_env_test.sh
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
PLUGIN="$(cd "$HERE/../.." && pwd)"
SCRIPT="$PLUGIN/tests/playwright/seed-env.php"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
pass=0
fail=0

# case NAME EXPECTED-EXIT EXPECTED-STDOUT JSON [ARGS...]
case_ () {
    local name="$1" want="$2" wantout="$3" json="$4"
    shift 4
    printf '%s' "$json" > "$WORK/in.json"
    local out rc
    out="$(php "$SCRIPT" "$WORK/in.json" "$@" 2> "$WORK/err")"
    rc=$?
    if [ "$rc" = "$want" ] && [ "$out" = "$wantout" ]; then
        pass=$((pass + 1)); echo "  ok   $name (exit $rc)"
    else
        fail=$((fail + 1)); echo "  FAIL $name: exit $rc (want $want), stdout [$out] (want [$wantout]), stderr: $(head -c 300 "$WORK/err")"
    fi
}

echo "seed hand-over (tests/playwright/seed-env.php):"
case_ 'valid hand-over' 0 $'SME_BASE_URL=http://127.0.0.1:8000\nSME_COURSE_ID=2\nSME_USER_PASS=Test!2345\nSME_SEED_NA_TYPES=' \
    '{"SME_BASE_URL":"http://127.0.0.1:8000","SME_COURSE_ID":2,"SME_USER_PASS":"Test!2345","SME_SEED_NA_TYPES":""}' \
    --require=SME_BASE_URL,SME_COURSE_ID
case_ 'empty object (no AdaptiveQuiz module)' 0 '' '{}'
case_ 'diagnosis instead of JSON (the legacy CI failure)' 2 '' $'++ Success (0.67 seconds) ++\nexport SME_COURSE_ID=\'2\''
case_ 'a JSON list' 2 '' '["SME_COURSE_ID=2"]'
case_ 'key without the SME_ prefix' 2 '' '{"PATH":"/tmp","SME_COURSE_ID":2}'
case_ 'lower-case key' 2 '' '{"sme_course_id":2}'
case_ 'command substitution in a value' 2 '' '{"SME_USER_PASS":"$(touch /tmp/pwned)"}'
case_ 'backtick in a value' 2 '' '{"SME_USER_PASS":"`id`"}'
case_ 'quote in a value' 2 '' '{"SME_USER_PASS":"a'"'"'b"}'
case_ 'semicolon in a value' 2 '' '{"SME_USER_PASS":"a;b"}'
case_ 'line break in a value (a second $GITHUB_ENV entry)' 2 '' '{"SME_USER_PASS":"a\nSME_BASE_URL=http://evil.example"}'
case_ 'object as a value' 2 '' '{"SME_COURSE_ID":{"a":1}}'
case_ 'required fixture missing' 2 '' '{"SME_COURSE_ID":2}' --require=SME_COURSE_ID,SME_FREETEXT_CMID
case_ 'required fixture is 0 (not seeded)' 2 '' '{"SME_COURSE_ID":2,"SME_FREETEXT_CMID":0}' --require=SME_FREETEXT_CMID
out="$(php "$SCRIPT" "$WORK/none.json" 2>/dev/null)"; rc=$?
if [ "$rc" = 2 ] && [ -z "$out" ]; then pass=$((pass + 1)); echo "  ok   missing file (exit 2)"; else fail=$((fail + 1)); echo "  FAIL missing file: exit $rc"; fi

echo "workflows:"
# No workflow sources or evaluates a seed's output any more; each one hands over through seed-env.php.
for wf in playwright a11y-nvda load-jmeter load-k6; do
    f="$PLUGIN/.github/workflows/$wf.yml"
    if grep -qE '\. /tmp/sme-seed|source /tmp/sme-seed|eval .*seed' "$f"; then
        fail=$((fail + 1)); echo "  FAIL $wf.yml sources or evaluates a seed's output"
    elif ! grep -q 'seed-env.php' "$f"; then
        fail=$((fail + 1)); echo "  FAIL $wf.yml does not hand over through seed-env.php"
    else
        pass=$((pass + 1)); echo "  ok   $wf.yml hands over through seed-env.php"
    fi
done

echo "seed hand-over: $pass passed, $fail failed"
[ "$fail" = 0 ]
