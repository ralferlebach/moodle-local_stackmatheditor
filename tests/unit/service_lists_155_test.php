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

use local_stackmatheditor\external\get_config;
use local_stackmatheditor\external\get_subscripts;
use local_stackmatheditor\external\id_list;

/**
 * #155: the id lists of the AJAX functions - their limit, duplicates, and what they cost.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\external\get_config
 * @covers     \local_stackmatheditor\external\get_subscripts
 * @covers     \local_stackmatheditor\external\id_list
 */
final class service_lists_155_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /** @var \stdClass Quiz. */
    private \stdClass $quiz;

    /** @var int[] Its question ids, by slot. */
    private array $ids = [];

    /** @var int A question of the same course that no quiz uses. */
    private int $foreign;

    /** @var \stdClass Attempt of the current user, a student. */
    private \stdClass $attempt;

    /**
     * A quiz with twelve STACK questions, each with a chooser limit of its own, and an attempt.
     */
    protected function setUp(): void {
        global $CFG;
        parent::setUp();
        $this->resetAfterTest();
        $this->use_real_cas();
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course();
        $this->quiz = $generator->create_module('quiz', ['course' => $course->id]);
        $questions = $generator->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($course->id)->id]);
        for ($slot = 1; $slot <= 12; $slot++) {
            $id = (int) $questions->create_question('stack', 'test3', ['category' => $category->id])->id;
            quiz_add_quiz_question($id, $this->quiz, 0, 1);
            $this->ids[$slot] = $id;
            config_manager::save_config((int) $this->quiz->cmid, 0, ['_maxStructuredDimension' => $slot + 2], $id);
        }
        $this->foreign = (int) $questions->create_question('truefalse', null, ['category' => $category->id])->id;
        \mod_quiz\quiz_settings::create($this->quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
        $student = $generator->create_and_enrol($course, 'student');
        $this->setUser($student);
        $this->attempt = $generator->get_plugin_generator('mod_quiz')->create_attempt($this->quiz->id, $student->id);
    }

    /**
     * Ask get_config; the answer as question id => its chooser limit.
     *
     * @param int[] $ids Question ids.
     * @return array<int, int> In the order of the answer.
     */
    private function limits(array $ids): array {
        $answer = \core_external\external_api::clean_returnvalue(
            get_config::execute_returns(),
            get_config::execute((int) $this->quiz->cmid, $ids)
        );
        $limits = [];
        foreach ($answer as $entry) {
            $this->assertArrayNotHasKey($entry['questionid'], $limits, 'one answer per question');
            $limits[$entry['questionid']] = json_decode($entry['config'], true)['_maxStructuredDimension'];
        }
        return $limits;
    }

    /**
     * Every question gets its own configuration; duplicates, foreign and unknown ids add nothing.
     *
     * @return void
     */
    public function test_get_config_answers_exactly_the_quiz_questions(): void {
        $this->assertSame([], $this->limits([]));
        $expected = [];
        foreach ($this->ids as $slot => $id) {
            $expected[$id] = $slot + 2;
        }
        $this->assertSame($expected, $this->limits($this->ids));
        // In the order asked, once each.
        [, $a, $b] = array_values($this->ids);
        $this->assertSame(
            [$b => 5, $a => 4],
            $this->limits([$b, $a, $b, $this->foreign, 987654321, 0, -1, $a])
        );
    }

    /**
     * Two versions of one question bank entry are two questions with the same configuration.
     *
     * @return void
     */
    public function test_two_versions_of_a_question(): void {
        $this->setAdminUser();
        $old = $this->foreign;
        quiz_add_quiz_question($old, $this->quiz, 0, 1);
        config_manager::save_config((int) $this->quiz->cmid, 0, ['_maxStructuredDimension' => 17], $old);
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $new = (int) $questions->update_question(\question_bank::load_question_data($old), null, ['name' => 'v2'])->id;
        $this->assertNotSame($old, $new);
        $this->assertSame([$new => 17, $old => 17], $this->limits([$new, $old]));
    }

    /**
     * The limit: a full list is answered, one more is refused before the database is asked.
     *
     * @return void
     */
    public function test_limit_and_one_more(): void {
        global $DB;
        // As many different ids as a call may have, most of them unknown.
        $full = array_merge(range(500000000, 500000000 + id_list::MAX_ITEMS - 13), array_values($this->ids));
        $this->assertCount(id_list::MAX_ITEMS, $full);
        $this->assertCount(12, $this->limits($full));
        $slots = range(1, id_list::MAX_ITEMS);
        $this->assertCount(12, get_subscripts::execute((int) $this->attempt->uniqueid, $slots));

        $calls = [
            'get_config' => fn() => get_config::execute((int) $this->quiz->cmid, array_merge($full, [$this->ids[1]])),
            'get_subscripts' => fn() => get_subscripts::execute((int) $this->attempt->uniqueid, array_merge($slots, [1])),
        ];
        foreach ($calls as $name => $call) {
            $before = $DB->perf_get_queries();
            try {
                $call();
                $this->fail("{$name} accepted " . (id_list::MAX_ITEMS + 1) . ' items');
            } catch (\invalid_parameter_exception $e) {
                $this->assertSame('invalidparameter', $e->errorcode);
                $this->assertStringContainsString('1001 items, at most 1000 per call', $e->debuginfo);
            }
            $this->assertSame(0, $DB->perf_get_queries() - $before, "{$name}: refused before any query");
        }
    }

    /**
     * The query budget: what a call costs does not depend on the number of ids.
     *
     * @return void
     */
    public function test_queries_do_not_grow_with_the_list(): void {
        global $DB;
        $count = function (callable $call) use ($DB): int {
            $before = $DB->perf_get_queries();
            $call();
            return $DB->perf_get_queries() - $before;
        };
        $config = fn(array $ids) => fn() => get_config::execute((int) $this->quiz->cmid, $ids);
        $subscripts = fn(array $slots) => fn() => get_subscripts::execute((int) $this->attempt->uniqueid, $slots);
        // Warm caches: compared are calls of a running site.
        $config($this->ids)();
        $subscripts(array_keys($this->ids))();

        $one = $count($config([$this->ids[1]]));
        $twelve = $count($config($this->ids));
        $doubled = $count($config(array_merge($this->ids, $this->ids, [$this->foreign, 987654321])));
        $this->assertSame([$one, $one], [$twelve, $doubled], 'get_config');
        // Six of the plugin - course module, the quiz's slots, the entries of the ids, three levels of
        // configuration - and three of Moodle's login check in validate_context(). For a student eight
        // more (#168): which questions their latest attempt has open, by the quiz's own access rules.
        $this->assertLessThanOrEqual(17, $one, 'the budget of get_config');

        $one = $count($subscripts([1]));
        $this->assertSame($one, $count($subscripts(array_keys($this->ids))), 'get_subscripts');
        // The attempt, its course module, the slots and their inputs, the same login check, and the
        // quiz's own access rules for the slots (#168).
        $this->assertLessThanOrEqual(14, $one, 'the budget of get_subscripts');
    }
}
