<?php
// Psalm taint fixture (#121), never shipped and never run: .github is export-ignore.
// @expect TaintedSql

// format_string() makes a value safe for HTML, not for SQL: escapes are per context.
function fixture_unsafe_format_string_sql(): array {
    global $DB;
    $name = format_string(optional_param('name', '', PARAM_RAW));
    return $DB->get_records_select('user', "username = '$name'");
}
