#!/usr/bin/env bash
# #176 / #107 DoD 3: the editor on the oldest STACK version.php allows.
#
#   bash tests/release/legacy/legacy_smoke.sh <moodle dir> <base url> [report.json]
#
# The site: Moodle 4.5 with the declared minimum of qtype_stack (now STACK 4.15.0, tag v4.15.0), its
# question behaviours, qbank_importasversion and this plugin. Another STACK is refused: the result would
# say nothing about the minimum. The seed (tests/playwright/seed.php) builds every quiz; then the
# classic-input suites run strictly: the editor on algebraic, equivalence, matrix and textarea inputs,
# Check, stored value, reload, review, typed Unicode. Development tooling; not part of the release
# archive.
set -u
moodle="${1:?moodle dir}"
base="${2:?base url}"
report="${3:-}"
web="$moodle"; [ -d "$moodle/public" ] && web="$moodle/public"
stack="$web/question/type/stack"
[ -f "$stack/version.php" ] || { echo "legacy: no STACK in $stack" >&2; exit 2; }
number () { sed -n "s/^ *$2 *=>* *\([0-9]\{10\}\)[,;].*/\1/p" "$1" | head -1; }
installed="$(number "$stack/version.php" '\$plugin->version')"
minimum="$(number "$web/local/stackmatheditor/version.php" "'qtype_stack'")"
if [ -z "$installed" ] || [ "$installed" != "$minimum" ]; then
    echo "legacy: this STACK is ${installed:-unknown}; the smoke is for the declared minimum ${minimum:-unknown}" >&2
    exit 2
fi
echo "legacy: STACK $installed ($(grep -oP "release\s*=\s*'\K[^']+" "$stack/version.php"))"
here="$(cd "$(dirname "$0")/../../playwright" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# CI-03: the seed hands over through its JSON file and seed-env.php; its output is diagnosis only
# and is never sourced.
(cd "$web" && php local/stackmatheditor/tests/playwright/seed.php --strict --json="$work/seed.json") \
    > "$work/seed.log" 2>&1 || { cat "$work/seed.log" >&2; exit 2; }
php "$here/seed-env.php" "$work/seed.json" \
    --require=SME_BASE_URL,SME_COURSE_ID,SME_USER_PASS,SME_SETTINGS_CMID,SME_VISIBLE_CMID,SME_EQUIV_CMID \
    > "$work/seed.env" || exit 2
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
