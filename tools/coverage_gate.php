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
 * Evaluate a Clover coverage report for this plugin only and enforce a floor.
 *
 * PHPUnit's text summary covers the whole Moodle tree, so its percentage says nothing about this
 * plugin (it reported ~2% simply because core dominates the line count). The Clover XML carries
 * per-file counters, so the figure can be restricted to the plugin's own shipped code.
 *
 * Usage: php tools/coverage_gate.php <clover.xml> <floor-percent> [<plugin-clover.xml>]
 *
 * With a third argument the plugin's part of the report is written there as a Clover file of its
 * own, with repository-relative paths (classes/config_manager.php), for the coverage service
 * (#123): the same files and counters the floor is measured on, nothing of Moodle, STACK or the
 * tests. The input is validated as Clover first; a malformed report fails, it is not skipped.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// Standalone CI helper, not a file included by Moodle, so a MOODLE_INTERNAL check would be wrong.
// phpcs:disable moodle.Files.MoodleInternal.MoodleInternalGlobalState
// Command line only (#110): refused before any argument, path or file is touched, and without a
// message - a web request learns nothing about the tool or the server.
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit(1);
}

if ($argc < 3 || !is_numeric($argv[2])) {
    fwrite(STDERR, "Usage: coverage_gate.php <clover.xml> <floor-percent> [<plugin-clover.xml>]\n");
    exit(1);
}

$reportfile = $argv[1];
$floor = (float) $argv[2];
$outfile = $argv[3] ?? null;

if (!is_readable($reportfile)) {
    fwrite(STDERR, "Clover report not readable: $reportfile\n");
    exit(1);
}

$xml = simplexml_load_file($reportfile);
if ($xml === false) {
    fwrite(STDERR, "Clover report could not be parsed.\n");
    exit(1);
}
// Clover: <coverage generated=".."><project timestamp=".."> with <file name=".."><line ../>
// <metrics statements=".." coveredstatements=".."/></file> directly or inside <package>.
if ($xml->getName() !== 'coverage' || !isset($xml->project)) {
    fwrite(STDERR, "Not a Clover report: the root must be <coverage> with a <project>.\n");
    exit(1);
}

// Map the component to the directory fragment it is installed under, so the report can be
// restricted to this plugin alone.
$component = null;
$versionfile = dirname(__DIR__) . '/version.php';
if (is_readable($versionfile)) {
    // Read it as text: a Moodle version.php starts with defined('MOODLE_INTERNAL') || die(), so
    // including it outside Moodle terminates the script silently.
    if (preg_match('/\$plugin->component\s*=\s*\'([^\']+)\'/', file_get_contents($versionfile), $m)) {
        $component = $m[1];
    }
}
if ($component === null) {
    fwrite(STDERR, "Component could not be read from version.php.\n");
    exit(1);
}
// A single plugin needs no lookup table: its install path is fixed at template initialisation.
$needle = '/local/stackmatheditor/';
if ($component !== 'local_stackmatheditor') {
    fwrite(STDERR, "Unexpected component: $component\n");
    exit(1);
}
echo "Component: $component (path filter: $needle)\n";

$covered = 0;
$total = 0;
$files = [];
foreach ($xml->xpath('//file') as $file) {
    $name = (string) $file['name'];
    // Restricted to this plugin: qtype_stack and core are installed alongside it, but their
    // tests do not run in this job. Counting their statements would put uncovered code in the
    // denominator and make the figure meaningless. Test files are excluded as well - they are the
    // instrument, not the subject.
    $pos = strpos($name, $needle);
    if ($pos === false || strpos($name, '/tests/') !== false) {
        continue;
    }
    $metrics = $file->metrics;
    if (!isset($metrics['statements'], $metrics['coveredstatements'])) {
        fwrite(STDERR, "Not a Clover report: $name has no statement counters.\n");
        exit(1);
    }
    $total += (int) $metrics['statements'];
    $covered += (int) $metrics['coveredstatements'];
    $files[substr($name, $pos + strlen($needle))] = $file;
}

if ($total === 0) {
    fwrite(STDERR, "No plugin files found in the report - the gate cannot be evaluated.\n");
    exit(1);
}

$pct = round($covered / $total * 100, 2);
$summary = sprintf(
    "Line coverage (this plugin only): %s%% (%d/%d) in %d files, floor %s%%\n",
    $pct,
    $covered,
    $total,
    count($files),
    $floor
);
echo $summary;

if ($outfile !== null) {
    // The plugin's files with repository-relative names, sorted; their <line> entries and
    // <metrics> as measured. The project metrics are the sums the floor was measured on.
    ksort($files);
    $out = new DOMDocument('1.0', 'UTF-8');
    $out->formatOutput = true;
    $coverage = $out->appendChild($out->createElement('coverage'));
    $coverage->setAttribute('generated', (string) ($xml['generated'] ?? time()));
    $project = $coverage->appendChild($out->createElement('project'));
    $project->setAttribute('timestamp', (string) ($xml->project['timestamp'] ?? time()));
    $project->setAttribute('name', $component);
    foreach ($files as $relative => $file) {
        $node = $out->importNode(dom_import_simplexml($file), true);
        $node->setAttribute('name', $relative);
        $project->appendChild($node);
    }
    $metrics = $project->appendChild($out->createElement('metrics'));
    $metrics->setAttribute('files', (string) count($files));
    $metrics->setAttribute('statements', (string) $total);
    $metrics->setAttribute('coveredstatements', (string) $covered);
    if ($out->save($outfile) === false) {
        fwrite(STDERR, "Could not write $outfile.\n");
        exit(1);
    }
    echo "Plugin report: $outfile (" . count($files) . " files, repository-relative paths)\n";
}
exit($pct < $floor ? 1 : 0);
