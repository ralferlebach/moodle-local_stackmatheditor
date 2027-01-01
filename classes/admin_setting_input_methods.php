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
 * The input methods the site allows: at least one.
 *
 * "Without the editor" alone would be a way to switch the editor off that nobody finds again; it is
 * allowed all the same, because the activation above it is a setting of its own.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class admin_setting_input_methods extends \admin_setting_configmulticheckbox {
    /**
     * Store the ticked methods.
     *
     * @param mixed $data Submitted boxes.
     * @return string Empty when stored, else the error message.
     */
    public function write_setting($data) {
        if (is_array($data) && !array_filter($data)) {
            return get_string('error_noinputmethod', 'local_stackmatheditor');
        }
        $error = parent::write_setting($data);
        // The plugin overview remembers which methods are enabled.
        \core_plugin_manager::reset_caches();
        return $error;
    }
}
