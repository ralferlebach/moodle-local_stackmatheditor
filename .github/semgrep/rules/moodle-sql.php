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
// Semgrep rule tests for moodle-sql.yaml (#122 D01): "ruleid:" lines must be reported, "ok:" lines
// must not. Test data only; .github is export-ignore.

function unsafe_request_concat() {
    global $DB;
    $name = optional_param('name', '', PARAM_RAW);
    // ruleid: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
    return $DB->get_records_sql("SELECT id FROM {user} WHERE username = '" . $name . "'");
}

function unsafe_request_interpolation() {
    global $DB;
    $sort = optional_param('sort', 'id', PARAM_ALPHANUMEXT);
    // ruleid: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
    return $DB->get_records_sql("SELECT id FROM {user} ORDER BY $sort");
}

function unsafe_indirect_assignment() {
    global $DB;
    $where = required_param('where', PARAM_TEXT);
    $sql = "SELECT id FROM {user} WHERE " . $where;
    // ruleid: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
    return $DB->get_records_sql($sql);
}

function unsafe_select_sink() {
    global $DB;
    $where = required_param('where', PARAM_RAW);
    // ruleid: sme-moodle-sql-taint
    return $DB->get_records_select('user', $where);
}

function unsafe_clean_param_raw() {
    global $DB;
    $v = clean_param($_GET['v'], PARAM_RAW);
    // ruleid: sme-moodle-sql-taint
    return $DB->get_records_select('user', 'username = ' . $v);
}

class unsafe_webservice extends \core_external\external_api {
    public static function execute($sort) {
        global $DB;
        $params = self::validate_parameters(self::execute_parameters(), ['sort' => $sort]);
        // ruleid: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
        return $DB->get_records_sql('SELECT id FROM {quiz} ORDER BY ' . $params['sort']);
    }
}

function unsafe_second_order($id) {
    global $DB;
    $stored = $DB->get_field('local_x', 'filter', ['id' => $id]);
    // ruleid: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
    return $DB->execute("DELETE FROM {local_x} WHERE " . $stored);
}

function unsafe_function_argument($column) {
    global $DB;
    // ruleid: sme-moodle-sql-unbound-value
    return $DB->get_records_sql("SELECT $column FROM {user}");
}

function safe_named_placeholder() {
    global $DB;
    $name = optional_param('name', '', PARAM_RAW);
    // ok: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
    return $DB->get_records_sql('SELECT id FROM {user} WHERE username = :name', ['name' => $name]);
}

function safe_positional_placeholder() {
    global $DB;
    $name = optional_param('name', '', PARAM_RAW);
    // ok: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
    return $DB->get_records_select('user', 'username = ?', [$name]);
}

function safe_in_or_equal() {
    global $DB;
    $ids = optional_param_array('ids', [], PARAM_RAW);
    [$insql, $inparams] = $DB->get_in_or_equal($ids, SQL_PARAMS_NAMED);
    // ok: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
    return $DB->get_records_sql("SELECT id FROM {user} WHERE id $insql", $inparams);
}

function safe_in_or_equal_list() {
    global $DB;
    $ids = optional_param_array('ids', [], PARAM_RAW);
    list($insql, $inparams) = $DB->get_in_or_equal($ids);
    // ok: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
    return $DB->get_records_select('user', "id $insql", $inparams);
}

class safe_constants {
    const TABLE = 'local_x';
    public static function read() {
        global $DB;
        // ok: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
        return $DB->get_records_sql("SELECT id FROM {" . self::TABLE . "} WHERE cmid = ?", [1]);
    }
}

function safe_int_param() {
    global $DB;
    $id = optional_param('id', 0, PARAM_INT);
    // ok: sme-moodle-sql-taint
    return $DB->get_records_select('user', 'id = ' . $id);
}

function safe_cast() {
    global $DB;
    $id = (int) $_GET['id'];
    // ok: sme-moodle-sql-taint
    return $DB->get_records_select('user', 'id = ' . $id);
}

function safe_sql_fragment() {
    global $DB;
    $like = $DB->sql_like('username', ':name', false);
    // ok: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
    return $DB->get_records_sql("SELECT id FROM {user} WHERE $like", ['name' => 'a%']);
}

function safe_table_variables($tablefromcaller) {
    global $DB;
    $table = 'local_stackmatheditor';
    // ok: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
    $DB->get_records_sql("SELECT id FROM {" . $table . "} WHERE cmid > 0");
    $sql = "SELECT id FROM {" . $tablefromcaller . "} t WHERE t.cmid = :cmid";
    // ok: sme-moodle-sql-taint, sme-moodle-sql-unbound-value
    return $DB->get_records_sql($sql, ['cmid' => 1]);
}

function unsafe_table_then_value($tablefromcaller, $value) {
    global $DB;
    // ruleid: sme-moodle-sql-unbound-value
    return $DB->get_records_sql("SELECT id FROM {" . $tablefromcaller . "} WHERE name = '" . $value . "'");
}
