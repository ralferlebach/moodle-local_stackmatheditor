#!/usr/bin/env bash
# Tests of the PHP coverage report and its checks (#132 D01): tools/coverage_report.php on a
# synthetic plugin whose Xdebug data the test writes itself.
#
#   bash tests/security/coverage_report_test.sh [<real raw.json>]
#
# Positive: complete data gives the figures, the Clover report with repository-relative names and
# exit 0. Negative, each must not be green: missing, unparsable and foreign raw data; a scope file
# that does not exist; a scope file the run never loaded (measured at zero, so the minimum fails);
# an arm not taken (stays uncovered); lines or branches below the minimum; more skipped tests than
# allowed; an unknown option and a threshold that is no number. The top level of a file counts
# with its lines only. Needs PHP with Xdebug available as a zend extension (the coverage cell).
# With a real raw.json of the plugin's PHPUnit run, that one is evaluated as well (no minimum).
set -u
root="$(cd "$(dirname "$0")/../.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
fail=0
pass=0
expect() {
    local want="$1" name="$2"; shift 2
    "$@" >"$tmp/out" 2>&1
    local rc=$?
    if [ "$rc" -eq "$want" ]; then
        pass=$((pass + 1)); printf 'ok    %s (exit %s)\n' "$name" "$rc"
    else
        fail=$((fail + 1)); printf 'FAIL  %s (exit %s, wanted %s)\n' "$name" "$rc" "$want"; cat "$tmp/out"
    fi
}
check() {
    # check <name> <python expression on the JSON summary s>
    if python3 -I - "$tmp/summary.json" "$2" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))
sys.exit(0 if eval(sys.argv[2]) else 1)
PY
    then pass=$((pass + 1)); printf 'ok    %s\n' "$1"
    else fail=$((fail + 1)); printf 'FAIL  %s\n' "$1"; cat "$tmp/summary.json"
    fi
}

if ! php -n -d zend_extension=xdebug.so -r 'exit(extension_loaded("xdebug") ? 0 : 1);' 2>/dev/null; then
    echo "coverage_report_test: Xdebug is not available as a zend extension - cannot run" >&2
    exit 2
fi

# The synthetic plugin: the tool, a scope declaration, a class, a script and an unrun class.
p="$tmp/plugin"
mkdir -p "$p/tools" "$p/tests" "$p/classes"
cp "$root/tools/coverage_report.php" "$p/tools/"
cat > "$p/tests/coverage.php" <<'PHP'
<?php
defined('MOODLE_INTERNAL') || die();
return new class extends \phpunit_coverage_info {
    protected $includelistfolders = ['classes'];
    protected $includelistfiles = ['run.php'];
};
PHP
cat > "$p/classes/a.php" <<'PHP'
<?php
namespace x;
class a {
    public static function f($v) {
        if ($v > 1) {
            return 1;
        }
        return 2;
    }
}
PHP
cat > "$p/classes/unrun.php" <<'PHP'
<?php
namespace x;
class unrun {
    public static function g($v) {
        return $v ? 1 : 2;
    }
}
PHP
cat > "$p/run.php" <<'PHP'
<?php
if (isset($argv)) {
    echo 'x';
}
PHP

# Xdebug's data as the collector writes it: the plugin as installed under local/stackmatheditor.
raw() {
    # raw <file> <arm 2 taken 0|1> <include unrun 0|1> <plugin path>
    python3 -I - "$1" "$2" "$3" "$4" <<'PY'
import json, sys
out, taken, unrun, plugin = sys.argv[1], sys.argv[2] == '1', sys.argv[3] == '1', sys.argv[4]
files = {
    plugin + '/classes/a.php': {
        'lines': {'5': 1, '6': 1, '8': 1 if taken else -1, '10': -2},
        'functions': {
            'x\\a->f': {
                '0': {'line_start': 5, 'line_end': 5, 'hit': 1, 'out': [3, 6], 'out_hit': [1, 1 if taken else 0]},
                '3': {'line_start': 6, 'line_end': 6, 'hit': 1, 'out': [2147483645], 'out_hit': [0]},
                '6': {'line_start': 8, 'line_end': 8, 'hit': 1 if taken else 0, 'out': [2147483645], 'out_hit': [0]},
            },
            # The top level: two exits, never recorded - must not count.
            '{main}': {'0': {'line_start': 2, 'line_end': 2, 'hit': 0, 'out': [1, 2], 'out_hit': [0, 0]}},
        },
    },
    plugin + '/run.php': {'lines': {'2': 1, '3': 1}, 'functions': {
        '{main}': {'0': {'line_start': 2, 'line_end': 2, 'hit': 0, 'out': [1, 2], 'out_hit': [0, 0]}}}},
}
if unrun:
    files[plugin + '/classes/unrun.php'] = {'lines': {'5': 1}, 'functions': {'x\\unrun->g': {
        '0': {'line_start': 5, 'line_end': 5, 'hit': 1, 'out': [1, 2], 'out_hit': [1, 1]}}}}
json.dump({'tool': 'xdebug test', 'php': '8', 'plugin': plugin, 'files': files}, open(out, 'w'))
PY
}
tool="$p/tools/coverage_report.php"
inst="/srv/moodle/local/stackmatheditor"

raw "$tmp/all.json" 1 1 "$inst"
expect 0 "complete data, every arm taken" php "$tool" "$tmp/all.json" --json="$tmp/summary.json" \
    --clover="$tmp/clover.xml" --min-lines=100 --min-branches=100
check "lines 6/6 in three files" "s['total']['lines'] == [6, 6] and len(s['files']) == 3"
check "branches: two decisions of methods, {main} not counted" "s['total']['branches'] == [4, 4]"
check "per-file figures" "s['files']['classes/a.php']['lines'] == [3, 3] and s['files']['run.php']['branches'] == [0, 0]"
if python3 -I -c "import sys, xml.etree.ElementTree as E; r=E.parse(sys.argv[1]).getroot(); n=[f.get('name') for f in r.iter('file')]; sys.exit(0 if n == ['classes/a.php', 'classes/unrun.php', 'run.php'] and r.find('project/metrics').get('statements') == '6' else 1)" "$tmp/clover.xml"; then
    pass=$((pass + 1)); echo "ok    Clover: repository-relative names, the same counters"
else
    fail=$((fail + 1)); echo "FAIL  Clover: repository-relative names, the same counters"
fi

raw "$tmp/arm.json" 0 1 "$inst"
expect 1 "an arm not taken is below 100 % branches" php "$tool" "$tmp/arm.json" --json="$tmp/summary.json" --min-branches=100
check "the arm and its line stay uncovered" "s['files']['classes/a.php']['branches'] == [1, 2] and s['files']['classes/a.php']['uncoveredlines'] == [8]"
expect 1 "lines below the minimum" php "$tool" "$tmp/arm.json" --min-lines=90
expect 0 "the same data at a minimum it reaches" php "$tool" "$tmp/arm.json" --min-lines=80 --min-branches=75

raw "$tmp/unrun.json" 1 0 "$inst"
expect 1 "a scope file the run never loaded counts at zero" php "$tool" "$tmp/unrun.json" --json="$tmp/summary.json" --min-lines=100
check "the unrun file: measured, nothing covered, its arms counted" \
    "s['files']['classes/unrun.php']['run'] is False and s['files']['classes/unrun.php']['lines'][0] == 0 and s['files']['classes/unrun.php']['lines'][1] > 0 and s['files']['classes/unrun.php']['branches'] == [0, 2]"

expect 2 "missing raw data" php "$tool" "$tmp/nothing.json"
echo 'not json' > "$tmp/bad.json"
expect 2 "unparsable raw data" php "$tool" "$tmp/bad.json"
echo '{"files": {}}' > "$tmp/incomplete.json"
expect 2 "raw data without its plugin and tool" php "$tool" "$tmp/incomplete.json"
raw "$tmp/foreign.json" 1 1 "/srv/moodle/local/otherplugin"
expect 2 "raw data of another plugin" php "$tool" "$tmp/foreign.json"
expect 2 "an unknown option" php "$tool" "$tmp/all.json" --min-statements=85
expect 2 "a threshold that is no number" php "$tool" "$tmp/all.json" --min-lines=high

cat > "$tmp/junit.xml" <<'XML'
<testsuites><testsuite><testcase name="a"/><testcase name="b"><skipped/></testcase><testcase name="c"><skipped/></testcase></testsuite></testsuites>
XML
expect 1 "two skipped tests, one allowed" php "$tool" "$tmp/all.json" --junit="$tmp/junit.xml" --allowed-skips=1
expect 0 "two skipped tests, two allowed" php "$tool" "$tmp/all.json" --junit="$tmp/junit.xml" --allowed-skips=2
expect 2 "an unreadable JUnit report" php "$tool" "$tmp/all.json" --junit="$tmp/nojunit.xml"

# A scope file that does not exist on disk.
cp "$p/tests/coverage.php" "$tmp/coverage.php.bak"
sed -i "s/'run.php'/'run.php', 'gone.php'/" "$p/tests/coverage.php"
expect 2 "a scope file that does not exist" php "$tool" "$tmp/all.json"
cp "$tmp/coverage.php.bak" "$p/tests/coverage.php"

# Before the upload (check-upload): the flag's own format, plugin paths, the published commit.
sha=0123456789abcdef0123456789abcdef01234567
other=fedcba9876543210fedcba9876543210fedcba98
expect 0 "the PHP report of this commit" php "$tool" "$tmp/all.json" --json="$tmp/php.json" \
    --clover="$tmp/php.xml" --sha="$sha"
printf '%s\n' "$sha" > "$tmp/commit.txt"
printf 'TN:\nSF:amd/src/a.js\nDA:1,1\nLF:1\nLH:1\nend_of_record\n' > "$tmp/lcov.info"
up() { php "$tool" check-upload "$@"; }
expect 0 "upload: PHP report, its flag, its commit" up --flag=phpunit-moodle45 --file="$tmp/php.xml" --commit="$tmp/php.json" --sha="$sha"
expect 0 "upload: JavaScript report, its flag, its commit" up --flag=jest --file="$tmp/lcov.info" --commit="$tmp/commit.txt" --sha="$sha"
expect 1 "upload: a report of another commit" up --flag=phpunit-moodle45 --file="$tmp/php.xml" --commit="$tmp/php.json" --sha="$other"
expect 1 "upload: the PHP report under the JavaScript flag" up --flag=jest --file="$tmp/php.xml" --commit="$tmp/php.json" --sha="$sha"
expect 1 "upload: the JavaScript report under the PHP flag" up --flag=phpunit-moodle45 --file="$tmp/lcov.info" --commit="$tmp/commit.txt" --sha="$sha"
expect 1 "upload: a flag that is none of the plugin's" up --flag=phpunit --file="$tmp/php.xml" --commit="$tmp/php.json" --sha="$sha"
sed 's#SF:amd/src/a.js#SF:/home/runner/work/plugin/amd/src/a.js#' "$tmp/lcov.info" > "$tmp/abs.info"
expect 1 "upload: an absolute path in the report" up --flag=jest --file="$tmp/abs.info" --commit="$tmp/commit.txt" --sha="$sha"
expect 2 "upload: a missing report" up --flag=jest --file="$tmp/none.info" --commit="$tmp/commit.txt" --sha="$sha"
printf '<coverage><project>' > "$tmp/broken.xml"
expect 2 "upload: a malformed report" up --flag=phpunit-moodle45 --file="$tmp/broken.xml" --commit="$tmp/php.json" --sha="$sha"
expect 2 "upload: a missing commit file" up --flag=jest --file="$tmp/lcov.info" --commit="$tmp/none.txt" --sha="$sha"
php "$tool" "$tmp/all.json" --json="$tmp/nosha.json" >/dev/null 2>&1
expect 2 "upload: a report that recorded no commit" up --flag=phpunit-moodle45 --file="$tmp/php.xml" --commit="$tmp/nosha.json" --sha="$sha"
expect 2 "upload: no commit to publish" up --flag=jest --file="$tmp/lcov.info" --commit="$tmp/commit.txt" --sha=
expect 2 "upload: an unknown option" up --flag=jest --file="$tmp/lcov.info" --commit="$tmp/commit.txt" --sha="$sha" --force=1

# The web refusal of the tool is checked by cli_guard_smoke.sh with the other tools.

if [ $# -ge 1 ]; then
    expect 0 "the plugin's own run: $1" php "$root/tools/coverage_report.php" "$1"
fi

echo "coverage report checks: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
