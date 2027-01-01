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
use local_stackmatheditor\output\editor_injector;
use mod_quiz\quiz_attempt;

/**
 * Tests: what the plugin says about the questions of an attempt is what the view shows (#168, #175).
 *
 * Real quizzes and attempts, on the page as the quiz sets it up: its URL is the one quiz_attempt
 * builds, its state the one the quiz stored. Every slot map of the page data is checked, whatever
 * its name, and next to it the configuration links and the two web services.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\attempt_view
 * @covers     \local_stackmatheditor\output\editor_injector
 * @covers     \local_stackmatheditor\output\configure_injector
 * @covers     \local_stackmatheditor\external\get_subscripts
 * @covers     \local_stackmatheditor\external\get_config
 */
final class attempt_view_168_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var int[] STACK question ids by slot. */
    private array $questions = [];

    /** @var \stdClass Student with the attempt. */
    private \stdClass $student;

    /** @var \stdClass Teacher who may grade and configure. */
    private \stdClass $teacher;

    protected function setUp(): void {
        global $CFG;
        parent::setUp();
        $this->resetAfterTest();
        $this->use_real_cas();
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $this->course = $generator->create_course();
        $questions = $generator->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($this->course->id)->id]);
        foreach ([1, 2, 3] as $slot) {
            $this->questions[$slot] = (int) $questions->create_question('stack', 'test3', ['category' => $category->id])->id;
        }
        $this->student = $generator->create_and_enrol($this->course, 'student');
        $this->teacher = $generator->create_and_enrol($this->course, 'editingteacher');
        set_config('enabled', 1, 'local_stackmatheditor');
    }

    /**
     * A quiz with the three questions and the student's running attempt; the student is logged in.
     *
     * @param array $settings Quiz settings.
     * @param int[] $pages Page of each slot, from 1.
     * @return \stdClass[] Quiz and attempt.
     */
    private function attempt(array $settings = [], array $pages = [1, 2, 3]): array {
        global $DB;
        $this->setAdminUser();
        $quiz = $this->getDataGenerator()->create_module('quiz', $settings + ['course' => $this->course->id]);
        foreach ($this->questions as $slot => $id) {
            quiz_add_quiz_question($id, $quiz, $pages[$slot - 1], 1);
        }
        // The page of a slot is stored as given, whatever the quiz's questions per page.
        foreach ($pages as $i => $page) {
            $DB->set_field('quiz_slots', 'page', $page, ['quizid' => $quiz->id, 'slot' => $i + 1]);
        }
        \mod_quiz\quiz_settings::create($quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
        $this->setUser($this->student);
        $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')->create_attempt($quiz->id, $this->student->id);
        return [$quiz, $attempt];
    }

    /**
     * Set the page up as attempt.php or review.php do, with the request's own parameters.
     *
     * @param \stdClass $quiz Quiz.
     * @param \moodle_url $url Page URL.
     * @param array $request Request parameters.
     * @param string|null $pagetype Page type; the one of the URL when null.
     * @return void
     */
    private function page(\stdClass $quiz, \moodle_url $url, array $request, ?string $pagetype = null): void {
        global $PAGE;
        [$course, $cm] = get_course_and_cm_from_cmid($quiz->cmid);
        $PAGE = new \moodle_page();
        $PAGE->set_url($url);
        $PAGE->set_cm($cm, $course);
        if ($pagetype !== null) {
            $PAGE->set_pagetype($pagetype);
        }
        $_GET = $request;
    }

    /**
     * The slots any part of the page data names, and the slots of the configuration links.
     *
     * @param \stdClass $quiz Quiz.
     * @param \moodle_url $url Page URL.
     * @param array $request Request parameters.
     * @param string|null $pagetype Page type.
     * @return array{0: int[], 1: int[]} Slots of the editor data; slots with a configuration link.
     */
    private function slots(\stdClass $quiz, \moodle_url $url, array $request = [], ?string $pagetype = null): array {
        global $PAGE;
        $pattern = '/el\.id = "%s"; el\.textContent = ("(?:[^"\\\\]|\\\\.)*");/';
        try {
            $this->page($quiz, $url, $request, $pagetype);
            editor_injector::inject((int) $quiz->cmid);
            $this->assertSame(1, preg_match(sprintf($pattern, 'sme-runtime'), $PAGE->requires->get_end_code(), $m));
            $runtime = json_decode(json_decode($m[1]), true);
            $this->page($quiz, $url, $request, $pagetype);
            configure_injector::inject((int) $quiz->cmid);
            $found = preg_match(sprintf($pattern, 'sme-configure-data'), $PAGE->requires->get_end_code(), $m);
            $links = $found ? json_decode(json_decode($m[1]), true)['slots'] : [];
        } finally {
            $_GET = [];
        }
        $slots = [];
        foreach ($runtime as $name => $map) {
            if (strpos($name, 'slot') === 0) {
                $this->assertIsArray($map, $name);
                $slots += $map;
            }
        }
        $this->assertGreaterThan(5, count(array_filter(array_keys($runtime), fn($name) => strpos($name, 'slot') === 0)));
        $this->assertDebuggingNotCalled();
        ksort($slots);
        $this->assertSame($slots ? array_keys($slots) : [], array_map('intval', array_keys($runtime['slotEnabled'])));
        return [array_keys($slots), array_keys($links)];
    }

    /**
     * The slots a web service answers for, of the three.
     *
     * @param \stdClass $attempt Attempt.
     * @return int[] Slots.
     */
    private function answered(\stdClass $attempt): array {
        $answer = \core_external\external_api::clean_returnvalue(
            get_subscripts::execute_returns(),
            get_subscripts::execute((int) $attempt->uniqueid, [1, 2, 3])
        );
        return array_column($answer, 'slot');
    }

    /**
     * The slots whose questions get_config() answers for.
     *
     * @param \stdClass $quiz Quiz.
     * @return int[] Slots.
     */
    private function configured(\stdClass $quiz): array {
        $answer = \core_external\external_api::clean_returnvalue(
            get_config::execute_returns(),
            get_config::execute((int) $quiz->cmid, array_values($this->questions))
        );
        return array_values(array_map(fn($id) => array_search($id, $this->questions), array_column($answer, 'questionid')));
    }

    /**
     * Sequential navigation: the current page, whatever page the request names.
     *
     * @return void
     */
    public function test_sequential_navigation(): void {
        [$quiz, $attempt] = $this->attempt(['navmethod' => QUIZ_NAVMETHOD_SEQ]);
        $view = quiz_attempt::create($attempt->id);
        foreach ([[], ['page' => 1], ['page' => 2], ['page' => -1], ['showall' => 1]] as $extra) {
            [$slots, $links] = $this->slots($quiz, $view->attempt_url(null, 0), ['attempt' => $attempt->id] + $extra);
            $this->assertSame([1], $slots, json_encode($extra));
            $this->assertSame([1], $links, json_encode($extra));
        }
        // A page the quiz has not opened: Moodle redirects there, nothing is said about it.
        $this->assertSame([[], []], $this->slots($quiz, $view->attempt_url(null, 1), ['attempt' => $attempt->id, 'page' => 1]));
        $this->assertSame([1], $this->answered($attempt));
        $this->assertSame([1], $this->configured($quiz));

        $this->assertTrue($view->set_currentpage(1));
        $this->assertSame([[2], [2]], $this->slots($quiz, $view->attempt_url(null, 1), ['attempt' => $attempt->id, 'page' => 1]));
        $this->assertSame([[], []], $this->slots($quiz, $view->attempt_url(null, 0), ['attempt' => $attempt->id]));
        $this->assertSame([2], $this->answered($attempt));
        $this->assertSame([2], $this->configured($quiz));
    }

    /**
     * Free navigation: each page its own questions; a page may hold several.
     *
     * @return void
     */
    public function test_free_navigation(): void {
        [$quiz, $attempt] = $this->attempt(['navmethod' => QUIZ_NAVMETHOD_FREE], [1, 1, 2]);
        $view = quiz_attempt::create($attempt->id);
        foreach ([0 => [1, 2], 1 => [3]] as $page => $expected) {
            $this->assertTrue($view->set_currentpage($page));
            [$slots, $links] = $this->slots($quiz, $view->attempt_url(null, $page), ['attempt' => $attempt->id, 'page' => 7]);
            $this->assertSame($expected, $slots);
            $this->assertSame($expected, $links);
        }
        // The student may go to every page: the services answer for each.
        $this->assertSame([1, 2, 3], $this->answered($attempt));
        $this->assertSame([1, 2, 3], $this->configured($quiz));
    }

    /**
     * A question that waits for the previous one is not on the page before that one is finished.
     *
     * @return void
     */
    public function test_question_that_depends_on_the_previous_one(): void {
        global $DB;
        $this->setAdminUser();
        [$quiz] = $this->attempt(['preferredbehaviour' => 'immediatefeedback'], [1, 1, 1]);
        $DB->set_field('quiz_slots', 'requireprevious', 1, ['quizid' => $quiz->id, 'slot' => 2]);
        $attempts = $DB->get_records('quiz_attempts', ['quiz' => $quiz->id]);
        $attempt = reset($attempts);
        $view = quiz_attempt::create($attempt->id);
        $this->assertTrue($view->is_blocked_by_previous_question(2), 'the case is what it says');
        $this->assertSame([[1, 3], [1, 3]], $this->slots($quiz, $view->attempt_url(null, 0), ['attempt' => $attempt->id]));
        $this->assertSame([1, 3], $this->answered($attempt));
        $this->assertSame([1, 3], $this->configured($quiz));

        $quba = \question_engine::load_questions_usage_by_activity($attempt->uniqueid);
        if ($this->use_real_cas()) {
            // The first question is answered and graded by STACK, not only closed (#179).
            $quba->process_action(1, $quba->get_correct_response(1) + ['-submit' => 1]);
            $this->assertSame(\question_state::$gradedright, $quba->get_question_state(1));
            $this->assertEquals(1, $quba->get_question_mark(1));
        } else {
            $quba->finish_question(1);
        }
        \question_engine::save_questions_usage_by_activity($quba);
        $view = quiz_attempt::create($attempt->id);
        $this->assertSame([1, 2, 3], $this->slots($quiz, $view->attempt_url(null, 0), ['attempt' => $attempt->id])[0]);
        $this->assertSame([1, 2, 3], $this->answered($attempt));
    }

    /**
     * An attempt in a state without an attempt page: nothing.
     *
     * @return void
     */
    public function test_states_without_a_page(): void {
        global $DB;
        [$quiz, $attempt] = $this->attempt();
        $url = quiz_attempt::create($attempt->id)->attempt_url(null, 0);
        $states = [quiz_attempt::OVERDUE];
        foreach (['NOT_STARTED', 'SUBMITTED'] as $name) {
            if (defined(quiz_attempt::class . '::' . $name)) {
                $states[] = constant(quiz_attempt::class . '::' . $name);
            }
        }
        foreach ($states as $state) {
            $DB->set_field('quiz_attempts', 'state', $state, ['id' => $attempt->id]);
            $this->assertSame([[], []], $this->slots($quiz, $url, ['attempt' => $attempt->id]), $state);
            $this->assertSame([], $this->answered($attempt), $state);
            $this->assertSame([], $this->configured($quiz), $state);
        }
    }

    /**
     * The quiz refuses access to a running attempt: the services say nothing either.
     *
     * @return void
     */
    public function test_a_running_attempt_the_quiz_closes(): void {
        global $DB;
        [$quiz, $attempt] = $this->attempt();
        $this->assertSame([1, 2, 3], $this->answered($attempt));
        $DB->set_field('quiz', 'subnet', '192.0.2.1', ['id' => $quiz->id]);
        $this->assertSame([], $this->answered($attempt), 'access rule');
        $DB->set_field('quiz', 'subnet', '', ['id' => $quiz->id]);
        $DB->set_field('quiz', 'password', 'open', ['id' => $quiz->id]);
        $this->assertSame([], $this->answered($attempt), 'the password was not entered');
        $DB->set_field('quiz', 'password', '', ['id' => $quiz->id]);
        $this->assertSame([1, 2, 3], $this->answered($attempt));
        $context = \context_module::instance($quiz->cmid);
        assign_capability('mod/quiz:attempt', CAP_PROHIBIT, $DB->get_field('role', 'id', ['shortname' => 'student']), $context->id);
        $this->assertSame([], $this->answered($attempt), 'may not attempt any more');
    }

    /**
     * Review: one page or all of it, by the quiz's own rules; one's own attempt only if it is shown.
     *
     * @return void
     */
    public function test_review(): void {
        global $DB;
        [$quiz, $attempt] = $this->attempt(['navmethod' => QUIZ_NAVMETHOD_SEQ]);
        $view = quiz_attempt::create($attempt->id);
        $request = ['attempt' => $attempt->id];
        // Not finished: the student has no review, the teacher has.
        $this->assertSame([[], []], $this->slots($quiz, $view->review_url(null, 0, true), $request + ['showall' => 1]));
        $this->setUser($this->teacher);
        $this->assertSame([1, 2, 3], $this->slots($quiz, $view->review_url(null, 0, true), $request)[0]);
        $this->assertSame([1, 2, 3], $this->answered($attempt));

        $this->finish($view);
        $this->setUser($this->student);
        $view = quiz_attempt::create($attempt->id);
        $all = [[1, 2, 3], [1, 2, 3]];
        $this->assertSame($all, $this->slots($quiz, $view->review_url(null, 0, null), $request));
        $this->assertSame($all, $this->slots($quiz, $view->review_url(null, 0, true), $request));
        $this->assertSame([[1], [1]], $this->slots($quiz, $view->review_url(null, 0, false), $request));
        $this->assertSame([[3], [3]], $this->slots($quiz, $view->review_url(null, 2, false), $request + ['page' => 0]));
        $this->assertSame([1, 2, 3], $this->answered($attempt));
        $this->assertSame([1, 2, 3], $this->configured($quiz));
        // The attempt page of a finished attempt leads to the review.
        $this->assertSame([[], []], $this->slots($quiz, $view->attempt_url(null, 0), $request));

        // The review options do not show the attempt: owning it is no right to see it.
        $DB->set_field('quiz', 'reviewattempt', 0, ['id' => $quiz->id]);
        $this->assertSame([[], []], $this->slots($quiz, $view->review_url(null, 0, null), $request));
        $this->assertSame([], $this->answered($attempt));
        $this->assertSame([], $this->configured($quiz));
        $this->setUser($this->teacher);
        $this->assertSame([1, 2, 3], $this->slots($quiz, $view->review_url(null, 0, null), $request)[0]);
        $this->assertSame([1, 2, 3], $this->answered($attempt));
        $this->assertSame([1, 2, 3], $this->configured($quiz));
    }

    /**
     * get_config() answers a student for the very version of the question their attempt has, not
     * for another version of the same question bank entry; who prepares the quiz sees them all.
     *
     * @return void
     */
    public function test_only_the_version_of_the_attempt(): void {
        [$quiz, $attempt] = $this->attempt();
        $ask = fn(array $ids): array => array_column(get_config::execute((int) $quiz->cmid, $ids), 'questionid');
        $old = $this->questions[2];
        $this->setAdminUser();
        $data = \question_bank::load_question_data($old);
        $new = (int) $this->getDataGenerator()->get_plugin_generator('core_question')->update_question(
            $data,
            'test3',
            ['name' => 'Version 2', 'category' => $data->category . ',' . $data->contextid]
        )->id;
        $this->assertNotSame($old, $new);
        $this->assertSame(config_manager::resolve_qbeid($old), config_manager::resolve_qbeid($new), 'one entry, two versions');

        $this->setUser($this->student);
        $this->assertSame([$old], $ask([$new, $old]));
        $this->assertSame([], $ask([$new]));
        $this->setUser($this->teacher);
        $this->assertSame([$new, $old], $ask([$new, $old]));

        // The next attempt starts with the new version: now that one, and the old one no more.
        $this->setUser($this->student);
        $this->finish(quiz_attempt::create($attempt->id));
        $settings = \mod_quiz\quiz_settings::create($quiz->id, $this->student->id);
        quiz_prepare_and_start_new_attempt($settings, 2, quiz_attempt::create($attempt->id)->get_attempt());
        $this->assertSame([$new], $ask([$new, $old]));
    }

    /**
     * A random slot: a student is told about the question they were given, not about the pool.
     *
     * @return void
     */
    public function test_random_question(): void {
        global $DB;
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $questions = $generator->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($this->course->id)->id]);
        $pool = [];
        for ($i = 0; $i < 3; $i++) {
            $pool[] = (int) $questions->create_question('stack', 'test3', ['category' => $category->id])->id;
        }
        $quiz = $generator->create_module('quiz', ['course' => $this->course->id]);
        \mod_quiz\quiz_settings::create($quiz->id)->get_structure()->add_random_questions(1, 1, ['filter' => ['category' => [
            'jointype' => \core\output\datafilter::JOINTYPE_ANY,
            'values' => [$category->id],
            'filteroptions' => ['includesubcategories' => false],
        ]]]);
        \mod_quiz\quiz_settings::create($quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
        $this->setUser($this->student);
        $attempt = $generator->get_plugin_generator('mod_quiz')->create_attempt($quiz->id, $this->student->id);
        $given = (int) $DB->get_field('question_attempts', 'questionid', ['questionusageid' => $attempt->uniqueid, 'slot' => 1]);
        $this->assertContains($given, $pool);

        $ask = fn(): array => array_column(get_config::execute((int) $quiz->cmid, $pool), 'questionid');
        $this->assertSame([$given], $ask());
        // The slot names the pool, not a question of it: nobody is answered for the others.
        $this->setUser($this->teacher);
        $this->assertSame([], $ask());
    }

    /**
     * Submit an attempt and have it graded.
     *
     * @param quiz_attempt $view Attempt.
     * @return void
     */
    private function finish(quiz_attempt $view): void {
        if (method_exists($view, 'process_grade_submission')) {
            // Moodle 5: submitting and grading are two steps.
            $view->process_submit(time(), false);
            $view->process_grade_submission(time());
        } else {
            $view->process_finish(time(), false);
        }
    }

    /**
     * Somebody without a right to the attempt, on every page that takes an attempt id.
     *
     * @return void
     */
    public function test_somebody_else(): void {
        [$quiz, $attempt] = $this->attempt();
        $view = quiz_attempt::create($attempt->id);
        $request = ['attempt' => $attempt->id];
        $this->setUser($this->getDataGenerator()->create_and_enrol($this->course, 'student'));
        $this->assertSame([[], []], $this->slots($quiz, $view->attempt_url(null, 0), $request));
        $this->assertSame([[], []], $this->slots($quiz, $view->review_url(null, 0, true), $request));
        // Moodle's error page keeps the type of the page it replaces; its URL is another.
        foreach (['mod-quiz-attempt', 'mod-quiz-review'] as $pagetype) {
            $this->assertSame([[], []], $this->slots($quiz, new \moodle_url('/'), $request, $pagetype));
        }
        $this->assertSame([], $this->answered($attempt));
        $this->assertSame([], $this->configured($quiz), 'no attempt of their own');
        // An attempt id that does not exist, and one of another quiz.
        $url = new \moodle_url('/mod/quiz/attempt.php', ['attempt' => 987654, 'cmid' => $quiz->cmid]);
        $this->assertSame([[], []], $this->slots($quiz, $url, ['attempt' => 987654]));
        [$other] = $this->attempt();
        $this->assertSame([[], []], $this->slots($other, $view->attempt_url(null, 0), $request));
    }

    /**
     * A page builds on the attempt the quiz's page has loaded; it is not evaluated again.
     *
     * @return void
     */
    public function test_the_attempt_of_the_page_is_used(): void {
        [$quiz, $attempt] = $this->attempt(['navmethod' => QUIZ_NAVMETHOD_SEQ]);
        $view = quiz_attempt::create($attempt->id);
        $this->assertTrue($view->set_currentpage(1));
        $GLOBALS['attemptobj'] = $view;
        try {
            // The object still holds the page from before; the stored one counts.
            $this->assertSame(0, (int) $view->get_currentpage());
            $this->assertSame([[2], [2]], $this->slots($quiz, $view->attempt_url(null, 1), ['attempt' => $attempt->id]));
        } finally {
            unset($GLOBALS['attemptobj']);
        }
    }

    /**
     * The services give one answer for "no such attempt" and "not for you" (#175).
     *
     * @return void
     */
    public function test_one_answer_for_every_refusal(): void {
        global $DB;
        [$quiz, $attempt] = $this->attempt();
        $missing = (int) $attempt->uniqueid + 100000;
        $elsewhere = $this->getDataGenerator()->create_and_enrol($this->getDataGenerator()->create_course(), 'editingteacher');
        $outsiders = ['another course' => $elsewhere, 'guest' => guest_user(), 'nobody' => (object) ['id' => 0]];
        foreach ($outsiders as $who => $user) {
            $this->setUser($user->id ? $user : 0);
            $this->assertSame([], get_subscripts::execute($missing, [1]), $who);
            $this->assertSame([], get_subscripts::execute((int) $attempt->uniqueid, [1]), $who);
        }
        // The owner without access: enrolment ended, activity hidden, capability withdrawn.
        $this->setUser($this->student);
        $DB->set_field('user_enrolments', 'status', ENROL_USER_SUSPENDED, ['userid' => $this->student->id]);
        \context_course::instance($this->course->id)->mark_dirty();
        $this->setUser($this->student);
        $this->assertSame([], $this->answered($attempt), 'suspended');
        $DB->set_field('user_enrolments', 'status', ENROL_USER_ACTIVE, ['userid' => $this->student->id]);
        $this->setUser($this->student);
        $this->assertSame([1, 2, 3], $this->answered($attempt));
        set_coursemodule_visible($quiz->cmid, 0);
        $this->assertSame([], $this->answered($attempt), 'hidden');
        set_coursemodule_visible($quiz->cmid, 1);
        $context = \context_module::instance($quiz->cmid);
        assign_capability('mod/quiz:view', CAP_PROHIBIT, $DB->get_field('role', 'id', ['shortname' => 'student']), $context->id);
        $this->assertSame([], $this->answered($attempt), 'may not view the quiz');
        // Invalid input is no refusal: it is reported.
        $this->expectException(\invalid_parameter_exception::class);
        get_subscripts::execute((int) $attempt->uniqueid, ['x']);
    }
}
