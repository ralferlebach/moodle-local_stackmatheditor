<?php
// This file is part of Moodle - http://moodle.org/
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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace local_stackmatheditor;

use local_stackmatheditor\form\configure_form;
use local_stackmatheditor\output\editor_injector;

/**
 * Input modes as defaults of the site and the quiz (#148).
 *
 * - precedence input > quiz > site, with "inherit" (nothing stored) and an explicit "normal" on the
 *   quiz and the input level (AK01);
 * - a default applies only where the contract of the shown question version allows the mode:
 *   never to an algebraic input without a start of a calculation, a units or an equiv input (AK02);
 * - the configuration pages show the quiz default and, per input, the mode that applies and where
 *   it comes from (AK03), and store what was chosen - and nothing for "inherit" (AK04);
 * - the adaptive quiz takes its quiz default (AK01); the runtime map keeps its form (AK06);
 * - the site defaults are "normal" unless chosen, and the data maintenance reports the stored values
 *   (AK05).
 *
 * Backup/restore, privacy and the query count are in backup_restore_test, privacy_provider_test and
 * query_count_102_test.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\definitions
 * @covers     \local_stackmatheditor\configure_controller
 * @covers     \local_stackmatheditor\form\configure_form
 * @covers     \local_stackmatheditor\output\editor_injector
 * @covers     \local_stackmatheditor\data_maintenance
 */
final class input_modes_148_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /**
     * Every combination of the three levels for one input that allows "systems".
     *
     * @return array<string, array{0: ?string, 1: ?string, 2: string, 3: ?string, 4: string}>
     *     [own, quiz, site, expected mode, expected origin]
     */
    public static function levels(): array {
        $cases = [];
        foreach ([null, 'normal', 'systems', 'chain'] as $own) {
            foreach ([null, 'normal', 'systems'] as $quiz) {
                foreach (['normal', 'systems'] as $site) {
                    if ($own === 'normal') {
                        $expected = [null, 'question'];
                    } else if ($own === 'systems') {
                        $expected = ['systems', 'question'];
                    } else if ($quiz !== null) {
                        // An own "chain" on a textarea says nothing: the contract does not allow it.
                        $expected = [$quiz === 'systems' ? 'systems' : null, 'quiz'];
                    } else {
                        $expected = [$site === 'systems' ? 'systems' : null, 'site'];
                    }
                    $name = sprintf('own %s, quiz %s, site %s', $own ?? 'inherit', $quiz ?? 'inherit', $site);
                    $cases[$name] = [$own, $quiz, $site, $expected[0], $expected[1]];
                }
            }
        }
        return $cases;
    }

    /**
     * The most specific level that says something wins; "normal" is something to say.
     *
     * @dataProvider levels
     * @param string|null $own Own setting of the input.
     * @param string|null $quiz Quiz default for "systems".
     * @param string $site Site default for "systems".
     * @param string|null $mode Expected mode.
     * @param string $origin Expected origin.
     * @return void
     */
    public function test_precedence(?string $own, ?string $quiz, string $site, ?string $mode, string $origin): void {
        $resolved = definitions::resolve_input_mode(
            ['systems'],
            $own,
            $quiz === null ? [] : ['systems' => $quiz],
            ['systems' => $site, 'chain' => 'normal']
        );
        $this->assertSame(['mode' => $mode, 'origin' => $origin], $resolved);
    }

    /**
     * Stored values: only what a level can say is read; the site says "normal" unless it chose.
     *
     * @return void
     */
    public function test_stored_values_and_site_defaults(): void {
        $this->resetAfterTest();
        $this->use_real_cas();
        $this->assertSame(
            ['ans1' => 'normal', 'ans2' => 'chain'],
            definitions::clean_input_modes(['ans2' => 'chain', 'ans1' => 'normal', 'ans3' => 'inherit', 'ans4' => ''])
        );
        $this->assertSame([], definitions::clean_input_mode_defaults(null));
        $this->assertSame([], definitions::clean_input_mode_defaults('systems'));
        $this->assertSame(
            ['systems' => 'normal', 'chain' => 'chain'],
            definitions::clean_input_mode_defaults(['chain' => 'chain', 'systems' => 'normal', 'other' => 'systems'])
        );
        // A mode under the other's key, or anything else, is not a default.
        $this->assertSame([], definitions::clean_input_mode_defaults(['systems' => 'chain', 'chain' => 'systems']));
        $this->assertSame([], definitions::clean_input_mode_defaults(['systems' => '', 'chain' => true]));

        unset_config('inputmode_systems', 'local_stackmatheditor');
        unset_config('inputmode_chain', 'local_stackmatheditor');
        $this->assertSame(['systems' => 'normal', 'chain' => 'normal'], definitions::get_instance_input_mode_defaults());
        set_config('inputmode_systems', 'systems', 'local_stackmatheditor');
        set_config('inputmode_chain', 'systems', 'local_stackmatheditor');
        $this->assertSame(['systems' => 'systems', 'chain' => 'normal'], definitions::get_instance_input_mode_defaults());

        $site = ['systems' => 'normal', 'chain' => 'normal'];
        $this->assertFalse(definitions::input_mode_defaults_on([], $site));
        $this->assertFalse(definitions::input_mode_defaults_on(
            ['systems' => 'normal'],
            ['systems' => 'systems', 'chain' => 'normal']
        ));
        $this->assertTrue(definitions::input_mode_defaults_on(['chain' => 'chain'], $site));
        $this->assertTrue(definitions::input_mode_defaults_on([], ['systems' => 'systems', 'chain' => 'normal']));
    }

    /**
     * A STACK question with a textarea, an algebraic input with a start of a calculation, one
     * without, a units input and an equiv input with such a start as their syntax hint.
     *
     * @return \stdClass Question.
     */
    private function question(): \stdClass {
        global $CFG, $DB;
        require_once($CFG->libdir . '/questionlib.php');
        $this->setAdminUser();
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questions->create_question_category();
        $question = $questions->create_question('stack', 'test3', ['category' => $category->id]);
        $inputs = [
            'ans1' => ['type' => 'textarea', 'syntaxhint' => '', 'syntaxattribute' => 0],
            'ans2' => ['type' => 'algebraic', 'syntaxhint' => 'w = a - b =', 'syntaxattribute' => 0],
            'ans3' => ['type' => 'units', 'syntaxhint' => 's = 3*4 =', 'syntaxattribute' => 0],
            'ans4' => ['type' => 'equiv', 'syntaxhint' => 'x = 1 =', 'syntaxattribute' => 0],
        ];
        foreach ($inputs as $name => $fields) {
            $id = $DB->get_field('qtype_stack_inputs', 'id', ['questionid' => $question->id, 'name' => $name], MUST_EXIST);
            $DB->update_record('qtype_stack_inputs', (object) (['id' => $id] + $fields));
        }
        return $question;
    }

    /**
     * The runtime map with inherited modes: the same form as for own modes (AK06), only where the
     * contract allows the mode (AK02), "normal" of the input and of the quiz switch off (AK01).
     *
     * @return void
     */
    public function test_runtime_map(): void {
        global $DB;
        $this->resetAfterTest();
        $this->use_real_cas();
        $id = (int) $this->question()->id;
        $slots = [1 => $id];
        $systems = ['ans1' => ['mode' => 'systems']];
        $chain = ['ans2' => ['mode' => 'chain', 'template' => 'w = a - b =']];

        // Nothing anywhere: no mode, and no contract read. The plugin's settings are read once per
        // request by every page anyway (config_manager); warmed here, they are not counted.
        definitions::get_instance_input_mode_defaults();
        $before = $DB->perf_get_reads();
        $this->assertSame([], editor_injector::build_slot_input_modes([1 => []], $slots));
        $this->assertSame(0, $DB->perf_get_reads() - $before, 'no level says anything: no query');

        // The quiz default, merged into the slot's configuration by config_manager::get_configs().
        $quiz = fn(array $defaults, array $own = []): array => [1 => ['_inputModeDefaults' => $defaults]
            + ($own ? ['_inputModes' => $own] : [])];
        $this->assertSame([1 => $systems], editor_injector::build_slot_input_modes($quiz(['systems' => 'systems']), $slots));
        $this->assertSame([1 => $chain], editor_injector::build_slot_input_modes($quiz(['chain' => 'chain']), $slots));
        $this->assertSame(
            [1 => $systems + $chain],
            editor_injector::build_slot_input_modes($quiz(['systems' => 'systems', 'chain' => 'chain']), $slots)
        );
        // The input says "normal": off for it, the other inherits.
        $this->assertSame(
            [1 => $chain],
            editor_injector::build_slot_input_modes(
                $quiz(['systems' => 'systems', 'chain' => 'chain'], ['ans1' => 'normal']),
                $slots
            )
        );

        // The site default; the quiz says "normal" for one mode, inherits the other.
        set_config('inputmode_systems', 'systems', 'local_stackmatheditor');
        set_config('inputmode_chain', 'chain', 'local_stackmatheditor');
        $this->assertSame([1 => $systems + $chain], editor_injector::build_slot_input_modes([1 => []], $slots));
        $this->assertSame([1 => $chain], editor_injector::build_slot_input_modes($quiz(['systems' => 'normal']), $slots));
        $this->assertSame([], editor_injector::build_slot_input_modes(
            $quiz(['systems' => 'normal', 'chain' => 'normal']),
            $slots
        ));
        // An own mode wins over a quiz "normal".
        $this->assertSame([1 => $systems], editor_injector::build_slot_input_modes(
            $quiz(['systems' => 'normal', 'chain' => 'normal'], ['ans1' => 'systems']),
            $slots
        ));

        // An adaptive quiz: no per-slot configuration, its quiz default for every slot.
        set_config('inputmode_systems', 'normal', 'local_stackmatheditor');
        set_config('inputmode_chain', 'normal', 'local_stackmatheditor');
        $this->assertSame([], editor_injector::build_slot_input_modes([], [1 => $id, 2 => $id]));
        $this->assertSame(
            [1 => $systems, 2 => $systems],
            editor_injector::build_slot_input_modes(
                [],
                [1 => $id, 2 => $id],
                null,
                ['_inputModeDefaults' => ['systems' => 'systems']]
            )
        );

        // A later version without the start of a calculation: the inherited "chain" no longer applies.
        $DB->set_field('qtype_stack_inputs', 'syntaxhint', 'w', ['questionid' => $id, 'name' => 'ans2']);
        $this->assertSame([1 => $systems], editor_injector::build_slot_input_modes(
            $quiz(['systems' => 'systems', 'chain' => 'chain']),
            $slots
        ));
    }

    /**
     * A quiz with the question, and a function that serves the configuration page of a level.
     *
     * @param string $modname 'quiz' or 'adaptivequiz'.
     * @return array{0: int, 1: int, 2: \Closure} [cmid, qbeid, serve(qbeid): html]
     */
    private function page(string $modname = 'quiz'): array {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        $question = $this->question();
        $course = $this->getDataGenerator()->create_course();
        $category = $this->getDataGenerator()->get_plugin_generator('core_question')
            ->create_question_category(['contextid' => \context_course::instance($course->id)->id]);
        $activity = $this->getDataGenerator()->create_module($modname, ['course' => $course->id]
            + ($modname === 'adaptivequiz' ? ['questionpool' => [(int) $category->id]] : []));
        $qbeid = 0;
        if ($modname === 'quiz') {
            $entry = $DB->get_field('question_versions', 'questionbankentryid', ['questionid' => $question->id], MUST_EXIST);
            $DB->set_field('question_bank_entries', 'questioncategoryid', $category->id, ['id' => $entry]);
            quiz_add_quiz_question($question->id, $activity, 0, 1);
            $qbeid = (int) config_manager::resolve_qbeid((int) $question->id);
        }
        $cmid = (int) $activity->cmid;
        $serve = function (int $qbeid) use ($cmid): string {
            global $PAGE;
            $PAGE = new \moodle_page();
            ob_start();
            try {
                configure_controller::handle($cmid, 0, $qbeid, '');
            } catch (\moodle_exception $e) {
                $this->assertStringContainsString('Unsupported redirect detected', $e->getMessage());
            } finally {
                $html = ob_get_clean();
                $_POST = [];
            }
            return $html;
        };
        return [$cmid, $qbeid, $serve];
    }

    /**
     * The quiz page shows the quiz default, stores on and "normal", and nothing for "inherit";
     * the question page shows per input what applies and where it comes from, and stores "normal".
     *
     * @return void
     */
    public function test_configuration_pages(): void {
        $this->resetAfterTest();
        $this->use_real_cas();
        [$cmid, $qbeid, $serve] = $this->page();
        $base = ['enabled' => 1, 'groups' => ['basic_operators'], 'maxdimension' => '', 'freetexteditor' => ''];

        // Quiz level: two switches, inheriting from the site, which says "normal".
        $html = $serve(0);
        $this->assertStringContainsString('name="inputmodedefault_systems"', $html);
        $this->assertStringContainsString('name="inputmodedefault_chain"', $html);
        $this->assertStringContainsString(s(get_string('inputmodedefault_inherit', 'local_stackmatheditor', 'Normal')), $html);
        $this->assertStringNotContainsString('name="inputmode_ans1"', $html);

        configure_form::mock_submit($base + ['inputmodedefault_systems' => 'systems', 'inputmodedefault_chain' => 'normal']);
        $serve(0);
        $this->assertSame(
            ['systems' => 'systems', 'chain' => 'normal'],
            config_manager::get_own_config($cmid)['_inputModeDefaults']
        );
        $this->assertStringContainsString('value="systems" selected', $serve(0));

        // Question level: the textarea and the start of a calculation, nothing for units and equiv.
        $html = $serve($qbeid);
        $this->assertStringContainsString('name="inputmode_ans1"', $html);
        $this->assertStringContainsString('name="inputmode_ans2"', $html);
        $this->assertStringNotContainsString('name="inputmode_ans3"', $html);
        $this->assertStringNotContainsString('name="inputmode_ans4"', $html);
        $applies = fn(string $mode, string $origin): string => s(get_string(
            'inputmode_effective',
            'local_stackmatheditor',
            (object) [
                'mode' => get_string('inputmode_name_' . $mode, 'local_stackmatheditor'),
                'origin' => get_string('inputmode_origin_' . $origin, 'local_stackmatheditor'),
            ]
        ));
        $this->assertStringContainsString($applies('systems', 'quiz'), $html);
        $this->assertStringContainsString($applies('normal', 'quiz'), $html);
        $this->assertStringContainsString(s(get_string('inputmode_inherit', 'local_stackmatheditor', (object) [
            'mode' => get_string('inputmode_name_systems', 'local_stackmatheditor'),
            'origin' => get_string('inputmode_origin_quiz', 'local_stackmatheditor'),
        ])), $html);

        // An explicit "normal" for the textarea, the start of a calculation on: both stored as said.
        configure_form::mock_submit($base + ['inputmode_ans1' => 'normal', 'inputmode_ans2' => 'chain']);
        $serve($qbeid);
        $this->assertSame(['ans1' => 'normal', 'ans2' => 'chain'], config_manager::get_own_config($cmid, $qbeid)['_inputModes']);
        $html = $serve($qbeid);
        $this->assertStringContainsString($applies('normal', 'question'), $html);
        $this->assertStringContainsString($applies('chain', 'question'), $html);

        // Back to "inherit": nothing stored for the question, and the quiz default applies again.
        configure_form::mock_submit($base + ['inputmode_ans1' => '', 'inputmode_ans2' => '']);
        $serve($qbeid);
        $this->assertArrayNotHasKey('_inputModes', config_manager::get_own_config($cmid, $qbeid));
        $configs = config_manager::get_configs($cmid, [$qbeid]);
        $this->assertSame(
            [1 => ['ans1' => ['mode' => 'systems']]],
            editor_injector::build_slot_input_modes([1 => $configs[$qbeid]], [1 => $this->question_of($qbeid)])
        );

        // The quiz back to "inherit" for both: nothing stored, the site's "normal" applies.
        configure_form::mock_submit($base + ['inputmodedefault_systems' => '', 'inputmodedefault_chain' => '']);
        $serve(0);
        $this->assertArrayNotHasKey('_inputModeDefaults', config_manager::get_own_config($cmid));
    }

    /**
     * The question a question bank entry's newest version is.
     *
     * @param int $qbeid Question bank entry.
     * @return int Question id.
     */
    private function question_of(int $qbeid): int {
        global $DB;
        return (int) $DB->get_field_sql(
            'SELECT questionid FROM {question_versions} WHERE questionbankentryid = ? ORDER BY version DESC',
            [$qbeid],
            IGNORE_MULTIPLE
        );
    }

    /**
     * The adaptive quiz has the quiz level, and its page stores the default (AK01).
     *
     * @return void
     */
    public function test_adaptive_quiz(): void {
        global $CFG;
        if (!file_exists($CFG->dirroot . '/mod/adaptivequiz/version.php')) {
            // The CI cell that installs AdaptiveQuiz sets this (#111): there the branch must run.
            if (getenv('SME_REQUIRE_ADAPTIVEQUIZ') === '1') {
                $this->fail('SME_REQUIRE_ADAPTIVEQUIZ=1, but mod_adaptivequiz is not installed');
            }
            $this->markTestSkipped('mod_adaptivequiz is not installed on this site');
        }
        $this->resetAfterTest();
        $this->use_real_cas();
        [$cmid, , $serve] = $this->page('adaptivequiz');
        $this->assertStringContainsString('name="inputmodedefault_systems"', $serve(0));
        configure_form::mock_submit(['enabled' => 1, 'groups' => ['basic_operators'], 'maxdimension' => '',
            'freetexteditor' => '', 'inputmodedefault_systems' => 'systems', 'inputmodedefault_chain' => '']);
        $serve(0);
        $default = config_manager::get_quiz_default($cmid);
        $this->assertSame(['systems' => 'systems'], $default['_inputModeDefaults']);
    }

    /**
     * The data maintenance reports quiz defaults and input settings, and what a read ignores (AK05).
     *
     * @return void
     */
    public function test_data_maintenance(): void {
        global $DB;
        $this->resetAfterTest();
        $this->use_real_cas();
        $this->setAdminUser();
        // Written past the plugin: saving refuses what is ignored here (#153).
        $rows = [
            [11, 0, ['_inputModeDefaults' => ['systems' => 'systems', 'chain' => 'other']]],
            [11, 21, ['_inputModes' => ['ans1' => 'normal', 'ans2' => 'chain', 'ans3' => 'x']]],
            [12, 22, ['_inputModes' => ['ans1' => 'systems']]],
        ];
        foreach ($rows as [$cmid, $qbeid, $config]) {
            $DB->insert_record(config_manager::TABLE, (object) ['cmid' => $cmid, 'questionbankentryid' => $qbeid,
                'allowed_elements' => json_encode($config), 'usermodified' => 2, 'timecreated' => 1, 'timemodified' => 1]);
        }
        $lines = data_maintenance::input_mode_diagnosis();
        $this->assertSame('Input modes: quiz defaults 1, input settings 3 (of them "normal": 1)', $lines[0]);
        $this->assertStringContainsString('1 in quiz defaults, 1 in input settings', $lines[1]);
        $this->assertContains($lines[0], data_maintenance::legacy_diagnosis());

        $DB->delete_records(config_manager::TABLE);
        $this->assertSame(
            ['Input modes: quiz defaults 0, input settings 0 (of them "normal": 0)'],
            data_maintenance::input_mode_diagnosis()
        );
    }
}
