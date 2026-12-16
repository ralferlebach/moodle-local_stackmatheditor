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
 * The site's default groups in their three stored forms, and stored rows that cannot be read
 * (#132 AK03).
 *
 * A site that saved the settings page stores the groups as one list; a site from before that
 * change has one setting per group; a site that never saved gets the groups' own defaults.
 * A row whose stored configuration is empty or no JSON object is read as no configuration of
 * its own, not as an error, and the level above applies.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\config_manager
 */
final class config_manager_132_test extends \advanced_testcase {
    /**
     * The three forms of the site defaults.
     *
     * @return void
     */
    public function test_instance_defaults_in_each_stored_form(): void {
        $this->resetAfterTest();
        $groups = array_keys(definitions::get_element_groups());

        // Never saved: the groups' own defaults.
        unset_config('default_groups', 'local_stackmatheditor');
        $this->assertSame(definitions::get_default_enabled(), config_manager::get_instance_defaults());

        // The list form: exactly the listed groups, spaces ignored.
        set_config('default_groups', ' basic_operators , trigonometry', 'local_stackmatheditor');
        $defaults = config_manager::get_instance_defaults();
        $this->assertSame($groups, array_keys($defaults));
        $this->assertTrue($defaults['basic_operators']);
        $this->assertTrue($defaults['trigonometry']);
        $this->assertSame(2, count(array_filter($defaults)));

        // The old form, one setting per group: those settings, the rest at the group's default.
        unset_config('default_groups', 'local_stackmatheditor');
        set_config('default_trigonometry', '0', 'local_stackmatheditor');
        set_config('default_logic', '1', 'local_stackmatheditor');
        $defaults = config_manager::get_instance_defaults();
        $this->assertFalse($defaults['trigonometry']);
        $this->assertTrue($defaults['logic']);
        $groupdefaults = definitions::get_element_groups();
        $this->assertSame($groupdefaults['basic_operators']['default_enabled'], $defaults['basic_operators']);
    }

    /**
     * Rows whose stored configuration cannot be read count as no configuration of their own.
     *
     * @return void
     */
    public function test_unreadable_rows_inherit(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);
        $column = config_manager::get_config_column_public();
        $read = function (string $stored) use ($DB, $quiz, $column): array {
            $DB->delete_records(config_manager::TABLE);
            $DB->insert_record(config_manager::TABLE, (object) ['cmid' => $quiz->cmid, 'questionbankentryid' => 0,
                $column => $stored, 'usermodified' => 2, 'timecreated' => 1, 'timemodified' => 1]);
            return [config_manager::get_quiz_default((int) $quiz->cmid), config_manager::get_config((int) $quiz->cmid, 0, 0)];
        };
        // A row that stores nothing of its own: the reference.
        $empty = $read('{}');
        $this->assertNotNull($empty[0]);
        foreach (['', '"a string"', '{broken', 'null', '42'] as $stored) {
            $this->assertEquals($empty, $read($stored), var_export($stored, true));
        }
        // A readable row is read.
        [$default] = $read('{"trigonometry":false,"_enabled":true}');
        $this->assertFalse($default['trigonometry']);
        $this->assertTrue($default['_enabled']);
    }

    /**
     * Question ids without entries, zero and duplicates map to nothing extra.
     *
     * @return void
     */
    public function test_resolve_qbeids_edges(): void {
        $this->resetAfterTest();
        $this->assertSame([], config_manager::resolve_qbeids([]));
        $this->assertSame([], config_manager::resolve_qbeids([0, -1, '']));
        $this->assertSame([], config_manager::resolve_qbeids([987654]));
        $this->assertNull(config_manager::ensure_qbeid(0, 0));
        $this->assertSame(7, config_manager::ensure_qbeid(7, 0));
    }
}
