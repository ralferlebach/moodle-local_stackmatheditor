<?php
// Psalm taint fixture (#121), never shipped and never run: .github is export-ignore.
// @expect TaintedHtml

// clean_param() with PARAM_RAW changes nothing: no blanket de-tainting.
function fixture_unsafe_param_clean(): void {
    $text = clean_param(optional_param('text', '', PARAM_RAW), PARAM_RAW);
    echo $text;
}
