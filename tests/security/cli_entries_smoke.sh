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
# #91, #132 (re-audit 2026121800): the plugin's two command line scripts as real processes on an
# installed development site - what PHPUnit cannot run in its own process (cli_entries_test.php
# runs the scripts there): the exit status, an unknown option (exit 2), the help, the dry run's
# write protection and the repair of one orphaned row it inserts itself.
#
# It inserts and deletes one row of the plugin's table (cmid 999990, a course module that does
# not exist). Never point it at a production site.
#
# Usage: tests/security/cli_entries_smoke.sh --web=/path/to/moodle/web/root [--coverage=<directory>]
#   --coverage  every run of a script writes Xdebug's data into the directory (#178,
#               tools/coverage_collect.php); Xdebug has to be loaded or loadable as zend_extension
#
# @package    local_stackmatheditor
# @copyright  2026 Ralf Erlebach
# @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later

set -u
WEB=""
COVERAGE=""
for arg in "$@"; do
    case "$arg" in
        --coverage=*) COVERAGE="${arg#--coverage=}" ;;
        --web=*) WEB="${arg#--web=}" ;;
    esac
done
if [ -z "$WEB" ] || [ ! -f "$WEB/config.php" ] || [ ! -d "$WEB/local/stackmatheditor/cli" ]; then
    echo "usage: $0 --web=/path/to/moodle/web/root (an installed development site with the plugin)" >&2
    exit 2
fi
CLI="$WEB/local/stackmatheditor/cli"
WORK="$(mktemp -d)"
PASS=0
FAIL=0
ok() { PASS=$((PASS + 1)); echo "PASS $1"; }
fail() { FAIL=$((FAIL + 1)); echo "FAIL $1"; }
ERRORS='fatal error|undefined function|undefined method|warning:|notice:|deprecated:|exception|stack trace'

# A small helper with the site's database: count, insert or delete the test row. Written to the
# temporary directory, never into the site.
cat > "$WORK/row.php" <<'PHP'
<?php
define('CLI_SCRIPT', true);
require($argv[1] . '/config.php');
$table = 'local_stackmatheditor';
switch ($argv[2]) {
    case 'count':
        echo $DB->count_records($table);
        break;
    case 'insert':
        echo $DB->insert_record($table, (object) ['cmid' => 999990, 'questionbankentryid' => 0,
            'allowed_elements' => '{}', 'usermodified' => 0, 'timecreated' => time(), 'timemodified' => time()]);
        break;
    case 'exists':
        echo $DB->record_exists($table, ['id' => (int) $argv[3]]) ? 'yes' : 'no';
        break;
    case 'delete':
        $DB->delete_records($table, ['id' => (int) $argv[3]]);
        break;
}
PHP
db() { php "$WORK/row.php" "$WEB" "$@"; }
ROW=""
cleanup() {
    [ -n "$ROW" ] && db delete "$ROW" >/dev/null 2>&1
    rm -rf "$WORK"
}
trap cleanup EXIT

# PHP as the scripts are started with it: plain, or under Xdebug with the collector in front.
PHP=(php)
if [ -n "$COVERAGE" ]; then
    mkdir -p "$COVERAGE"
    PHP=(env "SME_COVERAGE_CLI=$(cd "$COVERAGE" && pwd)" XDEBUG_MODE=coverage php
        -d "auto_prepend_file=$WEB/local/stackmatheditor/tools/coverage_collect.php")
    php -r 'exit(extension_loaded("xdebug") ? 0 : 1);' || PHP+=(-d zend_extension=xdebug.so)
fi

# Run a script; its standard output, error output and exit status go to $WORK/<name>.{out,err,rc}.
run() {
    local name="$1" script="$2"
    shift 2
    "${PHP[@]}" "$CLI/$script" "$@" > "$WORK/$name.out" 2> "$WORK/$name.err"
    echo $? > "$WORK/$name.rc"
    # The log of the CI step shows what each run printed.
    echo "=== $script $* (exit $(cat "$WORK/$name.rc"))"
    cat "$WORK/$name.out" "$WORK/$name.err"
}
expect_rc() {
    if [ "$(cat "$WORK/$1.rc")" = "$2" ]; then ok "$1: exit status $2"; else fail "$1: exit status $(cat "$WORK/$1.rc"), expected $2"; fi
}
expect_out() {
    if grep -qF -- "$2" "$WORK/$1.out"; then ok "$1: prints '$2'"; else fail "$1: does not print '$2'"; fi
}
no_errors() {
    if grep -qiE "$ERRORS" "$WORK/$1.out" "$WORK/$1.err"; then fail "$1: a PHP error in the output"; else ok "$1: no PHP error"; fi
}

run diagnose diagnose_legacy_config.php
expect_rc diagnose 0
expect_out diagnose 'Configuration records:'
no_errors diagnose

run dryrun repair_config.php
expect_rc dryrun 0
expect_out dryrun 'Dry run - nothing changed'
no_errors dryrun

for option in --help -h; do
    run "help$option" repair_config.php "$option" --execute
    expect_rc "help$option" 0
    for listed in --orphans --duplicates --execute '-h, --help'; do
        expect_out "help$option" "$listed"
    done
    if grep -q 'Orphaned rows' "$WORK/help$option.out"; then fail "help$option: ran a repair"; else ok "help$option: no repair"; fi
done

run unknown repair_config.php --orphans --nonsense --execute
expect_rc unknown 2
if grep -qF -- '--nonsense' "$WORK/unknown.err"; then ok "unknown: names the option on the error output"; else fail "unknown: does not name the option"; fi
if [ -s "$WORK/unknown.out" ]; then fail "unknown: printed a report"; else ok "unknown: no report"; fi

# One orphaned row: the dry run and a repair of the other kind leave it, --orphans --execute
# deletes exactly it.
before="$(db count)"
ROW="$(db insert)"
if [ "$(db count)" = "$((before + 1))" ] && [ -n "$ROW" ]; then ok "orphan row $ROW inserted"; else fail "the orphan row was not inserted"; fi

run orphandry repair_config.php --orphans
expect_rc orphandry 0
expect_out orphandry "id=$ROW cmid=999990 qbeid=default"
expect_out orphandry 'Dry run - nothing changed'
if [ "$(db exists "$ROW")" = yes ] && [ "$(db count)" = "$((before + 1))" ]; then ok "orphandry: nothing deleted"; else fail "orphandry: the dry run changed the table"; fi

run duplicates repair_config.php --duplicates --execute
expect_rc duplicates 0
expect_out duplicates 'Scopes with duplicate rows: 0'
if [ "$(db exists "$ROW")" = yes ]; then ok "duplicates: the orphan is left to --orphans"; else fail "duplicates: deleted the orphan"; fi

run repair repair_config.php --orphans --execute
expect_rc repair 0
expect_out repair "id=$ROW cmid=999990"
expect_out repair 'deleted: 1'
no_errors repair
if [ "$(db exists "$ROW")" = no ] && [ "$(db count)" = "$before" ]; then ok "repair: exactly the orphan deleted"; ROW=""; else fail "repair: the table is not as before"; fi

run diagnoseafter diagnose_legacy_config.php
expect_rc diagnoseafter 0
expect_out diagnoseafter "Configuration records: $before"

echo "cli_entries_smoke: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
