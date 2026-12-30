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

namespace local_stackmatheditor\plugininfo;

use local_stackmatheditor\input_methods;

/**
 * Subplugin type "smeinput": the input methods of the editor.
 *
 * The plugin overview shows a method as enabled where the site allows it, and switching it there is the
 * same setting: there is one place that says what is allowed.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class smeinput extends \core\plugininfo\base {
    /**
     * Methods can be switched off one by one.
     *
     * @return bool
     */
    public static function plugintype_supports_disabling(): bool {
        return true;
    }

    /**
     * The methods the site allows.
     *
     * @return array<string, string> Name => name.
     */
    public static function get_enabled_plugins(): array {
        $methods = array_diff(input_methods::site_allowed(), [input_methods::NONE]);
        return array_combine($methods, $methods);
    }

    /**
     * Allow or withdraw a method for the site.
     *
     * @param string $pluginname Method.
     * @param int $enabled 1 to allow it, 0 to withdraw it.
     * @return bool Whether something changed.
     */
    public static function enable_plugin(string $pluginname, int $enabled): bool {
        $changed = input_methods::allow_on_site($pluginname, (bool) $enabled);
        if ($changed) {
            \core_plugin_manager::reset_caches();
        }
        return $changed;
    }

    /**
     * The settings are the parent's.
     *
     * @return \moodle_url
     */
    public static function get_manage_url(): \moodle_url {
        return new \moodle_url('/admin/settings.php', ['section' => 'local_stackmatheditor']);
    }

    /**
     * The link of a method in the plugin overview: where it is switched on and off.
     *
     * @return \moodle_url
     */
    public function get_settings_url(): \moodle_url {
        return self::get_manage_url();
    }

    /**
     * A method holds no data; without it the others and the STACK input remain.
     *
     * @return bool
     */
    public function is_uninstall_allowed(): bool {
        return true;
    }
}
