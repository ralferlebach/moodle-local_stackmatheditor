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
 * Check a site after it has been upgraded from the previous release (#73, #85, #87).
 *
 * The configuration the old version stored means the same afterwards; what the old version could
 * leave behind - rows of deleted activities, duplicate rows for one scope - is gone, so the site
 * holds the same invariants a fresh install keeps; and the observers work without a cache purge.
 *
 * Usage: php verify_after.php /path/to/moodle
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// This script runs from a checkout outside the Moodle tree and is told where Moodle is, so the
// usual literal config.php path cannot be used; the sniff that expects it is off for this file.
// phpcs:disable moodle.Files.MoodleInternal.MoodleInternalGlobalState
// Command line only (#110): refused before any argument, path, file or database is touched.
// Moodle's own CLI check comes later, inside config.php, and this script decides which
// config.php that is.
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit(1);
}
define('CLI_SCRIPT', true);

$moodle = $argv[1] ?? '';
$config = is_file($moodle . '/config.php') ? $moodle . '/config.php' : $moodle . '/../config.php';
require($config);
require_once($CFG->libdir . '/testing/generator/lib.php');
require_once($CFG->dirroot . '/course/lib.php');

use local_stackmatheditor\config_manager;
use local_stackmatheditor\data_maintenance;
use local_stackmatheditor\definitions;
use local_stackmatheditor\input_methods;

$failures = 0;

/**
 * Report one check.
 *
 * @param bool $ok Whether it holds.
 * @param string $what What was checked.
 * @return void
 */
function check(bool $ok, string $what): void {
    global $failures;
    echo ($ok ? '  ok   ' : '  FAIL ') . $what . "\n";
    if (!$ok) {
        $failures++;
    }
}

$plugin = new stdClass();
require($CFG->dirroot . '/local/stackmatheditor/version.php');
$installed = (int) get_config('local_stackmatheditor', 'version');
$state = json_decode((string) @file_get_contents($CFG->dataroot . '/sme-upgrade-state.json'), true);

echo "Installed version after the upgrade: {$installed}\n";
check($installed === (int) $plugin->version, 'the upgrade reached the version on disk');
check(is_array($state), 'the state of seed_before.php is there');
$state = (array) $state;
$quiza = (int) ($state['quiza'] ?? 0);

// What the old version stored still means the same.
check(config_manager::get_effective_enabled($quiza), 'quiz A keeps its editor');
check(!config_manager::get_effective_enabled($quiza, 7001), 'its question override keeps it off (the newer row)');
$global = config_manager::get_config(9002, 7002);
check(!empty($global['trigonometry']), 'the global question default still reaches another quiz');

// What the old version could leave behind is gone (#85, #87).
// Which release the site came from decides which leftovers it can have: before 2026100800 nothing
// removed the configuration of a deleted quiz (#85); from 2026100800 on the observer does.
$legacybase = ($state['before'] ?? 0) < 2026100800;
echo 'Previous release: ' . ($state['before'] ?? 'unknown')
    . ($legacybase ? ' (before the #85 fix)' : ' (with the #85 fix)') . "\n";
if ($legacybase) {
    check(($state['leftover'] ?? 0) > 0, 'the deleted quiz had left rows before the upgrade (the case is real)');
} else {
    check(($state['leftover'] ?? -1) === 0, 'the previous release already removed the deleted quiz\'s rows itself');
}
check(
    $DB->count_records('local_stackmatheditor', ['cmid' => $state['quizb'] ?? -1]) === 0,
    'the rows of the quiz deleted before the upgrade are gone'
);
if ($legacybase) {
    check(
        $DB->count_records('local_stackmatheditor', ['cmid' => 987654]) === 0,
        'the row of a course module that never existed is gone'
    );
}
check($DB->record_exists('local_stackmatheditor', ['id' => $state['newer'] ?? -1]), 'the newer row of the question scope stays');
if ($state['before'] < 2026100801) {
    check(($state['older'] ?? 0) > 0, 'the scope had two rows before the upgrade (the case is real)');
    check(!$DB->record_exists('local_stackmatheditor', ['id' => $state['older'] ?? -1]), 'the older row is gone');
} else {
    check(($state['older'] ?? -1) === 0, 'the previous release already refuses a second row');
}

// The invariants a fresh install keeps by itself.
check(data_maintenance::find_orphans() === [], 'no row without a module context');
// The schema of a fresh install: the quiz default stored as 0, one row per scope enforced by a
// unique index.
$smecolumn = $DB->get_columns('local_stackmatheditor', false)['questionbankentryid'];
check($smecolumn->not_null && (string) $smecolumn->default_value === '0', 'questionbankentryid is NOT NULL, default 0');
check(
    $DB->get_manager()->index_exists(
        new xmldb_table('local_stackmatheditor'),
        new xmldb_index('cmid_qbeid_uix', XMLDB_INDEX_UNIQUE, ['cmid', 'questionbankentryid'])
    ),
    'the scope index is unique'
);
check($DB->count_records('local_stackmatheditor', ['questionbankentryid' => 0]) === 1, 'quiz A keeps its one default (0)');
check(data_maintenance::find_duplicate_scopes() === [], 'one row per scope');
check($DB->count_records('local_stackmatheditor') === 3, 'quiz default, question override, global default: three rows');

// The observers work right after the upgrade, without a manual cache purge (#85).
set_config('coursebinenable', 0, 'tool_recyclebin');
$gen = new testing_data_generator();
$quizc = get_coursemodule_from_instance(
    'quiz',
    $gen->create_module('quiz', ['course' => $state['course'] ?? SITEID])->id
);
$DB->insert_record('local_stackmatheditor', (object) [
    'cmid' => $quizc->id, 'questionbankentryid' => config_manager::QUIZ_DEFAULT, 'allowed_elements' => '{"_enabled":true}',
    'usermodified' => 2, 'timecreated' => time(), 'timemodified' => time(),
]);
course_delete_module((int) $quizc->id);
check(
    $DB->count_records('local_stackmatheditor', ['cmid' => $quizc->id]) === 0,
    'deleting a quiz after the upgrade removes its configuration'
);

// Running the repair again changes nothing: the upgrade step left nothing to do.
check(
    data_maintenance::delete_orphans() === 0 && data_maintenance::repair_duplicates() === 0,
    'a second repair finds nothing'
);

// The 1.3 settings arrive with defaults that change nothing.
check(input_methods::site_allowed() === ['none', 'softkeyboard'], 'the student switch stays allowed, Flick is not (#73, 1.5)');
check(definitions::get_instance_max_dimension() === 5, 'the chooser limit stays at 5 (#76)');
check(
    input_methods::resolve(config_manager::get_quiz_default($quiza) ?? [])['allowed'] === ['none', 'softkeyboard'],
    'quiz A offers the switch as before'
);
check(get_config('local_stackmatheditor', 'allowstudenttoggle') === false, 'the old setting is gone');
check(
    !array_diff(['numbers', 'letters'], explode(',', (string) get_config('local_stackmatheditor', 'default_groups'))),
    'digits and letters are on for input methods with keys of their own'
);

// A site that has the plugin must not have lost its activation mode.
check((int) get_config('local_stackmatheditor', 'enabled') === 2, 'the activation mode survived');

// Every setting the site had stored keeps its value (#171), the version number apart: an upgrade
// changes no site's behaviour, also where a fresh install would write another default today.
// Two are apart: the switch became the input methods, and two groups were added (1.5, checked above).
$had = array_diff_key(
    (array) ($state['settings'] ?? []),
    ['version' => true, 'allowstudenttoggle' => true, 'default_groups' => true]
);
check(count($had) > 5, 'the state holds the settings from before the upgrade');
if (isset($state['settings']['default_groups'])) {
    $lost = array_diff(
        explode(',', $state['settings']['default_groups']),
        explode(',', (string) get_config('local_stackmatheditor', 'default_groups'))
    );
    check($lost === [], 'every symbol group that was on is still on');
}
$changed = [];
foreach ($had as $name => $value) {
    $now = get_config('local_stackmatheditor', $name);
    if ($now !== $value) {
        $changed[] = $name . ': ' . var_export($value, true) . ' became ' . var_export($now, true);
    }
}
check($changed === [], count($had) . ' stored settings keep their value' . ($changed ? ': ' . implode(', ', $changed) : ''));

// And every setting of the settings page has a stored value: a new one the default a fresh install
// writes, an earlier one the same default as well, as the seed changed none of them. Two are apart:
// the activation mode the seed did change, and the norm function (#171), whose default was "norm"
// and is empty now.
require_once($CFG->libdir . '/adminlib.php');
// The settings file adds its page only for a user with site configuration rights.
\core\session\manager::set_user(get_admin());
$settingspage = admin_get_root(true, false)->locate('local_stackmatheditor');
check($settingspage instanceof admin_settingpage, 'the settings page is there');
$differs = [];
$compared = 0;
$normdefault = null;
foreach ($settingspage->settings as $setting) {
    if ($setting->plugin !== 'local_stackmatheditor' || $setting->name === 'enabled') {
        continue;
    }
    if ($setting->name === 'normfunction') {
        $normdefault = $setting->get_defaultsetting();
        continue;
    }
    $compared++;
    $stored = $setting->get_setting();
    $default = $setting->get_defaultsetting();
    // A multiselect stores a list; its order does not matter.
    $normal = function ($value) {
        if (!is_array($value)) {
            return (string) $value;
        }
        $value = array_map('strval', array_values($value));
        sort($value);
        return implode(',', $value);
    };
    if ($stored === null || $normal($stored) !== $normal($default)) {
        $differs[] = $setting->name . '=' . var_export($stored, true)
            . ' (fresh install: ' . var_export($default, true) . ')';
    }
}
check(
    $compared > 5 && $differs === [],
    "the other {$compared} settings have the value of a fresh install" . ($differs ? ': ' . implode(', ', $differs) : '')
);

// The norm function (#171): what the site had goes on being used, whatever the vector format; only
// a fresh install - or a site that empties the field - follows the vector format.
$norm = (string) ($state['settings']['normfunction'] ?? '');
if ($norm !== '' || ($state['before'] ?? 0) < 2026122700) {
    check($norm !== '', "the previous release had a norm function stored: '{$norm}'");
} else {
    // 1.4.0 already left the field empty: the vector format decides, before the upgrade and after it.
    check(array_key_exists('normfunction', $state['settings'] ?? []), 'the previous release had left the norm function empty');
}
$format = get_config('local_stackmatheditor', 'vectorformat');
foreach (['list' => 'Length', 'matrix' => 'norm'] as $vectors => $automatic) {
    set_config('vectorformat', $vectors, 'local_stackmatheditor');
    set_config('normfunction', $norm, 'local_stackmatheditor');
    $wanted = $norm !== '' ? $norm : $automatic;
    check(definitions::get_norm_function() === $wanted, "vectors as {$vectors}: the stored '{$norm}' goes on writing {$wanted}");
    set_config('normfunction', '', 'local_stackmatheditor');
    check(definitions::get_norm_function() === $automatic, "vectors as {$vectors}: an emptied field gives {$automatic}");
}
set_config('vectorformat', $format, 'local_stackmatheditor');
set_config('normfunction', $norm, 'local_stackmatheditor');
check($normdefault === '', 'the default of a fresh install is empty');

echo $failures ? "{$failures} check(s) failed.\n" : "Upgrade verified.\n";
exit($failures ? 1 : 0);
