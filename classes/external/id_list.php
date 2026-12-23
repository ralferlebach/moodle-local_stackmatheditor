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

namespace local_stackmatheditor\external;

/**
 * The contract of the id lists the AJAX functions accept (#155).
 *
 * A caller asks about the questions or slots of one quiz page. The list is measured before
 * anything is read from the database, and it is worked on without duplicates.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class id_list {
    /**
     * Most items one call may ask about, duplicates included.
     *
     * Far above the questions of a real quiz - Moodle sets no maximum, and a page that shows even
     * a few hundred STACK questions is not usable -, and below the limits databases have for the
     * values of one IN list. A caller with more items asks in several calls.
     */
    public const MAX_ITEMS = 1000;

    /**
     * Refuse a list that is too long, before it costs anything.
     *
     * @param mixed[] $items Items as the caller sent them.
     * @param string $name Parameter name, for the message.
     * @return void
     * @throws \invalid_parameter_exception When there are more than MAX_ITEMS.
     */
    public static function require_length(array $items, string $name): void {
        if (count($items) > self::MAX_ITEMS) {
            throw new \invalid_parameter_exception(
                $name . ': ' . count($items) . ' items, at most ' . self::MAX_ITEMS . ' per call'
            );
        }
    }

    /**
     * The distinct positive ids of a list, in the order given.
     *
     * @param mixed[] $items Ids.
     * @return int[] Ids.
     */
    public static function distinct(array $items): array {
        $ids = array_map('intval', $items);
        return array_values(array_unique(array_filter($ids, static fn(int $id): bool => $id > 0)));
    }
}
