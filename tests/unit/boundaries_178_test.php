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
use local_stackmatheditor\external\get_subscripts;
use local_stackmatheditor\output\configure_injector;
use local_stackmatheditor\output\configure_page;
use local_stackmatheditor\output\editor_injector;

/**
 * Tests: requests and pages at the edge of what the plugin answers for (#178).
 *
 * Pages that are not what their type says, activities and contexts that are gone, rights that end
 * while something is open, and the upgrade steps on a site that needs only some of them.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\attempt_view
 * @covers     \local_stackmatheditor\quiz_helper
 * @covers     \local_stackmatheditor\hook_callbacks
 * @covers     \local_stackmatheditor\external\get_subscripts
 * @covers     \local_stackmatheditor\output\configure_injector
 * @covers     \local_stackmatheditor\output\editor_injector
 */
final class boundaries_178_test extends \advanced_testcase {
    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var \stdClass Quiz. */
    private \stdClass $quiz;

    /** @var int STACK question of the quiz. */
    private int $questionid;

    /** @var \stdClass Student. */
    private \stdClass $student;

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
        $this->student = $generator->create_and_enrol($this->course, 'student');
        set_config('enabled', 1, 'local_stackmatheditor');
    }

    /**
     * An adaptive quiz over the question's category.
     *
     * @return \stdClass Instance with its cmid.
     */
    private function adaptivequiz(): \stdClass {
        global $CFG, $DB;
        if (!file_exists($CFG->dirroot . '/mod/adaptivequiz/version.php')) {
            if (getenv('SME_REQUIRE_ADAPTIVEQUIZ') === '1') {
                $this->fail('SME_REQUIRE_ADAPTIVEQUIZ=1, but mod_adaptivequiz is not installed');
            }
            $this->markTestSkipped('mod_adaptivequiz is not installed on this site');
        }
        $category = $DB->get_field('question_bank_entries', 'questioncategoryid', [
            'id' => config_manager::resolve_qbeid($this->questionid),
        ]);
        $instance = $this->getDataGenerator()->create_module(
            'adaptivequiz',
            ['course' => $this->course->id, 'questionpool' => [(int) $category]]
        );
        if ($DB->get_manager()->table_exists('adaptivequiz_qbank')) {
            // From 2.6 on the module links whole question banks.
            $this->getDataGenerator()->get_plugin_generator('mod_adaptivequiz')->create_link_with_question_bank([
                'adaptivequizid' => $instance->id,
                'qbankcontextid' => (int) $DB->get_field('question_categories', 'contextid', ['id' => $category]),
            ]);
        }
        return $instance;
    }

    /**
     * A page of an activity.
     *
     * @param int $cmid Course module; 0 for a page without one.
     * @param \moodle_url|null $url Its URL; null for a page that has none yet.
     * @param string|null $pagetype Its type, when it is not the one of the URL.
     * @return \moodle_page
     */
    private function page(int $cmid, ?\moodle_url $url, ?string $pagetype = null): \moodle_page {
        global $PAGE;
        $PAGE = new \moodle_page();
        if ($url) {
            $PAGE->set_url($url);
        }
        if ($cmid) {
            [$course, $cm] = get_course_and_cm_from_cmid($cmid);
            $PAGE->set_cm($cm, $course);
        } else {
            $PAGE->set_context(\context_system::instance());
        }
        if ($pagetype !== null) {
            $PAGE->set_pagetype($pagetype);
        }
        return $PAGE;
    }

    /**
     * Pages that carry the type of an attempt page and are none.
     *
     * @return void
     */
    public function test_pages_that_are_no_attempt_page(): void {
        $none = ['attemptid' => 0, 'slots' => []];
        $cmid = (int) $this->quiz->cmid;
        $attempturl = new \moodle_url('/mod/quiz/attempt.php', ['cmid' => $cmid]);
        $cases = [
            'another page' => [new \moodle_url('/mod/quiz/view.php', ['id' => $cmid]), 'mod-quiz-view'],
            'no URL yet' => [null, 'mod-quiz-attempt'],
            'the URL of another script' => [new \moodle_url('/mod/quiz/view.php', ['attempt' => 1]), 'mod-quiz-attempt'],
            'no attempt in the URL' => [$attempturl, 'mod-quiz-attempt'],
            'a negative attempt' => [new \moodle_url($attempturl, ['attempt' => -3]), 'mod-quiz-attempt'],
            'an attempt that does not exist' => [new \moodle_url($attempturl, ['attempt' => 99999999]), 'mod-quiz-attempt'],
        ];
        foreach ($cases as $name => [$url, $pagetype]) {
            $this->assertSame($none, attempt_view::page_slots($this->page($cmid, $url, $pagetype), $cmid), $name);
        }
        $this->assertDebuggingNotCalled();
    }

    /**
     * Rights that end while an attempt exists: nothing is told about it any more.
     *
     * @return void
     */
    public function test_rights_that_end(): void {
        global $DB;
        $generator = $this->getDataGenerator();
        $this->setUser($this->student);
        $attempt = $generator->get_plugin_generator('mod_quiz')->create_attempt($this->quiz->id, $this->student->id);
        $view = \mod_quiz\quiz_attempt::create($attempt->id);
        if (method_exists($view, 'process_grade_submission')) {
            $view->process_submit(time(), false);
            $view->process_grade_submission(time());
        } else {
            $view->process_finish(time(), false);
        }
        // Not "immediately after the attempt": that needs the right to attempt, later the one to review.
        $DB->set_field('quiz_attempts', 'timefinish', time() - HOURSECS, ['id' => $attempt->id]);
        $ask = fn(): array => array_column(get_subscripts::execute((int) $attempt->uniqueid, [1]), 'slot');
        $this->assertSame([1], $ask());
        $context = \context_module::instance($this->quiz->cmid);
        $role = (int) $DB->get_field('role', 'id', ['shortname' => 'student']);
        foreach (['mod/quiz:reviewmyattempts', 'mod/quiz:view'] as $capability) {
            assign_capability($capability, CAP_PROHIBIT, $role, $context->id, true);
            accesslib_clear_all_caches_for_unit_testing();
            $this->assertSame([], $ask(), $capability);
            unassign_capability($capability, $role, $context->id);
            accesslib_clear_all_caches_for_unit_testing();
            $this->assertSame([1], $ask(), $capability);
        }
        $this->assertDebuggingNotCalled();
    }

    /**
     * An adaptive quiz: no attempt running, an attempt of an instance that is gone, the start page.
     *
     * @return void
     */
    public function test_adaptive_quiz_without_an_attempt(): void {
        global $DB;
        $adaptive = $this->adaptivequiz();
        $cmid = (int) $adaptive->cmid;
        $rendered = new \ReflectionMethod(editor_injector::class, 'resolve_rendered_questions');
        $rendered->setAccessible(true);
        $url = new \moodle_url('/mod/adaptivequiz/view.php', ['cmid' => $cmid]);
        $this->page($cmid, $url, 'mod-adaptivequiz-view');
        $this->assertSame([], $rendered->invoke(null, $cmid)['slots']);
        $this->assertSame([], $rendered->invoke(null, 99999999)['slots'], 'no such course module');
        $this->assertSame([], $rendered->invoke(null, 0)['slots']);

        // The start page has the type of the attempt page, and "id" instead of "cmid".
        $is = new \ReflectionMethod(hook_callbacks::class, 'is_editor_page');
        $is->setAccessible(true);
        try {
            $_GET = ['id' => $cmid];
            $this->assertFalse($is->invoke(null));
            $_GET = ['cmid' => $cmid];
            $this->assertTrue($is->invoke(null));
        } finally {
            $_GET = [];
        }

        // An attempt whose instance is gone, and one of a user without the module's capability.
        $usage = \question_engine::make_questions_usage_by_activity('mod_adaptivequiz', \context_module::instance($cmid));
        $usage->set_preferred_behaviour('deferredfeedback');
        $usage->add_question(\question_bank::load_question($this->questionid));
        $usage->start_all_questions();
        \question_engine::save_questions_usage_by_activity($usage);
        $columns = $DB->get_columns('adaptivequiz_attempt');
        $record = (object) ['instance' => $adaptive->id, 'userid' => $this->student->id, 'uniqueid' => $usage->get_id(),
            'attemptstate' => 'inprogress', 'timecreated' => 1, 'timemodified' => 1];
        foreach ($columns as $name => $column) {
            if ($column->not_null && !$column->has_default && $name !== 'id' && !isset($record->$name)) {
                $record->$name = 0;
            }
        }
        $id = $DB->insert_record('adaptivequiz_attempt', $record);
        $ask = fn(): array => array_column(get_subscripts::execute((int) $usage->get_id(), [1]), 'slot');
        $this->assertSame([1], $ask(), 'the administrator may see reports');
        $this->setUser($this->student);
        $this->assertSame([1], $ask(), 'the running attempt of the student');
        $DB->set_field('adaptivequiz_attempt', 'attemptstate', 'complete', ['id' => $id]);
        $this->assertSame([], $ask(), 'there is no review');
        $DB->set_field('adaptivequiz_attempt', 'instance', 99999999, ['id' => $id]);
        $this->assertSame([], $ask(), 'the activity is gone');
    }

    /**
     * Links and names when the activity, the question or its context is not there.
     *
     * @return void
     */
    public function test_links_without_an_activity(): void {
        global $PAGE;
        $this->page(0, new \moodle_url('/mod/quiz/edit.php'), 'mod-quiz-edit');
        configure_injector::inject(99999999);
        $this->assertStringNotContainsString('sme-configure-data', $PAGE->requires->get_end_code());
        $this->assertSame(0, quiz_helper::get_quiz_instance_id(99999999));
        $this->assertFalse(quiz_helper::adaptivequiz_has_stack_questions(0));

        $system = \context_system::instance();
        $gone = (object) ['contextid' => 99999999];
        $this->assertSame($system, configure_page::question_context($gone, $system));
        $this->assertSame($system, configure_page::question_context((object) [], $system));
    }

    /**
     * A bank entry whose versions are gone is not configurable, and says no more than a missing one.
     *
     * @return void
     */
    public function test_an_entry_without_a_version(): void {
        global $DB;
        $qbeid = (int) config_manager::resolve_qbeid($this->questionid);
        $this->assertSame($this->questionid, (int) quiz_helper::require_configurable_question($this->quiz->id, $qbeid, 0)->id);
        $DB->delete_records('question_versions', ['questionbankentryid' => $qbeid]);
        foreach ([$qbeid, 99999999] as $entry) {
            try {
                quiz_helper::require_configurable_question($this->quiz->id, $entry, 0);
                $this->fail('not refused');
            } catch (\moodle_exception $e) {
                $this->assertSame('cannotresolveqbeid', $e->errorcode);
            }
        }
        $this->assertSame([], quiz_helper::load_quiz_stack_questions((int) $this->quiz->id));
    }

    /**
     * An attempt whose question lost its entry: the slot is there, with the settings of its quiz.
     *
     * @return void
     */
    public function test_an_attempt_at_a_question_without_an_entry(): void {
        global $DB;
        config_manager::save_quiz_default((int) $this->quiz->cmid, ['_maxStructuredDimension' => 4]);
        $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')->create_attempt($this->quiz->id, $this->student->id);
        $DB->delete_records('question_versions', ['questionid' => $this->questionid]);
        $slots = quiz_helper::load_attempt_stack_slots((int) $attempt->id, [1], (int) $this->quiz->id);
        $this->assertSame([1 => $this->questionid], $slots['slotmap']);
        $this->assertSame([], $slots['qbeids']);
        $this->assertSame(4, config_manager::get_config((int) $this->quiz->cmid, 0, $this->questionid)['_maxStructuredDimension']);
    }

    /**
     * No ids asked about, by a teacher and by a student.
     *
     * @return void
     */
    public function test_nothing_asked(): void {
        foreach ([null, $this->student] as $user) {
            if ($user) {
                $this->setUser($user);
            }
            $this->assertSame([], get_config::execute((int) $this->quiz->cmid, []));
            $this->assertSame([], get_config::execute((int) $this->quiz->cmid, [0, -1]));
        }
        $this->assertSame([], get_subscripts::execute(99999999, [1]));
        $this->assertSame([], get_subscripts::execute(99999999, []));
    }

    /**
     * A failing lookup while the settings navigation is built costs the link, not the page.
     *
     * @return void
     */
    public function test_navigation_boundary(): void {
        global $DB;
        $adaptive = $this->adaptivequiz();
        $page = $this->page((int) $adaptive->cmid, new \moodle_url('/mod/adaptivequiz/view.php', ['id' => $adaptive->cmid]));
        $nav = new \settings_navigation($page);
        $node = $nav->add('Module', null, \navigation_node::TYPE_SETTING, null, 'modulesettings');
        $context = \context_module::instance($adaptive->cmid);
        // The settings are cached on every site.
        get_config('local_stackmatheditor');
        $real = $DB;
        $DB = $this->getMockBuilder(\moodle_database::class)->disableOriginalConstructor()->getMock();
        $DB->method('get_manager')->willThrowException(new \dml_read_exception('refused'));
        try {
            local_stackmatheditor_extend_settings_navigation($nav, $context);
        } finally {
            $DB = $real;
        }
        $this->assertDebuggingCalled();
        $this->assertCount(0, $node->children);
        local_stackmatheditor_extend_settings_navigation($nav, $context);
        $this->assertCount(1, $node->children);
    }

    /**
     * The upgrade steps where only a part is left to do: a table that is half way, and one that is done.
     *
     * @return void
     */
    public function test_upgrade_of_a_partly_upgraded_table(): void {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/local/stackmatheditor/db/upgrade.php');
        require_once($CFG->libdir . '/upgradelib.php');
        $dbman = $DB->get_manager();
        $table = new \xmldb_table(config_manager::TABLE);
        $unique = new \xmldb_index('cmid_qbeid_uix', XMLDB_INDEX_UNIQUE, ['cmid', 'questionbankentryid']);
        $field = new \xmldb_field('questionbankentryid', XMLDB_TYPE_INTEGER, '10', null, null, null, null, 'cmid');
        $done = function () use ($DB, $dbman, $table, $unique): bool {
            return $dbman->index_exists($table, $unique)
                && $DB->get_columns(config_manager::TABLE, false)['questionbankentryid']->not_null;
        };
        try {
            // The index is unique already and the column still takes NULL: a step that was interrupted.
            $dbman->drop_index($table, $unique);
            $dbman->change_field_notnull($table, $field);
            $dbman->change_field_default($table, $field);
            $dbman->add_index($table, $unique);
            $this->assertFalse($done());
            set_config('version', 2026100800, 'local_stackmatheditor');
            $this->assertTrue(xmldb_local_stackmatheditor_upgrade(2026100800));
            $this->assertTrue($done());
            // Every step once more, on an empty table that needs none of them.
            foreach ([2026100700, 2026100800, 2026100801, 2026122200] as $from) {
                set_config('version', $from, 'local_stackmatheditor');
                $this->assertTrue(xmldb_local_stackmatheditor_upgrade($from));
                $this->assertTrue($done(), "from {$from}");
            }
        } finally {
            if (!$done()) {
                $DB->delete_records(config_manager::TABLE);
                set_config('version', 2026100800, 'local_stackmatheditor');
                xmldb_local_stackmatheditor_upgrade(2026100800);
            }
        }
    }
}
