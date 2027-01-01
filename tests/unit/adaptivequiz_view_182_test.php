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
 * An adaptive quiz tells the browser about the question its attempt page shows, and about nothing
 * else (#182).
 *
 * The overview and the attempt of mod_adaptivequiz have one page type, and the page address of the
 * attempt names the overview (with "cmid" on Moodle 4.5, with "id" on 5.3). Each case sets the page
 * up as the module does, runs both page hooks as Moodle does, and reads the runtime object out of
 * the page's code: usage id, slot and input name are different for every attempt here, so an empty
 * result cannot come from a broken fixture. The real pages are tested in
 * tests/playwright/adaptivequiz.spec.js.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\adaptivequiz_view
 * @covers     \local_stackmatheditor\hook_callbacks
 * @covers     \local_stackmatheditor\output\editor_injector
 * @covers     \local_stackmatheditor\external\get_subscripts
 */
final class adaptivequiz_view_182_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /** @var string Script that runs an attempt. */
    private const ATTEMPT = '/mod/adaptivequiz/attempt.php';

    /** @var string Script of the overview. */
    private const OVERVIEW = '/mod/adaptivequiz/view.php';

    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var \stdClass Adaptive quiz. */
    private \stdClass $adaptive;

    /** @var int[] STACK questions of the pool. */
    private array $questions = [];

    /**
     * A course with an adaptive quiz and two STACK questions; the editor on for the site.
     *
     * @return void
     */
    protected function setUp(): void {
        global $CFG;
        parent::setUp();
        $this->resetAfterTest();
        $this->use_real_cas();
        if (!file_exists($CFG->dirroot . '/mod/adaptivequiz/version.php')) {
            if (getenv('SME_REQUIRE_ADAPTIVEQUIZ') === '1') {
                $this->fail('SME_REQUIRE_ADAPTIVEQUIZ=1, but mod_adaptivequiz is not installed');
            }
            $this->markTestSkipped('mod_adaptivequiz is not installed on this site');
        }
        $this->setAdminUser();
        $this->course = $this->getDataGenerator()->create_course();
        $generator = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $generator->create_question_category(['contextid' => \context_course::instance($this->course->id)->id]);
        foreach ([1, 2] as $unused) {
            $this->questions[] = (int) $generator->create_question('stack', 'test3', ['category' => $category->id])->id;
        }
        $this->adaptive = $this->getDataGenerator()->create_module(
            'adaptivequiz',
            ['course' => $this->course->id, 'questionpool' => [(int) $category->id]]
        );
        set_config('enabled', 1, 'local_stackmatheditor');
    }

    /**
     * A student with a running attempt.
     *
     * @param int $questions Questions the attempt has had so far.
     * @return array{0: \stdClass, 1: int, 2: int} Student, question usage, attempt.
     */
    private function student_with_attempt(int $questions = 1): array {
        global $DB;
        $student = $this->getDataGenerator()->create_and_enrol($this->course, 'student');
        $usage = \question_engine::make_questions_usage_by_activity(
            'mod_adaptivequiz',
            \context_module::instance($this->adaptive->cmid)
        );
        $usage->set_preferred_behaviour('deferredfeedback');
        foreach (array_slice($this->questions, 0, $questions) as $questionid) {
            $usage->add_question(\question_bank::load_question($questionid));
        }
        $usage->start_all_questions();
        \question_engine::save_questions_usage_by_activity($usage);
        $record = ['instance' => $this->adaptive->id, 'userid' => $student->id, 'uniqueid' => $usage->get_id(),
            'attemptstate' => 'inprogress', 'timecreated' => time(), 'timemodified' => time()];
        foreach ($DB->get_columns('adaptivequiz_attempt') as $name => $column) {
            if (!isset($record[$name]) && $name !== 'id' && $column->not_null && !$column->has_default) {
                $record[$name] = in_array($column->meta_type, ['C', 'X'], true) ? '' : 0;
            }
        }
        $id = (int) $DB->insert_record('adaptivequiz_attempt', (object) $record);
        return [$student, (int) $usage->get_id(), $id];
    }

    /**
     * What the page tells the browser: null without any script of the editor, otherwise the usage
     * and the slots it knows inputs of.
     *
     * @param string $script Script Moodle runs.
     * @param string $param Name of the course module in the request, 'cmid' for attempt.php or 'id'.
     * @param string $address Page address the script set.
     * @param string $addressparam Name of the course module in that address.
     * @param string $pagetype Type of the page.
     * @return array{usage: ?int, slots: int[]}|null
     */
    private function page(
        string $script,
        string $param = 'cmid',
        string $address = self::OVERVIEW,
        string $addressparam = 'cmid',
        string $pagetype = adaptivequiz_view::PAGE_TYPE
    ): ?array {
        global $PAGE, $SCRIPT;
        [$savedget, $savedscript] = [$_GET, $SCRIPT];
        [$course, $cm] = get_course_and_cm_from_cmid((int) $this->adaptive->cmid, 'adaptivequiz');
        $PAGE = new \moodle_page();
        $PAGE->set_cm($cm, $course);
        $PAGE->set_url($address, [$addressparam => $cm->id]);
        $PAGE->set_pagetype($pagetype);
        $_GET = [$param => $cm->id];
        $SCRIPT = $script;
        try {
            $renderer = $PAGE->get_renderer('core');
            hook_callbacks::before_top_of_body(new \core\hook\output\before_standard_top_of_body_html_generation($renderer));
            hook_callbacks::before_footer(new \core\hook\output\before_footer_html_generation($renderer));
        } finally {
            [$_GET, $SCRIPT] = [$savedget, $savedscript];
        }
        $js = $PAGE->requires->get_end_code();
        if (!str_contains($js, 'local_stackmatheditor')) {
            return null;
        }
        $this->assertSame(1, preg_match('/el\.id = "sme-runtime"; el\.textContent = ("(?:[^"\\\\]|\\\\.)*");/', $js, $m));
        $runtime = json_decode(json_decode($m[1]), true);
        return ['usage' => $runtime['subscriptsUsage'], 'slots' => array_map('intval', array_keys($runtime['slotInsertStars']))];
    }

    /**
     * The attempt page, on both versions of the module: the user's own usage and its newest slot, and
     * the same answer from the web service.
     *
     * @return void
     */
    public function test_the_attempt_page_knows_its_question(): void {
        [$first, $firstusage] = $this->student_with_attempt();
        [$second, $secondusage] = $this->student_with_attempt(2);
        $this->assertNotSame($firstusage, $secondusage);
        foreach (['cmid', 'id'] as $addressparam) {
            $this->setUser($first);
            $this->assertSame(
                ['usage' => $firstusage, 'slots' => [1]],
                $this->page(self::ATTEMPT, 'cmid', self::OVERVIEW, $addressparam)
            );
            // The second student's attempt has moved on to its second question.
            $this->setUser($second);
            $this->assertSame(
                ['usage' => $secondusage, 'slots' => [2]],
                $this->page(self::ATTEMPT, 'cmid', self::OVERVIEW, $addressparam)
            );
        }
        // A version of the module that gives the attempt page its own address.
        $this->assertSame(['usage' => $secondusage, 'slots' => [2]], $this->page(self::ATTEMPT, 'cmid', self::ATTEMPT));
        $this->assertSame([2], array_column(get_subscripts::execute($secondusage, [1, 2]), 'slot'));
        $this->assertSame([], get_subscripts::execute($firstusage, [1]), 'the attempt of another student');
    }

    /**
     * The script alone is not enough: a page of another type, or one that has no address yet, is not
     * the attempt page. Asking a page for an address it does not have would be a debugging message.
     *
     * @return void
     */
    public function test_script_type_and_address_belong_together(): void {
        global $SCRIPT;
        $saved = $SCRIPT;
        $SCRIPT = self::ATTEMPT;
        try {
            $page = new \moodle_page();
            $page->set_context(\context_system::instance());
            $page->set_pagetype(adaptivequiz_view::PAGE_TYPE);
            $this->assertFalse(adaptivequiz_view::is_attempt_page($page), 'no address');
            $this->assertDebuggingNotCalled();
            $page->set_url(self::OVERVIEW);
            $this->assertTrue(adaptivequiz_view::is_attempt_page($page));
            $page->set_pagetype('mod-adaptivequiz-report');
            $this->assertFalse(adaptivequiz_view::is_attempt_page($page), 'another page type');
            $page->set_pagetype(adaptivequiz_view::PAGE_TYPE);
            $page->set_url('/course/view.php');
            $this->assertFalse(adaptivequiz_view::is_attempt_page($page), 'another address');
        } finally {
            $SCRIPT = $saved;
        }
    }

    /**
     * The overview, whatever the request says: no script and no data of the running attempt.
     *
     * @return void
     */
    public function test_the_overview_says_nothing_about_a_running_attempt(): void {
        [$student] = $this->student_with_attempt();
        $this->setUser($student);
        $this->assertNull($this->page(self::OVERVIEW, 'id'));
        $this->assertNull($this->page(self::OVERVIEW, 'cmid'));
        $this->setAdminUser();
        $this->assertNull($this->page(self::OVERVIEW, 'cmid'));
    }

    /**
     * The error page that takes the place of a refused attempt says nothing either.
     *
     * @return void
     */
    public function test_the_error_page_says_nothing(): void {
        [$student] = $this->student_with_attempt();
        $this->setUser($student);
        $this->assertNull($this->page(self::ATTEMPT, 'cmid', '/'));
        // Another type of page under the script of the attempt.
        $this->assertNull($this->page(self::ATTEMPT, 'cmid', self::OVERVIEW, 'cmid', 'mod-adaptivequiz-attemptfinished'));
    }

    /**
     * A running attempt from before does not outlive the right to it: the capability, the access to
     * the activity, the enrolment, the state of the attempt. Each time the right comes back, so does
     * the question.
     *
     * @return void
     */
    public function test_a_running_attempt_needs_the_right_to_attempt(): void {
        global $DB;
        [$student, $usage, $attemptid] = $this->student_with_attempt();
        $context = \context_module::instance($this->adaptive->cmid);
        $role = (int) $DB->get_field('role', 'id', ['shortname' => 'student']);
        $this->setUser($student);
        $allowed = ['usage' => $usage, 'slots' => [1]];
        $refused = ['usage' => null, 'slots' => []];
        $ask = fn(): array => array_column(get_subscripts::execute($usage, [1]), 'slot');
        $this->assertSame($allowed, $this->page(self::ATTEMPT));

        assign_capability('mod/adaptivequiz:attempt', CAP_PROHIBIT, $role, $context->id, true);
        accesslib_clear_all_caches_for_unit_testing();
        $this->assertSame($refused, $this->page(self::ATTEMPT), 'the right to attempt is gone');
        $this->assertSame([], $ask());
        unassign_capability('mod/adaptivequiz:attempt', $role, $context->id);
        accesslib_clear_all_caches_for_unit_testing();
        $this->assertSame($allowed, $this->page(self::ATTEMPT));
        $this->assertSame([1], $ask());

        set_coursemodule_visible($this->adaptive->cmid, 0);
        $this->assertSame($refused, $this->page(self::ATTEMPT), 'the activity is hidden');
        $this->assertSame([], $ask());
        set_coursemodule_visible($this->adaptive->cmid, 1);
        $this->assertSame($allowed, $this->page(self::ATTEMPT));

        $DB->set_field('adaptivequiz_attempt', 'attemptstate', 'complete', ['id' => $attemptid]);
        $this->assertSame($refused, $this->page(self::ATTEMPT), 'the attempt is finished');
        $this->assertSame([], $ask());

        // The activity itself is gone, its course module and the attempt are left.
        $DB->set_field('adaptivequiz_attempt', 'attemptstate', 'inprogress', ['id' => $attemptid]);
        $this->assertSame([1], $ask());
        $attempt = $DB->get_record('adaptivequiz_attempt', ['id' => $attemptid], '*', MUST_EXIST);
        $this->assertSame([1], adaptivequiz_view::accessible_slots($attempt, $context));
        $DB->delete_records('adaptivequiz', ['id' => $this->adaptive->id]);
        $this->assertSame([], adaptivequiz_view::accessible_slots($attempt, $context));
    }

    /**
     * Who else opens the pages while a student's attempt runs: the attempt page answers for one's own
     * attempt only, whatever the role, and an enrolment that is suspended or ended opens nothing.
     *
     * @return void
     */
    public function test_other_people_and_ended_enrolments(): void {
        global $DB;
        [$student, $usage, $attemptid] = $this->student_with_attempt();
        $refused = ['usage' => null, 'slots' => []];
        $ask = fn(): array => array_column(get_subscripts::execute($usage, [1]), 'slot');
        foreach (['student' => [], 'teacher' => [], 'editingteacher' => [1], 'manager' => [1]] as $role => $slots) {
            $this->setUser($this->getDataGenerator()->create_and_enrol($this->course, $role));
            $this->assertSame($refused, $this->page(self::ATTEMPT), $role);
            $this->assertNull($this->page(self::OVERVIEW), $role);
            // The module's own report shows the attempt to who has its capability; the web service follows that.
            $this->assertSame($slots, $ask(), $role);
        }
        $this->setUser($this->getDataGenerator()->create_user());
        $this->assertSame($refused, $this->page(self::ATTEMPT), 'not enrolled');
        $this->assertSame([], $ask(), 'not enrolled');
        $this->setGuestUser();
        $this->assertSame($refused, $this->page(self::ATTEMPT), 'guest');
        $this->assertSame([], $ask(), 'guest');

        // The student with the running attempt.
        $enrolment = ['userid' => $student->id, 'enrolid' => $DB->get_field(
            'enrol',
            'id',
            ['courseid' => $this->course->id, 'enrol' => 'manual'],
            MUST_EXIST
        )];
        $DB->set_field('user_enrolments', 'status', ENROL_USER_SUSPENDED, $enrolment);
        $this->setUser($student);
        $this->assertSame($refused, $this->page(self::ATTEMPT), 'suspended');
        $this->assertSame([], $ask(), 'suspended');
        $DB->set_field('user_enrolments', 'status', ENROL_USER_ACTIVE, $enrolment);
        $this->setUser($student);
        $this->assertSame(['usage' => $usage, 'slots' => [1]], $this->page(self::ATTEMPT), 'active again');
        $this->assertSame([1], $ask(), 'active again');
        $this->assertTrue($DB->record_exists('adaptivequiz_attempt', ['id' => $attemptid, 'attemptstate' => 'inprogress']));
    }

    /**
     * The teacher lowers the number of attempts allowed below what the student has finished: the
     * module refuses the attempt that still runs.
     *
     * @return void
     */
    public function test_no_attempt_left(): void {
        global $DB;
        [$student, $usage, $attemptid] = $this->student_with_attempt();
        $finished = $DB->get_record('adaptivequiz_attempt', ['id' => $attemptid], '*', MUST_EXIST);
        $finished->attemptstate = 'complete';
        $finished->uniqueid = $usage + 1000;
        $DB->insert_record('adaptivequiz_attempt', $finished);
        $this->setUser($student);
        foreach ([0 => [1], 1 => [], 2 => [1]] as $allowed => $slots) {
            $DB->set_field('adaptivequiz', 'attempts', $allowed, ['id' => $this->adaptive->id]);
            $shown = ['usage' => $slots ? $usage : null, 'slots' => $slots];
            $this->assertSame($shown, $this->page(self::ATTEMPT), (string) $allowed);
            $this->assertSame($slots, array_column(get_subscripts::execute($usage, [1]), 'slot'), (string) $allowed);
        }
    }

    /**
     * An activity with a password: before it is entered the attempt page shows a form and no question.
     *
     * @return void
     */
    public function test_the_password_comes_first(): void {
        global $DB, $SESSION;
        [$student, $usage] = $this->student_with_attempt();
        $DB->set_field('adaptivequiz', 'password', 'secret', ['id' => $this->adaptive->id]);
        $this->setUser($student);
        $this->assertSame(['usage' => null, 'slots' => []], $this->page(self::ATTEMPT));
        $this->assertSame([], get_subscripts::execute($usage, [1]));
        $SESSION->passwordcheckedadpq = [$this->adaptive->id => true];
        $this->assertSame(['usage' => $usage, 'slots' => [1]], $this->page(self::ATTEMPT));
        $this->assertSame([1], array_column(get_subscripts::execute($usage, [1]), 'slot'));
    }

    /**
     * An attempt without a question yet, and a user without an attempt: no slot.
     *
     * @return void
     */
    public function test_no_question_yet(): void {
        global $DB;
        [$student, , $attemptid] = $this->student_with_attempt();
        $DB->set_field('adaptivequiz_attempt', 'uniqueid', 0, ['id' => $attemptid]);
        $this->setUser($student);
        $this->assertSame(['usage' => null, 'slots' => []], $this->page(self::ATTEMPT));
        $this->setUser($this->getDataGenerator()->create_and_enrol($this->course, 'student'));
        $this->assertSame(['usage' => null, 'slots' => []], $this->page(self::ATTEMPT));
    }

    /**
     * Two running attempts of one student, as a double click on "Start" leaves them: the runtime data
     * belongs to the attempt the module itself takes, whichever of the two was changed last, and also when
     * both were changed in the same second and the database alone decides (whichever row was written last).
     *
     * @return void
     */
    public function test_two_running_attempts_follow_the_module(): void {
        global $DB;
        [$student, $firstusage, $firstid] = $this->student_with_attempt();
        [$other, $secondusage, $secondid] = $this->student_with_attempt(2);
        $DB->set_field('adaptivequiz_attempt', 'userid', $student->id, ['id' => $secondid]);
        $this->assertNotSame($student->id, $other->id);
        $this->setUser($student);
        $activity = $DB->get_record('adaptivequiz', ['id' => $this->adaptive->id], '*', MUST_EXIST);
        $shown = [$firstusage => [1], $secondusage => [2]];
        $orders = [[$firstid, $secondid, 1000], [$secondid, $firstid, 1000], [$firstid, $secondid, 2000],
            [$secondid, $firstid, 2000]];
        foreach ($orders as [$newer, $older, $time]) {
            $DB->set_field('adaptivequiz_attempt', 'timemodified', 2000, ['id' => $newer]);
            $DB->set_field('adaptivequiz_attempt', 'timemodified', $time, ['id' => $older]);
            $usage = $this->usage_of_the_module($activity, (int) $student->id);
            $this->assertSame(['usage' => $usage, 'slots' => $shown[$usage]], $this->page(self::ATTEMPT));
        }
    }

    /**
     * The question usage of the running attempt the installed version of the module takes.
     *
     * @param \stdClass $activity Row of adaptivequiz.
     * @param int $userid Student.
     * @return int
     */
    private function usage_of_the_module(\stdClass $activity, int $userid): int {
        $old = '\\mod_adaptivequiz\\local\\attempt\\attempt';
        if (method_exists($old, 'find_in_progress_for_user')) {
            $record = $old::find_in_progress_for_user($activity, $userid)->read_attempt_data();
            // The module reads one record where there are two; Moodle says so.
            $this->assertDebuggingCalled();
            return (int) $record->uniqueid;
        }
        $new = '\\mod_adaptivequiz\\local\\attempt';
        return (int) (new $new($activity, $userid))->get_attempt()->uniqueid;
    }
}
