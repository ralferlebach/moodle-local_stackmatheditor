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
 * Read what mod_geogebra stored for a user, as JSON (read-only).
 *
 * Usage: php ggb-state.php <username> <cmid>
 *
 * Prints {"attempts": [{"finished", "grade", "vars"}...], "gradebook": <grade or null>}.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../../../config.php');
require_once($CFG->libdir . '/gradelib.php');

$CFG->debugdisplay = 0;
[$username, $cmid] = [$argv[1] ?? '', (int) ($argv[2] ?? 0)];
$user = $DB->get_record('user', ['username' => $username], '*', MUST_EXIST);
$cm = get_coursemodule_from_id('geogebra', $cmid, 0, false, MUST_EXIST);

$attempts = [];
foreach ($DB->get_records('geogebra_attempts', ['geogebra' => $cm->instance, 'userid' => $user->id], 'id') as $row) {
    parse_str((string) $row->vars, $vars);
    $attempts[] = [
        'finished' => (int) $row->finished,
        'grade' => $vars['grade'] ?? null,
        'hasstate' => !empty($vars['state']),
        'vars' => array_keys($vars),
    ];
}
$grades = grade_get_grades($cm->course, 'mod', 'geogebra', $cm->instance, $user->id);
$item = $grades->items[0] ?? null;
$gradebook = $item && isset($item->grades[$user->id]) ? $item->grades[$user->id]->grade : null;

echo json_encode(['attempts' => $attempts, 'gradebook' => $gradebook === null ? null : (float) $gradebook]) . "\n";
