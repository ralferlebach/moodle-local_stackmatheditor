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
 * quiz_helper's access and lookup decisions, positive and negative (#132 AK03).
 *
 * Which question belongs to which activity (the IDOR protection of the service and the page),
 * who may configure, which attempt's slots a page may read, where "back" leads. Each decision is
 * checked with the case it allows and the cases it refuses.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\quiz_helper
 */
final class quiz_helper_132_test extends \advanced_testcase {
    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var \stdClass Quiz with a STACK and a true/false question. */
    private \stdClass $quiz;

    /** @var int STACK question in the quiz. */
    private int $stackid;

    /** @var int True/false question in the quiz. */
    private int $tfid;

    /** @var \stdClass Question category of the course. */
    private \stdClass $category;

    /**
     * A course, a quiz with a STACK question in slot 1 and a true/false question in slot 2.
     *
     * @return void
     */
    protected function setUp(): void {
        global $CFG;
        parent::setUp();
        $this->resetAfterTest();
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $questions = $generator->get_plugin_generator('core_question');
        $this->course = $generator->create_course();
        $this->quiz = $generator->create_module('quiz', ['course' => $this->course->id]);
        $this->category = $questions->create_question_category(
            ['contextid' => \context_course::instance($this->course->id)->id]
        );
        $stack = $questions->create_question('stack', 'test3', ['category' => $this->category->id]);
        $tf = $questions->create_question('truefalse', null, ['category' => $this->category->id]);
        quiz_add_quiz_question($stack->id, $this->quiz, 0, 1);
        quiz_add_quiz_question($tf->id, $this->quiz, 0, 1);
        \mod_quiz\quiz_settings::create($this->quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
        $this->stackid = (int) $stack->id;
        $this->tfid = (int) $tf->id;
    }

    /**
     * A question category an adaptive quiz can draw from: in a question bank module where the
     * installed mod_adaptivequiz links whole banks (2.6, Moodle 5.x), in the course otherwise. The
     * test is skipped where the module is missing (and fails where the CI cell requires it).
     *
     * @return \stdClass Question category.
     */
    private function pool_category(): \stdClass {
        global $CFG, $DB;
        if (!file_exists($CFG->dirroot . '/mod/adaptivequiz/version.php')) {
            if (getenv('SME_REQUIRE_ADAPTIVEQUIZ') === '1') {
                $this->fail('SME_REQUIRE_ADAPTIVEQUIZ=1, but mod_adaptivequiz is not installed');
            }
            $this->markTestSkipped('mod_adaptivequiz is not installed on this site');
        }
        $contextid = \context_course::instance($this->course->id)->id;
        if ($DB->get_manager()->table_exists('adaptivequiz_qbank')) {
            $qbank = $this->getDataGenerator()->create_module('qbank', ['course' => $this->course->id]);
            $contextid = \context_module::instance($qbank->cmid)->id;
        }
        return $this->getDataGenerator()->get_plugin_generator('core_question')
            ->create_question_category(['contextid' => $contextid]);
    }

    /**
     * An adaptive quiz drawing from the given categories, as the installed module links them.
     *
     * @param \stdClass[] $pool Question categories.
     * @return \stdClass Course module.
     */
    private function adaptivequiz(array $pool): \stdClass {
        global $DB;
        $instance = $this->getDataGenerator()->create_module('adaptivequiz', [
            'course' => $this->course->id,
            'questionpool' => array_map(fn($c) => (int) $c->id, $pool),
        ]);
        if ($DB->get_manager()->table_exists('adaptivequiz_qbank')) {
            foreach ($pool as $category) {
                $this->getDataGenerator()->get_plugin_generator('mod_adaptivequiz')->create_link_with_question_bank([
                    'adaptivequizid' => $instance->id,
                    'qbankcontextid' => $category->contextid,
                ]);
            }
        }
        return get_coursemodule_from_instance('adaptivequiz', $instance->id);
    }

    /**
     * question_belongs_to_cm for a quiz: its own questions yes, anything else no.
     *
     * @return void
     */
    public function test_question_belongs_to_a_quiz(): void {
        $cmid = (int) $this->quiz->cmid;
        $this->assertTrue(quiz_helper::question_belongs_to_cm($cmid, $this->stackid));
        $this->assertTrue(quiz_helper::question_belongs_to_cm($cmid, $this->tfid));
        $other = $this->getDataGenerator()->get_plugin_generator('core_question')
            ->create_question('stack', 'test3', ['category' => $this->category->id]);
        $this->assertFalse(quiz_helper::question_belongs_to_cm($cmid, (int) $other->id));
        $this->assertFalse(quiz_helper::question_belongs_to_cm(0, $this->stackid));
        $this->assertFalse(quiz_helper::question_belongs_to_cm($cmid, 0));
        $this->assertFalse(quiz_helper::question_belongs_to_cm(987654, $this->stackid));
        $forum = $this->getDataGenerator()->create_module('forum', ['course' => $this->course->id]);
        $this->assertFalse(quiz_helper::question_belongs_to_cm((int) $forum->cmid, $this->stackid));
    }

    /**
     * An adaptive quiz owns the questions of its pool's categories, and none of another category.
     *
     * @return void
     */
    public function test_question_belongs_to_an_adaptive_quiz_pool(): void {
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $withstack = $this->pool_category();
        $tfonly = $this->pool_category();
        $elsewhere = $this->pool_category();
        $stack = $questions->create_question('stack', 'test3', ['category' => $withstack->id]);
        $questions->create_question('truefalse', null, ['category' => $tfonly->id]);
        $foreign = $questions->create_question('stack', 'test3', ['category' => $elsewhere->id]);

        $adaptive = $this->adaptivequiz([$withstack]);
        $this->assertTrue(quiz_helper::question_belongs_to_cm((int) $adaptive->id, (int) $stack->id));
        $this->assertFalse(quiz_helper::question_belongs_to_cm((int) $adaptive->id, (int) $foreign->id));
        $this->assertTrue(quiz_helper::adaptivequiz_has_stack_questions((int) $adaptive->instance));
        $this->assertFalse(quiz_helper::adaptivequiz_has_stack_questions(0));
        // A pool with a true/false question only holds no STACK question.
        $this->assertFalse(quiz_helper::adaptivequiz_has_stack_questions((int) $this->adaptivequiz([$tfonly])->instance));
    }

    /**
     * The page's question: by question id as by entry; a non-STACK question of the quiz is
     * refused with its own message.
     *
     * @return void
     */
    public function test_require_configurable_question(): void {
        $qbeid = (int) config_manager::resolve_qbeid($this->stackid);
        $this->assertSame($this->stackid, (int) quiz_helper::require_configurable_question(
            (int) $this->quiz->id,
            0,
            $this->stackid
        )->id);
        $this->assertSame($qbeid, (int) quiz_helper::require_configurable_question(
            (int) $this->quiz->id,
            $qbeid,
            0
        )->qbeid);
        try {
            quiz_helper::require_configurable_question((int) $this->quiz->id, 0, $this->tfid);
            $this->fail('a true/false question is not configurable');
        } catch (\moodle_exception $e) {
            $this->assertSame('notstackquestion', $e->errorcode);
        }
        try {
            quiz_helper::require_configurable_question((int) $this->quiz->id, 0, 0);
            $this->fail('no question is no question');
        } catch (\moodle_exception $e) {
            $this->assertSame('cannotresolveqbeid', $e->errorcode);
        }
    }

    /**
     * The slots of an attempt: STACK questions only, with their entries; an attempt of another
     * quiz or one that does not exist gives nothing.
     *
     * @return void
     */
    public function test_attempt_slots(): void {
        $user = $this->getDataGenerator()->create_user();
        $attempt = $this->getDataGenerator()->get_plugin_generator('mod_quiz')
            ->create_attempt($this->quiz->id, $user->id);
        $qbeid = (int) config_manager::resolve_qbeid($this->stackid);

        $slots = quiz_helper::load_attempt_stack_slots((int) $attempt->id, (int) $this->quiz->id);
        $this->assertSame([1 => $this->stackid], $slots['slotmap']);
        $this->assertSame([1 => $qbeid], $slots['qbeids']);
        $this->assertSame([$qbeid => $this->stackid], $slots['qbeidmap']);
        $this->assertSame((int) $attempt->uniqueid, $slots['usage']);
        // The second call of the request comes from the cache, the same answer.
        $this->assertSame($slots, quiz_helper::load_attempt_stack_slots((int) $attempt->id, (int) $this->quiz->id));
        // Without a quiz to check against, the attempt's own questions.
        $this->assertSame(
            [1 => $this->stackid],
            quiz_helper::load_attempt_stack_slots((int) $attempt->id)['slotmap']
        );

        $empty = ['slotmap' => [], 'qbeids' => [], 'qbeidmap' => []];
        $otherquiz = $this->getDataGenerator()->create_module('quiz', ['course' => $this->course->id]);
        $this->assertSame($empty, quiz_helper::load_attempt_stack_slots((int) $attempt->id, (int) $otherquiz->id));
        $this->assertSame($empty, quiz_helper::load_attempt_stack_slots(987654));
    }

    /**
     * can_configure: the module's write capability, access to the course and a visible module.
     *
     * @return void
     */
    public function test_can_configure(): void {
        $cmid = (int) $this->quiz->cmid;
        $teacher = $this->getDataGenerator()->create_user();
        $student = $this->getDataGenerator()->create_user();
        $this->getDataGenerator()->enrol_user($teacher->id, $this->course->id, 'editingteacher');
        $this->getDataGenerator()->enrol_user($student->id, $this->course->id, 'student');

        $this->setUser($teacher);
        $this->assertTrue(quiz_helper::can_configure($cmid));
        $this->assertTrue(quiz_helper::can_manage_quiz($cmid));
        $this->assertFalse(quiz_helper::can_configure(0));
        $this->assertFalse(quiz_helper::can_configure(987654));
        $forum = $this->getDataGenerator()->create_module('forum', ['course' => $this->course->id]);
        $this->assertFalse(quiz_helper::can_configure((int) $forum->cmid));

        $this->setUser($student);
        $this->assertFalse(quiz_helper::can_configure($cmid));

        // A user who holds the capability through a system role but is not in the course has no
        // way to open the page; the link is not offered.
        $outsider = $this->getDataGenerator()->create_user();
        $role = $this->getDataGenerator()->create_role();
        assign_capability('mod/quiz:manage', CAP_ALLOW, $role, \context_system::instance()->id);
        role_assign($role, $outsider->id, \context_system::instance()->id);
        $this->setUser($outsider);
        $this->assertTrue(has_capability('mod/quiz:manage', \context_module::instance($cmid)));
        $this->assertFalse(quiz_helper::can_configure($cmid));
    }

    /**
     * Return URLs: the page's own URL, or the activity's view page; only local URLs are kept.
     *
     * @return void
     */
    public function test_return_urls(): void {
        global $CFG, $PAGE;
        $cmid = (int) $this->quiz->cmid;
        $quizview = (new \moodle_url('/mod/quiz/view.php', ['id' => $cmid]))->out(false);
        $adaptiveview = (new \moodle_url('/mod/adaptivequiz/view.php', ['id' => $cmid]))->out(false);

        $PAGE = new \moodle_page();
        $this->assertSame($quizview, quiz_helper::get_return_url($cmid));
        $this->assertSame($adaptiveview, quiz_helper::get_return_url($cmid, 'adaptivequiz'));
        $PAGE->set_url('/mod/quiz/edit.php', ['cmid' => $cmid]);
        $this->assertSame($CFG->wwwroot . '/mod/quiz/edit.php?cmid=' . $cmid, quiz_helper::get_return_url($cmid));

        $this->assertSame(
            $CFG->wwwroot . '/mod/quiz/edit.php?cmid=5',
            quiz_helper::resolve_return_url('/mod/quiz/edit.php?cmid=5', $cmid)
        );
        $this->assertSame(
            $CFG->wwwroot . '/mod/quiz/edit.php?cmid=5',
            quiz_helper::resolve_return_url($CFG->wwwroot . '/mod/quiz/edit.php?cmid=5', $cmid)
        );
        foreach (
            ['', '   ', 'https://evil.example/x', '//evil.example/x', 'mod/quiz/edit.php',
                'javascript:alert(1)'] as $raw
        ) {
            $this->assertSame($quizview, quiz_helper::resolve_return_url($raw, $cmid), $raw);
        }
        $this->assertSame($adaptiveview, quiz_helper::resolve_return_url('', $cmid, 'adaptivequiz'));
    }

    /**
     * Does a quiz hold a STACK question: this one yes, an empty quiz and no quiz no.
     *
     * @return void
     */
    public function test_quiz_has_stack_questions(): void {
        $this->assertTrue(quiz_helper::quiz_has_stack_questions((int) $this->quiz->cmid));
        $empty = $this->getDataGenerator()->create_module('quiz', ['course' => $this->course->id]);
        $this->assertFalse(quiz_helper::quiz_has_stack_questions((int) $empty->cmid));
        $this->assertFalse(quiz_helper::quiz_has_stack_questions(987654));
        $this->assertSame(0, quiz_helper::get_quiz_instance_id(987654));
    }

    /**
     * Debug lines go to the error log on a developer site only.
     *
     * @return void
     */
    public function test_debug_lines_only_on_developer_sites(): void {
        global $CFG;
        $log = make_request_directory() . '/error.log';
        $previous = ini_set('error_log', $log);
        try {
            $CFG->debug = DEBUG_NORMAL;
            $CFG->debugdeveloper = false;
            quiz_helper::dbg('quiet');
            $CFG->debug = DEBUG_DEVELOPER;
            $CFG->debugdeveloper = true;
            quiz_helper::dbg('loud');
        } finally {
            ini_set('error_log', $previous);
        }
        $written = file_exists($log) ? file_get_contents($log) : '';
        $this->assertStringContainsString('[SME-HOOK] loud', $written);
        $this->assertStringNotContainsString('[SME-HOOK] quiet', $written);
    }
}
