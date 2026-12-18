<?php
// Psalm taint fixture (#121), never shipped and never run: .github is export-ignore.
// @expect TaintedSql

function fixture_unsafe_sql(): array {
    global $DB;
    $name = optional_param('name', '', PARAM_RAW);
    return $DB->get_records_sql("SELECT id FROM {user} WHERE username = '" . $name . "'");
}
