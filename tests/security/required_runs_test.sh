#!/usr/bin/env bash
# .github/required-runs.sh with a stand-in for `gh api` (#96 release-evidence variant contract):
# the check passes only when every required workflow ran green on the commit AND the Playwright
# run carries every cell of the support matrix and the NVDA run its Windows job. The Playwright
# job names are exactly those of the green run 49712715922 (build 2026121503): per Moodle branch
# the two parts of the Chromium default profile and the union job of both parts, Firefox, the
# legacy STACK 4.12 cell on 4.5, the completion job. A missing or red part, union, Firefox or
# legacy job, a run for one branch, browser or variant, a run with the job names before the
# split, a run still in progress or a workflow that never ran on the commit -> RESULT: FAIL and
# exit 1.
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

# The jobs of Playwright run 49712715922, in the order the API listed them.
ALLPW='Playwright / MOODLE_405_STABLE / chromium / part 2 of 2
Playwright / MOODLE_503_STABLE / chromium / part 1 of 2
Playwright / MOODLE_503_STABLE / firefox
Playwright / MOODLE_503_STABLE / chromium / part 2 of 2
Playwright / MOODLE_405_STABLE / chromium / part 1 of 2
Playwright / MOODLE_405_STABLE / chromium / legacy STACK
Playwright / MOODLE_405_STABLE / firefox
Playwright default, both parts / MOODLE_503_STABLE
Playwright default, both parts / MOODLE_405_STABLE
Playwright complete'

# A jobs file: one "name<TAB>conclusion" line per job, every job green.
green () {
    sed 's/$/\tsuccess/' <<< "$1"
}

# The same jobs with one of them ended in another conclusion.
with_conclusion () {
    local job="$1" conclusion="$2"
    while IFS= read -r line; do
        if [ "$line" = "$job" ]; then
            printf '%s\t%s\n' "$line" "$conclusion"
        else
            printf '%s\tsuccess\n' "$line"
        fi
    done <<< "$ALLPW"
}

# The stand-in answers from files: $WORK/runs/<workflow> holds the tsv line the --jq of the runs
# query yields (empty file: no run); $WORK/jobs/<id> holds "name<TAB>conclusion" per job of a
# run, and the stand-in yields the names of the green ones - what the --jq of the jobs query
# selects.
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
        awk -F '\t' '$2 == "success" { print $1 }' "$STUB/jobs/$id" 2>/dev/null || true ;;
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
    green "CI complete" > "$WORK/jobs/1"
    green "$ALLPW" > "$WORK/jobs/2"
    green $'Test site behind a tunnel\nNVDA on Windows' > "$WORK/jobs/3"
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
# Each part of the default profile and each union job, missing and red: the check looks at the
# jobs themselves, not at the conclusion of the run.
for branch in MOODLE_405_STABLE MOODLE_503_STABLE; do
    for job in "Playwright / $branch / chromium / part 1 of 2" "Playwright / $branch / chromium / part 2 of 2" \
            "Playwright default, both parts / $branch"; do
        setup
        green "$(grep -vxF "$job" <<< "$ALLPW")" > "$WORK/jobs/2"
        case_ "missing: $job" 1 "without the job(s): $job;"
        setup
        with_conclusion "$job" failure > "$WORK/jobs/2"
        case_ "red: $job" 1 "without the job(s): $job;"
    done
done
setup
green "$(grep -vxF 'Playwright / MOODLE_405_STABLE / chromium / legacy STACK' <<< "$ALLPW")" > "$WORK/jobs/2"
case_ "legacy STACK cell missing" 1 "without the job(s): Playwright / MOODLE_405_STABLE / chromium / legacy STACK;"
setup
with_conclusion 'Playwright / MOODLE_405_STABLE / chromium / legacy STACK' cancelled > "$WORK/jobs/2"
case_ "legacy STACK cell cancelled" 1 "without the job(s): Playwright / MOODLE_405_STABLE / chromium / legacy STACK;"
setup
green "$(grep -v firefox <<< "$ALLPW")" > "$WORK/jobs/2"
case_ "Firefox cells missing (Chromium-only run)" 1 "Playwright / MOODLE_405_STABLE / firefox; Playwright / MOODLE_503_STABLE / firefox;"
setup
with_conclusion 'Playwright / MOODLE_503_STABLE / firefox' failure > "$WORK/jobs/2"
case_ "Firefox 5.3 red" 1 "without the job(s): Playwright / MOODLE_503_STABLE / firefox;"
setup
green "$(grep -v MOODLE_503 <<< "$ALLPW")" > "$WORK/jobs/2"
case_ "run for one Moodle branch only" 1 "Playwright / MOODLE_503_STABLE / chromium / part 1 of 2;"
setup
green "$(grep -E 'firefox|complete' <<< "$ALLPW")" > "$WORK/jobs/2"
case_ "run for one browser only (Firefox)" 1 "Playwright / MOODLE_405_STABLE / chromium / part 1 of 2;"
setup
green "$(grep -E 'legacy STACK|complete' <<< "$ALLPW")" > "$WORK/jobs/2"
case_ "run for the legacy variant only" 1 "Playwright default, both parts / MOODLE_405_STABLE;"
setup
green "$(grep -vxF 'Playwright complete' <<< "$ALLPW")" > "$WORK/jobs/2"
case_ "completion job missing" 1 "without the job(s): Playwright complete;"
setup
green $'Playwright / MOODLE_405_STABLE\nPlaywright / MOODLE_503_STABLE' > "$WORK/jobs/2"
case_ "old branch-only job names do not count" 1 "Playwright complete;"
setup
green $'Playwright / MOODLE_405_STABLE / chromium\nPlaywright / MOODLE_503_STABLE / chromium\nPlaywright / MOODLE_405_STABLE / firefox\nPlaywright / MOODLE_503_STABLE / firefox\nPlaywright / MOODLE_405_STABLE / chromium / legacy STACK\nPlaywright complete' > "$WORK/jobs/2"
case_ "job names before the split (2026121502) do not count" 1 "Playwright / MOODLE_405_STABLE / chromium / part 1 of 2;"
setup
: > "$WORK/runs/playwright.yml"
case_ "no Playwright run on this commit (another SHA only)" 1 "playwright.yml: FAIL - never ran on this commit"
setup
green "Test site behind a tunnel" > "$WORK/jobs/3"
case_ "NVDA run without its Windows job" 1 "a11y-nvda.yml: FAIL - green run without the job(s): NVDA on Windows;"
setup
printf 'Test site behind a tunnel\tsuccess\nNVDA on Windows\tfailure\n' > "$WORK/jobs/3"
case_ "NVDA Windows job red" 1 "a11y-nvda.yml: FAIL - green run without the job(s): NVDA on Windows;"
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
