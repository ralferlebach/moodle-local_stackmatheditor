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

use local_stackmatheditor\output\configure_injector;

/**
 * When the configure links have nothing to link (#132 AK03): no data, no script.
 *
 * configure_injector::inject() writes the links' data and loads configure_links only when there is
 * something to configure: a quiz edit page of a quiz with STACK questions, an attempt or review
 * page of an attempt with STACK questions. These tests take each of those conditions away.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\output\configure_injector
 */
final class configure_injector_132_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /**
     * Inject for a page of a quiz and return the page's JavaScript.
     *
     * @param \stdClass $quiz Quiz.
     * @param string $pagetype Page type.
     * @param array $get Request parameters.
     * @return string JavaScript.
     */
    private function inject(\stdClass $quiz, string $pagetype, array $get = []): string {
        global $PAGE;
        $PAGE = new \moodle_page();
        [$course, $cm] = get_course_and_cm_from_cmid($quiz->cmid);
        $PAGE->set_cm($cm, $course);
        // The attempt and review pages as the quiz sets them up (#168): the attempt is in the page URL.
        $PAGE->set_url(
            isset($get['attempt']) ? '/mod/quiz/' . substr($pagetype, strlen('mod-quiz-')) . '.php' : '/mod/quiz/view.php',
            $get + ['cmid' => $quiz->cmid]
        );
        $PAGE->set_pagetype($pagetype);
        $saved = $_GET;
        $_GET = $get;
        try {
            configure_injector::inject((int) $quiz->cmid);
        } finally {
            $_GET = $saved;
        }
        return $PAGE->requires->get_end_code();
    }

    /**
     * A quiz without STACK question, its attempt, an unrelated page type: no links anywhere.
     *
     * @return void
     */
    public function test_nothing_to_configure(): void {
        global $CFG;
        $this->resetAfterTest();
        $this->use_real_cas();
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);

        // An empty quiz: its edit page has nothing to link.
        $this->assertStringNotContainsString('configure_links', $this->inject($quiz, 'mod-quiz-edit'));

        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($course->id)->id]);
        $tf = $questions->create_question('truefalse', null, ['category' => $category->id]);
        quiz_add_quiz_question($tf->id, $quiz, 0, 1);
        \mod_quiz\quiz_settings::create($quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
        $this->assertStringNotContainsString('configure_links', $this->inject($quiz, 'mod-quiz-edit'));

        // An attempt without STACK questions, on the attempt and the review page.
        $user = $this->getDataGenerator()->create_user();
        $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')->create_attempt($quiz->id, $user->id);
        foreach (['mod-quiz-attempt', 'mod-quiz-review'] as $pagetype) {
            $this->assertStringNotContainsString(
                'configure_links',
                $this->inject($quiz, $pagetype, ['attempt' => $attempt->id]),
                $pagetype
            );
        }
        // A page type that has no links.
        $this->assertStringNotContainsString('configure_links', $this->inject($quiz, 'mod-quiz-view'));
    }

    /**
     * The review page of an attempt with a STACK question gets the links like the attempt page.
     *
     * @return void
     */
    public function test_review_page(): void {
        global $CFG;
        $this->resetAfterTest();
        $this->use_real_cas();
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($course->id)->id]);
        $stack = $questions->create_question('stack', 'test3', ['category' => $category->id]);
        quiz_add_quiz_question($stack->id, $quiz, 0, 1);
        \mod_quiz\quiz_settings::create($quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
        // A student's attempt, looked at by somebody who may review and configure.
        $user = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $this->setUser($user);
        $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')->create_attempt($quiz->id, $user->id);
        $this->setAdminUser();
        $js = $this->inject($quiz, 'mod-quiz-review', ['attempt' => $attempt->id]);
        $this->assertStringContainsString('local_stackmatheditor/configure_links', $js);
        $this->assertStringContainsString('\\"questionid\\":' . $stack->id, $js);
    }
}
