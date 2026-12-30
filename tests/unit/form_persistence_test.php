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
 * What a configuration form stores, for inherit, on and off (#81, #73).
 *
 * The form always submits a value, pre-filled with what the level inherits. These cases pin down
 * which submissions become stored overrides and which keep the level inheriting - the difference
 * between "saved the toolbar groups" and "switched the editor on for this question".
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\config_manager::activation_to_store
 * @covers     \local_stackmatheditor\input_methods::to_store
 * @covers     \local_stackmatheditor\config_manager::get_own_config
 */
final class form_persistence_test extends \advanced_testcase {
    /**
     * Activation: what is stored for each combination.
     *
     * @return array
     */
    public static function activation_provider(): array {
        return [
            // Mode, existing, inherited, submitted, expected.
            'never saved, unchanged, mode 2'      => [2, null, false, false, null],
            'never saved, unchanged, mode 3'      => [3, null, true, true, null],
            'never saved, switched on, mode 2'    => [2, null, false, true, true],
            'never saved, switched off, mode 3'   => [3, null, true, false, false],
            'stored on stays on'                  => [2, true, false, true, true],
            'stored off stays off'                => [3, false, true, false, false],
            'stored on, explicitly switched off'  => [2, true, false, false, false],
            'stored off, now equal to inherited'  => [2, false, false, false, false],
            'field absent keeps what was stored'  => [2, true, false, null, true],
            'field absent, nothing stored'        => [3, null, true, null, null],
            'mode 0 stores nothing'               => [0, null, false, true, null],
            'mode 1 stores nothing'               => [1, null, true, false, null],
        ];
    }

    /**
     * Only a submission that says something becomes an override.
     *
     * @dataProvider activation_provider
     * @param int $mode Instance mode.
     * @param bool|null $existing Stored value.
     * @param bool $inherited Inherited value.
     * @param bool|null $submitted Submitted value.
     * @param bool|null $expected Value to store.
     * @return void
     */
    public function test_activation(
        int $mode,
        ?bool $existing,
        bool $inherited,
        ?bool $submitted,
        ?bool $expected
    ): void {
        $this->assertSame(
            $expected,
            config_manager::activation_to_store($mode, $existing, $inherited, $submitted)
        );
    }

    /**
     * Saving other settings does not change how a question inherits.
     *
     * The scenario behind #81's item: a question that has never been configured follows its
     * quiz. Saving its toolbar groups must leave it following the quiz, so that a later change
     * at quiz level still reaches it.
     *
     * @return void
     */
    public function test_saving_the_groups_keeps_the_question_inheriting(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        set_config('enabled', 2, 'local_stackmatheditor');

        config_manager::save_quiz_default(55, ['_enabled' => 1]);

        // The form shows "on", inherited; the teacher only changes groups and saves.
        $store = config_manager::activation_to_store(2, null, true, true);
        $elements = ['basic_operators' => 1];
        if ($store !== null) {
            $elements['_enabled'] = $store;
        }
        config_manager::save_config(55, 66, $elements);

        // The quiz is switched off afterwards: the question follows, because it never had a
        // value of its own.
        config_manager::save_quiz_default(55, ['_enabled' => 0]);
        $this->assertFalse(config_manager::get_effective_enabled(55, 66));
    }

    /**
     * A level's own values are not the merged ones (#81).
     *
     * The case above hands activation_to_store() a null by hand. The configuration page handed
     * it the merged configuration instead, in which a question that only inherits "on" has
     * "_enabled" set - and froze it on the next save. What the page has to ask is this.
     *
     * @return void
     */
    public function test_a_level_knows_what_it_stored_itself(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        set_config('enabled', 2, 'local_stackmatheditor');

        $this->assertNull(config_manager::get_own_config(55), 'no quiz record yet');
        $this->assertNull(config_manager::get_own_config(55, 66), 'no question record yet');

        config_manager::save_quiz_default(55, ['_enabled' => 1, '_maxStructuredDimension' => 7]);

        // What applies to the question includes the quiz values ...
        $merged = config_manager::get_config(55, 66);
        $this->assertTrue((bool) $merged['_enabled']);
        // ... what the question stored itself does not.
        $this->assertNull(config_manager::get_own_config(55, 66));
        $this->assertSame(7, config_manager::get_own_config(55)['_maxStructuredDimension']);

        config_manager::save_config(55, 66, ['basic_operators' => 1]);
        $own = config_manager::get_own_config(55, 66);
        $this->assertArrayNotHasKey('_enabled', $own);
        $this->assertArrayNotHasKey('_maxStructuredDimension', $own);

        // Another quiz is another context.
        $this->assertNull(config_manager::get_own_config(56, 66));
    }

    /**
     * The configuration page decides what to store from the level's own values (#81).
     *
     * @return void
     */
    public function test_the_page_asks_the_level_itself(): void {
        global $CFG;

        $source = file_get_contents($CFG->dirroot . '/local/stackmatheditor/classes/configure_controller.php');

        $this->assertStringContainsString('config_manager::get_own_config(', $source);
        foreach (['_enabled', '_maxStructuredDimension'] as $key) {
            $this->assertStringContainsString("isset(\$own['{$key}'])", $source, $key);
        }
        $this->assertStringContainsString("clean_list(\$own['_inputMethods']", $source);
        // The merged configuration must not come back as the "existing" value.
        $this->assertStringNotContainsString("isset(\$config['_enabled']) ? (bool)", $source);
        $this->assertStringNotContainsString("\$config['_inputMethods']", $source);
    }

    /**
     * The input methods: boxes that were not touched are not an override, an absent field keeps the
     * author's choice, and no box ticked never leaves a level without one (#73, 1.5).
     *
     * @return void
     */
    public function test_untouched_methods_keep_inheriting(): void {
        $above = ['none', 'softkeyboard', 'flick'];
        // Everything the level above allows: nothing stored, whatever was stored before.
        $this->assertNull(input_methods::to_store(null, $above, $above));
        $this->assertNull(input_methods::to_store(['flick'], $above, ['flick', 'none', 'softkeyboard']));
        // Fewer: stored, in the order of the choice.
        $this->assertSame(['none', 'flick'], input_methods::to_store(null, $above, ['flick', 'none']));
        // The editor is off here, the boxes are disabled and not submitted: the stored choice stays.
        $this->assertSame(['flick'], input_methods::to_store(['flick'], $above, null));
        $this->assertNull(input_methods::to_store(null, $above, null));
        // The form refuses an empty choice; nothing it lets through can empty a level either.
        $this->assertSame(['flick'], input_methods::to_store(['flick'], $above, []));
        $this->assertNull(input_methods::to_store(null, ['softkeyboard'], ['flick']));
        // What the level above does not allow at the moment was not in the form.
        $this->assertSame(['softkeyboard', 'flick'], input_methods::to_store(['flick'], ['softkeyboard'], ['softkeyboard']));
    }

    /**
     * Preview is defined: without a quiz there is only the instance mode (#81, item 27).
     *
     * A question preview has no course module, so no quiz or question override can apply. It
     * follows the instance mode: 0 and 2 show no editor, 1 and 3 do.
     *
     * @return void
     */
    public function test_preview_follows_the_instance_mode(): void {
        $this->resetAfterTest();

        $expected = [0 => false, 1 => true, 2 => false, 3 => true];
        foreach ($expected as $mode => $editor) {
            set_config('enabled', $mode, 'local_stackmatheditor');
            $this->assertSame(
                $editor,
                config_manager::get_effective_enabled(0, 0),
                "preview in mode $mode"
            );
        }
    }
}
