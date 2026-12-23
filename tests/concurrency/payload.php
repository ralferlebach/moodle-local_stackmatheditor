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
 * What the writers of concurrent_save.php store.
 *
 * In a file of its own so that a unit test can hold it against the configuration schema
 * (config_schema_153_test): a payload the plugin refuses never gets as far as racing.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * One writer's configuration in one round: valid, and unlike every other writer's and round's.
 *
 * @param int $writer Number of the writer, from 0.
 * @param int $round Round, from 0.
 * @return array Configuration; the input name in _inputModes says who wrote it and when.
 */
function local_stackmatheditor_concurrency_payload(int $writer, int $round): array {
    return [
        '_enabled' => (bool) (($writer + $round) % 2),
        'brackets' => (bool) ($writer % 2),
        '_maxStructuredDimension' => 2 + ($writer + $round) % 19,
        '_inputModes' => ["w{$writer}r{$round}" => 'chain'],
    ];
}
