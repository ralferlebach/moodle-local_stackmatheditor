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

/**
 * The runtime data the editor gets on each kind of page (#132 AK03): attempt pages of a quiz,
 * the adaptive quiz's view page, the question preview.
 *
 * editor_injector::inject() writes one JSON object (sme-runtime) into the page; the tests read it
 * back and check what each page type contributes: the slots of the attempt shown, the question of
 * the preview, the adaptive quiz's own defaults and its running attempt - and nothing for a
 * request that names a question or attempt the user may not see.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\output\editor_injector
 */
final class editor_injector_132_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var \stdClass Question category of the course. */
    private \stdClass $category;

    /** @var \stdClass STACK question. */
    private \stdClass $question;

    /**
     * A course with a STACK question; the editor on for the site.
     *
     * @return void
     */
    protected function setUp(): void {
        global $CFG;
        parent::setUp();
        $this->resetAfterTest();
        $this->use_real_cas();
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        $this->setAdminUser();
        $this->course = $this->getDataGenerator()->create_course();
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $this->category = $questions->create_question_category(
            ['contextid' => \context_course::instance($this->course->id)->id]
        );
        $this->question = $questions->create_question('stack', 'test3', ['category' => $this->category->id]);
        set_config('enabled', 1, 'local_stackmatheditor');
    }

    /**
     * Inject for a page and return the runtime object the page would carry.
     *
     * @param string $pagetype Page type.
     * @param int $cmid Course module, or 0.
     * @param array $get Request parameters.
     * @return array The decoded sme-runtime object.
     */
    private function runtime(string $pagetype, int $cmid, array $get = []): array {
        global $PAGE, $SCRIPT;
        $PAGE = new \moodle_page();
        if ($cmid > 0) {
            [$course, $cm] = get_course_and_cm_from_cmid($cmid);
            $PAGE->set_cm($cm, $course);
        } else {
            $PAGE->set_context(\context_system::instance());
        }
        // The attempt page as the quiz sets it up (#168): the attempt is in the page URL.
        $adaptive = $pagetype === adaptivequiz_view::PAGE_TYPE;
        $PAGE->set_url(isset($get['attempt']) ? '/mod/quiz/attempt.php' : ($adaptive ? '/mod/adaptivequiz/view.php' : '/'), $get);
        $PAGE->set_pagetype($pagetype);
        $saved = $_GET;
        $savedscript = $SCRIPT;
        $_GET = $get;
        $SCRIPT = $adaptive ? '/mod/adaptivequiz/attempt.php' : $SCRIPT;
        try {
            editor_injector::inject($cmid);
        } finally {
            $_GET = $saved;
            $SCRIPT = $savedscript;
        }
        $js = $PAGE->requires->get_end_code();
        $this->assertSame(1, preg_match('/el\.id = "sme-runtime"; el\.textContent = ("(?:[^"\\\\]|\\\\.)*");/', $js, $m));
        return json_decode(json_decode($m[1]), true);
    }

    /**
     * The preview shows one question in slot 1; an unknown question id gives no slot.
     *
     * @return void
     */
    public function test_question_preview(): void {
        $runtime = $this->runtime('question-preview', 0, ['id' => $this->question->id]);
        $this->assertSame([1], array_map('intval', array_keys($runtime['slotEnabled'])));
        $this->assertSame([], (array) $this->runtime('question-preview', 0, ['id' => 987654])['slotEnabled']);
        $this->assertSame([], (array) $this->runtime('question-preview', 0)['slotEnabled']);
        // A user who may not use the question gets no slot for it.
        $this->setUser($this->getDataGenerator()->create_user());
        $this->assertSame([], (array) $this->runtime('question-preview', 0, ['id' => $this->question->id])['slotEnabled']);
    }

    /**
     * A quiz attempt: the levels decide per slot; a question-level value wins over the quiz's.
     *
     * @return void
     */
    public function test_quiz_attempt_levels(): void {
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $this->course->id]);
        quiz_add_quiz_question($this->question->id, $quiz, 0, 1);
        \mod_quiz\quiz_settings::create($quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
        $user = $this->getDataGenerator()->create_and_enrol($this->course, 'student');
        // The generator starts the attempt as the current user; the page is that user's (#168).
        $this->setUser($user);
        $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')->create_attempt($quiz->id, $user->id);
        $qbeid = (int) config_manager::resolve_qbeid((int) $this->question->id);

        set_config('enabled', 2, 'local_stackmatheditor');
        config_manager::save_quiz_default((int) $quiz->cmid, ['_enabled' => true, '_inputMethods' => ['softkeyboard'],
            '_variables' => ['first' => ['t', 'Kosten'], 'second' => ['phi']],
            '_maxStructuredDimension' => 4, '_freetextEditor' => definitions::FREETEXT_EDITOR_TEXT]);
        $runtime = $this->runtime('mod-quiz-attempt', (int) $quiz->cmid, ['attempt' => $attempt->id]);
        $this->assertTrue($runtime['slotEnabled'][1]);
        // The quiz allows the toolbar only; the site's own choice applies where no slot says anything (1.5).
        $this->assertSame(['allowed' => ['softkeyboard'], 'start' => 'softkeyboard'], $runtime['slotInputMethods'][1]);
        $this->assertSame(['none', 'softkeyboard'], $runtime['defaultInputMethods']['allowed']);
        $this->assertSame(['softkeyboard'], array_keys($runtime['inputMethods']));
        $this->assertSame('smeinput_softkeyboard/method', $runtime['inputMethods']['softkeyboard']['module']);
        $this->assertSame(['first' => ['t', 'Kosten'], 'second' => ['phi']], $runtime['slotVariables'][1]);
        $this->assertSame(4, $runtime['slotMaxDimension'][1]);
        $this->assertSame(definitions::FREETEXT_EDITOR_TEXT, $runtime['slotFreetextEditor'][1]);
        $this->assertSame((int) $attempt->uniqueid, (int) $runtime['subscriptsUsage']);

        config_manager::save_config((int) $quiz->cmid, $qbeid, ['_enabled' => false]);
        $runtime = $this->runtime('mod-quiz-attempt', (int) $quiz->cmid, ['attempt' => $attempt->id]);
        $this->assertFalse($runtime['slotEnabled'][1]);
        $this->assertSame(['none'], $runtime['slotInputMethods'][1]['allowed'], 'no editor, no method');

        // Mode 0 switches every slot off, whatever the levels say.
        set_config('enabled', 0, 'local_stackmatheditor');
        config_manager::save_config((int) $quiz->cmid, $qbeid, ['_enabled' => true]);
        $runtime = $this->runtime('mod-quiz-attempt', (int) $quiz->cmid, ['attempt' => $attempt->id]);
        $this->assertFalse($runtime['slotEnabled'][1]);
    }

    /**
     * The adaptive quiz: its quiz-level defaults are the page's defaults; the running attempt's
     * questions are the slots; without an attempt there are none.
     *
     * @return void
     */
    public function test_adaptive_quiz(): void {
        global $CFG, $DB, $USER;
        if (!file_exists($CFG->dirroot . '/mod/adaptivequiz/version.php')) {
            if (getenv('SME_REQUIRE_ADAPTIVEQUIZ') === '1') {
                $this->fail('SME_REQUIRE_ADAPTIVEQUIZ=1, but mod_adaptivequiz is not installed');
            }
            $this->markTestSkipped('mod_adaptivequiz is not installed on this site');
        }
        $adaptive = $this->getDataGenerator()->create_module(
            'adaptivequiz',
            ['course' => $this->course->id, 'questionpool' => [(int) $this->category->id]]
        );
        $cmid = (int) $adaptive->cmid;

        // No quiz default: the site's defaults; no running attempt: no slots.
        $runtime = $this->runtime('mod-adaptivequiz-view', $cmid, ['cmid' => $cmid]);
        $this->assertEquals(config_manager::get_instance_defaults(), $runtime['instanceDefaults']);
        $this->assertSame([], (array) $runtime['slotEnabled']);
        $this->assertNull($runtime['subscriptsUsage']);

        // The adaptive quiz's own defaults.
        config_manager::save_quiz_default($cmid, ['basic_operators' => false, 'trigonometry' => true]);
        $runtime = $this->runtime('mod-adaptivequiz-view', $cmid, ['cmid' => $cmid]);
        $this->assertFalse($runtime['instanceDefaults']['basic_operators']);
        $this->assertTrue($runtime['instanceDefaults']['trigonometry']);

        // A running attempt: its question usage and the question in its slot.
        $quba = \question_engine::make_questions_usage_by_activity('mod_adaptivequiz', \context_module::instance($cmid));
        $quba->set_preferred_behaviour('deferredfeedback');
        $quba->add_question(\question_bank::load_question($this->question->id));
        $quba->start_all_questions();
        \question_engine::save_questions_usage_by_activity($quba);
        $record = ['instance' => $adaptive->id, 'userid' => $USER->id, 'uniqueid' => $quba->get_id(),
            'attemptstate' => 'inprogress', 'timecreated' => time(), 'timemodified' => time()];
        $columns = $DB->get_columns('adaptivequiz_attempt');
        foreach ($columns as $name => $column) {
            if (!array_key_exists($name, $record) && $name !== 'id' && $column->not_null && !$column->has_default) {
                $record[$name] = $column->meta_type === 'C' || $column->meta_type === 'X' ? '' : 0;
            }
        }
        $DB->insert_record('adaptivequiz_attempt', (object) $record);
        $runtime = $this->runtime('mod-adaptivequiz-view', $cmid, ['cmid' => $cmid]);
        $this->assertSame((int) $quba->get_id(), (int) $runtime['subscriptsUsage']);
        // No per-slot configuration on an adaptive quiz: the page's defaults apply to every slot.
        $this->assertSame([], (array) $runtime['slotEnabled']);

        // Another user's attempt is not this user's page.
        $this->setUser($this->getDataGenerator()->create_user());
        $runtime = $this->runtime('mod-adaptivequiz-view', $cmid, ['cmid' => $cmid]);
        $this->assertNull($runtime['subscriptsUsage']);
    }
}
