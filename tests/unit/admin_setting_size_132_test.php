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
 * The sized group select of the settings page, at its edges (#132 AK03).
 *
 * size_select() sets the size of exactly the select it is given and changes nothing else; markup
 * without that select, or without any element, comes back unchanged; a setting without choices
 * renders what core renders.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\admin_setting_multiselect_sized
 */
final class admin_setting_size_132_test extends \advanced_testcase {
    /**
     * The admin library the setting extends.
     *
     * @return void
     */
    public static function setUpBeforeClass(): void {
        global $CFG;
        parent::setUpBeforeClass();
        require_once($CFG->libdir . '/adminlib.php');
    }

    /**
     * Only the select with the setting's id gets the size; the others and the text stay.
     *
     * @return void
     */
    public function test_only_the_own_select_is_sized(): void {
        $html = '<p>Gruppen äöü</p><select id="other" multiple><option>a</option></select>'
            . '<select id="id_s_x" multiple><option value="1">eins</option></select>';
        $out = admin_setting_multiselect_sized::size_select($html, 'id_s_x', 7);
        $this->assertStringContainsString('<select id="id_s_x" multiple size="7">', $out);
        $this->assertStringContainsString('<select id="other" multiple>', $out);
        $this->assertStringContainsString('Gruppen äöü', $out);
    }

    /**
     * Markup without the select, or plain text: unchanged.
     *
     * @return void
     */
    public function test_markup_without_the_select_is_unchanged(): void {
        $html = '<select id="other"><option>a</option></select>';
        $this->assertSame($html, admin_setting_multiselect_sized::size_select($html, 'id_s_x', 3));
        $this->assertSame('just text', admin_setting_multiselect_sized::size_select('just text', 'id_s_x', 3));
    }

    /**
     * Markup that closes more than it opens: unchanged - nothing of the setting may be lost for a size.
     *
     * @return void
     */
    public function test_unbalanced_markup_is_unchanged(): void {
        $select = '<select id="id_s_x" multiple><option>a</option></select>';
        foreach (['</div>' . $select, 'before</div>between' . $select . '<p>after</p>'] as $html) {
            $this->assertSame($html, admin_setting_multiselect_sized::size_select($html, 'id_s_x', 3));
        }
        $html = '<div id="sme-size-select-root"></div>' . $select;
        $this->assertStringContainsString('size="3"', admin_setting_multiselect_sized::size_select($html, 'id_s_x', 3));
        $this->assertStringContainsString(
            '<div id="sme-size-select-root"></div>',
            admin_setting_multiselect_sized::size_select($html, 'id_s_x', 3)
        );
    }

    /**
     * No choices: nothing to size, core's output as it is.
     *
     * @return void
     */
    public function test_no_choices(): void {
        $this->resetAfterTest();
        $setting = new admin_setting_multiselect_sized('local_stackmatheditor/empty', 'Empty', '', [], []);
        $core = new \admin_setting_configmultiselect('local_stackmatheditor/empty', 'Empty', '', [], []);
        $this->assertSame($core->output_html([]), $setting->output_html([]));
        $this->assertStringNotContainsString('size=', $setting->output_html([]));
    }
}
