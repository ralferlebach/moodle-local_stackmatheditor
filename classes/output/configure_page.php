<?php
// This file is part of Moodle - https://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

namespace local_stackmatheditor\output;

/**
 * Texts of the configuration page that carry a name an author chose (#109).
 *
 * An activity or question name is user content. It goes through format_string() with the context
 * it belongs to - the activity's module context, the question's own question bank context - so
 * that multi-language spans are resolved, filters apply as they do elsewhere for that name, and
 * markup is escaped rather than rendered. The navigation and the page heading are not formatted
 * here: navigation_node::get_content() and moodle_page::set_heading() format what they are given,
 * and a name formatted twice would be escaped twice.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class configure_page {
    /**
     * The heading of the configuration page.
     *
     * @param string $mode 'quiz', 'adaptivequiz' or 'question'.
     * @param string $name The activity or question name as stored.
     * @param \context $context The context the name belongs to.
     * @return string HTML-safe heading text.
     */
    public static function heading(string $mode, string $name, \context $context): string {
        $keys = [
            'quiz' => 'configure_quiz_heading',
            'adaptivequiz' => 'configure_adaptivequiz_heading',
            'question' => 'configure_heading',
        ];
        if (!isset($keys[$mode])) {
            throw new \coding_exception('Unknown configuration page mode: ' . $mode);
        }

        return get_string(
            $keys[$mode],
            'local_stackmatheditor',
            format_string($name, true, ['context' => $context, 'escape' => true])
        );
    }

    /**
     * The context a question's name belongs to: the context of its question bank category.
     *
     * @param \stdClass $question Record from quiz_helper::require_configurable_question().
     * @param \context $fallback Context to use if the record carries none.
     * @return \context
     */
    public static function question_context(\stdClass $question, \context $fallback): \context {
        if (!empty($question->contextid)) {
            $context = \context::instance_by_id((int) $question->contextid, IGNORE_MISSING);
            if ($context instanceof \context) {
                return $context;
            }
        }
        return $fallback;
    }
}
