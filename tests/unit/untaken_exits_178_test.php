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
use local_stackmatheditor\form\configure_form;
use local_stackmatheditor\output\editor_injector;
use local_stackmatheditor\output\freetext_tiny;
use local_stackmatheditor\output\rendered_hints;

/**
 * Tests: ways through the plugin that no other test takes (#178).
 *
 * Found by the raw branch figures of tools/coverage_report.php: tables another version of a module has
 * or lacks, a page without an address, a preview that fails, a level that says nothing - and that a
 * defect which is none of the expected exceptions is passed on and not turned into "nothing here".
 * Each case checks what the user or the caller gets.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\quiz_helper
 * @covers     \local_stackmatheditor\stack_inputs
 * @covers     \local_stackmatheditor\dependency_resolver
 * @covers     \local_stackmatheditor\config_manager
 * @covers     \local_stackmatheditor\configure_controller
 * @covers     \local_stackmatheditor\hook_callbacks
 * @covers     \local_stackmatheditor\external\get_subscripts
 * @covers     \local_stackmatheditor\form\configure_form
 * @covers     \local_stackmatheditor\output\editor_injector
 * @covers     \local_stackmatheditor\output\rendered_hints
 */
final class untaken_exits_178_test extends \advanced_testcase {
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
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        require_once($CFG->dirroot . '/local/stackmatheditor/lib.php');
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $this->course = $generator->create_course();
        $this->quiz = $generator->create_module('quiz', ['course' => $this->course->id]);
        $questions = $generator->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($this->course->id)->id]);
        $this->questionid = (int) $questions->create_question('stack', 'test3', ['category' => $category->id])->id;
        quiz_add_quiz_question($this->questionid, $this->quiz, 0, 1);
        \mod_quiz\quiz_settings::create($this->quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
        set_config('enabled', 1, 'local_stackmatheditor');
    }

    /**
     * Call something with a database that has only some tables.
     *
     * @param callable $call What to call.
     * @param string[] $tables The tables that exist.
     * @param array $answers Method of the database => its answer.
     * @param \Throwable|null $error Thrown by every read that has no answer.
     * @return array{0: mixed, 1: string[]} The answer, and the SQL that was asked with record_exists_sql().
     */
    private function with_tables(callable $call, array $tables, array $answers = [], ?\Throwable $error = null): array {
        global $DB;
        $real = $DB;
        $asked = [];
        $manager = $this->getMockBuilder(\database_manager::class)->disableOriginalConstructor()->getMock();
        $manager->method('table_exists')->willReturnCallback(fn($table) => in_array($table, $tables, true));
        $DB = $this->getMockBuilder(\moodle_database::class)->disableOriginalConstructor()->getMock();
        $DB->method('get_manager')->willReturn($manager);
        $DB->method('record_exists_sql')->willReturnCallback(function ($sql) use (&$asked) {
            $asked[] = $sql;
            return true;
        });
        foreach ($answers as $method => $answer) {
            $DB->method($method)->willReturn($answer);
        }
        if ($error) {
            $reads = ['get_record', 'get_records', 'get_records_sql', 'get_records_select', 'get_record_sql', 'get_field_sql',
                'get_recordset_sql'];
            foreach ($reads as $method) {
                $DB->method($method)->willThrowException($error);
            }
        }
        try {
            return [$call(), $asked];
        } finally {
            $DB = $real;
        }
    }

    /**
     * Call a private static method.
     *
     * @param string $class Class.
     * @param string $method Method.
     * @param mixed ...$args Arguments.
     * @return mixed Its answer.
     */
    private function call(string $class, string $method, ...$args) {
        $reflection = new \ReflectionMethod($class, $method);
        $reflection->setAccessible(true);
        return $reflection->invokeArgs(null, $args);
    }

    /**
     * A page object whose address or theme cannot be written out.
     *
     * @param \moodle_url|null $url Its address.
     * @return \moodle_page
     */
    private function broken_page(?\moodle_url $url = null): \moodle_page {
        return new class ($url) extends \moodle_page {
            /**
             * A page.
             *
             * @param \moodle_url|null $broken Its address.
             */
            public function __construct(
                /** @var \moodle_url|null Its address. */
                private ?\moodle_url $broken
            ) {
            }

            /**
             * It has one.
             *
             * @return bool
             */
            public function has_set_url() {
                return true;
            }

            /**
             * The address given.
             *
             * @return \moodle_url
             */
            protected function magic_get_url() {
                return $this->broken;
            }

            /**
             * A context.
             *
             * @return \context
             */
            protected function magic_get_context() {
                return \context_system::instance();
            }

            /**
             * No theme.
             *
             * @return never
             */
            protected function magic_get_theme() {
                throw new \coding_exception('no theme');
            }
        };
    }

    /**
     * The pool of an adaptive quiz is read from the tables the installed version has.
     *
     * @return void
     */
    public function test_the_pool_follows_the_tables_of_the_module(): void {
        $has = fn() => quiz_helper::adaptivequiz_has_stack_questions(7);
        $belongs = fn() => quiz_helper::question_belongs_to_cm(3, 5);
        $module = ['get_field_sql' => 'adaptivequiz', 'get_record_sql' => (object) ['id' => 3, 'instance' => 7,
            'modname' => 'adaptivequiz']];
        $cases = [
            'up to 2.5: single categories' => [['adaptivequiz_question'], ['{adaptivequiz_question}'], ['{adaptivequiz_qbank}']],
            'whole question banks only' => [['adaptivequiz_qbank'], ['{adaptivequiz_qbank}'], ['{adaptivequiz_question}']],
            'from 2.6: both' => [['adaptivequiz_question', 'adaptivequiz_qbank'], ['{adaptivequiz_question}',
                'UNION', '{adaptivequiz_qbank}'], []],
        ];
        foreach ($cases as $name => [$tables, $in, $notin]) {
            foreach ([[$has, []], [$belongs, $module]] as [$call, $answers]) {
                [$answer, $asked] = $this->with_tables($call, $tables, $answers);
                $this->assertTrue($answer, $name);
                $this->assertCount(1, $asked, $name);
                foreach ($in as $text) {
                    $this->assertStringContainsString($text, $asked[0], $name);
                }
                foreach ($notin as $text) {
                    $this->assertStringNotContainsString($text, $asked[0], $name);
                }
            }
        }
        // Neither table: no pool, and nothing is asked.
        $this->assertSame([false, []], $this->with_tables($has, []));
        $this->assertSame([false, []], $this->with_tables($belongs, [], $module));
    }

    /**
     * Tables of STACK or the adaptive quiz that are not there: nothing is known, nothing is asked.
     *
     * @return void
     */
    public function test_missing_tables(): void {
        \cache_helper::purge_all();
        $this->assertSame([], $this->with_tables(fn() => stack_inputs::get_insertstars($this->questionid), [])[0]);
        $this->assertNull($this->with_tables(fn() => dependency_resolver::get_question_variables($this->questionid), [])[0]);
        // A usage of no quiz on a site without mod_adaptivequiz.
        $allowed = fn() => $this->call(get_subscripts::class, 'allowed_slots', 12);
        $this->assertSame([], $this->with_tables($allowed, [], ['get_record' => false])[0]);
        $this->assertDebuggingNotCalled();
    }

    /**
     * A requirement of a kind nobody knows is neither satisfied nor missing.
     *
     * @return void
     */
    public function test_an_unknown_kind_of_requirement(): void {
        $status = dependency_resolver::check_requirement(['type' => 'plugin', 'package' => 'x'], 'load("x");');
        $this->assertSame(dependency_resolver::UNKNOWN, $status['status']);
        $this->assertFalse($status['satisfied']);
        $this->assertSame('', $status['instruction']);
    }

    /**
     * No activity: the site's level alone decides.
     *
     * @return void
     */
    public function test_without_an_activity_the_site_decides(): void {
        $qbeid = (int) config_manager::resolve_qbeid($this->questionid);
        config_manager::save_config((int) $this->quiz->cmid, $qbeid, ['_maxStructuredDimension' => 4]);
        $configs = config_manager::get_configs(0, [$qbeid]);
        $this->assertSame([$qbeid], array_keys($configs));
        $this->assertArrayNotHasKey('_maxStructuredDimension', $configs[$qbeid]);
        $this->assertSame(['none', 'softkeyboard'], input_methods::resolve($configs[$qbeid])['allowed']);
        set_config('allowedmethods', 'softkeyboard', 'local_stackmatheditor');
        $this->assertSame(['softkeyboard'], input_methods::resolve($configs[$qbeid])['allowed']);
    }

    /**
     * A page address that cannot be written out, or is empty: back to the activity.
     *
     * @return void
     */
    public function test_a_page_without_an_address(): void {
        global $PAGE;
        $cmid = (int) $this->quiz->cmid;
        $fallback = quiz_helper::get_fallback_return_url($cmid);
        $url = $this->getMockBuilder(\moodle_url::class)->disableOriginalConstructor()->getMock();
        $url->method('out')->willReturnOnConsecutiveCalls(
            '',
            $this->throwException(new \coding_exception('no address')),
            'https://example.invalid/x'
        );
        $PAGE = $this->broken_page($url);
        $this->assertSame($fallback, quiz_helper::get_return_url($cmid));
        $this->assertDebuggingNotCalled();
        $this->assertSame($fallback, quiz_helper::get_return_url($cmid));
        $this->resetDebugging();
        $this->assertSame('https://example.invalid/x', quiz_helper::get_return_url($cmid));

        // No course module on the page, and none of this number: no quiz.
        $PAGE = new \moodle_page();
        $this->assertSame(0, quiz_helper::get_quiz_instance_id(99999999));
        $this->assertSame((int) $this->quiz->id, quiz_helper::get_quiz_instance_id($cmid));
    }

    /**
     * The settings link without a page address, and on the configuration page opened without a target.
     *
     * @return void
     */
    public function test_the_settings_link_without_a_target(): void {
        global $PAGE;
        $cmid = (int) $this->quiz->cmid;
        [$course, $cm] = get_course_and_cm_from_cmid($cmid);
        foreach ([null, new \moodle_url('/local/stackmatheditor/configure.php', ['cmid' => $cmid])] as $url) {
            $PAGE = new \moodle_page();
            $PAGE->set_cm($cm, $course);
            // The navigation itself needs an address; the page has it only afterwards.
            $PAGE->set_url($url ?? '/');
            $nav = new \settings_navigation($PAGE);
            $node = $nav->add('Module', null, \navigation_node::TYPE_SETTING, null, 'modulesettings');
            if ($url === null) {
                $PAGE = new \moodle_page();
                $PAGE->set_cm($cm, $course);
            }
            local_stackmatheditor_extend_settings_navigation($nav, \context_module::instance($cmid));
            $this->assertSame(
                quiz_helper::get_fallback_return_url($cmid),
                $node->get('stackmatheditor_configure')->action->get_param('returnurl')
            );
        }
        $this->resetDebugging();
    }

    /**
     * A question whose category is gone has no edit link, and nobody sees an error.
     *
     * @return void
     */
    public function test_no_edit_link_without_a_category(): void {
        global $DB;
        $this->assertNotNull(stack_inputs::get_edit_url($this->questionid, (int) $this->course->id));
        $DB->delete_records('question_versions', ['questionid' => $this->questionid]);
        \question_bank::notify_question_edited($this->questionid);
        $this->assertNull(stack_inputs::get_edit_url($this->questionid, (int) $this->course->id));
        $this->resetDebugging();
    }

    /**
     * Rendered syntax hints: a usage or a question that cannot be read is no hint; a defect in the code
     * is not taken for one.
     *
     * @return void
     */
    public function test_rendered_hints_that_cannot_be_read(): void {
        $hint = fn() => (new rendered_hints(5))->syntax_hint(1, $this->questionid, 'ans1');
        [$answer] = $this->with_tables($hint, [], ['record_exists' => true], new \dml_read_exception('refused'));
        $this->assertNull($answer);
        $this->assertDebuggingCalled();

        \question_bank::load_question($this->questionid);
        $input = $this->getMockBuilder(\stack_input::class)->disableOriginalConstructor()->getMock();
        $input->method('get_parameter')->willReturnOnConsecutiveCalls(
            null,
            ' a = b ',
            $this->throwException(new \stack_exception('no such parameter')),
            $this->throwException(new \LogicException('a defect'))
        );
        $usage = $this->getMockBuilder(\question_usage_by_activity::class)->disableOriginalConstructor()->getMock();
        $usage->method('get_slots')->willReturn([1]);
        $question = $this->getMockBuilder(\qtype_stack_question::class)->disableOriginalConstructor()->getMock();
        $question->id = $this->questionid;
        $question->inputs = ['ans1' => $input];
        $usage->method('get_question')->willReturn($question);
        $hints = new rendered_hints(1);
        $loaded = new \ReflectionProperty($hints, 'usage');
        $loaded->setAccessible(true);
        $loaded->setValue($hints, $usage);
        $this->assertNull($hints->syntax_hint(1, $this->questionid, 'ans1'), 'STACK has no hint');
        $this->assertSame('a = b', $hints->syntax_hint(1, $this->questionid, 'ans1'));
        $this->assertNull($hints->syntax_hint(1, $this->questionid, 'ans1'), 'STACK refuses');
        $this->resetDebugging();
        $this->expectException(\LogicException::class);
        $hints->syntax_hint(1, $this->questionid, 'ans1');
    }

    /**
     * What is no exception of Moodle is a defect: a lookup passes it on, it does not answer "nothing".
     *
     * @return void
     */
    public function test_a_defect_is_not_an_empty_answer(): void {
        $cmid = (int) $this->quiz->cmid;
        $defect = new \Error('a defect');
        $lookups = [
            'questions of a quiz' => fn() => quiz_helper::load_quiz_stack_questions((int) $this->quiz->id),
            'entries of a quiz' => fn() => quiz_helper::load_quiz_qbeids((int) $this->quiz->id),
            'slots of an attempt' => fn() => quiz_helper::load_attempt_stack_slots(17, [1]),
            'may somebody configure' => fn() => quiz_helper::can_configure($cmid),
            'an attempt' => fn() => $this->call(attempt_view::class, 'load', 17),
        ];
        foreach ($lookups as $name => $call) {
            \cache_helper::purge_all();
            try {
                $this->with_tables($call, [], [], $defect);
                $this->fail("$name: answered");
            } catch (\Error $e) {
                $this->assertSame($defect, $e, $name);
            }
        }
        $this->resetDebugging();
        \cache_helper::purge_all();
        // The page hook is the last stop: the quiz's edit page is built, the link is missing.
        global $PAGE;
        [$course, $cm] = get_course_and_cm_from_cmid($cmid);
        $PAGE = new \moodle_page();
        $PAGE->set_url('/mod/quiz/edit.php', ['cmid' => $cmid]);
        $PAGE->set_cm($cm, $course);
        $hook = new \core\hook\output\before_footer_html_generation($PAGE->get_renderer('core'));
        get_config('local_stackmatheditor');
        $this->with_tables(fn() => hook_callbacks::before_footer($hook), [], [], $defect);
        $messages = implode(' ', array_column($this->getDebuggingMessages(), 'message'));
        $this->resetDebugging();
        $this->assertStringContainsString('configure injection', $messages);
        $this->assertStringNotContainsString('sme-configure-data', $PAGE->requires->get_end_code());
    }

    /**
     * The formatted free text cannot be set up: the page keeps the editor with the plain field.
     *
     * @return void
     */
    public function test_the_formatted_editor_cannot_be_set_up(): void {
        global $PAGE;
        $tiny = [definitions::FREETEXT_EDITOR_FORMATTED, []];
        $PAGE->set_url('/');
        $PAGE->set_context(\context_course::instance($this->course->id));
        $this->assertNull(freetext_tiny::unavailable_reason());
        $this->assertIsArray($this->call(editor_injector::class, 'resolve_freetext_tiny', ...$tiny));
        $PAGE = $this->broken_page();
        $this->assertNull($this->call(editor_injector::class, 'resolve_freetext_tiny', ...$tiny));
        $this->resetDebugging();
    }

    /**
     * Pages and levels that say nothing to the page data.
     *
     * @return void
     */
    public function test_page_data_without_a_source(): void {
        global $DB, $PAGE;
        $PAGE->set_url('/');
        $PAGE->set_pagetype('mod-other-attempt');
        $this->assertSame(
            ['usage' => null, 'slots' => []],
            $this->call(editor_injector::class, 'resolve_rendered_questions', (int) $this->quiz->cmid)
        );
        // A group the level does not name stays unnamed; one it names is switched off.
        $missing = dependency_resolver::get_unavailable_groups($this->questionid);
        $this->assertNotSame([], $missing);
        $config = [$missing[0] => true, '_enabled' => true];
        $this->assertSame(
            [$missing[0] => 0, '_enabled' => true],
            $this->call(editor_injector::class, 'drop_unavailable_groups', $config, $this->questionid)
        );
        $this->assertSame([], $this->call(editor_injector::class, 'drop_unavailable_groups', [], $this->questionid));

        // Previewed by somebody who may use it, but without a question bank entry.
        $_GET['id'] = $this->questionid;
        try {
            $this->assertCount(1, $this->call(editor_injector::class, 'resolve_preview_configs', 0));
            $DB->set_field('question_versions', 'questionbankentryid', 0, ['questionid' => $this->questionid]);
            $this->assertSame([], $this->call(editor_injector::class, 'resolve_preview_configs', 0));
        } finally {
            unset($_GET['id']);
        }
        $this->resetDebugging();
    }

    /**
     * The data of an attempt page whose question has index rules and an input mode, and of a site that
     * takes the student switch away although the quiz grants it.
     *
     * @return void
     */
    public function test_an_attempt_with_every_kind_of_page_data(): void {
        global $DB, $PAGE;
        $cmid = (int) $this->quiz->cmid;
        $DB->set_field('qtype_stack_inputs', 'type', 'textarea', ['questionid' => $this->questionid, 'name' => 'ans2']);
        $DB->set_field('qtype_stack_inputs', 'options', 'consolidatesubscripts', ['questionid' => $this->questionid,
            'name' => 'ans1']);
        \question_bank::notify_question_edited($this->questionid);
        config_manager::save_quiz_default($cmid, ['_inputModeDefaults' => ['systems' => 'systems']]);
        $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')->create_attempt($this->quiz->id, get_admin()->id);
        [$course, $cm] = get_course_and_cm_from_cmid($cmid);
        $PAGE = new \moodle_page();
        $PAGE->set_cm($cm, $course);
        $PAGE->set_url('/mod/quiz/attempt.php', ['attempt' => $attempt->id, 'cmid' => $cmid]);
        editor_injector::inject($cmid);
        $js = $PAGE->requires->get_end_code();
        $this->assertSame(1, preg_match('/el\.id = "sme-runtime"; el\.textContent = ("(?:[^"\\\\]|\\\\.)*");/', $js, $m));
        $runtime = json_decode(json_decode($m[1]), true);
        $this->assertSame(1, $runtime['slotSubscripts'][1]['ans1']['c']);
        $this->assertSame(['ans2' => ['mode' => 'systems']], $runtime['slotInputModes'][1]);
        $this->resetDebugging();
    }

    /**
     * The form of a question: a version that is no number, an input whose levels nobody handed over, and
     * a submission without the size field.
     *
     * @return void
     */
    public function test_the_form_without_optional_data(): void {
        $this->assertSame('7', configure_form::version_label('7'));
        $this->assertSame('', configure_form::version_label(null));
        $this->assertSame('2.5', configure_form::version_label(2.5));
        $form = new configure_form('/local/stackmatheditor/configure.php', [
            'mode' => 'question',
            'modname' => 'quiz',
            'questionrecord' => (object) ['id' => 1, 'name' => 'S', 'version' => 1],
            'activity' => $this->quiz,
            'grouplabels' => definitions::get_group_labels_with_examples(),
            'previewhtml' => '',
            'returnurl' => '',
            'instancemode' => 2,
            'dependencies' => [],
            'stacksemantics' => ['inputs' => [['name' => 'ans1', 'value' => 1, 'label' => 'L', 'modes' => ['systems']]],
                'editurl' => null],
        ]);
        ob_start();
        $form->display();
        $html = ob_get_clean();
        $this->assertStringContainsString(get_string('inputmode_none', 'local_stackmatheditor'), $html);
        $this->assertStringNotContainsString('sme-inputmode-effective', $html);
        $this->assertSame([], $form->validation([], []));
        $this->assertArrayHasKey('maxdimension', $form->validation(['maxdimension' => '999'], []));
    }

    /**
     * The configuration page of a question STACK cannot load any more: the form without its preview.
     *
     * @return void
     */
    public function test_the_configuration_page_without_a_preview(): void {
        global $DB, $PAGE;
        $qbeid = (int) config_manager::resolve_qbeid($this->questionid);
        // The quiz takes the student switch away from its questions, the site grants it.
        config_manager::save_quiz_default((int) $this->quiz->cmid, ['_inputMethods' => ['softkeyboard']]);
        $serve = function () use ($qbeid): string {
            global $PAGE;
            $PAGE = new \moodle_page();
            ob_start();
            try {
                configure_controller::handle((int) $this->quiz->cmid, 0, $qbeid, '');
            } finally {
                $html = ob_get_clean();
            }
            return $html;
        };
        $this->assertStringContainsString('que stack', $serve());
        set_config('allowedmethods', 'none', 'local_stackmatheditor');
        $DB->delete_records('qtype_stack_options', ['questionid' => $this->questionid]);
        \question_bank::notify_question_edited($this->questionid);
        $html = $serve();
        $this->resetDebugging();
        $this->assertStringNotContainsString('que stack', $html);
        $this->assertStringContainsString('name="maxdimension"', $html);
    }

    /**
     * A quiz attempt of one's own that runs, and the right to attempt is gone: no slot.
     *
     * @return void
     */
    public function test_a_quiz_attempt_without_the_right_to_attempt(): void {
        global $DB;
        $student = $this->getDataGenerator()->create_and_enrol($this->course, 'student');
        $this->setUser($student);
        $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')->create_attempt($this->quiz->id, $student->id);
        $ask = function () use (&$attempt): array {
            return array_column(get_subscripts::execute((int) $attempt->uniqueid, [1]), 'slot');
        };
        $this->assertSame([1], $ask());
        $role = (int) $DB->get_field('role', 'id', ['shortname' => 'student']);
        assign_capability('mod/quiz:attempt', CAP_PROHIBIT, $role, \context_module::instance($this->quiz->cmid)->id, true);
        accesslib_clear_all_caches_for_unit_testing();
        $this->assertSame([], $ask());
        // A preview by somebody who prepares the quiz needs no right to attempt.
        $this->setAdminUser();
        $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')->create_attempt($this->quiz->id, get_admin()->id);
        $this->assertSame([1], $ask());
    }
}
