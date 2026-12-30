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
 * Contract of an input method (subplugin type "smeinput", 1.5).
 *
 * An input method is a surface: it shows keys and reports what was pressed as commands. It knows
 * neither MathQuill nor the STACK input; field, conversion, undo and submission belong to the parent
 * plugin (amd/src/editor_session.js). This class tells the parent where the surface is and where it can
 * be used. It has no table, no capability and no web service, and it stores nothing.
 *
 * A subplugin input/NAME provides \smeinput_NAME\method.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
abstract class input_method {
    /** One-line answers: algebraic input, units. */
    public const KIND_LINE = 'line';

    /** Answers with several lines: textarea, reasoning by equivalence. */
    public const KIND_LINES = 'lines';

    /** Formulas inside free text, and the formula dialog. */
    public const KIND_FREETEXT = 'freetext';

    /**
     * The name of the method, as configurations store it.
     *
     * @return string Name of the subplugin without its type.
     */
    final public function get_id(): string {
        return substr(strtok(static::class, '\\'), strlen('smeinput_'));
    }

    /**
     * What teachers and students see in the choice.
     *
     * @return string Text in the language of the user.
     */
    public function get_name(): string {
        return get_string('methodname', 'smeinput_' . $this->get_id());
    }

    /**
     * Place in the choice, lowest first.
     *
     * @return int
     */
    abstract public function get_order(): int;

    /**
     * Can the method be used for this kind of answer?
     *
     * @param string $kind One of the KIND_* constants.
     * @return bool
     */
    abstract public function supports(string $kind): bool;

    /**
     * The JavaScript module of the surface.
     *
     * @return string AMD module name.
     */
    public function get_amd_module(): string {
        return 'smeinput_' . $this->get_id() . '/method';
    }

    /**
     * Values the surface needs to draw itself. Never anything about an answer.
     *
     * @return array<string, mixed>
     */
    public function get_js_config(): array {
        return [];
    }

    /**
     * The surface's own texts.
     *
     * @return array<string, string> String identifier => text.
     */
    public function get_js_strings(): array {
        return [];
    }
}
