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

namespace smeinput_flick;

use local_stackmatheditor\input_method;

/**
 * Keys with up to nine characters: a tap writes the one in the middle, a flick one of the eight around it.
 *
 * @package    smeinput_flick
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class method extends input_method {
    /** The texts the browser needs. */
    private const JS_STRINGS = [
        'abc_desc', 'choices', 'clear_selection', 'controller_connected',
        'controller_unsupported', 'copy', 'delete', 'delete_equation',
        'delete_row', 'done', 'expand', 'flick',
        'flick_desc', 'keys', 'move_down', 'move_end',
        'move_left', 'move_right', 'move_start', 'move_up',
        'new_equation', 'new_row', 'new_row_above', 'new_row_below',
        'open', 'paste', 'redo', 'refused',
        'select_all', 'select_left', 'select_right', 'shift',
        'space', 'tab_abc', 'tab_fx', 'tab_mat',
        'tab_more', 'tab_num', 'tab_rel', 'tabs',
        'undo', 'wraps_hint',
    ];

    /**
     * Place in the choice.
     *
     * @return int
     */
    public function get_order(): int {
        return 20;
    }

    /**
     * One line and several lines; free text and the formula dialog keep the toolbar.
     *
     * @param string $kind One of the KIND_* constants.
     * @return bool
     */
    public function supports(string $kind): bool {
        return in_array($kind, [self::KIND_LINE, self::KIND_LINES], true);
    }

    /**
     * Every text of the surface; it is drawn by the browser.
     *
     * @return array<string, string> String identifier => text.
     */
    public function get_js_strings(): array {
        $strings = [];
        foreach (self::JS_STRINGS as $key) {
            $strings[$key] = get_string($key, 'smeinput_flick');
        }
        return $strings;
    }
}
