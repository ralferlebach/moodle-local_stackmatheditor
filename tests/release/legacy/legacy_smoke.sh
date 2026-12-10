#!/usr/bin/env bash
# #107 DoD 3 / #71: the editor on a STACK without the free-text input (STACK 4.12.0, before 4.13.0).
#
#   bash tests/release/legacy/legacy_smoke.sh <moodle dir> <base url> [report.json]
#
# The site: Moodle 4.5 with STACK 4.12.0 (no stack/input/freetext), its question behaviours,
# qbank_importasversion and this plugin. The seed (tests/playwright/seed.php) imports every
# fixture it can; the free-text quizzes cannot be imported on this STACK and are reported as
# skipped by the seed - that is the expected legacy state. Then the classic-input suites run
# strictly: the editor on algebraic, equivalence, matrix and textarea inputs, Check, stored value,
# reload, review, typed Unicode. Development tooling; not part of the release archive.
set -u
moodle="${1:?moodle dir}"
base="${2:?base url}"
report="${3:-}"
web="$moodle"; [ -d "$moodle/public" ] && web="$moodle/public"
stack="$web/question/type/stack"
[ -f "$stack/version.php" ] || { echo "legacy: no STACK in $stack" >&2; exit 2; }
if [ -d "$stack/stack/input/freetext" ]; then
    echo "legacy: this STACK has the free-text input; the smoke is for a STACK before 4.13.0" >&2
    exit 2
fi
echo "legacy: STACK $(grep -oP "release\s*=\s*'\K[^']+" "$stack/version.php")"
here="$(cd "$(dirname "$0")/../../playwright" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# CI-03: the seed hands over through its JSON file and seed-env.php; its output is diagnosis only
# and is never sourced. On this STACK the free-text quizzes are not applicable (no such input).
(cd "$web" && php local/stackmatheditor/tests/playwright/seed.php --strict --json="$work/seed.json") \
    > "$work/seed.log" 2>&1 || { cat "$work/seed.log" >&2; exit 2; }
php "$here/seed-env.php" "$work/seed.json" \
    --require=SME_BASE_URL,SME_COURSE_ID,SME_USER_PASS,SME_SETTINGS_CMID,SME_VISIBLE_CMID,SME_EQUIV_CMID \
    > "$work/seed.env" || exit 2
grep -q '^SME_SEED_NA_TYPES=.*freetext' "$work/seed.env" \
    || { echo "legacy: the seed did not report the free-text input as not applicable" >&2; exit 2; }
while IFS= read -r line; do
    export "${line?}"
done < "$work/seed.env"
export SME_BASE_URL="$base" SME_STRICT_FIXTURES=1
cd "$here" || exit 2
# The specs are the profile "legacy" of profiles.js; run-summary.js checks the same profile.
export SME_PROFILE=legacy
if [ -n "$report" ]; then
    PLAYWRIGHT_JSON_OUTPUT_NAME="$report" npx playwright test --reporter=list,json
else
    npx playwright test
fi
