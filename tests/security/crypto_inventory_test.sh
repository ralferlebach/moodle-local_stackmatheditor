#!/usr/bin/env bash
# Cryptography in local_stackmatheditor (#125 AK04, OpenSSF crypto_*): the shipped code uses no
# hash, cipher or random number generator for a security purpose - it stores no passwords, signs
# nothing and creates no keys or tokens (sessions and sesskeys are Moodle's). This test keeps it
# that way: a broken or weak primitive (md5, sha1, crc32 used as a hash, mt_rand/rand/uniqid,
# Math.random) appearing in shipped code fails until it is reviewed and listed below.
#
# Development tooling is reviewed separately (docs/OPENSSF-PASSING.md, crypto section):
# .github/fetch-previous-release.sh compares a download with the md5 the Moodle plugins directory
# publishes - a transfer check over HTTPS, not a security mechanism.
#
# Run from anywhere: bash tests/security/crypto_inventory_test.sh
set -u
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root" || exit 2
pattern='\b(md5|sha1|crc32|md5_file|sha1_file|mt_rand|mt_srand|rand|srand|uniqid|lcg_value|str_shuffle)\s*\(|Math\.random|createHash\(|crypto\.subtle'
# Shipped code: what the release archive contains (export-ignore removes development paths).
mapfile -t files < <(git ls-files --cached --others --exclude-standard -- '*.php' '*.js' '*.mustache' \
    | grep -vE '^(amd/build/|thirdparty/|tests/(jest|playwright|load|upgrade|concurrency|release|security|a11y-nvda)/|tools/|\.github/|docs/)')
[ "${#files[@]}" -gt 0 ] || { echo "FAIL  no shipped source files found"; exit 2; }
# Reviewed uses: "file:line" entries; none so far.
allowed=()
hits="$(grep -nEH "$pattern" "${files[@]}" || true)"
fail=0
while IFS= read -r hit; do
    [ -n "$hit" ] || continue
    loc="${hit%%:*}:$(cut -d: -f2 <<<"$hit")"
    if ! printf '%s\n' "${allowed[@]}" | grep -qxF -- "$loc"; then
        echo "FAIL  unreviewed cryptographic primitive: $hit"
        fail=1
    fi
done <<<"$hits"
echo "crypto inventory: ${#files[@]} shipped source files, $( [ -z "$hits" ] && echo 0 || wc -l <<<"$hits") use(s) of a listed primitive"
exit $fail
