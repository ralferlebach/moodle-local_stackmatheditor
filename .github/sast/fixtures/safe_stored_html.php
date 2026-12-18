<?php
// Psalm taint fixture (#121), never shipped and never run: .github is export-ignore.
// @expect none

// format_string() is safe for element text, not for attributes (it escapes no quotes): its result
// goes into html_writer::tag() content. Echoed directly, Psalm reports TaintedTextWithQuotes,
// because echo may write into an attribute.

function fixture_safe_stored_html(int $id): void {
    global $DB;
    $quiz = $DB->get_record('quiz', ['id' => $id]);
    echo html_writer::tag('h2', format_string($quiz->name));
}
