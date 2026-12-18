<?php
// Psalm taint fixture (#121), never shipped and never run: .github is export-ignore.
// @expect TaintedSql

function fixture_unsafe_sql_select(): array {
    global $DB;
    $where = required_param('where', PARAM_RAW);
    return $DB->get_records_select('user', $where);
}
