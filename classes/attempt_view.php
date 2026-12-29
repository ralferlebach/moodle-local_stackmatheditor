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

use mod_quiz\quiz_attempt;

/**
 * Which questions of a quiz attempt the current user is being shown, or may open (#168).
 *
 * Everything the plugin tells the browser about the questions of an attempt is limited to these
 * slots. The decision is the quiz's own: its page layout and navigation method, its "question
 * depends on the previous one", its review options and its review rights. Nothing is taken from the
 * request that the quiz has not checked, and an attempt that belongs to the user is not by itself a
 * right to see all of it.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class attempt_view {
    /** The quiz pages that show questions of an attempt: page type => script. */
    private const PAGES = [
        'mod-quiz-attempt' => '/mod/quiz/attempt.php',
        'mod-quiz-review' => '/mod/quiz/review.php',
    ];

    /** Capabilities of the people who prepare, preview or grade a quiz. */
    private const STAFF = ['mod/quiz:manage', 'mod/quiz:preview', 'mod/quiz:viewreports'];

    /**
     * The slots the quiz page being built shows.
     *
     * attempt.php and review.php put the page they show, after their own checks, into the page URL
     * (quiz_attempt::attempt_url(), review_url()); an error page has another URL. What that URL says
     * is checked against the attempt once more, as the page itself does it.
     *
     * @param \moodle_page $page Page being built.
     * @param int $cmid Course module of the quiz the page belongs to.
     * @return array{attemptid: int, slots: int[]} The attempt and its slots on the page; 0 and no
     *     slots when the page shows none.
     */
    public static function page_slots(\moodle_page $page, int $cmid): array {
        $none = ['attemptid' => 0, 'slots' => []];
        $script = self::PAGES[$page->pagetype] ?? null;
        if ($script === null || !$page->has_set_url() || !$page->url->compare(new \moodle_url($script), URL_MATCH_BASE)) {
            return $none;
        }
        $params = $page->url->params();
        $attemptid = (int) ($params['attempt'] ?? 0);
        $attempt = $attemptid > 0 ? self::load($attemptid) : null;
        if ($attempt === null || (int) $attempt->get_quiz()->cmid !== $cmid) {
            return $none;
        }
        $number = $attempt->force_page_number_into_range((int) ($params['page'] ?? 0));

        if ($page->pagetype === 'mod-quiz-attempt') {
            $shown = $attempt->is_own_attempt() && self::may_continue_page($attempt, $number) ? $number : null;
        } else if (self::may_review($attempt)) {
            $showall = $params['showall'] ?? null;
            $all = $showall === null ? $number === 0 && $attempt->get_default_show_all('review') : (int) $showall !== 0;
            $shown = $all ? 'all' : $number;
        } else {
            $shown = null;
        }
        return $shown === null ? $none
            : ['attemptid' => $attemptid, 'slots' => array_map('intval', $attempt->get_active_slots($shown))];
    }

    /**
     * The slots of a quiz attempt the current user may open now, for requests without a page.
     *
     * - Someone else's attempt: all of them for who may review it (quiz_attempt::is_review_allowed()).
     * - One's own finished attempt: all of them when the review options show the attempt.
     * - One's own running attempt: the pages one may go to - with sequential navigation the current
     *   one - without questions that wait for the previous one; none while the quiz refuses access.
     * - Any other state (overdue, not started, submitted for grading): none, as no page shows them.
     *
     * The caller has checked that the user has access to the activity. The questions of the attempt
     * are loaded only where the answer depends on them: STACK evaluates each one it loads.
     *
     * @param \stdClass $record Row of quiz_attempts.
     * @return int[] Slots.
     */
    public static function accessible_slots(\stdClass $record): array {
        global $DB;
        self::require_quiz();
        $quiz = $DB->get_record('quiz', ['id' => $record->quiz], '*', MUST_EXIST);
        [$course, $cm] = get_course_and_cm_from_instance($quiz->id, 'quiz');
        $attempt = new quiz_attempt($record, $quiz, $cm, $course, false);
        if (!$attempt->is_own_attempt() || $attempt->is_finished()) {
            return self::may_review($attempt) ? self::all_slots($record) : [];
        }
        $access = $attempt->get_access_manager(time());
        if (!$attempt->is_preview_user() && (!$attempt->has_capability('mod/quiz:attempt') || $access->prevent_access())) {
            return [];
        }
        if ($access->is_preflight_check_required($attempt->get_attemptid())) {
            return [];
        }
        $page = (int) $record->currentpage;
        if (!self::may_continue_page($attempt, $page)) {
            return [];
        }
        $sequential = $quiz->navmethod === QUIZ_NAVMETHOD_SEQ;
        if (!$sequential && !$DB->record_exists('quiz_slots', ['quizid' => $quiz->id, 'requireprevious' => 1])) {
            return self::all_slots($record);
        }
        $attempt->load_questions();
        return array_map('intval', $attempt->get_active_slots($sequential ? $page : 'all'));
    }

    /**
     * Every slot of an attempt.
     *
     * @param \stdClass $record Row of quiz_attempts.
     * @return int[] Slots.
     */
    private static function all_slots(\stdClass $record): array {
        global $DB;
        return array_map('intval', $DB->get_fieldset_select(
            'question_attempts',
            'slot',
            'questionusageid = :usageid',
            ['usageid' => (int) $record->uniqueid]
        ));
    }

    /**
     * May the current user see every question of a quiz, whatever attempt of theirs there is?
     *
     * @param \context $context Module context of the quiz.
     * @return bool
     */
    public static function is_staff(\context $context): bool {
        return has_any_capability(self::STAFF, $context);
    }

    /**
     * The questions of a quiz the current user may see in their latest attempt.
     *
     * @param int $quizid Quiz instance.
     * @return int[] Question ids; none without an attempt.
     */
    public static function accessible_questions(int $quizid): array {
        global $DB, $USER;
        $attempts = $DB->get_records(
            'quiz_attempts',
            ['quiz' => $quizid, 'userid' => $USER->id],
            'timestart DESC, id DESC',
            '*',
            0,
            1
        );
        $record = reset($attempts);
        if (!$record instanceof \stdClass) {
            return [];
        }
        $slots = self::accessible_slots($record);
        if (!$slots) {
            return [];
        }
        [$insql, $params] = $DB->get_in_or_equal($slots, SQL_PARAMS_NAMED, 'smeslot');
        return array_map('intval', $DB->get_fieldset_select(
            'question_attempts',
            'questionid',
            "questionusageid = :usageid AND slot {$insql}",
            ['usageid' => (int) $record->uniqueid] + $params
        ));
    }

    /**
     * May a running attempt show this page? The current page is the one the quiz stored last.
     *
     * @param quiz_attempt $attempt Attempt of the current user.
     * @param int $page Page number.
     * @return bool
     */
    private static function may_continue_page(quiz_attempt $attempt, int $page): bool {
        global $DB;
        if ($attempt->get_state() !== quiz_attempt::IN_PROGRESS) {
            return false;
        }
        // The page being built has stored its number after the quiz's own check
        // (quiz_attempt::set_currentpage()); the loaded attempt still has the number from before.
        return $attempt->get_quiz()->navmethod !== QUIZ_NAVMETHOD_SEQ
            || $page === (int) $DB->get_field('quiz_attempts', 'currentpage', ['id' => $attempt->get_attemptid()]);
    }

    /**
     * May the current user review this attempt? The rule of mod/quiz/review.php.
     *
     * @param quiz_attempt $attempt Attempt.
     * @return bool
     */
    private static function may_review(quiz_attempt $attempt): bool {
        if ($attempt->is_own_attempt()) {
            try {
                $attempt->check_review_capability();
            } catch (\required_capability_exception $e) {
                quiz_helper::caught($e, 'attempt_view review capability');
                return false;
            }
            $options = quiz_get_review_options($attempt->get_quiz(), $attempt->get_attempt(), $attempt->get_context());
            return $attempt->is_finished() && $options->attempt;
        }
        return $attempt->is_review_allowed();
    }

    /**
     * The attempt with its questions.
     *
     * Loading them again would evaluate every STACK question of the attempt a second time: the
     * attempt the quiz's own page has loaded (its script variable $attemptobj) is used when it is
     * this one.
     *
     * @param int $attemptid Attempt.
     * @return quiz_attempt|null Null when there is none.
     */
    private static function load(int $attemptid): ?quiz_attempt {
        self::require_quiz();
        $loaded = $GLOBALS['attemptobj'] ?? null;
        if ($loaded instanceof quiz_attempt && (int) $loaded->get_attempt()->id === $attemptid) {
            return $loaded;
        }
        try {
            return quiz_attempt::create($attemptid);
        } catch (\dml_missing_record_exception $e) {
            quiz_helper::caught($e, 'attempt_view');
            return null;
        }
    }

    /**
     * The quiz's functions and constants; its classes load themselves.
     */
    private static function require_quiz(): void {
        global $CFG;
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
    }
}
