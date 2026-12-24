<?php
// This file is part of Moodle - https://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Report configuration records that the old lookup could have mixed between quizzes.
 *
 * Until 2026091502 the lookup had a layer that matched a question bank entry in any quiz, and a
 * second one on the old questionid column that was equally unscoped. Both are gone. This script
 * says what an installation actually holds, so that an upgrade does not have to guess:
 *
 *   - the schema: current (2026100801 and later: one row per scope, enforced by a unique index)
 *     or older, where the database did not forbid a second row;
 *   - every scope (cmid, questionbankentryid) with more than one row - also several of one
 *     course module, and a quiz default stored as NULL and as 0 counts as one scope - with the
 *     row every read returns, the upgrade keeps and repair_config.php --duplicates keeps;
 *   - records of the old questionid kind, where that column still exists;
 *   - question bank entries configured in more than one quiz, which is legitimate and was the
 *     situation in which the removed layer leaked.
 *
 * Read-only. It changes nothing and recommends nothing it cannot back up. A fixed number of
 * queries, whatever the number of scopes (#114).
 *
 * Usage, from the Moodle root:
 *   php local/stackmatheditor/cli/diagnose_legacy_config.php
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

// Once only: the script itself is also run inside a PHPUnit process (cli_entries_test.php), where
// Moodle is set up already; on the command line it is the same as require().
require_once(__DIR__ . '/../../../config.php');
// The cli_writeln() helper and the other cli_* functions are not part of Moodle's bootstrap.
require_once($CFG->libdir . '/clilib.php');

// The report itself is built in data_maintenance::legacy_diagnosis(), where it is tested. The
// script ends with exit status 0 after the last line.
foreach (\local_stackmatheditor\data_maintenance::legacy_diagnosis() as $line) {
    cli_writeln($line);
}
