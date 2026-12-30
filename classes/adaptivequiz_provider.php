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

namespace local_stackmatheditor;

/**
 * The installed mod_adaptivequiz and where it keeps an activity's question pool.
 *
 * mod_adaptivequiz is optional. Whether it is there and what it can do follows from its installed
 * version and its own classes; the request path never asks the database for its schema.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class adaptivequiz_provider {
    /** The module's upgrade step that created {adaptivequiz_qbank}. */
    private const ITEM_BANK_VERSION = 2026030100;

    /** The class of the module that links question banks; there is none in the versions up to 2.5. */
    private const ITEM_BANK_CLASS = '\\mod_adaptivequiz\\item_bank';

    /**
     * Is the module installed?
     *
     * @return bool
     */
    public static function is_installed(): bool {
        return (int) get_config('mod_adaptivequiz', 'version') > 0;
    }

    /**
     * Does the installed module link whole question banks (2.6, Moodle 5.0 and later)?
     *
     * Its version alone does not say so: other branches of the module count on without question banks.
     *
     * @return bool
     */
    public static function has_item_banks(): bool {
        return (int) get_config('mod_adaptivequiz', 'version') >= self::ITEM_BANK_VERSION
            && class_exists(self::ITEM_BANK_CLASS);
    }
}
