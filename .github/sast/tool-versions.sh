#!/usr/bin/env bash
# SAST tool versions and class loaders (#121).
#
#   tool-versions.sh <report dir>
#
# Records which SAST tools Composer installed and which class loader serves them:
# - `composer show` once per package (it takes one package, an optional second argument is a
#   version constraint - run 48373280422 passed three packages and failed before any output);
#   every call's full output and exit code go to <dir>/sast-tool-versions.log;
# - psalm-loaders.php, run whatever the Composer calls did, into <dir>/psalm-loaders.log.
# Both logs are also printed. Exit code: the highest exit code of all calls (0 = all fine).
# SAST_TOOL_PACKAGES overrides the package list (the harness tests a missing package with it).
set -u

here="$(cd "$(dirname "$0")" && pwd)"
out="${1:?usage: tool-versions.sh <report dir>}"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
versions="$out/sast-tool-versions.log"
loaders="$out/psalm-loaders.log"
packages="${SAST_TOOL_PACKAGES:-vimeo/psalm nikic/php-parser phpstan/phpstan micaherne/phpstan-moodle}"

rc=0
: > "$versions"
for package in $packages; do
    echo "## composer show -d .github/sast $package" >> "$versions"
    composer show --no-interaction -d "$here" "$package" >> "$versions" 2>&1
    status=$?
    echo "## exit $status" >> "$versions"
    if [[ $status -gt $rc ]]; then
        rc=$status
    fi
done

echo "## php psalm-loaders.php" > "$loaders"
php "$here/psalm-loaders.php" >> "$loaders" 2>&1
status=$?
echo "## exit $status" >> "$loaders"
if [[ $status -gt $rc ]]; then
    rc=$status
fi

cat "$versions" "$loaders"
echo "tool-versions: exit $rc"
exit "$rc"
