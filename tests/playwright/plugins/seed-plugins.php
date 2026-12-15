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
 * Seed for the runs with other plugins installed (R5): a mod_geogebra activity.
 *
 * Run after seed.php, on a site that has mod_geogebra (3.7.6 or later). The activity holds the
 * small GeoGebra file tests/fixtures/geogebra/activity.ggb (a number "grade", nothing else), is
 * graded from that number, and lives in the course of seed.php. Prints export lines like seed.php;
 * prints SME_GGB_ACTIVITY_CMID='0' when mod_geogebra is not installed. A second activity uses an
 * external GeoGebra material by its id (SME_GGB_MATERIAL_CMID, #102).
 *
 * Usage: php seed-plugins.php
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../../../config.php');
require_once($CFG->libdir . '/testing/generator/lib.php');
// The function geogebra_add_instance() calls helpers from locallib.php, which only the form pages
// include.
if (is_readable($CFG->dirroot . '/mod/geogebra/locallib.php')) {
    require_once($CFG->dirroot . '/mod/geogebra/locallib.php');
}

$CFG->debugdisplay = 0;
\core\session\manager::set_user(get_admin());

if (!\core_component::get_component_directory('mod_geogebra')) {
    echo "export SME_GGB_ACTIVITY_CMID='0'\n";
    echo "export SME_GGB_MATERIAL_CMID='0'\n";
    exit(0);
}

$course = $DB->get_record('course', ['shortname' => 'SMETEST'], '*', MUST_EXIST);
$name = 'SME GeoGebra Activity';
$instance = $DB->get_record('geogebra', ['course' => $course->id, 'name' => $name]);
if (!$instance) {
    $gen = new testing_data_generator();
    $created = $gen->create_module('geogebra', [
        'course' => $course->id,
        'name' => $name,
        'url' => 'activity.ggb',
        'showsubmit' => 1,
        'grade' => 100,
        'autograde' => 1,
        'maxattempts' => -1,
        'width' => 600,
        'height' => 400,
    ]);
    $instance = $DB->get_record('geogebra', ['id' => $created->id], '*', MUST_EXIST);
    $context = \context_module::instance($created->cmid);
    get_file_storage()->create_file_from_pathname([
        'contextid' => $context->id,
        'component' => 'mod_geogebra',
        'filearea' => 'content',
        'itemid' => 0,
        'filepath' => '/',
        'filename' => 'activity.ggb',
    ], __DIR__ . '/../../fixtures/geogebra/activity.ggb');
}
$cm = get_coursemodule_from_instance('geogebra', $instance->id, $course->id, false, MUST_EXIST);
echo "export SME_GGB_ACTIVITY_CMID='{$cm->id}'\n";

// Issue #102: the same with an external GeoGebra material (by its material id, loaded from geogebra.org
// at run time; RHYH3UQ8 is the public example material of GeoGebra's embedding documentation).
$name = 'SME GeoGebra Material Activity';
$material = $DB->get_record('geogebra', ['course' => $course->id, 'name' => $name]);
if (!$material) {
    $gen = $gen ?? new testing_data_generator();
    $created = $gen->create_module('geogebra', [
        'course' => $course->id,
        'name' => $name,
        'url' => 'https://www.geogebra.org/material/show/id/RHYH3UQ8',
        'showsubmit' => 1,
        'grade' => 100,
        'autograde' => 1,
        'maxattempts' => -1,
        'width' => 600,
        'height' => 400,
    ]);
    $material = $DB->get_record('geogebra', ['id' => $created->id], '*', MUST_EXIST);
}
$cm = get_coursemodule_from_instance('geogebra', $material->id, $course->id, false, MUST_EXIST);
echo "export SME_GGB_MATERIAL_CMID='{$cm->id}'\n";

// Own students for the material runs (editor on, editor off); the password of seed.php.
foreach (['sme_ggb_material_on', 'sme_ggb_material_off'] as $username) {
    $user = $DB->get_record('user', ['username' => $username]);
    if (!$user) {
        $gen = $gen ?? new testing_data_generator();
        $user = $gen->create_user(['username' => $username, 'password' => 'Test!2345',
            'firstname' => $username, 'lastname' => 'SME']);
    }
    ($gen ?? new testing_data_generator())->enrol_user($user->id, $course->id, 'student');
}
