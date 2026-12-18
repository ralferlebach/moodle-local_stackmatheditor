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
 * #127 D02 with the real STACK and Maxima: an LGS in a textarea is a list of equations.
 *
 * The question is tests/fixtures/stack_lgs_127.xml: the input configuration of LGS-01 a)
 * (textarea, strict syntax, insertstars 1, answer type not checked, no word lists or options)
 * and its grading library LIB_LGS (xnorm, lgs_tomat, rs_eq, col1_p, zsf_p) verbatim. Each case
 * goes through the question engine with the editor on and off: STACK's validation (status and
 * validated expression), the stored step, the answer notes of both PRTs and the fraction.
 *
 * - What the editor writes from build 2026121500 on (one row per equation) is a list of
 *   equations; lgs_tomat reads it, in x_1 and in x1 notation.
 * - What the editor wrote up to build 2026121400 for a "system" in a textarea, one line
 *   "(e1) nounand (e2) nounand (e3)": with the implied products students type, insertstars 1
 *   refuses it with "Illegal spaces" - the spaces of the editor's join. Without the spaces it is
 *   valid, but one list element holding a conjunction, which lgs_tomat refuses (prt-form).
 * - A conjunction the student writes ("and") is that one element as well - STACK's meaning, kept.
 * - The matrix alternative and the step that is not yet in echelon form keep their grades; an
 *   unfinished line is invalid and not graded; the step stores the raw lines.
 * - The space message: STACK reports "spaces" for a space inside an expression (2 x_2), with the
 *   same input settings; the editor writes a space only where the student typed one (#64).
 *
 * Without a configured CAS the test skips, unless SME_REQUIRE_CAS=1.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @coversNothing
 */
final class lgs_textarea_127_cas_test extends \qtype_stack_walkthrough_test_base {
    /** @var int Question id of the imported fixture. */
    private int $questionid = 0;

    /**
     * Connect the CAS, with STACK's result cache in the test database, and import the fixture.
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
        $this->questionid = $this->import_fixture();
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
     * Import tests/fixtures/stack_lgs_127.xml as STACK imports a question file.
     *
     * @return int Question id.
     */
    private function import_fixture(): int {
        global $DB;
        $course = $this->getDataGenerator()->create_course();
        $category = $this->getDataGenerator()->get_plugin_generator('core_question')->create_question_category();
        $format = new \qformat_xml();
        $format->setCategory($category);
        $format->setContexts([\context::instance_by_id($category->contextid)]);
        $format->setCourse($course);
        $format->setFilename(__DIR__ . '/../fixtures/stack_lgs_127.xml');
        $format->setMatchgrades('nearest');
        $format->setStoponerror(true);
        ob_start();
        $ok = $format->importpreprocess() && $format->importprocess() && $format->importpostprocess();
        ob_end_clean();
        $this->assertTrue($ok && !empty($format->questionids), 'the LGS fixture imports');
        $questionid = (int) reset($format->questionids);
        $this->assertEquals(0, (int) $DB->get_field('qtype_stack_options', 'isbroken', ['questionid' => $questionid]));
        return $questionid;
    }

    /**
     * One response through the question engine.
     *
     * @param array $response ans1/ans2 raw values as posted.
     * @param bool $editor Editor switched on for the site.
     * @return array Validation per input, stored step, answer notes, fraction.
     */
    private function run_response(array $response, bool $editor): array {
        set_config('enabled', $editor ? 1 : 0, 'local_stackmatheditor');
        $q = \question_bank::load_question($this->questionid);
        $this->start_attempt_at_question($q, 'deferredfeedback', 1);
        $this->process_submission($response);
        $qa = $this->quba->get_question_attempt($this->slot);
        $question = $qa->get_question();
        $validation = [];
        foreach (array_keys($response) as $name) {
            $state = $question->get_input_state($name, $response);
            $validation[$name] = [
                'status' => (string) $state->status,
                'cas' => (string) $state->contentsmodified,
                'note' => (string) $state->note,
            ];
        }
        $stored = $qa->get_last_qt_data();
        $this->finish();
        $qa = $this->quba->get_question_attempt($this->slot);
        $notes = [];
        foreach (['prt1', 'prt2'] as $prt) {
            $result = $question->get_prt_result($prt, $response, true);
            $notes[$prt] = $result->is_evaluated() ? implode(' | ', $result->get_answernotes()) : '';
        }
        return ['validation' => $validation, 'stored' => $stored, 'notes' => $notes, 'fraction' => $qa->get_fraction()];
    }

    /**
     * Both runs (editor on and off) and the check that they agree.
     *
     * @param array $response Raw values.
     * @return array The run with the editor on.
     */
    private function both(array $response): array {
        $on = $this->run_response($response, true);
        $off = $this->run_response($response, false);
        $this->assertEquals($off, $on, 'the editor adds nothing on the server: ' . json_encode($response));
        foreach ($response as $name => $value) {
            $this->assertSame($value, $on['stored'][$name] ?? null, "the step stores the raw lines of $name");
        }
        return $on;
    }

    /**
     * The serialisation from build 2026121500 on, the old one, the native spellings and the
     * alternatives, graded by the original LGS functions.
     *
     * @return void
     */
    public function test_lgs_lines_are_a_list_of_equations(): void {
        // What the editor writes now: one equation per row (implicit products as typed, STACK
        // inserts the stars with insertstars 1).
        $sme = "x_1+2x_2-x_3=1\nx_2+3x_3+x_4=2\n3x_2+3x_3+2x_4=3";
        $zsf = "x_1+2x_2-x_3=1\nx_2+3x_3+x_4=2\n-6x_3-x_4=-3";
        $run = $this->both(['ans1' => $sme, 'ans2' => $zsf]);
        $this->assertSame('valid', $run['validation']['ans1']['status']);
        $this->assertSame('[x_1+2*x_2-x_3 = 1,x_2+3*x_3+x_4 = 2,3*x_2+3*x_3+2*x_4 = 3]', $run['validation']['ans1']['cas']);
        $this->assertStringContainsString('prt1-ok', $run['notes']['prt1']);
        $this->assertStringContainsString('prt2-ok', $run['notes']['prt2']);
        $this->assertEqualsWithDelta(1.0, $run['fraction'], 1e-9);

        // The same in x1 notation (xnorm in the task), typed natively.
        $run = $this->both(['ans1' => str_replace('_', '', $sme), 'ans2' => str_replace('_', '', $zsf)]);
        $this->assertStringContainsString('prt1-ok', $run['notes']['prt1']);
        $this->assertEqualsWithDelta(1.0, $run['fraction'], 1e-9);

        // What the editor wrote up to build 2026121400: one line, the rows joined by a spaced
        // nounand. With the products as typed (2x_2), insertstars 1 refuses it - "Illegal spaces"
        // (note "spaces"), the message of the report. STACK refuses the same text typed natively
        // (the editor-off run). The spaces stem from the join, not from what the student typed.
        $old = '(x_1+2x_2-x_3=1) nounand (x_2+3x_3+x_4=2) nounand (3x_2+3x_3+2x_4=3)';
        $run = $this->both(['ans1' => $old, 'ans2' => $zsf]);
        $this->assertSame('invalid', $run['validation']['ans1']['status']);
        $this->assertStringContainsString('spaces', $run['validation']['ans1']['note']);
        $this->assertSame('', $run['notes']['prt1']);

        // Without the spaces STACK reads it - and it is still one list element holding a
        // conjunction, which lgs_tomat refuses: the structure was wrong as well.
        $joined = '(x_1+2x_2-x_3=1)nounand(x_2+3x_3+x_4=2)nounand(3x_2+3x_3+2x_4=3)';
        $run = $this->both(['ans1' => $joined, 'ans2' => $zsf]);
        $this->assertSame('valid', $run['validation']['ans1']['status']);
        $this->assertStringStartsWith('[(x_1+2*x_2-x_3 = 1) nounand', $run['validation']['ans1']['cas']);
        $this->assertStringContainsString('prt1-form', $run['notes']['prt1']);
        $this->assertStringNotContainsString('prt1-ok', $run['notes']['prt1']);

        // A conjunction the student writes is that one element, as STACK reads it (products
        // written out: with implied ones STACK's space rule applies to a typed "and" as well).
        $and = 'x_1+2*x_2-x_3=1 and x_2+3*x_3+x_4=2 and 3*x_2+3*x_3+2*x_4=3';
        $run = $this->both(['ans1' => $and, 'ans2' => $zsf]);
        $this->assertSame('valid', $run['validation']['ans1']['status']);
        $this->assertStringContainsString('nounand', $run['validation']['ans1']['cas']);
        $this->assertStringContainsString('prt1-form', $run['notes']['prt1']);

        // The matrix alternative is unchanged, and a step that is not yet echelon form stays one.
        $run = $this->both(['ans1' => 'matrix([1,2,-1,0,1],[0,1,3,1,2],[0,3,3,2,3])', 'ans2' => $sme]);
        $this->assertStringContainsString('prt1-ok', $run['notes']['prt1']);
        $this->assertStringContainsString('prt2-notfinal', $run['notes']['prt2']);
    }

    /**
     * Unfinished, empty and spaced lines: STACK's verdict with the LGS input settings.
     *
     * @return void
     */
    public function test_unfinished_empty_and_spaced_lines(): void {
        $zsf = "x_1+2x_2-x_3=1\nx_2+3x_3+x_4=2\n-6x_3-x_4=-3";
        // An unfinished row: invalid, not graded, stored as typed; no "=0" appears anywhere.
        $run = $this->both(['ans1' => "x_1+2x_2-x_3=1\nx_2+", 'ans2' => $zsf]);
        $this->assertSame('invalid', $run['validation']['ans1']['status']);
        $this->assertStringContainsString('finalChar', $run['validation']['ans1']['note']);
        $this->assertSame('', $run['notes']['prt1']);

        // An empty middle row is no list element.
        $run = $this->both(['ans1' => "x_1+2x_2-x_3=1\n\nx_2+3x_3+x_4=2\n3x_2+3x_3+2x_4=3", 'ans2' => $zsf]);
        $this->assertSame('[x_1+2*x_2-x_3 = 1,x_2+3*x_3+x_4 = 2,3*x_2+3*x_3+2*x_4 = 3]', $run['validation']['ans1']['cas']);
        $this->assertStringContainsString('prt1-ok', $run['notes']['prt1']);

        // The space message belongs to a space in an expression, the same with and without the
        // editor; a line join is not one.
        $run = $this->both(['ans1' => "x_1+2 x_2-x_3=1\nx_2+3x_3+x_4=2\n3x_2+3x_3+2x_4=3", 'ans2' => $zsf]);
        $this->assertSame('invalid', $run['validation']['ans1']['status']);
        $this->assertStringContainsString('spaces', $run['validation']['ans1']['note']);
    }
}
