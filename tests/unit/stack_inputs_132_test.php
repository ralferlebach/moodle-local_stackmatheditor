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
 * STACK's input semantics as the configuration page reads them, at the edges (#132 AK03).
 *
 * consolidatesubscripts is read through STACK's own input factory - an option STACK cannot read
 * makes no claim; allowed words of a question without inputs are none; the edit link exists only
 * for a user who may edit the question, and carries the return URL only when there is one.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\stack_inputs
 */
final class stack_inputs_132_test extends \advanced_testcase {
    /**
     * consolidatesubscripts: on and off as STACK reads the options; options STACK refuses are no.
     *
     * @return void
     */
    public function test_consolidates_subscripts(): void {
        $this->assertTrue(stack_inputs::consolidates_subscripts('algebraic', 'ans1', 'consolidatesubscripts'));
        $this->assertFalse(stack_inputs::consolidates_subscripts('algebraic', 'ans1', ''));
        $this->assertFalse(stack_inputs::consolidates_subscripts('algebraic', 'ans1', '   '));
        $this->assertFalse(stack_inputs::consolidates_subscripts('algebraic', 'ans1', 'simp'));
        // An option STACK does not know, or a type it cannot build: no claim, and no crash.
        $this->assertFalse(stack_inputs::consolidates_subscripts('algebraic', 'ans1', 'nosuchoption'));
        $this->assertFalse(stack_inputs::consolidates_subscripts('nosuchtype', 'ans1', 'consolidatesubscripts'));
    }

    /**
     * Allowed words: none without a question; per input as STACK stores them, trimmed.
     *
     * @return void
     */
    public function test_allowwords(): void {
        global $DB;
        $this->resetAfterTest();
        $this->assertSame([], stack_inputs::get_allowwords(0));
        $this->assertSame([], stack_inputs::get_allowwords(987654));
        $this->setAdminUser();
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questions->create_question_category();
        $question = $questions->create_question('stack', 'test3', ['category' => $category->id]);
        $DB->set_field('qtype_stack_inputs', 'allowwords', ' sin , ,cos', ['questionid' => $question->id]);
        foreach (stack_inputs::get_allowwords((int) $question->id) as $words) {
            $this->assertSame(['sin', 'cos'], $words);
        }
    }

    /**
     * The edit link: only for a user who may edit the question; the return URL only when given.
     *
     * @return void
     */
    public function test_edit_url(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($course->id)->id]);
        $question = $questions->create_question('stack', 'test3', ['category' => $category->id]);

        $url = stack_inputs::get_edit_url((int) $question->id, (int) $course->id);
        $this->assertSame('/question/bank/editquestion/question.php', $url->get_path(false) === '' ? '' :
            substr($url->get_path(false), -strlen('/question/bank/editquestion/question.php')));
        $this->assertNull($url->get_param('returnurl'));
        $this->assertSame(
            '/mod/quiz/edit.php?cmid=1',
            stack_inputs::get_edit_url((int) $question->id, (int) $course->id, '/mod/quiz/edit.php?cmid=1')
            ->get_param('returnurl')
        );

        $this->setUser($this->getDataGenerator()->create_user());
        $this->assertNull(stack_inputs::get_edit_url((int) $question->id, (int) $course->id));
        $this->assertNull(stack_inputs::get_edit_url(0, (int) $course->id));
    }

    /**
     * The subscript label says off, on with all spellings alike, or on for single characters.
     *
     * @return void
     */
    public function test_subscripts_label(): void {
        $this->assertSame(
            get_string('stacksubscripts_off', 'local_stackmatheditor'),
            stack_inputs::get_subscripts_label(['consolidate' => false, 'insertstars' => 0])
        );
        $this->assertSame(
            get_string('stacksubscripts_on', 'local_stackmatheditor'),
            stack_inputs::get_subscripts_label(['consolidate' => true, 'insertstars' => 0])
        );
        $this->assertSame(
            get_string('stacksubscripts_on_singlechar', 'local_stackmatheditor'),
            stack_inputs::get_subscripts_label(['consolidate' => true, 'insertstars' => 2])
        );
    }
}
