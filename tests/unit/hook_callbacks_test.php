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
 * Where the plugin puts itself into Moodle's pages (#132 AK03): the two output hooks.
 *
 * Before the body of a page that can hold STACK questions the MathJax layer is installed; in the
 * footer the editor goes onto attempt pages and the configuration links onto the pages of a quiz
 * for a user who may configure it - and nothing anywhere when the site switched the plugin off.
 * The tests build the page as Moodle would ($PAGE with course module, page type and context),
 * run the hook and read the JavaScript the page would send.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\hook_callbacks
 * @covers     \local_stackmatheditor\output\configure_injector
 * @covers     \local_stackmatheditor\output\mathjax_injector
 */
final class hook_callbacks_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var \stdClass Quiz with one STACK question. */
    private \stdClass $quiz;

    /** @var \stdClass Editing teacher. */
    private \stdClass $teacher;

    /** @var \stdClass Student. */
    private \stdClass $student;

    /** @var int Question id. */
    private int $questionid;

    /**
     * A quiz with a STACK question, a teacher and a student; the editor on for the site.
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
        $questions = $generator->get_plugin_generator('core_question');
        $this->course = $generator->create_course();
        $this->quiz = $generator->create_module('quiz', ['course' => $this->course->id]);
        $category = $questions->create_question_category(['contextid' => \context_course::instance($this->course->id)->id]);
        $question = $questions->create_question('stack', 'test3', ['category' => $category->id]);
        $this->questionid = (int) $question->id;
        quiz_add_quiz_question($question->id, $this->quiz, 0, 1);
        \mod_quiz\quiz_settings::create($this->quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
        $this->teacher = $generator->create_user();
        $this->student = $generator->create_user();
        $generator->enrol_user($this->teacher->id, $this->course->id, 'editingteacher');
        $generator->enrol_user($this->student->id, $this->course->id, 'student');
        set_config('enabled', 1, 'local_stackmatheditor');
    }

    /**
     * A fresh page of the quiz, as Moodle sets it up for a request.
     *
     * @param string $pagetype Page type.
     * @param bool $withcm Whether the page belongs to the quiz's course module.
     * @return void
     */
    private function page(string $pagetype, bool $withcm = true): void {
        global $PAGE;
        $PAGE = new \moodle_page();
        if ($withcm) {
            $cm = get_coursemodule_from_id('quiz', $this->quiz->cmid);
            $PAGE->set_cm($cm, $this->course);
            $PAGE->set_context(\context_module::instance($cm->id));
        } else {
            $PAGE->set_context(\context_course::instance($this->course->id));
        }
        // An attempt page as the quiz sets it up (#168): the attempt is in the page URL.
        if ($pagetype === 'mod-quiz-attempt' && isset($_GET['attempt'])) {
            $PAGE->set_url('/mod/quiz/attempt.php', ['attempt' => $_GET['attempt'], 'cmid' => $this->quiz->cmid]);
        } else {
            $PAGE->set_url('/mod/quiz/view.php', ['id' => $this->quiz->cmid]);
        }
        $PAGE->set_pagetype($pagetype);
    }

    /**
     * Run both hooks and return the JavaScript the page would send.
     *
     * @return string JavaScript of the page's end code.
     */
    private function hooks(): string {
        global $PAGE;
        $renderer = $PAGE->get_renderer('core');
        hook_callbacks::before_top_of_body(new \core\hook\output\before_standard_top_of_body_html_generation($renderer));
        hook_callbacks::before_footer(new \core\hook\output\before_footer_html_generation($renderer));
        return $PAGE->requires->get_end_code();
    }

    /**
     * The quiz's edit page, for a teacher: the configure links with the quiz's STACK question.
     *
     * @return void
     */
    public function test_edit_page_gets_the_configure_links_for_a_teacher(): void {
        $this->setUser($this->teacher);
        $this->page('mod-quiz-edit');
        $js = $this->hooks();
        $this->assertStringContainsString('local_stackmatheditor/configure_links', $js);
        $this->assertStringContainsString('sme-configure-data', $js);
        $this->assertStringContainsString('\\"mode\\":\\"edit\\"', $js);
        $this->assertStringContainsString('\\"questionid\\":' . $this->questionid, $js);
        // The edit page holds no STACK input: no editor, no MathJax layer.
        $this->assertStringNotContainsString('local_stackmatheditor/mathquill_init', $js);
        $this->assertStringNotContainsString('local_stackmatheditor/mathjax_shim', $js);
    }

    /**
     * A student on the same page gets no links: they may not configure the quiz.
     *
     * @return void
     */
    public function test_no_configure_links_for_a_student(): void {
        $this->setUser($this->student);
        $this->page('mod-quiz-edit');
        $this->assertStringNotContainsString('local_stackmatheditor/configure_links', $this->hooks());
    }

    /**
     * An attempt page: MathJax layer before the body, the editor in the footer with the page's
     * runtime data, and the configure links for the teacher who opened it.
     *
     * @return void
     */
    public function test_attempt_page_gets_the_editor(): void {
        $this->setUser($this->teacher);
        $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')
            ->create_attempt($this->quiz->id, $this->teacher->id);
        $_GET['attempt'] = $attempt->id;
        try {
            $this->page('mod-quiz-attempt');
            $js = $this->hooks();
        } finally {
            unset($_GET['attempt']);
        }
        $this->assertStringContainsString('local_stackmatheditor/mathjax_shim', $js);
        $this->assertStringContainsString('local_stackmatheditor/mathquill_init', $js);
        $this->assertStringContainsString('sme-runtime', $js);
        $this->assertStringContainsString('local_stackmatheditor/configure_links', $js);
        $this->assertStringContainsString('\\"mode\\":\\"attempt\\"', $js);
    }

    /**
     * An attempt page without an attempt in the request: the editor, but no configure links.
     *
     * @return void
     */
    public function test_attempt_page_without_attempt_has_no_links(): void {
        $this->setUser($this->teacher);
        $this->page('mod-quiz-attempt');
        $js = $this->hooks();
        $this->assertStringContainsString('local_stackmatheditor/mathquill_init', $js);
        $this->assertStringNotContainsString('local_stackmatheditor/configure_links', $js);
    }

    /**
     * Switched off for the site: nothing on any page.
     *
     * @return void
     */
    public function test_nothing_when_the_site_switched_the_plugin_off(): void {
        set_config('enabled', 0, 'local_stackmatheditor');
        $this->setUser($this->teacher);
        foreach (['mod-quiz-attempt', 'mod-quiz-edit'] as $pagetype) {
            $this->page($pagetype);
            $this->assertStringNotContainsString('local_stackmatheditor', $this->hooks(), $pagetype);
        }
    }

    /**
     * Pages that hold no STACK question and are no quiz page: nothing.
     *
     * @return void
     */
    public function test_nothing_on_other_pages(): void {
        $this->setUser($this->teacher);
        $this->page('course-view-topics', false);
        $this->assertStringNotContainsString('local_stackmatheditor', $this->hooks());
    }

    /**
     * A quiz page type without a course module (no cmid): no links, and no error.
     *
     * @return void
     */
    public function test_quiz_page_without_course_module(): void {
        $this->setUser($this->teacher);
        $this->page('mod-quiz-edit', false);
        $this->assertStringNotContainsString('local_stackmatheditor/configure_links', $this->hooks());
    }

    /**
     * The adaptive quiz's overview and attempt have one page type: only the script that runs an
     * attempt makes an editor page, no parameter of the request (#182).
     *
     * @return void
     */
    public function test_adaptive_quiz_needs_the_script_of_the_attempt(): void {
        global $PAGE, $SCRIPT;
        $this->setUser($this->teacher);
        $saved = $SCRIPT;
        $_GET['cmid'] = $this->quiz->cmid;
        try {
            foreach (['/mod/adaptivequiz/view.php' => false, '/mod/adaptivequiz/attempt.php' => true] as $script => $editor) {
                $SCRIPT = $script;
                $this->page('mod-adaptivequiz-view', false);
                $PAGE->set_url('/mod/adaptivequiz/view.php', ['cmid' => $this->quiz->cmid]);
                $js = $this->hooks();
                $this->assertSame($editor, str_contains($js, 'local_stackmatheditor/mathjax_shim'), $script);
                $this->assertSame($editor, str_contains($js, 'sme-runtime'), $script);
            }
            // The module refuses the attempt: Moodle's error page has the page type, not the address.
            $this->page('mod-adaptivequiz-view', false);
            $PAGE->set_url('/');
            $this->assertStringNotContainsString('local_stackmatheditor', $this->hooks());
        } finally {
            $SCRIPT = $saved;
            unset($_GET['cmid']);
        }
    }

    /**
     * Mode 2 (off unless a level switches it on): the editor's script is on the page - a level
     * may switch it on for a slot - and the runtime data says the slot has no editor.
     *
     * @return void
     */
    public function test_mode_two_gives_the_slot_no_editor_until_a_level_switches_it_on(): void {
        set_config('enabled', 2, 'local_stackmatheditor');
        $this->setUser($this->student);
        $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')
            ->create_attempt($this->quiz->id, $this->student->id);
        $_GET['attempt'] = $attempt->id;
        try {
            $this->page('mod-quiz-attempt');
            $off = $this->hooks();
            config_manager::save_quiz_default((int) $this->quiz->cmid, ['_enabled' => true]);
            $this->page('mod-quiz-attempt');
            $on = $this->hooks();
        } finally {
            unset($_GET['attempt']);
        }
        $this->assertStringContainsString('local_stackmatheditor/mathquill_init', $off);
        $this->assertStringContainsString('\\"slotEnabled\\":{\\"1\\":false}', $off);
        $this->assertStringContainsString('\\"slotEnabled\\":{\\"1\\":true}', $on);
        // A student may not configure: no links.
        $this->assertStringNotContainsString('local_stackmatheditor/configure_links', $on);
    }
}
