#!/usr/bin/env bash
# Psalm for local_stackmatheditor (#121): type analysis at errorLevel 2, then the taint analysis.
#
#   MOODLE_DIR=<moodle root> PLUGIN_DIR=<plugin dir> bash run-psalm.sh [types|taint|fixtures] [report-dir]
#
# The Psalm configuration is written for these paths (Psalm cannot read paths from the
# environment): the plugin's shipped PHP is the project, Moodle and STACK are loaded through
# psalm-bootstrap.php as type references and are not analysed themselves. "fixtures" runs the
# taint analysis on the positive/negative fixtures only.
set -u
mode="${1:-types}"
reports="${2:-${RUNNER_TEMP:-/tmp}/psalm-reports}"
here="$(cd "$(dirname "$0")" && pwd)"
: "${MOODLE_DIR:?MOODLE_DIR not set}"
: "${PLUGIN_DIR:?PLUGIN_DIR not set}"
if [ ! -f "$PLUGIN_DIR/version.php" ]; then
    echo "run-psalm: no plugin at PLUGIN_DIR=$PLUGIN_DIR" >&2
    exit 2
fi
psalm="$here/vendor/bin/psalm"
[ -x "$psalm" ] || psalm="php $here/vendor/bin/psalm.phar"
# The report directory as an absolute path, made before the run changes into its work directory:
# CI passes "ci-logs", which would otherwise name a directory inside the temporary one (#121).
mkdir -p "$reports" || exit 2
reports="$(cd "$reports" && pwd)" || exit 2
# No report from an earlier run may stand in for this one: a crash leaves no report behind.
rm -f "$reports/psalm-$mode.json" "$reports/psalm-$mode.sarif"
work="$(mktemp -d)"
[ -n "${PSALM_KEEP:-}" ] || trap 'rm -rf "$work"' EXIT

if [ "$mode" = fixtures ]; then
    files="        <directory name=\"$here/fixtures\" />"
else
    files=""
    for d in classes backup cli db; do
        [ -d "$PLUGIN_DIR/$d" ] && files="$files        <directory name=\"$PLUGIN_DIR/$d\" />"$'\n'
    done
    # The input methods (subplugins, 1.5); their language files are declarations, as the plugin's own.
    for d in "$PLUGIN_DIR"/input/*/classes; do
        [ -d "$d" ] && files="$files        <directory name=\"$d\" />"$'\n'
    done
    for f in "$PLUGIN_DIR"/*.php; do
        files="$files        <file name=\"$f\" />"$'\n'
    done
fi

# Moodle and STACK as type references: scanned, never analysed. The bootstrap provides the class
# loader and the standard libraries at runtime; these directories give Psalm the declarations
# behind class aliases (renderable, moodle_url, ...), which it cannot take from an autoloader.
web="$MOODLE_DIR"; [ -d "$MOODLE_DIR/public" ] && web="$MOODLE_DIR/public"
extra=""
for d in lib/classes lib/dml lib/form lib/external/classes lib/ddl question/engine question/classes \
         mod/quiz/classes question/type/stack/classes question/type/stack/stack/input \
         admin/tool/log/classes backup/util backup/moodle2; do
    [ -d "$web/$d" ] && extra="$extra        <directory name=\"$web/$d\" />"$'\n'
done
for f in "$web"/lib/outputcomponents.php "$web"/lib/outputrenderers.php \
         "$web"/question/type/stack/question.php "$web"/question/type/stack/questiontype.php; do
    [ -f "$f" ] && extra="$extra        <file name=\"$f\" />"$'\n'
done
# Function libraries: Psalm takes global functions only from included files and stubs, never from
# extraFiles, so Moodle's function libraries are read as stubs (declarations only, not analysed).
libs=""
for f in "$web"/lib/*lib.php "$web"/lib/xmldb/*.php "$web"/mod/quiz/locallib.php; do
    [ -f "$f" ] && libs="$libs        <file name=\"$f\" />"$'\n'
done

php "$here/psalm-aliases.php" "$work/moodle-aliases.phpstub" || exit 2

cat > "$work/psalm.xml" <<XML
<?xml version="1.0"?>
<psalm
    errorLevel="2"
    autoloader="$here/psalm-bootstrap.php"
    findUnusedBaselineEntry="true"
    findUnusedCode="false"
    resolveFromConfigFile="false"
    cacheDirectory="$work/cache"
>
    <projectFiles>
$files
    </projectFiles>
    <extraFiles>
$extra
    </extraFiles>
    <stubs>
$libs        <file name="$work/moodle-aliases.phpstub" />
        <file name="$here/stubs/moodle-taint.phpstub" />
        <file name="$here/stubs/moodle-signatures.phpstub" />
        <file name="$here/stubs/optional-modules.phpstub" />
    </stubs>
    <globals>
        <var name="CFG" type="stdClass" />
        <var name="DB" type="moodle_database" />
        <var name="PAGE" type="moodle_page" />
        <var name="OUTPUT" type="core_renderer" />
        <var name="USER" type="stdClass" />
        <var name="COURSE" type="stdClass" />
        <var name="SITE" type="stdClass" />
        <var name="ADMIN" type="admin_root" />
        <var name="hassiteconfig" type="bool" />
        <var name="plugin" type="stdClass" />
    </globals>
    <issueHandlers>
$(sed "s|PLUGIN_DIR|$PLUGIN_DIR|g" "${PSALM_EXCEPTIONS:-$here/psalm-exceptions.xml.inc}")
    </issueHandlers>
</psalm>
XML

cd "$work"
count=$(grep -c '<directory\|<file name' "$work/psalm.xml")
echo "psalm: mode=$mode, config entries=$count, MOODLE_DIR=$MOODLE_DIR"
if [ "$mode" = types ]; then
    $psalm --config="$work/psalm.xml" --no-cache --no-progress --monochrome --threads=1 --stats --output-format=console \
        --report="$reports/psalm-types.json" --report="$reports/psalm-types.sarif"
else
    $psalm --config="$work/psalm.xml" --no-cache --no-progress --monochrome --threads=1 --taint-analysis --output-format=console \
        --report="$reports/psalm-$mode.json" --report="$reports/psalm-$mode.sarif"
fi
rc=$?
# Psalm exits 2 for findings anywhere, also in the Moodle files the plugin includes; it exits 1
# for a crash or a configuration error. The verdict is the plugin's own findings.
if [ "$rc" -ne 0 ] && [ "$rc" -ne 2 ]; then
    echo "run-psalm: Psalm failed (exit $rc), no verdict" >&2
    exit 2
fi
if [ ! -s "$reports/psalm-$mode.json" ]; then
    echo "run-psalm: Psalm wrote no report to $reports/psalm-$mode.json, no verdict" >&2
    exit 2
fi
echo "run-psalm: report $reports/psalm-$mode.json"
if [ "$mode" = fixtures ]; then
    python3 -I "$here/psalm-filter.py" --fixtures "$reports/psalm-$mode.json" "$here/fixtures"
else
    python3 -I "$here/psalm-filter.py" "$reports/psalm-$mode.json" "$PLUGIN_DIR"
fi
