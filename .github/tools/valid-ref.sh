#!/usr/bin/env bash
# Accept only a plain git tag, branch or commit name as a release ref (#124, OSPS-BR-01.01).
#
# The value comes from a workflow input or the pushed ref, so it is data from outside the
# workflow. Allowed: letters, digits and . _ / -, not starting with "-" or "/", no "..", no
# trailing "/" or ".lock", at most 200 characters; "refs/tags/..." and "refs/heads/..." as GitHub
# sends them. Everything else - options, revision syntax (~ ^ : @{), globs, whitespace, quotes,
# $( ) - is refused with exit 1 and a message that does not echo the value into a command.
set -u
ref="${1-}"
if [ -z "$ref" ]; then
    echo "valid-ref: empty ref" >&2
    exit 1
fi
if [ "${#ref}" -gt 200 ]; then
    echo "valid-ref: ref longer than 200 characters" >&2
    exit 1
fi
if ! [[ "$ref" =~ ^[A-Za-z0-9][A-Za-z0-9._/-]*$ ]]; then
    echo "valid-ref: ref contains characters outside [A-Za-z0-9._/-] or starts with one of ._/-" >&2
    exit 1
fi
case "$ref" in
    *..*|*/|*.lock|*//*)
        echo "valid-ref: ref contains '..', '//', or ends with '/' or '.lock'" >&2
        exit 1
        ;;
esac
exit 0
