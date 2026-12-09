<?php
// Psalm taint fixture (#121), never shipped and never run: .github is export-ignore.
// @expect none

class fixture_safe_external extends \core_external\external_api {
    public static function execute(int $cmid): array {
        global $DB;
        $params = self::validate_parameters(new \core_external\external_function_parameters([]), ['cmid' => $cmid]);
        return $DB->get_records_sql('SELECT id FROM {course_modules} WHERE id = ?', [$params['cmid']]);
    }
}
