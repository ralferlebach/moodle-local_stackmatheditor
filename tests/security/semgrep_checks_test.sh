#!/usr/bin/env bash
# Tests of the Semgrep gate (#122 D03): the rule tests and the full scan pass on the plugin, and
# the gate goes red - never green - for an isolated finding in shipped code, an inline exception
# without a reason, a broken rule, a failing rule test, a changed registry rule file and a scan
# that cannot run.
#
#   SEMGREP_RULES_DIR=<semgrep-rules at registry.lock> bash tests/security/semgrep_checks_test.sh
#
# Runs from any directory; needs semgrep (SEMGREP=<binary> to choose one) and git.
set -u
root="$(cd "$(dirname "$0")/../.." && pwd)"
run="$root/.github/semgrep/run-semgrep.sh"
: "${SEMGREP_RULES_DIR:?SEMGREP_RULES_DIR not set}"
tmp="$(mktemp -d)"
probes=()
cleanup() {
    rm -rf "$tmp"
    for p in "${probes[@]}"; do rm -f "$p"; done
}
trap cleanup EXIT
fail=0
pass=0
expect() {
    local want="$1" name="$2"; shift 2
    "$@" >"$tmp/out" 2>&1
    local rc=$?
    if [ "$rc" -eq "$want" ]; then
        pass=$((pass + 1)); printf 'ok    %s (exit %s)\n' "$name" "$rc"
    else
        fail=$((fail + 1)); printf 'FAIL  %s (exit %s, wanted %s)\n' "$name" "$rc" "$want"; tail -25 "$tmp/out"
    fi
}
names() {
    # names <pattern> <label>: the last run's output must contain the pattern.
    if grep -q "$1" "$tmp/out"; then
        pass=$((pass + 1)); printf 'ok    %s\n' "$2"
    else
        fail=$((fail + 1)); printf 'FAIL  %s: "%s" not in the output\n' "$2" "$1"
    fi
}

echo '# Semgrep is installed without the Python packages of its command line (#164)'
only_semgrep() {
    # only_semgrep <requirements.txt>: one pinned package, Semgrep.
    [ "$(sed -nE 's/^([A-Za-z0-9_.-]+)(\[[^]]*\])?[ =<>~!].*/\1/p' "$1")" = semgrep ]
}
expect 0 'requirements.txt pins Semgrep and nothing else' only_semgrep "$root/.github/semgrep/requirements.txt"
{ cat "$root/.github/semgrep/requirements.txt"; echo 'mcp==1.29.0 --hash=sha256:0'; } > "$tmp/two-packages"
expect 1 'a second package is refused' only_semgrep "$tmp/two-packages"

echo '# The gate passes on the plugin'
expect 0 'rule tests (positive and negative cases)' bash "$run" rules "$tmp/r-rules"
expect 0 'full scan of the plugin' bash "$run" scan "$tmp/r-scan"
test -s "$tmp/r-scan/semgrep-shipped.json" && test -s "$tmp/r-scan/semgrep-shipped.sarif" \
    && { pass=$((pass + 1)); echo 'ok    JSON and SARIF reports written'; } \
    || { fail=$((fail + 1)); echo 'FAIL  reports missing'; }
expect 0 'vendored MathQuill inventory' bash "$run" vendor "$tmp/r-vendor"
if grep -q 'mathquill\.min\.js' "$tmp/r-vendor/semgrep-vendor.sarif"; then
    pass=$((pass + 1)); echo 'ok    the minified build is scanned as JavaScript'
else
    fail=$((fail + 1)); echo 'FAIL  no finding in the minified build: not scanned as JavaScript'
fi

echo '# A finding in shipped code is red'
probe="$root/amd/src/zz_semgrep_probe.js"
probes+=("$probe")
printf "define([], function() {\n    return function(el) {\n        el.innerHTML = window.location.hash;\n    };\n});\n" > "$probe"
expect 1 'DOM-XSS probe in amd/src' bash "$run" scan "$tmp/r-probe-js"
names 'zz_semgrep_probe.js' 'the report names the JS probe'
test -s "$tmp/r-probe-js/semgrep-shipped.json" && test -s "$tmp/r-probe-js/semgrep-shipped.sarif" \
    && { pass=$((pass + 1)); echo 'ok    reports written on failure'; } \
    || { fail=$((fail + 1)); echo 'FAIL  no reports on failure'; }
rm -f "$probe"
probe="$root/classes/zz_semgrep_probe.php"
probes+=("$probe")
printf "<?php\nfunction zz_semgrep_probe() {\n    global \$DB;\n    \$n = optional_param('n', '', PARAM_RAW);\n    return \$DB->get_records_sql(\"SELECT id FROM {user} WHERE username = '\" . \$n . \"'\");\n}\n" > "$probe"
expect 1 'SQL probe in classes' bash "$run" scan "$tmp/r-probe-php"
names 'sme-moodle-sql-taint' 'the report names the SQL rule'
rm -f "$probe"

echo '# An exception without a reason is red'
probe="$root/amd/src/zz_semgrep_probe.js"
printf "define([], function() {\n    return function(el, html) {\n        var x = 1;\n        // nosemgrep: sme-dom-xss-html-sink, insecure-innerhtml, insecure-document-method\n        el.innerHTML = html + x;\n    };\n});\n" > "$probe"
expect 1 'nosemgrep without a reason' bash "$run" scan "$tmp/r-probe-noreason"
names 'MISSING REASON' 'the inventory names the exception'
rm -f "$probe"

echo '# Broken rules and failing rule tests are red'
mkdir -p "$tmp/broken" "$tmp/failing"
cp "$root"/.github/semgrep/rules/* "$tmp/broken/"
printf 'rules:\n  - id: sme-broken\n    message: m\n    severity: ERROR\n    languages: [php]\n    pattern: $DB->(\n' > "$tmp/broken/broken.yaml"
expect 2 'broken rule: validation' env SEMGREP_LOCAL_RULES="$tmp/broken" bash "$run" rules "$tmp/r-broken"
expect 2 'broken rule: scan' env SEMGREP_LOCAL_RULES="$tmp/broken" bash "$run" scan "$tmp/r-broken-scan"
cp "$root"/.github/semgrep/rules/* "$tmp/failing/"
printf '\nfunction zz_unmatched() {\n    // ruleid: sme-moodle-sql-taint\n    return 1;\n}\n' >> "$tmp/failing/moodle-sql.php"
expect 1 'rule test expecting a finding that does not come' env SEMGREP_LOCAL_RULES="$tmp/failing" bash "$run" rules "$tmp/r-failing"

echo '# A scan that cannot run is red'
expect 2 'registry snapshot missing' env SEMGREP_RULES_DIR="$tmp/none" bash "$run" scan "$tmp/r-norules"
cp -r "$SEMGREP_RULES_DIR" "$tmp/changed-rules"
first="$(grep -E '^[0-9a-f]{64}  ' "$root/.github/semgrep/registry.lock" | head -1 | cut -d' ' -f3)"
echo '# changed' >> "$tmp/changed-rules/$first"
expect 2 'registry rule file changed' env SEMGREP_RULES_DIR="$tmp/changed-rules" bash "$run" scan "$tmp/r-changed"
# A stand-in whose SARIF run fails: the JSON run alone is not enough.
{
    echo '#!/usr/bin/env bash'
    echo 'case " $* " in *" --sarif "*) exit 2 ;; esac'
    printf 'exec %q "$@"\n' "$(command -v "${SEMGREP:-semgrep}")"
} > "$tmp/no-sarif"
chmod 755 "$tmp/no-sarif"
expect 2 'the SARIF run fails' env SEMGREP="$tmp/no-sarif" bash "$run" scan "$tmp/r-nosarif"
# A stand-in that reports nothing in JSON, as an engine that lost its results would.
{
    echo '#!/usr/bin/env bash'
    printf 'engine=%q\n' "$(command -v "${SEMGREP:-semgrep}")"
    echo 'case " $* " in'
    echo '    *" --json "*) echo "{\"results\": [], \"errors\": [], \"paths\": {\"scanned\": [\"version.php\"]}}" ;;'
    echo '    *) exec "$engine" "$@" ;;'
    echo 'esac'
} > "$tmp/no-results"
chmod 755 "$tmp/no-results"
expect 2 'the JSON report lost the findings' env SEMGREP="$tmp/no-results" bash "$run" scan "$tmp/r-noresults"
names 'do not agree' 'the two reports are compared'
# A rule that shares its id with another one is left out by the engine; the count notices.
mkdir -p "$tmp/twice"
cp "$root"/.github/semgrep/rules/* "$tmp/twice/"
sed 's/id: sme-moodle-sql-taint/id: eval-use/' "$root/.github/semgrep/rules/moodle-sql.yaml" > "$tmp/twice/moodle-sql.yaml"
expect 2 'a rule is left out by the engine' env SEMGREP_LOCAL_RULES="$tmp/twice" bash "$run" scan "$tmp/r-twice"
names 'rules given' 'the rules used are compared with the rules given'
expect 2 'semgrep missing' env SEMGREP="$tmp/no-semgrep" bash "$run" scan "$tmp/r-nosemgrep"
expect 2 'unknown mode' bash "$run" nonsense "$tmp/r-nonsense"
expect 2 'summary of a missing report' python3 -I "$root/.github/semgrep/semgrep_summary.py" "$tmp/none.json"

echo "semgrep checks: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
