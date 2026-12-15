#!/usr/bin/env bash
# .github/required-runs.sh with a stand-in for `gh api` (#96 release-evidence variant contract):
# the check passes only when every required workflow ran green on the commit AND the Playwright
# run carries every cell of the support matrix (Chromium and Firefox on 4.5 and 5.3, legacy
# STACK 4.12, completion job) and the NVDA run its Windows job. A run for one branch, browser or
# variant, a run with the old branch-only job names, a run still in progress or a workflow that
# never ran on the commit -> RESULT: FAIL and exit 1.
#
#   bash tests/security/required_runs_test.sh
#
# @copyright  2026 Ralf Erlebach
# @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
PLUGIN="$(cd "$HERE/../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
SHA=0123456789abcdef0123456789abcdef01234567
pass=0
fail=0

ALLPW='Playwright / MOODLE_405_STABLE / chromium
Playwright / MOODLE_503_STABLE / chromium
Playwright / MOODLE_405_STABLE / firefox
Playwright / MOODLE_503_STABLE / firefox
Playwright / MOODLE_405_STABLE / chromium / legacy STACK
Playwright complete'

# The stand-in answers from files: $WORK/runs/<workflow> holds the tsv line the --jq of the runs
# query yields (empty file: no run); $WORK/jobs/<id> holds the green job names of a run.
mkdir -p "$WORK/bin"
cat > "$WORK/bin/gh" <<'EOF'
#!/usr/bin/env bash
url="$2"
case "$url" in
    */actions/workflows/*/runs\?*)
        wf="${url#*/actions/workflows/}"; wf="${wf%%/runs*}"
        cat "$STUB/runs/$wf" 2>/dev/null || exit 1 ;;
    */actions/runs/*/jobs\?*)
        id="${url#*/actions/runs/}"; id="${id%%/jobs*}"
        cat "$STUB/jobs/$id" 2>/dev/null || true ;;
    *) exit 2 ;;
esac
EOF
chmod +x "$WORK/bin/gh"

# setup: every workflow green with every job; individual cases then break one thing.
setup () {
    rm -rf "$WORK/runs" "$WORK/jobs"; mkdir -p "$WORK/runs" "$WORK/jobs"
    local i=1
    for wf in moodle-plugin-ci-main.yml playwright.yml a11y-nvda.yml load-k6.yml load-jmeter.yml release-evidence.yml; do
        printf '%s\tcompleted\tsuccess\thttps://example.invalid/runs/%s\n' "$i" "$i" > "$WORK/runs/$wf"
        i=$((i + 1))
    done
    echo "CI complete" > "$WORK/jobs/1"
    echo "$ALLPW" > "$WORK/jobs/2"
    printf 'Test site behind a tunnel\nNVDA on Windows\n' > "$WORK/jobs/3"
}

# case_ NAME WANT(0|1) EXPECTED-TEXT [extra workflow ...]
case_ () {
    local name="$1" want="$2" text="$3"
    shift 3
    local out rc
    out="$(STUB="$WORK" PATH="$WORK/bin:$PATH" bash "$PLUGIN/.github/required-runs.sh" owner/repo "$SHA" "$@" 2>&1)"
    rc=$?
    local last verdict=FAIL
    last="$(tail -n 1 <<< "$out")"
    [ "$want" = 0 ] && verdict=PASS
    if [ "$rc" = "$want" ] && grep -qF -- "$text" <<< "$out" && [ "$last" = "RESULT: $verdict" ]; then
        echo "ok   $name"
        pass=$((pass + 1))
    else
        echo "FAIL $name (exit $rc, wanted $want; expected text: $text)"
        sed 's/^/     | /' <<< "$out"
        fail=$((fail + 1))
    fi
}

setup
case_ "all workflows green with every cell" 0 "playwright.yml: success"
setup
case_ "release-artefact adds release-evidence.yml" 0 "release-evidence.yml: success" release-evidence.yml
setup
grep -vxF 'Playwright / MOODLE_405_STABLE / chromium / legacy STACK' <<< "$ALLPW" > "$WORK/jobs/2"
case_ "legacy STACK cell missing" 1 "without the job(s): Playwright / MOODLE_405_STABLE / chromium / legacy STACK;"
setup
grep -v firefox <<< "$ALLPW" > "$WORK/jobs/2"
case_ "Firefox cells missing (Chromium-only run)" 1 "Playwright / MOODLE_405_STABLE / firefox; Playwright / MOODLE_503_STABLE / firefox;"
setup
grep -v MOODLE_503 <<< "$ALLPW" > "$WORK/jobs/2"
case_ "run for one Moodle branch only" 1 "Playwright / MOODLE_503_STABLE / chromium;"
setup
printf 'Playwright / MOODLE_405_STABLE\nPlaywright / MOODLE_503_STABLE\n' > "$WORK/jobs/2"
case_ "old branch-only job names do not count" 1 "Playwright complete;"
setup
echo "Test site behind a tunnel" > "$WORK/jobs/3"
case_ "NVDA run without its Windows job" 1 "a11y-nvda.yml: FAIL - green run without the job(s): NVDA on Windows;"
setup
: > "$WORK/runs/load-jmeter.yml"
case_ "JMeter never ran on the commit" 1 "load-jmeter.yml: FAIL - never ran on this commit"
setup
printf '5\tin_progress\tnone\thttps://example.invalid/runs/5\n' > "$WORK/runs/load-k6.yml"
case_ "k6 still running" 1 "load-k6.yml: FAIL - still in_progress"
setup
printf '1\tcompleted\tfailure\thttps://example.invalid/runs/1\n' > "$WORK/runs/moodle-plugin-ci-main.yml"
case_ "main CI red" 1 "moodle-plugin-ci-main.yml: FAIL - failure"
setup
rm "$WORK/runs/playwright.yml"
case_ "API without an answer" 1 "playwright.yml: FAIL - the API did not answer"
setup
rm "$WORK/runs/release-evidence.yml"
case_ "extra workflow missing" 1 "release-evidence.yml: FAIL - the API did not answer" release-evidence.yml

echo "required_runs_test: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
