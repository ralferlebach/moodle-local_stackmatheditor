#!/usr/bin/env bash
# Tests of the coverage gate and the plugin report for Coveralls (#123 D01): a report above the
# floor passes and yields a plugin-only Clover file with repository-relative paths and the same
# counters; a report below the floor, a missing, an unparsable or a non-Clover report, a report
# without plugin files and a missing floor all fail.
#
#   bash tests/security/coverage_gate_test.sh [<real clover.xml> <floor>]
#
# With a real report (moodle-plugin-ci phpunit --coverage-clover) it is checked as well.
set -u
root="$(cd "$(dirname "$0")/../.." && pwd)"
gate="$root/tools/coverage_gate.php"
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
    # check <name> <python expression on the report r>
    if python3 -I - "$tmp/plugin.xml" "$2" <<'PY'
import sys, xml.etree.ElementTree as ET
r = ET.parse(sys.argv[1]).getroot()
sys.exit(0 if eval(sys.argv[2]) else 1)
PY
    then pass=$((pass + 1)); printf 'ok    %s\n' "$1"
    else fail=$((fail + 1)); printf 'FAIL  %s\n' "$1"
    fi
}

cat > "$tmp/clover.xml" <<'XML'
<?xml version="1.0" encoding="UTF-8"?>
<coverage generated="1765170000">
  <project timestamp="1765170000">
    <package name="core">
      <file name="/w/moodle/lib/moodlelib.php"><metrics statements="1000" coveredstatements="10"/></file>
    </package>
    <file name="/w/moodle/local/stackmatheditor/classes/config_manager.php">
      <line num="10" type="stmt" count="1"/><line num="11" type="stmt" count="0"/>
      <metrics statements="8" coveredstatements="6"/>
    </file>
    <file name="/w/moodle/local/stackmatheditor/lib.php"><metrics statements="2" coveredstatements="1"/></file>
    <file name="/w/moodle/local/stackmatheditor/tests/generator/lib.php"><metrics statements="50" coveredstatements="0"/></file>
    <file name="/w/moodle/question/type/stack/question.php"><metrics statements="500" coveredstatements="1"/></file>
  </project>
</coverage>
XML

echo '# Above the floor: green, with the plugin report'
expect 0 'synthetic report, 70 % against 40 %' php "$gate" "$tmp/clover.xml" 40 "$tmp/plugin.xml"
grep -q '70% (7/10) in 2 files' "$tmp/out" && { pass=$((pass + 1)); echo 'ok    counted: plugin files only (7/10)'; } \
    || { fail=$((fail + 1)); echo 'FAIL  counters'; cat "$tmp/out"; }
check 'report root is Clover' "r.tag == 'coverage' and r.find('project') is not None"
check 'only the two plugin files' "sorted(f.get('name') for f in r.iter('file')) == ['classes/config_manager.php', 'lib.php']"
check 'paths are repository-relative' "all(not f.get('name').startswith('/') for f in r.iter('file'))"
check 'line entries kept' "len(r.find('project').find('file').findall('line')) == 2"
check 'project metrics are the gate figures' "r.find('project').find('metrics').get('statements') == '10' and r.find('project').find('metrics').get('coveredstatements') == '7'"

echo '# Everything else is red'
expect 1 'below the floor (70 % against 71 %)' php "$gate" "$tmp/clover.xml" 71
expect 1 'missing report' php "$gate" "$tmp/none.xml" 40
printf 'not xml' > "$tmp/broken.xml"
expect 1 'unparsable report' php "$gate" "$tmp/broken.xml" 40
printf '<?xml version="1.0"?><testsuites><testsuite/></testsuites>' > "$tmp/junit.xml"
expect 1 'not a Clover report (JUnit)' php "$gate" "$tmp/junit.xml" 40
printf '<?xml version="1.0"?><coverage><project><file name="/w/moodle/lib/x.php"><metrics statements="1" coveredstatements="1"/></file></project></coverage>' > "$tmp/core.xml"
expect 1 'no plugin files in the report' php "$gate" "$tmp/core.xml" 40
printf '<?xml version="1.0"?><coverage><project><file name="/w/moodle/local/stackmatheditor/lib.php"><metrics/></file></project></coverage>' > "$tmp/nometrics.xml"
expect 1 'plugin file without counters' php "$gate" "$tmp/nometrics.xml" 40
expect 1 'no floor given' php "$gate" "$tmp/clover.xml"
expect 1 'floor not a number' php "$gate" "$tmp/clover.xml" forty
expect 1 'report directory not writable' php "$gate" "$tmp/clover.xml" 40 "$tmp/no/such/dir/plugin.xml"

if [ $# -ge 2 ]; then
    echo "# The real report $1"
    expect 0 "real report against the floor $2" php "$gate" "$1" "$2" "$tmp/plugin.xml"
    cat "$tmp/out"
    check 'real plugin report has files' "len(list(r.iter('file'))) > 0"
    check 'real plugin report: repository-relative, no tests' "all(not f.get('name').startswith('/') and not f.get('name').startswith('tests/') for f in r.iter('file'))"
fi

echo "coverage gate checks: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
