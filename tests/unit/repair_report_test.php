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
 * What cli/repair_config.php reports and repairs (#132 AK03): data_maintenance::repair_report().
 *
 * A dry run reports and changes nothing; --execute deletes exactly the orphaned rows; the live
 * configuration of an existing quiz is never touched. Duplicate scopes cannot be written any more
 * (unique index, config_scope_integrity_test), so their section reports none.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\data_maintenance::repair_report
 */
final class repair_report_test extends \advanced_testcase {
    /**
     * A row of the configuration table.
     *
     * @param int $cmid Course module.
     * @param int|null $qbeid Entry, null for the quiz default.
     * @param int $userid Author.
     * @return int Row id.
     */
    private function row(int $cmid, ?int $qbeid, int $userid): int {
        global $DB;
        return (int) $DB->insert_record(config_manager::TABLE, (object) [
            'cmid' => $cmid,
            'questionbankentryid' => $qbeid ?? config_manager::QUIZ_DEFAULT,
            'allowed_elements' => '{"basic_operators":true}',
            'usermodified' => $userid,
            'timecreated' => time(),
            'timemodified' => time(),
        ]);
    }

    /**
     * Orphans of a deleted quiz next to a live quiz's row.
     *
     * @return array [live row id, orphan ids]
     */
    private function rows(): array {
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);
        $live = $this->row((int) $quiz->cmid, null, 2);
        return [$live, [$this->row(999990, null, 5), $this->row(999990, 12, 6)]];
    }

    /**
     * Without options: both sections, a dry run that lists the orphans and changes nothing.
     *
     * @return void
     */
    public function test_dry_run_reports_both_and_changes_nothing(): void {
        global $DB;
        [$live, $orphans] = $this->rows();
        $lines = data_maintenance::repair_report(false, false, false);
        $this->assertSame([
            'Orphaned rows (module context gone): 2',
            sprintf('  id=%d cmid=999990 qbeid=default usermodified=5', $orphans[0]),
            sprintf('  id=%d cmid=999990 qbeid=12 usermodified=6', $orphans[1]),
            'Scopes with duplicate rows: 0',
            'Dry run - nothing changed. Run again with --execute to repair.',
        ], $lines);
        $this->assertSame(3, $DB->count_records(config_manager::TABLE));
        $this->assertTrue($DB->record_exists(config_manager::TABLE, ['id' => $live]));
    }

    /**
     * --orphans --execute: the orphans are deleted, the live row stays, no dry-run line.
     *
     * @return void
     */
    public function test_execute_deletes_the_orphans_only(): void {
        global $DB;
        [$live] = $this->rows();
        $lines = data_maintenance::repair_report(true, false, true);
        $this->assertSame('Orphaned rows (module context gone): 2', $lines[0]);
        $this->assertSame('  deleted: 2', end($lines));
        $this->assertNotContains('Scopes with duplicate rows: 0', $lines);
        $this->assertSame([$live], array_map('intval', $DB->get_fieldset_select(config_manager::TABLE, 'id', '1 = 1')));
        // A second run finds nothing and deletes nothing.
        $this->assertSame(['Orphaned rows (module context gone): 0'], data_maintenance::repair_report(true, false, true));
    }

    /**
     * --duplicates alone: only that section.
     *
     * @return void
     */
    public function test_duplicates_only(): void {
        $this->rows();
        $this->assertSame([
            'Scopes with duplicate rows: 0',
            'Dry run - nothing changed. Run again with --execute to repair.',
        ], data_maintenance::repair_report(false, true, false));
        $this->assertSame(['Scopes with duplicate rows: 0'], data_maintenance::repair_report(false, true, true));
    }

    /**
     * cli/repair_config.php reads its options and prints these lines - no repair logic of its own.
     *
     * @return void
     */
    public function test_the_script_prints_the_report(): void {
        global $CFG;
        $source = file_get_contents($CFG->dirroot . '/local/stackmatheditor/cli/repair_config.php');
        $this->assertStringContainsString('data_maintenance::repair_report(', $source);
        foreach (['find_orphans', 'delete_orphans', 'find_duplicate_scopes', 'repair_duplicates', '$DB'] as $gone) {
            $this->assertStringNotContainsString($gone, $source, $gone);
        }
    }
}
