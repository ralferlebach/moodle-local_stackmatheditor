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
 * The site settings that change what the editor writes (#132 AK03): every accepted value and
 * what an invalid or missing one falls back to.
 *
 * These values reach STACK as Maxima: a vector written as a list or a matrix, the name of the
 * norm function, the separator of a point's coordinates, the stored mode of implicit
 * multiplication. A value outside the accepted set must never pass through.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\definitions
 */
final class definitions_132_test extends \advanced_testcase {
    /**
     * Stored implicit-multiplication modes: the short and the explicit names, the rest is STACK's.
     *
     * @return void
     */
    public function test_normalise_implicit_mode(): void {
        $this->assertSame(definitions::IMPLICIT_EXPLICIT_SINGLE, definitions::normalise_implicit_mode(definitions::VAR_SINGLE));
        $this->assertSame(definitions::IMPLICIT_EXPLICIT_MULTI, definitions::normalise_implicit_mode(definitions::VAR_MULTI));
        foreach (
            [definitions::IMPLICIT_EXPLICIT_SINGLE, definitions::IMPLICIT_EXPLICIT_MULTI,
                definitions::IMPLICIT_SPACE_SINGLE, definitions::IMPLICIT_SPACE_MULTI, definitions::IMPLICIT_STACK] as $mode
        ) {
            $this->assertSame($mode, definitions::normalise_implicit_mode($mode));
        }
        foreach (['', 'SINGLE', 'stack ', 'explicit', '<script>'] as $other) {
            $this->assertSame(definitions::IMPLICIT_STACK, definitions::normalise_implicit_mode($other), $other);
        }
    }

    /**
     * Vector format: "list" or "matrix", anything else is "matrix".
     *
     * @return void
     */
    public function test_vector_format(): void {
        $this->resetAfterTest();
        $this->assertSame('matrix', definitions::get_vector_format());
        set_config('vectorformat', 'list', 'local_stackmatheditor');
        $this->assertSame('list', definitions::get_vector_format());
        set_config('vectorformat', 'LIST', 'local_stackmatheditor');
        $this->assertSame('matrix', definitions::get_vector_format());
    }

    /**
     * The norm function: a Maxima identifier as set; without one (or with something that is no
     * identifier) the name that fits the vector format - STACK's Length() for lists, "norm" for
     * matrices. The norm button exists only while a function name is known.
     *
     * @return void
     */
    public function test_norm_function(): void {
        $this->resetAfterTest();
        foreach (['mynorm' => 'mynorm', 'N_2' => 'N_2', '_n1' => '_n1'] as $set => $expected) {
            set_config('normfunction', $set, 'local_stackmatheditor');
            $this->assertSame($expected, definitions::get_norm_function());
        }
        foreach (['', '   ', '2norm', 'norm(v)', 'a-b', 'nörm'] as $invalid) {
            set_config('normfunction', $invalid, 'local_stackmatheditor');
            set_config('vectorformat', 'matrix', 'local_stackmatheditor');
            $this->assertSame('norm', definitions::get_norm_function(), $invalid);
            set_config('vectorformat', 'list', 'local_stackmatheditor');
            $this->assertSame('Length', definitions::get_norm_function(), $invalid);
        }
    }

    /**
     * What a site gets (#171): a new one the function that fits its vector format, one with a stored
     * name that name - "norm" as well, which earlier versions stored as the default. Emptying the
     * field brings the automatic choice back.
     *
     * @return void
     */
    public function test_norm_function_of_a_new_and_of_an_existing_site(): void {
        global $CFG;
        $this->resetAfterTest();
        $this->setAdminUser();
        require_once($CFG->libdir . '/adminlib.php');
        $values = function (): array {
            $functions = [];
            foreach (['matrix', 'list'] as $format) {
                set_config('vectorformat', $format, 'local_stackmatheditor');
                $functions[$format] = definitions::get_norm_function();
                // The editor converts with the same name and STACK is told the same word.
                $this->assertSame($functions[$format], definitions::export_for_js()['normFunction']);
                $this->assertContains($functions[$format], definitions::get_required_words(['vector_operators' => true]));
            }
            return $functions;
        };
        $auto = ['matrix' => 'norm', 'list' => 'Length'];

        // A new site: the setting has never been stored, then it gets its default.
        unset_config('normfunction', 'local_stackmatheditor');
        $this->assertSame($auto, $values());
        admin_apply_default_settings(null, false);
        $this->assertSame('', get_config('local_stackmatheditor', 'normfunction'));
        $this->assertSame($auto, $values());

        // An existing site: applying defaults, as an upgrade does, leaves the stored name.
        foreach (['norm', 'vlen'] as $stored) {
            set_config('normfunction', $stored, 'local_stackmatheditor');
            admin_apply_default_settings(null, false);
            $this->assertSame(['matrix' => $stored, 'list' => $stored], $values());
        }

        // The way back: the field emptied on the settings page.
        $settings = array_filter(
            (array) admin_get_root(true)->locate('local_stackmatheditor')->settings,
            static fn($setting): bool => $setting->name === 'normfunction'
        );
        $this->assertCount(1, $settings);
        $this->assertSame('', reset($settings)->write_setting(''));
        $this->assertSame($auto, $values());
    }

    /**
     * The coordinate separator of points: one of three characters, "|" otherwise.
     *
     * @return void
     */
    public function test_coordinate_separator(): void {
        $this->resetAfterTest();
        $this->assertSame('|', definitions::get_coordinate_separator());
        foreach (['|', ';', ','] as $separator) {
            set_config('coordinateseparator', $separator, 'local_stackmatheditor');
            $this->assertSame($separator, definitions::get_coordinate_separator());
        }
        foreach (['/', ' ', '||', ''] as $other) {
            set_config('coordinateseparator', $other, 'local_stackmatheditor');
            $this->assertSame('|', definitions::get_coordinate_separator(), $other);
        }
    }

    /**
     * The button catalogue the JavaScript gets: every element of every group once, with its group,
     * and the popup and matrix buttons as what they are.
     *
     * @return void
     */
    public function test_button_catalogue_lists_every_element(): void {
        $catalogue = definitions::export_button_catalogue();
        $count = 0;
        foreach (definitions::get_element_groups() as $group) {
            $count += count($group['elements'] ?? []);
        }
        $this->assertCount($count, $catalogue);
        $this->assertNotEmpty($catalogue);
        foreach ($catalogue as $button) {
            $this->assertArrayHasKey($button['group'], definitions::get_element_groups());
            // Every button writes or runs something; none is of an unknown kind with no template.
            $this->assertContains($button['kind'], ['write', 'cmd', 'popup', 'matrix'], $button['display']);
            $this->assertNotSame('', $button['template'], $button['display']);
        }
    }
}
