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

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/webservice/tests/helpers.php');

/**
 * #126 AK10: the index semantics of a usage's slots for a field swapped in later.
 *
 * The answer comes from the usage (the question each slot holds now), only for the attempt's owner
 * or a reviewer, and holds the input names and STACK's two options - nothing else.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\external\get_subscripts
 */
final class get_subscripts_126_test extends \externallib_advanced_testcase {
    /** @var \stdClass Course. */
    private $course;
    /** @var \stdClass Quiz. */
    private $quiz;
    /** @var \stdClass Student who owns the attempt. */
    private $owner;
    /** @var int Usage id of the attempt. */
    private $usage = 9126;

    public function setUp(): void {
        global $DB;

        parent::setUp();
        $this->resetAfterTest();
        if (!$DB->get_manager()->table_exists('qtype_stack_inputs')) {
            $this->markTestSkipped('qtype_stack is not installed');
        }
        $gen = $this->getDataGenerator();
        $this->course = $gen->create_course();
        $this->quiz = $gen->create_module('quiz', ['course' => $this->course->id]);
        $this->owner = $gen->create_and_enrol($this->course, 'student');

        // Slot 1: two inputs, one with the option. Slot 2: a question without STACK inputs.
        $this->add_input(70101, 'ans1', 'algebraic', 'consolidatesubscripts', 1);
        $this->add_input(70101, 'ans2', 'textarea', '', 2);
        $this->attempt($this->owner->id, $this->usage, [1 => 70101, 2 => 70102]);
    }

    /**
     * A STACK input row.
     *
     * @param int $questionid Question id.
     * @param string $name Input name.
     * @param string $type Input type.
     * @param string $options Extra options.
     * @param int $insertstars insertstars.
     */
    private function add_input(int $questionid, string $name, string $type, string $options, int $insertstars): void {
        global $DB;
        $DB->insert_record('qtype_stack_inputs', (object) [
            'questionid' => $questionid, 'name' => $name, 'type' => $type, 'tans' => '1', 'boxsize' => 15,
            'strictsyntax' => 1, 'insertstars' => $insertstars, 'syntaxhint' => '', 'syntaxattribute' => 0,
            'forbidwords' => '', 'allowwords' => '', 'forbidfloat' => 1, 'requirelowestterms' => 0,
            'checkanswertype' => 0, 'mustverify' => 1, 'showvalidation' => 1, 'options' => $options,
        ]);
    }

    /**
     * A quiz attempt with its usage's slots.
     *
     * @param int $userid Owner.
     * @param int $usage Usage id.
     * @param int[] $slots Slot => question id.
     */
    private function attempt(int $userid, int $usage, array $slots): void {
        global $DB;
        $DB->insert_record('quiz_attempts', (object) [
            'quiz' => $this->quiz->id, 'userid' => $userid, 'attempt' => 1, 'uniqueid' => $usage, 'layout' => '1,2,0',
            'currentpage' => 0, 'preview' => 0, 'state' => 'inprogress', 'timestart' => time(), 'timefinish' => 0,
            'timemodified' => time(), 'timemodifiedoffline' => 0, 'sumgrades' => null,
        ]);
        foreach ($slots as $slot => $questionid) {
            $DB->insert_record('question_attempts', (object) [
                'questionusageid' => $usage, 'slot' => $slot, 'behaviour' => 'adaptive', 'questionid' => $questionid,
                'variant' => 1, 'maxmark' => 1, 'minfraction' => 0, 'maxfraction' => 1, 'flagged' => 0,
                'questionsummary' => '', 'rightanswer' => '', 'responsesummary' => '', 'timemodified' => time(),
            ]);
        }
    }

    /**
     * Call the function as the web service layer does.
     *
     * @param int $usage Usage id.
     * @param int[] $slots Slots.
     * @return array<mixed> Cleaned answer.
     */
    private function call(int $usage, array $slots): array {
        $result = get_subscripts::execute($usage, $slots);
        return \core_external\external_api::clean_returnvalue(get_subscripts::execute_returns(), $result);
    }

    public function test_the_owner_gets_the_questions_the_slots_hold_now(): void {
        $this->setUser($this->owner);
        $this->assertSame([
            ['slot' => 1, 'inputs' => [
                ['name' => 'ans1', 'consolidate' => true, 'insertstars' => 1],
                ['name' => 'ans2', 'consolidate' => false, 'insertstars' => 2],
            ]],
            ['slot' => 2, 'inputs' => []],
        ], $this->call($this->usage, [1, 2, 3]));
        // A slot the usage does not have is not answered; asking twice is asking once.
        $this->assertSame([['slot' => 2, 'inputs' => []]], $this->call($this->usage, [2, 2, 9]));
    }

    public function test_a_redone_slot_answers_for_its_new_question(): void {
        global $DB;
        $this->add_input(70103, 'ans1', 'algebraic', '', 1);
        $DB->set_field('question_attempts', 'questionid', 70103, ['questionusageid' => $this->usage, 'slot' => 1]);
        $this->setUser($this->owner);
        $expected = [['slot' => 1, 'inputs' => [['name' => 'ans1', 'consolidate' => false, 'insertstars' => 1]]]];
        $this->assertSame($expected, $this->call($this->usage, [1]));
    }

    public function test_another_student_gets_nothing_a_teacher_gets_the_answer(): void {
        $other = $this->getDataGenerator()->create_and_enrol($this->course, 'student');
        $this->setUser($other);
        $this->assertSame([], $this->call($this->usage, [1]));

        $teacher = $this->getDataGenerator()->create_and_enrol($this->course, 'editingteacher');
        $this->setUser($teacher);
        $this->assertCount(1, $this->call($this->usage, [1]));
    }

    public function test_an_unknown_usage_or_no_slots_gets_nothing(): void {
        $this->setUser($this->owner);
        $this->assertSame([], $this->call(987654, [1]));
        $this->assertSame([], $this->call($this->usage, []));
    }

    public function test_someone_outside_the_course_gets_nothing(): void {
        $stranger = $this->getDataGenerator()->create_user();
        $this->setUser($stranger);
        // The answer of an unknown usage (#175): no other tells that this one exists.
        $this->assertSame([], $this->call($this->usage, [1]));
    }
}
