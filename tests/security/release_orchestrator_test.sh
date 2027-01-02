#!/usr/bin/env bash
# The release orchestrator (#185) with a stand-in for `gh` and the real gate (required-runs.sh):
#
#   - tag validation and resolution: a well-formed tag on a real commit resolves to its SHA; a
#     malformed tag, an unsafe ref and a tag that points at nothing are each refused;
#   - the run driver is fail-closed: it builds and publishes the artefact only when every required
#     workflow is green on exactly the tag's commit. A missing, red or foreign-SHA required run,
#     or an artefact run that does not succeed on the commit, blocks the artefact and leaves the
#     release without assets;
#   - it reuses a green run on the commit and dispatches only what is missing;
#   - it is idempotent: when the release already carries the assets it starts no artefact run.
#
#   bash tests/security/release_orchestrator_test.sh
#
# @copyright  2027 Ralf Erlebach
# @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
PLUGIN="$(cd "$HERE/../.." && pwd)"
ORCH="$PLUGIN/.github/tools/release_orchestrator.py"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
OTHER=fedcba9876543210fedcba9876543210fedcba98
TAG=v1.5.0
pass=0
fail=0

ok ()   { echo "ok   $1"; pass=$((pass + 1)); }
bad ()  { echo "FAIL $1"; shift; sed 's/^/     | /' <<< "$*"; fail=$((fail + 1)); }

# ---------------------------------------------------------------------------------------------
# resolve: a real throwaway git repository with one tagged commit.
REPO="$WORK/repo"
git init -q "$REPO"
git -C "$REPO" -c user.email=t@t -c user.name=t commit -q --allow-empty -m one
git -C "$REPO" tag "$TAG"
REAL_SHA="$(git -C "$REPO" rev-parse HEAD)"
SHA="$REAL_SHA"   # die Fixtures laufen auf genau diesem Commit

resolve_case () { # NAME WANT TAGVALUE [expected substring]
    local name="$1" want="$2" tag="$3" text="${4:-}" out rc
    out="$(python3 -I "$ORCH" resolve "$REPO" "$tag" 2>&1)"; rc=$?
    if [ "$rc" = "$want" ] && { [ -z "$text" ] || grep -qF -- "$text" <<< "$out"; }; then
        ok "resolve: $name"
    else
        bad "resolve: $name (exit $rc, wanted $want)" "$out"
    fi
}
resolve_case "a good tag resolves to its commit" 0 "$TAG" "$REAL_SHA"
resolve_case "an unknown tag does not resolve" 1 v9.9.9
resolve_case "a malformed tag is refused" 2 "1.5.0"
resolve_case "a non-release tag is refused" 2 "nightly"
resolve_case "an unsafe ref is refused" 2 'v1.5.0;rm'
resolve_case "option-like is refused" 2 "--all"

# ---------------------------------------------------------------------------------------------
# run: the fake gh. It serves the same two run queries the gate and the driver make (told apart by
# the --jq), the single-run state, the jobs of a run, the release assets, and it records and
# applies dispatches. State lives in files under $STUB so a case can seed any situation.
mkdir -p "$WORK/bin"
cat > "$WORK/bin/gh" <<'EOF'
#!/usr/bin/env bash
# Positional reading: find the url/subcommand and the --jq.
sub=""; url=""; jq=""; wf=""; ref=""
i=1; args=("$@")
while [ $i -le $# ]; do
    a="${args[$((i-1))]}"
    case "$a" in
        api) sub=api ;;
        run) [ "$sub" = workflow ] && sub=dispatch ;;
        workflow) sub=workflow ;;
        --jq) jq="${args[$i]}" ;;
        --ref) ref="${args[$i]}" ;;
        repos/*) url="$a" ;;
        *.yml) wf="$a" ;;
    esac
    i=$((i+1))
done

if [ "$sub" = dispatch ]; then
    echo "$wf" >> "$STUB/dispatched"
    [ -f "$STUB/after/$wf" ] && cp "$STUB/after/$wf" "$STUB/runs/$wf"
    if [ "$wf" = release-artefact.yml ] && [ -f "$STUB/after-assets" ]; then
        cp "$STUB/after-assets" "$STUB/assets"
    fi
    exit 0
fi

case "$url" in
    */actions/workflows/*/runs\?*)
        w="${url#*/actions/workflows/}"; w="${w%%/runs*}"
        qsha="${url#*head_sha=}"; qsha="${qsha%%&*}"
        rec="$STUB/runs/$w"
        [ -s "$rec" ] || exit 0
        IFS=$'\t' read -r id status concl head urlv < "$rec"
        [ "$head" = "$qsha" ] || exit 0          # GitHub filters by head_sha
        case "$jq" in
            *@tsv*)   printf '%s\t%s\t%s\t%s\n' "$id" "$status" "$concl" "$urlv" ;;  # required-runs.sh
            *)        printf '{"id":%s,"status":"%s","conclusion":"%s","head_sha":"%s","url":"%s","created":"t"}\n' \
                          "$id" "$status" "$concl" "$head" "$urlv" ;;               # orchestrator
        esac ;;
    */actions/runs/*/jobs\?*)
        id="${url#*/actions/runs/}"; id="${id%%/jobs*}"
        awk -F '\t' '$2 == "success" { print $1 }' "$STUB/jobs/$id" 2>/dev/null || true ;;
    */actions/runs/*)
        id="${url#*/actions/runs/}"
        [ -f "$STUB/state/$id" ] && cat "$STUB/state/$id" || exit 1 ;;
    */releases/tags/*)
        [ -f "$STUB/assets" ] && cat "$STUB/assets" || exit 1 ;;
    *) exit 2 ;;
esac
EOF
chmod +x "$WORK/bin/gh"

# Every required workflow green on SHA, each with the jobs the gate wants; individual cases then
# break one thing. Playwright and NVDA carry their required job names.
ALLPW='Playwright / MOODLE_405_STABLE / chromium / part 1 of 2
Playwright / MOODLE_405_STABLE / chromium / part 2 of 2
Playwright default, both parts / MOODLE_405_STABLE
Playwright / MOODLE_503_STABLE / chromium / part 1 of 2
Playwright / MOODLE_503_STABLE / chromium / part 2 of 2
Playwright default, both parts / MOODLE_503_STABLE
Playwright / MOODLE_405_STABLE / firefox
Playwright / MOODLE_503_STABLE / firefox
Playwright / MOODLE_405_STABLE / webkit
Playwright / MOODLE_503_STABLE / webkit
Playwright / MOODLE_405_STABLE / chromium / legacy STACK
Playwright complete'

record () { # WF ID STATUS CONCLUSION HEAD URL
    printf '%s\t%s\t%s\t%s\t%s\n' "$2" "$3" "$4" "$5" "$6" > "$WORK/runs/$1"
    printf '%s\t%s\t%s\t%s\n' "$3" "$4" "$5" "$6" > "$WORK/state/$2"
}

setup () {
    rm -rf "$WORK/runs" "$WORK/state" "$WORK/jobs" "$WORK/after" "$WORK/dispatched" \
        "$WORK/assets" "$WORK/after-assets"
    mkdir -p "$WORK/runs" "$WORK/state" "$WORK/jobs" "$WORK/after"
    local i=1 wf
    for wf in moodle-plugin-ci-main.yml playwright.yml a11y-nvda.yml load-k6.yml \
            load-jmeter.yml release-evidence.yml; do
        record "$wf" "$i" completed success "$SHA" "https://example.invalid/runs/$i"
        i=$((i + 1))
    done
    printf 'CI complete\tsuccess\n' > "$WORK/jobs/1"
    sed 's/$/\tsuccess/' <<< "$ALLPW" > "$WORK/jobs/2"
    printf 'NVDA on Windows\tsuccess\n' > "$WORK/jobs/3"
    : > "$WORK/jobs/4"; : > "$WORK/jobs/5"; : > "$WORK/jobs/6"
    # The release already exists with its four assets unless a case removes them.
    printf '%s\n' \
        "moodle-local_stackmatheditor-1.5.0-2027010101.zip" \
        "moodle-local_stackmatheditor-1.5.0-2027010101.zip.sha256" \
        "moodle-local_stackmatheditor-1.5.0-2027010101.cdx.json" \
        "moodle-local_stackmatheditor-1.5.0-2027010101.cdx.json.sha256" > "$WORK/assets"
}

run_orch () { # -> sets OUT, RC
    OUT="$(ORCH_REPO_DIR="$REPO" STUB="$WORK" PATH="$WORK/bin:$PATH" \
        ORCH_POLL_SECONDS=0.01 ORCH_TIMEOUT_SECONDS=3 ORCH_DISPATCH_SECONDS=2 GH_TOKEN=x \
        python3 -I "$ORCH" run owner/repo "$TAG" 2>&1)"; RC=$?
}

dispatched () { grep -qxF "$1" "$WORK/dispatched" 2>/dev/null; }

run_case () { # NAME WANT EXPECTED-TEXT
    local name="$1" want="$2" text="$3"
    run_orch
    if [ "$RC" = "$want" ] && grep -qF -- "$text" <<< "$OUT"; then
        ok "run: $name"
    else
        bad "run: $name (exit $RC, wanted $want; expected: $text)" "$OUT"
    fi
}

# 1. All green and the release already has its assets: pass, idempotent, nothing dispatched.
setup
run_case "all green, assets present: idempotent pass" 0 "already carries the assets"
dispatched release-artefact.yml && bad "run: idempotent pass dispatched an artefact anyway" "$(cat "$WORK/dispatched")" || ok "run: idempotent pass dispatched nothing"

# 2. All green, no release yet: gate passes, the artefact is dispatched and then carries assets.
setup
rm -f "$WORK/assets"
record release-artefact.yml 9 completed success "$SHA" "https://example.invalid/runs/9"
cp "$WORK/runs/release-artefact.yml" "$WORK/after/release-artefact.yml"
: > "$WORK/runs/release-artefact.yml"   # vor dem Dispatch gibt es noch keinen Artefakt-Lauf
printf '%s\n' "moodle-local_stackmatheditor-1.5.0-2027010101.zip" \
    "moodle-local_stackmatheditor-1.5.0-2027010101.zip.sha256" \
    "moodle-local_stackmatheditor-1.5.0-2027010101.cdx.json" \
    "moodle-local_stackmatheditor-1.5.0-2027010101.cdx.json.sha256" > "$WORK/after-assets"
run_case "all green, no release: builds and publishes" 0 "Released $TAG"
dispatched release-artefact.yml && ok "run: the artefact was dispatched" || bad "run: the artefact was not dispatched" "$(cat "$WORK/dispatched" 2>/dev/null)"

# 3. A required run is red on the commit: gate fails, NO artefact.
setup
rm -f "$WORK/assets"
record moodle-plugin-ci-main.yml 1 completed failure "$SHA" "https://example.invalid/runs/1"
run_case "a required run is red: gate blocks" 1 "GATE FAILED"
dispatched release-artefact.yml && bad "run: artefact built despite a red gate" "$(cat "$WORK/dispatched")" || ok "run: no artefact after a red gate"

# 4. A required run is green but on another commit: the gate says it never ran here, NO artefact.
setup
rm -f "$WORK/assets"
record playwright.yml 2 completed success "$OTHER" "https://example.invalid/runs/2"
run_case "a green run on a foreign SHA does not count" 1 "GATE FAILED"
dispatched release-artefact.yml && bad "run: artefact built on foreign-SHA evidence" "$(cat "$WORK/dispatched")" || ok "run: no artefact on foreign-SHA evidence"

# 5. A required run is missing: it is dispatched; if it then completes green the gate passes.
setup
rm -f "$WORK/assets"
: > "$WORK/runs/a11y-nvda.yml"                         # none on the commit yet
record a11y-nvda.yml 3 completed success "$SHA" "https://example.invalid/runs/3" # the run after dispatch
cp "$WORK/runs/a11y-nvda.yml" "$WORK/after/a11y-nvda.yml"
: > "$WORK/runs/a11y-nvda.yml"                         # reset the "before" to empty
record release-artefact.yml 9 completed success "$SHA" "https://example.invalid/runs/9"
cp "$WORK/runs/release-artefact.yml" "$WORK/after/release-artefact.yml"
: > "$WORK/runs/release-artefact.yml"   # vor dem Dispatch gibt es noch keinen Artefakt-Lauf
printf '%s\n' "moodle-local_stackmatheditor-1.5.0-2027010101.zip" \
    "moodle-local_stackmatheditor-1.5.0-2027010101.zip.sha256" \
    "moodle-local_stackmatheditor-1.5.0-2027010101.cdx.json" \
    "moodle-local_stackmatheditor-1.5.0-2027010101.cdx.json.sha256" > "$WORK/after-assets"
run_case "a missing required run is dispatched, then the gate passes" 0 "Released $TAG"
dispatched a11y-nvda.yml && ok "run: the missing NVDA run was dispatched" || bad "run: NVDA not dispatched" "$(cat "$WORK/dispatched" 2>/dev/null)"

# 6. The artefact run itself does not succeed on the commit: nothing is released.
setup
rm -f "$WORK/assets"
record release-artefact.yml 9 completed failure "$SHA" "https://example.invalid/runs/9"
cp "$WORK/runs/release-artefact.yml" "$WORK/after/release-artefact.yml"
: > "$WORK/runs/release-artefact.yml"   # vor dem Dispatch gibt es noch keinen Artefakt-Lauf
run_case "a failed artefact run releases nothing" 1 "did not succeed"

# 7. A malformed tag never reaches a dispatch.
setup
OUT="$(ORCH_REPO_DIR="$REPO" STUB="$WORK" PATH="$WORK/bin:$PATH" GH_TOKEN=x \
    python3 -I "$ORCH" run owner/repo "not-a-tag" 2>&1)"; RC=$?
if [ "$RC" = 1 ] && grep -qF "ABORT" <<< "$OUT" && [ ! -f "$WORK/dispatched" ]; then
    ok "run: a malformed tag aborts before any dispatch"
else
    bad "run: a malformed tag aborts before any dispatch (exit $RC)" "$OUT"
fi

echo "release_orchestrator_test: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
