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
 * Turn the seed's JSON hand-over into KEY=value lines, after strict validation (CI-03).
 *
 * The seeds (seed.php, seed_adaptivequiz.php) write what the tests need as a JSON object to a file
 * of its own (--json=FILE); their output on stdout and stderr is diagnosis only. This script reads
 * that file and prints one KEY=value line per entry - the format of $GITHUB_ENV and of a
 * `while IFS= read -r line; do export "$line"; done` loop. Nothing is sourced or evaluated.
 *
 * Rules (exit 2 and nothing printed when one is broken):
 *   - the file holds one JSON object;
 *   - every key is SME_ followed by capitals, digits and underscores (at most 64 characters);
 *   - every value is a string or an integer of letters, digits, space and . _ : / @ ! + = , % -
 *     (at most 512 characters): no quote, dollar, backtick, semicolon, pipe, ampersand, angle
 *     bracket, backslash or line break can reach a shell or $GITHUB_ENV;
 *   - every key named by --require=KEY,KEY is present and neither empty nor 0.
 *
 * Usage: php seed-env.php FILE [--require=SME_A,SME_B]
 *
 * Not a Moodle script: it needs no site and loads no config.php.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// Standalone script, not a file included by Moodle, so a MOODLE_INTERNAL check would be wrong.
// phpcs:disable moodle.Files.MoodleInternal.MoodleInternalGlobalState
// Command line only (#110): refused before any argument or file is touched.
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit(1);
}

$args = array_slice($argv, 1);
$file = null;
$required = [];
foreach ($args as $arg) {
    if (strpos($arg, '--require=') === 0) {
        $required = array_values(array_filter(array_map('trim', explode(',', substr($arg, strlen('--require='))))));
    } else if ($file === null) {
        $file = $arg;
    } else {
        fwrite(STDERR, "seed-env: unexpected argument {$arg}\n");
        exit(2);
    }
}
if ($file === null || !is_readable($file)) {
    fwrite(STDERR, "seed-env: no readable hand-over file (usage: php seed-env.php FILE [--require=KEY,...])\n");
    exit(2);
}
$data = json_decode((string) file_get_contents($file), true);
if (!is_array($data) || array_is_list($data) && $data !== []) {
    fwrite(STDERR, "seed-env: {$file} is not one JSON object\n");
    exit(2);
}
$errors = [];
$lines = [];
foreach ($data as $key => $value) {
    if (!is_string($key) || !preg_match('/^SME_[A-Z0-9_]{1,60}$/', $key)) {
        $errors[] = 'key not allowed: ' . json_encode($key);
        continue;
    }
    if (!is_int($value) && !is_string($value)) {
        $errors[] = "{$key}: value is neither a string nor an integer";
        continue;
    }
    $value = (string) $value;
    if (!preg_match('~^[A-Za-z0-9 ._:/@!+=,%-]{0,512}$~', $value)) {
        $errors[] = "{$key}: value has characters that are not allowed";
        continue;
    }
    $lines[] = "{$key}={$value}";
}
foreach ($required as $key) {
    if (!array_key_exists($key, $data) || (string) $data[$key] === '' || (string) $data[$key] === '0') {
        $errors[] = "required key missing or empty: {$key}";
    }
}
if ($errors) {
    fwrite(STDERR, "seed-env: {$file} refused:\n  " . implode("\n  ", $errors) . "\n");
    exit(2);
}
echo $lines ? implode("\n", $lines) . "\n" : '';
