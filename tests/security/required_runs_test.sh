#!/usr/bin/env bash
# .github/required-runs.sh with a stand-in for `gh api` (#96 release-evidence variant contract):
# the check passes only when every required workflow ran green on the commit AND the Playwright
# run carries every cell of the support matrix and the NVDA run its Windows job. The Playwright
# job names are exactly those of the green run 49712715922 (build 2026121503): per Moodle branch
# the two parts of the Chromium default profile and the union job of both parts, Firefox, the
# cell with the oldest supported STACK ("legacy STACK") on 4.5, the completion job. A missing or red part, union, Firefox or
# legacy job, a run for one branch, browser or variant, a run with the job names before the
# split, a run still in progress or a workflow that never ran on the commit -> RESULT: FAIL and
# exit 1.
#
# The second half is about release-artefact.yml itself (#163): the steps that decide on a tag
# whether the commit may be released are taken from the workflow file and run as they stand there,
# and the jobs are checked for the order that keeps an untested archive from being published.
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

# The jobs of Playwright run 49712715922, in the order the API listed them, and the WebKit cells (2026123100).
ALLPW='Playwright / MOODLE_405_STABLE / chromium / part 2 of 2
Playwright / MOODLE_503_STABLE / chromium / part 1 of 2
Playwright / MOODLE_503_STABLE / firefox
Playwright / MOODLE_503_STABLE / chromium / part 2 of 2
Playwright / MOODLE_405_STABLE / chromium / part 1 of 2
Playwright / MOODLE_405_STABLE / chromium / legacy STACK
Playwright / MOODLE_405_STABLE / firefox
Playwright / MOODLE_405_STABLE / webkit
Playwright / MOODLE_503_STABLE / webkit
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
# selects. $WORK/sha is the commit these runs belong to: a query for another commit finds none.
# $WORK/checkruns is what the commit carries besides ("name<TAB>status<TAB>conclusion").
mkdir -p "$WORK/bin"
cat > "$WORK/bin/gh" <<'EOF'
#!/usr/bin/env bash
url=""
for arg in "$@"; do
    case "$arg" in repos/*) url="$arg" ;; esac
done
case "$url" in
    */actions/workflows/*/runs\?*)
        wf="${url#*/actions/workflows/}"; wf="${wf%%/runs*}"
        sha="${url#*head_sha=}"; sha="${sha%%&*}"
        [ "$sha" = "$(cat "$STUB/sha")" ] || exit 0
        cat "$STUB/runs/$wf" 2>/dev/null || exit 1 ;;
    */actions/runs/*/jobs\?*)
        id="${url#*/actions/runs/}"; id="${id%%/jobs*}"
        awk -F '\t' '$2 == "success" { print $1 }' "$STUB/jobs/$id" 2>/dev/null || true ;;
    */commits/*/check-runs*)
        awk -F '\t' -v own="${GH_JOB:-}" '$1 != own' "$STUB/checkruns" ;;
    *) exit 2 ;;
esac
EOF
chmod +x "$WORK/bin/gh"

# setup: every workflow green with every job; individual cases then break one thing.
setup () {
    rm -rf "$WORK/runs" "$WORK/jobs"; mkdir -p "$WORK/runs" "$WORK/jobs"
    printf 'CI complete\tcompleted\tsuccess\n' > "$WORK/checkruns"
    echo "$SHA" > "$WORK/sha"
    local i=1 wf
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
green "$(grep -v webkit <<< "$ALLPW")" > "$WORK/jobs/2"
case_ "WebKit cells missing" 1 "Playwright / MOODLE_405_STABLE / webkit; Playwright / MOODLE_503_STABLE / webkit;"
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

# #163: every conclusion but success fails, for each required workflow and the evidence.
for wf in moodle-plugin-ci-main.yml playwright.yml a11y-nvda.yml load-k6.yml load-jmeter.yml release-evidence.yml; do
    for conclusion in failure cancelled skipped neutral timed_out action_required stale; do
        setup
        printf '9\tcompleted\t%s\thttps://example.invalid/runs/9\n' "$conclusion" > "$WORK/runs/$wf"
        case_ "$wf ended as $conclusion" 1 "$wf: FAIL - $conclusion" release-evidence.yml
    done
    for status in queued pending waiting; do
        setup
        printf '9\t%s\tnone\thttps://example.invalid/runs/9\n' "$status" > "$WORK/runs/$wf"
        case_ "$wf is $status" 1 "$wf: FAIL - still $status" release-evidence.yml
    done
done
setup
echo fedcba9876543210fedcba9876543210fedcba98 > "$WORK/sha"
case_ "every run is green, but on another commit" 1 "moodle-plugin-ci-main.yml: FAIL - never ran on this commit" release-evidence.yml

# --- release-artefact.yml (#163) ---------------------------------------------------------------
# The workflow under test; a counter-check points this at an older copy.
RELEASE="${SME_RELEASE_WORKFLOW:-$PLUGIN/.github/workflows/release-artefact.yml}"

# release_steps DIR: write the script of every step of the job "artefact" that asks GitHub about
# the commit (it has a token in its environment) to DIR/1.sh, DIR/2.sh, ... - only the standard
# library: the job runs before anything is installed.
release_steps () {
    python3 -I - "$RELEASE" "$1" <<'PY'
import re, sys, textwrap
text = open(sys.argv[1]).read()
job = re.search(r'^  artefact:\n(.*?)(?=^  [a-z][a-z-]*:\n)', text, re.M | re.S).group(1)
n = 0
for step in re.split(r'^      - ', job, flags=re.M)[1:]:
    env = re.search(r'^        env:\n((?:          .*\n)+)', step, re.M)
    if not env or 'github.token' not in env.group(1):
        continue
    if "if: ${{ startsWith(github.ref, 'refs/tags/') }}" not in step:
        sys.exit('a step that asks GitHub about the commit is not bound to a tag')
    script = re.search(r'^        run: \|\n((?:          .*\n|\s*\n)+)', step, re.M).group(1)
    n += 1
    open('%s/%d.sh' % (sys.argv[2], n), 'w').write(textwrap.dedent(script))
sys.exit(0 if n else 'no step of the job artefact asks GitHub about the commit')
PY
}
mkdir -p "$WORK/steps" "$WORK/site"
ln -s "$PLUGIN" "$WORK/site/plugin"
if release_steps "$WORK/steps"; then
    echo "ok   release: the checks of the commit were found, each bound to a tag"
    pass=$((pass + 1))
else
    echo "FAIL release: the checks of the commit were not found"
    fail=$((fail + 1))
fi

# release_ NAME WANT(0|1) EXPECTED-TEXT [commit that is built]: run those steps in order, as the
# runner does (bash -e -o pipefail), up to the first one that fails.
release_ () {
    local name="$1" want="$2" text="$3" built="${4-$SHA}" out="" rc=0 step part
    for step in "$WORK"/steps/*.sh; do
        part="$(cd "$WORK/site" && STUB="$WORK" PATH="$WORK/bin:$PATH" GH_TOKEN=x GH_JOB=artefact \
            GH_REPOSITORY=owner/repo GH_SHA="$SHA" STEPS_REF_OUTPUTS_RESOLVED="$built" \
            bash --noprofile --norc -e -o pipefail "$step" 2>&1)" || rc=1
        out+="$part"$'\n'
        [ "$rc" = 0 ] || break
    done
    if [ "$rc" = "$want" ] && grep -qF -- "$text" <<< "$out"; then
        echo "ok   release: $name"
        pass=$((pass + 1))
    else
        echo "FAIL release: $name (exit $rc, wanted $want; expected text: $text)"
        sed 's/^/     | /' <<< "$out"
        fail=$((fail + 1))
    fi
}

# What the tagged commit of 1.4.0 carried (run 51638687357): the release run's own job, which is
# in progress while it asks, and its dependent jobs, which have not started.
own=$'Build and validate the release ZIP\tin_progress\tpending
Install the actual ZIP / MOODLE_405_STABLE\tqueued\tpending
Publish the release\tqueued\tpending
CI complete\tcompleted\tsuccess'
# And what was left there by others: earlier attempts of the release, the Dev CI of a deleted tag.
old=$'Build and validate the release ZIP\tcompleted\tfailure
Install the actual ZIP / MOODLE_503_STABLE\tcompleted\tcancelled
Publish the release\tcompleted\tskipped
PHPUnit / MOODLE_405_STABLE / PHP 8.2 / pgsql\tcompleted\tfailure
CI complete\tcompleted\tfailure'
setup
echo "$own" > "$WORK/checkruns"
release_ "all required runs green, the own run still pending" 0 "RESULT: PASS"
setup
printf '%s\n%s\n' "$own" "$old" > "$WORK/checkruns"
printf '8\tcompleted\tfailure\thttps://example.invalid/runs/8\n' > "$WORK/runs/release-artefact.yml"
printf '7\tcompleted\tfailure\thttps://example.invalid/runs/7\n' > "$WORK/runs/moodle-plugin-ci-dev.yml"
release_ "failed earlier attempts and runs of a deleted ref besides the complete proof" 0 "RESULT: PASS"
for wf in moodle-plugin-ci-main.yml playwright.yml a11y-nvda.yml load-k6.yml load-jmeter.yml release-evidence.yml; do
    setup
    : > "$WORK/runs/$wf"
    release_ "$wf never ran on the commit" 1 "$wf: FAIL - never ran on this commit"
    setup
    printf '9\tcompleted\tfailure\thttps://example.invalid/runs/9\n' > "$WORK/runs/$wf"
    release_ "$wf is red" 1 "$wf: FAIL - failure"
done
setup
green "$(grep -v firefox <<< "$ALLPW")" > "$WORK/jobs/2"
release_ "incomplete Playwright matrix" 1 "playwright.yml: FAIL - green run without the job(s)"
setup
echo fedcba9876543210fedcba9876543210fedcba98 > "$WORK/sha"
release_ "the green runs belong to another commit" 1 "never ran on this commit"
setup
release_ "started by hand on the tag with another ref to build" 1 "nicht veroeffentlichen" \
    fedcba9876543210fedcba9876543210fedcba98
setup
release_ "the ref to build is unknown" 1 "nicht veroeffentlichen" ""

# A failed build, installation, upgrade or test of the archive publishes nothing: "publish" needs
# all four jobs, neither it nor they carry a condition of their own that lets it run regardless,
# no step may fail unnoticed, and no other job can publish.
if python3 -I - "$RELEASE" <<'PY'
import re, sys
text = open(sys.argv[1]).read()
jobs = dict(re.findall(r'^  ([a-z][a-z-]*):\n((?:    .*\n|[ \t]*\n|  +#.*\n)+)', text.split('\njobs:\n', 1)[1], re.M))
tested = {'artefact', 'install', 'upgrade', 'archive-tests'}
bad = []
if set(jobs) != tested | {'publish'}:
    bad.append('jobs: %s' % sorted(jobs))


def needs(job):
    line = re.search(r'^    needs: (.*)$', jobs.get(job, ''), re.M)
    return set(re.findall(r'[a-z][a-z-]*', line.group(1))) if line else set()


if needs('publish') != tested:
    bad.append('publish needs %s' % sorted(needs('publish')))
for job in sorted(tested - {'artefact'}):
    if needs(job) != {'artefact'}:
        bad.append('%s needs %s' % (job, sorted(needs(job))))
for job, body in jobs.items():
    if re.search(r'^    if:', body, re.M):
        bad.append('%s has a condition of its own' % job)
    if 'continue-on-error' in body:
        bad.append('%s may fail unnoticed' % job)
publishing = [j for j, b in jobs.items() if re.search(r'softprops/action-gh-release@|gh release |contents: write', b)]
if publishing != ['publish']:
    bad.append('released by %s' % publishing)
for step in re.split(r'^      - ', jobs.get('publish', ''), flags=re.M)[1:]:
    if re.search(r'always\(\)|failure\(\)|cancelled\(\)', step):
        bad.append('publish: a step that runs after a failure')
    if 'softprops/action-gh-release@' in step and "if: ${{ startsWith(github.ref, 'refs/tags/') }}" not in step:
        bad.append('publish: the release is not bound to a tag')
for line in bad:
    print('     | ' + line)
sys.exit(1 if bad else 0)
PY
then
    echo "ok   release: nothing is published after a failed build, installation, upgrade or test"
    pass=$((pass + 1))
else
    echo "FAIL release: a failed build, installation, upgrade or test does not stop the publication"
    fail=$((fail + 1))
fi

echo "required_runs_test: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
