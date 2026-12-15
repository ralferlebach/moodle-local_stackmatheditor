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

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->libdir . '/questionlib.php');
require_once($CFG->dirroot . '/question/type/stack/tests/fixtures/test_base.php');
require_once($CFG->dirroot . '/question/type/stack/tests/helper.php');
require_once($CFG->dirroot . '/question/type/stack/stack/input/factory.class.php');
require_once($CFG->dirroot . '/question/type/stack/tests/fixtures/test_maxima_configuration.php');
require_once($CFG->dirroot . '/question/type/stack/stack/cas/connectorhelper.class.php');

/**
 * #126 with the real STACK and Maxima: native validation (D02) and grading (D03).
 *
 * The editor sends an index as x_1 and leaves digits on the line where STACK would read them
 * differently. These cases check that contract against STACK itself, not against converter
 * strings:
 *
 * - D02: for every insertstars value, consolidatesubscripts on/off/missing and the atoms of the
 *   issue's table, STACK's validated CAS atom of the typed answer (x1) and of what the editor sends
 *   (x_1) - equal exactly where stack_inputs::SUBSCRIPT_SAFE_INSERTSTARS says the editor may draw
 *   an index; never equal with the option off; function names, letter indices and numbers are not
 *   consolidated; allowed and forbidden words are STACK's verdict for both spellings alike.
 * - D03: a PRT with the teacher answer x1 grades x_1 and x1 alike with the option on, apart with
 *   it off; leading zeros and letter indices are kept; the grade is the same with the editor on
 *   and off (control: the editor adds nothing on the server).
 *
 * Without a configured CAS the test skips, unless SME_REQUIRE_CAS=1.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @coversNothing
 */
final class subscripts_126_cas_test extends \qtype_stack_walkthrough_test_base {
    /**
     * Connect the CAS, with STACK's result cache in the test database (see native_types_contract_test).
     *
     * @return void
     */
    public function setUp(): void {
        parent::setUp();
        $configured = defined('QTYPE_STACK_TEST_CONFIG_PLATFORM') && QTYPE_STACK_TEST_CONFIG_PLATFORM !== 'none';
        if (!$configured || !\qtype_stack_test_config::is_test_config_available()) {
            if (getenv('SME_REQUIRE_CAS') === '1') {
                $this->fail('SME_REQUIRE_CAS=1, but no STACK CAS is configured for PHPUnit.');
            }
            $this->markTestSkipped('No STACK CAS configured for PHPUnit.');
        }
        $this->resetAfterTest();
        \stack_utils::clear_config_cache();
        \qtype_stack_test_config::setup_test_maxima_connection();
        set_config('casresultscache', 'db', 'qtype_stack');
        \stack_utils::clear_config_cache();
        self::reset_stack_connection_settings();
    }

    /**
     * Drop the per-process STACK settings again for the next test.
     *
     * @return void
     */
    protected function tearDown(): void {
        self::reset_stack_connection_settings();
        parent::tearDown();
    }

    /**
     * Forget the copy of the STACK settings that stack_connection_helper keeps per process.
     *
     * @return void
     */
    private static function reset_stack_connection_settings(): void {
        $settings = new \ReflectionProperty('stack_connection_helper', 'config');
        $settings->setValue(null, null);
    }

    /**
     * STACK's validation of one answer.
     *
     * @param string $type Input type.
     * @param string $answer Answer as sent.
     * @param int $insertstars insertstars value.
     * @param string $options Extra options.
     * @param array $more More input parameters (allowWords, forbidWords).
     * @return array{0: string, 1: string} Status and validated CAS expression.
     */
    private function validate(string $type, string $answer, int $insertstars, string $options, array $more = []): array {
        $el = \stack_input_factory::make($type, 'ans1', 'x');
        $el->set_parameter('insertStars', $insertstars);
        foreach ($more as $param => $value) {
            $el->set_parameter($param, $value);
        }
        if ($options !== '') {
            $el->set_parameter('options', $options);
        }
        $security = new \stack_cas_security($type === 'units');
        $state = $el->validate_student_response(['ans1' => $answer], new \stack_options(), 'x', $security);
        return [$state->status, (string) $state->contentsmodified];
    }

    /**
     * D02: typed atom and sent index against STACK, every insertstars value, option on/off/missing.
     *
     * @return void
     */
    public function test_typed_and_sent_atoms_against_stack(): void {
        // Typed on the line => what the editor sends when it draws an index.
        // Several atoms in one answer: one validation per spelling and mode.
        $typed = 'x1+x12+x01+ab1+omega2+e1';
        $sent = 'x_1+x_12+x_01+ab_1+omega_2+e_1';
        foreach (range(0, 7) as $stars) {
            $on = [$this->validate('algebraic', $typed, $stars, 'consolidatesubscripts'),
                $this->validate('algebraic', $sent, $stars, 'consolidatesubscripts')];
            if (in_array($stars, stack_inputs::SUBSCRIPT_SAFE_INSERTSTARS, true)) {
                $this->assertSame(['valid', $on[0][1]], $on[1], "insertstars $stars: STACK must read both spellings alike");
            }
            foreach (['', 'consolidatesubscripts:false'] as $off) {
                $this->assertNotSame(
                    $this->validate('algebraic', $typed, $stars, $off)[1],
                    $this->validate('algebraic', $sent, $stars, $off)[1],
                    "insertstars $stars, option '$off': x1 and x_1 stay different"
                );
            }
            // The single-character modes are why the editor leaves typed digits alone there.
            if (in_array($stars, [2, 5, 7], true)) {
                $this->assertNotSame(
                    $this->validate('algebraic', 'x1', $stars, 'consolidatesubscripts')[1],
                    $this->validate('algebraic', 'x_1', $stars, 'consolidatesubscripts')[1],
                    "insertstars $stars: STACK reads x1 as x*1, but x_1 as x1"
                );
            }
        }
        // Only whole non-function atoms are consolidated by STACK: what the editor never changes.
        // (STACK rejects the unknown function f_1, and does not rename it to f1.)
        $this->assertSame('f_1(x)', $this->validate('algebraic', 'f_1(x)', 1, 'consolidatesubscripts')[1]);
        $this->assertSame(['valid', 'x_y'], $this->validate('algebraic', 'x_y', 1, 'consolidatesubscripts'));
        $this->assertSame(['valid', 'U_max'], $this->validate('algebraic', 'U_max', 1, 'consolidatesubscripts'));
        $this->assertSame(['valid', 'x_1_2'], $this->validate('algebraic', 'x_1_2', 1, 'consolidatesubscripts'));
        $this->assertSame(['valid', 'x01'], $this->validate('algebraic', 'x_01', 1, 'consolidatesubscripts'));
    }

    /**
     * D02: forbidden and allowed words are STACK's verdict, for both spellings alike.
     *
     * Every safe insertstars mode, word lists naming the typed or the indexed spelling, both,
     * a longer atom, and a word that is part of an atom: the status and the validated expression
     * of what the student types (x1) and of what the editor sends (x_1) are the same. The editor
     * neither widens nor narrows the author's lists (no own whitelist, no length rule).
     *
     * @return void
     */
    public function test_word_lists_stay_stacks(): void {
        $lists = [
            [], ['forbidWords' => 'x1'], ['forbidWords' => 'x_1'], ['allowWords' => 'x1'], ['allowWords' => 'x_1'],
            ['forbidWords' => 'x1, x_1'], ['forbidWords' => 'abc12'], ['allowWords' => 'abc12'], ['forbidWords' => 'x'],
        ];
        $pairs = [['x1+y', 'x_1+y'], ['abc12+y', 'abc_12+y'], ['x1*abc12', 'x_1*abc_12']];
        $verdicts = [];
        foreach (stack_inputs::SUBSCRIPT_SAFE_INSERTSTARS as $stars) {
            foreach ($lists as $list) {
                foreach ($pairs as [$typed, $sent]) {
                    $t = $this->validate('algebraic', $typed, $stars, 'consolidatesubscripts', $list);
                    $u = $this->validate('algebraic', $sent, $stars, 'consolidatesubscripts', $list);
                    $label = "insertstars $stars, " . json_encode($list) . ", $typed / $sent";
                    $this->assertSame($t, $u, $label);
                    $verdicts[json_encode($list)][$typed] = $t[0];
                }
            }
        }
        // The lists do work: a forbidden x1 or abc12 is refused in both spellings.
        $this->assertSame('invalid', $verdicts[json_encode(['forbidWords' => 'x1'])]['x1+y']);
        $this->assertSame('invalid', $verdicts[json_encode(['forbidWords' => 'abc12'])]['abc12+y']);
        $this->assertSame('valid', $verdicts[json_encode([])]['x1*abc12']);
    }

    /**
     * D02: textarea, equiv and units with the option, against STACK.
     *
     * @return void
     */
    public function test_other_math_types(): void {
        foreach (['textarea', 'equiv'] as $type) {
            $typed = $this->validate($type, "x1=1\nx12=2", 1, 'consolidatesubscripts');
            $sent = $this->validate($type, "x_1=1\nx_12=2", 1, 'consolidatesubscripts');
            $this->assertSame($typed[1], $sent[1], "$type: lines consolidated alike");
            $this->assertNotSame(
                $this->validate($type, "x1=1", 1, '')[1],
                $this->validate($type, "x_1=1", 1, '')[1],
                "$type: option off keeps them apart"
            );
        }
        // A unit is not an indexed variable: STACK leaves m alone, and so does the editor.
        $this->assertSame(
            $this->validate('units', '3*m', 1, '')[1],
            $this->validate('units', '3*m', 1, 'consolidatesubscripts')[1]
        );
        // Indexed variables next to units, and a unit name with digits: STACK's verdict is the
        // same for both spellings (the editor keeps unit names on the line anyway, Jest).
        foreach ([1, 4] as $stars) {
            foreach ([['3*x1*m', '3*x_1*m'], ['x1*m/s', 'x_1*m/s'], ['m1', 'm_1']] as [$typed, $sent]) {
                $this->assertSame(
                    $this->validate('units', $typed, $stars, 'consolidatesubscripts'),
                    $this->validate('units', $sent, $stars, 'consolidatesubscripts'),
                    "units, insertstars $stars: $typed / $sent"
                );
            }
        }
    }

    /**
     * A question with one algebraic input and a PRT ans1 = teacher answer.
     *
     * @param string $options Extra options of the input.
     * @param string $tans Teacher answer of the PRT.
     * @return \qtype_stack_question Question.
     */
    private function question(string $options, string $tans): \qtype_stack_question {
        $q = \test_question_maker::make_question('stack', 'test_boolean');
        $q->name = 'subscripts-126';
        $q->questionvariables = 'ta:' . $tans . ';';
        $q->questiontext = 'Answer: [[input:ans1]] [[validation:ans1]]';
        $q->specificfeedback = '[[feedback:prt1]]';
        $q->penalty = 0;
        $params = ['mustVerify' => false, 'showValidation' => 0, 'insertStars' => 1, 'options' => $options];
        $q->inputs = ['ans1' => \stack_input_factory::make('algebraic', 'ans1', 'ta', $q->options, $params)];
        $prt = new \stdClass();
        $prt->name = 'prt1';
        $prt->id = 0;
        $prt->value = 1;
        $prt->feedbackstyle = 1;
        $prt->feedbackvariables = '';
        $prt->firstnodename = '0';
        $prt->autosimplify = true;
        $node = new \stdClass();
        $node->id = '0';
        $node->nodename = '0';
        $node->description = '';
        $node->sans = 'ans1';
        $node->tans = $tans;
        $node->answertest = 'AlgEquiv';
        $node->testoptions = '';
        $node->quiet = false;
        foreach (['true' => 1, 'false' => 0] as $branch => $score) {
            $node->{$branch . 'score'} = (string) $score;
            $node->{$branch . 'scoremode'} = '=';
            $node->{$branch . 'penalty'} = 0;
            $node->{$branch . 'feedback'} = '';
            $node->{$branch . 'feedbackformat'} = '1';
            $node->{$branch . 'answernote'} = 'prt1-1-' . strtoupper($branch[0]);
            $node->{$branch . 'nextnode'} = '-1';
        }
        $prt->nodes = [$node];
        $q->prts = ['prt1' => new \stack_potentialresponse_tree_lite($prt, $prt->value, $q)];
        return $q;
    }

    /**
     * Submit one answer and finish; the grade STACK gives it.
     *
     * @param string $options Extra options of the input.
     * @param string $tans Teacher answer.
     * @param string $answer Submitted answer.
     * @param bool $editor Editor switched on for the site.
     * @return array{0: float|null, 1: string} Fraction and the stored answer.
     */
    private function grade(string $options, string $tans, string $answer, bool $editor): array {
        set_config('enabled', $editor ? 1 : 0, 'local_stackmatheditor');
        $this->start_attempt_at_question($this->question($options, $tans), 'deferredfeedback', 1);
        $this->process_submission(['ans1' => $answer]);
        $stored = $this->quba->get_question_attempt($this->slot)->get_last_qt_var('ans1');
        $this->finish();
        return [$this->quba->get_question_attempt($this->slot)->get_fraction(), (string) $stored];
    }

    /**
     * D03: the grade of x_1 and x1 against a teacher answer x1, option on and off, editor on and off.
     *
     * @return void
     */
    public function test_grading_follows_the_option(): void {
        $cases = [
            // Option, teacher answer, answer => fraction.
            ['consolidatesubscripts', 'x1+y12', 'x_1+y_12', 1.0],
            ['consolidatesubscripts', 'x1+y12', 'x1+y12', 1.0],
            ['consolidatesubscripts', 'x1+y12', 'x_1+y_13', 0.0],
            ['', 'x1+y12', 'x1+y12', 1.0],
            ['', 'x1+y12', 'x_1+y_12', 0.0],
            // Leading zeros are part of the name: x01 is not x1.
            ['consolidatesubscripts', 'x01', 'x_01', 1.0],
            ['consolidatesubscripts', 'x01', 'x_1', 0.0],
            // A letter index is not consolidated.
            ['consolidatesubscripts', 'U_max', 'U_max', 1.0],
            ['consolidatesubscripts', 'U_max', 'Umax', 0.0],
        ];
        foreach ($cases as [$options, $tans, $answer, $fraction]) {
            $on = $this->grade($options, $tans, $answer, true);
            $off = $this->grade($options, $tans, $answer, false);
            $this->assertEqualsWithDelta($fraction, $on[0], 1e-9, "option '$options', $answer against $tans");
            // Control: the editor adds nothing on the server; the step stores what was sent.
            $this->assertSame($off, $on, "editor on and off: $answer");
            $this->assertSame($answer, $on[1]);
        }
    }
}
