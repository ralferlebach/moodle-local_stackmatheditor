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

use local_stackmatheditor\output\editor_injector;

/**
 * #102 AK10: the editor adds no query per question to an attempt page.
 *
 * The page code of an attempt (editor_injector::inject) reads the configuration, the question bank
 * entries, the question variables (toolbar dependencies) and STACK's input options (#126) of every
 * question on the page. Measured with real database reads: an attempt with six STACK questions
 * costs exactly as many queries as one with a single question. Before build 2026121400 the
 * entries (resolve_qbeid) and the question variables were read once per slot.
 *
 * @package    local_stackmatheditor
 * @category   test
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\output\editor_injector
 * @covers     \local_stackmatheditor\quiz_helper
 * @covers     \local_stackmatheditor\config_manager
 * @covers     \local_stackmatheditor\dependency_resolver
 */
final class query_count_102_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var \mod_quiz\quiz_attempt[] Attempt id => the attempt as the quiz's own page has it loaded. */
    private array $attempts = [];

    /**
     * A quiz with $n questions and a started attempt whose questions count as STACK questions.
     *
     * The questions are true/false questions switched to the stack qtype after the attempt has
     * started: starting real STACK questions needs the CAS, and the queries counted here do not
     * depend on how a question was created.
     *
     * @param int $n Number of questions.
     * @return array [cm, attempt id, question ids, student]
     */
    private function attempt_with(int $n): array {
        global $DB;

        $generator = $this->getDataGenerator();
        $quiz = $generator->create_module('quiz', ['course' => $this->course->id]);
        $questions = $generator->get_plugin_generator('core_question');
        $category = $questions->create_question_category();
        $ids = [];
        for ($i = 0; $i < $n; $i++) {
            $q = $questions->create_question('truefalse', null, ['category' => $category->id]);
            // All on the first page: the page's own questions are what is counted.
            quiz_add_quiz_question($q->id, $quiz, 1, 1);
            $ids[] = (int) $q->id;
        }
        \mod_quiz\quiz_settings::create((int) $quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();

        $student = $generator->create_and_enrol($this->course, 'student');
        $this->setUser($student);
        $quizobj = \mod_quiz\quiz_settings::create((int) $quiz->id, (int) $student->id);
        $quba = \question_engine::make_questions_usage_by_activity('mod_quiz', $quizobj->get_context());
        $quba->set_preferred_behaviour($quizobj->get_quiz()->preferredbehaviour);
        $timenow = time();
        $attempt = quiz_create_attempt($quizobj, 1, false, $timenow, false, (int) $student->id);
        quiz_start_new_attempt($quizobj, $quba, $attempt, 1, $timenow);
        quiz_attempt_save_started($quizobj, $quba, $attempt);
        // As attempt.php has it: the attempt with its questions, loaded once by the quiz itself.
        $this->attempts[(int) $attempt->id] = \mod_quiz\quiz_attempt::create((int) $attempt->id);

        [$insql, $params] = $DB->get_in_or_equal($ids);
        $DB->set_field_select('question', 'qtype', 'stack', "id {$insql}", $params);

        // A saved configuration for every question, so the configuration path reads real rows.
        $this->setAdminUser();
        $cm = get_coursemodule_from_instance('quiz', $quiz->id);
        foreach ($ids as $id) {
            config_manager::save_config((int) $cm->id, (int) config_manager::resolve_qbeid($id), ['basic_operators' => 1]);
        }
        $this->setUser($student);

        return [$cm, (int) $attempt->id, $ids, $student];
    }

    /**
     * Database reads of one attempt page's editor code.
     *
     * @param \stdClass $cm Quiz course module.
     * @param int $attemptid Attempt id.
     * @return array [reads, runtime JSON]
     */
    private function reads_of_attempt_page(\stdClass $cm, int $attemptid): array {
        global $DB, $PAGE;

        $PAGE = new \moodle_page();
        $PAGE->set_pagetype('mod-quiz-attempt');
        $PAGE->set_url('/mod/quiz/attempt.php', ['attempt' => $attemptid, 'cmid' => $cm->id]);
        $PAGE->set_cm($cm, $this->course);
        $PAGE->set_context(\context_module::instance($cm->id));
        $_GET = ['attempt' => $attemptid, 'cmid' => $cm->id];
        $GLOBALS['attemptobj'] = $this->attempts[$attemptid];
        try {
            $before = $DB->perf_get_reads();
            editor_injector::inject((int) $cm->id);
            $reads = $DB->perf_get_reads() - $before;
            $code = $PAGE->requires->get_end_code();
        } finally {
            $_GET = [];
            unset($GLOBALS['attemptobj']);
        }
        $this->assertSame(1, preg_match('/el\.id = "sme-runtime"; el\.textContent = ("(?:[^"\\\\]|\\\\.)*");/', $code, $m));
        return [$reads, json_decode(json_decode($m[1]), true)];
    }

    public function test_an_attempt_page_costs_the_same_queries_for_one_and_for_six_questions(): void {
        global $CFG;
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        if (!function_exists('quiz_add_quiz_question')) {
            $this->markTestSkipped('this Moodle version adds questions to a quiz differently');
        }
        $this->resetAfterTest();
        $this->use_real_cas();
        $this->course = $this->getDataGenerator()->create_course();

        [$cmw, $attemptw, , $userw] = $this->attempt_with(3);
        [$cm1, $attempt1, , $user1] = $this->attempt_with(1);
        [$cm6, $attempt6, , $user6] = $this->attempt_with(6);

        // Every measurement starts alike: all caches purged, the attempt's owner logged in, and
        // the shared caches (strings, configuration, definitions) warmed on a third quiz's page.
        // Measured in both orders, so a page's position cannot make it look cheaper.
        $measure = function (\stdClass $cm, int $attempt, \stdClass $user) use ($cmw, $attemptw, $userw): array {
            \cache_helper::purge_all();
            $this->setUser($userw);
            $this->reads_of_attempt_page($cmw, $attemptw);
            $this->setUser($user);
            return $this->reads_of_attempt_page($cm, $attempt);
        };
        // One round that is thrown away: core keeps static caches (contexts, course info, access
        // data) that a cache purge does not reach, and the first page of each kind fills them.
        $measure($cm1, $attempt1, $user1);
        $measure($cm6, $attempt6, $user6);
        [$reads1, $runtime1] = $measure($cm1, $attempt1, $user1);
        [$reads6, $runtime6] = $measure($cm6, $attempt6, $user6);
        [$again6] = $measure($cm6, $attempt6, $user6);
        [$again1] = $measure($cm1, $attempt1, $user1);
        fwrite(STDERR, "query_count_102: 1 question {$reads1}/{$again1} reads, 6 questions {$reads6}/{$again6} reads\n");

        // The pages are real: every slot of the attempt has its configuration.
        $this->assertCount(1, $runtime1['slotConfigs']);
        $this->assertCount(6, $runtime6['slotConfigs']);
        $this->assertSame(range(1, 6), array_map('intval', array_keys($runtime6['slotConfigs'])));

        $this->assertGreaterThan(0, $reads1);
        $this->assertSame(
            [$reads1, $again1],
            [$reads6, $again6],
            "an attempt page with 6 questions read {$reads6}/{$again6} times, with 1 question {$reads1}/{$again1} times"
        );
    }

    /**
     * #148 AK06: a default of the quiz or the site costs what an input's own mode costs - the one
     * contract query of the page - and a page where no level says anything reads no contract.
     *
     * @return void
     */
    public function test_input_mode_defaults_cost_what_an_own_mode_costs(): void {
        global $CFG;
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        if (!function_exists('quiz_add_quiz_question')) {
            $this->markTestSkipped('this Moodle version adds questions to a quiz differently');
        }
        $this->resetAfterTest();
        $this->use_real_cas();
        $this->course = $this->getDataGenerator()->create_course();
        [$cmw, $attemptw, , $userw] = $this->attempt_with(1);
        [$cm, $attempt, $ids, $user] = $this->attempt_with(3);

        $measure = function () use ($cm, $attempt, $user, $cmw, $attemptw, $userw): int {
            \cache_helper::purge_all();
            $this->setUser($userw);
            $this->reads_of_attempt_page($cmw, $attemptw);
            $this->setUser($user);
            return $this->reads_of_attempt_page($cm, $attempt)[0];
        };
        $own = function (array $modes) use ($cm, $ids): void {
            $this->setAdminUser();
            foreach ($ids as $id) {
                $elements = ['basic_operators' => 1] + ($modes ? ['_inputModes' => $modes] : []);
                config_manager::save_config((int) $cm->id, (int) config_manager::resolve_qbeid($id), $elements);
            }
        };
        $quiz = function (array $defaults) use ($cm): void {
            $this->setAdminUser();
            config_manager::save_quiz_default((int) $cm->id, $defaults ? ['_inputModeDefaults' => $defaults] : []);
        };

        $quiz([]);
        $measure();
        $none = $measure();
        $own(['ans1' => 'systems']);
        $measure();
        $ownmode = $measure();
        $own([]);
        $quiz(['systems' => 'systems']);
        $measure();
        $quizmode = $measure();
        $quiz([]);
        set_config('inputmode_chain', 'chain', 'local_stackmatheditor');
        $measure();
        $sitemode = $measure();
        $quiz(['chain' => 'normal']);
        $measure();
        $quiznormal = $measure();
        fwrite(STDERR, "query_count_102 #148: none {$none}, own {$ownmode}, quiz {$quizmode}, site {$sitemode}, "
            . "quiz normal {$quiznormal}\n");

        $this->assertSame($ownmode, $quizmode, 'a quiz default costs what an own mode costs');
        $this->assertSame($ownmode, $sitemode, 'a site default costs what an own mode costs');
        $this->assertSame($none + 1, $ownmode, 'the one contract query');
        $this->assertSame($none, $quiznormal, 'the quiz says "normal" to the site default: no contract query');
    }

    public function test_the_batched_lookups_answer_as_the_single_ones(): void {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        if (!function_exists('quiz_add_quiz_question')) {
            $this->markTestSkipped('this Moodle version adds questions to a quiz differently');
        }
        $this->resetAfterTest();
        $this->use_real_cas();
        $this->course = $this->getDataGenerator()->create_course();
        [, , $ids] = $this->attempt_with(3);

        $batched = config_manager::resolve_qbeids(array_merge($ids, [0, -1, 999999999]));
        $this->assertCount(3, $batched);
        foreach ($ids as $id) {
            $this->assertSame(config_manager::resolve_qbeid($id), $batched[$id]);
        }

        // Question variables: the prefetched copy answers like the single read, also for a
        // question without STACK options (null) and for a question that was not prefetched.
        $DB->insert_record('qtype_stack_options', (object) [
            'questionid' => $ids[0],
            'stackversion' => '2024000000',
            'questionvariables' => 'a:3;',
            'specificfeedback' => '',
            'specificfeedbackformat' => FORMAT_HTML,
            'questionnote' => '',
            'questionnoteformat' => FORMAT_HTML,
            'questiondescription' => '',
            'questiondescriptionformat' => FORMAT_HTML,
            'questionsimplify' => 1,
            'assumepositive' => 0,
            'assumereal' => 0,
            'prtcorrect' => '',
            'prtcorrectformat' => FORMAT_HTML,
            'prtpartiallycorrect' => '',
            'prtpartiallycorrectformat' => FORMAT_HTML,
            'prtincorrect' => '',
            'prtincorrectformat' => FORMAT_HTML,
            'decimals' => '.',
            'scientificnotation' => '*10',
            'multiplicationsign' => 'dot',
            'sqrtsign' => 1,
            'complexno' => 'i',
            'inversetrig' => 'cos-1',
            'logicsymbol' => 'lang',
            'matrixparens' => '[',
            'variantsselectionseed' => '',
            'compiledcache' => '',
        ], false);
        $single = [$ids[0] => dependency_resolver::get_question_variables($ids[0]),
            $ids[1] => dependency_resolver::get_question_variables($ids[1])];
        dependency_resolver::prefetch_question_variables([$ids[0], $ids[1]]);
        $before = $DB->perf_get_reads();
        $this->assertSame($single[$ids[0]], dependency_resolver::get_question_variables($ids[0]));
        $this->assertSame($single[$ids[1]], dependency_resolver::get_question_variables($ids[1]));
        $this->assertSame(0, $DB->perf_get_reads() - $before, 'prefetched variables are not read again');
        $this->assertSame('a:3;', $single[$ids[0]]);
        $this->assertNull($single[$ids[1]]);
        $this->assertNull(dependency_resolver::get_question_variables($ids[2]));
    }
}
