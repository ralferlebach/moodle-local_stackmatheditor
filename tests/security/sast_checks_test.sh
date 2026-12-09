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

echo '# Configuration errors fail'
printf 'includes:\n    - does-not-exist.neon\n' > "$sast/phpstan-broken.neon.tmp"
expect_nonzero 'phpstan: missing include' phpstan_run "$PLUGIN_DIR" phpstan-broken.neon.tmp
rm -f "$sast/phpstan-broken.neon.tmp"
printf '<NotAnIssueType errorLevel="suppress"\n' > "$tmp/broken.xml.inc"
expect 2 'psalm: broken exceptions file' env PSALM_EXCEPTIONS="$tmp/broken.xml.inc" \
    MOODLE_DIR="$MOODLE_DIR" PLUGIN_DIR="$PLUGIN_DIR" bash "$sast/run-psalm.sh" types "$tmp/psalm-broken"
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

echo "sast checks: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
