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
 * Lifecycle and integrity maintenance of the configuration table.
 *
 * Configuration rows with cmid > 0 belong to exactly one course module. When that course module
 * is deleted, its rows are meaningless and still carry a personal reference (usermodified), so they
 * are removed together with the course module. Rows whose module context no longer exists are
 * called orphans; they can stem from course deletions, which remove course modules without a
 * per-module event, or from sites on which the observer was not yet active.
 *
 * It also reports and repairs duplicate scope rows. One row per (cmid, questionbankentryid) is a
 * unique index of the table (docs/DATA-INTEGRITY.md), so on a current schema there are none; the
 * repair is for data a site holds while the index is not yet in place, and the upgrade runs the
 * same repair before it creates the index.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class data_maintenance {
    /** Rows with invalid entries that the diagnosis names one by one. */
    private const SCHEMA_ROWS = 50;

    /**
     * SQL condition selecting rows whose module context no longer exists.
     *
     * @param string $alias Alias of the configuration table in the query; an empty string refers
     *                      to the table by name, for statements without alias (DELETE, UPDATE).
     * @return string SQL fragment; needs the parameters of orphan_params().
     */
    public static function orphan_condition(string $alias = 'sme'): string {
        $table = $alias === '' ? '{' . config_manager::TABLE . '}' : $alias;
        return "{$table}.cmid > 0
                AND NOT EXISTS (SELECT 1
                                  FROM {context} octx
                                 WHERE octx.contextlevel = :orphanmodulelevel
                                       AND octx.instanceid = {$table}.cmid)";
    }

    /**
     * Parameters of orphan_condition().
     *
     * @return array<mixed> Named parameters.
     */
    public static function orphan_params(): array {
        return ['orphanmodulelevel' => CONTEXT_MODULE];
    }

    /**
     * Delete all configuration rows of one course module.
     *
     * @param int $cmid Course module id; 0 (the global scope) is never touched.
     * @return int Number of deleted rows.
     */
    public static function delete_for_cmid(int $cmid): int {
        global $DB;
        if ($cmid <= 0) {
            return 0;
        }
        $count = $DB->count_records(config_manager::TABLE, ['cmid' => $cmid]);
        if ($count) {
            $DB->delete_records(config_manager::TABLE, ['cmid' => $cmid]);
        }
        return $count;
    }

    /**
     * Rows whose module context no longer exists.
     *
     * @return \stdClass[] Records keyed by id (id, cmid, questionbankentryid, usermodified).
     */
    public static function find_orphans(): array {
        global $DB;
        $sql = "SELECT sme.id, sme.cmid, sme.questionbankentryid, sme.usermodified
                  FROM {" . config_manager::TABLE . "} sme
                 WHERE " . self::orphan_condition() . "
              ORDER BY sme.cmid, sme.id";
        return $DB->get_records_sql($sql, self::orphan_params());
    }

    /**
     * Delete all rows whose module context no longer exists.
     *
     * @return int Number of deleted rows.
     */
    public static function delete_orphans(): int {
        global $DB;
        $ids = array_keys(self::find_orphans());
        if (!$ids) {
            return 0;
        }
        foreach (array_chunk($ids, 500) as $chunk) {
            $DB->delete_records_list(config_manager::TABLE, 'id', $chunk);
        }
        return count($ids);
    }

    /**
     * Scopes (cmid, questionbankentryid) that hold more than one row.
     *
     * A quiz-level default is one scope whether it was stored as NULL (before 2026100801) or as
     * 0: the upgrade turns NULL into 0 and merges the two, so both count together here. On the
     * current schema there is no NULL and the unique index allows no second row.
     *
     * Read through a recordset, so every scope is reported - also several of one course module
     * (get_records_sql() would key the rows by their first column and keep one per cmid, #114).
     *
     * @return \stdClass[] Objects with cmid, questionbankentryid (0 for quiz defaults), records.
     */
    public static function find_duplicate_scopes(): array {
        global $DB;
        $sql = "SELECT cmid, COALESCE(questionbankentryid, 0) AS qbeid, COUNT(1) AS records
                  FROM {" . config_manager::TABLE . "}
              GROUP BY cmid, COALESCE(questionbankentryid, 0)
                HAVING COUNT(1) > 1
              ORDER BY cmid, COALESCE(questionbankentryid, 0)";
        $result = [];
        $rs = $DB->get_recordset_sql($sql);
        foreach ($rs as $row) {
            $scope = new \stdClass();
            $scope->cmid = (int) $row->cmid;
            $scope->questionbankentryid = (int) $row->qbeid;
            $scope->records = (int) $row->records;
            $result[] = $scope;
        }
        $rs->close();
        return $result;
    }

    /**
     * Every row of every duplicated scope, in the order the runtime reads them.
     *
     * One query for all scopes (no query per scope). The first row of each scope is the one every
     * read returns, the one the upgrade keeps and the one repair_config.php --duplicates keeps:
     * the newest timemodified, then the highest id (config_manager::READ_ORDER).
     *
     * @return array<mixed> "cmid/qbeid" => ['cmid', 'questionbankentryid', 'ids' (read order), 'kept'].
     */
    public static function describe_duplicate_scopes(): array {
        global $DB;
        $table = config_manager::TABLE;
        $sql = "SELECT t.id, t.cmid, COALESCE(t.questionbankentryid, 0) AS qbeid, t.timemodified
                  FROM {" . $table . "} t
                  JOIN (SELECT cmid, COALESCE(questionbankentryid, 0) AS qbeid
                          FROM {" . $table . "}
                      GROUP BY cmid, COALESCE(questionbankentryid, 0)
                        HAVING COUNT(1) > 1) d
                    ON d.cmid = t.cmid AND d.qbeid = COALESCE(t.questionbankentryid, 0)
              ORDER BY t.cmid, COALESCE(t.questionbankentryid, 0), t.timemodified DESC, t.id DESC";
        $result = [];
        $rs = $DB->get_recordset_sql($sql);
        foreach ($rs as $row) {
            $key = (int) $row->cmid . '/' . (int) $row->qbeid;
            if (!isset($result[$key])) {
                $result[$key] = [
                    'cmid' => (int) $row->cmid,
                    'questionbankentryid' => (int) $row->qbeid,
                    'ids' => [],
                    'kept' => (int) $row->id,
                ];
            }
            $result[$key]['ids'][] = (int) $row->id;
        }
        $rs->close();
        return $result;
    }

    /**
     * Is the configuration table on the current schema (2026100801 and later)?
     *
     * Current means: the unique index over (cmid, questionbankentryid) exists - one row per scope
     * is then enforced by the database, and a duplicate cannot be stored.
     *
     * @return bool
     */
    public static function has_unique_scope_index(): bool {
        global $DB;
        $dbman = $DB->get_manager();
        $table = new \xmldb_table(config_manager::TABLE);
        if (!$dbman->table_exists($table)) {
            return false;
        }
        $index = new \xmldb_index('cmid_qbeid_uix', XMLDB_INDEX_UNIQUE, ['cmid', 'questionbankentryid']);
        return $dbman->index_exists($table, $index);
    }

    /**
     * Reduce every duplicated scope to the row the runtime reads (newest timemodified, then id).
     *
     * @return int Number of deleted rows.
     */
    public static function repair_duplicates(): int {
        $deleted = 0;
        foreach (self::find_duplicate_scopes() as $scope) {
            $deleted += config_manager::collapse_scope($scope->cmid, $scope->questionbankentryid);
        }
        return $deleted;
    }

    /**
     * The report of cli/diagnose_legacy_config.php, line by line (#114).
     *
     * Read-only, a fixed number of queries whatever the number of scopes.
     *
     * @return string[] Lines.
     */
    public static function legacy_diagnosis(): array {
        global $DB;

        $table = config_manager::TABLE;
        $out = [];
        if (!$DB->get_manager()->table_exists($table)) {
            return ["The table {$table} does not exist - nothing to diagnose."];
        }

        $out[] = 'Configuration records: ' . $DB->count_records($table);
        if (self::has_unique_scope_index()) {
            $out[] = 'Schema: current - one row per (cmid, questionbankentryid) is enforced by the';
            $out[] = '  unique index cmid_qbeid_uix.';
        } else {
            $out[] = 'Schema: before 2026100801 - the database does not forbid a second row per scope.';
        }

        // 1. Duplicate scopes: all of them, each with its rows in read order.
        $duplicates = self::describe_duplicate_scopes();
        if ($duplicates) {
            $out[] = '';
            $out[] = 'Scopes with more than one row: ' . count($duplicates);
            foreach ($duplicates as $scope) {
                $out[] = sprintf(
                    '  cmid=%d qbeid=%s records=%d ids=%s kept=%d',
                    $scope['cmid'],
                    $scope['questionbankentryid'] === 0 ? 'default' : $scope['questionbankentryid'],
                    count($scope['ids']),
                    implode(',', $scope['ids']),
                    $scope['kept']
                );
            }
            $out[] = '  Every read returns the row named "kept": the newest timemodified, then the';
            $out[] = '  highest id. The upgrade to 2026100801 keeps exactly that row and removes the';
            $out[] = '  others; on a current schema repair_config.php --duplicates does the same.';
        } else {
            $out[] = 'Scopes with more than one row: none';
        }

        // 2. Records of the old questionid kind, where that column is still there.
        $columns = $DB->get_columns($table);
        if (isset($columns['questionid'])) {
            $legacy = $DB->count_records_select($table, 'questionid > 0');
            $out[] = "Records using the old questionid column: {$legacy}";
            if ($legacy) {
                $out[] = '  These are only read for the quiz they belong to, or as a global';
                $out[] = '  default (cmid = 0). Nothing else reaches them.';
            }
        } else {
            $out[] = 'Records using the old questionid column: the column does not exist here';
        }

        // 3. Question bank entries used in more than one quiz. Legitimate, and the situation in
        // which the removed layer leaked one quiz's configuration into another.
        $sql = "SELECT questionbankentryid, COUNT(DISTINCT cmid) AS quizzes
                  FROM {" . $table . "}
                 WHERE questionbankentryid > 0 AND cmid > 0
              GROUP BY questionbankentryid
                HAVING COUNT(DISTINCT cmid) > 1
              ORDER BY questionbankentryid";
        $shared = [];
        $rs = $DB->get_recordset_sql($sql);
        foreach ($rs as $row) {
            $shared[] = "  qbeid={$row->questionbankentryid} in {$row->quizzes} quizzes";
        }
        $rs->close();
        $out[] = 'Question bank entries configured in more than one quiz: ' . count($shared);
        $out = array_merge($out, $shared);

        // 4. Input modes (#135, #136, #148): who sets them, and values a read ignores.
        $out = array_merge($out, self::input_mode_diagnosis());

        // 5. Rows with entries that break the contract of a configuration (#153).
        $out = array_merge($out, self::schema_diagnosis());

        $out[] = '';
        if (!$duplicates && !$shared) {
            $out[] = 'Nothing to migrate: no ambiguous records, no configuration shared between';
            $out[] = 'quizzes. The scoped lookup behaves exactly as the previous one did here.';
        } else if ($shared) {
            $out[] = 'Since 2026091502 a configuration is only read in the quiz it was made for,';
            $out[] = 'plus the explicit global default (cmid = 0). Where the entries above differ';
            $out[] = 'between quizzes, each quiz now keeps its own - which is the point.';
        }
        return $out;
    }

    /**
     * Input modes in the table (#148): quiz defaults and input settings, and what a read ignores.
     *
     * Nothing is repaired: a value a read does not know (another word, a mode under the wrong
     * key, a malformed input name) is ignored by every read - definitions::clean_input_modes() and
     * clean_input_mode_defaults() - and replaced by the next save of that level.
     *
     * @return string[] Lines of the report.
     */
    public static function input_mode_diagnosis(): array {
        global $DB;
        $column = config_manager::get_config_column_public();
        $quizdefaults = 0;
        $quizignored = 0;
        $inputs = 0;
        $normal = 0;
        $inputignored = 0;
        $rs = $DB->get_recordset(config_manager::TABLE, null, 'id ASC', 'id, ' . $column);
        foreach ($rs as $row) {
            $config = json_decode((string) $row->$column, true);
            if (!is_array($config)) {
                continue;
            }
            if (array_key_exists('_inputModeDefaults', $config)) {
                $stored = is_array($config['_inputModeDefaults']) ? $config['_inputModeDefaults'] : [null];
                $clean = definitions::clean_input_mode_defaults($stored);
                $quizdefaults += (int) (bool) $clean;
                $quizignored += count($stored) - count($clean);
            }
            if (array_key_exists('_inputModes', $config)) {
                $stored = is_array($config['_inputModes']) ? $config['_inputModes'] : [null];
                $clean = definitions::clean_input_modes($stored);
                $inputs += count($clean);
                $normal += count(array_keys($clean, definitions::INPUT_MODE_NORMAL, true));
                $inputignored += count($stored) - count($clean);
            }
        }
        $rs->close();
        $out = [];
        $out[] = "Input modes: quiz defaults {$quizdefaults}, input settings {$inputs} (of them \"normal\": {$normal})";
        if ($quizignored || $inputignored) {
            $out[] = "  Values every read ignores: {$quizignored} in quiz defaults, {$inputignored} in input settings.";
            $out[] = '  They have no effect, and the next save of that level replaces them.';
        }
        return $out;
    }

    /**
     * Rows whose configuration breaks its contract (#153): which, and what a read leaves out.
     *
     * Read-only, and there is no automatic repair: such an entry has no effect already
     * (config_schema::read()), and the next save of that level writes a valid configuration.
     *
     * @return string[] Lines of the report.
     */
    public static function schema_diagnosis(): array {
        global $DB;
        $column = config_manager::get_config_column_public();
        $lines = [];
        $count = 0;
        $rs = $DB->get_recordset(config_manager::TABLE, null, 'id ASC', 'id, cmid, questionbankentryid, ' . $column);
        foreach ($rs as $row) {
            $problems = config_schema::import($row->$column)['problems'];
            if ($problems && ++$count <= self::SCHEMA_ROWS) {
                $lines[] = sprintf(
                    '  id=%d cmid=%d qbeid=%s: %s',
                    $row->id,
                    $row->cmid,
                    (int) $row->questionbankentryid === config_manager::QUIZ_DEFAULT ? 'default' : $row->questionbankentryid,
                    config_schema::summary($problems)
                );
            }
        }
        $rs->close();
        if (!$count) {
            return ['Configurations with unknown or invalid entries: none'];
        }
        array_unshift($lines, "Configurations with unknown or invalid entries: {$count}");
        if ($count > self::SCHEMA_ROWS) {
            $lines[] = '  ... and ' . ($count - self::SCHEMA_ROWS) . ' more';
        }
        $lines[] = '  Every read leaves these entries out; the next save of that level replaces them.';
        return $lines;
    }

    /**
     * The report, and with $execute the repair, of cli/repair_config.php - the script reads its
     * options and prints these lines (#132: the logic is here, where it is tested).
     *
     * With neither $orphans nor $duplicates both repairs are selected.
     *
     * @param bool $orphans Rows of deleted course modules.
     * @param bool $duplicates More than one row per (cmid, questionbankentryid).
     * @param bool $execute Apply the repair; without it the run only reports.
     * @return string[] Lines of the report, in order.
     */
    public static function repair_report(bool $orphans, bool $duplicates, bool $execute): array {
        global $DB;

        if (!$orphans && !$duplicates) {
            $orphans = true;
            $duplicates = true;
        }
        if (!$DB->get_manager()->table_exists(config_manager::TABLE)) {
            return ['The configuration table does not exist - nothing to repair.'];
        }

        $lines = [];
        if ($orphans) {
            $rows = self::find_orphans();
            $lines[] = 'Orphaned rows (module context gone): ' . count($rows);
            foreach ($rows as $row) {
                $lines[] = sprintf(
                    '  id=%d cmid=%d qbeid=%s usermodified=%d',
                    $row->id,
                    $row->cmid,
                    (int) $row->questionbankentryid === 0 ? 'default' : $row->questionbankentryid,
                    $row->usermodified
                );
            }
            if ($execute && $rows) {
                $lines[] = '  deleted: ' . self::delete_orphans();
            }
        }

        if ($duplicates) {
            $scopes = self::find_duplicate_scopes();
            $lines[] = 'Scopes with duplicate rows: ' . count($scopes);
            foreach ($scopes as $scope) {
                $lines[] = sprintf(
                    '  cmid=%d qbeid=%s records=%d',
                    $scope->cmid,
                    $scope->questionbankentryid === 0 ? 'default' : $scope->questionbankentryid,
                    $scope->records
                );
            }
            if ($execute && $scopes) {
                $lines[] = '  deleted: ' . self::repair_duplicates();
            }
        }

        if (!$execute) {
            $lines[] = 'Dry run - nothing changed. Run again with --execute to repair.';
        }
        return $lines;
    }
}
