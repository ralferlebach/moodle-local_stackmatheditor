#!/usr/bin/env bash
# release-evidence.yml (#163): a green run certifies the commit it was started on, with a valid
# dependency audit and the complete evidence uploaded - and nothing less ends green.
#
# The steps are taken from the workflow file and run as they stand there, in a small repository, with
# stand-ins for npm and for the required runs. The upload itself is GitHub's; for it the workflow
# is checked: no step before the diagnosis of a red run may fail unnoticed.
#
#   bash tests/security/release_evidence_test.sh
set -u
PLUGIN="$(cd "$(dirname "$0")/../.." && pwd)"
# The workflow under test; a counter-check points this at an older copy.
WORKFLOW="${SME_EVIDENCE_WORKFLOW:-$PLUGIN/.github/workflows/release-evidence.yml}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
pass=0
fail=0

ok () { echo "ok   $1"; pass=$((pass + 1)); }
bad () { echo "FAIL $1"; [ -z "${2:-}" ] || sed 's/^/     | /' <<< "$2"; fail=$((fail + 1)); }

# Every "run" step of the workflow, in order: NN.sh with the script and NN.name. Expressions in
# "env" are given by the caller; a step in which an expression stands in the script is refused.
mkdir -p "$WORK/steps"
if python3 -I - "$WORKFLOW" "$WORK/steps" <<'PY'
import re, sys, textwrap
text = open(sys.argv[1]).read().split('\n    steps:\n', 1)[1]
n = 0
for step in re.split(r'^      - ', text, flags=re.M)[1:]:
    name = re.match(r'name: (.*)', step)
    block = re.search(r'^        run: \|\n((?:          .*\n|\s*\n)+)', step, re.M)
    line = re.search(r'^        run: ([^|\n].*)$', step, re.M)
    if not (block or line):
        continue
    script = textwrap.dedent(block.group(1)) if block else line.group(1) + '\n'
    if '${{' in script:
        sys.exit('an expression inside a script: ' + name.group(1))
    if re.search(r'^        continue-on-error: true', step, re.M):
        script = '{ bash -e -o pipefail -c "$(cat <<\'STEP\'\n' + script + 'STEP\n)"; } || true\n'
    n += 1
    open('%s/%02d.sh' % (sys.argv[2], n), 'w').write(script)
sys.exit(0 if n >= 6 else 'too few steps found')
PY
then ok "the steps of the workflow were found"; else bad "the steps of the workflow were not found"; fi

# --- stand-ins ---------------------------------------------------------------------------------
mkdir -p "$WORK/bin"
# npm audit: answers with $STUB/answer for the case under test (runtime or all, see AUDIT_KIND), with
# a clean and complete report otherwise. AUDIT_DIR limits the case to one lock file.
cat > "$WORK/bin/npm" <<'EOF'
#!/usr/bin/env bash
[ "${1:-}" = audit ] || exit 2
kind=all
json=no
for arg in "$@"; do
    [ "$arg" = --omit=dev ] && kind=runtime
    [ "$arg" = --json ] && json=yes
done
dir="$(basename "$PWD")"
if [ -e "$STUB/answer" ] && [ "$kind" = "${AUDIT_KIND:-all}" ] && [ "$dir" = "${AUDIT_DIR:-jest}" ]; then
    if [ "$json" = yes ]; then cat "$STUB/answer"; else cat "$STUB/answer.txt"; fi
    exit "$(cat "$STUB/answer.rc")"
fi
if [ "$json" = no ]; then echo 'found 0 vulnerabilities'; exit 0; fi
echo '{"auditReportVersion": 2, "vulnerabilities": {}, "metadata": {"vulnerabilities": {"info": 0, "low": 0,'
echo '"moderate": 0, "high": 0, "critical": 0, "total": 0}, "dependencies": {"total": 2}}}'
EOF
# gh: every workflow has a green run on the commit in $STUB/green, with every job name asked for.
cat > "$WORK/bin/gh" <<'EOF'
#!/usr/bin/env bash
url="$2"
case "$url" in
    */actions/workflows/*)
        sha="${url#*head_sha=}"; sha="${sha%%&*}"
        grep -qxF "$sha" "$STUB/green" && printf '1\tcompleted\tsuccess\thttps://example.invalid/runs/1\n' ;;
    */actions/runs/*) cat "$STUB/jobnames" ;;
esac
exit 0
EOF
chmod +x "$WORK/bin/npm" "$WORK/bin/gh"
sed -nE 's/^    \[[a-z0-9-]+\.yml\]="(.+)"$/\1/p' "$PLUGIN/.github/required-runs.sh" | tr '|' '\n' > "$WORK/jobnames"

# --- a small repository with two commits ---------------------------------------------------------
REPO="$WORK/repo"
git_ () { git -C "$REPO" -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false "$@"; }
mkdir -p "$REPO/.github/tools" "$REPO/thirdparty/mathquill"
git init -q "$REPO"
cp "$PLUGIN/version.php" "$REPO/"
cp "$PLUGIN/.github/required-runs.sh" "$REPO/.github/"
cp "$PLUGIN/.github/tools/release_evidence.py" "$REPO/.github/tools/"
touch "$REPO/thirdparty/readme_moodle.txt" "$REPO"/thirdparty/mathquill/mathquill{.js,.min.js,.css}
for dir in tests/jest tests/jest/amd-transform tests/playwright; do
    mkdir -p "$REPO/$dir"
    echo '{"lockfileVersion": 3, "packages": {"": {}, "node_modules/a": {"dev": true}, "node_modules/b": {"dev": true}}}' \
        > "$REPO/$dir/package-lock.json"
done
printf 'evidence/\n' > "$REPO/.gitignore"
git_ add -A; git_ commit -qm A; A="$(git_ rev-parse HEAD)"
echo '// B' >> "$REPO/version.php"
git_ commit -qam B; B="$(git_ rev-parse HEAD)"

# setup: commit A checked out, every required run green on A and on B, clean audits.
setup () {
    git_ checkout -q -f "$A"
    rm -rf "$REPO/evidence" "$WORK/answer" "$WORK/answer.rc" "$WORK/answer.txt"
    printf '%s\n%s\n' "$A" "$B" > "$WORK/green"
}

# answer RC TEXT [REPORT-AS-TEXT]: what npm audit gives for the case.
answer () { echo "$1" > "$WORK/answer.rc"; printf '%s' "$2" > "$WORK/answer"; printf '%s\n' "${3:-$2}" > "$WORK/answer.txt"; }

# report MODERATE HIGH CRITICAL [PACKAGES]: a valid npm report.
report () {
    python3 -I - "$@" <<'PY'
import json, sys
numbers = dict(zip(('moderate', 'high', 'critical'), map(int, sys.argv[1:4])))
found = {'%s%d' % (name, i): {'severity': name} for name, n in numbers.items() for i in range(n)}
counts = dict({'info': 0, 'low': 0}, **numbers, total=len(found))
print(json.dumps({'auditReportVersion': 2, 'vulnerabilities': found, 'metadata': {
    'vulnerabilities': counts, 'dependencies': {'total': int(sys.argv[4]) if len(sys.argv) > 4 else 2}}}))
PY
}

# run_ NAME WANT(0|1) EXPECTED-TEXT [EVENT-SHA [HOOK]]: run the steps in order as the runner does, up to
# the first that fails. HOOK runs before the last step (the evidence is complete).
run_ () {
    local name="$1" want="$2" text="$3" sha="${4-$A}" hook="${5:-}" out="" part rc=0 step last
    last="$(ls "$WORK"/steps/*.sh | tail -1)"
    for step in "$WORK"/steps/*.sh; do
        if [ "$step" = "$last" ] && [ -n "$hook" ]; then (cd "$REPO/evidence" && eval "$hook"); fi
        part="$(cd "$REPO" && STUB="$WORK" PATH="$WORK/bin:$PATH" GH_TOKEN=x GH_SHA="$sha" GH_RUN_ID=1 \
            GH_REPOSITORY=owner/repo GH_SERVER_URL=https://example.invalid \
            bash --noprofile --norc -e -o pipefail "$step" 2>&1)" || rc=1
        out+="$part"$'\n'
        [ "$rc" = 0 ] || break
    done
    if [ "$rc" = "$want" ] && grep -qF -- "$text" <<< "$out"; then ok "$name"; else
        bad "$name (exit $rc, wanted $want; expected text: $text)" "$(tail -12 <<< "$out")"
    fi
}

# --- R1: the commit ------------------------------------------------------------------------------
setup; run_ "started on A, A checked out" 0 "The evidence is complete."
setup; git_ checkout -q -f "$B"
run_ "started on A, B checked out, every required run green on both" 1 "but this run belongs to $A"
setup; run_ "no commit for the run" 1 "but this run belongs to no commit" ""
setup; run_ "a short commit id is not the commit" 1 "but this run belongs to ${A:0:9}" "${A:0:9}"
setup; echo "$B" > "$WORK/green"
run_ "the required runs are green on another commit only" 1 "never ran on this commit"

# --- R2: the audit -------------------------------------------------------------------------------
export AUDIT_KIND AUDIT_DIR
AUDIT_KIND=runtime AUDIT_DIR=playwright
setup; answer 1 "$(report 0 1 0)" '1 high severity vulnerability'
run_ "a high finding in a runtime dependency" 1 "FINDING - tests/playwright: high or critical"
setup; answer 1 "$(report 0 0 1)" '1 critical severity vulnerability'
run_ "a critical finding in a runtime dependency" 1 "FINDING - tests/playwright: high or critical"
setup; answer 1 "$(report 3 0 0)" '3 moderate severity vulnerabilities'
run_ "moderate findings in runtime dependencies are recorded" 0 "tests/playwright (runtime): 2 packages, 3 moderate"
AUDIT_KIND=all AUDIT_DIR=jest
setup; answer 1 "$(report 18 4 0)" '22 vulnerabilities (18 moderate, 4 high)'
run_ "findings in development dependencies are recorded, not blocking" 0 "tests/jest (all): 2 packages, 18 moderate, 4 high"
for AUDIT_KIND in runtime all; do
    setup; answer 1 '{"message": "request failed, reason: connect ECONNREFUSED", "error": {"summary": "", "detail": ""}}' \
        'npm ERR! code E503 / audit endpoint unavailable'
    run_ "the audit service is not reachable ($AUDIT_KIND)" 1 "npm reports an error: request failed"
    setup; answer 0 ''
    run_ "npm says nothing ($AUDIT_KIND)" 1 "the answer is not JSON"
    setup; answer 0 "$(report 0 0 0 | head -c 60)"
    run_ "the answer is cut off ($AUDIT_KIND)" 1 "the answer is not JSON"
    setup; answer 0 '{"auditReportVersion": 2, "vulnerabilities": {}}'
    run_ "the report has no numbers ($AUDIT_KIND)" 1 "the report is incomplete"
    setup; answer 0 "$(report 0 0 0 1)"
    run_ "the report covers one package of two ($AUDIT_KIND)" 1 "covers 1 packages, the lock file has 2"
    setup; answer 1 "$(report 0 0 0)"
    run_ "npm fails with a clean report ($AUDIT_KIND)" 1 "npm ended with 1 and reports 0 findings"
    setup; answer 0 "$(report 0 2 0)"
    run_ "npm succeeds with findings ($AUDIT_KIND)" 1 "npm ended with 0 and reports 2 findings"
    setup; answer 1 "$(report 0 2 0 | sed 's/"high": 2/"high": 0/; s/"total": 2}, "dep/"total": 0}, "dep/')"
    run_ "the numbers hide the findings ($AUDIT_KIND)" 1 "do not match its findings"
done
setup; git_ rm -q --cached tests/playwright/package-lock.json
run_ "a lock file is missing" 1 "tests/playwright/package-lock.json is not in the commit"
git_ reset -q --hard
setup; mkdir -p "$REPO/tools"; cp "$REPO/tests/jest/package-lock.json" "$REPO/tools/"; git_ add tools
run_ "a lock file nobody listed" 1 "tools/package-lock.json is not in the list"
git_ reset -q --hard
setup; echo '{' > "$REPO/tests/jest/package-lock.json"
run_ "a lock file cannot be read" 1 "tests/jest: the lock file cannot be read"

# --- R3: the evidence -----------------------------------------------------------------------------
for file in artefact.txt artefact-contents.txt required-runs.txt dependency-audit.txt manual-checklist.txt \
        npm-audit-tests-jest-runtime.json npm-audit-tests-playwright-all.json stackmatheditor.zip; do
    setup; run_ "$file is missing" 1 "$file is missing" "$A" "rm $file"
    setup; run_ "$file is empty" 1 "$file is missing" "$A" ": > $file"
done
setup; run_ "the archive is not the recorded one" 1 "does not name the SHA-256 of the archive" "$A" \
    "python3 -I -c 'import zipfile; zipfile.ZipFile(\"stackmatheditor.zip\", \"a\").writestr(\"x\", \"y\")'"
setup; run_ "the record is about another commit" 1 "artefact.txt is not about $A" "$A" "sed -i s/$A/$B/ artefact.txt"
setup; run_ "the required runs did not pass" 1 "does not show the required runs" "$A" "sed -i s/PASS/FAIL/ required-runs.txt"
setup; run_ "the audit did not pass" 1 "does not end with a passed audit" "$A" "sed -i s/PASS/INVALID/ dependency-audit.txt"

# The upload: its own step, after the check, without a condition and not allowed to fail; the
# only step that may fail is the diagnosis of a run that is red already.
if out="$(python3 -I - "$WORKFLOW" <<'PY'
import re, sys
text = open(sys.argv[1]).read()
steps = re.split(r'^      - ', text.split('\n    steps:\n', 1)[1], flags=re.M)[1:]
bad = []
if re.search(r'^    (if|continue-on-error):', text, re.M):
    bad.append('the job has a condition or may fail unnoticed')
if re.search(r'^\s+\w[\w-]*: write', text, re.M):
    bad.append('the workflow may write')
uploads = [i for i, s in enumerate(steps) if 'uses: actions/upload-artifact@' in s]
checks = [i for i, s in enumerate(steps) if 'release_evidence.py verify' in s]
required = [i for i in uploads if 'name: release-evidence-${{ github.run_id }}\n' in steps[i]]
if len(required) != 1:
    bad.append('%d uploads of the evidence' % len(required))
elif len(checks) != 1 or checks[0] > required[0]:
    bad.append('the evidence is not checked before its upload')
elif re.search(r'^        (if|continue-on-error):', steps[required[0]], re.M):
    bad.append('the upload of the evidence is conditional or may fail unnoticed')
elif 'if-no-files-found: error' not in steps[required[0]]:
    bad.append('an upload without files is no error')
for i, step in enumerate(steps):
    lenient = re.search(r'^        (continue-on-error|if):|always\(\)', step, re.M)
    if lenient and not (i in uploads and i not in required and 'if: ${{ failure() || cancelled() }}' in step):
        bad.append('conditional or lenient: ' + step.splitlines()[0])
print('\n'.join(bad))
sys.exit(1 if bad else 0)
PY
)"; then ok "the evidence is uploaded or the run is red"; else bad "the upload of the evidence" "$out"; fi

echo "release_evidence_test: $pass passed, $fail failed"
[ "$fail" = 0 ]
