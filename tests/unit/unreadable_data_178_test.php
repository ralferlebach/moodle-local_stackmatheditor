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

use local_stackmatheditor\output\editor_injector;
use local_stackmatheditor\output\freetext_tiny;
use local_stackmatheditor\output\rendered_hints;

/**
 * Tests: what the plugin does when the data it asks for cannot be read (#178).
 *
 * Every lookup answers "nothing here", never "everything": no question, no permission, no link. The
 * page boundaries leave the quiz page as it is without the editor. What points at a defect - SQL the
 * database refuses is one - is reported to developers (quiz_helper::caught()).
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\quiz_helper
 * @covers     \local_stackmatheditor\hook_callbacks
 * @covers     \local_stackmatheditor\output\editor_injector
 * @covers     \local_stackmatheditor\output\rendered_hints
 * @covers     \local_stackmatheditor\stack_inputs
 */
final class unreadable_data_178_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var \stdClass Quiz with one STACK question. */
    private \stdClass $quiz;

    /** @var int The question. */
    private int $questionid;

    protected function setUp(): void {
        global $CFG;
        parent::setUp();
        $this->resetAfterTest();
        $this->use_real_cas();
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $this->course = $generator->create_course();
        $this->quiz = $generator->create_module('quiz', ['course' => $this->course->id]);
        $questions = $generator->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($this->course->id)->id]);
        $this->questionid = (int) $questions->create_question('stack', 'test3', ['category' => $category->id])->id;
        quiz_add_quiz_question($this->questionid, $this->quiz, 0, 1);
        \mod_quiz\quiz_settings::create($this->quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
    }

    /**
     * Call something while the database refuses every read.
     *
     * @param callable $call What to call.
     * @param \Throwable|null $error What the database throws; refused SQL when null.
     * @return mixed Its answer.
     */
    private function without_database(callable $call, ?\Throwable $error = null) {
        global $DB;
        $real = $DB;
        $error ??= new \dml_read_exception('refused');
        $DB = $this->getMockBuilder(\moodle_database::class)->disableOriginalConstructor()->getMock();
        $reads = [
            'get_record', 'get_records', 'get_records_sql', 'get_records_select', 'get_record_sql', 'get_field_sql',
            'record_exists',
        ];
        foreach ($reads as $method) {
            $DB->method($method)->willThrowException($error);
        }
        try {
            return $call();
        } finally {
            $DB = $real;
        }
    }

    /**
     * Refused SQL: every lookup answers "nothing", and developers hear of it.
     *
     * @return void
     */
    public function test_refused_reads_answer_nothing(): void {
        $cmid = (int) $this->quiz->cmid;
        $quizid = (int) $this->quiz->id;
        $qbeid = (int) config_manager::resolve_qbeid($this->questionid);
        $this->assertNotSame([], quiz_helper::load_quiz_qbeids($quizid));
        $lookups = [
            'questions of a quiz' => [[], fn() => quiz_helper::load_quiz_stack_questions($quizid)],
            'entries of a quiz' => [[], fn() => quiz_helper::load_quiz_qbeids($quizid)],
            'may an entry be configured' => [false, fn() => quiz_helper::quiz_uses_entry($quizid, $qbeid)],
            'slots of an attempt' => [
                ['slotmap' => [], 'qbeids' => [], 'qbeidmap' => []],
                fn() => quiz_helper::load_attempt_stack_slots(17, [1]),
            ],
            'may somebody configure' => [false, fn() => quiz_helper::can_configure($cmid)],
        ];
        foreach ($lookups as $name => [$nothing, $call]) {
            \cache_helper::purge_all();
            $this->assertSame($nothing, $this->without_database($call), $name);
            $this->assertDebuggingCalled(null, null, $name);
        }
        // A record that is gone is no defect: the same answer, and nobody is alarmed.
        $gone = new \dml_missing_record_exception('course_modules');
        $this->assertFalse($this->without_database(fn() => quiz_helper::can_configure($cmid), $gone));
        $this->assertDebuggingNotCalled();
        // With the database back everything is there again.
        \cache_helper::purge_all();
        $this->assertCount(1, quiz_helper::load_quiz_stack_questions($quizid));
        $this->assertTrue(quiz_helper::can_configure($cmid));
    }

    /**
     * The page hooks: the attempt page is built without the editor and without the links.
     *
     * @return void
     */
    public function test_the_page_is_built_without_the_editor(): void {
        global $PAGE;
        set_config('enabled', 1, 'local_stackmatheditor');
        [$course, $cm] = get_course_and_cm_from_cmid($this->quiz->cmid);
        $page = function (string $url, array $params) use ($course, $cm): void {
            global $PAGE;
            $PAGE = new \moodle_page();
            $PAGE->set_url(new \moodle_url($url, $params));
            $PAGE->set_cm($cm, $course);
        };
        $hook = new \core\hook\output\before_footer_html_generation($PAGE->get_renderer('core'));
        $footer = fn() => hook_callbacks::before_footer($hook);
        // Everything the hook needs before the injection is in the page already.
        $page('/mod/quiz/attempt.php', ['attempt' => 5, 'cmid' => $cm->id]);
        $this->assertSame('mod-quiz-attempt', $PAGE->pagetype);
        // The settings are cached on every site; the hook gets past its gates.
        get_config('local_stackmatheditor');
        $this->without_database($footer);
        $messages = array_column($this->getDebuggingMessages(), 'message');
        $this->resetDebugging();
        $this->assertNotSame([], $messages);
        $this->assertStringNotContainsString('sme-runtime', $PAGE->requires->get_end_code());

        // The edit page with its link: the same, and with the database back the link is there.
        $page('/mod/quiz/edit.php', ['cmid' => $cm->id]);
        $this->without_database($footer);
        $this->resetDebugging();
        $this->assertStringNotContainsString('sme-configure-data', $PAGE->requires->get_end_code());
        $page('/mod/quiz/edit.php', ['cmid' => $cm->id]);
        \cache_helper::purge_all();
        $footer();
        $this->assertStringContainsString('sme-configure-data', $PAGE->requires->get_end_code());
    }

    /**
     * A preview of a question whose category is gone: no configuration, no error page.
     *
     * @return void
     */
    public function test_preview_of_a_question_without_a_category(): void {
        global $DB;
        $read = new \ReflectionMethod(editor_injector::class, 'resolve_preview_configs');
        $read->setAccessible(true);
        $_GET['id'] = $this->questionid;
        try {
            $this->assertCount(1, $read->invoke(null, 0));
            $versions = $DB->get_records('question_versions', ['questionid' => $this->questionid]);
            $DB->delete_records('question_versions', ['questionid' => $this->questionid]);
            \question_bank::notify_question_edited($this->questionid);
            $this->assertSame([], $read->invoke(null, 0));
            $this->resetDebugging();
            $DB->insert_records('question_versions', $versions);
            $_GET['id'] = 99999999;
            $this->assertSame([], $read->invoke(null, 0));
        } finally {
            unset($_GET['id']);
        }
    }

    /**
     * The syntax hint of an input: only the rendered text of the very question counts.
     *
     * @return void
     */
    public function test_rendered_hint(): void {
        global $DB;
        $read = function (string $hint, string $name = 'ans1', ?int $question = null) use ($DB): ?string {
            $DB->set_field('qtype_stack_inputs', 'syntaxhint', $hint, ['questionid' => $this->questionid, 'name' => 'ans1']);
            // STACK compiles a question once and keeps the result with it.
            $DB->set_field('qtype_stack_options', 'compiledcache', '{}', ['questionid' => $this->questionid]);
            \question_bank::notify_question_edited($this->questionid);
            $student = $this->getDataGenerator()->create_and_enrol($this->course, 'student');
            $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')->create_attempt($this->quiz->id, $student->id);
            return (new rendered_hints((int) $attempt->uniqueid))->syntax_hint(1, $question ?? $this->questionid, $name);
        };
        $this->assertSame('a = b', $read(' a = b '));
        $this->assertNull($read('   '), 'an empty hint');
        $this->assertNull($read('{@v@} = 1x', 'ans1', $this->questionid + 1), 'another question');
        $this->assertNull($read('a = b', 'nothere'), 'no such input');
        $this->assertNull((new rendered_hints(987654))->syntax_hint(1, $this->questionid, 'ans1'), 'no such usage');
        $this->assertNull((new rendered_hints(null))->syntax_hint(1, $this->questionid, 'ans1'), 'no usage at all');
        $this->assertDebuggingNotCalled();
    }

    /**
     * An input STACK's own factory refuses: no claim about its subscripts.
     *
     * @return void
     */
    public function test_an_input_type_stack_does_not_know(): void {
        $this->assertFalse(stack_inputs::consolidates_subscripts('nosuchtype', 'ans1', 'consolidatesubscripts'));
        $this->assertTrue(stack_inputs::consolidates_subscripts('algebraic', 'ans1', 'consolidatesubscripts'));
        $this->assertFalse(stack_inputs::consolidates_subscripts('algebraic', 'ans1', ' '));
    }

    /**
     * No TinyMCE on the site, or another editor chosen: no options for the formatted free text.
     *
     * @return void
     */
    public function test_no_tinymce(): void {
        $context = \context_course::instance($this->course->id);
        $this->assertNull(freetext_tiny::unavailable_reason());
        set_user_preference('htmleditor', 'textarea');
        $this->assertSame('preference', freetext_tiny::unavailable_reason());
        $this->assertNull(freetext_tiny::editor_options($context));
        unset_user_preference('htmleditor');
        set_config('texteditors', 'textarea');
        $this->assertSame('notiny', freetext_tiny::unavailable_reason());
        $this->assertNull(freetext_tiny::editor_options($context));
    }
}
