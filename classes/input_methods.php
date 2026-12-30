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
 * Which input methods a student may choose from (1.5).
 *
 * Site, quiz and question each say what they allow. What applies is what every level allows, so no
 * level can bring back what a level above took away. "none" is the STACK input without the editor; it is
 * no subplugin. When nothing is left - or only "none" - the student gets the plain STACK input.
 *
 * A method that is not installed here, from a backup of another site for example, is passed over.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class input_methods {
    /** The plain STACK input without the editor. */
    public const NONE = 'none';

    /** The toolbar with buttons, the method of the versions before 1.5. */
    public const SOFTKEYBOARD = 'softkeyboard';

    /** What a site allows unless it says otherwise: what 1.4 did. */
    public const SITE_DEFAULT = [self::NONE, self::SOFTKEYBOARD];

    /** Longest list a configuration may hold. */
    private const MAX_METHODS = 20;

    /**
     * The installed input methods, in the order of the choice.
     *
     * @return array<string, input_method> Name => method.
     */
    public static function installed(): array {
        $methods = [];
        foreach (array_keys(\core_component::get_plugin_list('smeinput')) as $name) {
            $class = '\\smeinput_' . $name . '\\method';
            if (is_subclass_of($class, input_method::class)) {
                $methods[$name] = new $class();
            }
        }
        uasort($methods, static fn(input_method $a, input_method $b): int => $a->get_order() <=> $b->get_order());
        return $methods;
    }

    /**
     * Every name a level may allow here: "none" and the installed methods, in the order of the choice.
     *
     * @return string[]
     */
    public static function names(): array {
        return array_merge([self::NONE], array_keys(self::installed()));
    }

    /**
     * Name => label of everything that can be allowed.
     *
     * @return array<string, string>
     */
    public static function labels(): array {
        $labels = [self::NONE => get_string('inputmethod_none', 'local_stackmatheditor')];
        foreach (self::installed() as $name => $method) {
            $labels[$name] = $method->get_name();
        }
        return $labels;
    }

    /**
     * A stored list of methods.
     *
     * @param mixed $value Value of _inputMethods.
     * @return string[]|null Names without repetition, null when the value is no such list. A name that is
     *     not installed here stays: the list is the author's.
     */
    public static function clean_list($value): ?array {
        if (!is_array($value) || !$value || count($value) > self::MAX_METHODS) {
            return null;
        }
        foreach ($value as $name) {
            if (self::clean_name($name) === null) {
                return null;
            }
        }
        return array_values(array_unique($value));
    }

    /**
     * A stored name of a method.
     *
     * @param mixed $value Value.
     * @return string|null Null when it cannot be a name.
     */
    public static function clean_name($value): ?string {
        return is_string($value) && preg_match('/^[a-z][a-z0-9]{0,29}$/', $value) ? $value : null;
    }

    /**
     * What the site allows.
     *
     * @return string[] Installed methods in the order of the choice; possibly none.
     */
    public static function site_allowed(): array {
        $stored = get_config('local_stackmatheditor', 'allowedmethods');
        $allowed = $stored === false ? self::SITE_DEFAULT : array_map('trim', explode(',', (string) $stored));
        return array_values(array_intersect(self::names(), $allowed));
    }

    /**
     * Allow or withdraw a method for the whole site (plugin overview, command line).
     *
     * @param string $name Method.
     * @param bool $allow Allow it.
     * @return bool Whether something changed.
     */
    public static function allow_on_site(string $name, bool $allow): bool {
        $before = self::site_allowed();
        $after = $allow ? array_merge($before, [$name]) : array_diff($before, [$name]);
        $after = array_values(array_intersect(self::names(), $after));
        if ($after === $before) {
            return false;
        }
        set_config('allowedmethods', implode(',', $after ?: [self::NONE]), 'local_stackmatheditor');
        return true;
    }

    /**
     * What both levels allow.
     *
     * @param string[] $above What the level above allows.
     * @param string[]|null $own What this level says; null when it says nothing.
     * @return string[] In the order of the level above.
     */
    public static function restrict(array $above, ?array $own): array {
        return $own === null ? $above : array_values(array_intersect($above, $own));
    }

    /**
     * What applies with a configuration that config_manager has merged.
     *
     * config_manager keeps, for _inputMethods, what all of its levels allow.
     *
     * @param mixed[] $config Merged configuration.
     * @return array{allowed: string[], start: string} Methods in the order of the choice, and the one an
     *     editor starts with. Without a method the list is ['none'].
     */
    public static function resolve(array $config): array {
        $own = $config['_inputMethods'] ?? null;
        // An empty list is what config_manager leaves when the levels have nothing in common; it is not "says
        // nothing", as an empty list in a stored configuration would be.
        $allowed = self::restrict(self::site_allowed(), $own === [] ? [] : self::clean_list($own));
        if (!$allowed) {
            $allowed = [self::NONE];
        }
        $wanted = [
            self::clean_name($config['_defaultMethod'] ?? null),
            self::clean_name(get_config('local_stackmatheditor', 'defaultmethod') ?: null),
            self::SOFTKEYBOARD,
        ];
        foreach ($wanted as $name) {
            if ($name !== null && in_array($name, $allowed, true)) {
                return ['allowed' => $allowed, 'start' => $name];
            }
        }
        // None of the wishes is allowed: the first real method, and "none" only when it is all there is.
        $methods = array_values(array_diff($allowed, [self::NONE]));
        return ['allowed' => $allowed, 'start' => $methods[0] ?? self::NONE];
    }

    /**
     * What a level stores for the methods when its form is saved.
     *
     * A form shows what the level above allows. Everything ticked says nothing and is not stored, so the
     * level keeps following the one above. A method of an earlier choice that the level above does not
     * allow at the moment was not in the form; it is kept.
     *
     * @param string[]|null $existing The level's stored list, null when it has none.
     * @param string[] $above What the level above allows.
     * @param string[]|null $submitted What the form sent, null when it had no such field.
     * @return string[]|null The list to store, or null to follow the level above.
     */
    public static function to_store(?array $existing, array $above, ?array $submitted): ?array {
        if ($submitted === null) {
            return $existing;
        }
        $submitted = array_values(array_intersect($above, $submitted));
        if (!$submitted) {
            return $existing;
        }
        $hidden = array_values(array_diff($existing ?? [], $above));
        if (!$hidden && $submitted === array_values($above)) {
            return null;
        }
        return array_merge($submitted, $hidden);
    }

    /**
     * What the browser needs to know about the methods of a page.
     *
     * @param string[] $names Methods some field of the page may use.
     * @return array<string, array<string, mixed>> Name => module, label, kinds, config and strings.
     */
    public static function export_for_js(array $names): array {
        $export = [];
        foreach (self::installed() as $name => $method) {
            if (!in_array($name, $names, true)) {
                continue;
            }
            $kinds = [input_method::KIND_LINE, input_method::KIND_LINES, input_method::KIND_FREETEXT];
            $export[$name] = [
                'module' => $method->get_amd_module(),
                'label' => $method->get_name(),
                'kinds' => array_values(array_filter($kinds, [$method, 'supports'])),
                'config' => (object) $method->get_js_config(),
                'strings' => (object) $method->get_js_strings(),
            ];
        }
        return $export;
    }
}
