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

namespace smeinput_softkeyboard;

use local_stackmatheditor\input_method;

/**
 * The toolbar above the field: one button per symbol, in the groups of the settings.
 *
 * @package    smeinput_softkeyboard
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class method extends input_method {
    /**
     * Place in the choice.
     *
     * @return int
     */
    public function get_order(): int {
        return 10;
    }

    /**
     * Every kind of answer the editor works in.
     *
     * @param string $kind One of the KIND_* constants.
     * @return bool
     */
    public function supports(string $kind): bool {
        return true;
    }
}
