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

function fixture_safe_sql(): array {
    global $DB;
    $name = optional_param('name', '', PARAM_RAW);
    $ids = optional_param_array('ids', [], PARAM_INT);
    [$insql, $inparams] = $DB->get_in_or_equal($ids ?: [0], SQL_PARAMS_NAMED);
    return $DB->get_records_sql("SELECT id FROM {user} WHERE username = :name AND id $insql",
        ['name' => $name] + $inparams);
}
