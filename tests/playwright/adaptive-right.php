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
 * CLI for the browser tests: take the right to attempt an adaptive quiz from one user, or give it back.
 *
 *     php adaptive-right.php <username> <cmid> withdraw|restore
 *
 * The user gets a role of the test in that one activity that prohibits mod/adaptivequiz:attempt; an
 * attempt that runs keeps running (#182). The test restores the right in a finally block and once
 * before it starts, so an interrupted run leaves nothing behind for the next one. For disposable
 * test sites only.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../../config.php');

[$username, $cmid, $action] = [$argv[1] ?? '', (int) ($argv[2] ?? 0), $argv[3] ?? ''];
$user = $DB->get_record('user', ['username' => $username], '*', MUST_EXIST);
$cm = get_coursemodule_from_id('adaptivequiz', $cmid, 0, false, MUST_EXIST);
$context = context_module::instance($cm->id);
$capability = 'mod/adaptivequiz:attempt';
$shortname = 'smenoadaptiveattempt';
$roleid = (int) $DB->get_field('role', 'id', ['shortname' => $shortname])
    ?: create_role('SME test: no adaptive attempt', $shortname, 'Browser tests of local_stackmatheditor');
assign_capability($capability, CAP_PROHIBIT, $roleid, context_system::instance()->id, true);

if ($action === 'withdraw') {
    role_assign($roleid, $user->id, $context->id);
} else if ($action === 'restore') {
    role_unassign($roleid, $user->id, $context->id);
} else {
    fwrite(STDERR, "Action must be withdraw or restore.\n");
    exit(1);
}
$allowed = has_capability($capability, $context, $user->id);
echo ($allowed ? 'allowed' : 'refused') . "\n";
exit($allowed === ($action === 'restore') ? 0 : 1);
