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
 * The preview reads the configuration of the course module it belongs to, or none (#111).
 *
 * On the question bank preview "id" is a question id. These cases are the issue's list: a
 * question id that is also the course module id of a configured quiz, a course preview without a
 * course module, a missing, an invalid and a valid course module, a course module of another quiz,
 * and the activation and toolbar settings that must not cross over. The runtime data the page
 * would get is read back from the injected JSON.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\quiz_helper::get_cmid
 * @covers     \local_stackmatheditor\quiz_helper::question_belongs_to_cm
 * @covers     \local_stackmatheditor\output\editor_injector::context_cmid
 */
final class preview_context_test extends \advanced_testcase {
    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var \stdClass The configured quiz (A). */
    private \stdClass $quiza;

    /** @var \stdClass A second quiz (B) that does not use the questions of A. */
    private \stdClass $quizb;

    /** @var \stdClass The question in quiz A. */
    private \stdClass $own;

    /** @var \stdClass|null A question in no quiz whose id is the course module id of quiz A. */
    private ?\stdClass $colliding = null;

    /** @var string A toolbar group whose value quiz A changes. */
    private string $group;

    /** @var bool The site default of that group. */
    private bool $groupdefault;

    /**
     * Quiz A with its own configuration (editor off, one group flipped), quiz B, and a question
     * whose id collides with quiz A's course module id.
     *
     * @return void
     */
    protected function setUp(): void {
        global $CFG, $DB;

        parent::setUp();
        $this->resetAfterTest();
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        if (!function_exists('quiz_add_quiz_question')) {
            $this->markTestSkipped('this Moodle version adds questions to a quiz differently');
        }
        $this->setAdminUser();
        // Mode 3: the editor is on unless a level switches it off.
        set_config('enabled', 3, 'local_stackmatheditor');

        $generator = $this->getDataGenerator();
        $questions = $generator->get_plugin_generator('core_question');
        $this->course = $generator->create_course();
        $category = $questions->create_question_category(
            ['contextid' => \context_course::instance($this->course->id)->id]
        );

        $this->quiza = $generator->create_module('quiz', ['course' => $this->course->id]);
        $this->quizb = $generator->create_module('quiz', ['course' => $this->course->id]);
        $this->own = $questions->create_question('stack', 'test3', ['category' => $category->id]);
        quiz_add_quiz_question($this->own->id, $this->quiza, 0, 1);

        // The collision: a question in no quiz whose id is quiz A's course module id. PHPUnit gives
        // every table its own id range on purpose, so the two never meet by chance: quiz A's
        // course module is moved to the question's id (course module, its context and the
        // section sequence), which is what a site with long-lived ids has by accident.
        $this->colliding = $questions->create_question('truefalse', null, ['category' => $category->id]);
        $newid = (int) $this->colliding->id;
        $oldid = (int) $this->quiza->cmid;
        $this->assertFalse($DB->record_exists('course_modules', ['id' => $newid]));
        $DB->execute('UPDATE {course_modules} SET id = ? WHERE id = ?', [$newid, $oldid]);
        $DB->execute(
            'UPDATE {context} SET instanceid = ? WHERE contextlevel = ? AND instanceid = ?',
            [$newid, CONTEXT_MODULE, $oldid]
        );
        foreach ($DB->get_records('course_sections', ['course' => $this->course->id]) as $section) {
            $sequence = array_map(fn($id) => (int) $id === $oldid ? $newid : $id, explode(',', (string) $section->sequence));
            $DB->set_field('course_sections', 'sequence', implode(',', $sequence), ['id' => $section->id]);
        }
        \context_helper::reset_caches();
        rebuild_course_cache($this->course->id, true);
        $this->quiza->cmid = $newid;
        $this->quiza->coursemodule = $newid;
        $this->assertNotNull($this->colliding, 'a question id equal to the quiz course module id');
        $this->assertSame((int) $this->quiza->cmid, (int) $this->colliding->id);

        // Quiz A: editor off, one toolbar group the other way round, for the quiz and its question.
        $defaults = config_manager::get_instance_defaults();
        foreach ($defaults as $key => $value) {
            if ($key[0] !== '_' && is_bool($value)) {
                $this->group = $key;
                $this->groupdefault = $value;
                break;
            }
        }
        $elements = [$this->group => !$this->groupdefault, '_enabled' => false];
        config_manager::save_quiz_default((int) $this->quiza->cmid, $elements);
        config_manager::save_config(
            (int) $this->quiza->cmid,
            (int) config_manager::resolve_qbeid((int) $this->own->id),
            $elements
        );
        config_manager::save_config(
            (int) $this->quiza->cmid,
            (int) config_manager::resolve_qbeid((int) $this->colliding->id),
            $elements
        );
    }

    /**
     * Set up a preview page and return the runtime data the editor would get.
     *
     * @param int $questionid Question id in the request ("id").
     * @param \stdClass|null $cm Course module the preview was opened with, or null.
     * @param array $extra Further request parameters.
     * @return array cmid => the resolved course module id, runtime => the JSON payload.
     */
    private function preview(int $questionid, ?\stdClass $cm, array $extra = []): array {
        global $PAGE;

        $PAGE = new \moodle_page();
        // The page type Moodle gives preview.php (/question/bank/previewquestion/preview.php).
        $PAGE->set_pagetype('question-bank-previewquestion-preview');
        $PAGE->set_url('/question/bank/previewquestion/preview.php', ['id' => $questionid]);
        if ($cm) {
            $PAGE->set_cm($cm, $this->course);
            $PAGE->set_context(\context_module::instance($cm->id));
        } else {
            $PAGE->set_course($this->course);
            $PAGE->set_context(\context_course::instance($this->course->id));
        }
        $_GET = array_merge(['id' => $questionid], $extra);
        try {
            $cmid = quiz_helper::get_cmid();
            $resolved = editor_injector::context_cmid($cmid);
            editor_injector::inject($cmid);
            $code = $PAGE->requires->get_end_code();
        } finally {
            $_GET = [];
        }
        $this->assertSame(1, preg_match('/el\.id = "sme-runtime"; el\.textContent = ("(?:[^"\\\\]|\\\\.)*");/', $code, $m));
        return [
            'cmid' => $resolved,
            'runtime' => json_decode(json_decode($m[1]), true),
        ];
    }

    /**
     * Assert that nothing of quiz A's configuration reached the runtime.
     *
     * @param array $runtime Runtime payload.
     * @return void
     */
    private function assert_site_defaults(array $runtime): void {
        $this->assertTrue($runtime['defaultEnabled'], 'the site default (mode 3), not quiz A\'s "off"');
        $this->assertSame($this->groupdefault, $runtime['instanceDefaults'][$this->group]);
        foreach ($runtime['slotConfigs'] as $config) {
            $this->assertNotSame(!$this->groupdefault, $config[$this->group] ?? $this->groupdefault);
            $this->assertNotFalse($config['_enabled'] ?? true);
        }
        foreach ($runtime['slotEnabled'] as $enabled) {
            $this->assertTrue($enabled);
        }
    }

    /**
     * The colliding id: a course preview of the question gets no configuration of quiz A.
     *
     * Before #111 get_cmid() read "id" when the page had no course module, took the question id
     * for quiz A's course module id, and the preview showed quiz A's toolbar and activation.
     *
     * @return void
     */
    public function test_colliding_question_id_does_not_read_a_quiz(): void {
        $result = $this->preview((int) $this->colliding->id, null, ['courseid' => $this->course->id]);
        $this->assertSame(0, $result['cmid']);
        $this->assert_site_defaults($result['runtime']);
    }

    /**
     * No "cmid" or "id" parameter makes a course module, on any page.
     *
     * @return void
     */
    public function test_request_parameters_are_no_course_module(): void {
        global $PAGE;
        $PAGE = new \moodle_page();
        $_GET = ['id' => $this->quiza->cmid, 'cmid' => $this->quiza->cmid];
        try {
            $this->assertSame(0, quiz_helper::get_cmid());
        } finally {
            $_GET = [];
        }
    }

    /**
     * A preview opened from quiz A for its own question keeps quiz A's configuration.
     *
     * @return void
     */
    public function test_valid_quiz_preview_keeps_its_context(): void {
        $cm = get_coursemodule_from_id('quiz', $this->quiza->cmid);
        $result = $this->preview((int) $this->own->id, $cm, ['cmid' => $cm->id]);
        $this->assertSame((int) $this->quiza->cmid, $result['cmid']);
        $this->assertFalse($result['runtime']['defaultEnabled'], 'quiz A switches the editor off');
        $this->assertSame(!$this->groupdefault, $result['runtime']['slotConfigs'][1][$this->group]);
        $this->assertFalse($result['runtime']['slotEnabled'][1]);
    }

    /**
     * A course module that does not belong to the question: quiz B, the colliding question
     * opened with quiz A, a module of another type.
     *
     * @return void
     */
    public function test_foreign_course_modules_are_not_used(): void {
        $quizb = get_coursemodule_from_id('quiz', $this->quizb->cmid);
        $result = $this->preview((int) $this->own->id, $quizb, ['cmid' => $quizb->id]);
        $this->assertSame(0, $result['cmid'], 'quiz B does not use the question');
        $this->assert_site_defaults($result['runtime']);

        $quiza = get_coursemodule_from_id('quiz', $this->quiza->cmid);
        $result = $this->preview((int) $this->colliding->id, $quiza, ['cmid' => $quiza->id]);
        $this->assertSame(0, $result['cmid'], 'quiz A does not use the colliding question');
        $this->assert_site_defaults($result['runtime']);

        $page = $this->getDataGenerator()->create_module('page', ['course' => $this->course->id]);
        $pagecm = get_coursemodule_from_id('page', $page->cmid);
        $result = $this->preview((int) $this->own->id, $pagecm, ['cmid' => $pagecm->id]);
        $this->assertSame(0, $result['cmid'], 'a module the plugin does not resolve');
        $this->assert_site_defaults($result['runtime']);
    }

    /**
     * Missing and invalid course modules, and no question.
     *
     * @return void
     */
    public function test_missing_and_invalid(): void {
        $this->assertFalse(quiz_helper::question_belongs_to_cm(0, (int) $this->own->id));
        $this->assertFalse(quiz_helper::question_belongs_to_cm(PHP_INT_MAX, (int) $this->own->id));
        $this->assertFalse(quiz_helper::question_belongs_to_cm((int) $this->quiza->cmid, 0));
        $this->assertFalse(quiz_helper::question_belongs_to_cm((int) $this->quiza->cmid, PHP_INT_MAX));
        $this->assertTrue(quiz_helper::question_belongs_to_cm((int) $this->quiza->cmid, (int) $this->own->id));

        // No course module at all, the question without any configuration: site defaults.
        $result = $this->preview((int) $this->own->id, null, ['courseid' => $this->course->id]);
        $this->assertSame(0, $result['cmid']);
        $this->assert_site_defaults($result['runtime']);
    }

    /**
     * Attempt and review pages keep the page's quiz; other page types get the site defaults.
     *
     * @return void
     */
    public function test_page_types(): void {
        global $PAGE;
        $cmid = (int) $this->quiza->cmid;
        foreach (
            ['mod-quiz-attempt' => $cmid, 'mod-quiz-review' => $cmid, 'mod-adaptivequiz-view' => $cmid,
                'mod-capquiz-attempt' => 0, 'filter-embedquestion-showquestion' => 0] as $type => $expected
        ) {
            $PAGE = new \moodle_page();
            $PAGE->set_pagetype($type);
            $this->assertSame($expected, editor_injector::context_cmid($cmid), $type);
        }
        $this->assertSame(0, editor_injector::context_cmid(0));
    }
}
