#!/usr/bin/env bash
# The components of this package: the plugin and the input methods it ships (subplugins, 1.5).
#
#   check-components.sh versions DIR   exactly these version.php files, all with the same build. A release from before
#                                      1.5 has the plugin's own one only: the upgrade jobs install such a release first
#   check-components.sh builds DIR     every AMD source has its committed build and source map
#   check-components.sh package DIR    both of the above for an unpacked package, and under docs/ exactly the
#                                      documents that ship
#   check-components.sh grunt DIR MOODLE
#                                      ESLint, stylelint and the AMD build of each input method in the Moodle
#                                      that has the plugin installed; a committed build that differs fails
#                                      (moodle-plugin-ci grunt sees the plugin's own amd/ and styles.css only)
#
# The list is written down here on purpose. A new input method is added to it in the same change; a
# directory that got into the package by accident is not on it and stops the release.
set -euo pipefail

components=(. input/softkeyboard input/flick)
# The first build with input methods.
first=2026122901
# The documents the README or a page of the plugin links (.gitattributes, #71, #125, #148 AK03, #117).
documents=(CHANGES INPUT-METHODS INPUT-MODES INTEROP UNICODE)
mode="${1:-}"
dir="${2:-.}"
moodle="${3:+$(cd "$3" && pwd)}"
cd "$dir"

case "$mode" in
  versions)
    own=$(sed -n 's/^\$plugin->version *= *\([0-9]*\);.*/\1/p' version.php 2>/dev/null || true)
    if [[ "$own" =~ ^[0-9]{10}$ && "$own" -lt "$first" ]]; then
      components=(.)
    fi
    expected=$(for c in "${components[@]}"; do echo "$c/version.php"; done | sed 's#^\./version#version#' | sort)
    found=$(find . -name version.php -not -path '*/node_modules/*' | sed 's#^\./##' | sort)
    if [[ "$expected" != "$found" ]]; then
      echo "The version.php files are not the expected ones."
      diff <(echo "$expected") <(echo "$found") || true
      exit 1
    fi
    builds=$(for c in "${components[@]}"; do
      sed -n 's/^\$plugin->version *= *\([0-9]*\);.*/\1/p' "$c/version.php"
    done | sort -u)
    if [[ $(echo "$builds" | wc -l) -ne 1 || -z "$builds" ]]; then
      echo "The components have different builds:" $builds
      exit 1
    fi
    echo "${#components[@]} components, build $builds."
    ;;
  builds)
    missing=""
    count=0
    for c in "${components[@]}"; do
      for src in "$c"/amd/src/*.js; do
        [[ -e "$src" ]] || { missing="$missing $c/amd/src"; continue; }
        name=$(basename "$src" .js)
        count=$((count + 1))
        for ext in min.js min.js.map; do
          [[ -f "$c/amd/build/$name.$ext" ]] || missing="$missing $c/amd/build/$name.$ext"
        done
      done
    done
    if [[ -n "$missing" ]]; then
      echo "Missing AMD builds:$missing"
      exit 1
    fi
    echo "Every AMD module has its build ($count modules)."
    ;;
  package)
    self="$0"; [[ "$self" == /* ]] || self="$OLDPWD/$self"
    bash "$self" versions .
    bash "$self" builds .
    expected=$(printf 'docs/%s.md\n' "${documents[@]}" | sort)
    found=$(find docs -type f 2>/dev/null | sort || true)
    if [[ "$expected" != "$found" ]]; then
      echo "The documents are not the ones that ship."
      diff <(echo "$expected") <(echo "$found") || true
      exit 1
    fi
    echo "${#documents[@]} documents."
    ;;
  grunt)
    [[ -f "$moodle/Gruntfile.js" ]] || { echo "No Moodle with a Gruntfile.js: ${3:-}"; exit 2; }
    rc=0
    for c in "${components[@]:1}"; do
      installed="local/stackmatheditor/$c"
      [[ -d "$moodle/$installed" ]] || { echo "Not installed: $installed"; exit 1; }
      (cd "$moodle" && npx grunt amd --root="$installed" --max-lint-warnings=0) || rc=1
      if [[ -f "$c/styles.css" ]]; then
        (cd "$moodle" && npx grunt stylelint:css --root="$installed" --max-lint-warnings=0) || rc=1
      fi
      if ! diff -rq "$c/amd/build" "$moodle/$installed/amd/build"; then
        echo "$c/amd/build is not what its sources give (make amd)."
        rc=1
      fi
    done
    exit "$rc"
    ;;
  *)
    echo "Usage: check-components.sh versions|builds|package DIR | grunt DIR MOODLE" >&2
    exit 2
    ;;
esac
