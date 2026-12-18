<?php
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
