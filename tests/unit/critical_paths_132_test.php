<?php
// This file is part of Moodle - http://moodle.org/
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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace local_stackmatheditor;

use local_stackmatheditor\external\get_config;
use local_stackmatheditor\form\configure_form;

/**
 * Critical paths the coverage report of build 2026121505 showed uncovered (#132 AK04, re-audit).
 *
 * - The student switch of a question follows its quiz: a quiz that does not allow it is what the
 *   question inherits, so the same value submitted on the question form stores nothing, and the
 *   other value is stored as the question's own (positive and negative).
 * - A field the form did not submit (an older form, a disabled field) keeps the stored value of
 *   that level instead of dropping it: chooser size and free-text editor.
 * - The web service get_config returns exactly what it declares (core_external's own check), for a
 *   user who may see the quiz, and refuses one who may not.
 * - Saving a configuration for a question without a question bank entry is refused; a question id
 *   resolves to its entry.
 * - A restore of a quiz without configuration rows leaves nothing behind.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\configure_controller
 * @covers     \local_stackmatheditor\external\get_config
 * @covers     \local_stackmatheditor\config_manager
 * @covers     \restore_local_stackmatheditor_plugin
 */
final class critical_paths_132_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var \stdClass Quiz. */
    private \stdClass $quiz;

    /** @var int Question id. */
    private int $questionid;

    /** @var int Its question bank entry. */
    private int $qbeid;

    /** @var \stdClass Editing teacher. */
    private \stdClass $teacher;

    /**
     * A course with a quiz holding one STACK question, and its editing teacher.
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
        $generator = $this->getDataGenerator();
        $this->course = $generator->create_course();
        $this->quiz = $generator->create_module('quiz', ['course' => $this->course->id]);
        $category = $generator->get_plugin_generator('core_question')
            ->create_question_category(['contextid' => \context_course::instance($this->course->id)->id]);
        $question = $generator->get_plugin_generator('core_question')
            ->create_question('stack', 'test3', ['category' => $category->id]);
        quiz_add_quiz_question($question->id, $this->quiz, 0, 1);
        $this->questionid = (int) $question->id;
        $this->qbeid = (int) config_manager::resolve_qbeid($this->questionid);
        $this->teacher = $generator->create_user();
        $generator->enrol_user($this->teacher->id, $this->course->id, 'editingteacher');
        $this->setUser($this->teacher);
    }

    /**
     * Submit a configuration form (Moodle's own mock); the redirect after saving ends the request.
     *
     * @param array $data Submitted values.
     * @param int $qbeid Question bank entry (question form) or 0 (quiz form).
     * @return void
     */
    private function submit(array $data, int $qbeid): void {
        global $PAGE;
        configure_form::mock_submit($data);
        $PAGE = new \moodle_page();
        ob_start();
        try {
            configure_controller::handle((int) $this->quiz->cmid, 0, $qbeid, '');
            $this->fail('a saved form redirects');
        } catch (\moodle_exception $e) {
            $this->assertStringContainsString('Unsupported redirect detected', $e->getMessage());
        } finally {
            ob_end_clean();
            $_POST = [];
        }
    }

    /**
     * The input methods of a question: the same as its quiz's stores nothing, fewer is the question's
     * own, and what the quiz took away is not in the form and cannot be given back (1.5).
     *
     * @return void
     */
    public function test_question_methods_follow_the_quiz(): void {
        $cmid = (int) $this->quiz->cmid;
        set_config('enabled', 3, 'local_stackmatheditor');
        set_config('allowedmethods', 'none,softkeyboard,flick', 'local_stackmatheditor');
        // The site allows three methods; this quiz takes "without the editor" away.
        config_manager::save_quiz_default($cmid, ['_inputMethods' => ['softkeyboard', 'flick']]);
        $form = ['enabled' => 1, 'groups' => ['basic_operators'], 'maxdimension' => '', 'freetexteditor' => ''];
        $allowed = fn(): array => input_methods::resolve(config_manager::get_config($cmid, $this->qbeid))['allowed'];

        // The question submits what the quiz says: nothing of its own is stored, it follows the quiz.
        $this->submit($form + ['inputmethod_softkeyboard' => 1, 'inputmethod_flick' => 1], $this->qbeid);
        $this->assertArrayNotHasKey('_inputMethods', config_manager::get_own_config($cmid, $this->qbeid));
        $this->assertSame(['softkeyboard', 'flick'], $allowed());

        // One less: stored as its own. A method the form did not offer is ignored.
        $this->submit(
            $form + ['inputmethod_softkeyboard' => 0, 'inputmethod_flick' => 1, 'inputmethod_none' => 1,
                'defaultmethod' => 'flick'],
            $this->qbeid
        );
        $own = config_manager::get_own_config($cmid, $this->qbeid);
        $this->assertSame(['flick'], $own['_inputMethods']);
        $this->assertSame('flick', $own['_defaultMethod']);
        $this->assertSame(['flick'], $allowed());

        // The quiz withdraws Flick: nothing is left, and the student has the STACK input.
        config_manager::save_quiz_default($cmid, ['_inputMethods' => ['softkeyboard']]);
        $this->assertSame(['none'], $allowed());
        // Saving the question now does not forget its wish for the day Flick comes back.
        $this->submit($form + ['inputmethod_softkeyboard' => 1], $this->qbeid);
        $this->assertSame(['softkeyboard', 'flick'], config_manager::get_own_config($cmid, $this->qbeid)['_inputMethods']);
        $this->assertSame(['softkeyboard'], $allowed());
    }

    /**
     * A field the form did not submit keeps the level's stored value; a submitted empty value
     * inherits.
     *
     * @return void
     */
    public function test_absent_fields_keep_the_stored_value(): void {
        $cmid = (int) $this->quiz->cmid;
        config_manager::save_config($cmid, $this->qbeid, ['_maxStructuredDimension' => 7,
            '_freetextEditor' => definitions::FREETEXT_EDITOR_TEXT]);
        $this->submit(['enabled' => 1, 'groups' => ['basic_operators']], $this->qbeid);
        $own = config_manager::get_own_config($cmid, $this->qbeid);
        $this->assertSame(7, (int) $own['_maxStructuredDimension']);
        $this->assertSame(definitions::FREETEXT_EDITOR_TEXT, $own['_freetextEditor']);

        $this->submit(
            ['enabled' => 1, 'groups' => ['basic_operators'], 'maxdimension' => '', 'freetexteditor' => ''],
            $this->qbeid
        );
        $own = config_manager::get_own_config($cmid, $this->qbeid);
        $this->assertArrayNotHasKey('_maxStructuredDimension', $own);
        $this->assertArrayNotHasKey('_freetextEditor', $own);
    }

    /**
     * get_config returns what it declares, for a user of the quiz; a user outside it is refused.
     *
     * @return void
     */
    public function test_get_config_return_contract(): void {
        $cmid = (int) $this->quiz->cmid;
        config_manager::save_config($cmid, $this->qbeid, ['basic_operators' => true, '_enabled' => true]);
        $student = $this->getDataGenerator()->create_and_enrol($this->course, 'student');
        $this->setUser($student);
        // A student is told about the questions of their own attempt (#168).
        $this->assertSame([], get_config::execute($cmid, [$this->questionid]));
        \mod_quiz\quiz_settings::create($this->quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
        $this->getDataGenerator()->get_plugin_generator('mod_quiz')->create_attempt($this->quiz->id, $student->id);
        $result = get_config::execute($cmid, [$this->questionid]);
        $clean = \core_external\external_api::clean_returnvalue(get_config::execute_returns(), $result);
        $this->assertCount(1, $clean);
        $this->assertSame($this->questionid, (int) $clean[0]['questionid']);
        $this->assertTrue(json_decode($clean[0]['config'], true)['basic_operators']);

        // A value outside the declared structure is refused by the same check.
        $this->expectException(\invalid_response_exception::class);
        \core_external\external_api::clean_returnvalue(get_config::execute_returns(), [['questionid' => 'x', 'config' => []]]);
    }

    /**
     * A user who is not in the course gets no configuration.
     *
     * @return void
     */
    public function test_get_config_refuses_an_outsider(): void {
        $this->setUser($this->getDataGenerator()->create_user());
        $this->expectException(\require_login_exception::class);
        get_config::execute((int) $this->quiz->cmid, [$this->questionid]);
    }

    /**
     * Saving for a question without a bank entry is refused; a question id resolves to its entry.
     *
     * @return void
     */
    public function test_scope_of_a_save(): void {
        $this->assertSame($this->qbeid, config_manager::ensure_qbeid(0, $this->questionid));
        $this->assertNull(config_manager::ensure_qbeid(0, 0));
        config_manager::save_config((int) $this->quiz->cmid, 0, ['basic_operators' => true], $this->questionid);
        $this->assertTrue(config_manager::get_own_config((int) $this->quiz->cmid, $this->qbeid)['basic_operators']);

        $this->expectException(\moodle_exception::class);
        $this->expectExceptionMessage(get_string('cannotresolveqbeid', 'local_stackmatheditor'));
        config_manager::save_config((int) $this->quiz->cmid, 0, ['basic_operators' => true], 987654);
    }

    /**
     * A quiz without configuration rows, duplicated: no rows for the copy.
     *
     * @return void
     */
    public function test_restore_without_configuration(): void {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/course/lib.php');
        $this->setAdminUser();
        $this->assertSame(0, $DB->count_records(config_manager::TABLE));
        $actions = \core_courseformat\formatactions::cm($this->course);
        if (method_exists($actions, 'duplicate')) {
            $newcm = $actions->duplicate((int) $this->quiz->cmid);
        } else {
            $newcm = duplicate_module($this->course, get_fast_modinfo($this->course)->get_cm($this->quiz->cmid));
        }
        $this->assertNotEquals((int) $this->quiz->cmid, (int) $newcm->id);
        $this->assertSame(0, $DB->count_records(config_manager::TABLE));
    }
}
