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

/**
 * #152: whose attempts get_subscripts answers for - the activity's own rule, group modes included.
 *
 * Real quiz attempts, started by the students through mod_quiz; the reviewer is Moodle's
 * non-editing teacher, who has the report capability and no access to all groups. Every case
 * compares the answer's data, and with quiz_attempt::is_review_allowed(), which review.php asks.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\external\get_subscripts
 */
final class attempt_access_152_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var \stdClass STACK question of the quiz. */
    private \stdClass $question;

    /** @var int[] Group name => id; A and B are in the grouping, C is not. */
    private array $groups;

    /** @var int Grouping with the groups A and B. */
    private int $grouping;

    protected function setUp(): void {
        global $CFG;
        parent::setUp();
        $this->resetAfterTest();
        $this->use_real_cas();
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        require_once($CFG->dirroot . '/group/lib.php');
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $this->course = $generator->create_course();
        foreach (['A', 'B', 'C'] as $name) {
            $this->groups[$name] = (int) $generator->create_group(['courseid' => $this->course->id, 'name' => $name])->id;
        }
        $this->grouping = (int) $generator->create_grouping(['courseid' => $this->course->id])->id;
        groups_assign_grouping($this->grouping, $this->groups['A']);
        groups_assign_grouping($this->grouping, $this->groups['B']);
        $questions = $generator->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($this->course->id)->id]);
        $this->question = $questions->create_question('stack', 'test3', ['category' => $category->id]);
    }

    /**
     * A user of the course, in some groups.
     *
     * @param string $role Role short name.
     * @param string[] $groups Group names.
     * @return \stdClass User.
     */
    private function user(string $role, array $groups): \stdClass {
        $user = $this->getDataGenerator()->create_and_enrol($this->course, $role);
        foreach ($groups as $name) {
            groups_add_member($this->groups[$name], $user->id);
        }
        return $user;
    }

    /**
     * A quiz with the STACK question and one student's attempt at it.
     *
     * @param int $groupmode NOGROUPS, SEPARATEGROUPS or VISIBLEGROUPS.
     * @param bool $grouping Whether the quiz uses the grouping.
     * @param \stdClass $student Student.
     * @return \stdClass The attempt.
     */
    private function attempt(int $groupmode, bool $grouping, \stdClass $student): \stdClass {
        $this->setAdminUser();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $this->course->id, 'groupmode' => $groupmode,
            'groupingid' => $grouping ? $this->grouping : 0]);
        quiz_add_quiz_question($this->question->id, $quiz, 0, 1);
        \mod_quiz\quiz_settings::create($quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
        $this->setUser($student);
        return $this->getDataGenerator()->get_plugin_generator('mod_quiz')->create_attempt($quiz->id, $student->id);
    }

    /**
     * What the service returns for slot 1, cleaned as the web service layer does.
     *
     * @param int $usage Usage id.
     * @return array<mixed> Answer.
     */
    private function answer(int $usage): array {
        return \core_external\external_api::clean_returnvalue(
            get_subscripts::execute_returns(),
            get_subscripts::execute($usage, [1])
        );
    }

    /**
     * Names of the question's STACK inputs in an answer.
     *
     * @param array $answer Answer of the service.
     * @return string[] Names, sorted; none for the empty answer.
     */
    private function names(array $answer): array {
        $names = $answer ? array_column($answer[0]['inputs'], 'name') : [];
        sort($names);
        return $names;
    }

    /**
     * Reviewers of someone else's quiz attempt; the student is in group A (and in C where said).
     *
     * @return array<string, array>
     */
    public static function reviewers(): array {
        return [
            // Role, reviewer's groups, student's groups, group mode, grouping, answered.
            'separate, same group' => ['teacher', ['A'], ['A'], SEPARATEGROUPS, false, true],
            'separate, another group' => ['teacher', ['B'], ['A'], SEPARATEGROUPS, false, false],
            'separate, reviewer in no group' => ['teacher', [], ['A'], SEPARATEGROUPS, false, false],
            'separate, student in no group' => ['teacher', ['A'], [], SEPARATEGROUPS, false, false],
            'separate, nobody in a group' => ['teacher', [], [], SEPARATEGROUPS, false, false],
            'separate, one of several groups in common' => ['teacher', ['A', 'B'], ['B', 'C'], SEPARATEGROUPS, false, true],
            'separate, common group within the grouping' => ['teacher', ['A'], ['A', 'C'], SEPARATEGROUPS, true, true],
            'separate, common group outside the grouping' => ['teacher', ['B', 'C'], ['A', 'C'], SEPARATEGROUPS, true, false],
            'separate, access to all groups' => ['editingteacher', [], ['A'], SEPARATEGROUPS, false, true],
            'visible groups, another group' => ['teacher', ['B'], ['A'], VISIBLEGROUPS, false, true],
            'no groups' => ['teacher', [], [], NOGROUPS, false, true],
            'a fellow student, no groups' => ['student', [], [], NOGROUPS, false, false],
            'a fellow student of the same group' => ['student', ['A'], ['A'], SEPARATEGROUPS, false, false],
        ];
    }

    /**
     * Someone else's quiz attempt is answered for exactly where the quiz allows its review.
     *
     * @dataProvider reviewers
     * @param string $role Reviewer's role.
     * @param string[] $reviewergroups Reviewer's groups.
     * @param string[] $studentgroups Student's groups.
     * @param int $groupmode Group mode of the quiz.
     * @param bool $grouping Whether the quiz uses the grouping.
     * @param bool $expected Whether there is an answer.
     * @return void
     */
    public function test_review_of_a_quiz_attempt(
        string $role,
        array $reviewergroups,
        array $studentgroups,
        int $groupmode,
        bool $grouping,
        bool $expected
    ): void {
        $student = $this->user('student', $studentgroups);
        $attempt = $this->attempt($groupmode, $grouping, $student);
        $own = $this->answer((int) $attempt->uniqueid);
        $this->assertNotSame([], $this->names($own), 'the owner is answered');

        $this->setUser($this->user($role, $reviewergroups));
        $this->assertSame(
            $expected,
            (bool) \mod_quiz\quiz_attempt::create((int) $attempt->id)->is_review_allowed(),
            'the case says what Moodle says'
        );
        $this->assertSame($expected ? $own : [], $this->answer((int) $attempt->uniqueid));
        $this->assertDebuggingNotCalled();
    }

    /**
     * The group mode the course forces applies, as in the quiz.
     *
     * @return void
     */
    public function test_forced_course_group_mode(): void {
        global $DB;
        $student = $this->user('student', ['A']);
        $attempt = $this->attempt(NOGROUPS, false, $student);
        $DB->update_record('course', ['id' => $this->course->id, 'groupmode' => SEPARATEGROUPS, 'groupmodeforce' => 1]);
        rebuild_course_cache($this->course->id, true);
        $this->setUser($this->user('teacher', ['B']));
        $this->assertSame([], $this->answer((int) $attempt->uniqueid));
        $this->setUser($this->user('teacher', ['A']));
        $this->assertNotSame([], $this->names($this->answer((int) $attempt->uniqueid)));
    }

    /**
     * A refused attempt and an unknown one give the same answer: nothing tells them apart.
     *
     * @return void
     */
    public function test_a_refused_attempt_looks_like_an_unknown_one(): void {
        $attempt = $this->attempt(SEPARATEGROUPS, false, $this->user('student', ['A']));
        $this->setUser($this->user('teacher', ['B']));
        $this->assertSame($this->answer((int) $attempt->uniqueid + 100000), $this->answer((int) $attempt->uniqueid));
    }

    /**
     * A usage of another component - a question preview - is answered for nobody, not even its user.
     *
     * @return void
     */
    public function test_a_usage_that_is_no_attempt(): void {
        $quba = \question_engine::make_questions_usage_by_activity('core_question_preview', \context_system::instance());
        $quba->set_preferred_behaviour('deferredfeedback');
        $slot = $quba->add_question(\question_bank::load_question($this->question->id));
        $quba->start_question($slot);
        \question_engine::save_questions_usage_by_activity($quba);
        $this->assertSame([], $this->answer((int) $quba->get_id()));
    }

    /**
     * People outside the course - guest, a user of another course - get the answer of an unknown
     * usage (#175; until 1.4.0 the login check's exception, which an unknown usage did not give).
     *
     * @return void
     */
    public function test_people_outside_the_course(): void {
        $attempt = $this->attempt(NOGROUPS, false, $this->user('student', []));
        $elsewhere = $this->getDataGenerator()->create_and_enrol($this->getDataGenerator()->create_course(), 'editingteacher');
        foreach (['guest' => guest_user(), 'teacher of another course' => $elsewhere] as $who => $user) {
            $this->setUser($user);
            $this->assertSame([], $this->answer((int) $attempt->uniqueid), $who);
            $this->assertSame([], $this->answer((int) $attempt->uniqueid + 100000), $who);
        }
    }

    /**
     * An adaptive quiz follows its own review page: the report capability, whatever the groups.
     *
     * @return void
     */
    public function test_adaptive_quiz_attempts(): void {
        global $CFG, $DB;
        if (!file_exists($CFG->dirroot . '/mod/adaptivequiz/version.php')) {
            if (getenv('SME_REQUIRE_ADAPTIVEQUIZ') === '1') {
                $this->fail('SME_REQUIRE_ADAPTIVEQUIZ=1, but mod_adaptivequiz is not installed');
            }
            $this->markTestSkipped('mod_adaptivequiz is not installed on this site');
        }
        // The rule the service repeats: the page that shows the whole attempt asks for this alone.
        $page = file_get_contents($CFG->dirroot . '/mod/adaptivequiz/reviewattempt.php');
        $this->assertStringContainsString("require_capability('mod/adaptivequiz:viewreport', \$context)", $page);
        $this->assertStringNotContainsString('groups_', $page);

        $category = $DB->get_field_sql(
            'SELECT qbe.questioncategoryid FROM {question_bank_entries} qbe
               JOIN {question_versions} qv ON qv.questionbankentryid = qbe.id WHERE qv.questionid = ?',
            [$this->question->id]
        );
        $adaptive = $this->getDataGenerator()->create_module('adaptivequiz', ['course' => $this->course->id,
            'questionpool' => [(int) $category], 'groupmode' => SEPARATEGROUPS]);
        $student = $this->user('student', ['A']);
        $quba = \question_engine::make_questions_usage_by_activity(
            'mod_adaptivequiz',
            \context_module::instance($adaptive->cmid)
        );
        $quba->set_preferred_behaviour('deferredfeedback');
        $quba->start_question($quba->add_question(\question_bank::load_question($this->question->id)));
        \question_engine::save_questions_usage_by_activity($quba);
        $usage = (int) $quba->get_id();
        $DB->insert_record('adaptivequiz_attempt', (object) ['instance' => $adaptive->id, 'userid' => $student->id,
            'uniqueid' => $usage, 'attemptstate' => 'inprogress', 'attemptstopcriteria' => '', 'timecreated' => 1,
            'timemodified' => 1]);

        $this->setUser($student);
        $own = $this->answer($usage);
        $this->assertNotSame([], $this->names($own));
        $this->setUser($this->user('student', ['A']));
        $this->assertSame([], $this->answer($usage), 'a fellow student');
        // A reviewer of another group, without access to all groups: first without the capability.
        $reviewer = $this->user('teacher', ['B']);
        $context = \context_module::instance($adaptive->cmid);
        $this->setUser($reviewer);
        $this->assertFalse(has_capability('mod/adaptivequiz:viewreport', $context));
        $this->assertSame([], $this->answer($usage));
        $role = $DB->get_field('role', 'id', ['shortname' => 'teacher']);
        assign_capability('mod/adaptivequiz:viewreport', CAP_ALLOW, $role, $context->id);
        $this->assertFalse(has_capability('moodle/site:accessallgroups', $context));
        $this->assertSame($own, $this->answer($usage), 'who may open reviewattempt.php');

        // A module version that does not know the report capability: nobody sees somebody else's attempt by it,
        // and the student keeps their own question.
        $DB->delete_records('capabilities', ['name' => 'mod/adaptivequiz:viewreport']);
        \cache::make('core', 'capabilities')->purge();
        $this->assertNull(get_capability_info('mod/adaptivequiz:viewreport'));
        $this->assertSame([], $this->answer($usage), 'without the capability the report is nobody\'s');
        $this->setUser($student);
        $this->assertSame($own, $this->answer($usage));
        $this->assertDebuggingNotCalled();
    }
}
