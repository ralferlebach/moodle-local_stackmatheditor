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
 * One dimension contract for server and browser (#113).
 *
 * The values of the issue - 2, 5, 10, 11, 15, 20, 21 and invalid input - through every server
 * path: the export the browser builds its choosers from, the site setting, the configuration
 * form, the stored levels and their inheritance, and the per-slot value the attempt page gets.
 * 11 to 20 are kept, nothing above 20 is offered, and the default stays 5.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\definitions::get_structured_dimension_contract
 * @covers     \local_stackmatheditor\admin_setting_max_dimension
 */
final class dimension_contract_test extends \advanced_testcase {
    /** @var int Course module id used throughout. */
    private const CMID = 5151;

    /** @var int Question bank entry id used throughout. */
    private const QBEID = 2424;

    /**
     * The browser gets the server's numbers, and nothing else defines them.
     *
     * @return void
     */
    public function test_the_export_is_the_contract(): void {
        global $CFG;

        $contract = definitions::export_for_js()['structuredDimension'];
        $this->assertSame(['min' => 2, 'max' => 20, 'default' => 5], $contract);
        $this->assertSame(definitions::MIN_STRUCTURED_DIMENSION, $contract['min']);
        $this->assertSame(definitions::MAX_STRUCTURED_DIMENSION, $contract['max']);
        $this->assertSame(definitions::DEFAULT_STRUCTURED_DIMENSION, $contract['default']);

        // The client keeps no limit of its own that could contradict the export: its start values
        // are the exported ones, and it takes the export through setLimits().
        $js = file_get_contents($CFG->dirroot . '/local/stackmatheditor/amd/src/structured_input.js');
        $this->assertStringContainsString("var limits = {min: {$contract['min']}, max: {$contract['max']}, "
            . "fallback: {$contract['default']}};", $js);
        $this->assertStringNotContainsString('MAX_DIMENSION = ', $js);
        $toolbar = file_get_contents($CFG->dirroot . '/local/stackmatheditor/amd/src/editor_session.js');
        $this->assertStringContainsString('Model.setLimits(own.structuredDimension)', $toolbar);
    }

    /**
     * Stored values of the issue's list, read back through clean_max_dimension().
     *
     * @return void
     */
    public function test_stored_values(): void {
        foreach ([2 => 2, 5 => 5, 10 => 10, 11 => 11, 15 => 15, 20 => 20, 21 => 20, 1 => 2] as $in => $out) {
            $this->assertSame($out, definitions::clean_max_dimension($in), "stored {$in}");
        }
        foreach ([0, -3, null, '', false] as $nothing) {
            $this->assertNull(definitions::clean_max_dimension($nothing));
        }
    }

    /**
     * Typed values: the form and the site setting accept 2 to 20 and refuse the rest.
     *
     * @return void
     */
    public function test_typed_values_form_and_site_setting(): void {
        global $CFG;

        $this->resetAfterTest();
        require_once($CFG->libdir . '/adminlib.php');
        $setting = new admin_setting_max_dimension(
            'local_stackmatheditor/maxstructureddimension',
            'x',
            'x',
            definitions::DEFAULT_STRUCTURED_DIMENSION,
            PARAM_INT
        );
        foreach (['2', '5', '10', '11', '15', '20', ' 15 '] as $ok) {
            $this->assertNull(definitions::validate_max_dimension_input($ok), "form {$ok}");
            $this->assertTrue($setting->validate($ok), "site {$ok}");
        }
        foreach (['21', '1', '0', '-5', '2.5', 'abc', '1e1', '<b>9</b>'] as $bad) {
            $this->assertNotNull(definitions::validate_max_dimension_input($bad), "form {$bad}");
            $this->assertIsString($setting->validate($bad), "site {$bad}");
        }
        // Empty means "inherit" on a quiz or a question; the site value has nothing to inherit from.
        $this->assertNull(definitions::validate_max_dimension_input(''));
        $this->assertIsString($setting->validate(''));
        $this->assertStringContainsString('20', $setting->validate('21'));

        // Saving through the setting stores what was typed, a refused value nothing.
        $this->assertSame('', $setting->write_setting('15'));
        $this->assertSame(15, definitions::get_instance_max_dimension());
        $this->assertNotSame('', $setting->write_setting('21'));
        $this->assertSame(15, definitions::get_instance_max_dimension());
    }

    /**
     * The limit the attempt page gets for the question: the merged configuration of its levels.
     *
     * @return int
     */
    private function page_limit(): int {
        $method = new \ReflectionMethod(output\editor_injector::class, 'build_slot_max_dimension');
        return $method->invoke(null, [1 => config_manager::get_config(self::CMID, self::QBEID)])[1];
    }

    /**
     * Inheritance site -> quiz -> question with values above the old client limit of 10.
     *
     * @return void
     */
    public function test_inheritance_above_ten(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();

        set_config('maxstructureddimension', 11, 'local_stackmatheditor');
        $this->assertSame(11, $this->page_limit());

        config_manager::save_quiz_default(self::CMID, ['matrix_operators' => 1, '_maxStructuredDimension' => 15]);
        $this->assertSame(15, $this->page_limit());

        config_manager::save_config(self::CMID, self::QBEID, ['matrix_operators' => 1, '_maxStructuredDimension' => 20]);
        $this->assertSame(20, $this->page_limit());

        // A value stored before the check existed (21) is read as the largest allowed one.
        $DB->set_field(
            config_manager::TABLE,
            'allowed_elements',
            '{"matrix_operators":1,"_maxStructuredDimension":21}',
            ['cmid' => self::CMID, 'questionbankentryid' => self::QBEID]
        );
        $this->assertSame(20, $this->page_limit());

        // No value at the question: the quiz's 15.
        config_manager::save_config(self::CMID, self::QBEID, ['matrix_operators' => 1]);
        $this->assertSame(15, $this->page_limit());
    }

    /**
     * What the attempt page gets per slot: 15 and 20 arrive unchanged.
     *
     * @return void
     */
    public function test_the_page_gets_the_stored_size(): void {
        $method = new \ReflectionMethod(output\editor_injector::class, 'build_slot_max_dimension');
        $result = $method->invoke(null, [
            1 => ['_maxStructuredDimension' => 15],
            2 => ['_maxStructuredDimension' => 20],
            3 => ['_maxStructuredDimension' => 21],
            4 => ['_maxStructuredDimension' => 11],
            5 => [],
        ]);
        $this->assertSame(15, $result[1]);
        $this->assertSame(20, $result[2]);
        $this->assertSame(20, $result[3]);
        $this->assertSame(11, $result[4]);
        $this->assertSame(definitions::get_instance_max_dimension(), $result[5] ?? definitions::get_instance_max_dimension());
    }
}
