#!/bin/bash
# #101 AK07: the visible-value journey on a site WITHOUT local_stackmatheditor.
#
# For a disposable local test site only. Parks the plugin's code outside the Moodle tree,
# uninstalls it, runs absent.spec.js, then puts the code back and installs again. The plugin is
# one component (#108): there is nothing else to remove, and the state below shows that no
# tiny_stackmatheditor exists either. Configurations of the test quizzes are lost with the
# uninstall; run the seed afterwards.
#
# Usage: absent_run.sh <moodle-root> <playwright-config> <results-dir>
#   The environment of the seed (SME_BASE_URL, SME_USER_PASS, SME_VISIBLE_CMID) must be set.
#   Optional SMG_E2E_DIR=<local/stackmathgame/tests/playwright of the site>: StackMathGame's own
#   verified journey (rpg-verified-play.spec.js, its native-field test) also runs while this
#   plugin is not installed - the game, played with the keyboard, without the editor (#101 AK07).
#   SMG's tests that need the editor skip themselves with the reason "not installed".
set -euo pipefail
ROOT="$1"; CONFIG="$2"; RESULTS="$3"
WEB="$ROOT"; [ -d "$ROOT/public" ] && WEB="$ROOT/public"
PARK="$(mktemp -d)"
LOCAL="$WEB/local/stackmatheditor"

restore() {
  [ -d "$PARK/stackmatheditor" ] && mv "$PARK/stackmatheditor" "$LOCAL"
  php "$ROOT/admin/cli/upgrade.php" --non-interactive > "$RESULTS/reinstall.log" 2>&1 || true
  php "$ROOT/admin/cli/purge_caches.php" > /dev/null 2>&1 || true
  rmdir "$PARK" 2>/dev/null || true
}
trap restore EXIT

mkdir -p "$RESULTS"
mv "$LOCAL" "$PARK/stackmatheditor"
php "$ROOT/admin/cli/uninstall_plugins.php" --plugins=local_stackmatheditor --run \
  > "$RESULTS/uninstall.log" 2>&1
php "$ROOT/admin/cli/purge_caches.php" > /dev/null
# Evidence that the plugin is gone from the database as well as from the disk.
php -r 'define("CLI_SCRIPT", 1); require($argv[1] . "/config.php");
  echo json_encode(["local_stackmatheditor" => get_config("local_stackmatheditor", "version"),
    "tiny_stackmatheditor" => get_config("tiny_stackmatheditor", "version"),
    "tiny_dir" => core_component::get_component_directory("tiny_stackmatheditor"),
    "table" => $DB->get_manager()->table_exists("local_stackmatheditor")]), "\n";' "$ROOT" \
  | tee "$RESULTS/absent-state.json"

# The spec and the helpers it needs run from the parked copy of the repository.
PW="$PARK/stackmatheditor/tests/playwright"
SME_ABSENT=1 SME_MOODLE_CONFIG="$ROOT/config.php" SME_PW_DIR="$PARK/stackmatheditor/tests/release/absent" \
  SME_PW_CONFIG="$PW/playwright.config.js" NODE_PATH="$PW/node_modules" SME_RESULTS="$RESULTS/playwright" \
  npx --prefix "$PW" playwright test -c "$CONFIG" --reporter=line 2>&1 | tee "$RESULTS/absent-run.log"

if [ -n "${SMG_E2E_DIR:-}" ]; then
  # StackMathGame's code is not changed: its own harness, its own seed, its own checks of the
  # stored step against the visible value. Run without recording; machine-readable result as JSON.
  rc=0
  # Playwright from the parked copy of this repository's harness (the one SMG's tests use here).
  (cd "$SMG_E2E_DIR" && SMG_BASE_URL="$SME_BASE_URL" SMG_MOODLE_ROOT="$ROOT" SMG_NO_RECORD=1 \
    PLAYWRIGHT_JSON_OUTPUT_NAME="$RESULTS/smg-absent.json" NODE_PATH="$PW/node_modules" \
    npx --prefix "$PW" playwright test --config=playwright.e2e.config.js rpg-verified-play.spec.js --reporter=line,json \
    > "$RESULTS/smg-absent.log" 2>&1) || rc=$?
  echo "smg journey rc=$rc" | tee -a "$RESULTS/absent-run.log"
  git -C "$SMG_E2E_DIR" rev-parse HEAD > "$RESULTS/smg-sha.txt" 2>/dev/null || true
fi
