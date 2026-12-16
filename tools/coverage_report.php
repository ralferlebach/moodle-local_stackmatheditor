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
 * PHP coverage report and check of this plugin (#132): scope, lines, branches.
 *
 * Usage:
 *   php tools/coverage_report.php <raw.json> [--clover=<file>] [--json=<file>] [--text=<file>]
 *       [--min-lines=<pct>] [--min-branches=<pct>] [--junit=<file> --allowed-skips=<n>]
 *       [--sha=<commit>]
 *   php tools/coverage_report.php check-upload --flag=<flag> --file=<report> --commit=<file> --sha=<commit>
 *
 * The second form checks a report before the Coveralls upload (see sme_cov_check_upload()).
 *
 * <raw.json> is what tools/coverage_collect.php wrote during one PHPUnit run under Xdebug.
 *
 * Scope: every file tests/coverage.php declares - the folders and files Moodle's PHPUnit
 * configuration measures for this plugin, read from that file, not repeated here. A file of the
 * scope the run never loaded is measured all the same, at zero: the tool compiles a copy that
 * returns before its first statement under Xdebug (no code of it runs) and counts its lines and
 * branches as not covered. It cannot drop out of the figures.
 *
 * Figures, per file and in total, with absolute counters:
 *   - lines: Xdebug's executable lines (1 run, -1 not run; dead code -2 is not counted). For PHP
 *     this is also the statement figure: PHPUnit's Clover report counts statements per line too.
 *   - branches: the arms of every decision - each exit of an Xdebug basic block that has more
 *     than one (if/else, the two sides of && || ?: ??, each case, loop or not) - covered when
 *     the run took that exit. The same notion as Istanbul's branches for JavaScript.
 *   - blocks: Xdebug's basic blocks run (PHPUnit's "Branches" figure), for comparison only.
 *
 * Branches and blocks are those of functions and methods. Xdebug records no branch hits for the
 * top level of a file that was included (its "{main}"): settings.php runs line by line under the
 * admin tree, and Xdebug still reports none of its arms taken. Counting them would put arms into
 * the figure that no test can ever cover, so the top level of a file counts with its lines only.
 * That is why the entry scripts (configure.php, the CLI scripts) only read their input and call a
 * class, whose branches are measured.
 *
 * Checks (exit 1 when one fails, with the reason): lines below --min-lines, branches below
 * --min-branches, more skipped tests in --junit than --allowed-skips. Exit 2 for input that is
 * not a valid run: missing or malformed raw data, a raw file of another plugin directory, a scope
 * file that does not exist, a scope file that cannot be measured.
 *
 * Outputs: --clover writes a Clover report with repository-relative paths (what the coverage
 * service gets), --json the figures per file, --text a table.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// Standalone CI helper, not a file included by Moodle.
// phpcs:disable moodle.Files.MoodleInternal.MoodleInternalGlobalState
// phpcs:disable moodle.Files.RequireLogin.Missing

// Command line only (#110): refused before any argument, path or file is touched.
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit(1);
}

/**
 * End with a message on stderr.
 *
 * @param int $code Exit code.
 * @param string $message Message.
 * @return never
 */
function sme_cov_fail(int $code, string $message) {
    fwrite(STDERR, "coverage_report: $message\n");
    exit($code);
}

/**
 * Check one report before the coverage service gets it (#132 D01), then exit.
 *
 *   php tools/coverage_report.php check-upload --flag=<flag> --file=<report> --commit=<file> --sha=<commit>
 *
 * The flag is one of this plugin's (phpunit-moodle45: the PHP Clover report, jest: the JavaScript
 * LCOV report), the report is of that flag's format with repository-relative paths of the
 * plugin, and it was made on the commit being published: --commit names the file that recorded
 * the commit (the PHP figures' JSON with its "sha", or a text file with the commit), and that
 * commit must be --sha. Exit 0 when all holds, 1 for a wrong flag, format or commit, 2 for a
 * missing or malformed report, commit file or option.
 *
 * @param array $args The arguments after check-upload.
 * @return never
 */
function sme_cov_check_upload(array $args) {
    $formats = ['phpunit-moodle45' => 'clover', 'jest' => 'lcov'];
    $opts = [];
    foreach ($args as $arg) {
        if (!preg_match('/^--(flag|file|commit|sha)=(.*)$/', $arg, $m) || isset($opts[$m[1]])) {
            sme_cov_fail(2, "check-upload: unexpected argument $arg");
        }
        $opts[$m[1]] = $m[2];
    }
    foreach (['flag', 'file', 'commit', 'sha'] as $key) {
        if (!isset($opts[$key]) || $opts[$key] === '') {
            sme_cov_fail(2, "check-upload: --$key is required");
        }
    }
    if (!preg_match('/^[0-9a-f]{40}$/', $opts['sha'])) {
        sme_cov_fail(2, "check-upload: --sha is not a commit: {$opts['sha']}");
    }
    if (!isset($formats[$opts['flag']])) {
        sme_cov_fail(1, "check-upload: {$opts['flag']} is no coverage flag of this plugin (" .
            implode(', ', array_keys($formats)) . ')');
    }
    if (!is_readable($opts['file']) || !is_file($opts['file'])) {
        sme_cov_fail(2, "check-upload: report not readable: {$opts['file']}");
    }
    $content = (string) file_get_contents($opts['file']);
    $format = null;
    $paths = [];
    if (preg_match('/^\s*<\?xml|^\s*<coverage[\s>]/', $content)) {
        $previous = libxml_use_internal_errors(true);
        $xml = simplexml_load_string($content);
        libxml_use_internal_errors($previous);
        if ($xml !== false && $xml->getName() === 'coverage' && isset($xml->project)) {
            $format = 'clover';
            foreach ($xml->xpath('//file') as $file) {
                $paths[] = (string) $file['name'];
            }
        }
    } else if (preg_match_all('/^SF:(.*)$/m', $content, $m) && preg_match('/^end_of_record$/m', $content)) {
        $format = 'lcov';
        $paths = $m[1];
    }
    if ($format === null || !$paths) {
        sme_cov_fail(2, "check-upload: {$opts['file']} is no Clover or LCOV report with files");
    }
    if ($format !== $formats[$opts['flag']]) {
        sme_cov_fail(1, "check-upload: {$opts['file']} is a $format report, flag {$opts['flag']} takes " .
            $formats[$opts['flag']]);
    }
    foreach ($paths as $path) {
        $wanted = $format === 'lcov' ? '~^amd/src/[^/][^\0]*\.js$~' : '~^(?!/)(?!.*\.\./)[^\0]+\.php$~';
        if (!preg_match($wanted, $path)) {
            sme_cov_fail(1, "check-upload: $path is no repository-relative path of the plugin's " .
                ($format === 'lcov' ? 'amd/src' : 'PHP') . ' files');
        }
    }
    if (!is_readable($opts['commit']) || !is_file($opts['commit'])) {
        sme_cov_fail(2, "check-upload: commit file not readable: {$opts['commit']}");
    }
    $recorded = trim((string) file_get_contents($opts['commit']));
    $json = json_decode($recorded, true);
    if (is_array($json)) {
        $recorded = is_string($json['sha'] ?? null) ? $json['sha'] : '';
    }
    if (!preg_match('/^[0-9a-f]{40}$/', $recorded)) {
        sme_cov_fail(2, "check-upload: {$opts['commit']} records no commit");
    }
    if ($recorded !== $opts['sha']) {
        sme_cov_fail(1, "check-upload: the report was made on $recorded, the upload is for {$opts['sha']}");
    }
    echo "check-upload: {$opts['flag']} gets the $format report {$opts['file']} (" . count($paths) .
        " files) of commit {$opts['sha']}\n";
    exit(0);
}

$plugin = dirname(__DIR__);
$args = array_slice($argv, 1);
if (($args[0] ?? null) === 'check-upload') {
    sme_cov_check_upload(array_slice($args, 1));
}
$raw = null;
$opts = [];
foreach ($args as $arg) {
    if (preg_match('/^--([a-z-]+)=(.*)$/', $arg, $m)) {
        $opts[$m[1]] = $m[2];
    } else if ($raw === null) {
        $raw = $arg;
    } else {
        sme_cov_fail(2, "unexpected argument $arg");
    }
}
$known = ['clover', 'json', 'text', 'min-lines', 'min-branches', 'junit', 'allowed-skips', 'sha'];
foreach (array_keys($opts) as $key) {
    if (!in_array($key, $known, true)) {
        sme_cov_fail(2, "unknown option --$key");
    }
}
foreach (['min-lines', 'min-branches', 'allowed-skips'] as $key) {
    if (isset($opts[$key]) && !is_numeric($opts[$key])) {
        sme_cov_fail(2, "--$key must be a number");
    }
}
if ($raw === null) {
    sme_cov_fail(2, 'usage: coverage_report.php <raw.json> [options]');
}
if (!is_readable($raw)) {
    sme_cov_fail(2, "raw data not readable: $raw");
}
$data = json_decode((string) file_get_contents($raw), true);
if (!is_array($data) || !isset($data['files'], $data['plugin'], $data['tool']) || !is_array($data['files'])) {
    sme_cov_fail(2, "not the output of coverage_collect.php: $raw");
}
$measured = rtrim((string) $data['plugin'], '/');
// The run measured the plugin as installed in a Moodle tree (local/stackmatheditor); the files are
// read from this checkout, whose contents the run measured.
if (!preg_match('~/local/stackmatheditor$~', $measured)) {
    sme_cov_fail(2, "the run measured $measured, not local/stackmatheditor");
}
// The data of the PHPUnit process (coverage_collect.php measures no other).
$process = $data['process'] ?? null;
if (!is_array($process) || basename((string) ($process['script'] ?? '')) !== 'phpunit') {
    sme_cov_fail(2, "not the data of a PHPUnit process: $raw");
}

// The scope, as tests/coverage.php declares it for Moodle's PHPUnit configuration.
$scope = sme_cov_scope($plugin);

$files = [];
foreach ($scope as $relative) {
    $absolute = $measured . '/' . $relative;
    if (isset($data['files'][$absolute])) {
        $files[$relative] = sme_cov_count($data['files'][$absolute], false);
        $files[$relative]['run'] = true;
    } else {
        $files[$relative] = sme_cov_count(sme_cov_unrun($plugin . '/' . $relative), true);
        $files[$relative]['run'] = false;
    }
}

// A PHPUnit run of the plugin's tests that ran none of its files measured the wrong process or
// nothing (Dev CI 49796200257); that is no coverage figure, but an error of the measurement.
if (!array_filter($files, fn($f) => $f['run'])) {
    sme_cov_fail(2, "the measured process ran none of the plugin's files ({$process['script']}): no coverage data");
}

$total = ['lines' => [0, 0], 'branches' => [0, 0], 'blocks' => [0, 0]];
foreach ($files as $figures) {
    foreach ($total as $key => $pair) {
        $total[$key] = [$pair[0] + $figures[$key][0], $pair[1] + $figures[$key][1]];
    }
}
$pct = function (array $pair): float {
    // Not rounded up: two decimals, cut.
    return $pair[1] === 0 ? 100.0 : floor($pair[0] / $pair[1] * 10000) / 100;
};

$rows = [];
$rows[] = sprintf('%-58s %16s %16s %16s %s', 'File', 'Lines', 'Branches', 'Blocks', 'Run');
foreach ($files as $relative => $f) {
    $rows[] = sprintf(
        '%-58s %7s%% %7s %7s%% %7s %7s%% %7s %s',
        $relative,
        number_format($pct($f['lines']), 2),
        $f['lines'][0] . '/' . $f['lines'][1],
        number_format($pct($f['branches']), 2),
        $f['branches'][0] . '/' . $f['branches'][1],
        number_format($pct($f['blocks']), 2),
        $f['blocks'][0] . '/' . $f['blocks'][1],
        $f['run'] ? 'yes' : 'NOT RUN (0)'
    );
}
$summary = sprintf(
    "PHP coverage of %s (%s, %d files in scope, %d not run): lines %s%% (%d/%d), "
    . "branches %s%% (%d/%d), blocks %s%% (%d/%d)",
    basename($plugin),
    $data['tool'],
    count($files),
    count(array_filter($files, fn($f) => !$f['run'])),
    number_format($pct($total['lines']), 2),
    $total['lines'][0],
    $total['lines'][1],
    number_format($pct($total['branches']), 2),
    $total['branches'][0],
    $total['branches'][1],
    number_format($pct($total['blocks']), 2),
    $total['blocks'][0],
    $total['blocks'][1]
);
$rows[] = $summary;
echo implode("\n", $rows) . "\n";

if (isset($opts['text'])) {
    file_put_contents($opts['text'], implode("\n", $rows) . "\n");
}
if (isset($opts['json'])) {
    $json = ['tool' => $data['tool'], 'php' => $data['php'] ?? null, 'sha' => $opts['sha'] ?? null,
        'process' => ['script' => $process['script'], 'phpunit' => $process['phpunit'] ?? null],
        'total' => $total, 'files' => $files];
    file_put_contents($opts['json'], json_encode($json, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n");
}
if (isset($opts['clover'])) {
    sme_cov_clover($opts['clover'], $files, $total);
}

$failures = [];
if (isset($opts['min-lines']) && $pct($total['lines']) < (float) $opts['min-lines']) {
    $failures[] = 'lines ' . number_format($pct($total['lines']), 2) . '% below ' . $opts['min-lines'] . '%';
}
if (isset($opts['min-branches']) && $pct($total['branches']) < (float) $opts['min-branches']) {
    $failures[] = 'branches ' . number_format($pct($total['branches']), 2) . '% below ' . $opts['min-branches'] . '%';
}
if (isset($opts['junit'])) {
    $skipped = sme_cov_skipped($opts['junit']);
    $allowed = (int) ($opts['allowed-skips'] ?? 0);
    if ($skipped > $allowed) {
        $failures[] = "$skipped skipped tests, $allowed allowed";
    }
}
foreach ($failures as $failure) {
    fwrite(STDERR, "coverage_report: FAIL $failure\n");
}
exit($failures ? 1 : 0);

/**
 * The plugin-relative files of the coverage scope, from tests/coverage.php.
 *
 * @param string $plugin Plugin directory.
 * @return string[] Sorted relative paths.
 */
function sme_cov_scope(string $plugin): array {
    $definition = $plugin . '/tests/coverage.php';
    if (!is_readable($definition)) {
        sme_cov_fail(2, 'tests/coverage.php not found');
    }
    if (!defined('MOODLE_INTERNAL')) {
        define('MOODLE_INTERNAL', true);
    }
    if (!class_exists('phpunit_coverage_info', false)) {
        // phpcs:ignore
        eval('class phpunit_coverage_info { }');
    }
    $info = require($definition);
    $read = function (string $property) use ($info): array {
        if (!property_exists($info, $property)) {
            return [];
        }
        $reflection = new ReflectionProperty($info, $property);
        $reflection->setAccessible(true);
        return $reflection->isInitialized($info) ? (array) $reflection->getValue($info) : [];
    };
    $list = [];
    foreach ($read('includelistfolders') as $folder) {
        if (!is_dir($plugin . '/' . $folder)) {
            sme_cov_fail(2, "scope folder $folder does not exist");
        }
        $iterator = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(
            $plugin . '/' . $folder,
            FilesystemIterator::SKIP_DOTS
        ));
        foreach ($iterator as $file) {
            if ($file->isFile() && substr($file->getFilename(), -4) === '.php') {
                $list[] = substr($file->getPathname(), strlen($plugin) + 1);
            }
        }
    }
    foreach ($read('includelistfiles') as $file) {
        if (!is_file($plugin . '/' . $file)) {
            sme_cov_fail(2, "scope file $file does not exist");
        }
        $list[] = $file;
    }
    $excluded = array_merge($read('excludelistfolders'), $read('excludelistfiles'));
    $list = array_values(array_filter(array_unique($list), function (string $file) use ($excluded): bool {
        foreach ($excluded as $exclude) {
            if ($file === $exclude || strpos($file, rtrim($exclude, '/') . '/') === 0) {
                return false;
            }
        }
        return true;
    }));
    sort($list);
    if (!$list) {
        sme_cov_fail(2, 'the scope is empty');
    }
    return $list;
}

/**
 * Lines, branch arms and blocks of one file's Xdebug data.
 *
 * @param array $entry ['lines' => ..., 'functions' => name => id => branch].
 * @param bool $unrun Count nothing as covered (a file no test ran).
 * @return array ['lines' => [covered, total], 'branches' => [...], 'blocks' => [...],
 *     'uncoveredlines' => int[]]
 */
function sme_cov_count(array $entry, bool $unrun): array {
    $lines = [0, 0];
    $uncovered = [];
    $hits = [];
    foreach ($entry['lines'] as $line => $state) {
        if ($state === -2) {
            continue;
        }
        $lines[1]++;
        $run = !$unrun && $state > 0;
        if ($run) {
            $lines[0]++;
        } else {
            $uncovered[] = (int) $line;
        }
        $hits[(int) $line] = $run ? 1 : 0;
    }
    $branches = [0, 0];
    $blocks = [0, 0];
    foreach ($entry['functions'] as $name => $function) {
        if ($name === '{main}' || $name === 'sme_coverage_unrun') {
            // The top level of a file: lines only (see the file comment).
            continue;
        }
        foreach ($function as $branch) {
            $blocks[1]++;
            if (!$unrun && !empty($branch['hit'])) {
                $blocks[0]++;
            }
            $outs = array_values(array_unique((array) $branch['out']));
            if (count($outs) < 2) {
                continue;
            }
            foreach ($branch['out'] as $i => $target) {
                $branches[1]++;
                if (!$unrun && !empty($branch['out_hit'][$i])) {
                    $branches[0]++;
                }
            }
        }
    }
    sort($uncovered);
    return ['lines' => $lines, 'branches' => $branches, 'blocks' => $blocks, 'uncoveredlines' => $uncovered,
        'hits' => $hits];
}

/**
 * Xdebug's data of a file no test ran: a copy that returns before its first statement is
 * compiled and included under Xdebug in a process of its own; nothing of the file runs.
 *
 * @param string $file Absolute path.
 * @return array ['lines' => ..., 'functions' => ...]
 */
function sme_cov_unrun(string $file): array {
    $source = (string) file_get_contents($file);
    // The same line numbers in the copy: every change joins an existing line.
    if (preg_match('/^namespace\s+[^;{]+;/m', $source)) {
        // A class file: its methods are code of their own; the file returns before declaring
        // anything (its top level holds declarations only).
        $copy = preg_replace('/^(namespace\s+[^;{]+;)/m', '$1 return;', $source, 1);
    } else {
        // A script: its top level is the code. It becomes the body of a function nobody calls -
        // code after a return would count as dead, not as not run. Import declarations, which a
        // function body cannot hold, become comments on their own lines.
        $copy = preg_replace('/^<\?php/', '<?php function sme_coverage_unrun() {', $source, 1);
        $copy = preg_replace('/^use\s/m', '// use ', $copy);
        $copy = rtrim($copy) . "\n}\n";
    }
    $dir = sys_get_temp_dir() . '/sme-cov-' . getmypid();
    @mkdir($dir);
    $target = $dir . '/' . md5($file) . '.php';
    file_put_contents($target, $copy);
    $probe = '$t = ' . var_export($target, true) . ';'
        . 'xdebug_set_filter(XDEBUG_FILTER_CODE_COVERAGE, XDEBUG_PATH_INCLUDE, [$t]);'
        . 'xdebug_start_code_coverage(XDEBUG_CC_UNUSED | XDEBUG_CC_DEAD_CODE | XDEBUG_CC_BRANCH_CHECK);'
        . 'define("MOODLE_INTERNAL", true); define("CLI_SCRIPT", true);'
        . 'include $t; $c = xdebug_get_code_coverage();'
        . 'echo json_encode($c[$t] ?? null);';
    $command = escapeshellarg(PHP_BINARY) . ' -n -d zend_extension=xdebug.so -r ' . escapeshellarg($probe);
    $output = shell_exec('XDEBUG_MODE=coverage ' . $command . ' 2>&1');
    @unlink($target);
    @rmdir($dir);
    $entry = json_decode((string) $output, true);
    if (!is_array($entry) || !isset($entry['lines'])) {
        sme_cov_fail(2, 'a file no test ran could not be measured: ' . $file . ': ' . trim((string) $output));
    }
    $functions = [];
    foreach ($entry['functions'] ?? [] as $name => $function) {
        if ($name === '{main}' && strpos($copy, 'function sme_coverage_unrun()') !== false) {
            // The copy's own top level (declaring the function) is no code of the file.
            continue;
        }
        $functions[$name] = $function['branches'];
    }
    if (strpos($copy, 'function sme_coverage_unrun()') !== false) {
        // Line 1 declares the wrapper; the closing line after the last one is not in the file.
        $last = substr_count($source, "\n") + 1;
        unset($entry['lines'][1]);
        foreach (array_keys($entry['lines']) as $line) {
            if ($line > $last) {
                unset($entry['lines'][$line]);
            }
        }
    }
    // The inserted return is no line of the file.
    return ['lines' => $entry['lines'], 'functions' => $functions];
}

/**
 * Skipped tests in a JUnit report.
 *
 * @param string $file JUnit XML.
 * @return int Number of skipped tests.
 */
function sme_cov_skipped(string $file): int {
    $xml = is_readable($file) ? @simplexml_load_file($file) : false;
    if ($xml === false) {
        sme_cov_fail(2, "JUnit report not readable: $file");
    }
    return count($xml->xpath('//testcase[skipped]'));
}

/**
 * A Clover report of the scope with repository-relative names.
 *
 * @param string $out File to write.
 * @param array $files Figures per file.
 * @param array $total Totals.
 */
function sme_cov_clover(string $out, array $files, array $total): void {
    $doc = new DOMDocument('1.0', 'UTF-8');
    $doc->formatOutput = true;
    $coverage = $doc->appendChild($doc->createElement('coverage'));
    $coverage->setAttribute('generated', (string) time());
    $project = $coverage->appendChild($doc->createElement('project'));
    $project->setAttribute('timestamp', (string) time());
    $project->setAttribute('name', 'local_stackmatheditor');
    foreach ($files as $relative => $f) {
        $file = $project->appendChild($doc->createElement('file'));
        $file->setAttribute('name', $relative);
        ksort($f['hits']);
        foreach ($f['hits'] as $line => $hit) {
            $node = $file->appendChild($doc->createElement('line'));
            $node->setAttribute('num', (string) $line);
            $node->setAttribute('type', 'stmt');
            $node->setAttribute('count', (string) $hit);
        }
        $metrics = $file->appendChild($doc->createElement('metrics'));
        $metrics->setAttribute('loc', (string) count(file(dirname(__DIR__) . '/' . $relative)));
        $metrics->setAttribute('statements', (string) $f['lines'][1]);
        $metrics->setAttribute('coveredstatements', (string) $f['lines'][0]);
        $metrics->setAttribute('conditionals', (string) $f['branches'][1]);
        $metrics->setAttribute('coveredconditionals', (string) $f['branches'][0]);
        $metrics->setAttribute('elements', (string) ($f['lines'][1] + $f['branches'][1]));
        $metrics->setAttribute('coveredelements', (string) ($f['lines'][0] + $f['branches'][0]));
    }
    $metrics = $project->appendChild($doc->createElement('metrics'));
    $metrics->setAttribute('files', (string) count($files));
    $metrics->setAttribute('statements', (string) $total['lines'][1]);
    $metrics->setAttribute('coveredstatements', (string) $total['lines'][0]);
    $metrics->setAttribute('conditionals', (string) $total['branches'][1]);
    $metrics->setAttribute('coveredconditionals', (string) $total['branches'][0]);
    $metrics->setAttribute('elements', (string) ($total['lines'][1] + $total['branches'][1]));
    $metrics->setAttribute('coveredelements', (string) ($total['lines'][0] + $total['branches'][0]));
    if ($doc->save($out) === false) {
        sme_cov_fail(2, "could not write $out");
    }
}
