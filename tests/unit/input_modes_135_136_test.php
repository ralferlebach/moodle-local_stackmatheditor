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

use local_stackmatheditor\form\configure_form;
use local_stackmatheditor\output\editor_injector;

/**
 * The author's input modes on the server (#135 "systems", #136 "chain").
 *
 * - which syntax hint is the start of a calculation (the same rules as chain_template.js);
 * - what a stored mode may be; which inputs of a question allow which mode (textarea: systems;
 *   algebraic with the hint shown as its value and a start of a calculation: chain);
 * - the configuration page offers exactly those, stores only what an input allows and forgets a
 *   mode set back to "inherit" (an explicit "normal" is #148, input_modes_148_test);
 * - the page runtime gets a mode only where the shown question version still allows it, with the
 *   template from that version.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\stack_inputs
 * @covers     \local_stackmatheditor\definitions
 * @covers     \local_stackmatheditor\configure_controller
 * @covers     \local_stackmatheditor\output\editor_injector
 */
final class input_modes_135_136_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /**
     * Starts of a calculation and texts that are none.
     *
     * @return array<string, array{0: string, 1: ?string}>
     */
    public static function hints(): array {
        return [
            'single member' => ['s =', 's'],
            'given calculation' => ['w = a - b =', 'w'],
            'matrices' => ['w = matrix([4],[2]) - matrix([2],[1]) =', 'w'],
            'function label' => ['  f(x) = (x+1)^2 =  ', 'f(x)'],
            'no "=" at the end' => ['w = a - b', null],
            'nothing before "="' => ['= a =', null],
            'empty member' => ['w = = a =', null],
            '==' => ['x == y =', null],
            '<=' => ['x <= 3 =', null],
            '>=' => ['x >= 3 =', null],
            ':=' => ['x := 3 =', null],
            '#' => ['x # 3 =', null],
            'string' => ['w = "a" =', null],
            'unbalanced' => ['w = (a - b =', null],
            'closing bracket too many' => ['w = a) - b =', null],
            'logical word' => ['x = 1 and y =', null],
            'two lines' => ["x =\ny =", null],
            'empty' => ['', null],
        ];
    }

    /**
     * chain_first_member() reads exactly the starts of a calculation.
     *
     * @dataProvider hints
     * @param string $hint Syntax hint.
     * @param string|null $first Expected first member, or null.
     * @return void
     */
    public function test_chain_first_member(string $hint, ?string $first): void {
        $this->assertSame($first, stack_inputs::chain_first_member($hint));
    }

    /**
     * The starts of a calculation JavaScript and PHP decide alike (re-audit 2026121506, F9-2):
     * tests/fixtures/input_modes_contracts.json, also read by tests/jest/input_modes_135_136.test.js.
     *
     * @return array<string, array{0: string, 1: ?string}>
     */
    public static function shared_templates(): array {
        global $CFG;
        $file = $CFG->dirroot . '/local/stackmatheditor/tests/fixtures/input_modes_contracts.json';
        $cases = [];
        foreach (json_decode(file_get_contents($file), true)['templates'] as $case) {
            $cases[json_encode($case['text'])] = [$case['text'], $case['first']];
        }
        return $cases;
    }

    /**
     * chain_first_member() decides the shared cases as ChainTemplate.parse() does: brackets paired
     * by type, CR and LF refused (F9-2).
     *
     * @dataProvider shared_templates
     * @param string $hint Syntax hint.
     * @param string|null $first Expected first member, or null.
     * @return void
     */
    public function test_chain_first_member_shared(string $hint, ?string $first): void {
        $this->assertSame($first, stack_inputs::chain_first_member($hint));
    }

    /**
     * A stored mode is kept only with a name STACK can have and a mode this build knows.
     *
     * @return void
     */
    public function test_clean_input_modes(): void {
        $this->assertSame([], definitions::clean_input_modes(null));
        $this->assertSame([], definitions::clean_input_modes('systems'));
        $this->assertSame(
            ['ans1' => 'systems', 'ans2' => 'chain'],
            definitions::clean_input_modes(['ans2' => 'chain', 'ans1' => 'systems', 'ans3' => 'other', '1x' => 'chain',
                'ans4' => true, 5 => 'chain', 'a b' => 'systems'])
        );
    }

    /**
     * A STACK question whose inputs are a textarea, two algebraic inputs (hint shown as value and
     * as placeholder) and one without a template.
     *
     * @return \stdClass Question.
     */
    private function question(): \stdClass {
        global $CFG, $DB;
        require_once($CFG->libdir . '/questionlib.php');
        $this->setAdminUser();
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questions->create_question_category();
        $question = $questions->create_question('stack', 'test3', ['category' => $category->id]);
        $set = function (string $name, array $fields) use ($DB, $question): void {
            $id = $DB->get_field('qtype_stack_inputs', 'id', ['questionid' => $question->id, 'name' => $name], MUST_EXIST);
            $DB->update_record('qtype_stack_inputs', (object) (['id' => $id] + $fields));
        };
        $set('ans1', ['type' => 'textarea', 'syntaxhint' => '', 'syntaxattribute' => 0]);
        $set('ans2', ['type' => 'algebraic', 'syntaxhint' => 'w = a - b =', 'syntaxattribute' => 0]);
        $set('ans3', ['type' => 'algebraic', 'syntaxhint' => 'w = a - b =', 'syntaxattribute' => 1]);
        $set('ans4', ['type' => 'algebraic', 'syntaxhint' => 'x^2', 'syntaxattribute' => 0]);
        return $question;
    }

    /**
     * What the inputs of a question allow: systems for the textarea, chain for the algebraic input
     * whose syntax hint is its value and a start of a calculation; nothing else.
     *
     * @return void
     */
    public function test_input_contracts(): void {
        $this->resetAfterTest();
        $this->use_real_cas();
        $this->assertSame([], stack_inputs::get_input_contracts([]));
        $question = $this->question();
        $contracts = stack_inputs::get_input_contracts([$question->id, $question->id, 0])[(int) $question->id];
        $this->assertSame(['ans1', 'ans2'], array_keys($contracts));
        $this->assertSame(['type' => 'textarea', 'modes' => ['systems'], 'template' => null], $contracts['ans1']);
        $this->assertSame(['type' => 'algebraic', 'modes' => ['chain'], 'template' => 'w = a - b ='], $contracts['ans2']);

        $summary = stack_inputs::get_semantics_summary((int) $question->id, SITEID);
        $byname = array_column($summary['inputs'], null, 'name');
        $this->assertSame(['systems'], $byname['ans1']['modes']);
        $this->assertSame('w = a - b =', $byname['ans2']['template']);
        $this->assertSame([], $byname['ans3']['modes']);
        $this->assertSame([], $byname['ans4']['modes']);
    }

    /**
     * The runtime map: a mode only where the shown version allows it, the template from that version.
     *
     * @return void
     */
    public function test_slot_input_modes(): void {
        $this->resetAfterTest();
        $this->use_real_cas();
        $question = $this->question();
        $id = (int) $question->id;
        $configs = [
            1 => ['_inputModes' => ['ans1' => 'systems', 'ans2' => 'chain', 'ans3' => 'chain', 'ans4' => 'chain',
                'ans9' => 'systems']],
            2 => ['_inputModes' => ['ans1' => 'chain', 'ans2' => 'systems']],
            3 => ['_inputModes' => ['ans1' => 'systems']],
            4 => [],
            5 => 'not a config',
        ];
        $this->assertSame([
            1 => ['ans1' => ['mode' => 'systems'], 'ans2' => ['mode' => 'chain', 'template' => 'w = a - b =']],
        ], editor_injector::build_slot_input_modes($configs, [1 => $id, 2 => $id, 4 => $id, 5 => $id]));
        $this->assertSame([], editor_injector::build_slot_input_modes([], [1 => $id]));
        $this->assertSame([], editor_injector::build_slot_input_modes([1 => ['_inputModes' => ['ans1' => 'systems']]], []));

        // A later version without the template: the stored mode no longer applies.
        global $DB;
        $DB->set_field('qtype_stack_inputs', 'syntaxhint', 'w', ['questionid' => $id, 'name' => 'ans2']);
        $this->assertSame(
            [1 => ['ans1' => ['mode' => 'systems']]],
            editor_injector::build_slot_input_modes([1 => $configs[1]], [1 => $id])
        );
    }

    /**
     * The configuration page offers the modes an input allows, stores only those, forgets "normal".
     *
     * @return void
     */
    public function test_configuration_page(): void {
        global $CFG, $PAGE;
        $this->resetAfterTest();
        $this->use_real_cas();
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        $question = $this->question();
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);
        $category = $this->getDataGenerator()->get_plugin_generator('core_question')
            ->create_question_category(['contextid' => \context_course::instance($course->id)->id]);
        $this->move_question($question, $category);
        quiz_add_quiz_question($question->id, $quiz, 0, 1);
        $cmid = (int) $quiz->cmid;
        $qbeid = (int) config_manager::resolve_qbeid((int) $question->id);

        $serve = function () use ($cmid, $qbeid, &$PAGE): string {
            $PAGE = new \moodle_page();
            ob_start();
            try {
                configure_controller::handle($cmid, 0, $qbeid, '');
            } catch (\moodle_exception $e) {
                $this->assertStringContainsString('Unsupported redirect detected', $e->getMessage());
            } finally {
                $html = ob_get_clean();
                $_POST = [];
            }
            return $html;
        };

        $html = $serve();
        $this->assertStringContainsString('name="inputmode_ans1"', $html);
        $this->assertStringContainsString('name="inputmode_ans2"', $html);
        $this->assertStringNotContainsString('name="inputmode_ans3"', $html);
        $this->assertStringNotContainsString('name="inputmode_ans4"', $html);
        $this->assertStringContainsString(s('w = a - b ='), $html);

        // Chosen where allowed; a mode an input does not allow is not stored.
        configure_form::mock_submit(['enabled' => 1, 'groups' => ['basic_operators'], 'maxdimension' => '',
            'freetexteditor' => '', 'inputmode_ans1' => 'systems', 'inputmode_ans2' => 'systems']);
        $serve();
        $own = config_manager::get_own_config($cmid, $qbeid);
        $this->assertSame(['ans1' => 'systems'], $own['_inputModes']);

        configure_form::mock_submit(['enabled' => 1, 'groups' => ['basic_operators'], 'maxdimension' => '',
            'freetexteditor' => '', 'inputmode_ans1' => 'systems', 'inputmode_ans2' => 'chain']);
        $serve();
        $own = config_manager::get_own_config($cmid, $qbeid);
        $this->assertSame(['ans1' => 'systems', 'ans2' => 'chain'], $own['_inputModes']);
        $this->assertStringContainsString('value="chain" selected', $serve());

        // Back to normal: nothing stored.
        configure_form::mock_submit(['enabled' => 1, 'groups' => ['basic_operators'], 'maxdimension' => '',
            'freetexteditor' => '', 'inputmode_ans1' => '', 'inputmode_ans2' => '']);
        $serve();
        $own = config_manager::get_own_config($cmid, $qbeid);
        $this->assertArrayNotHasKey('_inputModes', $own);

        // The quiz level has no input modes of inputs - only the defaults of #148.
        $PAGE = new \moodle_page();
        ob_start();
        configure_controller::handle($cmid, 0, 0, '');
        $quizpage = ob_get_clean();
        $this->assertStringNotContainsString('name="inputmode_', $quizpage);
        $this->assertStringContainsString('name="inputmodedefault_systems"', $quizpage);
    }

    /**
     * Move a question into another category (the course of the quiz).
     *
     * @param \stdClass $question Question.
     * @param \stdClass $category Category.
     * @return void
     */
    private function move_question(\stdClass $question, \stdClass $category): void {
        global $DB;
        $entry = $DB->get_field('question_versions', 'questionbankentryid', ['questionid' => $question->id], MUST_EXIST);
        $DB->set_field('question_bank_entries', 'questioncategoryid', $category->id, ['id' => $entry]);
    }
}
