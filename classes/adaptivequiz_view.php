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

namespace local_stackmatheditor;

/**
 * What a user may see of an adaptive quiz attempt (#152, #182).
 *
 * The editor follows the question mod_adaptivequiz shows: the newest one of the user's own running
 * attempt, on the attempt page and there only. The overview page has the same page type, and
 * neither that nor a parameter of the request says which of the two runs. The page is an indirect
 * way to the attempt's data, so the module's checks are made once more, in this order: the script,
 * access to the course and the activity, then the user's own running attempt is looked up, and its
 * owner and state, the right to attempt and the activity's password are checked before any slot or
 * question of it is read.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class adaptivequiz_view {
    /** Page type of both pages of the module, the overview and the attempt. */
    public const PAGE_TYPE = 'mod-adaptivequiz-view';

    /** The script that runs an attempt. */
    private const ATTEMPT_SCRIPT = '/mod/adaptivequiz/attempt.php';

    /** The script of the overview; the attempt page has its address in the versions up to 2.6. */
    private const OVERVIEW_SCRIPT = '/mod/adaptivequiz/view.php';

    /**
     * Is the page being built the attempt page?
     *
     * The script that runs decides ($SCRIPT, set by Moodle from the server's own data). When the
     * module refuses the attempt, Moodle's error page takes the place of the page: it keeps the page
     * type, but not the address.
     *
     * @param \moodle_page $page Page being built.
     * @return bool
     */
    public static function is_attempt_page(\moodle_page $page): bool {
        global $SCRIPT;
        if ($page->pagetype !== self::PAGE_TYPE || $SCRIPT !== self::ATTEMPT_SCRIPT || !$page->has_set_url()) {
            return false;
        }
        return $page->url->compare(new \moodle_url(self::OVERVIEW_SCRIPT), URL_MATCH_BASE)
            || $page->url->compare(new \moodle_url(self::ATTEMPT_SCRIPT), URL_MATCH_BASE);
    }

    /**
     * The question the attempt page being built shows.
     *
     * @param \moodle_page $page Page being built.
     * @param int $cmid Course module of the adaptive quiz the page belongs to.
     * @return array{usage: ?int, slots: array<int, int>} Question usage and slot => question id; null
     *     and no slots when the page shows none.
     */
    public static function page_slots(\moodle_page $page, int $cmid): array {
        global $DB, $USER;
        $none = ['usage' => null, 'slots' => []];
        if ($cmid <= 0 || !self::is_attempt_page($page)) {
            return $none;
        }
        $record = get_coursemodule_from_id('adaptivequiz', $cmid, 0, false, IGNORE_MISSING);
        if (!$record) {
            return $none;
        }
        [$course, $cm] = get_course_and_cm_from_cmid($record, 'adaptivequiz');
        if (!can_access_course($course, null, '', true) || !$cm->uservisible) {
            return $none;
        }
        $attempt = self::running_attempt((int) $cm->instance);
        if (!$attempt) {
            return $none;
        }
        $slots = self::running_slots($attempt, $cm->context);
        if (!$slots) {
            return $none;
        }
        $questions = $DB->get_records_menu(
            'question_attempts',
            ['questionusageid' => $attempt->uniqueid, 'slot' => $slots[0]],
            '',
            'slot, questionid'
        );
        return ['usage' => (int) $attempt->uniqueid, 'slots' => array_map('intval', $questions)];
    }

    /**
     * The running attempt the module's own page takes, should the user have more than one (#182).
     *
     * A double click on "Start" can leave two. Up to Moodle 4.5 the module takes the first row the
     * database returns, later versions take the one changed last. The query is the module's own -
     * same conditions, same order -, so the runtime data belongs to the question on the page.
     *
     * @param int $instanceid Adaptive quiz.
     * @return \stdClass|null Row of adaptivequiz_attempt.
     */
    private static function running_attempt(int $instanceid): ?\stdClass {
        global $DB, $USER;
        $first = is_callable('\\mod_adaptivequiz\\local\\attempt\\attempt::find_in_progress_for_user');
        $attempts = $DB->get_records(
            'adaptivequiz_attempt',
            ['instance' => $instanceid, 'userid' => $USER->id, 'attemptstate' => 'inprogress'],
            $first ? '' : 'timemodified DESC',
            '*',
            0,
            $first ? 2 : 1
        );
        return $attempts ? reset($attempts) : null;
    }

    /**
     * The slots of an attempt the user may be told about, by the module's own rules (#152).
     *
     * mod/adaptivequiz/reviewattempt.php shows a whole attempt - questions and answers - to whoever
     * has the report capability in the module; group modes only filter its lists. The quiz's group
     * rule is therefore not applied here: this function tells less than that page. The student sees
     * the newest question of the running attempt, and no review.
     *
     * The caller has checked that the user has access to the activity.
     *
     * @param \stdClass $attempt Row of adaptivequiz_attempt.
     * @param \context $context Module context.
     * @return int[] Slots.
     */
    public static function accessible_slots(\stdClass $attempt, \context $context): array {
        $capability = 'mod/adaptivequiz:viewreport';
        if (get_capability_info($capability) !== null && has_capability($capability, $context)) {
            return self::all_slots($attempt);
        }
        return self::running_slots($attempt, $context);
    }

    /**
     * The newest slot of the user's own running attempt, when the attempt page would show it.
     *
     * @param \stdClass $attempt Row of adaptivequiz_attempt.
     * @param \context $context Module context.
     * @return int[] One slot, or none.
     */
    private static function running_slots(\stdClass $attempt, \context $context): array {
        global $USER;
        if (
            (int) $attempt->userid !== (int) $USER->id || $attempt->attemptstate !== 'inprogress'
                || !has_capability('mod/adaptivequiz:attempt', $context) || !self::may_attempt((int) $attempt->instance)
        ) {
            return [];
        }
        $slots = self::all_slots($attempt);
        return $slots ? [max($slots)] : [];
    }

    /**
     * Does the module let the user attempt this activity now? Its own checks, as attempt.php calls
     * them: the number of attempts allowed, and the password, before which the page shows a form and
     * no question.
     *
     * @param int $instanceid Adaptive quiz.
     * @return bool
     */
    private static function may_attempt(int $instanceid): bool {
        global $CFG, $DB, $USER;
        $activity = $DB->get_record('adaptivequiz', ['id' => $instanceid], 'id, attempts, password');
        if (!$activity) {
            return false;
        }
        require_once($CFG->dirroot . '/mod/adaptivequiz/locallib.php');
        $finished = adaptivequiz_count_user_previous_attempts($instanceid, $USER->id);
        return adaptivequiz_allowed_attempt($activity->attempts, $finished)
            && ((string) $activity->password === '' || adaptivequiz_user_entered_password($instanceid));
    }

    /**
     * Every slot of an attempt; none before its first question.
     *
     * @param \stdClass $attempt Row of adaptivequiz_attempt.
     * @return int[] Slots.
     */
    private static function all_slots(\stdClass $attempt): array {
        global $DB;
        return array_map('intval', $DB->get_fieldset_select(
            'question_attempts',
            'slot',
            'questionusageid = :usageid',
            ['usageid' => (int) $attempt->uniqueid]
        ));
    }
}
