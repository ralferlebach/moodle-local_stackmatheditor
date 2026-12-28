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
 * Only the PHPUnit process is measured: the script PHP runs is named phpunit (vendor/bin/phpunit).
 * Any other process that loads the file with the same environment does nothing - in CI the file is
 * in PHP's configuration, so moodle-plugin-ci, which starts PHPUnit as a child process and ends
 * after it, loads it too; it used to write its own data, without the plugin's files, over the
 * child's (Dev CI 49796200257: all 30 files "not run"). The data names the process it measured,
 * and an existing file is never replaced: a second PHPUnit process with the same target ends with
 * exit status 1 instead.
 *
 * With SME_COVERAGE_CLI=<directory> instead (#178) the plugin's own command line scripts are measured
 * as the processes they are: a script of cli/ that PHP was started with writes one file per
 * process into that directory, <script>-<pid>.json. Any other script does nothing.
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
    $script = (string) ($_SERVER['SCRIPT_FILENAME'] ?? '');
    $plugin = dirname(__DIR__);
    $directory = (string) getenv('SME_COVERAGE_CLI');
    if ($directory !== '' && strpos((string) realpath($script), $plugin . '/cli/') === 0) {
        $script = (string) realpath($script);
        $out = $directory . '/' . basename($script, '.php') . '-' . getmypid() . '.json';
    } else {
        $out = (string) getenv('SME_COVERAGE_RAW');
        // The PHPUnit process only (#132 D01); a wrapper or a child process of another tool is left alone.
        if ($out === '' || basename($script) !== 'phpunit') {
            return;
        }
    }
    if (!function_exists('xdebug_info') || !in_array('coverage', (array) xdebug_info('mode'), true)) {
        fwrite(STDERR, "coverage_collect: data is asked for, but Xdebug is not loaded in coverage mode.\n");
        exit(2);
    }
    xdebug_set_filter(XDEBUG_FILTER_CODE_COVERAGE, XDEBUG_PATH_INCLUDE, [$plugin . DIRECTORY_SEPARATOR]);
    xdebug_start_code_coverage(XDEBUG_CC_UNUSED | XDEBUG_CC_DEAD_CODE | XDEBUG_CC_BRANCH_CHECK);
    register_shutdown_function(function () use ($out, $plugin, $script) {
        $data = xdebug_get_code_coverage();
        xdebug_stop_code_coverage(false);
        $files = [];
        foreach ($data as $file => $entry) {
            // The plugin's files only, whatever else Xdebug reports.
            if (strpos($file, $plugin . DIRECTORY_SEPARATOR) !== 0) {
                continue;
            }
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
            'process' => [
                'script' => $script,
                'pid' => getmypid(),
                'phpunit' => class_exists('PHPUnit\\Runner\\Version', false) ? \PHPUnit\Runner\Version::id() : null,
            ],
            'files' => $files,
        ];
        // Never over another process's data: 'x' creates the file or fails.
        $handle = @fopen($out, 'x');
        if ($handle === false) {
            fwrite(STDERR, "coverage_collect: $out exists or cannot be created; this process's data is not written\n");
            exit(1);
        }
        fwrite($handle, json_encode($raw));
        fclose($handle);
    });
})();
