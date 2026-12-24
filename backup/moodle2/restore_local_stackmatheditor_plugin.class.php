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

/**
 * Restore of the editor configuration of an activity.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Restores the configurations of a quiz or adaptive quiz onto the new ids.
 *
 * Restore, import and duplication all run through here:
 *   - cmid is the new course module, never the one in the backup;
 *   - a question bank entry goes through the restore mapping (new entry, or the existing one the
 *     restore matched); a row whose entry the restored quiz does not use is dropped, so no row
 *     points into another course or at an entry that does not exist;
 *   - the quiz-level default is stored with questionbankentryid 0, also from backups that carry
 *     it empty; a second row for a scope updates the first when it is newer (unique index);
 *   - a configuration keeps the contract of config_schema (#153): what does not is left out and
 *     named in the restore log as a warning, and something that is no configuration is not
 *     restored - a configuration the scope already has stays;
 *   - usermodified is mapped to the restored user, or 0 when users are not part of the restore.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class restore_local_stackmatheditor_plugin extends restore_local_plugin {
    /** @var int[] Ids of the rows this restore inserted. */
    protected $restoredids = [];

    /**
     * Paths below the module element.
     *
     * @return restore_path_element[]
     */
    protected function define_module_plugin_structure() {
        return [
            new restore_path_element(
                'stackmatheditor_config',
                $this->get_pathfor('/stackmatheditor_configs/stackmatheditor_config')
            ),
        ];
    }

    /**
     * The course module being restored.
     *
     * The plugin hooks into the module structure only, so the task is the activity task; any
     * other task has no module and gives 0, which matches nothing.
     *
     * @return int Course module id, or 0.
     */
    private function restored_cmid(): int {
        $task = $this->task;
        return $task instanceof \restore_activity_task ? (int) $task->get_moduleid() : 0;
    }

    /**
     * One configuration row of the backup.
     *
     * @param mixed[] $data Row data.
     * @return void
     */
    public function process_stackmatheditor_config($data) {
        global $DB;
        $data = (object) $data;
        $table = \local_stackmatheditor\config_manager::TABLE;

        // Quiz-level default: 0 in backups of this version, empty in backups of versions that
        // stored it as NULL.
        $qbeid = \local_stackmatheditor\config_manager::QUIZ_DEFAULT;
        if (!empty($data->questionbankentryid)) {
            $old = (int) $data->questionbankentryid;
            $qbeid = (int) $this->get_mappingid('question_bank_entry', $old, $old);
        }

        $import = \local_stackmatheditor\config_schema::import($data->allowed_elements ?? null);
        if ($import['problems']) {
            $this->task->log(
                'local_stackmatheditor: configuration of '
                    . ($qbeid ? 'question bank entry ' . $qbeid : 'the activity')
                    . ($import['json'] === null ? ' not restored: ' : ' restored without: ')
                    . \local_stackmatheditor\config_schema::summary($import['problems']),
                backup::LOG_WARNING
            );
        }
        if ($import['json'] === null) {
            return;
        }
        $userid = (int) $this->get_mappingid('user', (int) $data->usermodified, 0);

        $column = \local_stackmatheditor\config_manager::get_config_column_public();
        $record = new \stdClass();
        $record->cmid = $this->restored_cmid();
        $record->questionbankentryid = $qbeid;
        $record->{$column} = $import['json'];
        $record->usermodified = $userid;
        $record->timecreated = (int) $data->timecreated;
        $record->timemodified = (int) $data->timemodified;

        // One row per scope is a unique index. A backup of a site that still had two rows for a
        // scope, or two entries the restore maps onto the same one, keeps the newer configuration
        // - the one the source site showed.
        $existing = $DB->get_record($table, ['cmid' => $record->cmid, 'questionbankentryid' => $qbeid]);
        if ($existing) {
            if ($record->timemodified >= (int) $existing->timemodified) {
                $record->id = $existing->id;
                $DB->update_record($table, $record);
            }
            return;
        }
        $this->restoredids[] = (int) $DB->insert_record($table, $record);
    }

    /**
     * After the whole restore: drop rows whose question the restored activity does not use.
     *
     * Runs after the restore because only then are the quiz slots and question references of
     * the new activity in place.
     *
     * @return void
     */
    public function after_restore_module() {
        global $DB;
        if (!$this->restoredids) {
            return;
        }
        $table = \local_stackmatheditor\config_manager::TABLE;
        $cmid = $this->restored_cmid();
        $cm = get_coursemodule_from_id('', $cmid, 0, false, IGNORE_MISSING);

        [$insql, $params] = $DB->get_in_or_equal($this->restoredids);
        $rows = $DB->get_records_select($table, "id {$insql}", $params);
        foreach ($rows as $row) {
            $qbeid = (int) $row->questionbankentryid;
            $keep = $cm && (
                $qbeid === \local_stackmatheditor\config_manager::QUIZ_DEFAULT
                || ($cm->modname === 'quiz'
                    && \local_stackmatheditor\quiz_helper::quiz_uses_entry((int) $cm->instance, $qbeid))
            );
            if (!$keep) {
                $DB->delete_records($table, ['id' => $row->id]);
                $this->task->log('local_stackmatheditor: configuration of question bank entry '
                    . $qbeid . ' dropped, the restored activity does not use it', backup::LOG_INFO);
            }
        }
        $this->restoredids = [];
    }
}
