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
 * Which input methods a student may choose from, over all levels (1.5, #73).
 *
 * What a level above took away, no level below gives back; an empty choice is the plain STACK input.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\input_methods
 * @covers     \local_stackmatheditor\input_method
 * @covers     \local_stackmatheditor\config_manager
 * @covers     \local_stackmatheditor\plugininfo\smeinput
 * @covers     \smeinput_flick\method
 * @covers     \smeinput_softkeyboard\method
 */
final class input_methods_test extends \advanced_testcase {
    /** @var int Course module id used throughout. */
    private const CMID = 4711;

    /** @var int Question bank entry id used throughout. */
    private const QBEID = 815;

    /**
     * What applies with these levels.
     *
     * @param string $site Setting of the site.
     * @param string[]|null $quiz List of the quiz.
     * @param string[]|null $question List of the question.
     * @return array{allowed: string[], start: string}
     */
    private function effective(string $site, ?array $quiz, ?array $question): array {
        set_config('allowedmethods', $site, 'local_stackmatheditor');
        config_manager::save_quiz_default(self::CMID, $quiz === null ? [] : ['_inputMethods' => $quiz]);
        config_manager::save_config(self::CMID, self::QBEID, $question === null ? [] : ['_inputMethods' => $question]);
        $one = input_methods::resolve(config_manager::get_config(self::CMID, self::QBEID));
        $many = input_methods::resolve(config_manager::get_configs(self::CMID, [self::QBEID])[self::QBEID]);
        $this->assertSame($one, $many, 'one question and a page of them');
        return $one;
    }

    /**
     * Every combination of the three levels: what applies is what all of them allow.
     *
     * @return void
     */
    public function test_every_combination(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $names = ['none', 'softkeyboard', 'flick'];
        $sets = [];
        for ($bits = 1; $bits < 8; $bits++) {
            $chosen = static fn(int $at): bool => (bool) ($bits & (1 << $at));
            $sets[] = array_values(array_filter($names, $chosen, ARRAY_FILTER_USE_KEY));
        }
        $checked = 0;
        foreach ($sets as $site) {
            foreach (array_merge([null], $sets) as $quiz) {
                foreach (array_merge([null], $sets) as $question) {
                    $expected = array_values(array_intersect($site, $quiz ?? $names, $question ?? $names)) ?: ['none'];
                    $actual = $this->effective(implode(',', $site), $quiz, $question);
                    $this->assertSame($expected, $actual['allowed'], json_encode([$site, $quiz, $question]));
                    $this->assertContains($actual['start'], $actual['allowed']);
                    // Whoever has a method starts with one unless an author says otherwise.
                    $this->assertSame($expected === ['none'], $actual['start'] === 'none');
                    $checked++;
                }
            }
        }
        $this->assertSame(7 * 8 * 8, $checked);
    }

    /**
     * What a field starts with: the most specific wish that is allowed.
     *
     * @return void
     */
    public function test_the_start(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        set_config('allowedmethods', 'none,softkeyboard,flick', 'local_stackmatheditor');
        $start = static fn(array $config): string => input_methods::resolve($config)['start'];
        $this->assertSame('softkeyboard', $start([]));
        set_config('defaultmethod', 'flick', 'local_stackmatheditor');
        $this->assertSame('flick', $start([]));
        $this->assertSame('none', $start(['_defaultMethod' => 'none']));
        $this->assertSame('flick', $start(['_defaultMethod' => 'handwriting']));
        $this->assertSame('softkeyboard', $start(['_inputMethods' => ['none', 'softkeyboard']]));
        $this->assertSame('flick', $start(['_inputMethods' => ['none', 'flick'], '_defaultMethod' => 'softkeyboard']));
        set_config('defaultmethod', '', 'local_stackmatheditor');
        $this->assertSame('flick', $start(['_inputMethods' => ['none', 'flick']]));
        // The most specific level decides.
        config_manager::save_quiz_default(self::CMID, ['_defaultMethod' => 'none']);
        config_manager::save_config(self::CMID, self::QBEID, ['_defaultMethod' => 'flick']);
        $this->assertSame('flick', $start(config_manager::get_config(self::CMID, self::QBEID)));
        $this->assertSame('none', $start(config_manager::get_quiz_default(self::CMID)));
    }

    /**
     * A site that never saved the setting has what 1.4 had, and Flick is not part of it.
     *
     * @return void
     */
    public function test_the_default_of_the_site(): void {
        $this->resetAfterTest();
        unset_config('allowedmethods', 'local_stackmatheditor');
        $this->assertSame(['none', 'softkeyboard'], input_methods::site_allowed());
        set_config('allowedmethods', 'flick,unknown', 'local_stackmatheditor');
        $this->assertSame(['flick'], input_methods::site_allowed());
        set_config('allowedmethods', '', 'local_stackmatheditor');
        $this->assertSame(['none'], input_methods::resolve([])['allowed']);
    }

    /**
     * Both methods are plugins of their own: found by Moodle, in the overview, switched there one by one,
     * and always of the parent's build.
     *
     * @return void
     */
    public function test_the_methods_are_plugins(): void {
        global $CFG;
        $this->resetAfterTest();
        $this->assertSame(['softkeyboard', 'flick'], array_keys(input_methods::installed()));
        $parent = \core_plugin_manager::instance()->get_plugin_info('local_stackmatheditor');
        foreach (input_methods::installed() as $name => $method) {
            $this->assertSame($name, $method->get_id());
            $info = \core_plugin_manager::instance()->get_plugin_info('smeinput_' . $name);
            $this->assertInstanceOf(plugininfo\smeinput::class, $info);
            $this->assertStringContainsString('section=local_stackmatheditor', $info->get_settings_url()->out(false));
            $this->assertEquals($parent->versiondisk, $info->versiondisk, $name . ': the parent\'s build');
            $this->assertEquals(['local_stackmatheditor' => $parent->versiondisk], $info->dependencies);
            $this->assertSame('local_stackmatheditor', $info->get_parent_plugin());
            $this->assertTrue($info->is_uninstall_allowed());
            $this->assertFileExists($CFG->dirroot . "/local/stackmatheditor/input/{$name}/amd/build/method.min.js");
            $provider = "\\smeinput_{$name}\\privacy\\provider";
            $this->assertTrue(get_string_manager()->string_exists($provider::get_reason(), 'smeinput_' . $name));
        }
        $this->assertTrue(plugininfo\smeinput::plugintype_supports_disabling());
        $this->assertStringContainsString('section=local_stackmatheditor', plugininfo\smeinput::get_manage_url()->out(false));

        set_config('allowedmethods', 'none,softkeyboard', 'local_stackmatheditor');
        $this->assertSame(['softkeyboard' => 'softkeyboard'], plugininfo\smeinput::get_enabled_plugins());
        $this->assertTrue(plugininfo\smeinput::enable_plugin('flick', 1));
        $this->assertFalse(plugininfo\smeinput::enable_plugin('flick', 1));
        $this->assertSame(['none', 'softkeyboard', 'flick'], input_methods::site_allowed());
        $this->assertTrue(plugininfo\smeinput::enable_plugin('softkeyboard', 0));
        $this->assertFalse(plugininfo\smeinput::enable_plugin('nothing', 1));
        $this->assertTrue(plugininfo\smeinput::enable_plugin('flick', 0));
        $this->assertSame(['none'], input_methods::site_allowed());
    }

    /**
     * What the page hands to the browser: modules, names, kinds and texts, nothing about an answer.
     *
     * @return void
     */
    public function test_the_export(): void {
        $export = input_methods::export_for_js(['none', 'flick', 'unknown']);
        $this->assertSame(['flick'], array_keys($export));
        $this->assertSame('smeinput_flick/method', $export['flick']['module']);
        $this->assertSame(['line', 'lines'], $export['flick']['kinds'], 'no Flick in free text');
        $this->assertSame(
            ['line', 'lines', 'freetext'],
            input_methods::export_for_js(['softkeyboard'])['softkeyboard']['kinds']
        );
        $this->assertSame(array_merge(['none'], array_keys(input_methods::installed())), array_keys(input_methods::labels()));
        foreach ((array) $export['flick']['strings'] as $key => $text) {
            $this->assertNotSame('', $text, $key);
            $this->assertStringNotContainsString('[[', $text);
        }
        // Every text the Flick keys ask for is delivered.
        $source = '';
        foreach (glob(__DIR__ . '/../../input/flick/amd/src/*.js') as $file) {
            $source .= file_get_contents($file);
        }
        $calls = "\\b(?:text|say|named)\\('([a-z_]+)'";
        preg_match_all("/$calls|strings\\.([a-z_]+)|'[^']+': \\['[^']+', '([a-z_]+)'/", $source, $m);
        $asked = array_unique(array_filter(array_merge($m[1], $m[2], $m[3])));
        $this->assertGreaterThan(30, count($asked));
        $this->assertSame([], array_values(array_diff($asked, array_keys((array) $export['flick']['strings']))));
    }

    /**
     * A stored list or name that is none.
     *
     * @return void
     */
    public function test_what_is_no_list(): void {
        foreach ([null, 'flick', [], ['Flick'], [1], ['a b'], array_fill(0, 21, 'flick')] as $value) {
            $this->assertNull(input_methods::clean_list($value));
        }
        $this->assertSame(['flick', 'none'], input_methods::clean_list(['flick', 'none', 'flick']));
        $this->assertNull(input_methods::clean_name('Flick'));
        $this->assertNull(input_methods::clean_name(['flick']));
    }

    /**
     * The setting of the site: at least one method, and what is no list of boxes changes nothing.
     *
     * @return void
     */
    public function test_the_setting_of_the_site(): void {
        global $CFG;
        $this->resetAfterTest();
        require_once($CFG->libdir . '/adminlib.php');
        $setting = new admin_setting_input_methods(
            'local_stackmatheditor/allowedmethods',
            'Methods',
            '',
            [],
            input_methods::labels()
        );
        $this->assertSame('', $setting->write_setting(['none' => '1', 'softkeyboard' => '0', 'flick' => '1']));
        $this->assertSame(['none', 'flick'], input_methods::site_allowed());
        $refused = $setting->write_setting(['none' => '0', 'softkeyboard' => '0', 'flick' => '0']);
        $this->assertSame(get_string('error_noinputmethod', 'local_stackmatheditor'), $refused);
        $this->assertSame('', $setting->write_setting('softkeyboard'));
        $this->assertSame(['none', 'flick'], input_methods::site_allowed());
    }

    /**
     * A method that was uninstalled: where a level allows only that one, the STACK input is left; where
     * others are allowed, they are. Nothing is taken out of the stored lists.
     *
     * @return void
     */
    public function test_a_method_that_is_gone(): void {
        $this->resetAfterTest();
        set_config('allowedmethods', 'softkeyboard,handwriting', 'local_stackmatheditor');
        $only = ['_inputMethods' => ['handwriting'], '_defaultMethod' => 'handwriting'];
        $this->assertSame(['allowed' => ['none'], 'start' => 'none'], input_methods::resolve($only));
        $both = ['_inputMethods' => ['softkeyboard', 'handwriting'], '_defaultMethod' => 'handwriting'];
        $this->assertSame(['allowed' => ['softkeyboard'], 'start' => 'softkeyboard'], input_methods::resolve($both));
        $this->assertSame('softkeyboard,handwriting', get_config('local_stackmatheditor', 'allowedmethods'));
        $this->assertSame(['handwriting'], input_methods::clean_list($only['_inputMethods']));
    }
}
