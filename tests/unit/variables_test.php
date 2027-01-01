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
 * The variables on the keys of an input method (1.5): names, limits, levels, suggestions.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\variables
 */
final class variables_test extends \advanced_testcase {
    /**
     * The names are STACK's; a Greek letter may be typed as one.
     *
     * @return void
     */
    public function test_names(): void {
        $names = ['x' => 'x', 'Kosten' => 'Kosten', 'F_res' => 'F_res', 'x1' => 'x1', ' t ' => 't', 'φ' => 'phi', 'ϕ' => 'phi',
            'Ω' => 'Omega', 'σ' => 'sigma', 'ω_0' => 'omega_0', 'F_a_b' => 'F_a_b'];
        foreach ($names as $typed => $name) {
            $this->assertSame($name, variables::clean_name((string) $typed), $typed);
        }
        foreach (['', '2x', 'a b', 'x_', '_x', 'x+1', 'ä', 'sin', 'and', '<b>', str_repeat('a', 41), null, 5, ['x']] as $bad) {
            $this->assertNull(variables::clean_name($bad), json_encode($bad));
        }
        // No Greek letter without a Maxima name.
        $this->assertNull(variables::clean_name('ς'));
    }

    /**
     * Five and four, each name once.
     *
     * @return void
     */
    public function test_lists(): void {
        $this->assertSame(
            ['first' => ['a', 'b', 'c', 'd', 'f'], 'second' => ['g', 'h', 'k', 'l']],
            variables::clean(['first' => ['a', 'b', 'a', 'c', 'd', 'f', 'z'], 'second' => ['a', 'g', 'h', 'k', 'l', 'm']])
        );
        $this->assertNull(variables::clean(['first' => ['2'], 'second' => 'x']));
        $this->assertNull(variables::clean('x'));
        $this->assertSame(['t', 'A', 'φ', 'F_res'], variables::split(" t,A;φ\n F_res , "));
        $this->assertNull(variables::problem('', 'first'));
        $this->assertNull(variables::problem('a b c d f', 'first'));
        $this->assertStringContainsString('5', variables::problem('a b c d f g', 'first'));
        $this->assertStringContainsString('&lt;b&gt;', variables::problem('x <b>', 'second'));
    }

    /**
     * Site, quiz, question: the most specific level that names some.
     *
     * @return void
     */
    public function test_levels(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $this->assertSame(['first' => [], 'second' => []], variables::resolve([]));
        set_config('variablesfirst', 'x, y', 'local_stackmatheditor');
        set_config('variablessecond', 'n', 'local_stackmatheditor');
        $this->assertSame(['first' => ['x', 'y'], 'second' => ['n']], variables::resolve(config_manager::get_config(7, 8)));
        config_manager::save_quiz_default(7, ['_variables' => ['first' => ['t'], 'second' => []]]);
        $this->assertSame(['first' => ['t'], 'second' => []], variables::resolve(config_manager::get_config(7, 8)));
        config_manager::save_config(7, 8, ['_variables' => ['first' => [], 'second' => ['phi']]]);
        $this->assertSame(['first' => [], 'second' => ['phi']], variables::resolve(config_manager::get_config(7, 8)));
    }

    /**
     * Suggestions come from what the question works with, without what it assigns, calls or hides in a
     * comment - and they are for its author only.
     *
     * @return void
     */
    public function test_suggestions(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $generator = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $generator->create_question_category();
        $id = (int) $generator->create_question('stack', 'test3', ['category' => $category->id])->id;
        $DB->set_field('qtype_stack_options', 'questionvariables', '/* Geheim: q */ s: A*sin(omega*t)+Kosten; ta: diff(s,t);'
            . ' txt: "Wert z"; k: sqrt(5)+%pi; F_res: 3; n: stack_seed+1;', ['questionid' => $id]);
        $DB->set_field('qtype_stack_inputs', 'tans', 'ta+phi_0', ['questionid' => $id]);
        $this->assertSame(['A', 'Kosten', 'omega', 'phi_0', 't'], variables::suggestions($id));
        $this->assertSame([], variables::suggestions(0));
        $this->assertSame([], variables::suggestions($id + 1000));
    }

    /**
     * Only the page that configures a question asks for suggestions; nothing a student gets is built from them.
     *
     * @return void
     */
    public function test_suggestions_are_for_authors(): void {
        $asking = [];
        $files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(__DIR__ . '/../../classes'));
        foreach ($files as $file) {
            $code = $file->getExtension() === 'php' ? file_get_contents($file->getPathname()) : '';
            if (str_contains($code, 'variables::suggestions(')) {
                $asking[] = $file->getFilename();
            }
        }
        $this->assertSame(['configure_controller.php'], $asking);
    }
}
