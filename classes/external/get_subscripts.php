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

namespace local_stackmatheditor\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use local_stackmatheditor\stack_inputs;

/**
 * External API: STACK's index semantics of the questions a usage shows now (#126).
 *
 * The page carries the semantics of the questions it was rendered with. A question fragment that
 * replaces one of them later (a consumer that swaps fragments, a re-render) may hold another
 * question or version; the editor treats its fields as "off" until it knows. This function tells
 * it, for the slots of one question usage: the question each slot holds now, read from the usage
 * itself, and for each of its algebraic, textarea, equiv and units inputs whether STACK's
 * consolidatesubscripts option is on and with which insertstars value. Nothing else - no
 * question text, no model answer.
 *
 * Only the usage of a quiz attempt or an adaptive quiz attempt is answered, and only to its owner
 * or to someone whom the activity lets review this attempt (#152): for a quiz Moodle's own rule,
 * quiz_attempt::is_review_allowed() with its group modes, for an adaptive quiz the capability its
 * review page asks for. Anything else gets the empty answer an unknown usage gets: the editor then
 * stays "off" for that field. At most id_list::MAX_ITEMS slots per call; one query for the slots,
 * one for the inputs.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_subscripts extends external_api {
    /**
     * Describe the parameters accepted by execute().
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'usageid' => new external_value(PARAM_INT, 'Question usage id (the q<usage> of the field names)'),
            'slots' => new external_multiple_structure(new external_value(PARAM_INT, 'Slot')),
        ]);
    }

    /**
     * The index semantics of the asked slots of one usage.
     *
     * @param int $usageid Question usage id.
     * @param int[] $slots Slots, at most id_list::MAX_ITEMS.
     * @return array<mixed> One entry per slot the usage has: {slot, inputs: [{name, consolidate, insertstars}]}.
     */
    public static function execute(int $usageid, array $slots): array {
        global $DB;
        id_list::require_length($slots, 'slots');
        $params = self::validate_parameters(self::execute_parameters(), ['usageid' => $usageid, 'slots' => $slots]);

        $context = self::authorised_context((int) $params['usageid']);
        if ($context === null) {
            return [];
        }

        $slots = id_list::distinct($params['slots']);
        if (!$slots) {
            return [];
        }
        [$insql, $inparams] = $DB->get_in_or_equal($slots, SQL_PARAMS_NAMED, 'smeslot');
        $slotquestions = $DB->get_records_select_menu(
            'question_attempts',
            "questionusageid = :usageid AND slot {$insql}",
            ['usageid' => (int) $params['usageid']] + $inparams,
            'slot ASC',
            'slot, questionid'
        );

        $semantics = stack_inputs::get_subscript_semantics(array_values($slotquestions));
        $result = [];
        foreach ($slotquestions as $slot => $questionid) {
            $inputs = [];
            foreach ($semantics[(int) $questionid] ?? [] as $name => $input) {
                $inputs[] = [
                    'name' => $name,
                    'consolidate' => $input['consolidate'],
                    'insertstars' => $input['insertstars'],
                ];
            }
            $result[] = ['slot' => (int) $slot, 'inputs' => $inputs];
        }
        return $result;
    }

    /**
     * The context of the attempt that owns the usage, when the user may see that attempt.
     *
     * @param int $usageid Question usage id.
     * @return \context|null The module context, or null when the usage is not answered for.
     */
    private static function authorised_context(int $usageid): ?\context {
        global $DB, $USER;

        $owners = [
            // Module, attempt table, its module field, capability for one's own attempt.
            ['quiz', 'quiz_attempts', 'quiz', 'mod/quiz:view'],
            ['adaptivequiz', 'adaptivequiz_attempt', 'instance', 'mod/adaptivequiz:attempt'],
        ];
        foreach ($owners as [$modname, $table, $instancefield, $owncap]) {
            if ($DB->get_manager()->table_exists($table) !== true) {
                continue;
            }
            $attempt = $DB->get_record($table, ['uniqueid' => $usageid]);
            if ($attempt === false) {
                continue;
            }
            // The module of the attempt; gone (deleted) means nobody is answered for.
            $cmid = $DB->get_field_sql(
                "SELECT cm.id
                   FROM {course_modules} cm
                   JOIN {modules} m ON m.id = cm.module
                  WHERE m.name = :modname AND cm.instance = :instance",
                ['modname' => $modname, 'instance' => (int) $attempt->$instancefield]
            );
            if ($cmid === false) {
                return null;
            }
            $context = \context_module::instance((int) $cmid, IGNORE_MISSING);
            if (!$context instanceof \context) {
                return null;
            }
            self::validate_context($context);
            if ((int) $attempt->userid === (int) $USER->id) {
                require_capability($owncap, $context);
                return $context;
            }
            $allowed = $modname === 'quiz'
                ? self::may_review_quiz_attempt($attempt, (int) $cmid)
                : self::may_review_adaptivequiz_attempt($context);
            return $allowed ? $context : null;
        }
        return null;
    }

    /**
     * May the user review someone else's quiz attempt? The quiz's own answer (#152).
     *
     * quiz_attempt::is_review_allowed() is what mod/quiz/review.php asks: the report capability,
     * and with separate groups access to all groups or a group in common with the student within
     * the activity's grouping. The questions of the attempt are not loaded for it.
     *
     * @param \stdClass $attempt Row of quiz_attempts.
     * @param int $cmid Course module of its quiz.
     * @return bool
     */
    private static function may_review_quiz_attempt(\stdClass $attempt, int $cmid): bool {
        global $DB;
        $quiz = $DB->get_record('quiz', ['id' => $attempt->quiz], '*', MUST_EXIST);
        [$course, $cm] = get_course_and_cm_from_cmid($cmid, 'quiz');
        return (new \mod_quiz\quiz_attempt($attempt, $quiz, $cm, $course, false))->is_review_allowed();
    }

    /**
     * May the user review someone else's adaptive quiz attempt? The module's own rule (#152).
     *
     * mod/adaptivequiz/reviewattempt.php shows a whole attempt - questions and answers - to whoever
     * has the report capability in the module; group modes only filter its lists. The quiz's group
     * rule is therefore not applied here: this function tells less than that page.
     *
     * @param \context $context Module context.
     * @return bool
     */
    private static function may_review_adaptivequiz_attempt(\context $context): bool {
        $capability = 'mod/adaptivequiz:viewreport';
        return get_capability_info($capability) !== null && has_capability($capability, $context);
    }

    /**
     * Describe the return value of execute().
     *
     * @return external_multiple_structure
     */
    public static function execute_returns(): external_multiple_structure {
        return new external_multiple_structure(
            new external_single_structure([
                'slot' => new external_value(PARAM_INT, 'Slot'),
                'inputs' => new external_multiple_structure(
                    new external_single_structure([
                        'name' => new external_value(PARAM_ALPHANUMEXT, 'STACK input name'),
                        'consolidate' => new external_value(PARAM_BOOL, 'consolidatesubscripts is on'),
                        'insertstars' => new external_value(PARAM_INT, 'insertstars value'),
                    ])
                ),
            ])
        );
    }
}
