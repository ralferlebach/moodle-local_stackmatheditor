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
use local_stackmatheditor\config_manager;
use local_stackmatheditor\quiz_helper;

/**
 * External API: the editor configuration that applies to questions of a quiz.
 *
 * A supported interface of the plugin. The plugin's own pages carry the configuration of the
 * questions they show (output\editor_injector) and do not call it; it is there for clients that
 * show a quiz's questions by other means, and the load test measures it (tests/load). The answer
 * is the effective configuration - question over quiz default over site default - and nothing of
 * the question itself: no text, no syntax hint, no model answer.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_config extends external_api {
    /**
     * Describe the parameters accepted by execute().
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(
                PARAM_INT,
                'Course module ID of the quiz'
            ),
            'questionids' => new external_multiple_structure(
                new external_value(PARAM_INT, 'Question ID')
            ),
        ]);
    }

    /**
     * Return toolbar configs for the given question IDs within a quiz.
     *
     * The caller has to prove three things before anything is answered: the course module
     * is a quiz, the user may view it, and each question asked about is open to them there (#168):
     * for who prepares or grades the quiz, every version of the questions its slots name; for
     * everybody else, exactly the questions of their own latest attempt they may open now.
     * Question ids that fail the last test are dropped from the answer - fail closed - rather
     * than resolved against the whole question bank.
     *
     * The remaining question ids are resolved to their question bank entries together, then the full
     * config lookup chain (question → quiz-default → instance-default) is applied via
     * config_manager::get_configs(). The number of queries does not depend on the number of ids
     * (#155). An id asked for twice is answered once; two versions of one entry are two answers.
     *
     * @param int   $cmid        Course module ID of the quiz.
     * @param int[] $questionids List of question IDs (version-specific), at most id_list::MAX_ITEMS.
     * @return array<mixed> List of {questionid, config (JSON string)} objects.
     */
    public static function execute(int $cmid, array $questionids): array {
        id_list::require_length($questionids, 'questionids');
        $params = self::validate_parameters(
            self::execute_parameters(),
            ['cmid' => $cmid, 'questionids' => $questionids]
        );

        // The course module must really be a quiz: a context id alone says nothing about what
        // the module is.
        $cm = get_coursemodule_from_id('quiz', $params['cmid'], 0, false, MUST_EXIST);

        $context = \context_module::instance($cm->id);
        self::validate_context($context);

        // A valid context is not an authorisation. Being able to see the quiz is the minimum this
        // endpoint requires.
        require_capability('mod/quiz:view', $context);

        // And a valid question id does not prove the question is open to the caller. Anything else is
        // dropped rather than resolved against the whole question bank.
        $quizid = (int) $cm->instance;
        $asked = id_list::distinct($params['questionids']);
        if (attempt_view::is_staff($context)) {
            // Who prepares or grades the quiz: the entries its slots name, in every version.
            $resolved = config_manager::resolve_qbeids($asked);
            $used = array_keys(quiz_helper::load_quiz_qbeids($quizid));
        } else {
            // Everybody else: exactly the questions their own latest attempt lets them open now, as on
            // the attempt page (#168) - also the one drawn for a random slot. Another version of the
            // same entry, or another question of the pool, is another question.
            $resolved = config_manager::resolve_qbeids(
                array_intersect($asked, attempt_view::accessible_questions($quizid))
            );
            $used = array_values($resolved);
        }

        // Question id => question bank entry id, in the order asked.
        $entries = [];
        foreach ($asked as $qid) {
            if (isset($resolved[$qid]) && in_array($resolved[$qid], $used, true)) {
                $entries[$qid] = $resolved[$qid];
            }
        }

        $configs = config_manager::get_configs(
            $params['cmid'],
            array_values($entries),
            array_flip($entries)
        );

        $result = [];
        foreach ($entries as $qid => $qbeid) {
            $result[] = [
                'questionid' => $qid,
                'config'     => json_encode(
                    $configs[$qbeid] ?? [],
                    JSON_UNESCAPED_UNICODE | JSON_HEX_TAG
                ),
            ];
        }
        return $result;
    }

    /**
     * Describe the return value of execute().
     *
     * @return external_multiple_structure
     */
    public static function execute_returns(): external_multiple_structure {
        return new external_multiple_structure(
            new external_single_structure([
                'questionid' => new external_value(
                    PARAM_INT,
                    'Question ID'
                ),
                'config'     => new external_value(
                    PARAM_RAW,
                    'JSON-encoded toolbar configuration'
                ),
            ])
        );
    }
}
