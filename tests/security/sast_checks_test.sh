#!/usr/bin/env bash
# Tests of the PHP SAST gates (#121): PHPStan level 8 and Psalm (errorLevel 2 plus taint analysis)
# pass on the plugin, and each one fails - with a non-zero exit, never a green run - for a rule
# violation, a configuration error and a missing analysis target. The taint fixtures prove the
# taint sources, sinks and escapes: every unsafe fixture is reported, no safe one is.
#
#   MOODLE_DIR=<moodle root> PLUGIN_DIR=<plugin in that site> bash tests/security/sast_checks_test.sh
#
# Needs the tools from .github/sast (composer install there). Runs from any directory.
set -u
here="$(cd "$(dirname "$0")/../.." && pwd)"
sast="$here/.github/sast"
: "${MOODLE_DIR:?MOODLE_DIR not set}"
: "${PLUGIN_DIR:?PLUGIN_DIR not set}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
phpstan="$sast/vendor/bin/phpstan"
[ -x "$phpstan" ] || phpstan="php $sast/vendor/bin/phpstan.phar"
fail=0
pass=0
blocked=0
expect() {
    local want="$1" name="$2"; shift 2
    "$@" >"$tmp/out" 2>&1
    local rc=$?
    if [ "$rc" -eq "$want" ]; then
        pass=$((pass + 1)); printf 'ok    %s (exit %s)\n' "$name" "$rc"
    else
        fail=$((fail + 1)); printf 'FAIL  %s (exit %s, wanted %s)\n' "$name" "$rc" "$want"; tail -20 "$tmp/out"
    fi
}
expect_nonzero() {
    local name="$1"; shift
    "$@" >"$tmp/out" 2>&1
    local rc=$?
    if [ "$rc" -ne 0 ]; then
        pass=$((pass + 1)); printf 'ok    %s (exit %s)\n' "$name" "$rc"
    else
        fail=$((fail + 1)); printf 'FAIL  %s (exit 0, wanted a failure)\n' "$name"; tail -20 "$tmp/out"
    fi
}
phpstan_run() {
    # phpstan_run <plugin dir> [config]
    (cd "$sast" && MOODLE_DIR="$MOODLE_DIR" PLUGIN_DIR="$1" RUNNER_TMP_PHPSTAN="$tmp/phpstan" \
        $phpstan analyse -c "${2:-phpstan.neon}" --no-progress --memory-limit=2G)
}
psalm_run() {
    # psalm_run <mode> <plugin dir>
    MOODLE_DIR="$MOODLE_DIR" PLUGIN_DIR="$2" bash "$sast/run-psalm.sh" "$1" "$tmp/psalm-$1"
}

# A copy of the plugin with one type error and one SQL injection, inside the same Moodle tree so
# the bootstrap resolves it like the real one.
probe="$(dirname "$PLUGIN_DIR")/stackmatheditor_sastprobe"
rm -rf "$probe"
cp -r "$PLUGIN_DIR" "$probe"
trap 'rm -rf "$tmp" "$probe"' EXIT
cat > "$probe/classes/sast_probe.php" <<'PHP'
<?php
namespace local_stackmatheditor;

defined('MOODLE_INTERNAL') || die();

/**
 * SAST probe (tests/security/sast_checks_test.sh): one type error, one SQL injection.
 *
 * @package local_stackmatheditor
 */
class sast_probe {
    /**
     * Wrong return type on purpose.
     *
     * @return int
     */
    public static function count(): int {
        return 'not a number';
    }

    /**
     * Request data concatenated into SQL on purpose.
     *
     * @return array<mixed>
     */
    public static function find(): array {
        global $DB;
        $name = optional_param('name', '', PARAM_RAW);
        return $DB->get_records_sql("SELECT id FROM {user} WHERE username = '" . $name . "'");
    }
}
PHP

echo '# The gates pass on the plugin'
expect 0 'phpstan level 8 on the plugin' phpstan_run "$PLUGIN_DIR"
expect 0 'psalm types on the plugin' psalm_run types "$PLUGIN_DIR"
expect 0 'psalm taint on the plugin' psalm_run taint "$PLUGIN_DIR"
expect 0 'psalm taint fixtures: unsafe reported, safe not' psalm_run fixtures "$PLUGIN_DIR"

echo '# Rule violations fail'
expect_nonzero 'phpstan: type error in the probe' phpstan_run "$probe"
grep -q "sast_probe" "$tmp/out" || { fail=$((fail + 1)); echo 'FAIL  phpstan did not name the probe'; }
expect 1 'psalm types: type error in the probe' psalm_run types "$probe"
grep -q "classes/sast_probe.php:.* InvalidReturnStatement" "$tmp/out" \
    || { fail=$((fail + 1)); echo 'FAIL  psalm types did not report the probe'; }
expect 1 'psalm taint: SQL injection in the probe' psalm_run taint "$probe"
grep -q "classes/sast_probe.php:.* TaintedSql" "$tmp/out" \
    || { fail=$((fail + 1)); echo 'FAIL  psalm taint did not report the probe'; }

echo '# Reports and loaders (#121: CI run 48266155421)'
# CI passes a relative report directory; the report must land there, not in Psalm's work directory.
mkdir -p "$tmp/rel"
expect 0 'psalm types with a relative report dir' bash -c \
    "cd '$tmp/rel' && MOODLE_DIR='$MOODLE_DIR' PLUGIN_DIR='$PLUGIN_DIR' bash '$sast/run-psalm.sh' types ci-logs"
[ -s "$tmp/rel/ci-logs/psalm-types.json" ] && { pass=$((pass + 1)); echo 'ok    the report is in the relative report dir'; } \
    || { fail=$((fail + 1)); echo 'FAIL  no report in the relative report dir'; }
# The tools' own class loader is in front of Moodle's after the bootstrap: Moodle's vendor holds
# another php-parser than Psalm needs.
expect 0 'psalm bootstrap: the tools are loaded from their own vendor' env MOODLE_DIR="$MOODLE_DIR" \
    php "$sast/psalm-loaders.php"
# The diagnostics step of CI (run 48373280422 passed three packages to one `composer show`, which
# reads the second as a version constraint, and lost its output in a pipe): one call per
# package, every output and exit code kept, the loader check run regardless.
if [ -f "$sast/vendor/composer/installed.json" ]; then
    mkdir -p "$tmp/rel2"
    expect 0 'tool versions: one composer show per package, then the loaders' bash -c \
        "cd '$tmp/rel2' && MOODLE_DIR='$MOODLE_DIR' bash '$sast/tool-versions.sh' ci-logs"
    log="$tmp/rel2/ci-logs/sast-tool-versions.log"
    if [ "$(grep -c '^## exit 0$' "$log" 2>/dev/null)" = 4 ] && grep -q '^name *: vimeo/psalm' "$log" \
        && grep -q '^## exit 0$' "$tmp/rel2/ci-logs/psalm-loaders.log"; then
        pass=$((pass + 1)); echo 'ok    four packages and the loaders logged with exit codes'
    else
        fail=$((fail + 1)); echo 'FAIL  tool versions log incomplete'; cat "$log"
    fi
    expect_nonzero 'tool versions: a missing package fails' env SAST_TOOL_PACKAGES='vimeo/psalm does-not/exist' \
        MOODLE_DIR="$MOODLE_DIR" bash "$sast/tool-versions.sh" "$tmp/tv-missing"
    if grep -A3 '^## composer show .* does-not/exist' "$tmp/tv-missing/sast-tool-versions.log" | grep -qv '^## ' \
        && grep -q '^## exit 0$' "$tmp/tv-missing/psalm-loaders.log"; then
        pass=$((pass + 1)); echo "ok    composer's message kept, the loaders still checked"
    else
        fail=$((fail + 1)); echo 'FAIL  missing package: message or loader check lost'
    fi
else
    # PHAR stand-in (no Composer install of .github/sast): `composer show` cannot be tested
    # here. Counted as blocked, never as passed (local B1, 10.12.2026); CI installs Composer.
    blocked=$((blocked + 3)); echo 'BLOCKED tool versions (3 cases): no Composer install of .github/sast'
fi

echo '# Configuration errors fail'
printf 'includes:\n    - does-not-exist.neon\n' > "$sast/phpstan-broken.neon.tmp"
expect_nonzero 'phpstan: missing include' phpstan_run "$PLUGIN_DIR" phpstan-broken.neon.tmp
rm -f "$sast/phpstan-broken.neon.tmp"
printf '<NotAnIssueType errorLevel="suppress"\n' > "$tmp/broken.xml.inc"
expect 2 'psalm: broken exceptions file' env PSALM_EXCEPTIONS="$tmp/broken.xml.inc" \
    MOODLE_DIR="$MOODLE_DIR" PLUGIN_DIR="$PLUGIN_DIR" bash "$sast/run-psalm.sh" types "$tmp/psalm-broken"
# A report of an earlier, passing run must not survive a run that fails before writing one.
mkdir -p "$tmp/psalm-stale" && echo '[]' > "$tmp/psalm-stale/psalm-types.json"
expect 2 'psalm: a failing run next to an old passing report' env PSALM_EXCEPTIONS="$tmp/broken.xml.inc" \
    MOODLE_DIR="$MOODLE_DIR" PLUGIN_DIR="$PLUGIN_DIR" bash "$sast/run-psalm.sh" types "$tmp/psalm-stale"
[ ! -e "$tmp/psalm-stale/psalm-types.json" ] && { pass=$((pass + 1)); echo 'ok    the old report is gone'; } \
    || { fail=$((fail + 1)); echo 'FAIL  the old report is still there'; }
python3 -I "$sast/psalm-filter.py" "$tmp/no-report.json" "$PLUGIN_DIR" >/dev/null 2>&1
[ $? -eq 2 ] && { pass=$((pass + 1)); echo 'ok    psalm-filter: missing report (exit 2)'; } \
    || { fail=$((fail + 1)); echo 'FAIL  psalm-filter accepted a missing report'; }

echo '# Missing targets fail'
expect_nonzero 'phpstan: plugin dir missing' phpstan_run "$tmp/no-plugin"
expect 2 'psalm: plugin dir missing' psalm_run types "$tmp/no-plugin"
expect 2 'psalm: MOODLE_DIR missing' env MOODLE_DIR="$tmp/no-moodle" PLUGIN_DIR="$PLUGIN_DIR" \
    bash "$sast/run-psalm.sh" types "$tmp/psalm-nomoodle"
mkdir -p "$tmp/no-fixtures"
expect 2 'psalm-filter: no fixtures' python3 -I "$sast/psalm-filter.py" --fixtures "$tmp/psalm-fixtures/psalm-fixtures.json" "$tmp/no-fixtures"

echo "sast checks: $pass passed, $fail failed, $blocked blocked"
# A failure is 1, a blocked case 3: neither is a green run.
[ "$fail" -eq 0 ] || exit 1
[ "$blocked" -eq 0 ] || exit 3
exit 0
