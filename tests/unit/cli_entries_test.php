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

/**
 * Tests of the plugin's two command line scripts, run as they are (#132).
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_stackmatheditor;

defined('MOODLE_INTERNAL') || die();

/**
 * The two command line scripts themselves (#132, re-audit 2026121800): run as they are, inside the
 * PHPUnit process, with real options and rows, and what they print.
 *
 * Each test includes the shipped script: its option handling, the call of data_maintenance and its
 * output run with the test's database. Two things differ from a shell, and nothing else: PHPUnit is
 * a command line script itself, so the script finds the constant CLI_SCRIPT already defined
 * (that one warning, and only it, is ignored while the script runs), and the lines the script
 * writes to STDOUT are read through a stream filter instead of a terminal. An unknown option ends
 * the process (Moodle's cli_error, exit status 2) and is checked where a process may end: the CI step
 * "CLI scripts on a clean installation" (.github/workflows/moodle-plugin-ci-dev.yml) runs both
 * scripts as real processes - exit status, help, unknown option, dry run and repair.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\data_maintenance::repair_report
 * @covers     \local_stackmatheditor\data_maintenance::legacy_diagnosis
 */
final class cli_entries_test extends \advanced_testcase {
    /**
     * A row of the configuration table.
     *
     * @param int $cmid Course module.
     * @param int $qbeid Entry, config_manager::QUIZ_DEFAULT for the quiz default.
     * @param int $userid Author.
     * @return int Row id.
     */
    private function row(int $cmid, int $qbeid, int $userid): int {
        global $DB;
        return (int) $DB->insert_record(config_manager::TABLE, (object) [
            'cmid' => $cmid,
            'questionbankentryid' => $qbeid,
            'allowed_elements' => '{"basic_operators":true}',
            'usermodified' => $userid,
            'timecreated' => time(),
            'timemodified' => time(),
        ]);
    }

    /**
     * A live quiz's row and two rows of a course module that is gone.
     *
     * @return array [live row id, orphan ids]
     */
    private function rows(): array {
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);
        $live = $this->row((int) $quiz->cmid, config_manager::QUIZ_DEFAULT, 2);
        return [$live, [$this->row(999990, config_manager::QUIZ_DEFAULT, 5), $this->row(999990, 12, 6)]];
    }

    /**
     * The table, row by row.
     *
     * @return array Rows by id.
     */
    private function snapshot(): array {
        global $DB;
        return array_map(fn($r) => (array) $r, $DB->get_records(config_manager::TABLE, null, 'id'));
    }

    /**
     * Run a shipped script of cli/ with the given arguments and return what it wrote to STDOUT.
     *
     * @param string $script File name in cli/.
     * @param string[] $args Command line arguments.
     * @return string The script's output.
     */
    private function run_script(string $script, array $args): string {
        global $CFG, $DB;
        $argv = $_SERVER['argv'] ?? null;
        $_SERVER['argv'] = array_merge([$script], $args);
        $previous = set_error_handler(function (int $errno, string $errstr, string $file = '', int $line = 0) use (&$previous) {
            // PHPUnit has defined CLI_SCRIPT already: that warning of the script is the only one ignored.
            if ($errno === E_WARNING && $errstr === 'Constant CLI_SCRIPT already defined') {
                return true;
            }
            return $previous ? $previous($errno, $errstr, $file, $line) : false;
        });
        if (!in_array('sme_cli_capture', stream_get_filters(), true)) {
            stream_filter_register('sme_cli_capture', cli_entries_capture::class);
        }
        cli_entries_capture::$text = '';
        $filter = stream_filter_append(STDOUT, 'sme_cli_capture', STREAM_FILTER_WRITE);
        try {
            // The variables the script uses ($CFG, $DB) are this method's globals, as at file level.
            include($CFG->dirroot . '/local/stackmatheditor/cli/' . $script);
        } finally {
            stream_filter_remove($filter);
            restore_error_handler();
            $_SERVER['argv'] = $argv;
        }
        return cli_entries_capture::$text;
    }

    /**
     * diagnose_legacy_config.php: the report of the table, read-only.
     *
     * @return void
     */
    public function test_diagnose_prints_the_report_and_changes_nothing(): void {
        $this->rows();
        $before = $this->snapshot();
        $out = $this->run_script('diagnose_legacy_config.php', []);
        $this->assertStringContainsString('Configuration records: 3', $out);
        $this->assertStringContainsString('Schema: current', $out);
        $this->assertStringContainsString('Scopes with more than one row: none', $out);
        $this->assertSame(implode(PHP_EOL, data_maintenance::legacy_diagnosis()) . PHP_EOL, $out);
        $this->assertSame($before, $this->snapshot());
    }

    /**
     * repair_config.php without options: a dry run of both repairs - it lists the orphans and
     * deletes nothing (write protection without --execute).
     *
     * @return void
     */
    public function test_repair_without_execute_is_a_dry_run(): void {
        [, $orphans] = $this->rows();
        $before = $this->snapshot();
        $out = $this->run_script('repair_config.php', []);
        $this->assertSame(implode(PHP_EOL, [
            'Orphaned rows (module context gone): 2',
            sprintf('  id=%d cmid=999990 qbeid=default usermodified=5', $orphans[0]),
            sprintf('  id=%d cmid=999990 qbeid=12 usermodified=6', $orphans[1]),
            'Scopes with duplicate rows: 0',
            'Dry run - nothing changed. Run again with --execute to repair.',
        ]) . PHP_EOL, $out);
        $this->assertSame($before, $this->snapshot());
        // The same with --orphans alone: still nothing written.
        $this->assertStringContainsString('Dry run - nothing changed.', $this->run_script('repair_config.php', ['--orphans']));
        $this->assertSame($before, $this->snapshot());
    }

    /**
     * repair_config.php --orphans --execute: exactly the orphans are deleted, the live row stays.
     *
     * @return void
     */
    public function test_repair_execute_deletes_the_orphans_only(): void {
        global $DB;
        [$live] = $this->rows();
        $out = $this->run_script('repair_config.php', ['--orphans', '--execute']);
        $this->assertStringStartsWith('Orphaned rows (module context gone): 2' . PHP_EOL, $out);
        $this->assertStringEndsWith('  deleted: 2' . PHP_EOL, $out);
        $this->assertStringNotContainsString('Dry run', $out);
        $this->assertSame([$live], array_map('intval', $DB->get_fieldset_select(config_manager::TABLE, 'id', '1 = 1')));
        // Again: nothing left to do.
        $this->assertSame(
            'Orphaned rows (module context gone): 0' . PHP_EOL,
            $this->run_script('repair_config.php', ['--orphans', '--execute'])
        );
    }

    /**
     * repair_config.php --help (and -h): the options, nothing else, nothing changed.
     *
     * @return void
     */
    public function test_repair_help_changes_nothing(): void {
        $this->rows();
        $before = $this->snapshot();
        foreach (['--help', '-h'] as $option) {
            $out = $this->run_script('repair_config.php', [$option, '--execute']);
            $this->assertStringStartsWith('Repair historical rows of local_stackmatheditor.', $out, $option);
            foreach (['--orphans', '--duplicates', '--execute', '-h, --help'] as $listed) {
                $this->assertStringContainsString($listed, $out, $option);
            }
            $this->assertStringNotContainsString('Orphaned rows', $out, $option);
            $this->assertSame($before, $this->snapshot(), $option);
        }
    }
}

/**
 * A write filter for STDOUT that keeps what passes and lets nothing through (cli_entries_test).
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class cli_entries_capture extends \php_user_filter {
    /** @var string What was written since the last reset. */
    public static string $text = '';

    /**
     * Keep the buckets' data; pass nothing on.
     *
     * @param resource $in Incoming bucket brigade.
     * @param resource $out Outgoing bucket brigade.
     * @param int $consumed Bytes consumed.
     * @param bool $closing Whether the stream is closing.
     * @return int PSFS_PASS_ON.
     */
    public function filter($in, $out, &$consumed, bool $closing): int {
        while ($bucket = stream_bucket_make_writeable($in)) {
            self::$text .= $bucket->data;
            $consumed += $bucket->datalen;
        }
        return PSFS_PASS_ON;
    }
}
