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
 * #108: which editor a STACK free-text answer gets, per site, quiz and question, and what the page
 * runtime receives, with and without Moodle's TinyMCE available for the user.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\definitions::clean_freetext_editor
 * @covers     \local_stackmatheditor\definitions::get_instance_freetext_editor
 * @covers     \local_stackmatheditor\output\editor_injector
 */
final class freetext_editor_test extends \advanced_testcase {
    /** @var int Course module id used throughout. */
    private const CMID = 6160;

    /** @var int[] Question bank entry ids of the two slots. */
    private const QBE = [1 => 4141, 2 => 4242];

    /**
     * A private static method of the injector.
     *
     * @param string $name Method.
     * @param array $args Arguments.
     * @return mixed Result.
     */
    private function injector(string $name, array $args = []) {
        $method = new \ReflectionMethod(editor_injector::class, $name);
        return $method->invokeArgs(null, $args);
    }

    /**
     * Slot => merged config, as the injector receives it for a quiz attempt.
     *
     * @return array
     */
    private function slotconfigs(): array {
        $configs = config_manager::get_configs(self::CMID, array_values(self::QBE));
        return [1 => $configs[self::QBE[1]], 2 => $configs[self::QBE[2]]];
    }

    /**
     * Stored values are read strictly; anything else means "nothing stored here".
     *
     * @return void
     */
    public function test_stored_values_are_read_strictly(): void {
        $this->assertSame('formatted', definitions::clean_freetext_editor('formatted'));
        $this->assertSame('text', definitions::clean_freetext_editor('text'));
        foreach ([null, '', 'Formatted', 'html', 0, 1, true, false, ['text']] as $value) {
            $this->assertNull(definitions::clean_freetext_editor($value));
        }
    }

    /**
     * The site default: "formatted" when never saved, otherwise the saved value.
     *
     * @return void
     */
    public function test_site_default(): void {
        $this->resetAfterTest();
        unset_config('freetexteditor', 'local_stackmatheditor');
        $this->assertSame('formatted', definitions::get_instance_freetext_editor());
        set_config('freetexteditor', 'text', 'local_stackmatheditor');
        $this->assertSame('text', definitions::get_instance_freetext_editor());
        set_config('freetexteditor', 'nonsense', 'local_stackmatheditor');
        $this->assertSame('formatted', definitions::get_instance_freetext_editor());
    }

    /**
     * Site, quiz and question: the most specific level that says something wins, per slot.
     *
     * @return void
     */
    public function test_inheritance_per_slot(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        set_config('freetexteditor', 'formatted', 'local_stackmatheditor');

        // Nothing stored: the site default in every slot.
        $this->assertSame(
            [1 => 'formatted', 2 => 'formatted'],
            $this->injector('build_slot_freetext_editor', [$this->slotconfigs()])
        );

        // The quiz asks for plain text: every slot follows.
        config_manager::save_quiz_default(self::CMID, ['_freetextEditor' => 'text']);
        $this->assertSame(
            [1 => 'text', 2 => 'text'],
            $this->injector('build_slot_freetext_editor', [$this->slotconfigs()])
        );

        // One question asks for the formatted editor again: only that slot.
        config_manager::save_config(self::CMID, self::QBE[1], ['_freetextEditor' => 'formatted']);
        $this->assertSame(
            [1 => 'formatted', 2 => 'text'],
            $this->injector('build_slot_freetext_editor', [$this->slotconfigs()])
        );

        // The site default changes nothing where a level has its own value.
        set_config('freetexteditor', 'text', 'local_stackmatheditor');
        $this->assertSame(
            [1 => 'formatted', 2 => 'text'],
            $this->injector('build_slot_freetext_editor', [$this->slotconfigs()])
        );

        // An unreadable stored value counts as nothing stored.
        config_manager::save_config(self::CMID, self::QBE[2], []);
        $DB->set_field(
            config_manager::TABLE,
            'allowed_elements',
            '{"_freetextEditor":"wysiwyg"}',
            ['cmid' => self::CMID, 'questionbankentryid' => self::QBE[2]]
        );
        config_manager::save_quiz_default(self::CMID, ['matrix_operators' => 1]);
        $this->assertSame(
            [1 => 'formatted', 2 => 'text'],
            $this->injector('build_slot_freetext_editor', [$this->slotconfigs()])
        );
    }

    /**
     * Fields the slot map does not know (an adaptive quiz) follow the defaults the runtime gets.
     *
     * @return void
     */
    public function test_default_for_unknown_fields(): void {
        $this->resetAfterTest();
        set_config('freetexteditor', 'text', 'local_stackmatheditor');
        $this->assertSame('text', $this->injector('resolve_freetext_editor', [[]]));
        $this->assertSame('formatted', $this->injector('resolve_freetext_editor', [['_freetextEditor' => 'formatted']]));
        $this->assertSame('text', $this->injector('resolve_freetext_editor', [['_freetextEditor' => 'bogus']]));
    }

    /**
     * The formatted editor's options come from this plugin itself: no second plugin, no skip.
     * Without a slot asking for it, nothing is built; with plain text as the user's editor,
     * there is none.
     *
     * @return void
     */
    public function test_the_formatted_editor_needs_no_second_plugin(): void {
        global $PAGE;
        $this->resetAfterTest();
        $this->setAdminUser();
        $PAGE->set_context(\context_system::instance());
        $PAGE->set_url('/mod/quiz/attempt.php');

        $this->assertNull(\core_component::get_component_directory('tiny_stackmatheditor'));
        $options = $this->injector('resolve_freetext_tiny', ['formatted', []]);
        $this->assertIsArray($options);
        $this->assertSame(['lists', 'local_stackmatheditor/tiny_plugin'], array_keys($options['plugins']));
        $this->assertTrue($options['plugins']['local_stackmatheditor/tiny_plugin']['config']['freetext']);
        $this->assertFalse($options['branding']);

        // Every field plain text: no options at all.
        $this->assertNull($this->injector('resolve_freetext_tiny', ['text', [1 => 'text', 2 => 'text']]));
        // One slot formatted is enough.
        $this->assertIsArray($this->injector('resolve_freetext_tiny', ['text', [1 => 'text', 2 => 'formatted']]));

        // The user's own editor is plain text: no formatted editor.
        set_user_preference('htmleditor', 'textarea');
        $this->assertNull($this->injector('resolve_freetext_tiny', ['formatted', []]));
    }

    /**
     * The configuration form offers the choice, with "inherit" first.
     *
     * @return void
     */
    public function test_the_form_offers_the_choice(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id, 'name' => 'Test Quiz']);
        $form = new form\configure_form('/local/stackmatheditor/configure.php', [
            'mode' => 'quiz',
            'modname' => 'quiz',
            'questionrecord' => null,
            'activity' => $quiz,
            'grouplabels' => definitions::get_group_labels_with_examples(),
            'previewhtml' => '',
            'returnurl' => '',
            'instancemode' => 1,
            'dependencies' => [],
            'stacksemantics' => ['inputs' => [], 'editurl' => null],
        ]);
        $mform = (new \ReflectionProperty($form, '_form'))->getValue($form);
        $this->assertTrue($mform->elementExists('freetexteditor'));
        $values = array_map(fn($option) => $option['attr']['value'], $mform->getElement('freetexteditor')->_options);
        $this->assertSame(['', 'formatted', 'text'], $values);
    }
}
