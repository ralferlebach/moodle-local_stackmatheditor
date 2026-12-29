#!/usr/bin/env bash
# This file is part of Moodle - https://moodle.org/
#
# Moodle is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# Moodle is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with Moodle.  If not, see <https://www.gnu.org/licenses/>.
#
# CI helper: builds a disposable, fully installed Moodle site with qtype_stack and
# local_stackmatheditor for the Playwright, k6 and JMeter workflows.
#
# Run from the workspace root; the plugin checkout must be in ./plugin. The site ends up in
# ./moodle and is installed via admin/cli/install.php (a real site, not a test site), which is
# why ALL declared STACK dependencies must be present - install.php enforces them, whereas the
# PHPUnit/Behat initialisation of moodle-plugin-ci does not.
#
# Environment (all optional):
#   MOODLE_BRANCH (MOODLE_405_STABLE), MOODLE_WWWROOT (http://127.0.0.1:8000),
#   MOODLE_DATAROOT (/tmp/moodledata), DB_TYPE (pgsql; or mariadb), DB_PORT (5432 / 3306),
#   DB_NAME/DB_USER/DB_PASS (moodle/moodle/moodle), DB_ROOT_USER/DB_ROOT_PASS (root/moodle; MariaDB
#   only: the database is created in utf8mb4 with them),
#   MOODLE_ADMIN_PASS (Admin!23), STACK_BRANCH (master), ADAPTIVEMULTIPART_BRANCH (master),
#   DFEXPLICITVAILDATE_BRANCH (master), DFCBMEXPLICITVAILDATE_BRANCH (master),
#   IMPORTASVERSION_BRANCH (main), SITE_SOURCES (./site-sources.txt: repository, ref, commit, path
#   of every clone).
#
# @copyright 2026 Ralf Erlebach
# @license   https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later

set -euo pipefail

MOODLE_BRANCH="${MOODLE_BRANCH:-MOODLE_405_STABLE}"
MOODLE_WWWROOT="${MOODLE_WWWROOT:-http://127.0.0.1:8000}"
MOODLE_DATAROOT="${MOODLE_DATAROOT:-/tmp/moodledata}"
MOODLE_ADMIN_PASS="${MOODLE_ADMIN_PASS:-Admin!23}"
DB_TYPE="${DB_TYPE:-pgsql}"
if [[ "$DB_TYPE" == "pgsql" ]]; then
  DB_PORT="${DB_PORT:-5432}"
else
  DB_PORT="${DB_PORT:-3306}"
fi
DB_NAME="${DB_NAME:-moodle}"
DB_USER="${DB_USER:-moodle}"
DB_PASS="${DB_PASS:-moodle}"
# Every cloned repository with its commit, for tests/playwright/env-report.php.
SITE_SOURCES="${SITE_SOURCES:-$PWD/site-sources.txt}"
: > "$SITE_SOURCES"

# Clone a repository without its .git directory into a Moodle plugin directory.
clone_plugin () {
  local repo="$1" ref="$2" dest="$3"
  echo "  $repo@$ref -> $dest"
  rm -rf "$dest"
  git clone --quiet --depth 1 --branch "$ref" "https://github.com/$repo.git" "$dest"
  # The commit, before .git goes: a branch such as STACK's master is no fixed version (E16).
  echo "$repo $ref $(git -C "$dest" rev-parse HEAD) $dest" >> "$SITE_SOURCES"
  rm -rf "$dest/.git"
}

echo "Moodle $MOODLE_BRANCH"
git clone --quiet --depth 1 --branch "$MOODLE_BRANCH" https://github.com/moodle/moodle.git moodle
echo "moodle/moodle $MOODLE_BRANCH $(git -C moodle rev-parse HEAD) moodle" >> "$SITE_SOURCES"

# Moodle 5.1+ keeps the web root (and thus the plugin directories) in public/.
web=moodle
if [[ -d moodle/public ]]; then
  web=moodle/public
  # Moodle 5.1+ no longer ships its third-party PHP libraries; without them the routed API
  # (r.php, e.g. saving a user preference such as the colour mode) fails with a missing class.
  echo "Composer dependencies"
  composer install --working-dir=moodle --no-dev --no-interaction --no-progress --quiet
fi

echo "Plugins:"
# The plugin under test comes from this checkout, never from a clone.
rm -rf "$web/local/stackmatheditor"
cp -a plugin "$web/local/stackmatheditor"
rm -rf "$web/local/stackmatheditor/.git"
# #108: one component. The formatted free-text editor's TinyMCE part is in amd/src/tiny_*.js;
# nothing is copied into Moodle's editor directories.
clone_plugin maths/moodle-qtype_stack "${STACK_BRANCH:-master}" "$web/question/type/stack"
clone_plugin maths/moodle-qbehaviour_adaptivemultipart "${ADAPTIVEMULTIPART_BRANCH:-master}" \
  "$web/question/behaviour/adaptivemultipart"
clone_plugin maths/moodle-qbehaviour_dfexplicitvaildate "${DFEXPLICITVAILDATE_BRANCH:-master}" \
  "$web/question/behaviour/dfexplicitvaildate"
clone_plugin maths/moodle-qbehaviour_dfcbmexplicitvaildate "${DFCBMEXPLICITVAILDATE_BRANCH:-master}" \
  "$web/question/behaviour/dfcbmexplicitvaildate"
clone_plugin maths/moodle-qbank_importasversion "${IMPORTASVERSION_BRANCH:-main}" \
  "$web/question/bank/importasversion"
# #111: mod_adaptivequiz on Moodle 4.5 (master, the line up to 4.5) and 5.3 (MOODLE_500 = release
# 2.6.0, Moodle 5.0 - 5.3), so the AdaptiveQuiz browser case runs against the real module there.
if [[ "$MOODLE_BRANCH" == "MOODLE_405_STABLE" ]]; then
  clone_plugin vtos/moodle-mod_adaptivequiz master "$web/mod/adaptivequiz"
elif [[ "$MOODLE_BRANCH" == "MOODLE_503_STABLE" ]]; then
  clone_plugin vtos/moodle-mod_adaptivequiz MOODLE_500 "$web/mod/adaptivequiz"
fi

# A plugin root must contain exactly one version.php. More than one means a repository was
# copied into an existing plugin directory, and the tested site would not be reproducible.
count=$(find "$web/local/stackmatheditor" -name version.php | wc -l)
if [[ "$count" -ne 1 ]]; then
  echo "local/stackmatheditor contains $count version.php files (expected exactly 1)."
  exit 1
fi

# MariaDB (the 5.3 boundary cell, CI-02): Moodle's install refuses a database whose default
# character set is not UTF-8 ("!! unicode !!"), and a database created with the server's default
# gets latin1 from the mariadb image. The database is created here, explicitly in utf8mb4 with
# Moodle's collation (as moodle-plugin-ci does for the PHPUnit cell), its user gets it, and its
# defaults are read back and printed before the install - anything else ends the job here.
if [[ "$DB_TYPE" == "mariadb" || "$DB_TYPE" == "mysqli" ]]; then
  DB_ROOT_USER="${DB_ROOT_USER:-root}" DB_ROOT_PASS="${DB_ROOT_PASS:-moodle}" \
  DB_NAME="$DB_NAME" DB_USER="$DB_USER" DB_PORT="$DB_PORT" php -r '
    $db = new mysqli("127.0.0.1", getenv("DB_ROOT_USER"), getenv("DB_ROOT_PASS"), "", (int) getenv("DB_PORT"));
    $name = getenv("DB_NAME");
    $user = $db->real_escape_string(getenv("DB_USER"));
    if (!preg_match("/^[a-z0-9_]+$/", $name)) {
        fwrite(STDERR, "unexpected database name\n");
        exit(1);
    }
    $db->query("CREATE DATABASE IF NOT EXISTS `$name` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $db->query("ALTER DATABASE `$name` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $db->query("GRANT ALL PRIVILEGES ON `$name`.* TO \"$user\"@\"%\"");
    $row = $db->query("SELECT DEFAULT_CHARACTER_SET_NAME AS cs, DEFAULT_COLLATION_NAME AS co FROM information_schema.SCHEMATA"
        . " WHERE SCHEMA_NAME = \"$name\"")->fetch_assoc();
    $server = $db->query("SELECT VERSION() AS v, @@character_set_server AS cs, @@collation_server AS co")->fetch_assoc();
    printf("MariaDB %s (server default %s / %s): database %s is %s / %s\n",
        $server["v"], $server["cs"], $server["co"], $name, $row["cs"] ?? "missing", $row["co"] ?? "missing");
    exit(($row["cs"] ?? "") === "utf8mb4" && ($row["co"] ?? "") === "utf8mb4_unicode_ci" ? 0 : 1);
  '
fi

# install.php writes config.php itself and aborts when one exists. It needs an existing,
# writable dataroot OUTSIDE the Moodle tree.
mkdir -p "$MOODLE_DATAROOT"
php moodle/admin/cli/install.php \
  --non-interactive --agree-license \
  --dbtype="$DB_TYPE" --dbhost=127.0.0.1 --dbport="$DB_PORT" --dbname="$DB_NAME" \
  --dbuser="$DB_USER" --dbpass="$DB_PASS" \
  --wwwroot="$MOODLE_WWWROOT" --dataroot="$MOODLE_DATAROOT" \
  --fullname="STACK MathQuill Editor CI" --shortname="SMECI" \
  --adminpass="$MOODLE_ADMIN_PASS" --adminemail=ci@example.invalid

echo "Site installed: $MOODLE_WWWROOT (web root: $web)"

# Which STACK this site has, and which one the plugin asks for at least (#176): the support statement
# of the README rests on this line of the CI log, so a site that cannot say it is no evidence.
php -r '
  define("CLI_SCRIPT", true);
  require "moodle/config.php";
  $plugin = new stdClass();
  require $argv[1] . "/question/type/stack/version.php";
  $stack = $plugin;
  $plugin = new stdClass();
  require $argv[1] . "/local/stackmatheditor/version.php";
  $installed = (string) get_config("qtype_stack", "version");
  printf("Installed: qtype_stack %s (%s) on Moodle %s; declared minimum: %s\n",
      $installed, $stack->release, $CFG->release, $plugin->dependencies["qtype_stack"]);
  exit($installed !== "" && $installed === (string) $stack->version ? 0 : 1);
' -- "$web"
