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
 * Tests: a configuration table that is older than this version, or not there (#178).
 *
 * Sites that have used the plugin for long may still have the column "questionid", which no upgrade
 * step removes; its rows count for the quiz they belong to or as a global default, and nowhere else.
 * The two command line scripts say what they find on such a table, on one without the unique index,
 * and when the plugin's table is not there at all.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\config_manager
 * @covers     \local_stackmatheditor\data_maintenance
 */
final class older_table_178_test extends \advanced_testcase {
    /** @var string Name the table has while a test does without it. */
    private const PARKED = 'local_stackmatheditor_parked';

    /** @var \xmldb_table The plugin's table. */
    private \xmldb_table $table;

    /** @var \xmldb_field The column of the versions before 2026091502. */
    private \xmldb_field $column;

    /** @var \xmldb_index One row per scope. */
    private \xmldb_index $unique;

    protected function setUp(): void {
        parent::setUp();
        $this->resetAfterTest();
        $this->table = new \xmldb_table(config_manager::TABLE);
        $this->column = new \xmldb_field('questionid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $this->unique = new \xmldb_index('cmid_qbeid_uix', XMLDB_INDEX_UNIQUE, ['cmid', 'questionbankentryid']);
    }

    /**
     * The table as this version installs it, whatever the test did.
     */
    protected function tearDown(): void {
        global $DB;
        $dbman = $DB->get_manager();
        $parked = new \xmldb_table(self::PARKED);
        if ($dbman->table_exists($parked)) {
            $dbman->rename_table($parked, config_manager::TABLE);
        }
        $DB->delete_records(config_manager::TABLE);
        if ($dbman->field_exists($this->table, $this->column)) {
            $dbman->drop_field($this->table, $this->column);
        }
        if (!$dbman->index_exists($this->table, $this->unique)) {
            $dbman->add_index($this->table, $this->unique);
        }
        parent::tearDown();
    }

    /**
     * A row.
     *
     * @param int $cmid Course module, 0 for all.
     * @param int $qbeid Question bank entry, 0 for the quiz default.
     * @param array $config Configuration.
     * @param array $extra Other columns.
     * @return int Its id.
     */
    private function row(int $cmid, int $qbeid, array $config, array $extra = []): int {
        global $DB;
        return (int) $DB->insert_record(config_manager::TABLE, (object) ($extra + [
            'cmid' => $cmid,
            'questionbankentryid' => $qbeid,
            'allowed_elements' => json_encode((object) $config),
            'usermodified' => 2,
            'timecreated' => 100,
            'timemodified' => 100,
        ]));
    }

    /**
     * Rows of the old column: below every other level, and only where they belong.
     *
     * @return void
     */
    public function test_rows_by_question_id(): void {
        global $DB;
        $DB->get_manager()->add_field($this->table, $this->column);
        $size = ['_maxStructuredDimension' => 3];
        $this->row(0, 901, $size, ['questionid' => 71]);
        $this->row(50, 902, ['_maxStructuredDimension' => 4], ['questionid' => 72]);
        $this->row(50, 903, ['_maxStructuredDimension' => 6], ['questionid' => 72, 'timemodified' => 90]);
        $size = fn($config) => $config['_maxStructuredDimension'] ?? null;
        $read = fn(int $cmid, int $qbeid, int $qid) => $size(config_manager::get_config($cmid, $qbeid, $qid));

        $this->assertSame(3, $read(50, 11, 71), 'a global row reaches every quiz');
        $this->assertSame(4, $read(50, 12, 72), 'the newest row of the own quiz');
        $this->assertNull($read(51, 12, 72), 'no row of another quiz');
        $this->assertNull($read(50, 12, 73), 'no row of this question');

        // The same for all questions of a page at once.
        $many = config_manager::get_configs(50, [11, 12, 13, 14], [11 => 71, 12 => 72, 13 => 73]);
        $this->assertSame([3, 4, null, null], array_map($size, array_values($many)));
        $other = config_manager::get_configs(51, [12], [12 => 72]);
        $this->assertArrayNotHasKey('_maxStructuredDimension', $other[12]);

        // A row of the question's entry wins over the old one, in both reads.
        $this->row(50, 12, ['_maxStructuredDimension' => 7]);
        $this->assertSame(7, $read(50, 12, 72));
        $this->assertSame(7, config_manager::get_configs(50, [12], [12 => 72])[12]['_maxStructuredDimension']);

        $report = implode("\n", data_maintenance::legacy_diagnosis());
        $this->assertStringContainsString('Records using the old questionid column: 3', $report);
        $this->assertStringContainsString('only read for the quiz they belong to', $report);
        $DB->delete_records(config_manager::TABLE);
        $report = implode("\n", data_maintenance::legacy_diagnosis());
        $this->assertStringContainsString('Records using the old questionid column: 0', $report);
        $this->assertStringNotContainsString('only read for the quiz', $report);
    }

    /**
     * Two rows of one scope: reported, kept by a dry run, reduced to the one every read returns.
     *
     * @return void
     */
    public function test_two_rows_of_one_scope(): void {
        global $DB;
        $DB->get_manager()->drop_index($this->table, $this->unique);
        $this->assertFalse(data_maintenance::has_unique_scope_index());
        $course = $this->getDataGenerator()->create_course();
        $cmid = (int) $this->getDataGenerator()->create_module('quiz', ['course' => $course->id])->cmid;
        $keep = [];
        foreach ([0, 15] as $qbeid) {
            $this->row($cmid, $qbeid, ['_enabled' => true]);
            $keep[] = $this->row($cmid, $qbeid, ['_enabled' => false], ['timemodified' => 200]);
        }
        $single = $this->row($cmid, 16, []);

        $dry = implode("\n", data_maintenance::repair_report(false, true, false));
        $this->assertStringContainsString('Scopes with duplicate rows: 2', $dry);
        $this->assertStringContainsString("cmid={$cmid} qbeid=default", $dry);
        $this->assertStringContainsString("cmid={$cmid} qbeid=15", $dry);
        $this->assertStringContainsString('Dry run - nothing changed', $dry);
        $this->assertSame(5, $DB->count_records(config_manager::TABLE));

        $done = implode("\n", data_maintenance::repair_report(false, true, true));
        $this->assertStringContainsString('deleted: 2', $done);
        $left = array_map('intval', $DB->get_fieldset_select(config_manager::TABLE, 'id', '1 = 1 ORDER BY id'));
        $this->assertSame([...$keep, $single], $left);
        $this->assertSame(0, data_maintenance::repair_duplicates(), 'nothing left to do');
        $this->assertSame(0, config_manager::collapse_scope($cmid, 16));
    }

    /**
     * The plugin's files are there, its table is not: both scripts say so and end.
     *
     * @return void
     */
    public function test_no_table(): void {
        global $DB;
        $DB->get_manager()->rename_table($this->table, self::PARKED);
        $this->assertStringContainsString('does not exist', implode("\n", data_maintenance::legacy_diagnosis()));
        $this->assertStringContainsString('does not exist', implode("\n", data_maintenance::repair_report(true, true, true)));
        $this->assertFalse(data_maintenance::has_unique_scope_index());
    }

    /**
     * What a read leaves out is counted, whatever is stored instead of a configuration.
     *
     * @return void
     */
    public function test_diagnosis_of_unreadable_rows(): void {
        global $DB;
        $this->assertSame(['Configurations with unknown or invalid entries: none'], data_maintenance::schema_diagnosis());
        $rows = ['no json', '7', '{"_inputModes":"x","_inputModeDefaults":7}', '{"_inputModes":{"ans1":"normal","b":"?"}}'];
        foreach ($rows as $i => $json) {
            $DB->set_field(config_manager::TABLE, 'allowed_elements', $json, ['id' => $this->row(60, $i, [])]);
        }
        $modes = implode("\n", data_maintenance::input_mode_diagnosis());
        $this->assertStringContainsString('quiz defaults 0, input settings 1 (of them "normal": 1)', $modes);
        $this->assertStringContainsString('1 in quiz defaults, 2 in input settings', $modes);
        $this->assertStringStartsWith(
            'Configurations with unknown or invalid entries: 4',
            implode("\n", data_maintenance::schema_diagnosis())
        );
    }

    /**
     * Orphans, more than one deletion takes at once.
     *
     * @return void
     */
    public function test_many_orphans(): void {
        global $DB;
        $this->assertSame(0, data_maintenance::delete_orphans());
        for ($i = 1; $i <= 501; $i++) {
            $this->row(880000 + $i, 0, []);
        }
        $this->assertSame(501, data_maintenance::delete_orphans());
        $this->assertSame(0, $DB->count_records(config_manager::TABLE));
    }
}
