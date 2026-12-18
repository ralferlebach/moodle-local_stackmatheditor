<?php
// Psalm taint fixture (#121), never shipped and never run: .github is export-ignore.
// @expect TaintedSql

class fixture_unsafe_external extends \core_external\external_api {
    public static function execute(string $sort): array {
        global $DB;
        $params = self::validate_parameters(new \core_external\external_function_parameters([]), ['sort' => $sort]);
        return $DB->get_records_sql('SELECT id FROM {quiz} ORDER BY ' . $params['sort']);
    }
}
