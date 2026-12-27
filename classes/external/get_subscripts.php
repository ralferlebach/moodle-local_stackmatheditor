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
use local_stackmatheditor\attempt_view;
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
 * Only the usage of a quiz attempt or an adaptive quiz attempt is answered, and only for the slots
 * the activity lets the user open now (#168): the owner of a running attempt the pages they may go
 * to, the owner of a finished one what the review options show, someone else all of it when the
 * activity lets them review this attempt (#152) - for a quiz Moodle's own rule,
 * quiz_attempt::is_review_allowed() with its group modes, for an adaptive quiz the capability its
 * review page asks for. Anything else gets the empty answer an unknown usage gets (#175): the
 * editor then stays "off" for that field. At most id_list::MAX_ITEMS slots per call.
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

        $slots = array_values(array_intersect(
            id_list::distinct($params['slots']),
            self::allowed_slots((int) $params['usageid'])
        ));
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
     * The slots of the usage the user may be told about; none when the usage is not answered for.
     *
     * Every refusal - no such usage, another component's, no access to the course or activity, not
     * one's own and not open for review - is the same: no slot. Moodle's own check of the context
     * runs once access is certain, so that it cannot tell a usage that exists from one that does not.
     *
     * @param int $usageid Question usage id.
     * @return int[] Slots.
     */
    private static function allowed_slots(int $usageid): array {
        global $DB;
        $attempt = $DB->get_record('quiz_attempts', ['uniqueid' => $usageid]);
        if ($attempt !== false) {
            $context = self::activity_context('quiz', (int) $attempt->quiz, 'mod/quiz:view');
            return $context === null ? [] : attempt_view::accessible_slots($attempt);
        }
        if ($DB->get_manager()->table_exists('adaptivequiz_attempt') !== true) {
            return [];
        }
        $attempt = $DB->get_record('adaptivequiz_attempt', ['uniqueid' => $usageid]);
        if ($attempt === false) {
            return [];
        }
        $context = self::activity_context('adaptivequiz', (int) $attempt->instance);
        return $context === null ? [] : self::adaptivequiz_slots($attempt, $context);
    }

    /**
     * The context of an activity the user can open, validated; null otherwise.
     *
     * @param string $modname Module name.
     * @param int $instanceid Instance of the module.
     * @param string|null $capability Capability the user needs there as well.
     * @return \context|null Module context.
     */
    private static function activity_context(string $modname, int $instanceid, ?string $capability = null): ?\context {
        global $DB;
        // Gone (deleted) means nobody is answered for.
        $cmid = $DB->get_field_sql(
            "SELECT cm.id
               FROM {course_modules} cm
               JOIN {modules} m ON m.id = cm.module
              WHERE m.name = :modname AND cm.instance = :instance",
            ['modname' => $modname, 'instance' => $instanceid]
        );
        if ($cmid === false) {
            return null;
        }
        [$course, $cm] = get_course_and_cm_from_cmid((int) $cmid, $modname);
        $context = $cm->context;
        if (!can_access_course($course, null, '', true) || !$cm->uservisible) {
            return null;
        }
        if ($capability !== null && !has_capability($capability, $context)) {
            return null;
        }
        self::validate_context($context);
        return $context;
    }

    /**
     * The slots of an adaptive quiz attempt the user may be told about, by the module's own rules (#152).
     *
     * mod/adaptivequiz/reviewattempt.php shows a whole attempt - questions and answers - to whoever
     * has the report capability in the module; group modes only filter its lists. The quiz's group
     * rule is therefore not applied here: this function tells less than that page. The student sees
     * the newest question of the running attempt, and no review.
     *
     * @param \stdClass $attempt Row of adaptivequiz_attempt.
     * @param \context $context Module context.
     * @return int[] Slots.
     */
    private static function adaptivequiz_slots(\stdClass $attempt, \context $context): array {
        global $DB, $USER;
        $slots = array_map('intval', $DB->get_fieldset_select(
            'question_attempts',
            'slot',
            'questionusageid = :usageid',
            ['usageid' => (int) $attempt->uniqueid]
        ));
        $capability = 'mod/adaptivequiz:viewreport';
        if (get_capability_info($capability) !== null && has_capability($capability, $context)) {
            return $slots;
        }
        $running = (int) $attempt->userid === (int) $USER->id && $attempt->attemptstate === 'inprogress'
            && has_capability('mod/adaptivequiz:attempt', $context);
        return $running && $slots ? [max($slots)] : [];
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
