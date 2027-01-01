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
 * The site settings page (settings.php) as Moodle builds it (#132 AK03).
 *
 * Moodle reads settings.php while it builds the admin tree. These tests build the tree for an
 * administrator and for a user without site configuration rights and look at the page: which
 * settings it has, of which kind, with which defaults - the defaults are what every site gets that
 * never saved the page.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @coversNothing
 */
final class settings_test extends \advanced_testcase {
    /**
     * The page, as the admin tree of the current user holds it.
     *
     * @return \admin_settingpage|null
     */
    private function page(): ?\admin_settingpage {
        global $CFG;
        require_once($CFG->libdir . '/adminlib.php');
        $page = admin_get_root(true, false)->locate('local_stackmatheditor');
        return $page instanceof \admin_settingpage ? $page : null;
    }

    /**
     * An administrator gets the page under local plugins, with every setting and its default.
     *
     * @return void
     */
    public function test_the_page_and_its_defaults(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $page = $this->page();
        $this->assertNotNull($page);
        $this->assertNotNull(admin_get_root()->locate('localplugins'));

        $settings = [];
        foreach ($page->settings as $setting) {
            $settings[$setting->name] = $setting;
        }
        $this->assertSame([
            'enabled', 'usepercentpi', 'vectorformat', 'normfunction', 'maxstructureddimension',
            'freetexteditor', 'inputmode_systems', 'inputmode_chain', 'allowedmethods', 'defaultmethod',
            'variablesfirst', 'variablessecond',
            'diffopgradient',
            'diffopdivergence', 'diffopcurl',
            'diffoplaplacian', 'extrapagetypes', 'coordinateseparator', 'pointnotation', 'default_groups',
        ], array_keys($settings));
        foreach ($settings as $setting) {
            $this->assertSame('local_stackmatheditor', $setting->plugin);
        }

        $this->assertInstanceOf(\admin_setting_configselect::class, $settings['enabled']);
        $this->assertSame(1, $settings['enabled']->get_defaultsetting());
        $this->assertSame([0, 1, 2, 3], array_keys($settings['enabled']->choices));
        // The input mode defaults (#148): "normal" unless the site chooses the mode.
        foreach (definitions::input_modes() as $mode) {
            $this->assertInstanceOf(\admin_setting_configselect::class, $settings['inputmode_' . $mode]);
            $this->assertSame(definitions::INPUT_MODE_NORMAL, $settings['inputmode_' . $mode]->get_defaultsetting());
            $this->assertSame([definitions::INPUT_MODE_NORMAL, $mode], array_keys($settings['inputmode_' . $mode]->choices));
        }
        $this->assertSame('matrix', $settings['vectorformat']->get_defaultsetting());
        // Empty: the function follows the vector format (#171).
        $this->assertSame('', $settings['normfunction']->get_defaultsetting());
        $this->assertSame(PARAM_ALPHANUMEXT, $settings['normfunction']->paramtype);
        $this->assertInstanceOf(admin_setting_max_dimension::class, $settings['maxstructureddimension']);
        $this->assertSame(
            (string) definitions::DEFAULT_STRUCTURED_DIMENSION,
            $settings['maxstructureddimension']->get_defaultsetting()
        );
        $this->assertSame(definitions::FREETEXT_EDITOR_FORMATTED, $settings['freetexteditor']->get_defaultsetting());
        $this->assertSame(
            [definitions::FREETEXT_EDITOR_FORMATTED, definitions::FREETEXT_EDITOR_TEXT],
            array_keys($settings['freetexteditor']->choices)
        );
        // The input methods (1.5): what 1.4 offered, and at least one.
        $this->assertSame(['none' => 1, 'softkeyboard' => 1], $settings['allowedmethods']->get_defaultsetting());
        $this->assertSame(input_methods::names(), array_keys($settings['allowedmethods']->load_choices()
            ? $settings['allowedmethods']->choices : []));
        $this->assertSame('softkeyboard', $settings['defaultmethod']->get_defaultsetting());
        $none = get_string('error_noinputmethod', 'local_stackmatheditor');
        $this->assertSame($none, $settings['allowedmethods']->write_setting(['none' => 0, 'flick' => 0]));
        $this->assertSame('', $settings['allowedmethods']->write_setting(['xxxxx' => 1, 'flick' => 1]));
        $this->assertSame(['flick'], input_methods::site_allowed());
        $this->assertTrue($settings['variablesfirst']->validate('x, φ, F_res Kosten; t'));
        $this->assertNotTrue($settings['variablesfirst']->validate('a b c d e f'));
        $this->assertNotTrue($settings['variablessecond']->validate('a b c d e'));
        $this->assertNotTrue($settings['variablessecond']->validate('2x'));
        foreach (['gradient', 'divergence', 'curl', 'laplacian'] as $op) {
            $this->assertSame('', $settings['diffop' . $op]->get_defaultsetting());
            $this->assertSame(PARAM_ALPHANUMEXT, $settings['diffop' . $op]->paramtype);
        }
        $this->assertSame(['|', ';', ','], array_keys($settings['coordinateseparator']->choices));
        $this->assertSame('|', $settings['coordinateseparator']->get_defaultsetting());

        // The groups preselected for a new site are exactly those defined as on by default.
        $this->assertInstanceOf(admin_setting_multiselect_sized::class, $settings['default_groups']);
        $expected = array_keys(array_filter(definitions::get_element_groups(), fn($g) => $g['default_enabled']));
        $this->assertSame($expected, $settings['default_groups']->get_defaultsetting());
        $this->assertNotEmpty($expected);
        $this->assertSame(
            array_keys(definitions::get_element_groups()),
            array_keys($settings['default_groups']->choices)
        );
    }

    /**
     * Without the right to configure the site, settings.php adds nothing.
     *
     * @return void
     */
    public function test_no_page_without_site_configuration_rights(): void {
        $this->resetAfterTest();
        $this->setUser($this->getDataGenerator()->create_user());
        $this->assertNull($this->page());
    }
}
