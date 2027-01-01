#!/usr/bin/env bash
# This file is part of Moodle - https://moodle.org/
#
# Moodle is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# Moodle is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with Moodle.  If not, see <https://www.gnu.org/licenses/>.
#
# #110: the plugin's command line scripts refuse a web request before they touch anything.
#
# Part 1 runs in a throwaway directory without Moodle. Every script of the inventory is served by
# PHP's built-in web server, once with register_argc_argv=On (the query string becomes $argv) and
# once with Off. The query names a synthetic "Moodle" whose config.php would write a marker file,
# and the developer tools are pointed at a synthetic PHP file they would rewrite. Expected: status
# 403, an empty body (no path, no error detail), no marker, the synthetic file unchanged.
#
# Part 2 (optional, with --moodle=<dir>) serves a real development site and requests the scripts
# with a fixed bootstrap. Moodle's own check refuses them inside config.php, before the plugin's
# code runs: the configuration table must hold the same rows before and after.
#
# Never point --moodle at a production site.
#
# Usage: tests/security/cli_guard_smoke.sh [--moodle=/path/to/dev/moodle] [--port=8790]
#
# @package    local_stackmatheditor
# @copyright  2026 Ralf Erlebach
# @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later

set -u
PLUGIN="$(cd "$(dirname "$0")/../.." && pwd)"
MOODLE=""
PORT=8790
for arg in "$@"; do
    case "$arg" in
        --moodle=*) MOODLE="${arg#--moodle=}" ;;
        --port=*) PORT="${arg#--port=}" ;;
    esac
done

# The inventory (#110). Scripts that choose their config.php or run without Moodle: the plugin's
# own guard has to refuse them. Kept in sync with docs/CLI-SCRIPTS.md.
OWN_GUARD=(
    tools/coverage_collect.php
    tools/coverage_gate.php
    tools/coverage_report.php
    tools/fix_phpdoc.php
    tools/mustache_check.php
    tests/release/smoke.php
    tests/concurrency/concurrent_save.php
    tests/upgrade/seed_before.php
    tests/upgrade/verify_after.php
    .github/setup-stack-cas.php
    .github/stack-behat-init.php
    .github/sast/psalm-loaders.php
    tests/playwright/seed-env.php
)
# Scripts with a fixed require of Moodle's config.php: Moodle refuses them before the plugin's
# code runs (lib/setup.php, "Command line scripts can not be executed from the web interface").
CORE_GUARD=(
    cli/diagnose_legacy_config.php
    cli/repair_config.php
    tests/playwright/seed.php
    tests/playwright/seed_adaptivequiz.php
    tests/playwright/env-report.php
    tests/playwright/attempt-state.php
    tests/playwright/adaptive-right.php
    tests/playwright/editor-switch.php
    tests/playwright/hold-lock.php
    tests/playwright/inputmode-default.php
    tests/playwright/frozen-config.php
    tests/playwright/plugins/seed-plugins.php
    tests/playwright/plugins/ggb-state.php
    tests/jest/export_buttons.php
    tests/jest/export_definitions.php
)

FAILURES=0
CHECKS=0
fail() { echo "  FAIL $*"; FAILURES=$((FAILURES + 1)); }
ok() { echo "  ok   $*"; }

# Part 0: the inventory is complete. Every PHP file that marks itself as started on its own (a
# CLI_SCRIPT definition or a PHP_SAPI check) is in one of the two lists, and every listed script
# is in docs/CLI-SCRIPTS.md. A new script that nobody listed fails here (psalm-loaders.php and
# seed_adaptivequiz.php were missing until 10.12.2026). Unit tests only mention the markers.
echo "Part 0: inventory"
listed=" ${OWN_GUARD[*]} ${CORE_GUARD[*]} "
while IFS= read -r file; do
    rel="${file#"$PLUGIN"/}"
    case "$rel" in tests/unit/*|*/vendor/*|*/node_modules/*) continue ;; esac
    CHECKS=$((CHECKS + 1))
    if [[ "$listed" == *" $rel "* ]]; then ok "$rel is in the inventory"; else fail "$rel starts on its own but is not in the inventory"; fi
done < <(grep -rlE "PHP_SAPI !== 'cli'|define\('CLI_SCRIPT'" --include='*.php' "$PLUGIN" | sort)
for rel in "${OWN_GUARD[@]}" "${CORE_GUARD[@]}"; do
    CHECKS=$((CHECKS + 1))
    if grep -qF "\`$rel\`" "$PLUGIN/docs/CLI-SCRIPTS.md"; then ok "$rel is in docs/CLI-SCRIPTS.md"; else fail "$rel is missing from docs/CLI-SCRIPTS.md"; fi
done

WORK="$(mktemp -d)"
SERVER_PID=""
cleanup() {
    [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null
    rm -rf "$WORK"
}
trap cleanup EXIT

# The synthetic world: a "Moodle" whose config.php leaves a marker, and a PHP file the doc fixer
# would rewrite.
mkdir -p "$WORK/fake/moodle" "$WORK/fake/victim" "$WORK/docroot/local/stackmatheditor"
cat > "$WORK/fake/moodle/config.php" <<PHP
<?php
file_put_contents('$WORK/fake/MARKER', 'config.php was included');
PHP
cat > "$WORK/fake/victim/sample.php" <<'PHP'
<?php
/**
 * Synthetic file.
 */
function sample($a) {
    return $a;
}
PHP
mkdir -p "$WORK/fake/victim/templates"
printf '{{#a}}x\n' > "$WORK/fake/victim/templates/t.mustache"
cp -a "$PLUGIN/." "$WORK/docroot/local/stackmatheditor/"
rm -rf "$WORK/docroot/local/stackmatheditor/tests/jest/node_modules" \
    "$WORK/docroot/local/stackmatheditor/tests/playwright/node_modules" 2>/dev/null
VICTIMSUM="$(sha256sum "$WORK/fake/victim/sample.php" | cut -d' ' -f1)"

# The query each script gets: a path it would load or rewrite.
query_for() {
    case "$1" in
        tools/fix_phpdoc.php) echo "$WORK/fake/victim" ;;
        tools/mustache_check.php) echo "$WORK/fake/victim/templates" ;;
        tools/coverage_gate.php) echo "$WORK/fake/victim/sample.php+0" ;;
        *) echo "$WORK/fake/moodle" ;;
    esac
}

start_server() {
    local root="$1" argcargv="$2"
    php -d register_argc_argv="$argcargv" -d display_errors=1 -d error_reporting=-1 \
        -S "127.0.0.1:$PORT" -t "$root" > "$WORK/server.log" 2>&1 &
    SERVER_PID=$!
    for _ in $(seq 1 50); do
        curl -s -o /dev/null "http://127.0.0.1:$PORT/" && return 0
        sleep 0.1
    done
    echo "web server did not start"
    exit 2
}

stop_server() {
    kill "$SERVER_PID" 2>/dev/null
    wait "$SERVER_PID" 2>/dev/null
    SERVER_PID=""
}

echo "Part 1: own guard, synthetic files, no Moodle"
for argcargv in On Off; do
    start_server "$WORK/docroot" "$argcargv"
    for script in "${OWN_GUARD[@]}"; do
        CHECKS=$((CHECKS + 1))
        rm -f "$WORK/fake/MARKER"
        url="http://127.0.0.1:$PORT/local/stackmatheditor/$script?$(query_for "$script")"
        status="$(curl -s -o "$WORK/body" -w '%{http_code}' "$url")"
        size="$(wc -c < "$WORK/body")"
        what="$script (register_argc_argv=$argcargv)"
        if [ "$status" != "403" ]; then
            fail "$what: status $status, expected 403"
        elif [ "$size" != "0" ]; then
            fail "$what: body of $size bytes, expected none: $(head -c 200 "$WORK/body")"
        elif [ -e "$WORK/fake/MARKER" ]; then
            fail "$what: config.php was included"
        elif [ "$(sha256sum "$WORK/fake/victim/sample.php" | cut -d' ' -f1)" != "$VICTIMSUM" ]; then
            fail "$what: the synthetic file was changed"
        else
            ok "$what: 403, empty, nothing touched"
        fi
    done
    stop_server
done

# The same scripts still work from the command line with safe fixtures (#110 AK02, D02).
echo "Part 1b: the developer tools still run from the command line"
CHECKS=$((CHECKS + 1))
if php "$PLUGIN/tools/fix_phpdoc.php" --dry-run "$WORK/fake/victim" > "$WORK/cli.out" 2>&1 \
        && [ "$(sha256sum "$WORK/fake/victim/sample.php" | cut -d' ' -f1)" = "$VICTIMSUM" ]; then
    ok "fix_phpdoc.php --dry-run runs and changes nothing"
else
    fail "fix_phpdoc.php --dry-run: $(tail -3 "$WORK/cli.out")"
fi
CHECKS=$((CHECKS + 1))
php "$PLUGIN/tools/mustache_check.php" "$WORK/fake/victim/templates" > "$WORK/cli.out" 2>&1
if [ $? -eq 1 ] && grep -q 'WARN unbalanced' "$WORK/cli.out"; then
    ok "mustache_check.php finds the unbalanced synthetic template"
else
    fail "mustache_check.php: $(tail -3 "$WORK/cli.out")"
fi
CHECKS=$((CHECKS + 1))
printf '<?xml version="1.0"?><coverage><project><file name="/x/local/stackmatheditor/lib.php"><metrics statements="10" coveredstatements="9"/></file></project></coverage>' \
    > "$WORK/clover.xml"
if php "$PLUGIN/tools/coverage_gate.php" "$WORK/clover.xml" 80 > "$WORK/cli.out" 2>&1; then
    ok "coverage_gate.php passes a synthetic report above the floor"
else
    fail "coverage_gate.php: $(tail -3 "$WORK/cli.out")"
fi

if [ -n "$MOODLE" ]; then
    echo "Part 2: fixed bootstrap against the development site $MOODLE"
    ROOT="$MOODLE"
    [ -d "$MOODLE/public" ] && ROOT="$MOODLE/public"
    count_rows() {
        (cd "$MOODLE" && php -r 'define("CLI_SCRIPT", true); require("config.php");
            echo $DB->count_records("local_stackmatheditor") . "/" . $DB->count_records("config_plugins");')
    }
    before="$(count_rows)"
    for argcargv in On Off; do
        start_server "$ROOT" "$argcargv"
        for script in "${CORE_GUARD[@]}"; do
            CHECKS=$((CHECKS + 1))
            url="http://127.0.0.1:$PORT/local/stackmatheditor/$script?--execute&--duplicates&--orphans&0"
            status="$(curl -s -o "$WORK/body" -w '%{http_code}' "$url")"
            what="$script (register_argc_argv=$argcargv)"
            if grep -q 'Command line scripts can not be executed from the web interface' "$WORK/body" \
                    && ! grep -qiE "stack trace|$MOODLE|Fatal error|Warning:" "$WORK/body"; then
                ok "$what: refused by Moodle ($status)"
            else
                fail "$what: status $status, body $(head -c 200 "$WORK/body")"
            fi
        done
        stop_server
    done
    after="$(count_rows)"
    CHECKS=$((CHECKS + 1))
    if [ "$before" = "$after" ]; then
        ok "configuration and plugin settings unchanged ($after rows)"
    else
        fail "rows changed: $before -> $after"
    fi
fi

echo
echo "$CHECKS checks, $FAILURES failed"
[ "$FAILURES" -eq 0 ]
