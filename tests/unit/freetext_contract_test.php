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
 * The AsciiMath subset of free-text formula regions reaches STACK with its meaning (#107).
 *
 * tests/fixtures/freetext_contracts.json lists the region texts the codec writes
 * (tests/jest/freetext_codec_107.test.js proves the codec side). A STACK extractor (lastexpr,
 * regexmatch, ...) hands such a text to an algebraic input; this test does what that input does
 * with it - STACK's student-input parser with "insert stars for implied multiplication and
 * spaces", as STACK's free-text documentation recommends for extraction targets - and lets
 * Maxima evaluate it next to the fixture's Maxima expression: both must give the same value.
 *
 * Without a configured CAS the CAS part skips, unless SME_REQUIRE_CAS=1.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @coversNothing
 */
final class freetext_contract_test extends \advanced_testcase {
    /** STACK's "insert stars for implied multiplication and for spaces". */
    private const INSERT_STARS = 4;

    /**
     * Load the STACK classes this test talks to.
     *
     * @return void
     */
    protected function setUp(): void {
        global $CFG;

        parent::setUp();
        $stack = $CFG->dirroot . '/question/type/stack';
        require_once($stack . '/stack/input/factory.class.php');
        require_once($stack . '/stack/options.class.php');
        require_once($stack . '/stack/cas/cassecurity.class.php');
        require_once($stack . '/stack/cas/ast.container.class.php');
        require_once($stack . '/stack/cas/cassession2.class.php');
        require_once($stack . '/tests/fixtures/test_maxima_configuration.php');
    }

    /**
     * The fixture.
     *
     * @return array<mixed> Decoded fixture.
     */
    private function fixture(): array {
        $data = json_decode(file_get_contents(__DIR__ . '/../fixtures/freetext_contracts.json'), true);
        $this->assertIsArray($data, 'tests/fixtures/freetext_contracts.json is not valid JSON');
        return $data;
    }

    /**
     * Parse a region text as an extraction target (algebraic input) parses it.
     *
     * @param string $text AsciiMath region text.
     * @return array<mixed> [bool valid, string errors, \stack_ast_container|null parsed]
     */
    private function parse(string $text): array {
        $input = \stack_input_factory::make('algebraic', 'ans1', 'x', new \stack_options(), [
            'insertStars' => self::INSERT_STARS,
            'sameType' => false,
            'lowestTerms' => false,
            // Decimals are the question's choice; the subset writes them as typed (0.5x).
            'forbidFloats' => false,
        ]);
        $options = new \stack_options();
        $options->set_option('simplify', false);
        $method = new \ReflectionMethod($input, 'validate_contents');
        [$valid, $errors, , , $caslines] = $method->invoke($input, [$text], new \stack_cas_security(), $options);
        return [(bool) $valid, trim(strip_tags(implode(' ', array_filter($errors)))), $caslines[0] ?? null];
    }

    /**
     * The fixture's shape.
     *
     * @return void
     */
    public function test_the_fixture_is_well_formed(): void {
        $data = $this->fixture();
        $this->assertSame('freetext-asciimath-1', $data['contract']);
        $this->assertGreaterThanOrEqual(30, count($data['cases']));
        $seen = [];
        foreach ($data['cases'] as $case) {
            foreach (['ascii', 'latex', 'maxima'] as $key) {
                $this->assertArrayHasKey($key, $case);
                $this->assertNotSame('', $case[$key]);
            }
            $this->assertArrayNotHasKey($case['ascii'], $seen, "'{$case['ascii']}' twice");
            $seen[$case['ascii']] = true;
            // A region text never holds its own delimiter, the backtick.
            $this->assertStringNotContainsString(chr(96), $case['ascii']);
        }
    }

    /**
     * STACK's parser reads every region text as an algebraic answer. No CAS needed.
     *
     * @return void
     */
    public function test_the_parser_accepts_every_region_text(): void {
        $failures = [];
        foreach ($this->fixture()['cases'] as $case) {
            [$valid, $errors] = $this->parse($case['ascii']);
            if (!$valid) {
                $failures[] = "'{$case['ascii']}': $errors";
            }
        }
        $this->assertSame([], $failures, implode("\n", $failures));
    }

    /**
     * Maxima gives every region text the value of the fixture's expression.
     *
     * @return void
     */
    public function test_the_cas_reads_every_region_text_with_its_meaning(): void {
        $configured = defined('QTYPE_STACK_TEST_CONFIG_PLATFORM') && QTYPE_STACK_TEST_CONFIG_PLATFORM !== 'none';
        if (!$configured || !\qtype_stack_test_config::is_test_config_available()) {
            if (getenv('SME_REQUIRE_CAS') === '1') {
                $this->fail('SME_REQUIRE_CAS=1, but no STACK CAS is configured for PHPUnit.');
            }
            $this->markTestSkipped('No STACK CAS configured for PHPUnit; the parser part has run.');
        }
        $this->resetAfterTest();
        \stack_utils::clear_config_cache();
        \qtype_stack_test_config::setup_test_maxima_connection();
        // STACK's connection helper keeps the settings of the first CAS call for the whole PHP process;
        // an earlier test that started an attempt has loaded the ones without a CAS for tests.
        \stack_utils::clear_config_cache();
        self::reset_stack_connection_settings();

        $statements = [];
        $checks = [];
        foreach ($this->fixture()['cases'] as $i => $case) {
            [$valid, $errors, $parsed] = $this->parse($case['ascii']);
            $this->assertTrue($valid, "'{$case['ascii']}': $errors");
            $student = \stack_ast_container::make_from_teacher_source(
                'ftstudent' . $i . ':' . $parsed->get_inputform(true, 0),
                'free-text contract',
                new \stack_cas_security()
            );
            $expected = \stack_ast_container::make_from_teacher_source(
                'ftexpected' . $i . ':' . $case['maxima'],
                'free-text contract',
                new \stack_cas_security()
            );
            $statements[] = $student;
            $statements[] = $expected;
            $checks[] = [$case, $student, $expected];
        }
        $session = new \stack_cas_session2($statements, new \stack_options());
        $this->assertTrue($session->get_valid(), $session->get_errors());
        $session->instantiate();

        $failures = [];
        foreach ($checks as [$case, $student, $expected]) {
            if (!$student->is_correctly_evaluated() || !$expected->is_correctly_evaluated()) {
                $failures[] = "'{$case['ascii']}': " . $student->get_errors() . ' ' . $expected->get_errors();
                continue;
            }
            $a = str_replace(' ', '', $student->get_value());
            $b = str_replace(' ', '', $expected->get_value());
            if ($a !== $b) {
                $failures[] = "'{$case['ascii']}' is $a for STACK, the contract says {$case['maxima']} = $b";
            }
        }
        $this->assertSame([], $failures, implode("\n", $failures));
    }

    /**
     * Drop the per-process STACK settings again for the next test.
     *
     * @return void
     */
    protected function tearDown(): void {
        if (class_exists('stack_connection_helper', false)) {
            self::reset_stack_connection_settings();
        }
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
}
