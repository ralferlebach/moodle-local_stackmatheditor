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
 * Repair historical data of the configuration table.
 *
 * Two kinds of rows the current code does not produce can exist in the table:
 *   - orphans: rows of course modules that are gone, deleted while the observer that removes the
 *     rows with the course module was not active; they still carry a personal reference
 *     (usermodified);
 *   - duplicate scopes: more than one row per (cmid, questionbankentryid); the runtime reads
 *     the newest one (timemodified, then id), the repair keeps exactly that one.
 *
 * Without --execute the script only reports (dry run). Exit code 0 on success, 2 on bad options.
 *
 * Usage, from the Moodle root (public/ on Moodle 5.1+ is the web root, the CLI path is the same
 * relative to it):
 *   php local/stackmatheditor/cli/repair_config.php [--orphans] [--duplicates] [--execute]
 *
 * With neither --orphans nor --duplicates both repairs are selected.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

// Once only: the script itself is also run inside a PHPUnit process (cli_entries_test.php), where
// Moodle is set up already; on the command line it is the same as require().
require_once(__DIR__ . '/../../../config.php');
require_once($CFG->libdir . '/clilib.php');

use local_stackmatheditor\data_maintenance;

[$options, $unrecognised] = cli_get_params(
    ['orphans' => false, 'duplicates' => false, 'execute' => false, 'help' => false],
    ['h' => 'help']
);

if ($unrecognised) {
    cli_error(get_string('cliunknowoption', 'admin', implode(PHP_EOL . '  ', $unrecognised)), 2);
}

if ($options['help']) {
    cli_writeln('Repair historical rows of local_stackmatheditor.

Options:
  --orphans     Rows of deleted course modules (module context gone).
  --duplicates  More than one row per (cmid, questionbankentryid).
  --execute     Apply the repair. Without it the script only reports.
  -h, --help    Print this help.');
} else {
    // The report and the repair are data_maintenance::repair_report(), where they are tested.
    $lines = data_maintenance::repair_report(
        (bool) $options['orphans'],
        (bool) $options['duplicates'],
        (bool) $options['execute']
    );
    foreach ($lines as $line) {
        cli_writeln($line);
    }
}
// Exit status 0 after the last line; 2 only for an unknown option (cli_error() above).
