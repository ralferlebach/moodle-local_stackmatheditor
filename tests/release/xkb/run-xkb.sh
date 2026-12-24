#!/usr/bin/env bash
# #106: typed characters with a real German keyboard layout under X11 (keyboard-xkb.spec.js).
#
#   SME_BASE_URL=... (and the other SME_* of the browser suite) bash tests/release/xkb/run-xkb.sh [display]
#
# Starts Xvfb on the display (default :97), loads the layout "de" with setxkbmap and runs the
# spec in a visible Chromium on that display; xdotool sends the keys through the X server.
# Needs Xvfb, setxkbmap and xdotool. Development tooling; not part of the release archive.
set -u
display="${1:-:97}"
for tool in Xvfb setxkbmap xdotool; do
    command -v "$tool" >/dev/null || { echo "run-xkb: $tool is missing" >&2; exit 2; }
done
Xvfb "$display" -screen 0 1280x900x24 -nolisten tcp -noreset >/dev/null 2>&1 &
xvfb=$!
trap 'kill $xvfb 2>/dev/null' EXIT
for _ in $(seq 1 50); do
    DISPLAY="$display" xdotool getmouselocation >/dev/null 2>&1 && break
    sleep 0.1
done
DISPLAY="$display" setxkbmap -layout de || { echo "run-xkb: setxkbmap de failed" >&2; exit 2; }
echo "run-xkb: display $display, layout: $(DISPLAY="$display" setxkbmap -query | tr '\n' ' ')"
cd "$(dirname "$0")/../../playwright" || exit 2
shift || true
SME_XKB_DISPLAY="$display" npx playwright test --project=xkb "$@"
