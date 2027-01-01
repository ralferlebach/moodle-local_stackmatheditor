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
 * The variables a question offers on the keys of an input method (1.5).
 *
 * Up to five come first, up to four more are behind them. The names are STACK's: what the question calls
 * "Kosten" is "Kosten" here. A Greek letter may be written as a letter; it is stored under its Maxima name.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class variables {
    /** The two lists and how many names each may hold. */
    public const LISTS = ['first' => 5, 'second' => 4];

    /** Longest name. */
    private const MAX_LENGTH = 40;

    /** Most suggestions shown to the author. */
    private const MAX_SUGGESTIONS = 20;

    /**
     * Greek letters as typed, and what Maxima calls them.
     *
     * @return array<string, string> Letter => name.
     */
    private static function greek_letters(): array {
        $lower = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'mu',
            'nu', 'xi', null, 'pi', 'rho', null, 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega'];
        $known = definitions::get_greek();
        $letters = ['ϕ' => 'phi', 'ϵ' => 'epsilon', 'ϑ' => 'theta'];
        foreach ($lower as $index => $name) {
            if ($name === null) {
                continue;
            }
            $letters[mb_chr(0x3B1 + $index)] = $name;
            if (in_array(ucfirst($name), $known, true)) {
                $letters[mb_chr(0x391 + $index)] = ucfirst($name);
            }
        }
        return $letters;
    }

    /**
     * One name.
     *
     * @param mixed $value Name as typed or stored.
     * @return string|null The identifier STACK reads, null when it is none.
     */
    public static function clean_name($value): ?string {
        if (!is_string($value)) {
            return null;
        }
        $name = strtr(trim($value), self::greek_letters());
        if (strlen($name) > self::MAX_LENGTH || !preg_match('/^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/', $name)) {
            return null;
        }
        // A function or a word of the syntax is no variable.
        $words = array_merge(definitions::get_reserved_words(), definitions::get_functions());
        return in_array($name, $words, true) ? null : $name;
    }

    /**
     * Stored lists.
     *
     * @param mixed $value Value of _variables, or the lists of a form.
     * @return array{first: string[], second: string[]}|null Null when there is no valid name in it.
     */
    public static function clean($value): ?array {
        if (!is_array($value)) {
            return null;
        }
        $clean = [];
        $seen = [];
        foreach (self::LISTS as $list => $max) {
            $names = [];
            foreach (is_array($value[$list] ?? null) ? $value[$list] : [] as $entry) {
                $name = self::clean_name($entry);
                if ($name !== null && !isset($seen[$name]) && count($names) < $max) {
                    $seen[$name] = true;
                    $names[] = $name;
                }
            }
            $clean[$list] = $names;
        }
        return $seen ? $clean : null;
    }

    /**
     * The names in one line of a form or a setting.
     *
     * @param string $text Names, separated by commas, semicolons or spaces.
     * @return string[] As typed.
     */
    public static function split(string $text): array {
        return array_values(array_filter(preg_split('/[\s,;]+/u', $text) ?: [], static fn(string $part): bool => $part !== ''));
    }

    /**
     * What is wrong with a line of names, for the author.
     *
     * @param string $text Line of a form.
     * @param string $list "first" or "second".
     * @return string|null Message, null when every name can be used.
     */
    public static function problem(string $text, string $list): ?string {
        $names = self::split($text);
        foreach ($names as $name) {
            if (self::clean_name($name) === null) {
                return get_string('error_variablename', 'local_stackmatheditor', s(\core_text::substr($name, 0, 40)));
            }
        }
        $max = self::LISTS[$list];
        return count($names) > $max ? get_string('error_variablecount', 'local_stackmatheditor', $max) : null;
    }

    /**
     * What the site offers.
     *
     * @return array{first: string[], second: string[]}
     */
    public static function site(): array {
        $lists = [];
        foreach (array_keys(self::LISTS) as $list) {
            $lists[$list] = self::split((string) get_config('local_stackmatheditor', 'variables' . $list));
        }
        return self::clean($lists) ?? ['first' => [], 'second' => []];
    }

    /**
     * What applies with a merged configuration: the lists of the most specific level that has some.
     *
     * @param mixed[] $config Merged configuration.
     * @return array{first: string[], second: string[]}
     */
    public static function resolve(array $config): array {
        return self::clean($config['_variables'] ?? null) ?? self::site();
    }

    /**
     * Names the question works with, as a suggestion to its author.
     *
     * Only for the settings page of who may edit the question: the names can come from its hidden parts.
     * They are identifiers of the question variables and the teacher's answers that are not assigned
     * there, not called as a function and not a word of Maxima.
     *
     * @param int $questionid STACK question.
     * @return string[]
     */
    public static function suggestions(int $questionid): array {
        global $DB;
        if ($questionid <= 0) {
            return [];
        }
        $texts = [(string) $DB->get_field('qtype_stack_options', 'questionvariables', ['questionid' => $questionid])];
        foreach ($DB->get_fieldset_select('qtype_stack_inputs', 'tans', 'questionid = ?', [$questionid]) as $answer) {
            $texts[] = (string) $answer;
        }
        // Comments and texts are no formulas.
        $text = preg_replace(['~/\*.*?\*/~s', '~"(?:[^"\\\\]|\\\\.)*"~s'], ' ', implode(";\n", $texts)) ?? '';
        preg_match_all('/(?<![A-Za-z0-9_%])([A-Za-z][A-Za-z0-9_]*)\s*:(?!=)/', $text, $assigned);
        preg_match_all('/(?<![A-Za-z0-9_%])([A-Za-z][A-Za-z0-9_]*)(?!\s*[(:A-Za-z0-9_])/', $text, $used);
        $names = [];
        foreach (array_unique($used[1]) as $name) {
            if (self::clean_name($name) === $name && !in_array($name, $assigned[1], true) && !self::is_word($name)) {
                $names[] = $name;
            }
        }
        sort($names);
        return array_slice($names, 0, self::MAX_SUGGESTIONS);
    }

    /**
     * Words of Maxima and STACK that look like a variable.
     *
     * @param string $name Identifier.
     * @return bool
     */
    private static function is_word(string $name): bool {
        $words = ['true', 'false', 'if', 'then', 'else', 'elseif', 'for', 'in', 'do', 'while', 'unless', 'thru', 'from', 'step',
            'and', 'or', 'not', 'nounand', 'nounor', 'nounnot', 'inf', 'minf', 'simp', 'block', 'lambda', 'return', 'all', 'none',
            'unknown', 'infinity', 'und', 'ind', 'done', 'e', 'i', 'j'];
        return in_array($name, $words, true) || preg_match('/^stack_/', $name) === 1;
    }
}
