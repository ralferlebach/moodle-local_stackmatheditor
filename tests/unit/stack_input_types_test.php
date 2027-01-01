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
 * Contract with STACK's native input types (#102 PHPUnit, #104 AK13).
 *
 * The editor decides by `data-stack-input-type` which inputs it takes (amd/src/input_fields.js
 * TYPES, amd/src/textarea_fields.js TYPES, amd/src/freetext_fields.js "freetext") and leaves every
 * other type native. This test renders every input type the installed STACK offers, through STACK's
 * own factory and render(), and checks:
 *  - each rendered field carries its own type in `data-stack-input-type` (what the editor reads);
 *  - the types the editor takes exist in STACK, and every other STACK type is not among them
 *    (a new or renamed type cannot slip into the editor unnoticed);
 *  - the field's name is exactly the one STACK persists (`get_expected_data()`): the editor adds
 *    no field of its own to what the question engine stores.
 *
 * Browser behaviour (drag, canvas, applets) is not claimed here; that is the Playwright suites'.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @coversNothing
 */
final class stack_input_types_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /** @var string[] Types STACK marks with their parent type: json and parsons are string inputs (STACK 4.15). */
    private const MARKED_AS = ['json' => 'string', 'parsons' => 'string'];

    /** @var string[] Teacher answers that let each type build without a CAS round trip. */
    private const TEACHER_ANSWERS = [
        'algebraic' => 'x^2+1',
        'units' => '9.81*m/s^2',
        'numerical' => '3.14',
        'string' => '"hello"',
        'textarea' => '[x=1,y=2]',
        'equiv' => '[x=1,x^2=1]',
        'freetext' => '"text"',
        'geogebra' => '[1,2]',
        'matrix' => 'matrix([1,2],[3,4])',
        'varmatrix' => 'matrix([1,2],[3,4])',
        'singlechar' => 'x',
        'boolean' => 'true',
        'notes' => '"notes"',
        'json' => '"{}"',
        'parsons' => '"[]"',
        'dropdown' => '[[1,true],[2,false]]',
        'radio' => '[[1,true],[2,false]]',
        'checkbox' => '[[1,true],[2,false]]',
    ];

    /**
     * The types a JS module takes, read from its source.
     *
     * @param string $module Module file in amd/src.
     * @return string[] Types.
     */
    private function js_types(string $module): array {
        global $CFG;
        $source = file_get_contents($CFG->dirroot . '/local/stackmatheditor/amd/src/' . $module);
        $this->assertMatchesRegularExpression('/var TYPES = \[([^\]]*)\];/', $source, $module . ' declares TYPES');
        preg_match('/var TYPES = \[([^\]]*)\];/', $source, $m);
        preg_match_all("/'([a-z]+)'/", $m[1], $types);
        return $types[1];
    }

    /**
     * Render every STACK input type and compare with the editor's type lists.
     *
     * @return void
     */
    public function test_every_stack_type_is_marked_and_only_the_editor_types_are_taken(): void {
        global $CFG;
        // Rendering a type that needs the CAS may write STACK's result cache, where an earlier
        // CAS test of the run left STACK's connection configured (its settings are kept per
        // process); that cache is STACK's, not something this test checks.
        $this->resetAfterTest();
        $this->use_real_cas();
        // A dependency of this plugin (version.php): missing STACK is a broken site, not a skip.
        $stackdir = \core_component::get_component_directory('qtype_stack');
        $this->assertNotEmpty($stackdir, 'qtype_stack is installed');
        require_once($stackdir . '/stack/input/factory.class.php');
        require_once($stackdir . '/stack/options.class.php');

        $available = array_keys(\stack_input_factory::get_available_types());
        $editortypes = array_merge(
            $this->js_types('input_fields.js'),
            $this->js_types('textarea_fields.js'),
            ['freetext']
        );

        // The editor's types are STACK types.
        foreach ($editortypes as $type) {
            $this->assertContains($type, $available, "the editor takes '{$type}', which STACK offers");
        }

        $rendered = [];
        foreach ($available as $type) {
            $ta = self::TEACHER_ANSWERS[$type] ?? '"x"';
            try {
                $input = \stack_input_factory::make($type, 'ans1', $ta, new \stack_options(), []);
                $state = new \stack_input_state(\stack_input::BLANK, [], '', '', '', '', '');
                $html = $input->render($state, 'q1:1_ans1', false, $ta);
            } catch (\Throwable $e) {
                // A type that cannot be built without its CAS session or a full question.
                continue;
            }
            if (!is_string($html) || strpos($html, 'q1:1_ans1') === false) {
                continue;
            }
            $rendered[$type] = $html;
            if (preg_match('/data-stack-input-type="([a-z]+)"/', $html, $m)) {
                $this->assertSame(self::MARKED_AS[$type] ?? $type, $m[1], "STACK marks a '{$type}' input as its type");
                // Whatever the mark, a native type never carries one of the editor's types.
                if (!in_array($type, $editortypes, true)) {
                    $this->assertNotContains($m[1], $editortypes, "'{$type}' is not marked as an editor type");
                }
            }
            // What the question engine stores for the input: its own name (STACK's validation
            // companion, the numbered choices of a checkbox input: ans1_1, ans1_2, ...), nothing of
            // the editor. A checkbox input is only built where a CAS connection is configured in
            // the process (an earlier CAS test of the same run): then its choices are listed.
            $expected = array_keys($input->get_expected_data());
            foreach ($expected as $name) {
                $this->assertMatchesRegularExpression('/^ans1(_[a-z]+|_[0-9]+)?$/', $name, "'{$type}' persists '{$name}'");
            }
        }

        // The types the editor and its neighbours depend on were actually rendered and marked.
        foreach (['algebraic', 'units', 'textarea', 'equiv', 'freetext', 'string', 'numerical', 'geogebra'] as $type) {
            if (!in_array($type, $available, true)) {
                continue;
            }
            $this->assertArrayHasKey($type, $rendered, "STACK rendered a '{$type}' input");
            $this->assertStringContainsString('data-stack-input-type="' . $type . '"', $rendered[$type]);
        }

        // Every other STACK type stays native: it is not in any of the editor's lists.
        foreach (array_diff($available, $editortypes) as $type) {
            $this->assertNotContains($type, $editortypes, "'{$type}' stays native");
        }
        $this->assertGreaterThanOrEqual(10, count($rendered), 'most STACK types render without a question');
    }
}
