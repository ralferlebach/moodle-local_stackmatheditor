<?php
// Psalm taint fixture (#121), never shipped and never run: .github is export-ignore.
// @expect none

function fixture_safe_html(): string {
    $text = optional_param('text', '', PARAM_RAW);
    echo '<p>' . s($text) . '</p>';
    return html_writer::div(format_string($text), 'label');
}
