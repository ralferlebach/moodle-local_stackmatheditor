#!/usr/bin/env bash
# Semgrep for local_stackmatheditor (#122). Local analysis only: no login, no upload, no metrics.
#
#   SEMGREP_RULES_DIR=<semgrep-rules checkout> bash .github/semgrep/run-semgrep.sh <mode> [report-dir]
#
# Modes:
#   rules   validate every loaded rule and run the rule tests in .github/semgrep/rules
#           (positive "ruleid:" and negative "ok:" cases); any failure is red.
#   scan    full scan of the plugin with the local Moodle rules and the pinned registry snapshot
#           (registry.lock). Scope: everything not listed in .semgrepignore. Findings in code the
#           release archive ships are blocking (semgrep --error --strict: exit 1 on a finding,
#           non-zero on a rule or scan error); findings in development code (export-ignore:
#           tests/playwright, tests/jest, tools, .github, ...) are reported, not blocking.
#   vendor  inventory scan of the vendored MathQuill build (thirdparty/): reported, not blocking;
#           a scan error is red.
# Reports (JSON, SARIF, scope inventory) are written to report-dir also when a run fails.
# Exit: 0 green, 1 blocking finding or failed rule test, 2 tool/setup/scan error.
set -u
mode="${1:-scan}"
reports="${2:-${RUNNER_TEMP:-/tmp}/semgrep-reports}"
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
# The plugin's own rules and their tests; the negative tests point this at broken copies.
local="${SEMGREP_LOCAL_RULES:-$here/rules}"
export SEMGREP_SEND_METRICS=off
export SEMGREP_ENABLE_VERSION_CHECK=0
semgrep="${SEMGREP:-semgrep}"
common=(--metrics=off --disable-version-check --no-rewrite-rule-ids)
mkdir -p "$reports" || exit 2
command -v "$semgrep" >/dev/null 2>&1 || { echo "run-semgrep: semgrep not found" >&2; exit 2; }
echo "run-semgrep: mode=$mode, $("$semgrep" --version 2>/dev/null)"

# The registry snapshot: the pinned commit and the hash of every rule file.
# scan_files <target-list> <report> [option...]: scan the files of the list into <report>.json and
# <report>.sarif; the log goes to <report>.log. The engine writes one format per run (it accepts
# --json-output and writes nothing), so it runs twice. The JSON run decides (--error). The SARIF run
# has no --error, because there the engine counts the findings with a reasoned exception as well; it
# has to end well, to hold as many findings without an exception as the JSON report, and to name every
# rule that was given: a rule the engine leaves out is an error, not a smaller scan.
scan_files() {
    local targets="$1" report="$2" rc option options=()
    shift 2
    xargs -d '\n' -a "$targets" "$semgrep" scan "${common[@]}" --no-git-ignore --max-target-bytes=0 "$@" \
        --config "$local" "${registry[@]}" --json > "$report.json" 2> "$report.log"
    rc=$?
    for option in "$@"; do
        [ "$option" = --error ] || options+=("$option")
    done
    if ! xargs -d '\n' -a "$targets" "$semgrep" scan "${common[@]}" --no-git-ignore --max-target-bytes=0 \
        "${options[@]}" --config "$local" "${registry[@]}" --sarif > "$report.sarif" 2>> "$report.log"; then
        echo "run-semgrep: the SARIF run of $report failed" >&2
        return 2
    fi
    if ! python3 -I - "$report.json" "$report.sarif" "$reports/semgrep-rules-loaded.txt" <<'PY'
import json, sys
found = len(json.load(open(sys.argv[1]))['results'])
runs = json.load(open(sys.argv[2]))['runs']
sarif = sum(1 for run in runs for result in run['results'] if not result.get('suppressions'))
if not runs or sarif != found:
    sys.exit('JSON: %d findings, SARIF: %d' % (found, sarif))
given = sorted(open(sys.argv[3]).read().split())
used = sorted(rule['id'] for run in runs for rule in run['tool']['driver']['rules'])
if used != given:
    sys.exit('%d rules given, %d used: %s' % (len(given), len(used), ' '.join(set(given) ^ set(used)) or 'one id twice'))
PY
    then
        echo "run-semgrep: the reports of $report do not agree with each other or with the rules" >&2
        return 2
    fi
    return "$rc"
}

registry=()
load_registry() {
    local dir="${SEMGREP_RULES_DIR:-}"
    if [ -z "$dir" ] || [ ! -d "$dir" ]; then
        echo "run-semgrep: SEMGREP_RULES_DIR does not name a semgrep-rules checkout" >&2
        return 2
    fi
    local want have
    want="$(sed -n 's/^commit //p' "$here/registry.lock")"
    have="$(git -C "$dir" rev-parse HEAD 2>/dev/null)"
    if [ "$want" != "$have" ]; then
        echo "run-semgrep: semgrep-rules at ${have:-?}, registry.lock pins $want" >&2
        return 2
    fi
    if ! (cd "$dir" && grep -E '^[0-9a-f]{64}  ' "$here/registry.lock" | sha256sum --quiet -c -); then
        echo "run-semgrep: a registry rule file differs from registry.lock" >&2
        return 2
    fi
    # Two rules of the snapshot share their id with another one (md5-used-as-password for PHP and for
    # JavaScript, two tainted-exec). The engine keeps one rule per id, so the later file is read
    # from a copy in which its id starts with its place: php.lang.security.md5-used-as-password.
    local f id seen=" "
    rm -rf "$reports/semgrep-renamed-rules"
    while read -r _ f; do
        id="$(sed -n 's/^ *- id: *//p' "$dir/$f" | head -1)"
        if [[ "$seen" == *" $id "* ]]; then
            mkdir -p "$reports/semgrep-renamed-rules/$(dirname "$f")"
            sed -E "s#^( *- id: *)#\\1$(dirname "$f" | tr / .).#" "$dir/$f" > "$reports/semgrep-renamed-rules/$f"
            registry+=(--config "$reports/semgrep-renamed-rules/$f")
        else
            registry+=(--config "$dir/$f")
        fi
        seen+="$id "
    done < <(grep -E '^[0-9a-f]{64}  ' "$here/registry.lock")
    echo "run-semgrep: registry snapshot $want, ${#registry[@]} options for $(grep -cE '^[0-9a-f]{64}  ' "$here/registry.lock") rule files"
}

# Every rule id the run loads, for the report.
list_rules() {
    { cat "$local"/*.yaml; for ((i = 1; i < ${#registry[@]}; i += 2)); do cat "${registry[$i]}"; done; } \
        | sed -n 's/^ *- id: *//p' | sort > "$reports/semgrep-rules-loaded.txt"
    echo "run-semgrep: $(wc -l < "$reports/semgrep-rules-loaded.txt") rules loaded"
}

case "$mode" in
rules)
    load_registry || exit 2
    "$semgrep" --validate "${common[@]}" --config "$local" "${registry[@]}" \
        > "$reports/semgrep-validate.log" 2>&1
    rc=$?
    cat "$reports/semgrep-validate.log"
    if [ "$rc" -ne 0 ]; then
        echo "run-semgrep: rule validation failed (exit $rc)" >&2
        exit 2
    fi
    "$semgrep" --test "${common[@]}" --strict "$local" 2>&1 | tee "$reports/semgrep-rule-tests.log"
    rc=${PIPESTATUS[0]}
    grep -q 'All tests passed' "$reports/semgrep-rule-tests.log" || rc=1
    [ "$rc" -eq 0 ] || { echo "run-semgrep: rule tests failed" >&2; exit 1; }
    ;;
scan)
    load_registry || exit 2
    list_rules
    cd "$root" || exit 2
    # The scope: what .semgrepignore leaves, split by what the release archive ships.
    if ! "$semgrep" scan --x-ls --no-git-ignore "${common[@]}" . > "$reports/semgrep-targets.txt" 2>"$reports/semgrep-ls.err"; then
        cat "$reports/semgrep-ls.err" >&2
        exit 2
    fi
    # git archive leaves out a file when the file or one of its directories is export-ignore.
    python3 -I "$here/split_targets.py" "$reports/semgrep-targets.txt" \
        "$reports/semgrep-targets-shipped.txt" "$reports/semgrep-targets-dev.txt" || exit 2
    shipped=$(wc -l < "$reports/semgrep-targets-shipped.txt")
    dev=$(wc -l < "$reports/semgrep-targets-dev.txt")
    echo "run-semgrep: $shipped shipped and $dev development files in scope"
    if [ "$shipped" -eq 0 ]; then
        echo "run-semgrep: nothing to scan - an empty scan is not a green scan" >&2
        exit 2
    fi
    # Every inline exception, with the reason that must stand directly above it.
    python3 -I "$here/nosemgrep_inventory.py" "$reports/semgrep-targets.txt" > "$reports/semgrep-exceptions.tsv"
    inv=$?
    cat "$reports/semgrep-exceptions.tsv"
    # Blocking: shipped code.
    scan_files "$reports/semgrep-targets-shipped.txt" "$reports/semgrep-shipped" --error --strict
    rc=$?
    # xargs reports 123 when the command exited 1-125, 124/125/126/127 for its own failures.
    [ "$rc" -eq 123 ] && rc=1
    # Reported: development code (no --error).
    if [ "$dev" -gt 0 ]; then
        scan_files "$reports/semgrep-targets-dev.txt" "$reports/semgrep-dev" --strict
        drc=$?
    else
        drc=0
    fi
    python3 -I "$here/semgrep_summary.py" "$reports/semgrep-shipped.json" "$reports/semgrep-dev.json"
    src=$?
    if [ "$rc" -ne 0 ] && [ "$rc" -ne 1 ]; then
        tail -20 "$reports/semgrep-shipped.log" >&2
        echo "run-semgrep: scan of shipped code failed (exit $rc)" >&2
        exit 2
    fi
    if [ "$drc" -ne 0 ] || [ "$src" -eq 2 ]; then
        tail -20 "$reports/semgrep-dev.log" >&2
        echo "run-semgrep: scan of development code failed (exit $drc)" >&2
        exit 2
    fi
    [ "$inv" -eq 0 ] || { echo "run-semgrep: an inline exception has no reason" >&2; exit 1; }
    [ "$rc" -eq 0 ] || { echo "run-semgrep: blocking findings in shipped code" >&2; exit 1; }
    ;;
vendor)
    load_registry || exit 2
    list_rules
    cd "$root" || exit 2
    ls thirdparty/mathquill/*.js > "$reports/semgrep-vendor-targets.txt" 2>/dev/null
    [ -s "$reports/semgrep-vendor-targets.txt" ] || { echo "run-semgrep: no vendored MathQuill" >&2; exit 2; }
    # .semgrepignore excludes thirdparty/ from the plugin scan; here the files are named directly.
    # The engine does not take ".min.js" for JavaScript by itself.
    scan_files "$reports/semgrep-vendor-targets.txt" "$reports/semgrep-vendor" --x-ignore-semgrepignore-files \
        --scan-unknown-extensions
    rc=$?
    python3 -I "$here/semgrep_summary.py" "$reports/semgrep-vendor.json"
    src=$?
    if [ "$rc" -ne 0 ] || [ "$src" -eq 2 ]; then
        tail -20 "$reports/semgrep-vendor.log" >&2
        echo "run-semgrep: vendor scan failed (exit $rc)" >&2
        exit 2
    fi
    ;;
*)
    echo "usage: run-semgrep.sh rules|scan|vendor [report-dir]" >&2
    exit 2
    ;;
esac
