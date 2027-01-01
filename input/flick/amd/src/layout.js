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

/**
 * Which symbol is where on the Flick keys.
 *
 * A key has nine places (see gesture.js); a place names a symbol of the question's catalogue, or commands
 * made of them. A group that is switched off leaves gaps: a symbol is always at the same place. A symbol
 * this table does not know gets a place on an extra page, so nothing the author offers is out of reach.
 *
 * @module     smeinput_flick/layout
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /** The nine places of a key by number (gesture.js), as the tables below name them. */
    var PLACES = ['tap', 'left', 'up', 'right', 'down', 'upleft', 'upright', 'downright', 'downleft'];

    /** Order of a page that is read like text: the first letter is up left. */
    var READING = [5, 2, 6, 1, 0, 3, 8, 4, 7];

    /** Places of the variables that come first, and of those behind them. */
    var VARIABLE_PLACES = [0, 1, 3, 2, 4, 5, 6, 8, 7];

    /** What the variable key has where the author names none. */
    var USUAL = ['x', 'y', 'z'];

    /** The symbols of a page that is read like text, nine per key. */
    var GREEK = ['αβγδεζηθι', 'κλμνξοπρσ', 'τυφχψω'];
    var GREEK_CAPITALS = ['ΑΒΓΔΕΖΗΘΙ', 'ΚΛΜΝΞΟΠΡΣ', 'ΤΥΦΧΨΩ'];
    var LETTERS = ['abcdefghi', 'jklmnopqr', 'stuvwxyz'];

    /** Keys whose symbols do not depend on the variables: places by number, symbols by name. */
    var FUNCTIONS = [
        {tap: 'trigonometry:sin', up: 'trigonometry:asin'},
        {tap: 'trigonometry:cos', up: 'trigonometry:acos'},
        {tap: 'trigonometry:tan', up: 'trigonometry:atan'},
        {tap: 'exponential_log:ln', up: 'exponential_log:log'},
        {tap: 'exponential_log:exp'},
        {tap: 'combinatorics:n!', right: 'combinatorics:(n k)'}
    ];
    var FIELDS = {
        tap: 'vector_differential:gradient', left: 'vector_differential:divergence', up: 'vector_differential:laplacian',
        right: 'vector_differential:curl'
    };
    var STRUCTURES = [
        {tap: 'matrix_operators:[⋮] ▾', left: [2, 2], right: [3, 3]},
        {tap: 'matrix_operators:(a⋮b) ▾', left: [2, 1], right: [3, 1]},
        {tap: 'matrix_operators:det', left: 'matrix_operators:ident', right: 'matrix_operators:Aᵀ'},
        {tap: 'vector_operators:v⃗'},
        {tap: 'vector_operators:·', right: 'vector_products:crossproduct'},
        {tap: 'vector_operators:‖v‖'},
        {tap: 'geometry:point2d', up: 'geometry:point3d'},
        {tap: 'geometry:distance', up: 'geometry:segmentlength', down: 'geometry:AB̅'},
        {tap: 'geometry:angle'}
    ];
    var RELATIONS = [
        {tap: 'set_theory:∈', right: 'set_theory:∉'},
        {tap: 'set_theory:∪', right: 'set_theory:∩', down: 'set_theory:∖'},
        {tap: 'set_theory:⊂', right: 'set_theory:⊃', down: 'set_theory:⊆', downright: 'set_theory:⊇'},
        {tap: 'logic:¬'},
        {tap: 'logic:∧', right: 'logic:∨'},
        {tap: 'logic:⇒', left: 'logic:⇐', right: 'logic:⇔'}
    ];
    var OPERATIONS = [
        {tap: 'basic_operators:\\frac{}{}', left: 'basic_operators:÷', right: 'basic_operators:%'},
        {tap: 'brackets:( )', left: 'brackets:[ ]', up: 'absolute:|x|', right: 'brackets:{ }'},
        {tap: 'edit.delete', left: 'edit.undo', up: 'edit.copy', right: 'edit.redo', down: 'edit.paste'},
        {tap: 'basic_operators:·', up: 'vector_products:crossproduct'},
        {tap: 'power_root:xⁿ', left: 'power_root:√', right: 'power_root:ⁿ√', down: 'variable_decorations:xₙ'},
        {
            tap: 'comparators:=', left: 'comparators:<', up: 'comparators:≥', right: 'comparators:>', down: 'comparators:≤',
            upright: 'comparators:≠'
        },
        {tap: 'basic_operators:−'},
        {tap: 'basic_operators:+', up: 'absolute:±', down: 'absolute:∓'},
        {tap: 'constants_math:π', left: 'constants_math:e', up: 'constants_math:∞', right: 'constants_math:i'}
    ];

    /** Commands with a face of their own: name => [face, string, command, state that must be on]. */
    var ACTIONS = {
        'edit.delete': ['⌫', 'delete', {type: 'edit', action: 'delete'}],
        'edit.undo': ['↶', 'undo', {type: 'edit', action: 'undo'}, 'undo'],
        'edit.redo': ['↷', 'redo', {type: 'edit', action: 'redo'}, 'redo'],
        'edit.copy': ['⧉', 'copy', {type: 'edit', action: 'copy'}, 'selection'],
        'edit.paste': ['⎘', 'paste', {type: 'edit', action: 'paste'}, 'paste'],
        'select.more': ['⟦⟧', 'expand', {type: 'select', to: 'more'}],
        'select.left': ['⟦', 'select_left', {type: 'select', to: 'left'}],
        'select.right': ['⟧', 'select_right', {type: 'select', to: 'right'}],
        'select.all': ['∗', 'select_all', {type: 'select', to: 'all'}],
        'select.none': ['✕', 'clear_selection', {type: 'select', to: 'none'}, 'selection'],
        'move.left': ['◀', 'move_left', {type: 'move', to: 'left'}],
        'move.right': ['▶', 'move_right', {type: 'move', to: 'right'}],
        'move.up': ['▲', 'move_up', {type: 'move', to: 'up'}],
        'move.down': ['▼', 'move_down', {type: 'move', to: 'down'}],
        'move.start': ['⇤', 'move_start', {type: 'move', to: 'start'}],
        'move.end': ['⇥', 'move_end', {type: 'move', to: 'end'}],
        'row.new': ['↵', 'new_row', {type: 'row', action: 'new'}, 'lines'],
        'row.above': ['↥', 'new_row_above', {type: 'row', action: 'above'}, 'lines'],
        'row.below': ['↧', 'new_row_below', {type: 'row', action: 'below'}, 'lines'],
        'row.delete': ['↵✕', 'delete_row', {type: 'row', action: 'delete'}, 'deleteline'],
        'row.equation': ['{＋', 'new_equation', {type: 'row', action: 'equation'}, 'equations'],
        'row.deleteequation': ['{✕', 'delete_equation', {type: 'row', action: 'deleteequation'}, 'deleteequation'],
        'done': ['✓', 'done', {type: 'done'}],
        'space': ['␣', 'space', {type: 'text', text: ' '}],
        // Not for the editor: the surface does these itself.
        'shift': ['⇧', 'shift', {type: 'surface', action: 'shift'}],
        'abc': ['ABC', 'abc_desc', {type: 'surface', action: 'abc'}]
    };

    /**
     * Superscript digits.
     *
     * @param {number} digit 0 to 9.
     * @returns {string}
     */
    function raised(digit) {
        return '⁰¹²³⁴⁵⁶⁷⁸⁹'.charAt(digit);
    }

    /**
     * The keys of a question.
     *
     * @param {Object} host What the editor offers: groups, variables, strings, comma, variableLabel().
     * @returns {Object} {tabs: [{key, face, name, keys}], operations: keys, foot: keys, numbers: keys}. A key is
     *     a list of nine places; a place is null or {face, name, commands, wraps, opens, needs, html}.
     */
    function create(host) {
        var symbols = Object.create(null);
        var used = Object.create(null);
        var strings = host.strings || {};
        var first = host.variables.first;
        var second = host.variables.second;

        host.groups.forEach(function(group) {
            group.elements.forEach(function(symbol) {
                symbols[symbol.id] = symbol;
            });
        });
        if (!first.length && !second.length && symbols['letters:x']) {
            first = USUAL;
        }

        /**
         * A text of the surface.
         *
         * @param {string} key String identifier.
         * @returns {string} Text; "[[key]]" is Moodle's marker for a missing one.
         */
        function text(key) {
            return strings[key] || '[[' + key + ']]';
        }

        /**
         * What a screen reader says: the text, and the letters or digits on the key, if there are any (WCAG 2.5.3).
         *
         * @param {string} key String identifier.
         * @param {string} face What the key shows.
         * @returns {string}
         */
        function named(key, face) {
            return text(key) + (/[A-Za-z0-9]/.test(face) ? ', ' + face : '');
        }

        /**
         * A place that sends commands.
         *
         * @param {string} face What the key shows.
         * @param {string} name What a screen reader says.
         * @param {Object[]} commands Commands.
         * @param {Object} [more] wraps, opens, needs, html, index.
         * @returns {Object} Place.
         */
        function place(face, name, commands, more) {
            var made = {face: face, name: name, commands: commands, wraps: false, opens: '', needs: '', html: '', index: ''};
            Object.keys(more || {}).forEach(function(key) {
                made[key] = more[key];
            });
            return made;
        }

        /**
         * The place of a symbol of the catalogue.
         *
         * @param {string} id Name of the symbol.
         * @param {string[]} [variables] Variables of a derivative or integral.
         * @param {string} [face] Face, when it differs.
         * @returns {?Object} Place, or null where the question does not offer the symbol.
         */
        function symbol(id, variables, face) {
            var found = symbols[id];
            var command = {type: 'insert', id: id};
            if (!found) {
                return null;
            }
            used[id] = true;
            if (variables) {
                command.variables = variables;
            }
            return place(
                face || found.face.replace(' ▾', ''),
                // What is seen is part of what is said (WCAG 2.5.3).
                face ? found.tooltip + ', ' + face : found.label.replace(' ▾', ''),
                [command],
                {wraps: found.wraps, opens: found.opens, html: face ? '' : found.html}
            );
        }

        /**
         * The place of a command.
         *
         * @param {string} name Name in ACTIONS.
         * @returns {Object} Place.
         */
        function action(name) {
            var entry = ACTIONS[name];
            return place(entry[0], named(entry[1], entry[0]), [entry[2]], {needs: entry[3] || ''});
        }

        /**
         * A variable; "before" is a digit written in front of it.
         *
         * @param {string} name Name for STACK.
         * @param {string} [before] Digit.
         * @returns {?Object} Place, null without a name.
         */
        function variable(name, before) {
            var label;
            if (!name) {
                return null;
            }
            label = host.variableLabel(name);
            return place(
                (before || '') + label.base,
                (before || '') + label.base + (label.index ? '_' + label.index : ''),
                (before ? [{type: 'text', text: before}] : []).concat([{type: 'variable', name: name}]),
                {index: label.index}
            );
        }

        /**
         * A key from a table row.
         *
         * @param {Object} places Name of the place => symbol name, command name or size of a matrix.
         * @returns {Array} Nine places.
         */
        function key(places) {
            return PLACES.map(function(at) {
                var entry = places[at];
                if (!entry) {
                    return null;
                }
                if (Array.isArray(entry)) {
                    // A size on its own, where matrices are offered and may be that large.
                    return size(entry[0], entry[1]);
                }
                if (typeof entry === 'object') {
                    return entry;
                }
                return ACTIONS[entry] ? action(entry) : symbol(entry);
            });
        }

        /**
         * A matrix or vector of a size.
         *
         * @param {number} rows Rows.
         * @param {number} columns Columns.
         * @returns {?Object} Place.
         */
        function size(rows, columns) {
            var chooser = symbols[columns === 1 ? 'matrix_operators:(a⋮b) ▾' : 'matrix_operators:[⋮] ▾'];
            return chooser ? place(
                columns === 1 ? '(' + rows + ')' : rows + '×' + columns,
                chooser.tooltip + ' ' + rows + (columns === 1 ? '' : ' × ' + columns),
                [{type: 'matrix', rows: rows, columns: columns}]
            ) : null;
        }

        /**
         * A key read like text.
         *
         * @param {string} group Group.
         * @param {string} faces Up to nine symbols.
         * @param {Object} [last] Place down right.
         * @returns {Array} Nine places.
         */
        function readable(group, faces, last) {
            var places = [null, null, null, null, null, null, null, last || null, null];
            Array.from(faces).forEach(function(face, index) {
                places[READING[index]] = symbol(group + ':' + face);
            });
            places.readable = true;
            return places;
        }

        /**
         * A digit with what often goes with it: a variable, a power, an index, a fraction.
         *
         * @param {number} digit 1 to 9.
         * @returns {Array} Nine places.
         */
        function number(digit) {
            var typed = {type: 'text', text: String(digit)};
            var right = {type: 'move', to: 'right'};
            var own = symbols['numbers:' + digit] ? symbol('numbers:' + digit) : null;
            var power = symbols['power_root:xⁿ'];
            var index = symbols['variable_decorations:xₙ'];
            var fraction = symbols['basic_operators:\\frac{}{}'];
            var before = own ? String(digit) : '';
            return [
                own,
                own && first[0] ? variable(first[0], before) : null,
                own && power ? place(raised(digit), power.tooltip + ' ' + digit,
                    [{type: 'insert', id: power.id}, typed, right]) : null,
                own && first[1] ? variable(first[1], before) : null,
                own && first[2] ? variable(first[2], before) : null,
                own && fraction ? place('1⁄' + digit, fraction.tooltip + ' 1/' + digit,
                    [{type: 'insert', id: fraction.id}, {type: 'text', text: '1'}, right, typed, right]) : null,
                own && index ? place('₀₁₂₃₄₅₆₇₈₉'.charAt(digit), index.tooltip + ' ' + digit,
                    [{type: 'insert', id: index.id}, typed, right]) : null,
                own && first[3] ? variable(first[3], before) : null,
                own && first[4] ? variable(first[4], before) : null
            ];
        }

        /**
         * An integral or a derivative for the variables of the question.
         *
         * @param {string} id Symbol.
         * @param {string} sign What stands before the variable, "d" or "∂".
         * @param {string} name Variable.
         * @param {string} [face] Face of the place, "%" for the variable.
         * @returns {?Object} Place.
         */
        function by(id, sign, name, face) {
            return name ? symbol(id, [name], (face || sign + '%').split('%').join(host.variableLabel(name).base)) : null;
        }

        /**
         * The pages on the left.
         *
         * @returns {Object[]} {key, face, name, keys}.
         */
        function tabs() {
            var x = first[0] || 'x';
            var integral = 'integral_operators:∫';
            var derivative = 'differential_operators:∂/∂x';
            var mixed = first[1] ? symbol('differential_operators:∂²/∂x∂y', [x, first[1]],
                '∂²/∂' + host.variableLabel(x).base + '∂' + host.variableLabel(first[1]).base)
                : symbol('differential_operators:∂²/∂x∂y');
            var functions = FUNCTIONS.slice(0, 5).map(key).concat([
                key(FIELDS),
                key({tap: by(integral, 'd', x, '∫ d%'), left: by(integral, 'd', first[1]), right: by(integral, 'd', first[2]),
                    up: by(integral, 'd', first[3]), down: by(integral, 'd', first[4])}),
                key({tap: by(derivative, '∂', x, '∂/∂%'), left: by(derivative, '∂', first[1]),
                    up: symbol('differential_operators:∂ⁿ/∂xⁿ', [x], '∂ⁿ/∂' + host.variableLabel(x).base + 'ⁿ'),
                    right: by(derivative, '∂', first[2]), down: mixed}),
                key(FUNCTIONS[5])
            ]);
            return [
                {key: 'num', face: '123', name: named('tab_num', '123'), keys: numbers()},
                {key: 'abc', face: 'abc α', name: named('tab_abc', 'abc α'), keys: letters()},
                {key: 'fx', face: 'sin ∫', name: named('tab_fx', 'sin'), keys: functions},
                {key: 'mat', face: '[⋮] ∠', name: text('tab_mat'), keys: STRUCTURES.map(key)},
                {key: 'rel', face: '⊂ ∧', name: text('tab_rel'), keys: RELATIONS.map(key)}
            ];
        }

        /**
         * The digits as on a calculator.
         *
         * @returns {Array[]} Nine keys.
         */
        function numbers() {
            return [7, 8, 9, 4, 5, 6, 1, 2, 3].map(number);
        }

        /**
         * Latin and Greek letters.
         *
         * @returns {Array[]} Nine keys.
         */
        function letters() {
            var shift = symbols['letters:a'] ? action('shift') : null;
            return LETTERS.map(function(faces, index) {
                return readable('letters', faces, index === 2 ? shift : null);
            }).concat(GREEK.map(function(faces) {
                return readable('greek_lower', faces);
            }), GREEK_CAPITALS.map(function(faces) {
                return readable('greek_upper', faces);
            }));
        }

        /**
         * The keys below: they are there on every page.
         *
         * @returns {Array[]} Seven keys.
         */
        function foot() {
            var names = first.concat(second);
            var variables = [null, null, null, null, null, null, null, null, null];
            var comma = symbol('numbers:,');
            var point = symbol('numbers:.');
            names.forEach(function(name, index) {
                variables[VARIABLE_PLACES[index]] = variable(name);
            });
            // With a long name above, the corners have no room.
            variables.readable = names.every(function(name) {
                return name.length <= 2;
            });
            return [
                key({tap: action('abc')}),
                key({tap: 'numbers:0', up: 'space'}),
                key(host.comma ? {tap: comma || point, up: comma && point} : {tap: point || comma, up: point && comma}),
                variables,
                key({tap: 'select.more', left: 'select.left', up: 'select.all', right: 'select.right', down: 'select.none'}),
                key({
                    tap: 'move.right', left: 'move.left', up: 'move.up', right: 'move.right', down: 'move.down',
                    upleft: 'move.start', upright: 'move.end'
                }),
                key({
                    tap: 'row.new', left: 'row.deleteequation', up: 'row.above', right: 'row.equation', down: 'row.below',
                    downright: 'done', downleft: 'row.delete'
                })
            ];
        }

        var made = {tabs: tabs(), operations: OPERATIONS.map(key), foot: foot(), numbers: numbers()};
        var rest = Object.keys(symbols).filter(function(id) {
            return !used[id];
        });
        var extra;
        if (rest.length) {
            // Nine to a key, up to nine keys.
            extra = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(function(at) {
                var places = [null, null, null, null, null, null, null, null, null];
                rest.slice(at * 9, at * 9 + 9).forEach(function(id, index) {
                    places[index] = symbol(id);
                });
                return places;
            });
            made.tabs.push({key: 'more', face: '⋯', name: text('tab_more'), keys: extra});
        }
        made.tabs = made.tabs.filter(function(tab) {
            return tab.keys.some(function(places) {
                return places.some(function(entry) {
                    return entry && entry.commands[0].type !== 'surface';
                });
            });
        });
        made.rest = rest;
        return made;
    }

    /**
     * A key of letters with the shift key on: Latin letters as capitals.
     *
     * @param {Array} places Nine places.
     * @returns {Array} Nine places.
     */
    function shifted(places) {
        var made = places.map(function(entry) {
            var id = entry && entry.commands[0].id;
            var capital;
            if (!id || !/^letters:[a-z]$/.test(id)) {
                return entry;
            }
            capital = entry.face.toUpperCase();
            return {
                face: capital, name: capital, commands: [{type: 'text', text: capital}], wraps: false, opens: '', needs: '',
                html: '', index: ''
            };
        });
        made.readable = places.readable;
        return made;
    }

    /**
     * What a tap on a key writes, and what the key shows in large: the middle, or the first place there is.
     *
     * @param {Array} places Nine places.
     * @param {Object} state State of the editor.
     * @returns {Array} Nine places without those that cannot be used now; the first one moved to the middle
     *     when the middle is empty.
     */
    function live(places, state) {
        var made = places.map(function(entry) {
            return entry && (!entry.needs || state[entry.needs]) ? entry : null;
        });
        // To the right first: what deletes is never the one that moves up.
        var next = made[0] ? undefined : [3, 7, 2, 1, 4, 5, 6, 8].filter(function(at) {
            return made[at];
        })[0];
        if (next) {
            made[0] = made[next];
            made[next] = null;
        }
        made.readable = places.readable;
        return made;
    }

    return /** @alias module:smeinput_flick/layout */ {
        create: create,
        shifted: shifted,
        live: live
    };
});
