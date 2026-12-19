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
     * The return URL of the edit link is what the question editor accepts: a path starting with
     * "/" (#149: the configuration page's absolute URL made question.php throw
     * "returnurl must be a local URL starting with '/'").
     *
     * @return void
     */
    public function test_edit_url_returnurl_is_a_local_path(): void {
        global $CFG;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($course->id)->id]);
        $id = (int) $questions->create_question('stack', 'test3', ['category' => $category->id])->id;
        $page = '/local/stackmatheditor/configure.php?cmid=5&qbeid=7&returnurl='
            . rawurlencode($CFG->wwwroot . '/mod/quiz/attempt.php?attempt=6261&cmid=5&page=19');

        // The configuration page's own absolute URL: its path on this site.
        $url = stack_inputs::get_edit_url($id, (int) $course->id, $CFG->wwwroot . $page);
        $this->assertSame($page, $url->get_param('returnurl'));
        $this->assertSame($page, stack_inputs::local_return_url($CFG->wwwroot . $page));
        // A path stays as it is.
        $this->assertSame('/mod/quiz/edit.php?cmid=1', stack_inputs::local_return_url('/mod/quiz/edit.php?cmid=1'));
        // Another site, a protocol-relative or backslash URL, a bare word or nothing: no return URL.
        $foreign = ['https://attacker.example/x', '//attacker.example/x', '/\\attacker.example/x', 'mod/quiz/view.php', '', '   '];
        foreach ($foreign as $url) {
            $this->assertNull(stack_inputs::local_return_url($url), $url);
            $this->assertNull(stack_inputs::get_edit_url($id, (int) $course->id, $url)->get_param('returnurl'), $url);
        }
        // A site whose address only starts like this one is another site.
        $this->assertNull(stack_inputs::local_return_url($CFG->wwwroot . '.attacker.example/x'));
    }

    /**
     * #149 on Moodle 5.0+: question.php requires the cmid of the question's bank. A question in a
     * module's bank is linked with that cmid (also on 4.5, which takes it), one in a course
     * category (4.5) with the course.
     *
     * @return void
     */
    public function test_edit_url_names_the_question_bank(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_module::instance($quiz->cmid)->id]);
        $id = (int) $questions->create_question('stack', 'test3', ['category' => $category->id])->id;

        $this->assertSame((int) $quiz->cmid, stack_inputs::question_bank_cmid($id));
        $url = stack_inputs::get_edit_url($id, (int) $course->id);
        $this->assertSame((string) $quiz->cmid, (string) $url->get_param('cmid'));
        $this->assertNull($url->get_param('courseid'));
        $this->assertSame(0, stack_inputs::question_bank_cmid(999999));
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
