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
 * Tests: pages, questions and lists with nothing in them (#178).
 *
 * The ordinary cases have questions, inputs, groups and rows. Each of these asks for the same thing
 * where there is none, and says what the answer is: an empty map, not a missing one.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\output\editor_injector
 * @covers     \local_stackmatheditor\config_schema
 * @covers     \local_stackmatheditor\config_manager
 * @covers     \local_stackmatheditor\definitions
 * @covers     \local_stackmatheditor\dependency_resolver
 * @covers     \local_stackmatheditor\stack_inputs
 * @covers     \local_stackmatheditor\quiz_helper
 * @covers     \local_stackmatheditor\privacy\provider
 */
final class nothing_there_178_test extends \advanced_testcase {
    /**
     * Call a private static method.
     *
     * @param string $class Class.
     * @param string $method Method.
     * @param mixed ...$args Arguments.
     * @return mixed Its answer.
     */
    private function call(string $class, string $method, ...$args) {
        $reflection = new \ReflectionMethod($class, $method);
        $reflection->setAccessible(true);
        return $reflection->invokeArgs(null, $args);
    }

    /**
     * A page without a STACK slot: every map of the page data is empty.
     *
     * @return void
     */
    public function test_a_page_without_slots(): void {
        $this->resetAfterTest();
        foreach (
            [
                'build_variable_modes' => [[]],
                'build_slot_enabled' => [[]],
                'build_slot_student_toggle' => [[], []],
                'build_slot_max_dimension' => [[]],
                'build_slot_freetext_editor' => [[]],
                'build_slot_subscripts' => [[]],
                'build_slot_insertstars' => [[]],
            ] as $method => $args
        ) {
            $this->assertSame([], $this->call(editor_injector::class, $method, ...$args), $method);
        }
    }

    /**
     * Slots whose question has no STACK input: there is a slot, and nothing to say about it.
     *
     * @return void
     */
    public function test_a_slot_without_inputs(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questions->create_question_category();
        $id = (int) $questions->create_question('stack', 'test3', ['category' => $category->id])->id;
        $this->assertNotSame([], stack_inputs::get_insertstars($id));
        $DB->delete_records('qtype_stack_inputs', ['questionid' => $id]);

        $this->assertSame([], stack_inputs::get_insertstars($id));
        $this->assertSame([], stack_inputs::get_allowwords($id));
        $this->assertSame([], stack_inputs::get_subscript_semantics([$id]));
        $this->assertSame([], stack_inputs::get_input_contracts([$id])[$id] ?? []);
        $this->assertSame([], $this->call(editor_injector::class, 'build_slot_subscripts', [4 => $id]));
        $this->assertSame([], $this->call(editor_injector::class, 'build_slot_insertstars', [4 => $id]));
        $summary = stack_inputs::get_semantics_summary($id, SITEID, '/', []);
        $this->assertSame([], $summary['inputs'] ?? []);
    }

    /**
     * No ids, no groups, no rows.
     *
     * @return void
     */
    public function test_empty_lists(): void {
        $this->resetAfterTest();
        $this->assertSame([], config_manager::get_configs(5, []));
        $this->assertSame([], config_manager::resolve_qbeids([99999999]));
        $this->assertSame([], stack_inputs::get_input_contracts([]));
        $this->assertSame([], stack_inputs::get_subscript_semantics([0]));
        $this->assertSame([], definitions::clean_input_modes([]));
        $this->assertSame([], definitions::clean_input_modes('text'));
        $this->assertSame([], quiz_helper::load_quiz_stack_questions(99999999));
        $this->assertSame([], quiz_helper::load_quiz_qbeids(99999999));
        dependency_resolver::prefetch_question_variables([]);
        $this->assertNull(dependency_resolver::get_question_variables(0));
        $this->assertNull(dependency_resolver::get_question_variables(99999999));
    }

    /**
     * A configuration that is no JSON object, an empty one and one with nothing in it.
     *
     * @return void
     */
    public function test_empty_configurations(): void {
        foreach ([null, '', '{}', '[]'] as $json) {
            $this->assertSame([], config_schema::import($json)['problems'], var_export($json, true));
            $this->assertSame([], config_schema::read($json) ?? [], var_export($json, true));
        }
        foreach (['7', '"text"', 'true', '{', str_repeat(' ', config_schema::MAX_BYTES + 1)] as $json) {
            $this->assertNotSame([], config_schema::import($json)['problems'], substr($json, 0, 10));
        }
        // Nothing stored under a known key is no problem; under an unknown one it is.
        $this->assertSame([], config_schema::import('{"_enabled":null,"basic_operators":null}')['problems']);
        $this->assertNotSame([], config_schema::import('{"whatever":null}')['problems']);
        // Maps: an empty one, one that is no map, one with a good and a bad entry.
        $this->assertSame([], config_schema::import('{"_inputModes":{}}')['problems']);
        $this->assertNotSame([], config_schema::import('{"_inputModes":"systems"}')['problems']);
        $mixed = '{"_inputModes":{"ans1":"normal","ans2":"nonsense"}}';
        $this->assertSame(['_inputModes' => ['ans1' => 'normal']], config_schema::read($mixed));
        $this->assertSame(['_inputModes."ans2"'], config_schema::import($mixed)['problems']);
        // Chooser limits: a number, a number as text, text, a list.
        $this->assertSame(4, config_schema::read('{"_maxStructuredDimension":"4"}')['_maxStructuredDimension']);
        foreach (['"four"', '[4]', '4.5'] as $value) {
            $this->assertNotSame([], config_schema::import('{"_maxStructuredDimension":' . $value . '}')['problems'], $value);
        }
    }

    /**
     * Privacy: a user without a context, and one whose rows are gone.
     *
     * @return void
     */
    public function test_privacy_without_data(): void {
        $this->resetAfterTest();
        $user = $this->getDataGenerator()->create_user();
        $contexts = privacy\provider::get_contexts_for_userid((int) $user->id);
        $this->assertCount(0, $contexts);
        $none = new \core_privacy\local\request\approved_contextlist($user, 'local_stackmatheditor', []);
        privacy\provider::export_user_data($none);
        privacy\provider::delete_data_for_user($none);
        $system = \context_system::instance();
        $list = new \core_privacy\local\request\approved_contextlist($user, 'local_stackmatheditor', [$system->id]);
        privacy\provider::export_user_data($list);
        $this->assertFalse(\core_privacy\local\request\writer::with_context($system)->has_any_data());
        privacy\provider::delete_data_for_user($list);
    }
}
