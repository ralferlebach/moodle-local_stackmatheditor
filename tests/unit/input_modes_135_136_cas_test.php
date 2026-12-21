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
require_once($CFG->dirroot . '/question/format/xml/format.php');
require_once($CFG->dirroot . '/question/type/stack/tests/fixtures/test_base.php');
require_once($CFG->dirroot . '/question/type/stack/tests/helper.php');
require_once($CFG->dirroot . '/question/type/stack/tests/fixtures/test_maxima_configuration.php');
require_once($CFG->dirroot . '/question/type/stack/stack/cas/connectorhelper.class.php');

/**
 * #135 and #136 with the real STACK and Maxima: what the editor sends, graded by the question's
 * own PRTs (D02 of both issues), on versioned fixtures - no PRT changed for the test.
 *
 * tests/fixtures/stack_systems_135.xml: two textarea inputs whose syntax hint holds states of an
 * equation system with nounand - [3] and [3, 3] equations - graded with AlgEquiv against the
 * lists. tests/fixtures/stack_chain_136.xml: two algebraic inputs whose syntax hint is the start
 * of a calculation - "s = 3*4 - 2 =" (required) and the GEO-03 kind "w = matrix([4],[2]) -
 * matrix([2],[1]) =" (allowempty) - graded with AlgEquiv against "s = 10" and "w = matrix([2],[1])".
 *
 * - #135: STACK shows the author's nounand state as "(e1) and (e2) and (e3)" in the textarea (the
 *   supplier's observation, measured here); the editor's line "(e1)nounand(e2)nounand(e3)" is one
 *   list element per state and grades as the model answer, as the native "and" line does; one
 *   equation per line (the state flattened) is a different list and is not.
 * - #136: "first = result" grades as the model answer, an equivalent term as well, a wrong result
 *   lower; the unchanged start sent as it is (editor off, #100) is invalid; sent as no answer it is
 *   blank - required: no grade, allowempty: STACK's empty answer, graded by the PRT; an unfinished
 *   edit the editor writes as typed stays invalid, as does "x=2=3".
 *
 * Every case runs with the editor switched on and off for the site: the server side is STACK's
 * alone. Without a configured CAS the test skips, unless SME_REQUIRE_CAS=1.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @coversNothing
 */
final class input_modes_135_136_cas_test extends \qtype_stack_walkthrough_test_base {
    /** @var int[] Fixture name => question id. */
    private array $questionids = [];

    /**
     * Connect the CAS, with STACK's result cache in the test database, and import the fixtures.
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
        $this->setAdminUser();
        \stack_utils::clear_config_cache();
        \qtype_stack_test_config::setup_test_maxima_connection();
        set_config('casresultscache', 'db', 'qtype_stack');
        \stack_utils::clear_config_cache();
        self::reset_stack_connection_settings();
        $fixtures = ['stack_systems_135.xml', 'stack_chain_136.xml', 'stack_textarea_137.xml', 'stack_equiv_lgs_127.xml',
            'stack_chain_150.xml'];
        foreach ($fixtures as $file) {
            $this->questionids[$file] = $this->import_fixture($file);
        }
    }

    /**
     * Drop the per-process STACK settings again for the next test.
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
     * Import a fixture as STACK imports a question file.
     *
     * @param string $file File in tests/fixtures.
     * @return int Question id.
     */
    private function import_fixture(string $file): int {
        global $DB;
        $course = $this->getDataGenerator()->create_course();
        $category = $this->getDataGenerator()->get_plugin_generator('core_question')->create_question_category();
        $format = new \qformat_xml();
        $format->setCategory($category);
        $format->setContexts([\context::instance_by_id($category->contextid)]);
        $format->setCourse($course);
        $format->setFilename(__DIR__ . '/../fixtures/' . $file);
        $format->setMatchgrades('nearest');
        $format->setStoponerror(true);
        ob_start();
        $ok = $format->importpreprocess() && $format->importprocess() && $format->importpostprocess();
        ob_end_clean();
        $this->assertTrue($ok && !empty($format->questionids), "$file imports");
        $questionid = (int) reset($format->questionids);
        $this->assertEquals(0, (int) $DB->get_field('qtype_stack_options', 'isbroken', ['questionid' => $questionid]));
        return $questionid;
    }

    /**
     * One response through the question engine.
     *
     * @param string $file Fixture.
     * @param array $response ans1/ans2 raw values as posted.
     * @param bool $editor Editor switched on for the site.
     * @return array Validation per input, PRT notes, fraction (null: not graded).
     */
    private function run_response(string $file, array $response, bool $editor): array {
        set_config('enabled', $editor ? 1 : 0, 'local_stackmatheditor');
        $q = \question_bank::load_question($this->questionids[$file]);
        $this->start_attempt_at_question($q, 'deferredfeedback', 1);
        $this->process_submission($response);
        $qa = $this->quba->get_question_attempt($this->slot);
        $question = $qa->get_question();
        $validation = [];
        foreach (array_keys($response) as $name) {
            $state = $question->get_input_state($name, $response);
            $validation[$name] = ['status' => (string) $state->status, 'cas' => (string) $state->contentsmodified];
        }
        $this->finish();
        $qa = $this->quba->get_question_attempt($this->slot);
        $notes = [];
        foreach (array_keys($question->prts) as $prt) {
            $result = $question->get_prt_result($prt, $response, true);
            $notes[$prt] = $result->is_evaluated() ? implode(' | ', $result->get_answernotes()) : '';
        }
        return ['validation' => $validation, 'notes' => $notes, 'fraction' => $qa->get_fraction()];
    }

    /**
     * Both runs (editor on and off) and the check that they agree.
     *
     * @param string $file Fixture.
     * @param array $response Raw values.
     * @return array The run with the editor on.
     */
    private function both(string $file, array $response): array {
        $on = $this->run_response($file, $response, true);
        $off = $this->run_response($file, $response, false);
        $this->assertEquals($off, $on, 'the editor adds nothing on the server: ' . json_encode($response));
        return $on;
    }

    /**
     * What STACK shows in a blank input: the syntax hint (the start the editor starts from).
     *
     * @param string $file Fixture.
     * @param string $name Input.
     * @return string The rendered input.
     */
    private function rendered(string $file, string $name): string {
        $q = \question_bank::load_question($this->questionids[$file]);
        $q->start_attempt(new \question_attempt_step(), 1);
        return $q->inputs[$name]->render(
            new \stack_input_state(\stack_input::BLANK, [], '', '', '', '', ''),
            'q1:1_' . $name,
            false,
            null
        );
    }

    /**
     * #135: one list element per state; the editor's nounand line, the native "and" line and the
     * flattened lines against the model answers.
     *
     * @return void
     */
    public function test_states_of_an_equation_system(): void {
        $file = 'stack_systems_135.xml';
        // STACK 4.15 shows the author's nounand as "and" in the textarea (get_inputform(false, 0)).
        $this->assertStringContainsString('(x+y+z = 6) and (x-y = 0) and (2*z = 6)', $this->rendered($file, 'ans1'));
        $ans2 = html_entity_decode($this->rendered($file, 'ans2'));
        $this->assertSame(2, substr_count($ans2, 'and (x-y = 0) and'));

        // What the editor writes in the mode "systems": [3] and [3, 3].
        $sme = [
            'ans1' => '(x+y+z=6)nounand(x-y=0)nounand(z=3)',
            'ans2' => "(x+y+z=6)nounand(x-y=0)nounand(2*z=6)\n(x+y+z=6)nounand(x-y=0)nounand(z=3)",
        ];
        $run = $this->both($file, $sme);
        $this->assertSame('valid', $run['validation']['ans1']['status']);
        $this->assertSame('[(x+y+z = 6) nounand (x-y = 0) nounand (z = 3)]', $run['validation']['ans1']['cas']);
        $this->assertSame(2, substr_count($run['validation']['ans2']['cas'], 'nounand (x-y = 0) nounand'));
        $this->assertStringContainsString('prt1-T', $run['notes']['prt1']);
        $this->assertStringContainsString('prt2-T', $run['notes']['prt2']);
        $this->assertEqualsWithDelta(1.0, $run['fraction'], 1e-9);

        // The native line with "and" (an untouched row, or the editor switched off): STACK reads it
        // as the same state - the editor's spelling changes nothing in the grade.
        $native = ['ans1' => '(x+y+z=6) and (x-y=0) and (z=3)', 'ans2' => str_replace('nounand', ' and ', $sme['ans2'])];
        $run = $this->both($file, $native);
        $this->assertSame('[(x+y+z = 6) nounand (x-y = 0) nounand (z = 3)]', $run['validation']['ans1']['cas']);
        $this->assertEqualsWithDelta(1.0, $run['fraction'], 1e-9);

        // Flattened - one equation per line - is another list: not the state.
        $run = $this->both($file, ['ans1' => "x+y+z=6\nx-y=0\nz=3", 'ans2' => $sme['ans2']]);
        $this->assertSame('[x+y+z = 6,x-y = 0,z = 3]', $run['validation']['ans1']['cas']);
        $this->assertStringContainsString('prt1-F', $run['notes']['prt1']);

        // Two states that collapse into one line are not the model answer either.
        $run = $this->both($file, ['ans1' => $sme['ans1'],
            'ans2' => '(x+y+z=6)nounand(x-y=0)nounand(2*z=6)nounand(x+y+z=6)nounand(x-y=0)nounand(z=3)']);
        $this->assertStringContainsString('prt2-F', $run['notes']['prt2']);

        // An unfinished row is sent as typed and STACK says so; nothing is invented.
        $run = $this->both($file, ['ans1' => '(x+y+z=6)nounand(x-y=0)nounand(z=)', 'ans2' => $sme['ans2']]);
        $this->assertSame('invalid', $run['validation']['ans1']['status']);
        $this->assertSame('', $run['notes']['prt1']);
    }

    /**
     * #136: the start of a calculation, completed, unchanged, empty, unfinished.
     *
     * @return void
     */
    public function test_start_of_a_calculation(): void {
        $file = 'stack_chain_136.xml';
        // STACK shows the syntax hint as the value of a blank input.
        $this->assertStringContainsString('value="s = 3*4 - 2 ="', $this->rendered($file, 'ans1'));
        $this->assertStringContainsString('value="w = matrix([4],[2]) - matrix([2],[1]) ="', $this->rendered($file, 'ans2'));

        // What the editor writes: "first = result".
        $run = $this->both($file, ['ans1' => 's = 10', 'ans2' => 'w = matrix([2],[1])']);
        $this->assertSame('valid', $run['validation']['ans1']['status']);
        $this->assertSame('valid', $run['validation']['ans2']['status']);
        $this->assertStringContainsString('prt1-T', $run['notes']['prt1']);
        $this->assertStringContainsString('prt2-T', $run['notes']['prt2']);
        $this->assertEqualsWithDelta(1.0, $run['fraction'], 1e-9);

        // An equivalent term: the same grade (AlgEquiv, the question's own test).
        $run = $this->both($file, ['ans1' => 's = 5*2', 'ans2' => 'w = matrix([1+1],[1])']);
        $this->assertEqualsWithDelta(1.0, $run['fraction'], 1e-9);

        // A wrong result: lower.
        $run = $this->both($file, ['ans1' => 's = 11', 'ans2' => 'w = matrix([2],[1])']);
        $this->assertStringContainsString('prt1-F', $run['notes']['prt1']);
        $this->assertEqualsWithDelta(0.5, $run['fraction'], 1e-9);

        // The unchanged start sent as it is (the editor switched off, or no JavaScript): STACK
        // refuses the open chain - the plain STACK input, unchanged (#100).
        $run = $this->both($file, ['ans1' => 's = 3*4 - 2 =', 'ans2' => 'w = matrix([4],[2]) - matrix([2],[1]) =']);
        $this->assertSame('invalid', $run['validation']['ans1']['status']);
        $this->assertSame('invalid', $run['validation']['ans2']['status']);

        // The unchanged start as no answer (what the editor sends): the required input is blank and
        // not graded; the optional one is STACK's empty answer, graded by the PRT as such.
        $run = $this->both($file, ['ans1' => '', 'ans2' => '']);
        $this->assertSame(\stack_input::BLANK, $run['validation']['ans1']['status']);
        $this->assertSame('', $run['notes']['prt1']);
        // With allowempty STACK takes the empty answer straight to grading (status "score").
        $this->assertSame(\stack_input::SCORE, $run['validation']['ans2']['status']);
        $this->assertSame('EMPTYANSWER', $run['validation']['ans2']['cas']);
        $run = $this->both($file, ['ans1' => 's = 10', 'ans2' => '']);
        $this->assertStringContainsString('prt1-T', $run['notes']['prt1']);
        $this->assertStringContainsString('prt2-F', $run['notes']['prt2']);
        $this->assertEqualsWithDelta(0.5, $run['fraction'], 1e-9);

        // An unfinished edit and an ordinary invalid chain are written as typed and stay invalid -
        // never empty.
        $run = $this->both($file, ['ans1' => 's = 3*4 - 2 = 10 =', 'ans2' => 'w = matrix([4],[2]) - matrix([2],[1]) = matrix([2]']);
        $this->assertSame('invalid', $run['validation']['ans1']['status']);
        $this->assertSame('invalid', $run['validation']['ans2']['status']);
        $run = $this->both($file, ['ans1' => 'x=2=3', 'ans2' => 'w = matrix([2],[1])']);
        $this->assertSame('invalid', $run['validation']['ans1']['status']);
    }

    /**
     * Re-audit 2026121506 F8-1/F9-1: what the editor sends for a content the converter cannot write
     * yet - its LaTeX - is invalid in STACK, for a required and for an optional (allowempty) input:
     * never STACK's empty answer, never a shortened system, never graded.
     *
     * @return void
     */
    public function test_held_latex_is_invalid_never_empty(): void {
        $tails = [
            'matrix_cell_empty' => '\begin{pmatrix}1&\\\\2&3\end{pmatrix}',
            'integral_variable_missing' => '\int x',
            'derivative_operand_missing' => '\frac{d}{dx}',
        ];
        $file = 'stack_chain_136.xml';
        foreach ($tails as $code => $tail) {
            $held = [
                'ans1' => 's=3\cdot 4-2=' . $tail,
                'ans2' => 'w=\begin{pmatrix}4\\\\2\end{pmatrix}-\begin{pmatrix}2\\\\1\end{pmatrix}=' . $tail,
            ];
            $run = $this->both($file, $held);
            foreach (['ans1', 'ans2'] as $name) {
                $this->assertSame('invalid', $run['validation'][$name]['status'], "$code, $name");
                $this->assertNotSame('EMPTYANSWER', $run['validation'][$name]['cas'], "$code, $name");
            }
            // Neither PRT grades: the optional input is no empty answer.
            $this->assertSame('', $run['notes']['prt1'], $code);
            $this->assertSame('', $run['notes']['prt2'], $code);
            $this->assertEmpty($run['fraction'], $code);
        }
        // Corrected, the same inputs are graded as usual.
        $run = $this->both($file, ['ans1' => 's = 10', 'ans2' => 'w = matrix([2],[1])']);
        $this->assertEqualsWithDelta(1.0, $run['fraction'], 1e-9);

        $file = 'stack_systems_135.xml';
        $model2 = "(x+y+z=6)nounand(x-y=0)nounand(2*z=6)\n(x+y+z=6)nounand(x-y=0)nounand(z=3)";
        // What build 2026121506 sent for a middle row it could not write: the shortened system,
        // valid and graded - the counter-example of the re-audit.
        $run = $this->both($file, ['ans1' => '(x+y+z=6)nounand(z=3)', 'ans2' => $model2]);
        $this->assertSame('valid', $run['validation']['ans1']['status']);
        $this->assertStringContainsString('prt1-F', $run['notes']['prt1']);
        foreach ($tails as $code => $tail) {
            $run = $this->both($file, ['ans1' => '(x+y+z=6)nounand(x-y=' . $tail . ')nounand(z=3)', 'ans2' => $model2]);
            $this->assertSame('invalid', $run['validation']['ans1']['status'], $code);
            $this->assertSame('', $run['notes']['prt1'], $code);
        }
    }

    /**
     * #137: without any input mode, what the editor sends for a row or sub-row it cannot write yet
     * is invalid in STACK as well - a plain textarea line and an equiv sub-row; the line left out
     * or emptied (what build 2026121701 sent) is valid and graded, the counter-example.
     *
     * @return void
     */
    public function test_held_latex_in_normal_paths_137(): void {
        $tails = [
            'matrix_cell_empty' => '\begin{pmatrix}1&\\\\2&3\end{pmatrix}',
            'integral_variable_missing' => '\int x',
            'derivative_operand_missing' => '\frac{d}{dx}',
        ];
        $textarea = 'stack_textarea_137.xml';
        $run = $this->both($textarea, ['ans1' => "x=1\ny=2"]);
        $this->assertSame('valid', $run['validation']['ans1']['status']);
        $this->assertEqualsWithDelta(1.0, $run['fraction'], 1e-9);
        // Build 2026121701: "x=1" and an empty line - valid, graded wrong.
        $run = $this->both($textarea, ['ans1' => "x=1\n"]);
        $this->assertNotSame('invalid', $run['validation']['ans1']['status']);
        foreach ($tails as $code => $tail) {
            $run = $this->both($textarea, ['ans1' => "x=1\ny=" . $tail]);
            $this->assertSame('invalid', $run['validation']['ans1']['status'], $code);
            $this->assertSame('', $run['notes']['prt1'], $code);
            $this->assertEmpty($run['fraction'], $code);
        }

        $equiv = 'stack_equiv_lgs_127.xml';
        $chain = "(x+y=3)nounand(x-y=1)\n(2*x=4)nounand(x-y=1)\n(x=2)nounand(y=1)";
        $run = $this->both($equiv, ['ans1' => $chain]);
        $this->assertNotSame('invalid', $run['validation']['ans1']['status']);
        $this->assertEqualsWithDelta(1.0, $run['fraction'], 1e-9);
        foreach ($tails as $code => $tail) {
            $held = "(x+y=3)nounand(x-y=1)\n(2*x=4)nounand(x-y=" . $tail . ")\n(x=2)nounand(y=1)";
            $run = $this->both($equiv, ['ans1' => $held]);
            $this->assertSame('invalid', $run['validation']['ans1']['status'], $code);
            $this->assertSame('', $run['notes']['prt1'], $code);
            $this->assertEmpty($run['fraction'], $code);
        }
    }

    /**
     * #150: a start of a calculation with CAS text (`s = {#a1#}*4 - 2 =`, `w = {#p2#} - {#p1#} =`).
     * The field shows STACK's rendering for the attempt; the template the editor gets is that
     * rendering, read from the page's own question usage - not the stored hint, which the field
     * never shows. Without a usage (preview) the mode is not applied; a hint without CAS text
     * needs no usage at all.
     *
     * @return void
     */
    public function test_chain_template_with_castext_150(): void {
        global $DB;
        $id = $this->questionids['stack_chain_150.xml'];
        $plain = $this->questionids['stack_chain_136.xml'];
        $rendered = ['ans1' => 's = 3*4 - 2 =', 'ans2' => 'w = matrix([4],[2]) - matrix([2],[1]) ='];

        // The author can choose the mode: the stored hint is a start, with its CAS text.
        $contracts = stack_inputs::get_input_contracts([$id]);
        $this->assertSame('w = {#p2#} - {#p1#} =', $contracts[$id]['ans2']['template']);
        $this->assertTrue(stack_inputs::has_castext('w = {#p2#} - {#p1#} ='));
        $this->assertTrue(stack_inputs::has_castext('z = {@kz_s(kf*vv, ww)@} ='));
        $this->assertFalse(stack_inputs::has_castext('w = matrix([4],[2]) - matrix([2],[1]) ='));

        // What the field shows: STACK's rendering of the hint, as its value.
        foreach ($rendered as $name => $hint) {
            $this->assertStringContainsString('value="' . s($hint) . '"', $this->rendered('stack_chain_150.xml', $name), $name);
        }

        // An attempt: its usage, saved as the quiz saves it.
        $q = \question_bank::load_question($id);
        $this->start_attempt_at_question($q, 'deferredfeedback', 1);
        \question_engine::save_questions_usage_by_activity($this->quba);
        $usage = (int) $this->quba->get_id();
        $configs = [1 => ['_inputModes' => ['ans1' => 'chain', 'ans2' => 'chain']]];

        $this->assertSame([1 => [
            'ans1' => ['mode' => 'chain', 'template' => $rendered['ans1']],
            'ans2' => ['mode' => 'chain', 'template' => $rendered['ans2']],
        ]], output\editor_injector::build_slot_input_modes($configs, [1 => $id], $usage));
        // No usage (a preview), or one without that slot: not applied.
        $this->assertSame([], output\editor_injector::build_slot_input_modes($configs, [1 => $id]));
        $this->assertSame([], output\editor_injector::build_slot_input_modes([2 => $configs[1]], [2 => $id], $usage));
        // A usage that does not exist (any more): not applied, quietly (a lookup, no defect).
        $this->assertSame([], output\editor_injector::build_slot_input_modes($configs, [1 => $id], $usage + 1000));
        $this->assertDebuggingNotCalled();
        // A usage whose slot shows another question (a swapped-in version): not applied.
        $other = \question_engine::make_questions_usage_by_activity('core_question_preview', \context_system::instance());
        $other->set_preferred_behaviour('deferredfeedback');
        $other->add_question(\question_bank::load_question($plain));
        $other->start_all_questions();
        \question_engine::save_questions_usage_by_activity($other);
        $this->assertSame([], output\editor_injector::build_slot_input_modes($configs, [1 => $id], (int) $other->get_id()));
        // Without CAS text the stored hint is the template, and no usage is read.
        $before = $DB->perf_get_reads();
        $this->assertSame([1 => [
            'ans1' => ['mode' => 'chain', 'template' => 's = 3*4 - 2 ='],
            'ans2' => ['mode' => 'chain', 'template' => 'w = matrix([4],[2]) - matrix([2],[1]) ='],
        ]], output\editor_injector::build_slot_input_modes($configs, [1 => $plain], $usage));
        $this->assertSame(1, $DB->perf_get_reads() - $before, 'one read: the contracts');

        // What the editor then sends is graded as for the plain start (#136): the result after
        // the rendered start, "first = result"; the whole chain is what STACK refuses.
        $run = $this->both('stack_chain_150.xml', ['ans1' => 's = 10', 'ans2' => 'w = matrix([2],[1])']);
        $this->assertEquals(1, $run['fraction']);
        $chain = 'w=matrix([4],[2])-matrix([2],[1])=matrix([2],[1])';
        $run = $this->both('stack_chain_150.xml', ['ans1' => 's = 10', 'ans2' => $chain]);
        $this->assertSame('invalid', $run['validation']['ans2']['status']);
    }
}
