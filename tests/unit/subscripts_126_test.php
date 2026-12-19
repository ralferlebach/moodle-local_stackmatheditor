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
 * #126: STACK's consolidatesubscripts option per input, read-only, and the toolbar group.
 *
 * AK01 (group of its own, off by default, power_root unchanged), AK03 (the option read per input of
 * the shown question version with STACK's own parser, shown read-only, no override), AK09 (one
 * query for all questions of a page, no parallel answer data). The CAS side (D02/D03) is
 * subscripts_126_cas_test.php.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\stack_inputs
 * @covers     \local_stackmatheditor\output\editor_injector
 */
final class subscripts_126_test extends \advanced_testcase {
    /**
     * Skip without STACK.
     *
     * @return void
     */
    public function setUp(): void {
        global $DB;

        parent::setUp();
        $this->resetAfterTest();
        if (!$DB->get_manager()->table_exists('qtype_stack_inputs')) {
            $this->markTestSkipped('qtype_stack is not installed');
        }
    }

    /**
     * Write an input row the way STACK does.
     *
     * @param int $questionid Question id.
     * @param string $name Input name.
     * @param string $type STACK input type.
     * @param string $options STACK's extra options as stored.
     * @param int $insertstars insertstars value.
     * @return void
     */
    private function add_input(int $questionid, string $name, string $type, string $options, int $insertstars = 1): void {
        global $DB;

        $DB->insert_record('qtype_stack_inputs', (object) [
            'questionid'  => $questionid,
            'name'        => $name,
            'type'        => $type,
            'tans'        => '1',
            'boxsize'     => 15,
            'strictsyntax' => 1,
            'insertstars' => $insertstars,
            'syntaxhint'  => '',
            'syntaxattribute' => 0,
            'forbidwords' => '',
            'allowwords'  => '',
            'forbidfloat' => 1,
            'requirelowestterms' => 0,
            'checkanswertype' => 0,
            'mustverify'  => 1,
            'showvalidation' => 1,
            'options'     => $options,
        ]);
    }

    /**
     * Every form of the option STACK accepts, per input, for the four converted types only.
     *
     * @return void
     */
    public function test_option_is_read_per_input_with_stacks_parser(): void {
        $this->add_input(701, 'ans1', 'algebraic', 'consolidatesubscripts');
        $this->add_input(701, 'ans2', 'algebraic', '');
        $this->add_input(701, 'ans3', 'algebraic', 'consolidatesubscripts:false');
        $this->add_input(701, 'ans4', 'algebraic', 'consolidatesubscripts:true, simp', 2);
        $this->add_input(701, 'ans5', 'units', 'consolidatesubscripts');
        $this->add_input(701, 'ans6', 'textarea', 'consolidatesubscripts');
        $this->add_input(701, 'ans7', 'equiv', 'consolidatesubscripts, firstline');
        // Not a converted type: left out, whatever its options say.
        $this->add_input(701, 'ans8', 'matrix', 'consolidatesubscripts');
        // An option STACK does not know for the type, and garbage: off, no exception.
        $this->add_input(701, 'ans9', 'algebraic', 'nosuchoption, consolidatesubscripts:maybe');

        $semantics = stack_inputs::get_subscript_semantics([701]);

        $this->assertSame([
            'ans1' => ['consolidate' => true, 'insertstars' => 1],
            'ans2' => ['consolidate' => false, 'insertstars' => 1],
            'ans3' => ['consolidate' => false, 'insertstars' => 1],
            'ans4' => ['consolidate' => true, 'insertstars' => 2],
            'ans5' => ['consolidate' => true, 'insertstars' => 1],
            'ans6' => ['consolidate' => true, 'insertstars' => 1],
            'ans7' => ['consolidate' => true, 'insertstars' => 1],
            'ans9' => ['consolidate' => false, 'insertstars' => 1],
        ], $semantics[701]);
        $this->assertSame([], stack_inputs::get_subscript_semantics([]));
        $this->assertSame([], stack_inputs::get_subscript_semantics([0, -3]));
    }

    /**
     * Only the shown version's row counts: two versions of a question can differ.
     *
     * @return void
     */
    public function test_each_question_version_has_its_own_option(): void {
        $this->add_input(801, 'ans1', 'algebraic', '');
        $this->add_input(802, 'ans1', 'algebraic', 'consolidatesubscripts');

        $semantics = stack_inputs::get_subscript_semantics([801, 802]);

        $this->assertFalse($semantics[801]['ans1']['consolidate']);
        $this->assertTrue($semantics[802]['ans1']['consolidate']);
    }

    /**
     * AK09: one query for all questions of a page, however many.
     *
     * @return void
     */
    public function test_one_query_for_the_whole_page(): void {
        global $DB;

        $ids = [];
        for ($i = 0; $i < 12; $i++) {
            $ids[] = 900 + $i;
            $this->add_input(900 + $i, 'ans1', 'algebraic', $i % 2 ? 'consolidatesubscripts' : '');
            $this->add_input(900 + $i, 'ans2', 'textarea', '');
        }
        // Warm what any page has loaded already: the table list and STACK's settings, which the
        // input classes read once per request. What is measured is the per-page cost.
        $this->add_input(1, 'ans1', 'algebraic', 'consolidatesubscripts');
        stack_inputs::get_subscript_semantics([1]);

        $before = $DB->perf_get_queries();
        $semantics = stack_inputs::get_subscript_semantics($ids);
        $this->assertSame(1, $DB->perf_get_queries() - $before);
        $this->assertCount(12, $semantics);

        $before = $DB->perf_get_queries();
        $map = editor_injector::build_slot_subscripts(array_combine(range(1, 12), $ids));
        $this->assertSame(1, $DB->perf_get_queries() - $before);
        // Only inputs with the option on are listed; slot numbers as given.
        $this->assertSame([2, 4, 6, 8, 10, 12], array_keys($map));
        $this->assertSame(['ans1' => ['c' => 1, 's' => 1]], $map[2]);
    }

    /**
     * The runtime map: slot => input => {c, s}, nothing for a page without questions.
     *
     * @return void
     */
    public function test_slot_map_for_the_runtime(): void {
        $this->add_input(611, 'ans1', 'algebraic', 'consolidatesubscripts', 5);
        $this->add_input(611, 'ans2', 'algebraic', '');
        $this->add_input(612, 'ans1', 'equiv', 'consolidatesubscripts', 0);

        $map = editor_injector::build_slot_subscripts([3 => 611, 7 => 612, 9 => 611]);

        $this->assertSame([
            3 => ['ans1' => ['c' => 1, 's' => 5]],
            7 => ['ans1' => ['c' => 1, 's' => 0]],
            9 => ['ans1' => ['c' => 1, 's' => 5]],
        ], $map);
        $this->assertSame([], editor_injector::build_slot_subscripts([]));
    }

    /**
     * #131 (owner, 18.12.2026): every converted input's insertstars, with or without the option -
     * from the same semantics, so the page reads them once.
     *
     * @return void
     */
    public function test_slot_insertstars_for_the_runtime(): void {
        global $DB;
        $this->add_input(611, 'ans1', 'algebraic', 'consolidatesubscripts', 5);
        $this->add_input(611, 'ans2', 'algebraic', '', 0);
        $this->add_input(612, 'ans1', 'textarea', '', 3);
        $this->add_input(612, 'ans2', 'notes', '', 0);

        $this->assertSame([
            3 => ['ans1' => 5, 'ans2' => 0],
            7 => ['ans1' => 3],
        ], editor_injector::build_slot_insertstars([3 => 611, 7 => 612]));
        $this->assertSame([], editor_injector::build_slot_insertstars([]));

        $semantics = stack_inputs::get_subscript_semantics([611, 612]);
        $before = $DB->perf_get_queries();
        $this->assertSame([3 => ['ans1' => 5, 'ans2' => 0]], editor_injector::build_slot_insertstars([3 => 611], $semantics));
        $this->assertSame([3 => ['ans1' => ['c' => 1, 's' => 5]]], editor_injector::build_slot_subscripts([3 => 611], $semantics));
        $this->assertSame(0, $DB->perf_get_queries() - $before);
    }

    /**
     * Where STACK reads x1 like x_1: option on and insertstars 0, 1, 3, 4 or 6 only.
     *
     * @return void
     */
    public function test_equivalent_insertstars_values(): void {
        foreach (range(0, 7) as $stars) {
            $this->assertSame(
                in_array($stars, [0, 1, 3, 4, 6], true),
                stack_inputs::subscripts_equivalent(true, $stars),
                "insertstars $stars"
            );
            $this->assertFalse(stack_inputs::subscripts_equivalent(false, $stars));
        }
    }

    /**
     * AK03: the configuration page explains the active semantics, read-only, per input.
     *
     * @return void
     */
    public function test_configuration_page_explains_the_option(): void {
        $this->add_input(733, 'ans1', 'algebraic', 'consolidatesubscripts');
        $this->add_input(733, 'ans2', 'algebraic', '');
        $this->add_input(733, 'ans3', 'algebraic', 'consolidatesubscripts', 2);
        $this->add_input(733, 'ans4', 'matrix', 'consolidatesubscripts');

        $inputs = stack_inputs::get_semantics_summary(733, 0)['inputs'];

        $this->assertSame(get_string('stacksubscripts_on', 'local_stackmatheditor'), $inputs[0]['subscripts']);
        $this->assertSame(get_string('stacksubscripts_off', 'local_stackmatheditor'), $inputs[1]['subscripts']);
        $this->assertSame(get_string('stacksubscripts_on_singlechar', 'local_stackmatheditor'), $inputs[2]['subscripts']);
        // A type the editor does not convert: nothing claimed.
        $this->assertNull($inputs[3]['subscripts']);
    }

    /**
     * The form shows it next to the insertstars value, as static text: nothing to submit.
     *
     * @return void
     */
    public function test_form_shows_the_option_as_static_text(): void {
        $this->add_input(744, 'ans1', 'algebraic', 'consolidatesubscripts');
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);
        $form = new form\configure_form('/local/stackmatheditor/configure.php', [
            'mode' => 'question',
            'modname' => 'quiz',
            'questionrecord' => (object) ['id' => 744, 'name' => 'Q', 'version' => 1],
            'activity' => $quiz,
            'grouplabels' => definitions::get_group_labels_with_examples(),
            'previewhtml' => '',
            'returnurl' => '',
            'instancemode' => 1,
            'dependencies' => [],
            'stacksemantics' => stack_inputs::get_semantics_summary(744, 0),
        ]);
        $mform = (new \ReflectionProperty($form, '_form'))->getValue($form);
        $names = array_map(fn($element) => $element->getName(), $mform->_elements);
        ob_start();
        $form->display();
        $html = ob_get_clean();

        $this->assertContains('stacksubscripts0', $names);
        $this->assertStringContainsString('sme-stack-subscripts', $html);
        $this->assertStringContainsString(s(get_string('stacksubscripts_on', 'local_stackmatheditor')), $html);
        // Static text, nothing a teacher could submit to override STACK.
        $this->assertDoesNotMatchRegularExpression('/\\sname="stacksubscripts/', $html);
    }

    /**
     * AK01: a group of its own, off by default, one index button; power_root unchanged.
     *
     * @return void
     */
    public function test_toolbar_group(): void {
        $groups = definitions::get_element_groups();

        $this->assertArrayHasKey('variable_decorations', $groups);
        $this->assertFalse($groups['variable_decorations']['default_enabled']);
        $this->assertCount(1, $groups['variable_decorations']['elements']);
        $this->assertSame('_{}', $groups['variable_decorations']['elements'][0]['write']);
        $this->assertSame(1, $groups['variable_decorations']['elements'][0]['left']);
        $this->assertSame(['^{}', '\\sqrt{}', '\\nthroot{}{}'], array_column($groups['power_root']['elements'], 'write'));
        $this->assertFalse(definitions::get_default_enabled()['variable_decorations']);
    }

    /**
     * The editor hints come to the client with the other injected strings.
     *
     * @return void
     */
    public function test_hints_are_injected(): void {
        $strings = definitions::get_js_strings();

        $this->assertSame(get_string('subscripts_hint', 'local_stackmatheditor'), $strings['subscripts_hint']);
        $this->assertArrayHasKey('subscripts_hint_singlechar', $strings);
    }
}
