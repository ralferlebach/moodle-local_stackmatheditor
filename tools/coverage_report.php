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
 *       [--sha=<commit>] [--cli=<directory>] [--domains=<file> [--above=<pct>]]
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
 *     Xdebug puts the implicit end of some scripts on "line 0"; no file has one, and the coverage
 *     service leaves it out, so it counts nowhere.
 *   - branches: the arms of every decision - each exit of an Xdebug basic block that has more
 *     than one (if/else, the two sides of && || ?: ??, each case, loop or not) - covered when
 *     the run took that exit. The same notion as Istanbul's branches for JavaScript.
 *   - blocks: Xdebug's basic blocks run (PHPUnit's "Branches" figure).
 *   - functions: functions and methods of which at least one block ran.
 *
 * The branches are counted twice (#178), and both figures are printed for every file, domain and in
 * total:
 *   - raw: every exit Xdebug describes, without exception;
 *   - branches: the same without the exits that no run can take. There is one kind of them: at the
 *     start of a foreach, the exit past the whole loop. PHP takes it for an iterator without
 *     elements; an array, empty or not, always enters the loop's own check, whose two exits count.
 *     tests/security/coverage_report_test.sh shows both with real runs.
 * Which loops always run over an array is not guessed: tests/coverage-dispositions.json lists them
 * one by one, with the reason. What a run took has no influence on it, so the total is the same for
 * every run of the same source. A loop that is not listed - one over a recordset, a node list or
 * anything unknown - counts, and as not taken until a test takes the exit. An entry that matches no
 * loop, or whose exit a run did take, is wrong and ends the report with exit 2.
 *
 * An exit to the end of the function beside another one occurs at a catch: "this exception is another
 * one". Xdebug records an exit when the next block of the function begins, and here none does, so it
 * never reports this exit as taken. It is a way through the program all the same: it counts, as not
 * taken, in both figures ("unrecordable" in --json says how many there are).
 *
 * Branches and blocks are those of functions and methods. Xdebug records no branch hits for the
 * top level of a file that was included (its "{main}"): settings.php runs line by line under the
 * admin tree, and Xdebug still reports none of its arms taken. Counting them would put arms into
 * the figure that no test can ever cover, so the top level of a file counts with its lines only.
 * That is why the entry scripts (configure.php, the CLI scripts) only read their input and call a
 * class, whose branches are measured.
 *
 * --cli=<directory> (#178): what coverage_collect.php wrote for the CLI scripts run as processes of
 * their own (tests/security/cli_entries_smoke.sh --coverage=<directory>). For the script a process
 * was started with, Xdebug does record the top level. The files of cli/ then have the lines and
 * branches of these processes, all of them together, and nothing of the PHPUnit run, which only
 * includes them. A script without a process counts as not run.
 *
 * --domains=<file> (#178): tests/coverage-domains.json names the functional domains, each with its
 * files. Every file of the scope belongs to exactly one, or the run ends with exit 2. Printed (and
 * written to --json) are the figures of every domain, the raw branches among them; with --above=<pct> each of them has to be
 * above that percentage - 90.00 % is not above 90 %. A figure without anything to count (0/0) is
 * "n/a", not 100 %.
 *
 * Checks (exit 1 when one fails, with the reason): lines below --min-lines, branches or raw branches
 * below --min-branches, more skipped tests in --junit than --allowed-skips. Exit 2 for input that is
 * not a valid run: missing or malformed raw data, a raw file of another plugin directory, a scope
 * file that does not exist, a scope file that cannot be measured, a list of loops that is wrong.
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

/** Xdebug's number for "the end of the function" as the target of an exit. */
const SME_COV_FUNCTION_END = 2147483645;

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
        $wanted = $format === 'lcov' ? '~^(input/[a-z]+/)?amd/src/[^/][^\0]*\.js$~' : '~^(?!/)(?!.*\.\./)[^\0]+\.php$~';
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
$known = ['clover', 'json', 'text', 'min-lines', 'min-branches', 'junit', 'allowed-skips', 'sha', 'cli', 'domains', 'above'];
foreach (array_keys($opts) as $key) {
    if (!in_array($key, $known, true)) {
        sme_cov_fail(2, "unknown option --$key");
    }
}
foreach (['min-lines', 'min-branches', 'allowed-skips', 'above'] as $key) {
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

$processes = isset($opts['cli']) ? sme_cov_processes($opts['cli']) : [];
$listed = sme_cov_array_loops($plugin . '/tests/coverage-dispositions.json', $scope);
$files = [];
foreach ($scope as $relative) {
    $absolute = $measured . '/' . $relative;
    $source = (array) file($plugin . '/' . $relative);
    $entry = $data['files'][$absolute] ?? null;
    $script = isset($opts['cli']) && strpos($relative, 'cli/') === 0;
    if ($script) {
        $entry = $processes[$relative]['entry'] ?? null;
    }
    $files[$relative] = $entry !== null
        ? sme_cov_count($entry, false, $source, $listed[$relative] ?? [], $script)
        : sme_cov_count(sme_cov_unrun($plugin . '/' . $relative), true, $source, $listed[$relative] ?? []);
    $files[$relative]['run'] = $entry !== null;
    // The top level of a script is only described by a process of its own.
    $toplevel = $entry === null || !$script;
    foreach (sme_cov_list_errors($listed[$relative] ?? [], $files[$relative]['leftout'], $toplevel) as $error) {
        sme_cov_fail(2, "tests/coverage-dispositions.json: $relative: $error");
    }
    if ($script) {
        $files[$relative]['processes'] = $processes[$relative]['processes'] ?? 0;
    }
}

// A PHPUnit run of the plugin's tests that ran none of its files measured the wrong process or
// nothing (Dev CI 49796200257); that is no coverage figure, but an error of the measurement.
if (!array_filter($files, fn($f) => $f['run'])) {
    sme_cov_fail(2, "the measured process ran none of the plugin's files ({$process['script']}): no coverage data");
}

$total = sme_cov_sum($files);
$pct = function (array $pair): float {
    // Not rounded up: two decimals, cut.
    return $pair[1] === 0 ? 100.0 : floor($pair[0] * 10000 / $pair[1]) / 100;
};

$rows = [];
$heads = fn(string $first, string $last): string =>
    sprintf('%-62s %16s %16s %16s %16s %16s %s', $first, 'Lines', 'Branches', 'Branches raw', 'Blocks', 'Functions', $last);
$rows[] = $heads('File', 'Run');
$cell = fn(array $pair): string => $pair[1] === 0 ? sprintf('%8s %7s', 'n/a', '0/0')
    : sprintf('%7s%% %7s', number_format($pct($pair), 2), $pair[0] . '/' . $pair[1]);
$row = fn(string $name, array $f, string $run): string => sprintf(
    '%-62s %s %s %s %s %s %s',
    $name,
    $cell($f['lines']),
    $cell($f['branches']),
    $cell($f['branchesraw']),
    $cell($f['blocks']),
    $cell($f['functions']),
    $run
);
foreach ($files as $relative => $f) {
    $rows[] = $row($relative, $f, ($f['run'] ? 'yes' : 'NOT RUN (0)')
        . (isset($f['processes']) ? " ({$f['processes']} processes)" : ''));
}
$domains = [];
if (isset($opts['domains'])) {
    $rows[] = '';
    $rows[] = $heads('Domain', 'Files');
    foreach (sme_cov_domains($opts['domains'], array_keys($files)) as $name => $members) {
        $domains[$name] = sme_cov_sum(array_intersect_key($files, array_flip($members))) + ['files' => $members];
        $rows[] = $row($name, $domains[$name], (string) count($members));
    }
    $rows[] = '';
}
$summary = sprintf(
    "PHP coverage of %s (%s, %d files in scope, %d not run): lines %s%% (%d/%d), "
    . "branches %s%% (%d/%d), raw branches %s%% (%d/%d), blocks %s%% (%d/%d), functions %s%% (%d/%d); "
    . "%d exits past a loop over an array are only in the raw figure, %d exits Xdebug cannot record count as not taken",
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
    number_format($pct($total['branchesraw']), 2),
    $total['branchesraw'][0],
    $total['branchesraw'][1],
    number_format($pct($total['blocks']), 2),
    $total['blocks'][0],
    $total['blocks'][1],
    number_format($pct($total['functions']), 2),
    $total['functions'][0],
    $total['functions'][1],
    $total['leftout'],
    $total['unrecordable']
);
$rows[] = $summary;
echo implode("\n", $rows) . "\n";

if (isset($opts['text'])) {
    file_put_contents($opts['text'], implode("\n", $rows) . "\n");
}
if (isset($opts['json'])) {
    $json = ['tool' => $data['tool'], 'php' => $data['php'] ?? null, 'sha' => $opts['sha'] ?? null,
        'process' => ['script' => $process['script'], 'phpunit' => $process['phpunit'] ?? null],
        'total' => $total, 'domains' => $domains, 'files' => $files];
    file_put_contents($opts['json'], json_encode($json, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n");
}
if (isset($opts['clover'])) {
    sme_cov_clover($opts['clover'], $files, $total);
}

$failures = [];
if (isset($opts['min-lines']) && $pct($total['lines']) < (float) $opts['min-lines']) {
    $failures[] = 'lines ' . number_format($pct($total['lines']), 2) . '% below ' . $opts['min-lines'] . '%';
}
foreach (['branches' => 'branches', 'branchesraw' => 'raw branches'] as $key => $name) {
    if (isset($opts['min-branches']) && $pct($total[$key]) < (float) $opts['min-branches']) {
        $failures[] = "$name " . number_format($pct($total[$key]), 2) . '% below ' . $opts['min-branches'] . '%';
    }
}
foreach (isset($opts['above']) ? $domains : [] as $name => $figures) {
    foreach (['lines', 'branches', 'blocks', 'functions'] as $key) {
        // Compared as whole numbers: exactly the minimum is not above it.
        if ($figures[$key][0] * 100 <= (float) $opts['above'] * $figures[$key][1] && $figures[$key][1] > 0) {
            $failures[] = "$name: $key " . number_format($pct($figures[$key]), 2) . '% not above ' . $opts['above'] . '%';
        }
    }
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
 * Add the figures of several files.
 *
 * @param array $files Figures per file.
 * @return array ['lines' => [covered, total], 'branches' => ..., 'branchesraw' => ..., 'blocks' => ...,
 *     'functions' => ..., 'leftout' => int, 'unrecordable' => int]
 */
function sme_cov_sum(array $files): array {
    $sum = ['lines' => [0, 0], 'branches' => [0, 0], 'branchesraw' => [0, 0], 'blocks' => [0, 0], 'functions' => [0, 0]];
    foreach ($files as $figures) {
        foreach ($sum as $key => $pair) {
            $sum[$key] = [$pair[0] + $figures[$key][0], $pair[1] + $figures[$key][1]];
        }
    }
    return $sum + ['leftout' => array_sum(array_map(fn($f) => count($f['leftout']), $files)),
        'unrecordable' => array_sum(array_column($files, 'unrecordable'))];
}

/**
 * The functional domains, checked against the scope.
 *
 * @param string $definition JSON file: {"php": {domain: [file or folder/, ...]}}.
 * @param string[] $files The files of the scope.
 * @return array Domain => its files.
 */
function sme_cov_domains(string $definition, array $files): array {
    $json = is_readable($definition) ? json_decode((string) file_get_contents($definition), true) : null;
    if (!is_array($json) || !is_array($json['php'] ?? null) || !$json['php']) {
        sme_cov_fail(2, "no domains in $definition");
    }
    $domains = [];
    $owner = [];
    foreach ($json['php'] as $name => $members) {
        $domains[$name] = [];
        foreach ($members as $member) {
            $found = array_filter($files, fn($file) => $file === $member
                || (substr($member, -1) === '/' && strpos($file, $member) === 0));
            if (!$found) {
                sme_cov_fail(2, "domain $name: $member is not in the scope");
            }
            foreach ($found as $file) {
                if (isset($owner[$file])) {
                    sme_cov_fail(2, "$file belongs to two domains: {$owner[$file]} and $name");
                }
                $owner[$file] = $name;
                $domains[$name][] = $file;
            }
        }
    }
    $missing = array_diff($files, array_keys($owner));
    if ($missing) {
        sme_cov_fail(2, 'no domain for ' . implode(', ', $missing));
    }
    return $domains;
}

/**
 * The data of the CLI scripts' own processes, all runs of a script together.
 *
 * @param string $directory What coverage_collect.php wrote, one file per process.
 * @return array Script (cli/...) => ['entry' => Xdebug data, 'processes' => number of runs].
 */
function sme_cov_processes(string $directory): array {
    $files = is_dir($directory) ? glob(rtrim($directory, '/') . '/*.json') : [];
    if (!$files) {
        sme_cov_fail(2, "no data of CLI processes in $directory");
    }
    $scripts = [];
    foreach ($files as $file) {
        $data = json_decode((string) file_get_contents($file), true);
        $plugin = is_array($data) ? rtrim((string) ($data['plugin'] ?? ''), '/') : '';
        $script = (string) ($data['process']['script'] ?? '');
        if ($plugin === '' || strpos($script, $plugin . '/cli/') !== 0 || !isset($data['files'][$script])) {
            sme_cov_fail(2, "not the data of a process of cli/: $file");
        }
        $name = substr($script, strlen($plugin) + 1);
        $entry = $data['files'][$script];
        if (!isset($scripts[$name])) {
            $scripts[$name] = ['entry' => $entry, 'processes' => 1];
            continue;
        }
        $sum = &$scripts[$name]['entry'];
        if (array_keys($sum['lines']) !== array_keys($entry['lines'])) {
            sme_cov_fail(2, "$file: another version of $name than the other processes ran");
        }
        foreach ($entry['lines'] as $line => $state) {
            $sum['lines'][$line] = max($sum['lines'][$line], $state);
        }
        foreach ($entry['functions'] as $function => $branches) {
            foreach ($branches as $id => $branch) {
                $sum['functions'][$function][$id]['hit'] = max($sum['functions'][$function][$id]['hit'], $branch['hit']);
                foreach ($branch['out_hit'] as $i => $hit) {
                    $sum['functions'][$function][$id]['out_hit'][$i] =
                        max($sum['functions'][$function][$id]['out_hit'][$i], $hit);
                }
            }
        }
        unset($sum);
        $scripts[$name]['processes']++;
    }
    return $scripts;
}

/**
 * The loops that always run over an array, from tests/coverage-dispositions.json.
 *
 * @param string $definition The file; without it no loop is listed and every exit counts.
 * @param string[] $scope The files of the scope.
 * @return array File => list of ['function' => ..., 'loop' => text of the line, 'why' => ...].
 */
function sme_cov_array_loops(string $definition, array $scope): array {
    if (!is_file($definition)) {
        return [];
    }
    $json = json_decode((string) file_get_contents($definition), true);
    $files = is_array($json) ? $json['foreach_over_array'] ?? null : null;
    if (!is_array($files)) {
        sme_cov_fail(2, "$definition cannot be read");
    }
    foreach ($files as $file => $entries) {
        if (!in_array($file, $scope, true) || !is_array($entries)) {
            sme_cov_fail(2, "$definition: $file is not in the scope");
        }
        $seen = [];
        foreach ($entries as $entry) {
            foreach (['function', 'loop', 'why'] as $key) {
                if (!is_array($entry) || !is_string($entry[$key] ?? null) || trim($entry[$key]) === '') {
                    sme_cov_fail(2, "$definition: $file has an entry without $key");
                }
            }
            $id = $entry['function'] . ' ' . $entry['loop'];
            if (isset($seen[$id])) {
                sme_cov_fail(2, "$definition: $file: $id is listed twice");
            }
            $seen[$id] = true;
        }
    }
    return $files;
}

/**
 * What is wrong with the listed loops of a file.
 *
 * @param array $listed The entries of the file.
 * @param array $leftout The exits they left out (sme_cov_count()).
 * @param bool $toplevel The data has nothing of the file's top level.
 * @return string[] Errors.
 */
function sme_cov_list_errors(array $listed, array $leftout, bool $toplevel): array {
    $errors = [];
    foreach ($leftout as $exit) {
        if ($exit['taken']) {
            $errors[] = "{$exit['function']}: a run left {$exit['loop']} without an element, it is no loop over an array";
        }
    }
    foreach ($listed as $entry) {
        $found = array_filter($leftout, fn($exit) => $exit['function'] === $entry['function'] && $exit['loop'] === $entry['loop']);
        if (!$found && !($toplevel && $entry['function'] === '{main}')) {
            $errors[] = "{$entry['function']} has no loop {$entry['loop']}";
        }
    }
    return $errors;
}

/**
 * The line of the foreach whose start this exit leaves past the whole loop, or null.
 *
 * A loop's start has two exits: the loop's own check, and past the loop. The check has the second
 * one as well, a later block leads back to it, and its line says foreach. What a run took plays no
 * part.
 *
 * @param array $function The function's blocks by id.
 * @param int $id The block.
 * @param int $target Where the exit leads.
 * @param string[] $source The file's lines.
 * @return int|null
 */
function sme_cov_loop_start(array $function, int $id, int $target, array $source): ?int {
    $outs = array_values((array) $function[$id]['out']);
    if (count($outs) !== 2 || $target !== $outs[1] || $outs[0] <= $id || !isset($function[$outs[0]])) {
        return null;
    }
    $check = $function[$outs[0]];
    if ($target === SME_COV_FUNCTION_END || !in_array($target, (array) $check['out'], true)) {
        return null;
    }
    $leads = fn($b, $i) => $i > $outs[0] && in_array($outs[0], (array) $b['out'], true);
    $line = (int) $check['line_start'];
    return array_filter($function, $leads, ARRAY_FILTER_USE_BOTH)
        && preg_match('/\bforeach\s*\(/', $source[$line - 1] ?? '') === 1 ? $line : null;
}

/**
 * Lines, branch arms, blocks and functions of one file's Xdebug data.
 *
 * @param array $entry ['lines' => ..., 'functions' => name => id => branch].
 * @param bool $unrun Count nothing as covered (a file no test ran).
 * @param string[] $source The file's lines.
 * @param array $listed The file's loops over arrays (sme_cov_array_loops()).
 * @param bool $main Count the top level as well (a script run as a process of its own).
 * @return array ['lines' => [covered, total], 'branches' => [...], 'branchesraw' => [...], 'blocks' => [...],
 *     'functions' => [...], 'leftout' => the exits past a listed loop, 'unrecordable' => int,
 *     'uncoveredlines' => int[], 'uncoveredbranches' => string[]]
 */
function sme_cov_count(array $entry, bool $unrun, array $source, array $listed, bool $main = false): array {
    $lines = [0, 0];
    $uncovered = [];
    $hits = [];
    foreach ($entry['lines'] as $line => $state) {
        if ($state === -2 || $line < 1) {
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
    $raw = [0, 0];
    $blocks = [0, 0];
    $functions = [0, 0];
    $leftout = [];
    $unrecordable = 0;
    $open = [];
    foreach ($entry['functions'] as $name => $function) {
        if ($name === 'sme_coverage_unrun' || ($name === '{main}' && !$main)) {
            // The top level of a file: lines only (see the file comment).
            continue;
        }
        $ran = false;
        $short = (string) preg_replace('/^.*(->|::|\\\\)/', '', (string) $name);
        foreach ($function as $id => $branch) {
            $blocks[1]++;
            if (!$unrun && !empty($branch['hit'])) {
                $blocks[0]++;
                $ran = true;
            }
            $outs = array_values(array_unique((array) $branch['out']));
            if (count($outs) < 2) {
                continue;
            }
            foreach ($branch['out'] as $i => $target) {
                $taken = !$unrun && !empty($branch['out_hit'][$i]);
                $raw[1]++;
                $raw[0] += (int) $taken;
                $line = sme_cov_loop_start($function, (int) $id, (int) $target, $source);
                $loop = $line === null ? null : trim($source[$line - 1]);
                $why = array_column(array_filter($listed, fn($e) => $e['function'] === $short && $e['loop'] === $loop), 'why');
                if ($why) {
                    $leftout[] = ['function' => $short, 'line' => $line, 'loop' => $loop, 'why' => $why[0], 'taken' => $taken];
                    continue;
                }
                $unrecordable += (int) ((int) $target === SME_COV_FUNCTION_END);
                $branches[1]++;
                $branches[0] += (int) $taken;
                if (!$taken) {
                    $open[] = $name . ':' . $branch['line_end'];
                }
            }
        }
        $functions[1]++;
        $functions[0] += (int) $ran;
    }
    sort($uncovered);
    return ['lines' => $lines, 'branches' => $branches, 'branchesraw' => $raw, 'blocks' => $blocks,
        'functions' => $functions, 'leftout' => $leftout, 'unrecordable' => $unrecordable,
        'uncoveredlines' => $uncovered, 'uncoveredbranches' => $open, 'hits' => $hits];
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
