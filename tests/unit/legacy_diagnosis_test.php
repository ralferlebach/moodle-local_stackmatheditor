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
 * The legacy diagnosis reports every duplicate scope, completely and read-only (#114).
 *
 * The fixture is the table as it was before 2026100801: no unique index, questionbankentryid
 * nullable, the quiz default stored as NULL. It holds several duplicate scopes of one course
 * module (quiz default as NULL and as 0, two questions) and one of a second course module. The
 * report has to name each scope with its exact count and the row the upgrade keeps, without a
 * duplicate-key warning and without changing a row. The schema is changed only in the PHPUnit
 * database and restored afterwards; nothing here touches a real site.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\data_maintenance::legacy_diagnosis
 * @covers     \local_stackmatheditor\data_maintenance::describe_duplicate_scopes
 * @covers     \local_stackmatheditor\data_maintenance::find_duplicate_scopes
 */
final class legacy_diagnosis_test extends \advanced_testcase {
    /** @var bool Whether the legacy schema is in place and has to be undone. */
    private bool $legacy = false;

    /**
     * The unique index.
     *
     * @return \xmldb_index
     */
    private function unique_index(): \xmldb_index {
        return new \xmldb_index('cmid_qbeid_uix', XMLDB_INDEX_UNIQUE, ['cmid', 'questionbankentryid']);
    }

    /**
     * The column as it is now (NOT NULL, default 0) or as it was (nullable).
     *
     * @param bool $notnull NOT NULL.
     * @return \xmldb_field
     */
    private function qbeid_field(bool $notnull): \xmldb_field {
        return new \xmldb_field(
            'questionbankentryid',
            XMLDB_TYPE_INTEGER,
            '10',
            null,
            $notnull ? XMLDB_NOTNULL : null,
            null,
            $notnull ? '0' : null,
            'cmid'
        );
    }

    /**
     * Put the table back into the pre-2026100801 shape.
     *
     * @return void
     */
    private function legacy_schema(): void {
        global $DB;
        $dbman = $DB->get_manager();
        $table = new \xmldb_table(config_manager::TABLE);
        $dbman->drop_index($table, $this->unique_index());
        $dbman->change_field_default($table, $this->qbeid_field(false));
        $dbman->change_field_notnull($table, $this->qbeid_field(false));
        $this->legacy = true;
    }

    /**
     * Restore the current schema, whatever the test did.
     *
     * @return void
     */
    protected function tearDown(): void {
        global $DB;
        if ($this->legacy) {
            $dbman = $DB->get_manager();
            $table = new \xmldb_table(config_manager::TABLE);
            $DB->delete_records(config_manager::TABLE);
            $dbman->change_field_default($table, $this->qbeid_field(true));
            $dbman->change_field_notnull($table, $this->qbeid_field(true));
            if (!$dbman->index_exists($table, $this->unique_index())) {
                $dbman->add_index($table, $this->unique_index());
            }
            $this->legacy = false;
        }
        parent::tearDown();
    }

    /**
     * Insert a raw row.
     *
     * @param int $cmid Course module id.
     * @param int|null $qbeid Entry, 0 or NULL.
     * @param int $time timemodified.
     * @return int Id.
     */
    private function row(int $cmid, ?int $qbeid, int $time): int {
        global $DB;
        return (int) $DB->insert_record(config_manager::TABLE, (object) [
            'cmid' => $cmid,
            'questionbankentryid' => $qbeid,
            'allowed_elements' => '{}',
            'usermodified' => 0,
            'timecreated' => $time,
            'timemodified' => $time,
        ]);
    }

    /**
     * A snapshot of the table.
     *
     * @return array Rows by id.
     */
    private function snapshot(): array {
        global $DB;
        return array_map(fn($r) => (array) $r, $DB->get_records(config_manager::TABLE, null, 'id'));
    }

    /**
     * Several duplicate scopes of one course module and one of another: all of them, exactly.
     *
     * @return void
     */
    public function test_legacy_fixture_reports_every_scope(): void {
        global $DB;
        $this->resetAfterTest();
        $this->legacy_schema();
        $this->assertFalse(data_maintenance::has_unique_scope_index());

        // Course module 700: quiz default as NULL (older) and as 0 twice; entry 11 three times,
        // entry 12 twice, entry 13 once. Course module 800: entry 11 twice. Course module 900:
        // nothing twice.
        $ids = [];
        $ids['700/default'] = [$this->row(700, null, 100), $this->row(700, 0, 300), $this->row(700, 0, 200)];
        $ids['700/11'] = [$this->row(700, 11, 100), $this->row(700, 11, 500), $this->row(700, 11, 500)];
        $ids['700/12'] = [$this->row(700, 12, 900), $this->row(700, 12, 100)];
        $this->row(700, 13, 100);
        $ids['800/11'] = [$this->row(800, 11, 50), $this->row(800, 11, 60)];
        $this->row(900, 11, 70);
        $before = $this->snapshot();

        $lines = data_maintenance::legacy_diagnosis();
        $text = implode("\n", $lines);

        $this->assertStringContainsString('Configuration records: 12', $text);
        $this->assertStringContainsString('Schema: before 2026100801', $text);
        $this->assertStringContainsString('Scopes with more than one row: 4', $text);
        // Each scope with its exact count, its rows in read order and the row that is kept.
        $expect = [
            '700/default' => [3, [$ids['700/default'][1], $ids['700/default'][2], $ids['700/default'][0]]],
            '700/11' => [3, [$ids['700/11'][2], $ids['700/11'][1], $ids['700/11'][0]]],
            '700/12' => [2, [$ids['700/12'][0], $ids['700/12'][1]]],
            '800/11' => [2, [$ids['800/11'][1], $ids['800/11'][0]]],
        ];
        foreach ($expect as $scope => [$records, $order]) {
            [$cmid, $qbeid] = explode('/', $scope);
            $this->assertStringContainsString(
                sprintf('  cmid=%d qbeid=%s records=%d ids=%s kept=%d', $cmid, $qbeid, $records, implode(',', $order), $order[0]),
                $text,
                $scope
            );
        }
        $this->assertStringNotContainsString('qbeid=13', $text);
        $this->assertStringNotContainsString('cmid=900', $text);
        // The wording matches what the upgrade and the repair actually do.
        $this->assertStringContainsString('newest timemodified, then the', $text);
        $this->assertStringNotContainsString('depends on the order', $text);
        $this->assertStringContainsString('Question bank entries configured in more than one quiz: 1', $text);
        $this->assertStringContainsString('qbeid=11 in 3 quizzes', $text);

        // The structured result agrees, and the database is unchanged.
        $scopes = data_maintenance::find_duplicate_scopes();
        $this->assertCount(4, $scopes);
        $this->assertSame([700, 0, 3], [$scopes[0]->cmid, $scopes[0]->questionbankentryid, $scopes[0]->records]);
        $this->assertSame($before, $this->snapshot());
        $this->assertDebuggingNotCalled();

        // The kept row is the one the upgrade keeps: run the upgrade's merge on the same data.
        foreach (data_maintenance::describe_duplicate_scopes() as $scope) {
            $where = $scope['questionbankentryid'] === 0
                ? 'cmid = :cmid AND (questionbankentryid = 0 OR questionbankentryid IS NULL)'
                : 'cmid = :cmid AND questionbankentryid = :qbeid';
            $winner = $DB->get_field_sql(
                "SELECT id FROM {" . config_manager::TABLE . "} WHERE {$where} ORDER BY " . config_manager::READ_ORDER,
                ['cmid' => $scope['cmid'], 'qbeid' => $scope['questionbankentryid']],
                IGNORE_MULTIPLE
            );
            $this->assertSame((int) $winner, $scope['kept']);
        }
    }

    /**
     * A clean, current installation: the zero report, and the index is recognised.
     *
     * @return void
     */
    public function test_current_schema_zero_report(): void {
        $this->resetAfterTest();
        $this->assertTrue(data_maintenance::has_unique_scope_index());
        $this->row(100, 0, 1);
        $this->row(100, 5, 1);
        $before = $this->snapshot();

        $text = implode("\n", data_maintenance::legacy_diagnosis());
        $this->assertStringContainsString('Schema: current', $text);
        $this->assertStringContainsString('Scopes with more than one row: none', $text);
        $this->assertStringContainsString('Nothing to migrate', $text);
        $this->assertSame([], data_maintenance::find_duplicate_scopes());
        $this->assertSame([], data_maintenance::describe_duplicate_scopes());
        $this->assertSame($before, $this->snapshot());
    }

    /**
     * A fixed number of queries, whatever the number of scopes.
     *
     * @return void
     */
    public function test_no_query_per_scope(): void {
        global $DB;
        $this->resetAfterTest();
        $this->legacy_schema();
        $count = function (int $scopes) use ($DB): int {
            $DB->delete_records(config_manager::TABLE);
            for ($i = 1; $i <= $scopes; $i++) {
                $this->row(1000 + $i, 5, 1);
                $this->row(1000 + $i, 5, 2);
            }
            $start = $DB->perf_get_queries();
            data_maintenance::legacy_diagnosis();
            return $DB->perf_get_queries() - $start;
        };
        // The first run fills the schema caches (columns, indexes); compared are warm runs.
        $count(1);
        $this->assertSame($count(2), $count(30));
    }
}
