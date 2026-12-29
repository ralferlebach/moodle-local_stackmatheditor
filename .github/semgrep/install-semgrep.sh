#!/usr/bin/env bash
# Install Semgrep's scan engine from Semgrep's own wheel, without Semgrep's Python packages (#164).
#
#   bash .github/semgrep/install-semgrep.sh <new-directory>
#
# The wheel is the one requirements.txt pins, checked against its hashes. It holds the engine as one
# program (semgrep-core), which is also the whole command line when it is called "osemgrep"; Semgrep's
# "semgrep --experimental" does the same. The Python command line around it asks for packages with
# known vulnerabilities (mcp ==1.29.0, wcmatch ~=8.3), in versions without a fix, and nothing here
# needs it: <directory>/bin/semgrep is a small script that starts the engine.
#
# What the engine cannot do itself it hands to the Python command line, which is not there: that ends
# in an error, never in a green run (tests/security/semgrep_checks_test.sh).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
target="${1:?usage: install-semgrep.sh <new-directory>}"
if [ -e "$target" ]; then
    echo "install-semgrep: $target exists" >&2
    exit 2
fi
mkdir -p "$target/wheel" "$target/files" "$target/bin"
target="$(cd "$target" && pwd)"
python3 -m pip download --quiet --disable-pip-version-check --no-deps --only-binary :all: --require-hashes \
    -r "$here/requirements.txt" -d "$target/wheel"
wheels=("$target"/wheel/*)
name="$(basename "${wheels[0]}")"
if [ "${#wheels[@]}" -ne 1 ] || [[ "$name" != semgrep-*.whl ]]; then
    echo "install-semgrep: expected Semgrep's wheel and nothing else, got: ${wheels[*]##*/}" >&2
    exit 2
fi
python3 -I -m zipfile -e "${wheels[0]}" "$target/files"
version="${name#semgrep-}"
version="${version%%-*}"
engine="$target/files/semgrep-$version.data/purelib/semgrep/bin/semgrep-core"
[ -f "$engine" ] || { echo "install-semgrep: no engine in $name" >&2; exit 2; }
chmod 755 "$engine"
rm -r "$target/wheel"
{
    echo '#!/usr/bin/env bash'
    echo "# Written by .github/semgrep/install-semgrep.sh from $name."
    printf 'engine=%q\n' "$engine"
    printf 'version=%q\n' "$version"
    echo 'if [ "${1:-}" = --version ]; then echo "$version"; exit 0; fi'
    echo 'if [ "${1:-}" = scan ]; then shift; fi'
    echo 'exec -a osemgrep "$engine" scan --experimental "$@"'
} > "$target/bin/semgrep"
chmod 755 "$target/bin/semgrep"
echo "install-semgrep: Semgrep $version, engine only"
