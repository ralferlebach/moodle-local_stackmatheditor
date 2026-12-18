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
 * CLI for the browser tests: read or set the site-wide activation of the editor.
 *
 *     php editor-switch.php            prints the current mode (0-3)
 *     php editor-switch.php <0-3>      sets it and prints the previous mode
 *     php editor-switch.php --restore  puts back a mode an interrupted run left switched
 *
 * The interoperability tests (#102 - #104) compare a page with the editor switched off for the
 * whole site (mode 0: no editor script runs at all) with the same page with the editor on.
 * For disposable test sites only; the browser tests run with one worker, so no other test sees
 * the switched state.
 *
 * A test switches back in a finally block - which does not run when Playwright ends the run at
 * its global time limit. CI run 49596411975 (Moodle 4.5) was ended inside visible-value.spec.js
 * while the editor was off for the site, and the XKB run on the same site then waited in vain for
 * an editor (keyboard-xkb.spec.js:120). So the first switch away from a mode writes that mode to
 * a marker file in the site's dataroot, switching back to it removes the marker, and the global
 * setup of every run (global-setup.js) calls --restore: a marker left behind is put back and
 * reported, so no run starts on a site another run left switched off.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../../config.php');

$marker = $CFG->dataroot . '/local_stackmatheditor-editor-switch.txt';
$previous = (string) get_config('local_stackmatheditor', 'enabled');
if (isset($argv[1]) && $argv[1] === '--restore') {
    if (!is_readable($marker)) {
        echo "nothing to restore (mode {$previous})\n";
        exit(0);
    }
    $restore = (int) trim((string) file_get_contents($marker));
    set_config('enabled', $restore, 'local_stackmatheditor');
    unlink($marker);
    echo "restored mode {$restore}: an interrupted run had left mode {$previous}\n";
    exit(0);
}
if (isset($argv[1])) {
    if (!preg_match('/^[0-3]$/', $argv[1])) {
        fwrite(STDERR, "Mode must be 0-3.\n");
        exit(1);
    }
    $mode = (int) $argv[1];
    if (!file_exists($marker) && (string) $mode !== $previous) {
        file_put_contents($marker, $previous);
    } else if (file_exists($marker) && trim((string) file_get_contents($marker)) === (string) $mode) {
        unlink($marker);
    }
    set_config('enabled', $mode, 'local_stackmatheditor');
}
echo $previous . "\n";
