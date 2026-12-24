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
 * CLI for the browser tests: read or set the site default of an input mode (#148).
 *
 *     php inputmode-default.php <mode>                 prints the site default of the mode
 *     php inputmode-default.php <mode> <mode|normal>   sets it and prints the previous value
 *     php inputmode-default.php --restore              puts back what an interrupted run left
 *
 * input-modes-148.spec.js switches the site default of "systems" on to show that it reaches a quiz
 * nobody configured, and back in a finally block. Like editor-switch.php: the first switch away
 * from the value writes that value to a marker file in the site's dataroot, switching back removes
 * it, and the global setup of every run (global-setup.js) calls --restore. For disposable test sites
 * only; the browser tests run with one worker, so no other test sees the switched state.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../../config.php');

$modes = ['systems', 'chain'];
$marker = static fn(string $mode): string => $CFG->dataroot . "/local_stackmatheditor-inputmode-{$mode}.txt";
$read = static fn(string $mode): string => get_config('local_stackmatheditor', 'inputmode_' . $mode) === $mode ? $mode : 'normal';

if (($argv[1] ?? '') === '--restore') {
    $said = [];
    foreach ($modes as $mode) {
        if (is_readable($marker($mode))) {
            $restore = trim((string) file_get_contents($marker($mode)));
            $left = $read($mode);
            set_config('inputmode_' . $mode, $restore === $mode ? $mode : 'normal', 'local_stackmatheditor');
            unlink($marker($mode));
            $said[] = "restored {$mode} = {$restore}: an interrupted run had left {$left}";
        }
    }
    echo ($said ? implode('; ', $said) : 'nothing to restore') . "\n";
    exit(0);
}
$mode = $argv[1] ?? '';
if (!in_array($mode, $modes, true)) {
    fwrite(STDERR, "Mode must be systems or chain.\n");
    exit(1);
}
$previous = $read($mode);
if (isset($argv[2])) {
    $value = $argv[2];
    if ($value !== $mode && $value !== 'normal') {
        fwrite(STDERR, "Value must be {$mode} or normal.\n");
        exit(1);
    }
    if (!file_exists($marker($mode)) && $value !== $previous) {
        file_put_contents($marker($mode), $previous);
    } else if (file_exists($marker($mode)) && trim((string) file_get_contents($marker($mode))) === $value) {
        unlink($marker($mode));
    }
    set_config('inputmode_' . $mode, $value, 'local_stackmatheditor');
}
echo $previous . "\n";
