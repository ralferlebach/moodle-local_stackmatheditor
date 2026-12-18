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
 * CLI for the browser tests: the starting conditions of a test site as JSON (E16, PW-2).
 *
 *     php env-report.php [sources file]
 *
 * Moodle release and build, PHP, database family and version, the versions of STACK, its
 * behaviours and the optional plugins, which user tours are enabled (a tour's backdrop took the
 * colour mode click in CI run 48400280150 and was off on the local sites), theme, cachejs, and
 * - with the sources file .github/build-test-site.sh writes - the commit of every cloned
 * repository (STACK master has no fixed version otherwise). Read-only; for test sites only.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../../config.php');

$plugins = [];
$components = ['local_stackmatheditor', 'qtype_stack', 'qbehaviour_adaptivemultipart', 'qbehaviour_dfexplicitvaildate',
    'qbehaviour_dfcbmexplicitvaildate', 'qbank_importasversion', 'mod_adaptivequiz', 'mod_geogebra', 'editor_tiny',
    'tool_usertours'];
foreach ($components as $component) {
    $info = core_plugin_manager::instance()->get_plugin_info($component);
    $plugins[$component] = $info ? ['version' => $info->versiondisk, 'release' => $info->release ?? null] : null;
}
$tours = [];
foreach ($DB->get_records('tool_usertours_tours', null, 'sortorder', 'id, name, enabled, pathmatch') as $tour) {
    $tours[] = ['name' => $tour->name, 'enabled' => (int) $tour->enabled, 'pathmatch' => $tour->pathmatch];
}
$sources = [];
$file = $argv[1] ?? '';
if ($file !== '' && is_readable($file)) {
    foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
        $parts = preg_split('/\s+/', trim($line));
        if (count($parts) === 4) {
            $sources[] = ['repository' => $parts[0], 'ref' => $parts[1], 'commit' => $parts[2], 'path' => $parts[3]];
        }
    }
}
$report = [
    'moodle' => ['release' => $CFG->release, 'version' => $CFG->version, 'branch' => $CFG->branch ?? null],
    'php' => PHP_VERSION,
    'database' => ['family' => $DB->get_dbfamily(), 'version' => $DB->get_server_info()['version'] ?? null],
    'plugins' => $plugins,
    'usertours' => $tours,
    'theme' => $CFG->theme,
    'cachejs' => (bool) ($CFG->cachejs ?? true),
    'sources' => $sources,
];
echo json_encode($report, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n";
