#!/usr/bin/env bash
# .github/check-components.sh against packages with one fault each (#163, #172, #179).
#
# A check that lets everything pass is green, too. Each case takes the package as git archive makes it,
# changes one thing and expects the exit code and the sentence of the check: a component that is
# missing, one too many, one of another build, a missing AMD build, an internal document, a missing
# document. The releases before the input methods have one component, and with one of today's beside it
# they are refused as well.
#
#   bash tests/security/package_components_test.sh
#
# @copyright  2026 Ralf Erlebach
# @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
set -u
PLUGIN="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
pass=0
fail=0

# The files of the working tree that .gitattributes lets into the archive.
mkdir "$WORK/package"
(cd "$PLUGIN" && git ls-files -co --exclude-standard -z | xargs -0 -n 200 git check-attr export-ignore -- \
    | sed -n 's/: export-ignore: \(unspecified\|unset\)$//p' > "$WORK/files")
# A directory that is left out takes its files with it.
(cd "$PLUGIN" && while IFS= read -r file; do
    dir="$file"; out=0
    while [[ "$dir" == */* ]]; do
        dir="${dir%/*}"
        [[ "$(git check-attr export-ignore -- "$dir")" == *": set" ]] && { out=1; break; }
    done
    [[ $out -eq 0 && -f "$file" ]] && echo "$file"
done < "$WORK/files" | rsync -a --files-from=- ./ "$WORK/package/")

# expect NAME MODE RC SENTENCE - with the package as the case left it in $WORK/case.
expect () {
    local out rc
    out="$(bash "$PLUGIN/.github/check-components.sh" "$2" "$WORK/case" 2>&1)"
    rc=$?
    if [[ $rc -eq $3 && "$out" == *"$4"* ]]; then
        echo "ok   $1"
        pass=$((pass + 1))
    else
        echo "FAIL $1 (rc $rc)"
        echo "$out" | sed 's/^/     /'
        fail=$((fail + 1))
    fi
}
fresh () {
    rm -rf "$WORK/case"
    cp -a "$WORK/package" "$WORK/case"
}

build="$(sed -n 's/^\$plugin->version *= *\([0-9]*\);.*/\1/p' "$PLUGIN/version.php")"

fresh
expect 'the package itself' package 0 "3 components, build $build."
fresh; rm -r "$WORK/case/input/flick"
expect 'a component is missing' package 1 'input/flick/version.php'
fresh; mkdir -p "$WORK/case/input/other"; cp "$WORK/case/input/flick/version.php" "$WORK/case/input/other/"
expect 'a component too many' package 1 'input/other/version.php'
fresh; sed -i "s/$build/2026122901/" "$WORK/case/input/softkeyboard/version.php"
expect 'a component of another build' package 1 'The components have different builds'
fresh; rm "$WORK/case/input/flick/amd/build/gesture.min.js"
expect 'an AMD build is missing' package 1 'input/flick/amd/build/gesture.min.js'
fresh; cp "$PLUGIN/docs/ENTWICKLUNGSUMGEBUNG.md" "$WORK/case/docs/"
expect 'an internal document' package 1 'docs/ENTWICKLUNGSUMGEBUNG.md'
fresh; mkdir -p "$WORK/case/docs/sessions"; echo x > "$WORK/case/docs/sessions/note.txt"
expect 'an internal file in a directory of docs' package 1 'docs/sessions/note.txt'
fresh; rm "$WORK/case/docs/INPUT-METHODS.md"
expect 'a document the README links is missing' package 1 'docs/INPUT-METHODS.md'

# A release from before the input methods: one component. The upgrade jobs install it first.
for old in 2026122400 2026122900; do
    fresh; rm -r "$WORK/case/input"; sed -i "s/$build/$old/" "$WORK/case/version.php"
    expect "release $old" versions 0 "1 components, build $old."
done
fresh; rm -r "$WORK/case/input/flick"; sed -i "s/$build/2026122900/" "$WORK/case/version.php" "$WORK/case/input/softkeyboard/version.php"
expect 'an old release with an input method beside it' versions 1 'input/softkeyboard/version.php'
fresh; rm -r "$WORK/case/input"
expect 'this build without its input methods' versions 1 'input/softkeyboard/version.php'

echo "$pass passed, $fail failed"
[[ $fail -eq 0 ]]
