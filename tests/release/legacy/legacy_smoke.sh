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
env_file="$(mktemp)"
trap 'rm -f "$env_file"' EXIT
(cd "$web" && php local/stackmatheditor/tests/playwright/seed.php) > "$env_file" || exit 2
set -a; . <(sed -n 's/^export //p' "$env_file"); set +a
export SME_BASE_URL="$base" SME_STRICT_FIXTURES=1
cd "$here" || exit 2
args=(smoke.spec.js editor-rendering.spec.js capture-flush.spec.js visible-value.spec.js equiv.spec.js
      unicode.spec.js readonly-review.spec.js)
if [ -n "$report" ]; then
    PLAYWRIGHT_JSON_OUTPUT_NAME="$report" npx playwright test "${args[@]}" --reporter=list,json
else
    npx playwright test "${args[@]}"
fi
