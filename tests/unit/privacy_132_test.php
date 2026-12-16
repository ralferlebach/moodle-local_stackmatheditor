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

use core_privacy\local\request\approved_contextlist;
use core_privacy\local\request\approved_userlist;
use core_privacy\local\request\writer;
use local_stackmatheditor\privacy\provider;

/**
 * The privacy provider for contexts that hold nothing of the plugin (#132 AK03).
 *
 * A course or block context has no configuration rows: export, delete and the user list do nothing
 * there and touch no row elsewhere. A module context the user wrote nothing in exports nothing.
 * An empty user list deletes nothing. The site-wide rows (cmid 0) belong to the system context.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\privacy\provider
 */
final class privacy_132_test extends \core_privacy\tests\provider_testcase {
    /**
     * A row of the configuration table.
     *
     * @param int $cmid Course module (0 site-wide).
     * @param int $userid Author.
     * @return int Row id.
     */
    private function row(int $cmid, int $userid): int {
        global $DB;
        return (int) $DB->insert_record(config_manager::TABLE, (object) [
            'cmid' => $cmid,
            'questionbankentryid' => config_manager::QUIZ_DEFAULT,
            'allowed_elements' => '{"basic_operators":true}',
            'usermodified' => $userid,
            'timecreated' => time(),
            'timemodified' => time(),
        ]);
    }

    /**
     * Contexts without rows of the plugin: nothing exported, nothing deleted anywhere.
     *
     * @return void
     */
    public function test_contexts_without_rows(): void {
        global $DB;
        $this->resetAfterTest();
        // The export writer keeps what earlier tests of the run exported.
        writer::reset();
        $user = $this->getDataGenerator()->create_user();
        $other = $this->getDataGenerator()->create_user();
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);
        $this->row((int) $quiz->cmid, (int) $other->id);
        $coursecontext = \context_course::instance($course->id);
        $modulecontext = \context_module::instance($quiz->cmid);

        // A course context has no rows; a module context has the other user's row only.
        $list = new approved_contextlist($user, 'local_stackmatheditor', [$coursecontext->id, $modulecontext->id]);
        provider::export_user_data($list);
        $this->assertFalse(writer::with_context($coursecontext)->has_any_data());
        $this->assertFalse(writer::with_context($modulecontext)->has_any_data());

        provider::delete_data_for_user($list);
        provider::delete_data_for_all_users_in_context($coursecontext);
        provider::delete_data_for_users(new approved_userlist($coursecontext, 'local_stackmatheditor', [$other->id]));
        provider::delete_data_for_users(new approved_userlist($modulecontext, 'local_stackmatheditor', []));
        $this->assertSame((int) $other->id, (int) $DB->get_field(
            config_manager::TABLE,
            'usermodified',
            ['cmid' => $quiz->cmid]
        ));

        $userlist = new \core_privacy\local\request\userlist($coursecontext, 'local_stackmatheditor');
        provider::get_users_in_context($userlist);
        $this->assertSame([], $userlist->get_userids());
    }

    /**
     * Site-wide rows (cmid 0) are the system context's: found, exported and anonymised there.
     *
     * @return void
     */
    public function test_site_wide_rows_belong_to_the_system_context(): void {
        global $DB;
        $this->resetAfterTest();
        writer::reset();
        $user = $this->getDataGenerator()->create_user();
        $this->row(0, (int) $user->id);
        $system = \context_system::instance();
        $this->assertContainsEquals($system->id, provider::get_contexts_for_userid($user->id)->get_contextids());

        provider::export_user_data(new approved_contextlist($user, 'local_stackmatheditor', [$system->id]));
        $data = writer::with_context($system)->get_data([get_string('pluginname', 'local_stackmatheditor')]);
        $this->assertCount(1, $data->configurations);
        $this->assertSame(0, $data->configurations[0]->cmid);
        $this->assertNull($data->configurations[0]->questionbankentryid);

        provider::delete_data_for_all_users_in_context($system);
        $this->assertSame(0, (int) $DB->get_field(config_manager::TABLE, 'usermodified', ['cmid' => 0]));
    }
}
