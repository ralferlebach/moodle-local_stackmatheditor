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

/**
 * PHP coverage collector with branch data (#132 AK02): Xdebug, started before PHPUnit.
 *
 * Loaded as auto_prepend_file into the PHPUnit process:
 *
 *   SME_COVERAGE_RAW=/tmp/raw.json XDEBUG_MODE=coverage php -d zend_extension=xdebug \
 *     -d auto_prepend_file=local/stackmatheditor/tools/coverage_collect.php vendor/bin/phpunit ...
 *
 * It measures only this plugin's directory (Xdebug's own path filter), with Xdebug's line and
 * branch check (XDEBUG_CC_UNUSED | XDEBUG_CC_DEAD_CODE | XDEBUG_CC_BRANCH_CHECK), over the whole
 * run, and writes Xdebug's data once, when the process ends: per file the lines (1 run, -1 not
 * run, -2 dead) and per function the branches (Xdebug's basic blocks with their hit flag and
 * exits). Paths are left out (their number grows exponentially with the branches of a function;
 * PHPUnit's --path-coverage ran out of memory on this plugin). Nothing is kept per test.
 * tools/coverage_report.php turns the data into the report, the figures and the checks.
 *
 * Without SME_COVERAGE_RAW, or without Xdebug in coverage mode, the file does nothing: the
 * PHPUnit run is the same as without it.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// Development tool (#132), loaded before Moodle by PHP itself; a MOODLE_INTERNAL check would end
// every PHPUnit run that uses it.
// phpcs:disable moodle.Files.MoodleInternal.MoodleInternalGlobalState
// phpcs:disable moodle.Files.RequireLogin.Missing

// Command line only (#110); a web request learns nothing.
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit(1);
}

(function () {
    $out = getenv('SME_COVERAGE_RAW');
    if ($out === false || $out === '') {
        return;
    }
    if (!function_exists('xdebug_info') || !in_array('coverage', (array) xdebug_info('mode'), true)) {
        fwrite(STDERR, "coverage_collect: SME_COVERAGE_RAW is set, but Xdebug is not loaded in coverage mode.\n");
        exit(2);
    }
    $plugin = dirname(__DIR__);
    xdebug_set_filter(XDEBUG_FILTER_CODE_COVERAGE, XDEBUG_PATH_INCLUDE, [$plugin . DIRECTORY_SEPARATOR]);
    xdebug_start_code_coverage(XDEBUG_CC_UNUSED | XDEBUG_CC_DEAD_CODE | XDEBUG_CC_BRANCH_CHECK);
    register_shutdown_function(function () use ($out, $plugin) {
        $data = xdebug_get_code_coverage();
        xdebug_stop_code_coverage(false);
        $files = [];
        foreach ($data as $file => $entry) {
            $functions = [];
            foreach ($entry['functions'] ?? [] as $name => $function) {
                $branches = [];
                foreach ($function['branches'] as $id => $branch) {
                    $branches[$id] = [
                        'line_start' => $branch['line_start'],
                        'line_end' => $branch['line_end'],
                        'hit' => $branch['hit'],
                        'out' => $branch['out'],
                        'out_hit' => $branch['out_hit'],
                    ];
                }
                $functions[$name] = $branches;
            }
            $files[$file] = ['lines' => $entry['lines'], 'functions' => $functions];
        }
        $raw = [
            'tool' => 'xdebug ' . phpversion('xdebug'),
            'php' => PHP_VERSION,
            'plugin' => $plugin,
            'written' => gmdate('c'),
            'files' => $files,
        ];
        if (file_put_contents($out, json_encode($raw)) === false) {
            fwrite(STDERR, "coverage_collect: could not write $out\n");
        }
    });
})();
