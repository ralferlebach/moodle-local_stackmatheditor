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

namespace local_stackmatheditor;

/**
 * Two decisions at their edges (#132 AK03): deleting a module's configuration, and the CAS
 * requirement kinds of a toolbar group.
 *
 * delete_for_cmid() never touches the global scope (cmid 0) and reports what it deleted. A group's
 * requirement of a Maxima share package is met by load("...") in the question variables, of a
 * STACK contrib package by stack_include_contrib("..."), of a core package always; unknown question
 * variables are an unknown status, never "met".
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\data_maintenance::delete_for_cmid
 * @covers     \local_stackmatheditor\dependency_resolver::check_requirement
 */
final class maintenance_132_test extends \advanced_testcase {
    /**
     * Only the module's own rows; 0 and a module without rows delete nothing.
     *
     * @return void
     */
    public function test_delete_for_cmid(): void {
        global $DB;
        $this->resetAfterTest();
        foreach ([[0, 0], [5, 0], [5, 7], [6, 0]] as [$cmid, $qbeid]) {
            $DB->insert_record(config_manager::TABLE, (object) ['cmid' => $cmid, 'questionbankentryid' => $qbeid,
                'allowed_elements' => '{}', 'usermodified' => 2, 'timecreated' => 1, 'timemodified' => 1]);
        }
        $this->assertSame(0, data_maintenance::delete_for_cmid(0));
        $this->assertSame(0, data_maintenance::delete_for_cmid(-1));
        $this->assertSame(0, data_maintenance::delete_for_cmid(99));
        $this->assertSame(2, data_maintenance::delete_for_cmid(5));
        $this->assertSame(0, data_maintenance::delete_for_cmid(5));
        $left = array_map('intval', $DB->get_fieldset_select(config_manager::TABLE, 'cmid', '1 = 1 ORDER BY cmid'));
        $this->assertSame([0, 6], $left);
    }

    /**
     * The three requirement kinds, met and missing, and unknown question variables.
     *
     * @return void
     */
    public function test_requirement_kinds(): void {
        $share = ['type' => dependency_resolver::TYPE_SHARE, 'package' => 'vect'];
        $contrib = ['type' => dependency_resolver::TYPE_CONTRIB, 'package' => 'vectorcalculus.mac'];
        $core = ['type' => dependency_resolver::TYPE_CORE, 'package' => 'stackmaxima'];

        $met = dependency_resolver::check_requirement($share, 'load("vect");');
        $this->assertTrue($met['satisfied']);
        $this->assertSame('load("vect");', $met['instruction']);
        $this->assertFalse(dependency_resolver::check_requirement($share, 'a: 1;')['satisfied']);

        $this->assertTrue(dependency_resolver::check_requirement(
            $contrib,
            'stack_include_contrib("vectorcalculus.mac");'
        )['satisfied']);
        $missing = dependency_resolver::check_requirement($contrib, '');
        $this->assertFalse($missing['satisfied']);
        $this->assertSame('stack_include_contrib("vectorcalculus.mac");', $missing['instruction']);

        $this->assertTrue(dependency_resolver::check_requirement($core, null)['satisfied']);
        foreach ([$share, $contrib] as $requirement) {
            $unknown = dependency_resolver::check_requirement($requirement, null);
            $this->assertFalse($unknown['satisfied']);
            $this->assertSame(dependency_resolver::UNKNOWN, $unknown['status']);
        }
    }
}
