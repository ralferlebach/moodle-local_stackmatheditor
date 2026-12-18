#!/usr/bin/env bash
# The repository's binary files are exactly the reviewed ones (#125, OSPS-QA-05.02): every file
# git tracks or would add that is not text must be listed in binary-inventory.sha256 with its
# current sha256. A new, changed or vanished binary fails.
#
# Run from anywhere: bash tests/security/binary_inventory_test.sh
set -u
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root" || exit 2
list="tests/security/binary-inventory.sha256"
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
# Tracked and untracked-but-not-ignored files: what a commit of this tree would contain.
git ls-files --cached --others --exclude-standard -z | while IFS= read -r -d '' f; do
    [ -f "$f" ] || continue
    # grep -I treats a file with a NUL byte (or not decodable) as binary; an empty file is text.
    if [ -s "$f" ] && ! grep -Iq . "$f"; then
        printf '%s\n' "$f"
    fi
done | sort > "$tmp"
fail=0
listed="$(grep -E '^[0-9a-f]{64}  ' "$list" | cut -c67- | sort)"
while IFS= read -r f; do
    if ! grep -qxF -- "$f" <<<"$listed"; then
        echo "FAIL  unlisted binary file: $f"
        fail=1
    fi
done < "$tmp"
while IFS= read -r f; do
    [ -n "$f" ] || continue
    grep -qxF -- "$f" "$tmp" || { echo "FAIL  listed binary missing: $f"; fail=1; }
done <<<"$listed"
if ! grep -E '^[0-9a-f]{64}  ' "$list" | sha256sum --quiet -c - ; then
    echo "FAIL  a listed binary file changed"
    fail=1
fi
echo "binary inventory: $(wc -l < "$tmp") binary file(s), $([ $fail -eq 0 ] && echo 'all listed and unchanged' || echo 'MISMATCH')"
exit $fail
