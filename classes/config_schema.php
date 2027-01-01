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
 * The structure of one stored configuration (#153): which keys it has and what each may hold.
 *
 * A configuration is one level's JSON object: what a quiz or a question says itself. Every key is
 * optional, and a key that is absent inherits. The same contract holds wherever such an object
 * crosses a boundary:
 *   - saving (require_valid()): an object that breaks it is refused, nothing is written;
 *   - restoring a backup (import()): the parts that keep it are restored, the others are left out and
 *     named in the restore log; something that is no configuration at all, or of which nothing is
 *     left, is not restored;
 *   - reading (read()): only what keeps it reaches the pages, the browser and the web service.
 *     Nothing in the database is changed by reading.
 *
 * What each key means is decided elsewhere (definitions, config_manager); this class knows types,
 * known values and sizes only.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class config_schema {
    /**
     * Longest stored configuration, in bytes.
     *
     * One with every key and the modes of a thousand inputs is below it.
     */
    public const MAX_BYTES = 65535;

    /** Deepest nesting json_decode() accepts; the contract itself needs two levels. */
    private const MAX_DEPTH = 8;

    /** Problems named one by one in a message; the rest is counted. */
    private const MAX_NAMED = 10;

    /**
     * Toolbar groups of earlier versions, which old configurations and backups still carry.
     *
     * They are valid and kept where they are stored, but no button belongs to them any more, so
     * they are not delivered.
     */
    private const RETIRED_GROUPS = ['analysis_operators', 'constants_nature', 'hyperbolic', 'statistical_operators'];

    /**
     * Read a stored configuration: what the pages and the browser get to see.
     *
     * @param string|null $json Stored JSON.
     * @return array<string, mixed>|null The valid part, null when it is no configuration.
     */
    public static function read(?string $json): ?array {
        $decoded = self::decode($json);
        if ($decoded === null) {
            return null;
        }
        return array_diff_key(self::check($decoded)['config'], array_flip(self::RETIRED_GROUPS));
    }

    /**
     * A configuration from outside this site's own forms: a backup.
     *
     * @param string|null $json JSON of the backup.
     * @return array{json: ?string, problems: string[]} What to store - the original text when nothing
     *     is wrong with it, null when nothing can be stored - and what was left out. An object of
     *     which nothing valid is left is not an empty configuration: '{}' says "inherit
     *     everything", this says nothing, and must not replace a configuration that does.
     */
    public static function import(?string $json): array {
        if ($json === null || $json === '') {
            // A row without a configuration says nothing; older versions could store one.
            return ['json' => '{}', 'problems' => []];
        }
        if (strlen($json) > self::MAX_BYTES) {
            return ['json' => null, 'problems' => ['longer than ' . self::MAX_BYTES . ' bytes']];
        }
        $decoded = self::decode($json);
        if ($decoded === null) {
            return ['json' => null, 'problems' => ['not a JSON object']];
        }
        $checked = self::check($decoded);
        // A configuration of an earlier version is stored in the terms of this one.
        if (!$checked['problems'] && self::translate($decoded) === $decoded) {
            return ['json' => $json, 'problems' => []];
        }
        if (!$checked['problems']) {
            return ['json' => json_encode((object) $checked['config'], JSON_THROW_ON_ERROR), 'problems' => []];
        }
        return [
            'json' => $checked['config'] ? json_encode((object) $checked['config'], JSON_THROW_ON_ERROR) : null,
            'problems' => $checked['problems'],
        ];
    }

    /**
     * Refuse a configuration that breaks the contract, before it is written.
     *
     * @param mixed[] $config Configuration.
     * @return string Its JSON.
     * @throws \moodle_exception When a key, a value or the size is not allowed.
     */
    public static function require_valid(array $config): string {
        $config = self::translate($config);
        $problems = self::check($config)['problems'];
        $json = $problems ? '' : json_encode((object) $config, JSON_THROW_ON_ERROR);
        if (strlen($json) > self::MAX_BYTES) {
            $problems[] = 'longer than ' . self::MAX_BYTES . ' bytes';
        }
        if ($problems) {
            throw new \moodle_exception(
                'error_invalidconfiguration',
                'local_stackmatheditor',
                '',
                self::summary($problems)
            );
        }
        return $json;
    }

    /**
     * Problems as one line, with a bounded length.
     *
     * @param string[] $problems Problems.
     * @return string Text without markup.
     */
    public static function summary(array $problems): string {
        $named = array_slice($problems, 0, self::MAX_NAMED);
        $more = count($problems) - count($named);
        return implode('; ', $named) . ($more > 0 ? "; and {$more} more" : '');
    }

    /**
     * Decode JSON into the array of an object.
     *
     * @param string|null $json JSON.
     * @return mixed[]|null Null when it is too long, malformed, too deep or not an object.
     */
    private static function decode(?string $json): ?array {
        if ($json === null || $json === '' || strlen($json) > self::MAX_BYTES) {
            return null;
        }
        $decoded = json_decode($json, false, self::MAX_DEPTH);
        // PHP wrote the empty object as "[]" before 2026122300; any other list is no configuration.
        if (!($decoded instanceof \stdClass) && $decoded !== []) {
            return null;
        }
        $array = json_decode($json, true, self::MAX_DEPTH);
        return is_array($array) ? $array : null;
    }

    /**
     * Sort a configuration into what keeps the contract and what does not.
     *
     * @param mixed[] $config Decoded configuration.
     * @return array{config: array<string, mixed>, problems: string[]} The valid part and the problems.
     */
    private static function check(array $config): array {
        $config = self::translate($config);
        $groups = self::group_keys();
        $valid = [];
        $problems = [];
        foreach ($config as $key => $value) {
            $key = (string) $key;
            $clean = isset($groups[$key]) ? self::flag($value) : self::special($key, $value, $problems);
            if ($clean !== null) {
                $valid[$key] = $clean;
            } else if (!self::says_nothing($key, $value, isset($groups[$key]))) {
                $problems[] = self::printable($key);
            }
        }
        return ['config' => $valid, 'problems' => $problems];
    }

    /**
     * A configuration of an earlier version in the terms of this one.
     *
     * Up to 1.4 a level could say whether students may switch the editor off. "No" means the toolbar and
     * nothing else; "yes" said nothing that the level above did not say already. A value that was no
     * yes or no stays where it is and is named as a problem.
     *
     * @param mixed[] $config Decoded configuration.
     * @return mixed[]
     */
    public static function translate(array $config): array {
        if (!array_key_exists('_allowStudentToggle', $config)) {
            return $config;
        }
        $allowed = self::flag($config['_allowStudentToggle']);
        if ($allowed === null && $config['_allowStudentToggle'] !== null) {
            return $config;
        }
        unset($config['_allowStudentToggle']);
        if ($allowed === false && !isset($config['_inputMethods'])) {
            $config['_inputMethods'] = [input_methods::SOFTKEYBOARD];
        }
        return $config;
    }

    /**
     * The lists of variables; every name that is none is a problem of its own.
     *
     * @param mixed $value Stored lists.
     * @param string[] $problems Problems.
     * @return array<string, string[]>|null Null when no name is left.
     */
    private static function variables($value, array &$problems): ?array {
        $clean = variables::clean($value);
        foreach (is_array($value) ? $value : [] as $list => $names) {
            $kept = count($clean[$list] ?? []);
            if (!isset(variables::LISTS[$list]) || !is_array($names) || count($names) !== $kept) {
                $problems[] = '_variables.' . self::printable((string) $list);
            }
        }
        return $clean;
    }

    /**
     * Check one key that is not a toolbar group.
     *
     * @param string $key Key.
     * @param mixed $value Value.
     * @param string[] $problems Problems inside a valid value are added here.
     * @return mixed The value to use, null when there is none.
     */
    private static function special(string $key, $value, array &$problems) {
        return match ($key) {
            '_enabled' => self::flag($value),
            '_inputMethods' => input_methods::clean_list($value),
            '_defaultMethod' => input_methods::clean_name($value),
            '_variables' => self::variables($value, $problems),
            '_variableMode' => in_array($value, self::variable_modes(), true) ? $value : null,
            '_freetextEditor' => definitions::clean_freetext_editor($value),
            '_maxStructuredDimension' => self::dimension($value, $problems),
            '_inputModes' => self::map($key, $value, definitions::clean_input_modes($value), $problems),
            '_inputModeDefaults' => self::map($key, $value, definitions::clean_input_mode_defaults($value), $problems),
            default => null,
        };
    }

    /**
     * Does a value say "nothing stored here"? Then it is left out without being a problem.
     *
     * @param string $key Key.
     * @param mixed $value Value.
     * @param bool $group Whether the key is a toolbar group.
     * @return bool
     */
    private static function says_nothing(string $key, $value, bool $group): bool {
        $empty = [
            '_enabled' => [],
            '_inputMethods' => [],
            '_defaultMethod' => [''],
            '_variables' => is_array($value) ? [$value] : [],
            '_variableMode' => [],
            '_freetextEditor' => [''],
            '_maxStructuredDimension' => ['', false, 0, '0'],
            // A map without a valid entry: its entries are the problems, not the map.
            '_inputModes' => is_array($value) ? [$value] : [],
            '_inputModeDefaults' => is_array($value) ? [$value] : [],
        ];
        if ($value === null) {
            return $group || isset($empty[$key]);
        }
        return in_array($value, $empty[$key] ?? [], true);
    }

    /**
     * A yes/no value as this and earlier versions store it.
     *
     * @param mixed $value Value.
     * @return bool|null Null when it is neither.
     */
    private static function flag($value): ?bool {
        if (is_bool($value)) {
            return $value;
        }
        return in_array($value, [0, 1, '0', '1'], true) ? (bool) (int) $value : null;
    }

    /**
     * A chooser limit. One outside the range is used at its nearest end, as every read always did
     * (definitions::clean_max_dimension()), but it is named as a problem.
     *
     * @param mixed $value Value.
     * @param string[] $problems Problems.
     * @return int|null Null when it is no dimension.
     */
    private static function dimension($value, array &$problems): ?int {
        if (!is_int($value) && !(is_string($value) && preg_match('/^\d{1,9}$/', $value))) {
            return null;
        }
        $clean = definitions::clean_max_dimension($value);
        if ($clean !== null && $clean !== (int) $value) {
            $problems[] = '_maxStructuredDimension out of range';
        }
        return $clean;
    }

    /**
     * The valid entries of a map; every other entry is a problem of its own.
     *
     * @param string $key Key of the map.
     * @param mixed $value Stored map.
     * @param string[] $clean Its valid entries, name => value.
     * @param string[] $problems Problems.
     * @return array<string, string>|null Null when no entry is left.
     */
    private static function map(string $key, $value, array $clean, array &$problems): ?array {
        foreach (is_array($value) ? array_keys(array_diff_key($value, $clean)) : [] as $name) {
            $problems[] = $key . '.' . self::printable((string) $name);
        }
        return $clean ?: null;
    }

    /**
     * The toolbar groups, those of earlier versions included.
     *
     * @return array<string, int> Group key => anything.
     */
    private static function group_keys(): array {
        static $keys = null;
        // The keys are part of the code; only the labels depend on the language.
        $keys ??= array_flip(array_merge(array_keys(definitions::get_element_groups()), self::RETIRED_GROUPS));
        return $keys;
    }

    /**
     * The multiplication modes a configuration may name (the runtime uses STACK's own setting).
     *
     * @return string[] Modes.
     */
    private static function variable_modes(): array {
        return [
            definitions::VAR_SINGLE, definitions::VAR_MULTI,
            definitions::IMPLICIT_EXPLICIT_SINGLE, definitions::IMPLICIT_EXPLICIT_MULTI,
            definitions::IMPLICIT_SPACE_SINGLE, definitions::IMPLICIT_SPACE_MULTI,
            definitions::IMPLICIT_STACK,
        ];
    }

    /**
     * A key from outside, safe to show in a message or a log.
     *
     * @param string $key Key.
     * @return string At most 40 characters of letters, digits, "_" and "-"; others are "?".
     */
    private static function printable(string $key): string {
        return '"' . substr((string) preg_replace('/[^A-Za-z0-9_-]/', '?', $key), 0, 40) . '"';
    }
}
