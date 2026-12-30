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
 * The upgrade to 1.5: what students can do stays the same, on every level.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     ::xmldb_local_stackmatheditor_upgrade
 */
final class upgrade_150_test extends \advanced_testcase {
    /**
     * Run the last step from the build of 1.4.0.
     *
     * @return void
     */
    private function upgrade(): void {
        global $CFG;
        require_once($CFG->libdir . '/upgradelib.php');
        require_once($CFG->dirroot . '/local/stackmatheditor/db/upgrade.php');
        set_config('version', 2026122900, 'local_stackmatheditor');
        $this->assertTrue(xmldb_local_stackmatheditor_upgrade(2026122900));
        $this->assertSame('2026122901', (string) get_config('local_stackmatheditor', 'version'));
    }

    /**
     * Put a site back to 1.4.
     *
     * @param mixed $toggle Setting of the switch, null for a site that never saved it.
     * @param string|null $groups Stored symbol groups, null for none.
     * @return void
     */
    private function old_site($toggle, ?string $groups): void {
        $names = ['allowedmethods', 'defaultmethod', 'variablesfirst', 'variablessecond', 'default_groups', 'allowstudenttoggle'];
        foreach ($names as $name) {
            unset_config($name, 'local_stackmatheditor');
        }
        if ($toggle !== null) {
            set_config('allowstudenttoggle', $toggle, 'local_stackmatheditor');
        }
        if ($groups !== null) {
            set_config('default_groups', $groups, 'local_stackmatheditor');
        }
    }

    /**
     * The site: the switch becomes "without the editor" among the methods, Flick is not allowed.
     *
     * @return void
     */
    public function test_the_site(): void {
        $this->resetAfterTest();
        foreach ([[null, ['none', 'softkeyboard']], [1, ['none', 'softkeyboard']], [0, ['softkeyboard']]] as [$toggle, $allowed]) {
            $this->old_site($toggle, 'basic_operators,greek_lower');
            $this->upgrade();
            $this->assertSame($allowed, input_methods::site_allowed());
            $this->assertFalse(get_config('local_stackmatheditor', 'allowstudenttoggle'));
            $this->assertSame('softkeyboard', get_config('local_stackmatheditor', 'defaultmethod'));
            // A group the stored list does not know counts as off: digits and letters are added.
            $this->assertSame('numbers,letters,basic_operators,greek_lower', get_config('local_stackmatheditor', 'default_groups'));
            $on = array_keys(array_filter(config_manager::get_instance_defaults()));
            $this->assertSame(['numbers', 'letters', 'basic_operators', 'greek_lower'], $on);
            $this->assertNotContains('combinatorics', $on, 'no new button on the toolbar');
        }
        // A second run changes nothing, and a choice made since stays.
        set_config('allowedmethods', 'flick', 'local_stackmatheditor');
        $this->upgrade();
        $this->assertSame(['flick'], input_methods::site_allowed());
        $this->assertSame('numbers,letters,basic_operators,greek_lower', get_config('local_stackmatheditor', 'default_groups'));
        // A site that never saved the groups has the defaults of the code.
        $this->old_site(1, null);
        $this->upgrade();
        $this->assertFalse(get_config('local_stackmatheditor', 'default_groups'));
        $this->assertTrue(config_manager::get_instance_defaults()['letters']);
    }

    /**
     * Quizzes and questions: "no switch" becomes "the toolbar only"; the rest of each configuration, and
     * whatever is no valid value, stays as it is.
     *
     * @return void
     */
    public function test_quizzes_and_questions(): void {
        global $DB;
        $this->resetAfterTest();
        $this->old_site(1, null);
        $rows = [
            '{"brackets":true,"_allowStudentToggle":0,"_enabled":false}' =>
                '{"brackets":true,"_enabled":false,"_inputMethods":["softkeyboard"]}',
            '{"_allowStudentToggle":1}' => '{}',
            '{"_allowStudentToggle":"0","_inputModes":{"ans1":"chain"}}' =>
                '{"_inputModes":{"ans1":"chain"},"_inputMethods":["softkeyboard"]}',
            '{"_allowStudentToggle":null}' => '{}',
            '{"_allowStudentToggle":"perhaps","logic":true}' => '{"_allowStudentToggle":"perhaps","logic":true}',
            '["_allowStudentToggle"]' => '["_allowStudentToggle"]',
            '{"_allowStudentToggle":' => '{"_allowStudentToggle":',
            '{"logic":"_allowStudentToggle"}' => '{"logic":"_allowStudentToggle"}',
            '{"brackets":false}' => '{"brackets":false}',
        ];
        $ids = [];
        $qbeid = 0;
        foreach (array_keys($rows) as $json) {
            $ids[$json] = $DB->insert_record(config_manager::TABLE, (object) [
                'cmid' => 99, 'questionbankentryid' => $qbeid++, 'allowed_elements' => $json, 'usermodified' => 2,
                'timecreated' => 1, 'timemodified' => 1,
            ]);
        }
        // More rows than one batch, so that none is left out between two.
        for ($i = 0; $i < 510; $i++) {
            $DB->insert_record(config_manager::TABLE, (object) [
                'cmid' => 100, 'questionbankentryid' => $i, 'allowed_elements' => '{"_allowStudentToggle":0}', 'usermodified' => 2,
                'timecreated' => 1, 'timemodified' => 1,
            ]);
        }
        $this->upgrade();
        foreach ($rows as $old => $new) {
            $row = $DB->get_record(config_manager::TABLE, ['id' => $ids[$old]]);
            $this->assertSame($new, $row->allowed_elements, $old);
            $this->assertEquals(1, $row->timemodified, 'nobody edited it');
        }
        $this->assertSame(
            510,
            $DB->count_records_select(
                config_manager::TABLE,
                "cmid = 100 AND allowed_elements = '{\"_inputMethods\":[\"softkeyboard\"]}'"
            )
        );
        // Such a quiz offers the toolbar only, also when the site allows Flick later.
        set_config('allowedmethods', 'none,softkeyboard,flick', 'local_stackmatheditor');
        $this->assertSame(['softkeyboard'], input_methods::resolve(config_manager::get_quiz_default(99))['allowed']);
    }
}
