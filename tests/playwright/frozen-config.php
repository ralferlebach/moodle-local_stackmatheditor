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
 * CLI for behat_frozen_96.spec.js: the server-side steps of the removed configure_toolbar.feature.
 *
 *     php frozen-config.php enable-group <cmid> <group label>   quiz-level config with that group on
 *     php frozen-config.php has-override <qbeid>                prints 1 when a question-level record exists
 *     php frozen-config.php reset <cmid>                        removes every record of the quiz
 *
 * The first two do what the Behat steps "the quiz-level config has :groupname enabled" and "the
 * question-level config for :questionname should override the quiz default" did (5251061^). For
 * disposable test sites only.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(getenv('SME_MOODLE_CONFIG') ?: __DIR__ . '/../../../../config.php');

[$command, $arg1, $arg2] = [$argv[1] ?? '', $argv[2] ?? '', $argv[3] ?? ''];
switch ($command) {
    case 'enable-group':
        $groupkey = null;
        foreach (\local_stackmatheditor\definitions::get_element_groups() as $key => $group) {
            if ($key === $arg2 || strpos((string) ($group['label'] ?? ''), $arg2) !== false) {
                $groupkey = $key;
                break;
            }
        }
        if (!$groupkey) {
            fwrite(STDERR, "Unknown toolbar group: {$arg2}\n");
            exit(1);
        }
        $config = \local_stackmatheditor\config_manager::get_quiz_default((int) $arg1)
            ?? \local_stackmatheditor\config_manager::get_instance_base_config();
        $config[$groupkey] = true;
        \local_stackmatheditor\config_manager::save_quiz_default((int) $arg1, $config);
        echo "ok\n";
        break;
    case 'has-override':
        echo $DB->record_exists('local_stackmatheditor', ['questionbankentryid' => (int) $arg1]) ? "1\n" : "0\n";
        break;
    case 'reset':
        $DB->delete_records('local_stackmatheditor', ['cmid' => (int) $arg1]);
        echo "ok\n";
        break;
    default:
        fwrite(STDERR, "usage: frozen-config.php enable-group|has-override|reset ...\n");
        exit(2);
}
