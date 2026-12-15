#!/usr/bin/env bash
# OpenSSF Scorecard on the checked-out candidate, not published (#124, CI-01).
#
# The scorecard-action refuses every branch but the default one ("Only the default branch main
# is supported", run 48554819504), also with publish_results: false. This runs the official CLI
# instead:
#   - the release archive of SCORECARD_VERSION, checked against SCORECARD_SHA256 - the SHA-256
#     that the release's checksum list and its SLSA provenance (multiple.intoto.jsonl) both give;
#   - candidate code checks: `--local=.` on the checked-out tree (the checks Scorecard can run on
#     files: binary artefacts, dangerous workflows, pinned dependencies, token permissions, ...);
#   - repository checks: `--repo` at `--commit` GITHUB_SHA through the API with the job's
#     read-only GITHUB_TOKEN. Some of them describe the repository or its default branch, not
#     this commit (branch protection, maintenance, code review); the summary says which.
# Nothing is published: no OIDC token, no SARIF upload, no badge. Both raw reports, the tool's
# version and the commit and tree they belong to are written to OUT. A scan that fails or
# reports another commit fails this script; a low score does not (no score threshold).
#
#   SCORECARD_VERSION=5.7.0 SCORECARD_SHA256=<sha256> GITHUB_TOKEN=... \
#     bash .github/tools/scorecard-candidate.sh OUT
#
# SCORECARD_BIN (tests only) names a binary to use instead of the verified download.
set -uo pipefail

out="${1:?usage: scorecard-candidate.sh OUT}"
mkdir -p "$out"
: "${GITHUB_REPOSITORY:?}" "${GITHUB_SHA:?}"
tmp="${RUNNER_TEMP:-$(mktemp -d)}"
status=0

if [ -n "${SCORECARD_BIN:-}" ]; then
    bin="$SCORECARD_BIN"
else
    : "${SCORECARD_VERSION:?}" "${SCORECARD_SHA256:?}"
    tarball="scorecard_${SCORECARD_VERSION}_linux_amd64.tar.gz"
    curl -fsSL --retry 3 --max-time 180 -o "$tmp/$tarball" \
        "https://github.com/ossf/scorecard/releases/download/v${SCORECARD_VERSION}/${tarball}" \
        || { echo "::error::could not download $tarball"; exit 1; }
    echo "${SCORECARD_SHA256}  $tmp/$tarball" | sha256sum -c - \
        || { echo "::error::$tarball does not have the pinned SHA-256 - not run"; exit 1; }
    # Not under OUT: the reports are uploaded, the 80 MB binary is not (run 48683700260 uploaded it).
    mkdir -p "$tmp/scorecard-bin"
    tar -xzf "$tmp/$tarball" -C "$tmp/scorecard-bin" scorecard
    bin="$tmp/scorecard-bin/scorecard"
fi

{
    echo "commit: $GITHUB_SHA"
    echo "tree: $(git rev-parse "HEAD^{tree}")"
    echo "checked out: $(git rev-parse HEAD)"
    echo "scorecard: ${SCORECARD_VERSION:-test binary} (sha256 ${SCORECARD_SHA256:-n/a})"
    "$bin" version 2>&1
} > "$out/scorecard-run.txt"
cat "$out/scorecard-run.txt"
[ "$(git rev-parse HEAD)" = "$GITHUB_SHA" ] \
    || { echo "::error::the checked-out commit is not $GITHUB_SHA"; status=1; }

# Candidate code: the files of this commit.
"$bin" --local=. --format=json --show-details > "$out/scorecard-local.json" 2> "$out/scorecard-local.err"
rc=$?
[ "$rc" = 0 ] || { echo "::error::scorecard --local ended with $rc"; tail -20 "$out/scorecard-local.err"; status=1; }

# Repository: the API view at this commit, read-only token.
GITHUB_AUTH_TOKEN="${GITHUB_TOKEN:-}" "$bin" --repo="github.com/${GITHUB_REPOSITORY}" --commit="$GITHUB_SHA" \
    --format=json --show-details > "$out/scorecard-repo.json" 2> "$out/scorecard-repo.err"
rc=$?
[ "$rc" = 0 ] || { echo "::error::scorecard --repo ended with $rc"; tail -20 "$out/scorecard-repo.err"; status=1; }

python3 -I - "$out" "$GITHUB_SHA" <<'PY' || status=1
import json, os, sys
out, sha = sys.argv[1], sys.argv[2]
# Checks whose result is about the repository or its default branch, not the files of a commit.
REPOSITORY = {'Branch-Protection', 'Code-Review', 'Contributors', 'Maintained', 'Packaging',
              'Signed-Releases', 'CII-Best-Practices', 'Vulnerabilities', 'Webhooks', 'CI-Tests', 'SAST'}
ok = True
for kind, name in (('candidate code (--local)', 'scorecard-local.json'), ('repository at the commit (--repo)', 'scorecard-repo.json')):
    path = os.path.join(out, name)
    try:
        report = json.load(open(path))
    except Exception as e:
        print(f'::error::{name}: no report ({e})')
        ok = False
        continue
    commit = (report.get('repo') or {}).get('commit')
    print(f'## {kind}: {name}')
    print(f"scorecard {(report.get('scorecard') or {}).get('version')}, commit {commit}, aggregate {report.get('score')}")
    if name == 'scorecard-repo.json' and commit != sha:
        print(f'::error::{name} is for commit {commit}, not {sha}')
        ok = False
    for check in sorted(report.get('checks', []), key=lambda c: (c.get('score', -1), c.get('name', ''))):
        scope = 'repository/default branch' if check.get('name') in REPOSITORY else 'files of the commit'
        note = ''
        if name == 'scorecard-repo.json' and check.get('name') not in REPOSITORY and check.get('score') == -1:
            # In API mode at a commit that is not the default branch's head, Scorecard 5.7 read no
            # files (run 48683700260: "no workflows found", "no dependencies found"): not a result.
            note = ' - not evaluated in API mode, see the --local report'
        print(f"{check.get('score'):>3}  {check.get('name')} [{scope}]: {check.get('reason')}{note}")
        if check.get('name') == 'Vulnerabilities':
            for detail in check.get('details') or []:
                print(f'       {detail}')
    print('Triage of the findings: docs/SUPPLY-CHAIN.md, "Scorecard findings on the candidate".')
sys.exit(0 if ok else 1)
PY
exit "$status"
