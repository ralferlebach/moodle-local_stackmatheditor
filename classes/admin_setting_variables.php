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
 * A line with names of variables, checked like the one in the configuration form.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class admin_setting_variables extends \admin_setting_configtext {
    /**
     * Validate the submitted value.
     *
     * @param string $data Submitted value.
     * @return bool|string True when valid, else the error message.
     */
    public function validate($data) {
        $list = str_ends_with($this->name, 'second') ? 'second' : 'first';
        return variables::problem($data, $list) ?? true;
    }
}
