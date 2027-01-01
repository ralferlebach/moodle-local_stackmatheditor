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

use local_stackmatheditor\external\get_subscripts;

/**
 * The subscripts service at its edges (#132 AK03): a slot without STACK input, an attempt whose
 * module is gone, slot numbers that are no slots.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\external\get_subscripts
 */
final class get_subscripts_132_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /**
     * A student's attempt at a quiz with a STACK question (slot 1) and a true/false question (2).
     *
     * @return array [quiz, attempt, student]
     */
    private function attempt(): array {
        global $CFG;
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($course->id)->id]);
        quiz_add_quiz_question($questions->create_question('stack', 'test3', ['category' => $category->id])->id, $quiz, 0, 1);
        quiz_add_quiz_question($questions->create_question('truefalse', null, ['category' => $category->id])->id, $quiz, 0, 1);
        \mod_quiz\quiz_settings::create($quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
        $student = $this->getDataGenerator()->create_user();
        $this->getDataGenerator()->enrol_user($student->id, $course->id, 'student');
        // The attempt is the student's own: the generator starts it as the current user.
        $this->setUser($student);
        $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')->create_attempt($quiz->id, $student->id);
        $this->assertSame((int) $student->id, (int) $attempt->userid);
        return [$quiz, $attempt, $student];
    }

    /**
     * A slot whose question has no STACK input is answered with no inputs; numbers that are no
     * slots of the usage are left out.
     *
     * @return void
     */
    public function test_slots_without_stack_inputs(): void {
        $this->resetAfterTest();
        $this->use_real_cas();
        [, $attempt] = $this->attempt();
        $result = get_subscripts::execute((int) $attempt->uniqueid, [1, 2, 9, 0, -3]);
        $this->assertSame([1, 2], array_column($result, 'slot'));
        $this->assertNotEmpty($result[0]['inputs']);
        $this->assertSame([], $result[1]['inputs']);
    }

    /**
     * An attempt whose quiz module was deleted answers for nobody.
     *
     * @return void
     */
    public function test_attempt_of_a_deleted_module(): void {
        global $DB;
        $this->resetAfterTest();
        $this->use_real_cas();
        [$quiz, $attempt] = $this->attempt();
        // While the module exists, the owner is answered.
        $this->assertNotSame([], get_subscripts::execute((int) $attempt->uniqueid, [1]));
        $DB->delete_records('course_modules', ['id' => $quiz->cmid]);
        $this->assertSame([], get_subscripts::execute((int) $attempt->uniqueid, [1]));
    }
}
