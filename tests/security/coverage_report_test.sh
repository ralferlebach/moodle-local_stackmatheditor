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
# with its lines only. #178: the two countings of the branches, raw and without the exits past a loop
# over an array, which real runs under Xdebug show no input ever takes; only loops of the list
# tests/coverage-dispositions.json are left out, whatever a run took, and a wrong list is an error;
# loops over iterators, returns and exceptions; functions; the CLI scripts from processes of their
# own; the functional domains and "above" (exactly the percentage is not). Needs PHP with Xdebug available as a zend extension (the coverage cell).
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
        # Line 0 is Xdebug's own and no line of the file: not counted, not in the Clover report.
        'lines': {'0': -1, '5': 1, '6': 1, '8': 1 if taken else -1, '10': -2},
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
json.dump({'tool': 'xdebug test', 'php': '8', 'plugin': plugin,
           'process': {'script': '/srv/moodle/vendor/bin/phpunit', 'pid': 1, 'phpunit': '9.6'},
           'files': files}, open(out, 'w'))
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
python3 -I -c "import json,sys; d=json.load(open(sys.argv[1])); d['process']['script']='/ci/bin/moodle-plugin-ci'; json.dump(d,open(sys.argv[2],'w'))" "$tmp/all.json" "$tmp/wrapper.json"
expect 2 "raw data of another process than PHPUnit (a wrapper)" php "$tool" "$tmp/wrapper.json"
python3 -I -c "import json,sys; d=json.load(open(sys.argv[1])); del d['process']; json.dump(d,open(sys.argv[2],'w'))" "$tmp/all.json" "$tmp/noprocess.json"
expect 2 "raw data that names no process" php "$tool" "$tmp/noprocess.json"
python3 -I -c "import json,sys; d=json.load(open(sys.argv[1])); d['files']={}; json.dump(d,open(sys.argv[2],'w'))" "$tmp/all.json" "$tmp/norun.json"
expect 2 "a PHPUnit process that ran none of the plugin's files (Dev CI 49796200257)" php "$tool" "$tmp/norun.json"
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

# The collector itself (#132 D01, Dev CI 49796200257): its file in PHP's configuration, a wrapper
# process (as moodle-plugin-ci) starts PHPUnit as a child with the same environment and ends after
# it. Only the child (vendor/bin/phpunit) writes; the wrapper must not replace its data; a second
# PHPUnit process with the same target does not either and ends with exit status 1.
site="$tmp/site"
mkdir -p "$site/local" "$site/vendor/bin" "$tmp/ini"
cp -r "$p" "$site/local/stackmatheditor"
cp "$root/tools/coverage_collect.php" "$site/local/stackmatheditor/tools/"
printf 'zend_extension=xdebug.so\nxdebug.mode=coverage\nauto_prepend_file=%s\n' \
    "$site/local/stackmatheditor/tools/coverage_collect.php" > "$tmp/ini/php.ini"
cat > "$site/vendor/bin/phpunit" <<'PHP'
<?php
require __DIR__ . '/../../local/stackmatheditor/classes/a.php';
\x\a::f(2);
\x\a::f(0);
PHP
cat > "$site/wrapper.php" <<'PHP'
<?php
// Includes a file of the plugin itself, then runs PHPUnit as its child and ends after it.
require __DIR__ . '/local/stackmatheditor/run.php';
passthru(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(__DIR__ . '/vendor/bin/phpunit'), $rc);
usleep(200000);
exit($rc);
PHP
collect() { PHPRC="$tmp/ini/php.ini" PHP_INI_SCAN_DIR= SME_COVERAGE_RAW="$tmp/collected.json" php "$@"; }
expect 0 "collector: a wrapper with PHPUnit as its child" collect "$site/wrapper.php"
expect 0 "collector: the child's data, not the wrapper's" php "$site/local/stackmatheditor/tools/coverage_report.php" \
    "$tmp/collected.json" --json="$tmp/summary.json"
check "collector: PHPUnit's script, classes/a.php run, run.php (wrapper only) not" \
    "s['process']['script'].endswith('/vendor/bin/phpunit') and s['files']['classes/a.php']['run'] and s['files']['classes/a.php']['branches'] == [2, 2] and not s['files']['run.php']['run']"
cp "$tmp/collected.json" "$tmp/collected.before"
expect 1 "collector: a second PHPUnit process does not replace the data" collect "$site/vendor/bin/phpunit"
if cmp -s "$tmp/collected.json" "$tmp/collected.before"; then
    pass=$((pass + 1)); echo "ok    collector: the first process's data unchanged"
else
    fail=$((fail + 1)); echo "FAIL  collector: the first process's data unchanged"
fi
rm -f "$tmp/collected.json"
php -r 'file_put_contents($argv[1], str_replace("passthru(", "if (false) passthru(", file_get_contents($argv[1])));' "$site/wrapper.php"
expect 0 "collector: a wrapper without PHPUnit child" collect "$site/wrapper.php"
if [ ! -e "$tmp/collected.json" ]; then
    pass=$((pass + 1)); echo "ok    collector: no data from a process that is not PHPUnit"
else
    fail=$((fail + 1)); echo "FAIL  collector: no data from a process that is not PHPUnit"
fi
expect 2 "report: no data of the PHPUnit run" php "$tool" "$tmp/collected.json"

# #178: the two countings, with real runs. Every way through the loop and the catch is taken - full,
# one, empty; this exception, another one, none - and still Xdebug reports two exits as not taken:
# the loop's start past the loop, and the catch's exit to the end of the function.
cat > "$site/local/stackmatheditor/classes/a.php" <<'PHP'
<?php
namespace x;
class a {
    public static function f($v) {
        $sum = 0;
        foreach ($v as $n) {
            $sum += $n;
        }
        return $sum;
    }
    public static function g($f) {
        try {
            $f();
        } catch (\InvalidArgumentException $e) {
            return 1;
        }
        return 2;
    }
    public static function never() {
        return 3;
    }
    public static function ways($v) {
        if ($v === 1) {
            return 'one';
        }
        if ($v === 2) {
            throw new \LogicException('two');
        }
        return 'other';
    }
}
PHP
q="$site/local/stackmatheditor"
listed() {
    # listed <JSON list of classes/a.php, or nothing for no list at all>
    if [ -n "$1" ]; then printf '{"foreach_over_array": {"classes/a.php": %s}}' "$1" > "$q/tests/coverage-dispositions.json"
    else rm -f "$q/tests/coverage-dispositions.json"; fi
}
loop='{"function": "f", "loop": "foreach ($v as $n) {", "why": "an array"}'
runs() {
    # runs <php statements> [options]: a PHPUnit process that runs them, then the report's figures
    rm -f "$tmp/collected.json" "$tmp/summary.json"
    printf '<?php\nrequire __DIR__ . "/../../local/stackmatheditor/classes/a.php";\n%s\n' "$1" > "$site/vendor/bin/phpunit"
    shift
    collect "$site/vendor/bin/phpunit"
    php "$q/tools/coverage_report.php" "$tmp/collected.json" --json="$tmp/summary.json" "$@"
}
a="s['files']['classes/a.php']"
try() { printf 'try { %s } catch (\\LogicException $e) { echo ""; }' "$1"; }
full='\x\a::f([1, 2]); \x\a::f([1]); \x\a::g(fn() => 1); \x\a::g(function () { throw new \InvalidArgumentException("a"); });'
full="$full $(try '\x\a::g(function () { throw new \LogicException("b"); });') \\x\\a::ways(1); $(try '\x\a::ways(2);') \\x\\a::ways(3);"
listed ''
expect 0 "every way through a loop, a catch, returns and an exception" runs "$full"' \x\a::f([]);'
check "without a list every exit counts: two are open, both figures are the same" \
    "$a['branches'] == $a['branchesraw'] and $a['branches'][1] - $a['branches'][0] == 2 and $a['leftout'] == []"
check "the open ones are the loop's start and the catch" \
    "sorted(b.split(':')[0][-1] for b in $a['uncoveredbranches']) == ['f', 'g'] and $a['unrecordable'] == 1"
check "functions: three of four ran" "$a['functions'] == [3, 4]"
listed "[$loop]"
expect 0 "the same with the loop in the list" runs "$full"' \x\a::f([]);'
check "one exit less in the figure, none less in the raw one; the catch stays open" \
    "$a['branchesraw'][1] - $a['branches'][1] == 1 and $a['branchesraw'][0] == $a['branches'][0] and [b.split(':')[0][-1] for b in $a['uncoveredbranches']] == ['g']"
check "the exit left out is named with its reason" \
    "$a['leftout'] == [{'function': 'f', 'line': 6, 'loop': 'foreach (\$v as \$n) {', 'why': 'an array', 'taken': False}] and s['total']['leftout'] == 1"
cp "$tmp/summary.json" "$tmp/full.json"
# totals <what>: the denominators are those of the full run
totals() {
    if python3 -I -c "
import json, sys
a, b = (json.load(open(f))['files']['classes/a.php'] for f in sys.argv[1:])
sys.exit(0 if all(a[k][1] == b[k][1] for k in ('branches', 'branchesraw', 'functions')) else 1)" "$tmp/full.json" "$tmp/summary.json"
    then pass=$((pass + 1)); echo "ok    $1"; else fail=$((fail + 1)); echo "FAIL  $1"; fi
}
expect 0 "a loop that never got to its body" runs '\x\a::f([]);'
check "the loop's own decision stays open" "$a['branches'][0] == 2 and 'x\\\\a->f:6' in $a['uncoveredbranches']"
totals "the totals are those of the full run"
expect 0 "one way through the returns" runs '\x\a::ways(1);'
check "one arm of the first decision, none of the second" "$a['branches'][0] == 1 and sum(b.startswith('x\\\\a->ways') for b in $a['uncoveredbranches']) == 3"
expect 0 "the way that ends with an exception" runs "$(try '\x\a::ways(2);')"
check "two arms: past the first decision, into the second" "$a['branches'][0] == 2 and sum(b.startswith('x\\\\a->ways') for b in $a['uncoveredbranches']) == 2"
totals "the totals are those of the full run here as well"
cat > "$q/classes/b.php" <<'PHP'
<?php
namespace x;
class b {
    public static function ran() {
        return 1;
    }
}
PHP
rm -f "$tmp/collected.json"
printf '<?php\nrequire __DIR__ . "/../../local/stackmatheditor/classes/b.php";\n\\x\\b::ran();\n' > "$site/vendor/bin/phpunit"
expect 0 "the file with the loop, not loaded at all" collect "$site/vendor/bin/phpunit"
expect 0 "its report" php "$q/tools/coverage_report.php" "$tmp/collected.json" --json="$tmp/summary.json"
check "nothing of it is covered" "$a['run'] is False and $a['branches'][0] == 0 and $a['branchesraw'][0] == 0"
totals "a file no test runs has the same totals"
rm "$q/classes/b.php"

# Loops over an iterator: past the loop is a decision. It counts, taken or not; no list hides it.
cat > "$q/classes/a.php" <<'PHP'
<?php
namespace x;
class a {
    public static function f($v) {
        $sum = 0;
        foreach ($v as $n) {
            $sum += $n;
        }
        return $sum;
    }
}
PHP
listed ''
expect 0 "a loop over an iterator with rows" runs '\x\a::f(new \ArrayIterator([1]));'
check "nobody said what it runs over: the way without rows is open" \
    "$a['branches'] == $a['branchesraw'] and [b.split(':')[0][-1] for b in $a['uncoveredbranches']] == ['f']"
expect 0 "the same loop without rows" runs '\x\a::f(new \ArrayIterator([1])); \x\a::f(new \ArrayIterator([]));'
check "taken, and counted" "$a['uncoveredbranches'] == [] and $a['branches'][0] == $a['branches'][1]"
listed "[$loop]"
expect 2 "a list that calls the iterator an array, and a run without rows" runs '\x\a::f(new \ArrayIterator([]));'
if grep -q 'a run left foreach ($v as $n) { without an element' "$tmp/out"; then pass=$((pass + 1)); echo "ok    ... is contradicted by name"
else fail=$((fail + 1)); echo "FAIL  ... is contradicted by name"; fi
listed '[{"function": "f", "loop": "foreach ($w as $n) {", "why": "an array"}]'
expect 2 "a list with a loop that is not there" runs '\x\a::f([1]);'
listed '[{"function": "g", "loop": "foreach ($v as $n) {", "why": "an array"}]'
expect 2 "a list with the loop of another function" runs '\x\a::f([1]);'
listed '[{"function": "f", "loop": "foreach ($v as $n) {", "why": " "}]'
expect 2 "a list without a reason" runs '\x\a::f([1]);'
listed "[$loop, $loop]"
expect 2 "a loop listed twice" runs '\x\a::f([1]);'
echo '{"foreach_over_array": {"classes/gone.php": []}}' > "$q/tests/coverage-dispositions.json"
expect 2 "a list with a file outside the scope" runs '\x\a::f([1]);'
echo '{' > "$q/tests/coverage-dispositions.json"
expect 2 "a list that cannot be read" runs '\x\a::f([1]);'
# Three of the plugin's six exits are 50 % raw, three of five 60 % without the listed one: the minimum
# holds for both.
listed "[$loop]"
expect 1 "the minimum of the branches holds for the raw figure too" runs '\x\a::f([1]);' --min-branches=55
if grep -q 'FAIL raw branches' "$tmp/out" && ! grep -q 'FAIL branches' "$tmp/out"; then
    pass=$((pass + 1)); echo "ok    ... and is named, the other figure is above it"
else fail=$((fail + 1)); echo "FAIL  ... and is named, the other figure is above it"; cat "$tmp/out"; fi
listed ''

# #178: the scripts of cli/ from processes of their own, top level included.
q="$tmp/cliplugin/local/stackmatheditor"
mkdir -p "$q/cli" "$q/tools" "$q/tests" "$q/classes" "$tmp/cli" "$tmp/nocli"
cp "$p/classes/a.php" "$q/classes/"
cp "$root/tools/coverage_report.php" "$root/tools/coverage_collect.php" "$q/tools/"
sed "s/'run.php'//; s/\['classes'\]/['classes', 'cli']/" "$p/tests/coverage.php" > "$q/tests/coverage.php"
cat > "$q/cli/do.php" <<'PHP'
<?php
if (($argv[1] ?? '') === 'help') {
    echo 'help';
    exit(0);
}
echo 'done';
PHP
printf '<?php\necho 1;\n' > "$q/cli/other.php"
process() { PHPRC="$tmp/ini/php.ini" PHP_INI_SCAN_DIR= SME_COVERAGE_CLI="$tmp/cli" \
    php -d auto_prepend_file="$q/tools/coverage_collect.php" "$@"; }
report() { php "$q/tools/coverage_report.php" "$tmp/cliraw.json" --json="$tmp/summary.json" "$@"; }
python3 -I - "$tmp/all.json" "$tmp/cliraw.json" "$q" <<'PY'
import json, sys
d = json.load(open(sys.argv[1])); old = d['plugin']; d['plugin'] = sys.argv[3]
d['files'] = {k.replace(old, sys.argv[3]): v for k, v in d['files'].items() if k.endswith('a.php')}
json.dump(d, open(sys.argv[2], 'w'))
PY
expect 0 "a script as a process of its own" process "$q/cli/do.php" help
expect 0 "the report with that process" report --cli="$tmp/cli"
check "one way through the script: its top level counts, one arm is open" \
    "s['files']['cli/do.php']['processes'] == 1 and s['files']['cli/do.php']['branches'] == [1, 2] and s['files']['cli/do.php']['lines'][0] < s['files']['cli/do.php']['lines'][1]"
check "a script without a process counts as not run" "s['files']['cli/other.php']['run'] is False and s['files']['cli/other.php']['lines'][0] == 0"
expect 0 "the script again, the other way" process "$q/cli/do.php"
expect 0 "the report with both processes" report --cli="$tmp/cli"
check "both processes together cover it" \
    "s['files']['cli/do.php']['processes'] == 2 and s['files']['cli/do.php']['branches'] == [2, 2] and s['files']['cli/do.php']['uncoveredlines'] == []"
expect 0 "without --cli nothing of the processes counts" report
check "the script then is not run" "s['files']['cli/do.php']['run'] is False"
expect 2 "a directory without data of processes" report --cli="$tmp/nocli"
cp "$tmp/cliraw.json" "$tmp/nocli/phpunit.json"
expect 2 "data that is no process of cli/" report --cli="$tmp/nocli"

# #178: the functional domains.
domains() { printf '%s' "$1" > "$tmp/domains.json"; shift; report --cli="$tmp/cli" --domains="$tmp/domains.json" "$@"; }
expect 0 "every file has its domain" domains '{"php": {"A": ["classes/"], "Scripts": ["cli/do.php", "cli/other.php"]}}'
check "a domain adds up its files" "s['domains']['A']['branches'] == [2, 2] and s['domains']['Scripts']['files'] == ['cli/do.php', 'cli/other.php']"
expect 2 "a file without a domain" domains '{"php": {"A": ["classes/"], "Scripts": ["cli/do.php"]}}'
expect 2 "a file in two domains" domains '{"php": {"A": ["classes/"], "Scripts": ["cli/"], "B": ["cli/do.php"]}}'
expect 2 "a domain with a file that does not exist" domains '{"php": {"A": ["classes/"], "Scripts": ["cli/", "cli/gone.php"]}}'
expect 2 "no domains at all" domains '{"js": {}}'
expect 2 "a domain file that does not exist" report --cli="$tmp/cli" --domains="$tmp/nodomains.json"
expect 1 "a domain below the percentage" domains '{"php": {"A": ["classes/"], "Scripts": ["cli/"]}}' --above=90
if grep -q 'FAIL Scripts: lines' "$tmp/out" && ! grep -q 'FAIL A:' "$tmp/out"; then
    pass=$((pass + 1)); echo "ok    the domain and the figure are named"
else
    fail=$((fail + 1)); echo "FAIL  the domain and the figure are named"
fi
# Nine of ten arms are 90.00 %: not above 90 %, but above 89.99 %.
python3 -I - "$tmp/cliraw.json" "$q" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
blocks = {str(i): {'line_start': 5, 'line_end': 5, 'hit': 1, 'out': [i + 1, i + 2], 'out_hit': [1, 0 if i == 0 else 1]} for i in range(5)}
d['files'][sys.argv[2] + '/classes/a.php'] = {'lines': {'5': 1}, 'functions': {'x\\a->f': blocks}}
json.dump(d, open(sys.argv[1], 'w'))
PY
rm "$q/cli/other.php"
expect 1 "exactly 90 % is not above 90 %" domains '{"php": {"A": ["classes/"], "Scripts": ["cli/"]}}' --above=90
expect 0 "and is above 89.99 %" domains '{"php": {"A": ["classes/"], "Scripts": ["cli/"]}}' --above=89.99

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
