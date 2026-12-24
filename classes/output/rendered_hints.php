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

use local_stackmatheditor\quiz_helper;
use local_stackmatheditor\stack_inputs;

/**
 * The syntax hints STACK rendered for the questions of one question usage (#150).
 *
 * A syntax hint with CAS text (`w = {#p2#} - {#p1#} =`) is filled per variant; the field shows
 * STACK's rendering for the attempt, which is what a "chain" template has to be compared with.
 * The caller loads the question engine (lib/questionlib.php), as editor_injector does.
 * The usage is the one the page itself renders (editor_injector::resolve_rendered_questions(), no
 * id from the client) and is loaded at most once, and only when a template needs it: loading a
 * usage evaluates its questions. Like every lookup (docs/ERROR-HANDLING.md) it catches what Moodle
 * raises for missing or unreadable data; anything else reaches the page hook's boundary.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class rendered_hints {
    /** @var int|null The question usage. */
    private ?int $usageid;

    /** @var \question_usage_by_activity|null|false The loaded usage; false: not loaded yet. */
    private $usage = false;

    /**
     * For one question usage.
     *
     * @param int|null $usageid Question usage id, or null (a preview, no attempt).
     */
    public function __construct(?int $usageid) {
        $this->usageid = ($usageid !== null && $usageid > 0) ? $usageid : null;
    }

    /**
     * The syntax hint STACK rendered for an input of a slot of the usage.
     *
     * The slot must show the question the mode was checked against, and a hint that still holds
     * CAS text was not rendered: both mean the hint cannot be read, and the mode is not applied.
     *
     * @param int $slot Slot.
     * @param int $questionid Question id the slot shows (the one the contract was read from).
     * @param string $name Input name.
     * @return string|null The rendered hint, trimmed, or null when it cannot be read.
     */
    public function syntax_hint(int $slot, int $questionid, string $name): ?string {
        $usage = $this->usage();
        if ($usage === null || !in_array($slot, $usage->get_slots(), true)) {
            return null;
        }
        try {
            $question = $usage->get_question($slot);
            $input = $question->inputs[$name] ?? null;
            // The id as the database delivers it (a string on some drivers), compared as text.
            if ((string) $question->id !== (string) $questionid || !($input instanceof \stack_input)) {
                return null;
            }
            $hint = $input->get_parameter('syntaxHint', '');
            if (!is_string($hint) || trim($hint) === '' || stack_inputs::has_castext($hint)) {
                return null;
            }
            return trim($hint);
        } catch (\moodle_exception $e) {
            quiz_helper::caught($e, 'rendered syntax hint');
            return null;
        }
    }

    /**
     * The usage, loaded on first use.
     *
     * @return \question_usage_by_activity|null The usage, or null.
     */
    private function usage(): ?\question_usage_by_activity {
        global $DB;
        if ($this->usage === false) {
            $this->usage = null;
            // A usage that is gone is no hint to read; the question engine reports it as a coding
            // error, so it is not asked for one.
            if ($this->usageid !== null && $DB->record_exists('question_usages', ['id' => $this->usageid])) {
                try {
                    $this->usage = \question_engine::load_questions_usage_by_activity($this->usageid);
                } catch (\moodle_exception $e) {
                    quiz_helper::caught($e, 'question usage for the rendered syntax hints');
                }
            }
        }
        return $this->usage;
    }
}
