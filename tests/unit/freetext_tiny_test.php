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

use local_stackmatheditor\output\freetext_tiny;

/**
 * #108: the formatted free-text editor is part of this plugin - one installable component.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\output\freetext_tiny
 */
final class freetext_tiny_test extends \advanced_testcase {
    /**
     * A page context for the editor.
     *
     * @return \context
     */
    private function page(): \context {
        global $PAGE;
        $this->setAdminUser();
        $context = \context_system::instance();
        $PAGE->set_context($context);
        $PAGE->set_url('/mod/quiz/attempt.php');
        return $context;
    }

    /**
     * The options: lists and the formula objects, nothing else; no branding link, no extra
     * elements, no file picker, no draft area.
     *
     * @return void
     */
    public function test_options_are_cut_down_to_the_format(): void {
        $this->resetAfterTest();
        $context = $this->page();
        $this->assertNull(freetext_tiny::unavailable_reason());
        $options = freetext_tiny::editor_options($context);
        $this->assertIsArray($options);
        $this->assertSame(['lists', 'local_stackmatheditor/tiny_plugin'], array_keys($options['plugins']));
        $plugin = $options['plugins']['local_stackmatheditor/tiny_plugin'];
        $this->assertSame(
            ['local_stackmatheditor/tiny_formula', 'local_stackmatheditor/tiny_formulablock'],
            $plugin['buttons']
        );
        $this->assertSame(['freetext' => true, 'contract' => 'freetext-markdown-1'], $plugin['config']);
        $this->assertFalse($options['branding']);
        $this->assertSame('', $options['extended_valid_elements']);
        $this->assertSame(0, $options['draftitemid']);
        $this->assertEquals(new \stdClass(), $options['filepicker']);
        $this->assertSame($context->id, $options['context']);
        // JSON for the page runtime.
        $this->assertNotFalse(json_encode($options));
    }

    /**
     * Moodle's own editors never get the component: it is no tiny plugin, and the editor
     * manager's configuration for any other editor does not contain it.
     *
     * @return void
     */
    public function test_moodle_editors_never_get_it(): void {
        $this->resetAfterTest();
        $context = $this->page();
        $this->assertNull(\core_component::get_component_directory('tiny_stackmatheditor'));
        $this->assertArrayNotHasKey('stackmatheditor', \core_component::get_plugin_list('tiny'));

        $manager = new \editor_tiny\manager();
        foreach ([[], ['context' => $context, 'maxfiles' => -1]] as $opts) {
            $config = $manager->get_plugin_configuration($context, $opts, []);
            $this->assertArrayNotHasKey(freetext_tiny::PLUGIN, $config);
            $this->assertArrayNotHasKey('tiny_stackmatheditor/plugin', $config);
        }
    }

    /**
     * Not available: plain text as the user's editor, TinyMCE switched off on the site.
     *
     * @return void
     */
    public function test_not_available(): void {
        $this->resetAfterTest();
        $context = $this->page();

        set_user_preference('htmleditor', 'textarea');
        $this->assertSame('preference', freetext_tiny::unavailable_reason());
        $this->assertNull(freetext_tiny::editor_options($context));
        unset_user_preference('htmleditor');
        $this->assertIsArray(freetext_tiny::editor_options($context));

        set_config('texteditors', 'textarea');
        \core_plugin_manager::reset_caches();
        $this->assertSame('notiny', freetext_tiny::unavailable_reason());
        $this->assertNull(freetext_tiny::editor_options($context));
    }

    /**
     * One installable component: no dependency on, no files of, a second plugin.
     *
     * @return void
     */
    public function test_one_component(): void {
        global $CFG;
        $plugin = new \stdClass();
        require($CFG->dirroot . '/local/stackmatheditor/version.php');
        $this->assertSame('local_stackmatheditor', $plugin->component);
        $this->assertArrayNotHasKey('tiny_stackmatheditor', $plugin->dependencies ?? []);
        $this->assertDirectoryDoesNotExist($CFG->dirroot . '/local/stackmatheditor/adapters');
        foreach (['tiny_plugin', 'tiny_commands', 'tiny_configuration', 'tiny_options', 'tiny_common'] as $module) {
            $this->assertFileExists($CFG->dirroot . '/local/stackmatheditor/amd/build/' . $module . '.min.js');
        }
    }
}
