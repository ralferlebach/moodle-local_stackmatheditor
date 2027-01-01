#!/usr/bin/env bash
# The bill of materials (#172): made from the distribution ZIP, bound to its hash, commit and tag, and
# refused when anything is missing or does not fit - by the tool and by the release workflow.
#
# The archive is built from the files of this checkout as release-artefact.yml builds it. The two
# workflow steps - write and check, refuse to publish - are taken from the workflow file and run as
# they stand there.
#
#   bash tests/security/sbom_test.sh
set -u
PLUGIN="$(cd "$(dirname "$0")/../.." && pwd)"
TOOL="$PLUGIN/.github/tools/sbom.py"
WORKFLOW="${SME_RELEASE_WORKFLOW:-$PLUGIN/.github/workflows/release-artefact.yml}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
pass=0
fail=0

ok () { echo "ok   $1"; pass=$((pass + 1)); }
bad () { echo "FAIL $1"; [ -z "${2:-}" ] || sed 's/^/     | /' <<< "$2"; fail=$((fail + 1)); }

# expect <0|1> <text in the output, '' for any> <what> <command ...>
expect () {
    local want="$1" text="$2" what="$3" out rc
    shift 3
    out="$("$@" 2>&1)"
    rc=$?
    if [ "$rc" -eq "$want" ] && { [ -z "$text" ] || grep -qF -- "$text" <<< "$out"; }; then
        ok "$what"
    else
        bad "$what (exit $rc)" "$out"
    fi
}

sbom () { python3 -I "$TOOL" "$@"; }

# --- a repository with this checkout's files, one commit, one tag -------------------------------
REPO="$WORK/run/plugin"
mkdir -p "$REPO"
git -C "$PLUGIN" ls-files -z --cached --others --exclude-standard 2>/dev/null > "$WORK/list"
[ -s "$WORK/list" ] || { cd "$PLUGIN" && find . -type f -not -path './.git/*' -not -path '*/node_modules/*' -print0 > "$WORK/list"; }
(cd "$PLUGIN" && while IFS= read -r -d '' f; do [ -f "$f" ] && printf '%s\0' "$f"; done < "$WORK/list" \
    | tar --null -T - -cf -) | tar -xf - -C "$REPO"
(cd "$REPO" && git init -q && git add -A && git -c user.name=t -c user.email=t@example.org commit -qm candidate)
COMMIT="$(git -C "$REPO" rev-parse HEAD)"
release=$(sed -n "s/^\$plugin->release *= *'\([^']*\)';.*/\1/p" "$REPO/version.php")
build=$(sed -n 's/^$plugin->version *= *\([0-9]*\);.*/\1/p' "$REPO/version.php")
NAME="moodle-local_stackmatheditor-$release-$build.zip"
mkdir "$WORK/dist"
git -C "$REPO" archive --format=tar --prefix=stackmatheditor/ HEAD | tar -x -C "$WORK/dist"

# pack <out.zip>: the ZIP of $WORK/dist
pack () { rm -f "$1"; (cd "$WORK/dist" && zip -qr "$1" stackmatheditor); }
pack "$WORK/good.zip"
BOM="$WORK/good.cdx.json"

expect 0 '' 'the list of the archive is written' sbom create "$WORK/good.zip" "$BOM" --commit "$COMMIT" --tag "v$release"
expect 0 '2 libraries' 'and fits the archive' sbom validate "$WORK/good.zip" "$BOM" --commit "$COMMIT" --tag "v$release"
sbom create "$WORK/good.zip" "$WORK/again.json" --commit "$COMMIT" --tag "v$release" > /dev/null
if cmp -s "$BOM" "$WORK/again.json"; then ok 'the same archive gives the same list'; else bad 'the list changes from run to run'; fi

# facts <python expression over b>: what the document says
facts () { python3 -I -c 'import json, sys; b = json.load(open(sys.argv[1])); sys.exit(0 if eval(sys.argv[2]) else 1)' "$1" "$2"; }
Q='[c for c in b["components"] if c["name"] == "MathQuill"][0]'
expect 0 '' 'MathQuill: fork build, MPL-2.0, upstream commit, three patches' facts "$BOM" \
    "$Q['version'] == '0.10.1-sme.9' and $Q['licenses'][0]['license']['id'] == 'MPL-2.0' and $Q['pedigree']['ancestors'][0]['purl'].startswith('pkg:github/mathquill/mathquill@') and len($Q['pedigree']['patches']) == 3"
expect 0 '' 'Symbola apart from it: version 7.21, a licence of its own, five files' facts "$BOM" \
    '[(c["version"], c["licenses"][0]["license"]["name"], len(c["components"])) for c in b["components"] if c["name"] == "Symbola"] == [("7.21", "Free for any use (statement in the font)", 5)]'
expect 0 '' 'both input methods with their build, licence and files' facts "$BOM" \
    "[(c['name'], c['version'], c['licenses'][0]['license']['id'], len(c['components']) > 5) for c in b['components'] if c['type'] == 'application'] == [(n, '$build', 'GPL-3.0-or-later', True) for n in ('smeinput_flick', 'smeinput_softkeyboard')]"
expect 0 '' 'STACK is named as needed on the site, no development tool is listed' facts "$BOM" \
    '[p for p in b["metadata"]["component"]["properties"] if p["name"] == "moodle:dependency:qtype_stack"] and not [c for c in b["components"] if "node_modules" in c["name"] or c["name"].startswith((".github", "tests/jest"))]'
expect 0 '' 'the toolchain is a document of its own' sbom toolchain "$REPO" "$WORK/tools.json" --commit "$COMMIT"
expect 0 '' 'with the packages of every lock file' facts "$WORK/tools.json" \
    'len(b["components"]) == 6 and all(c["components"] for c in b["components"]) and any(p["name"] == "@playwright/test" for c in b["components"] for p in c["components"])'

# --- a document that is not about this archive ---------------------------------------------------
other=0123456789abcdef0123456789abcdef01234567
expect 1 'another commit' 'another commit is refused' sbom validate "$WORK/good.zip" "$BOM" --commit "$other" --tag "v$release"
expect 1 'another tag' 'another tag is refused' sbom validate "$WORK/good.zip" "$BOM" --commit "$COMMIT"
expect 1 'tag v9.9.9' 'a tag that is not the release is refused' sbom create "$WORK/good.zip" "$WORK/x.json" --commit "$COMMIT" --tag v9.9.9
echo '// changed' >> "$WORK/dist/stackmatheditor/lib.php"
pack "$WORK/changed.zip"
expect 1 'another archive' 'a changed archive is refused' sbom validate "$WORK/changed.zip" "$BOM" --commit "$COMMIT" --tag "v$release"
expect 1 '' 'a missing document is refused' sbom validate "$WORK/good.zip" "$WORK/none.json" --commit "$COMMIT"
echo '{' > "$WORK/broken.json"
expect 1 '' 'a broken document is refused' sbom validate "$WORK/good.zip" "$WORK/broken.json" --commit "$COMMIT"

# damage <statement over b>: the good document changed, then checked against the good archive
damage () {
    python3 -I -c 'import json, sys
b = json.load(open(sys.argv[1])); exec(sys.argv[3]); json.dump(b, open(sys.argv[2], "w"))' "$BOM" "$WORK/damaged.json" "$1"
    sbom validate "$WORK/good.zip" "$WORK/damaged.json" --commit "$COMMIT" --tag "v$release"
}
expect 1 'not described: MathQuill' 'a list without the bundled library is refused' damage \
    'q = [c for c in b["components"] if c["name"] == "MathQuill"][0]; b["components"].remove(q); b["components"] += q["components"]'
expect 1 'no version, licence or supplier' 'a library without a licence is refused' damage \
    '[c for c in b["components"] if c["name"] == "MathQuill"][0].pop("licenses")'
expect 1 'the origin is missing' 'a library without its origin is refused' damage \
    '[c for c in b["components"] if c["name"] == "MathQuill"][0].pop("pedigree")'
expect 1 'the input methods are not' 'a list without an input method is refused' damage \
    'q = [c for c in b["components"] if c["name"] == "smeinput_flick"][0]; b["components"].remove(q); b["components"] += q["components"]'
expect 1 'not listed' 'a file that is not listed is refused' damage \
    'b["components"] = [c for c in b["components"] if c["name"] != "version.php"]'
expect 1 'another hash' 'a file with another hash is refused' damage \
    '[c for c in b["components"] if c["name"] == "version.php"][0]["hashes"][0]["content"] = "0" * 64'

# --- an archive no honest list can be made of ----------------------------------------------------
git -C "$REPO" archive --format=tar --prefix=stackmatheditor/ HEAD | tar -x -C "$WORK/dist"
sed -i "s/version *= $build/version = 2026122901/" "$WORK/dist/stackmatheditor/input/flick/version.php"
pack "$WORK/bad.zip"
expect 1 'smeinput_flick is of another build' 'an input method of another build is refused' sbom create "$WORK/bad.zip" "$WORK/x.json" --commit "$COMMIT"
git -C "$REPO" archive --format=tar --prefix=stackmatheditor/ HEAD | tar -x -C "$WORK/dist"
echo x > "$WORK/dist/stackmatheditor/thirdparty/unknown.js"
pack "$WORK/bad.zip"
expect 1 'no library accounts for' 'an undeclared third-party file is refused' sbom create "$WORK/bad.zip" "$WORK/x.json" --commit "$COMMIT"
rm "$WORK/dist/stackmatheditor/thirdparty/unknown.js"
echo '/* changed */' >> "$WORK/dist/stackmatheditor/thirdparty/mathquill/mathquill.min.js"
pack "$WORK/bad.zip"
expect 1 'is not the build' 'a library file that is not the recorded build is refused' sbom create "$WORK/bad.zip" "$WORK/x.json" --commit "$COMMIT"
git -C "$REPO" archive --format=tar --prefix=stackmatheditor/ HEAD | tar -x -C "$WORK/dist"
sed -i 's#<license>MPL-2.0</license>#<license></license>#' "$WORK/dist/stackmatheditor/thirdpartylibs.xml"
pack "$WORK/bad.zip"
expect 1 'without <license>' 'a library without a declared licence is refused' sbom create "$WORK/bad.zip" "$WORK/x.json" --commit "$COMMIT"

# --- the release workflow --------------------------------------------------------------------------
# step <name>: the script of that step
step () {
    python3 -I - "$WORKFLOW" "$1" <<'PY'
import re, sys, textwrap
for part in re.split(r'^      - ', open(sys.argv[1]).read(), flags=re.M)[1:]:
    if part.startswith('name: ' + sys.argv[2] + '\n'):
        script = textwrap.dedent(re.search(r'^        run: \|\n((?:          .*\n|\s*\n)+)', part, re.M).group(1))
        sys.exit('an expression inside the script') if '${{' in script else print(script)
        break
else:
    sys.exit('no such step: ' + sys.argv[2])
PY
}
step 'Write and check the bill of materials of exactly this ZIP' > "$WORK/write.sh" || bad 'the step that writes the list was not found'
step 'Refuse to publish without the bill of materials of this ZIP' > "$WORK/publish.sh" || bad 'the step that guards the release was not found'
cp "$WORK/good.zip" "$WORK/run/$NAME"
(cd "$WORK/run" && sha256sum "$NAME" > "$NAME.sha256")
write () {
    (cd "$WORK/run" && : > "$WORK/output" && env GITHUB_REF="$1" GITHUB_OUTPUT="$WORK/output" STEPS_ZIP_OUTPUTS_NAME="$NAME" \
        STEPS_REF_OUTPUTS_RESOLVED="$COMMIT" bash -e -o pipefail "$WORK/write.sh")
}
publish () {
    (cd "$WORK/run" && env NAME="$NAME" RESOLVED="$COMMIT" SBOM="$(sed -n 's/^sbom=//p' "$WORK/output")" \
        TOOLCHAIN="$(sed -n 's/^toolchain=//p' "$WORK/output")" bash -e -o pipefail "$WORK/publish.sh")
}
expect 1 'tag v9.9.9' 'workflow: a tag that does not fit ends the run' write refs/tags/v9.9.9
expect 1 '' 'workflow: and nothing is published' publish
expect 0 'sbom: valid' 'workflow: the list is written for a branch' write refs/heads/main
expect 0 'sbom: valid' 'workflow: and for the tag' write "refs/tags/v$release"
expect 0 '' 'workflow: the release goes out with it' publish
SBOMFILE="$WORK/run/${NAME%.zip}.cdx.json"
cp "$SBOMFILE" "$WORK/keep"
rm "$SBOMFILE"
expect 1 '' 'workflow: no list, no release' publish
sed 's/"content": "[0-9a-f]/"content": "x/' "$WORK/keep" > "$SBOMFILE"
expect 1 '' 'workflow: a changed list, no release' publish
cp "$WORK/keep" "$SBOMFILE"
cp "$WORK/changed.zip" "$WORK/run/$NAME"
(cd "$WORK/run" && sha256sum "$NAME" > "$NAME.sha256")
expect 1 '' 'workflow: the list of another ZIP, no release' publish
if grep -q 'fail_on_unmatched_files: true' "$WORKFLOW" && [ "$(grep -c 'needs.artefact.outputs.sbom }}$' "$WORKFLOW")" -ge 2 ]; then
    ok 'workflow: the list is a file of the release, and a missing file fails it'
else
    bad 'workflow: the release does not carry the list'
fi

echo "sbom_test: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
