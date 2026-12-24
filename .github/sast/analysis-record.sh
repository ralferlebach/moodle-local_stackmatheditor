#!/usr/bin/env bash
# What the SAST job analysed, and with what (#121 D01).
#
#   analysis-record.sh <report dir>
#
# Reads the reports the SAST steps left in <report dir> (phpstan.log from `phpstan analyse --debug`,
# phpstan.json, psalm-types.log with --stats, psalm-types.json, psalm-taint.json) and writes
# <report dir>/sast-record.md: the candidate commit, Moodle and STACK (release, version and the git
# commit of the checkout), PHP and tool versions, the configured levels, the number of plugin
# files each analysis really went through, and the plugin's findings per analysis.
#
# Exit 1 when an analysis went through no plugin file or a configured level is not the agreed one
# (PHPStan 8, Psalm errorLevel 2): an empty or weakened analysis must not look like a clean one.
# Findings themselves are the verdict of the analysis steps, not of this record.
set -u

here="$(cd "$(dirname "$0")" && pwd)"
out="${1:?usage: analysis-record.sh <report dir>}"
: "${MOODLE_DIR:?MOODLE_DIR not set}"
: "${PLUGIN_DIR:?PLUGIN_DIR not set}"
web="$MOODLE_DIR"; [ -d "$MOODLE_DIR/public" ] && web="$MOODLE_DIR/public"
record="$out/sast-record.md"
rc=0

# Release and version of a Moodle component, from its version.php.
release() {
    php -r '$plugin = new stdClass(); $module = $plugin; define("MOODLE_INTERNAL", 1);
        foreach (["MATURITY_ALPHA" => 50, "MATURITY_BETA" => 100, "MATURITY_RC" => 150, "MATURITY_STABLE" => 200,
            "ANY_VERSION" => "any"] as $name => $value) { define($name, $value); }
        $file = $argv[1]; include($file);
        if (isset($release)) { echo $release, " (", $version, ")"; }
        else { echo ($plugin->release ?? "?"), " (", ($plugin->version ?? "?"), ")"; }' "$1" 2>/dev/null || echo "?"
}

# The git commit of a checkout, or why there is none.
commit() {
    git -C "$1" rev-parse HEAD 2>/dev/null || echo "no git checkout"
}

# The first line of a tool's version output; the Composer install, or the PHAR of a local run.
tool() {
    local name="$1"; shift
    if [ -x "$here/vendor/bin/$name" ]; then
        "$here/vendor/bin/$name" "$@" 2>/dev/null | head -1
    elif [ -f "$here/vendor/bin/$name.phar" ]; then
        php "$here/vendor/bin/$name.phar" "$@" 2>/dev/null | head -1
    else
        echo "not installed"
    fi
}

# Plugin findings in a Psalm JSON report.
psalm_findings() {
    [ -s "$1" ] || { echo "no report"; return; }
    python3 -I - "$1" "$PLUGIN_DIR" <<'PY'
import json, os, sys
report, plugin = sys.argv[1], os.path.realpath(sys.argv[2])
issues = json.load(open(report))
own = [i for i in issues if os.path.realpath(i.get('file_path', '')).startswith(plugin + os.sep)
       and i.get('severity') == 'error']
print(len(own))
PY
}

phpstan_files=$(grep -c "^$PLUGIN_DIR/.*\.php$" "$out/phpstan.log" 2>/dev/null || true)
psalm_files=$(grep -cE "^[0-9.]+% .*$(basename "$PLUGIN_DIR")/.*\.php \(" "$out/psalm-types.log" 2>/dev/null || true)
phpstan_errors=$(python3 -I -c 'import json,sys; t=json.load(open(sys.argv[1]))["totals"]; print(t["errors"] + t["file_errors"])' \
    "$out/phpstan.json" 2>/dev/null || echo "no report")
phpstan_level=$(sed -n 's/^\s*level:\s*\([0-9]*\).*/\1/p' "$here/phpstan.neon" | head -1)
psalm_level=$(sed -n 's/.*errorLevel="\([0-9]*\)".*/\1/p' "$here/run-psalm.sh" | head -1)

{
    echo "# SAST analysis record"
    echo
    echo "| | |"
    echo "|---|---|"
    echo "| Candidate commit | ${GITHUB_SHA:-local} |"
    echo "| Moodle | $(release "$web/version.php"), commit $(commit "$MOODLE_DIR") |"
    echo "| STACK | $(release "$web/question/type/stack/version.php"), commit $(commit "$web/question/type/stack") |"
    echo "| PHP | $(php -r 'echo PHP_VERSION;') |"
    echo "| PHPStan | $(tool phpstan --version --no-ansi), level ${phpstan_level:-?} |"
    echo "| Psalm | $(tool psalm --version), errorLevel ${psalm_level:-?}, taint analysis |"
    echo "| Plugin files analysed | PHPStan ${phpstan_files:-0}, Psalm ${psalm_files:-0} |"
    echo "| Plugin findings | PHPStan ${phpstan_errors}, Psalm types $(psalm_findings "$out/psalm-types.json"), Psalm taint $(psalm_findings "$out/psalm-taint.json") |"
    echo "| Raw reports | phpstan.log, phpstan.json, psalm-types.json/.sarif, psalm-taint.json/.sarif, sast-tool-versions.log, psalm-loaders.log |"
} > "$record"

if [ "${phpstan_files:-0}" -eq 0 ]; then
    echo "analysis-record: PHPStan went through no plugin file" >> "$record"
    rc=1
fi
if [ "${psalm_files:-0}" -eq 0 ]; then
    echo "analysis-record: Psalm went through no plugin file" >> "$record"
    rc=1
fi
if [ "$phpstan_level" != 8 ] || [ "$psalm_level" != 2 ]; then
    echo "analysis-record: levels are PHPStan ${phpstan_level:-?} / Psalm ${psalm_level:-?}, agreed are 8 / 2" >> "$record"
    rc=1
fi
cat "$record"
exit "$rc"
