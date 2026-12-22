#!/usr/bin/env bash
# .github/tools/scorecard-candidate.sh with a stand-in for the Scorecard binary (CI-01): both
# reports present and for this commit -> 0; a scan that fails, a report for another commit or a
# missing report -> 1, never a green job. The real binary runs in the dev CI only (downloaded and
# checked against its pinned SHA-256 there).
#
#   bash tests/security/scorecard_candidate_test.sh
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
PLUGIN="$(cd "$HERE/../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
pass=0
fail=0

# A git checkout to scan: one commit.
git -C "$WORK" init -q repo
git -C "$WORK/repo" -c user.email=t@example.invalid -c user.name=t commit -q --allow-empty -m one
SHA="$(git -C "$WORK/repo" rev-parse HEAD)"

# stub MODE: ok | fail-local | fail-repo | other-commit | no-json
stub () {
    cat > "$WORK/scorecard" <<EOF
#!/usr/bin/env bash
case "\$1" in version) echo "stub scorecard"; exit 0 ;; esac
mode="$1"
local=0; for a in "\$@"; do [ "\$a" = "--local=." ] && local=1; done
if [ "\$mode" = fail-local ] && [ \$local = 1 ]; then echo "local scan failed" >&2; exit 3; fi
if [ "\$mode" = fail-repo ] && [ \$local = 0 ]; then echo "repo scan failed" >&2; exit 3; fi
if [ "\$mode" = no-json ]; then echo "not json"; exit 0; fi
commit="$SHA"; [ "\$mode" = other-commit ] && [ \$local = 0 ] && commit=0000000000000000000000000000000000000000
echo "{\"scorecard\":{\"version\":\"stub\"},\"repo\":{\"commit\":\"\$commit\"},\"score\":7.1,\"checks\":[{\"name\":\"Pinned-Dependencies\",\"score\":10,\"reason\":\"all pinned\"},{\"name\":\"Branch-Protection\",\"score\":-1,\"reason\":\"internal error\"}]}"
EOF
    chmod +x "$WORK/scorecard"
}

case_ () {
    local mode="$1" want="$2"
    stub "$mode"
    rm -rf "$WORK/out"
    (cd "$WORK/repo" && SCORECARD_BIN="$WORK/scorecard" GITHUB_REPOSITORY=o/r GITHUB_SHA="$SHA" \
        bash "$PLUGIN/.github/tools/scorecard-candidate.sh" "$WORK/out" > "$WORK/log" 2>&1)
    local rc=$?
    if [ "$rc" = "$want" ]; then
        pass=$((pass + 1)); echo "  ok   $mode (exit $rc)"
    else
        fail=$((fail + 1)); echo "  FAIL $mode: exit $rc, want $want"; tail -5 "$WORK/log"
    fi
}

echo "scorecard-candidate.sh:"
case_ ok 0
grep -q 'Branch-Protection \[repository/default branch\]' "$WORK/log" \
    && { pass=$((pass + 1)); echo "  ok   repository checks are labelled"; } \
    || { fail=$((fail + 1)); echo "  FAIL repository checks are not labelled"; }
[ -s "$WORK/out/scorecard-local.json" ] && [ -s "$WORK/out/scorecard-repo.json" ] && grep -q "tree: " "$WORK/out/scorecard-run.txt" \
    && { pass=$((pass + 1)); echo "  ok   raw reports and commit/tree kept"; } \
    || { fail=$((fail + 1)); echo "  FAIL raw reports or commit/tree missing"; }
case_ fail-local 1
case_ fail-repo 1
case_ other-commit 1
case_ no-json 1

echo "scorecard-candidate: $pass passed, $fail failed"
[ "$fail" = 0 ]
