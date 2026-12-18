<?php
// Psalm taint fixture (#121), never shipped and never run: .github is export-ignore.
// @expect TaintedHtml

function fixture_unsafe_html(): void {
    $text = optional_param('text', '', PARAM_RAW);
    echo '<p>' . $text . '</p>';
}
