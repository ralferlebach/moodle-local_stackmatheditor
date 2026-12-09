<?php
// Psalm taint fixture (#121), never shipped and never run: .github is export-ignore.
// @expect TaintedHtml

function fixture_unsafe_stored_html(int $id): void {
    global $DB;
    $name = $DB->get_field('quiz', 'name', ['id' => $id]);
    echo '<h2>' . $name . '</h2>';
}
