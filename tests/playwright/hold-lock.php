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
 * CLI for the browser tests: hold the lock of one configuration scope, as another writer would.
 *
 *     php hold-lock.php <cmid> <qbeid, 0 for the settings of the activity>
 *
 * Prints "held" once it has the lock and keeps it until its standard input is closed, at most two
 * minutes. A test that ends early closes the input as well, so no lock is left behind.
 * For disposable test sites only.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../../config.php');

$cmid = (int) ($argv[1] ?? 0);
$qbeid = (int) ($argv[2] ?? 0);
$lock = \core\lock\lock_config::get_lock_factory('local_stackmatheditor')
    ->get_lock(\local_stackmatheditor\config_manager::scope_lock_key($cmid, $qbeid ?: null), 5);
if (!$lock) {
    fwrite(STDERR, "The lock is taken.\n");
    exit(1);
}
echo "held\n";
$streams = [STDIN];
$none = null;
stream_select($streams, $none, $none, 120);
$lock->release();
echo "released\n";
