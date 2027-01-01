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

use local_stackmatheditor\external\get_config;

/**
 * What db/services.php says about the web services is what they do (#133, #182).
 *
 * Moodle shows the declared capabilities to whoever sets up a service and enforces none of them.
 * The checks are in the functions; external_get_config_test, attempt_access_152_test and
 * adaptivequiz_view_test go through them role by role.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\external\get_config
 */
final class services_test extends \advanced_testcase {
    /**
     * Both services read, need a login and say which capabilities every call needs.
     *
     * @return void
     */
    public function test_the_declarations(): void {
        $functions = [];
        require(__DIR__ . '/../../db/services.php');
        $expected = ['local_stackmatheditor_get_config' => 'mod/quiz:view', 'local_stackmatheditor_get_subscripts' => ''];
        $this->assertSame(array_keys($expected), array_keys($functions));
        foreach ($functions as $name => $function) {
            $this->assertSame('read', $function['type'], $name);
            $this->assertTrue($function['ajax'], $name);
            $this->assertTrue($function['loginrequired'], $name);
            $this->assertSame($expected[$name], $function['capabilities'], $name);
            // What Moodle registered: the same.
            $this->assertSame($expected[$name], (string) \core_external\external_api::external_function_info($name)->capabilities);
        }
    }

    /**
     * The declared capability is the one the function asks for.
     *
     * @return void
     */
    public function test_get_config_needs_the_declared_capability(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);
        $this->setUser($this->getDataGenerator()->create_and_enrol($course, 'student'));
        $this->assertSame([], get_config::execute((int) $quiz->cmid, []));

        $context = \context_module::instance($quiz->cmid);
        $student = $DB->get_field('role', 'id', ['shortname' => 'student'], MUST_EXIST);
        assign_capability('mod/quiz:view', CAP_PROHIBIT, $student, $context->id, true);
        try {
            get_config::execute((int) $quiz->cmid, []);
            $this->fail('mod/quiz:view is required');
        } catch (\moodle_exception $e) {
            $this->assertStringContainsString(get_string('quiz:view', 'quiz'), $e->getMessage());
        }
    }
}
