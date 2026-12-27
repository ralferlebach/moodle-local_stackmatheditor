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

// @copyright 2026 Ralf Erlebach
// @license https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
//
// Psalm taint fixture (#121), never shipped and never run: .github is export-ignore.
// @expect none

class fixture_safe_external extends \core_external\external_api {
    public static function execute(int $cmid): array {
        global $DB;
        $params = self::validate_parameters(new \core_external\external_function_parameters([]), ['cmid' => $cmid]);
        return $DB->get_records_sql('SELECT id FROM {course_modules} WHERE id = ?', [$params['cmid']]);
    }
}
