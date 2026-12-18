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

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->libdir . '/questionlib.php');
require_once($CFG->dirroot . '/question/type/stack/tests/fixtures/test_base.php');
require_once($CFG->dirroot . '/question/type/stack/tests/helper.php');
require_once($CFG->dirroot . '/question/type/stack/stack/input/factory.class.php');
require_once($CFG->dirroot . '/question/type/stack/tests/fixtures/test_maxima_configuration.php');
require_once($CFG->dirroot . '/question/type/stack/stack/cas/connectorhelper.class.php');

/**
 * The native STACK input types keep their server-side contract with the editor on (#104 AK13, E14).
 *
 * The editor is client-side: on the server it only adds its JavaScript to the page. This test runs
 * STACK's own question engine for every input type the installed STACK offers - a question with
 * that input, a submitted response, "Submit all and finish" - once with the editor switched on for
 * the site (free-text editor: TinyMCE) and once with it off, and checks:
 *
 * - the step data the question engine stores, byte for byte, equals the submitted response;
 * - the grade and the PRT's answer note are STACK's - the same with the editor on and off; a type
 *   without a grade of its own (notes) gets none, and is not given one by a PRT made up for it;
 * - the rendered question - every field name and data-stack-input-type - is the same HTML with
 *   the editor on and off.
 *
 * What it does not prove: anything in the browser (a widget's canvas, a drag, the editor's own
 * writes). Those are the Playwright interop and free-text suites. Without a configured CAS the
 * test skips, unless SME_REQUIRE_CAS=1.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @coversNothing
 */
final class native_types_contract_test extends \qtype_stack_walkthrough_test_base {
    /**
     * Per STACK input type: question variables, teacher answer, input options, the answer test of
     * the PRT (null: the type has no grade of its own), its teacher answer, and two responses with
     * the fraction STACK gives each.
     *
     * @return array<string, array<string, mixed>> By type.
     */
    private static function cases(): array {
        $list = '[[1,true],[2,false],[3,false]]';
        return [
            'algebraic' => ['ta' => 'x^2+1', 'test' => 'AlgEquiv', 'tans' => 'x^2+1',
                'responses' => [[['ans1' => '1+x^2'], 1.0], [['ans1' => 'x^2-1'], 0.0]]],
            'numerical' => ['ta' => '0.5', 'test' => 'AlgEquiv', 'tans' => '1/2',
                'responses' => [[['ans1' => '1/2'], 1.0], [['ans1' => '1/4'], 0.0]]],
            'units' => ['ta' => '5*m', 'test' => 'AlgEquiv', 'tans' => '5*m',
                'responses' => [[['ans1' => '5*m'], 1.0], [['ans1' => '6*m'], 0.0]]],
            'boolean' => ['ta' => 'true', 'test' => 'AlgEquiv', 'tans' => 'true',
                'responses' => [[['ans1' => 'true'], 1.0], [['ans1' => 'false'], 0.0]]],
            'string' => ['ta' => '"hello"', 'test' => 'String', 'tans' => '"hello"',
                'responses' => [[['ans1' => 'hello'], 1.0], [['ans1' => 'Hello there'], 0.0]]],
            'singlechar' => ['ta' => 'A', 'test' => 'AlgEquiv', 'tans' => 'A',
                'responses' => [[['ans1' => 'A'], 1.0], [['ans1' => 'B'], 0.0]]],
            'textarea' => ['ta' => '[x=1,y=2]', 'test' => 'AlgEquiv', 'tans' => '[x=1,y=2]',
                'responses' => [[['ans1' => "x=1\ny=2"], 1.0], [['ans1' => "x=1\ny=3"], 0.0]]],
            'equiv' => ['ta' => '[x^2=4,x=2 nounor x=-2]', 'test' => 'AlgEquiv', 'tans' => 'x=2 nounor x=-2',
                'sans' => 'last(ans1)', 'options' => ['options' => 'firstline'],
                'responses' => [[['ans1' => "x^2=4\nx=2 or x=-2"], 1.0], [['ans1' => "x^2=4\nx=2"], 0.0]]],
            'matrix' => ['ta' => 'matrix([1,2],[3,4])', 'test' => 'AlgEquiv', 'tans' => 'matrix([1,2],[3,4])',
                'responses' => [
                    [['ans1_sub_0_0' => '1', 'ans1_sub_0_1' => '2', 'ans1_sub_1_0' => '3', 'ans1_sub_1_1' => '4'], 1.0],
                    [['ans1_sub_0_0' => '1', 'ans1_sub_0_1' => '2', 'ans1_sub_1_0' => '3', 'ans1_sub_1_1' => '5'], 0.0],
                ]],
            'varmatrix' => ['ta' => 'matrix([1,2],[3,4])', 'test' => 'AlgEquiv', 'tans' => 'matrix([1,2],[3,4])',
                'responses' => [[['ans1' => "1 2\n3 4"], 1.0], [['ans1' => "1 2\n3 5"], 0.0]]],
            'dropdown' => ['ta' => $list, 'test' => 'AlgEquiv', 'tans' => '1',
                'responses' => [[['ans1' => '1'], 1.0], [['ans1' => '2'], 0.0]]],
            'radio' => ['ta' => $list, 'test' => 'AlgEquiv', 'tans' => '1',
                'responses' => [[['ans1' => '1'], 1.0], [['ans1' => '3'], 0.0]]],
            'checkbox' => ['ta' => $list, 'test' => 'AlgEquiv', 'tans' => '[1]',
                'responses' => [[['ans1_1' => '1'], 1.0], [['ans1_1' => '1', 'ans1_2' => '2'], 0.0]]],
            // STACK grades a free-text answer by hand (like an essay): no automatic grade, with
            // or without the editor ('native': state and grade the same on and off). The text,
            // formula regions included, is stored as typed.
            'freetext' => ['ta' => '"Hello"', 'test' => 'String', 'tans' => '"Hello x^2"',
                'responses' => [[['ans1' => 'Hello x^2'], 'native'],
                    [['ans1' => 'Hello ' . chr(96) . 'x^2' . chr(96) . "\n\n**bold**"], 'native']]],
            'geogebra' => ['ta' => '[1,2]', 'test' => 'AlgEquiv', 'tans' => '[1,2]',
                'responses' => [[['ans1' => '[1,2]'], 1.0], [['ans1' => '[1,3]'], 0.0]]],
            // No grade of their own: what is stored is the contract; no PRT is made up for them.
            'notes' => ['ta' => '""', 'test' => null,
                'responses' => [[['ans1' => 'My notes: x^2 is "nice" <b>&amp;</b>'], null]]],
            'json' => ['ta' => '"{}"', 'test' => null,
                'responses' => [[['ans1' => '{"a":[1,2],"b":"x^2"}'], null]]],
            'parsons' => ['ta' => '"[]"', 'test' => null,
                'responses' => [[['ans1' => '[[{"used":[[["s1","s2"]]],"available":[]},0]]'], null]]],
        ];
    }

    /**
     * Load the STACK classes and connect the CAS.
     *
     * @return void
     */
    public function setUp(): void {
        parent::setUp();
        $configured = defined('QTYPE_STACK_TEST_CONFIG_PLATFORM') && QTYPE_STACK_TEST_CONFIG_PLATFORM !== 'none';
        if (!$configured || !\qtype_stack_test_config::is_test_config_available()) {
            if (getenv('SME_REQUIRE_CAS') === '1') {
                $this->fail('SME_REQUIRE_CAS=1, but no STACK CAS is configured for PHPUnit.');
            }
            $this->markTestSkipped('No STACK CAS configured for PHPUnit.');
        }
        $this->resetAfterTest();
        \stack_utils::clear_config_cache();
        \qtype_stack_test_config::setup_test_maxima_connection();
        // STACK's own CAS result cache, in the test database (reset after the test). The runs with
        // the editor on and off send the same Maxima commands, so the second one is answered from
        // the cache; a command that differs - which is what the comparison looks for - is sent to
        // Maxima. Without it every response cost a new Maxima process per call, and the test
        // took longer than the PHPUnit job's time limit (run 48554819504: four cells cancelled
        // after 20 minutes, CI-07).
        set_config('casresultscache', 'db', 'qtype_stack');
        \stack_utils::clear_config_cache();
        // STACK's connection helper keeps its own copy of the settings for the whole PHP process,
        // loaded at the first CAS call. In the full suite an earlier test has loaded it with the
        // cache off, so the setting above alone changed nothing there (1068 s in the suite, 170 s
        // alone). Drop that copy now, and again after the test, so that the next test loads the
        // settings it set up itself.
        self::reset_stack_connection_settings();
    }

    /**
     * Drop the configured STACK CAS settings, and the cache choice with them.
     *
     * @return void
     */
    protected function tearDown(): void {
        self::reset_stack_connection_settings();
        parent::tearDown();
    }

    /**
     * Forget the copy of the STACK settings that stack_connection_helper keeps per process.
     *
     * @return void
     */
    private static function reset_stack_connection_settings(): void {
        $settings = new \ReflectionProperty('stack_connection_helper', 'config');
        $settings->setValue(null, null);
    }

    /**
     * A question with one input of the type and, where the type grades, one PRT on it.
     *
     * @param string $type STACK input type.
     * @param array $case The type's case.
     * @return \qtype_stack_question Question.
     */
    private function question(string $type, array $case): \qtype_stack_question {
        $q = \test_question_maker::make_question('stack', 'test_boolean');
        $q->name = 'native-' . $type;
        $q->questionvariables = 'ta:' . $case['ta'] . ';';
        $q->questiontext = 'Answer: [[input:ans1]] [[validation:ans1]]';
        $q->specificfeedback = $case['test'] === null ? '' : '[[feedback:prt1]]';
        $q->penalty = 0;
        $params = array_merge(['mustVerify' => false, 'showValidation' => 0], $case['options'] ?? []);
        $q->inputs = ['ans1' => \stack_input_factory::make($type, 'ans1', 'ta', $q->options, $params)];
        $q->prts = [];
        if ($case['test'] === null) {
            $q->defaultmark = 0;
            return $q;
        }
        $prt = new \stdClass();
        $prt->name = 'prt1';
        $prt->id = 0;
        $prt->value = 1;
        $prt->feedbackstyle = 1;
        $prt->feedbackvariables = '';
        $prt->firstnodename = '0';
        $prt->autosimplify = true;
        $node = new \stdClass();
        $node->id = '0';
        $node->nodename = '0';
        $node->description = '';
        $node->sans = $case['sans'] ?? 'ans1';
        $node->tans = $case['tans'];
        $node->answertest = $case['test'];
        $node->testoptions = '';
        $node->quiet = false;
        foreach (['true' => 1, 'false' => 0] as $branch => $score) {
            $node->{$branch . 'score'} = (string) $score;
            $node->{$branch . 'scoremode'} = '=';
            $node->{$branch . 'penalty'} = 0;
            $node->{$branch . 'feedback'} = '';
            $node->{$branch . 'feedbackformat'} = '1';
            $node->{$branch . 'answernote'} = 'prt1-1-' . strtoupper($branch[0]);
            $node->{$branch . 'nextnode'} = '-1';
        }
        $prt->nodes = [$node];
        $q->prts = ['prt1' => new \stack_potentialresponse_tree_lite($prt, $prt->value, $q)];
        return $q;
    }

    /**
     * Run one response through the question engine with the editor on or off.
     *
     * @param string $type STACK input type.
     * @param array $case The type's case.
     * @param array $response The response.
     * @param bool $editor Editor switched on for the site.
     * @return array<string, mixed> Stored data, fraction, state, answer note, rendered HTML.
     */
    private function run_response(string $type, array $case, array $response, bool $editor): array {
        set_config('enabled', $editor ? 1 : 0, 'local_stackmatheditor');
        $format = $editor ? definitions::FREETEXT_EDITOR_FORMATTED : definitions::FREETEXT_EDITOR_TEXT;
        set_config('freetexteditor', $format, 'local_stackmatheditor');
        $q = $this->question($type, $case);
        $this->start_attempt_at_question($q, 'deferredfeedback', 1);
        $this->process_submission($response);
        $rendered = $this->quba->render_question($this->slot, $this->displayoptions);
        $qa = $this->quba->get_question_attempt($this->slot);
        $stored = $qa->get_last_qt_data();
        $this->finish();
        $qa = $this->quba->get_question_attempt($this->slot);
        $summary = (string) $qa->get_response_summary();
        return [
            'stored' => $stored,
            'fraction' => $qa->get_fraction(),
            'state' => (string) $qa->get_state(),
            'summary' => $summary,
            // The attempt's ids differ per run; the rest of the page must not.
            'html' => preg_replace(['/q[A-Za-z0-9]+:\d+_/', '/question-[A-Za-z0-9]+-\d+/'], ['qN:S_', 'question-N'], $rendered),
        ];
    }

    /**
     * Every installed STACK input type keeps its stored data, its grade and its markup.
     *
     * @return void
     */
    public function test_every_native_type_keeps_its_contract_with_the_editor_on(): void {
        $available = array_keys(\stack_input_factory::get_available_types());
        $cases = self::cases();
        // Every type STACK offers is covered: a new STACK type makes this test red until it is.
        $uncovered = array_values(array_diff($available, array_keys($cases)));
        $this->assertSame([], $uncovered, 'every installed STACK input type has a case');
        $report = [];
        foreach ($cases as $type => $case) {
            if (!in_array($type, $available, true)) {
                // An older STACK (freetext before 4.13.0): not offered, nothing to keep.
                $report[$type] = 'not offered by this STACK';
                continue;
            }
            foreach ($case['responses'] as $i => [$response, $fraction]) {
                $label = "{$type} response {$i}";
                $off = $this->run_response($type, $case, $response, false);
                $on = $this->run_response($type, $case, $response, true);

                // Stored byte for byte as submitted, with the editor on and off.
                foreach ($response as $name => $value) {
                    $this->assertSame($value, $on['stored'][$name] ?? null, "{$label}: '{$name}' stored as submitted");
                }
                $this->assertSame($off['stored'], $on['stored'], "{$label}: the same step data on and off");

                // STACK's grade, and the same on and off.
                $this->assertSame($off['fraction'], $on['fraction'], "{$label}: the same grade on and off");
                $this->assertSame($off['state'], $on['state'], "{$label}: the same state on and off");
                $this->assertSame($off['summary'], $on['summary'], "{$label}: the same response summary on and off");
                if ($fraction === 'native') {
                    // Compared with the editor off above: STACK's own state and grade.
                    $this->assertNotSame('', $on['state'], "{$label}: a state");
                } else if ($fraction === null) {
                    $this->assertNull($on['fraction'], "{$label}: a type without a grade of its own gets none");
                } else {
                    $message = "{$label}: STACK's grade ({$on['summary']})";
                    $this->assertEqualsWithDelta($fraction, (float) $on['fraction'], 1e-9, $message);
                }

                // The rendered question is the same HTML; the native fields are STACK's.
                $this->assertSame($off['html'], $on['html'], "{$label}: the same markup on and off");
                $this->assertStringNotContainsString('sme-', $on['html'], "{$label}: no editor markup from the server");
                $report[$type][] = ['fraction' => $on['fraction'], 'state' => $on['state']];
            }
        }
        if (getenv('SME_CONTRACT_REPORT')) {
            file_put_contents(getenv('SME_CONTRACT_REPORT'), json_encode($report, JSON_PRETTY_PRINT));
        }
    }
}
