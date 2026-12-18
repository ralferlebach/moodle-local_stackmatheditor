<?php
// Psalm taint fixture (#121), never shipped and never run: .github is export-ignore.
// @expect TaintedHtml

function fixture_unsafe_html_writer(): string {
    $label = optional_param_array('labels', [], PARAM_RAW)[0] ?? '';
    return html_writer::div($label, 'label');
}
