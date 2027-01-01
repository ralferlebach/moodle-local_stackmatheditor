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
 * The commands of the formula editor (1.5): the only place where an input method changes a formula.
 *
 * A button, a flick, a controller and a keyboard shortcut send the same command and get the same
 * result, so STACK receives the same value whichever input method the student uses. A surface knows
 * neither MathQuill nor the STACK input; it sends {type: ..., ...} and gets {ok, reason}.
 *
 * - {type: 'insert', id, anchor}  a symbol of the catalogue; a chooser opens at the element "anchor".
 *                                 With {variables: ['t']} a derivative or an integral is one for t
 * - {type: 'matrix', rows, columns}  a matrix of this size; one column is a vector
 * - {type: 'text', text}          characters, as if typed
 * - {type: 'variable', name}      a variable of the question
 * - {type: 'move', to}            left, right, up, down, start, end
 * - {type: 'select', to}          left, right, more, all, none
 * - {type: 'edit', action}        delete, copy, paste, undo, redo
 * - {type: 'row', action}         new, above, below, delete, equation, deleteequation
 * - {type: 'done'}                the student is finished with this field
 * - {type: 'sequence', commands}  several of these as one step of the history
 *
 * Something selected is put into a symbol that has a place for it; before 1.5 the buttons deleted it.
 *
 * @module     local_stackmatheditor/editor_commands
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'local_stackmatheditor/formula_tree',
    'local_stackmatheditor/structure_commands',
    'local_stackmatheditor/symbol_catalogue',
    'local_stackmatheditor/structured_input'
], function(Tree, Structures, Catalogue, Model) {
    'use strict';

    /** MathQuill's names of the keys that move the cursor. */
    var MOVES = {left: 'Left', right: 'Right', up: 'Up', down: 'Down', start: 'Home', end: 'End'};

    /** Commands on rows. */
    var ROW_ACTIONS = ['new', 'above', 'below', 'delete', 'equation', 'deleteequation'];

    /**
     * Where a template takes what is selected, tried in this order: an empty pair of brackets, the
     * first argument of a pair with a separator, the radicand of a root with an index, an empty group.
     */
    var PLACES = [
        /\\left(\(|\[|\\\{|\||\\lVert )(?=\\right)/,
        /\\left\((?=[,;|]+\\right)/,
        /\\nthroot\{\}\{(?=\})/,
        /\{(?=\})/
    ];

    /** What was copied last. It stays in the page: no permission for the clipboard is needed. */
    var clipboard = '';

    /**
     * Write a developer-level debug message to the browser console.
     *
     * @param {string} msg Message to log.
     */
    function dbg(msg) {
        if (window.M && window.M.cfg && window.M.cfg.developerdebug) {
            window.console.log('[SME-cmd] ' + msg);
        }
    }

    /**
     * The hidden textarea of a MathQuill field.
     *
     * @param {Object} field MathQuill field.
     * @returns {?HTMLTextAreaElement} Textarea, or null.
     */
    function textareaOf(field) {
        var root = field && typeof field.el === 'function' ? field.el() : null;
        return root ? root.querySelector('textarea') : null;
    }

    /**
     * Press a key in a field, as the keyboard would.
     *
     * What the editor does with a key - an index for a digit after a variable (#126), an empty line that
     * goes with Backspace (#130) - hangs on the key event. Taking the same way gives the same formula.
     *
     * @param {Object} field MathQuill field.
     * @param {string} name Name of the key.
     * @param {number} code Its keyCode; browsers do not let the constructor set it.
     * @returns {boolean} False when a listener has dealt with the key.
     */
    function press(field, name, code) {
        var textarea = textareaOf(field);
        var event;
        if (!textarea) {
            return true;
        }
        event = new KeyboardEvent('keydown', {key: name, bubbles: true, cancelable: true});
        Object.defineProperty(event, 'keyCode', {value: code});
        Object.defineProperty(event, 'which', {value: code});
        return textarea.dispatchEvent(event);
    }

    /**
     * Type characters.
     *
     * @param {Object} field MathQuill field.
     * @param {string} text Characters.
     */
    function type(field, text) {
        Array.from(text).forEach(function(character) {
            if (press(field, character, character.toUpperCase().charCodeAt(0))) {
                field.typedText(character);
            }
        });
    }

    /**
     * The selection as one operand: in brackets unless it is a single sign or number.
     *
     * @param {string} latex LaTeX of the selection.
     * @returns {string} LaTeX.
     */
    function operand(latex) {
        return /^([A-Za-z]|[0-9]+([.,][0-9]+)?|\\[A-Za-z]+|\\left\(.*\\right\))$/.test(latex) && !/\\right.*\\left/.test(latex)
            ? latex : '\\left(' + latex + '\\right)';
    }

    /**
     * A template with the selection in it.
     *
     * @param {string} template LaTeX of the symbol.
     * @param {string} selected LaTeX of the selection.
     * @returns {?string} LaTeX, or null when the template has no place for it.
     */
    function filled(template, selected) {
        var place;
        var at;
        if (template === '!' || template.charAt(0) === '^') {
            // The selection is what the sign belongs to: (x+1)!, (x+1)^n.
            return operand(selected) + template;
        }
        place = PLACES.filter(function(pattern) {
            return pattern.test(template);
        })[0];
        if (!place) {
            return null;
        }
        at = template.replace(place, function(match) {
            return match + '\u0000';
        });
        return at.replace('\u0000', function() {
            return selected;
        });
    }

    /**
     * Put the selection into a symbol. The cursor goes to the next empty place, or behind it.
     *
     * @param {Object} field MathQuill field.
     * @param {string} latex Template with the selection in it.
     */
    function wrap(field, latex) {
        var from = Tree.mark(field);
        var made;
        var empty;
        field.write(latex);
        made = Tree.insertedSince(field, from);
        empty = made ? Tree.firstEmpty(made[0], made[1]) : null;
        if (empty) {
            Tree.cursorOf(field).insAtRightEnd(empty);
        }
    }

    /**
     * The indices of a name: "x", "y", "2" is _{x_{y_{2}}}, an index with an index.
     *
     * @param {string[]} parts Indices from the outermost to the innermost, letters and digits.
     * @returns {string} LaTeX, '' without an index.
     */
    function indexLatex(parts) {
        return parts.reduceRight(function(inner, part) {
            return '_{' + part + inner + '}';
        }, '');
    }

    /**
     * A variable as MathQuill writes it.
     *
     * @param {string} name Name for STACK, checked by isVariable(): letters, digits and single underscores.
     * @param {string[]} greek Names that are Greek letters.
     * @returns {{latex: string, steps: number}} LaTeX, and how often the cursor steps to pass it.
     */
    function written(name, greek) {
        var parts = name.split('_');
        var letter = greek.indexOf(parts[0]) !== -1;
        var index = parts.slice(1);
        return {
            latex: (letter ? '\\' + parts[0] + ' ' : parts[0]) + indexLatex(index),
            steps: (letter ? 1 : parts[0].length) + index.reduce(function(sum, part) {
                return sum + part.length + 2;
            }, 0)
        };
    }

    /**
     * A derivative or an integral for other variables than its template's x and y.
     *
     * @param {Object} element Definition of the symbol.
     * @param {string[]} names Variables for x and y.
     * @param {string[]} greek Names that are Greek letters.
     * @returns {Object} Definition to insert.
     */
    function withVariables(element, names, greek) {
        var latex = element.write;
        var left = parseInt(element.left, 10) || 0;
        var parts;
        if (!latex || !names || !names.length || !names.every(isVariable)) {
            return element;
        }
        parts = names.map(function(name) {
            return written(name, greek);
        });
        latex = latex.replace(/(\\partial |\\mathrm\{d\})(x|y)/g, function(match, sign, letter) {
            var part = parts[letter === 'x' ? 0 : 1] || parts[0];
            if (sign.indexOf('mathrm') !== -1) {
                // The cursor comes back over it on its way to the integrand.
                left += part.steps - 1;
            }
            return sign + part.latex;
        });
        return {write: latex, left: left};
    }

    /**
     * Is a text a name of a variable?
     *
     * @param {*} name Text.
     * @returns {boolean}
     */
    function isVariable(name) {
        var text = String(name || '');
        return /^[A-Za-z]/.test(text) && text.split('_').every(function(part) {
            return /^[A-Za-z0-9]+$/.test(part);
        });
    }

    /**
     * Insert a symbol of the catalogue.
     *
     * @param {Object} field MathQuill field.
     * @param {Object} element Its definition.
     */
    function insert(field, element) {
        var kind = Catalogue.kindOf(element);
        var latex = element[kind];
        var steps;
        var full;
        if (kind === 'write' && /^[A-Za-z0-9.,]$/.test(latex)) {
            type(field, latex);
            return;
        }
        if (Tree.hasSelection(field)) {
            if (latex.charAt(0) === '_') {
                // An index belongs to a name; it follows the selection.
                Tree.leaveSelection(field);
            }
            full = kind === 'write' ? filled(latex, Tree.selectionLatex(field)) : null;
            if (full !== null && Tree.hasSelection(field)) {
                wrap(field, full);
                return;
            }
        }
        if (kind === 'cmd') {
            field.cmd(latex);
            return;
        }
        field.write(latex);
        // Templates: MathQuill leaves the cursor after the written LaTeX; 'left' moves it back into the
        // template's first field (e.g. the integrand).
        for (steps = parseInt(element.left, 10) || 0; steps > 0; steps--) {
            field.keystroke('Left');
        }
    }

    /**
     * Insert a variable of the question, letter by letter as it is typed.
     *
     * Two names next to each other would be read as one: a name with several letters is set apart from a
     * letter before it, and from a letter or digit after it, by a multiplication dot the student can see.
     *
     * @param {Object} field MathQuill field.
     * @param {string} name Name for STACK, e.g. "t", "phi", "F_res", "Kosten".
     * @param {Object} defs Definitions with the Greek letters and the names of the question's variables.
     */
    function insertVariable(field, name, defs) {
        var cursor = Tree.cursorOf(field);
        var parts = name.split('_');
        var isLetter = (defs.greek || []).indexOf(parts[0]) !== -1;
        var isLong = !isLetter && parts[0].length > 1;
        if (Tree.hasSelection(field)) {
            field.keystroke('Backspace');
        }
        if (/^([A-Za-z]|\\[A-Za-z]+)$/.test(latexOf(cursor[-1])) && (isLong || endsLongName(cursor, defs.variables || []))) {
            field.cmd('\\cdot');
        }
        if (isLetter) {
            field.cmd('\\' + parts[0]);
        } else {
            field.typedText(parts[0]);
        }
        if (parts.length > 1) {
            field.write(indexLatex(parts.slice(1)));
        }
        if (isLong && /^([A-Za-z0-9]|\\[A-Za-z]+)$/.test(latexOf(cursor[1]))) {
            field.cmd('\\cdot');
        }
    }

    /**
     * What a node is written as.
     *
     * @param {?Object} node MathQuill node.
     * @returns {string} LaTeX without the space after a command, '' without a node.
     */
    function latexOf(node) {
        return node ? String(node.latex()).trim() : '';
    }

    /**
     * Does one of the question's names with several letters end at the cursor?
     *
     * @param {Object} cursor MathQuill's cursor.
     * @param {string[]} names Names of the variables.
     * @returns {boolean} False for letters that only stand next to each other.
     */
    function endsLongName(cursor, names) {
        var run = '';
        var node = cursor[-1];
        while (/^[A-Za-z]$/.test(latexOf(node))) {
            run = latexOf(node) + run;
            // The left neighbour of a MathQuill node; the key is a constant.
            // nosemgrep: prototype-pollution-loop
            node = node[-1];
        }
        return run.length > 1 && names.indexOf(run) !== -1;
    }

    /**
     * The commands of one editor.
     *
     * @param {Object} adapter What the editor offers:
     *     field() the MathQuill field with the cursor, or null;
     *     locked() true when the answer cannot be changed;
     *     defs the definitions of this answer, with the limit of the choosers as _maxDimension;
     *     rows null, or {state(), run(action), move(direction)} for an answer with several rows;
     *     done() the student is finished.
     * @param {Object} catalogue Result of symbol_catalogue.create().
     * @param {Object} history Result of editor_history.create().
     * @returns {{execute: Function, state: Function}}
     */
    function create(adapter, catalogue, history) {
        var greek = (adapter.defs && adapter.defs.greek) || [];

        /**
         * Move the cursor; up and down go to the next row where the formula has nothing above or below.
         *
         * @param {Object} field MathQuill field.
         * @param {string} to Direction.
         * @returns {string} '' or the reason why nothing happened.
         */
        function move(field, to) {
            var before;
            if (!Object.prototype.hasOwnProperty.call(MOVES, to)) {
                return 'unknown';
            }
            Tree.cursorOf(field).endSelection();
            before = JSON.stringify(Tree.cursorPath(field));
            field.keystroke(MOVES[to]);
            if ((to === 'up' || to === 'down') && adapter.rows && JSON.stringify(Tree.cursorPath(field)) === before) {
                adapter.rows.move(to === 'up' ? -1 : 1);
            }
            return '';
        }

        /**
         * Change the selection.
         *
         * @param {Object} field MathQuill field.
         * @param {string} to What to select.
         * @returns {string} '' or the reason why nothing happened.
         */
        function select(field, to) {
            switch (to) {
                case 'left':
                    field.keystroke('Shift-Left');
                    return '';
                case 'right':
                    field.keystroke('Shift-Right');
                    return '';
                case 'more':
                    return Tree.expand(field) ? '' : 'nothing';
                case 'all':
                    field.select();
                    return '';
                case 'none':
                    Tree.clearSelection(field);
                    return '';
                default:
                    return 'unknown';
            }
        }

        /**
         * Delete, copy, paste, undo, redo.
         *
         * @param {Object} field MathQuill field.
         * @param {string} action Action.
         * @returns {string} '' or the reason why nothing happened.
         */
        function edit(field, action) {
            switch (action) {
                case 'delete':
                    press(field, 'Backspace', 8);
                    return '';
                case 'copy':
                    clipboard = Tree.selectionLatex(field) || clipboard;
                    return Tree.hasSelection(field) ? '' : 'nothing';
                case 'paste':
                    if (!clipboard) {
                        return 'nothing';
                    }
                    field.write(clipboard);
                    return '';
                case 'undo':
                    return history.undo() ? '' : 'nothing';
                case 'redo':
                    return history.redo() ? '' : 'nothing';
                default:
                    return 'unknown';
            }
        }

        /**
         * Insert a symbol, or open its chooser.
         *
         * @param {Object} field MathQuill field.
         * @param {Object} command Command.
         * @returns {string} '' or the reason why nothing happened.
         */
        function symbol(field, command) {
            var element = catalogue.find(command.id);
            if (!element) {
                return 'unknown';
            }
            if (element.popup) {
                Structures.insertFromPopup(element.popup, command.anchor || field.el(), function() {
                    // Asked for again when the student confirms: a step of its own.
                    history.boundary();
                    setTimeout(history.boundary, 0);
                    return adapter.locked() ? null : adapter.field();
                }, adapter.defs);
                return '';
            }
            insert(field, command.variables ? withVariables(element, command.variables, greek) : element);
            return '';
        }

        /**
         * Insert a matrix or a vector of a size, where the question offers matrices of that size.
         *
         * @param {Object} field MathQuill field.
         * @param {Object} command {rows, columns}.
         * @returns {string} '' or the reason why nothing happened.
         */
        function matrix(field, command) {
            var size = [command.rows, command.columns];
            var most = Math.max(size[0], size[1]);
            var offered = catalogue.groups.some(function(group) {
                return group.elements.some(function(symbol) {
                    return symbol.opens === (command.columns === 1 ? 'vector' : 'matrix');
                });
            });
            if (!offered || !Model.isValidDimension(most) || most > (adapter.defs._maxDimension || Model.getLimits().fallback)) {
                return 'unknown';
            }
            // It takes no selection in; it follows it.
            Tree.leaveSelection(field);
            Structures.insertModel(field, command.columns === 1
                ? Model.createVector(command.rows, 'column') : Model.createMatrix(command.rows, command.columns));
            return '';
        }

        /**
         * Carry out a command in a field that can be changed.
         *
         * @param {Object} field MathQuill field.
         * @param {Object} command Command.
         * @returns {string} '' or the reason why nothing happened.
         */
        function run(field, command) {
            switch (command.type) {
                case 'insert':
                    return symbol(field, command);
                case 'text':
                    type(field, String(command.text || ''));
                    return '';
                case 'variable':
                    if (!isVariable(command.name)) {
                        return 'unknown';
                    }
                    insertVariable(field, command.name, adapter.defs);
                    return '';
                case 'move':
                    return move(field, command.to);
                case 'select':
                    return select(field, command.to);
                case 'edit':
                    return edit(field, command.action);
                case 'row':
                    if (ROW_ACTIONS.indexOf(command.action) === -1) {
                        return 'unknown';
                    }
                    return adapter.rows && adapter.rows.run(command.action) ? '' : 'nothing';
                case 'matrix':
                    return matrix(field, command);
                case 'sequence':
                    return (command.commands || []).map(function(part) {
                        return run(field, part);
                    }).filter(Boolean)[0] || '';
                case 'done':
                    adapter.done();
                    return '';
                default:
                    return 'unknown';
            }
        }

        /**
         * Does the focus belong elsewhere after a command: in the chooser it opened, or nowhere?
         *
         * @param {Object} command Command.
         * @returns {boolean}
         */
        function leavesFocus(command) {
            return command.type === 'done' || (command.type === 'insert' && !!(catalogue.find(command.id) || {}).popup);
        }

        /**
         * Carry out a command.
         *
         * @param {Object} command See the module description.
         * @returns {{ok: boolean, reason: string}} Reason: '', 'locked', 'nothing', 'unknown', 'failed'.
         */
        function execute(command) {
            var reason;
            var field = adapter.locked() ? null : adapter.field();
            if (!field) {
                return {ok: false, reason: 'locked'};
            }
            // Undo and redo are no steps themselves.
            var step = command.type !== 'edit' || (command.action !== 'undo' && command.action !== 'redo');
            try {
                if (step) {
                    history.changed();
                    history.boundary();
                }
                reason = run(field, command);
                if (step) {
                    history.changed();
                    history.boundary();
                }
                field = adapter.field();
                if (field && !leavesFocus(command)) {
                    field.focus();
                }
            } catch (ex) {
                dbg('Error: ' + ex.message);
                reason = 'failed';
            }
            return {ok: !reason, reason: reason};
        }

        /**
         * What a surface needs to know to show its keys.
         *
         * @returns {Object} {locked, selection, undo, redo, paste, lines, equations, deleteline, deleteequation}.
         */
        function state() {
            var rows = adapter.rows ? adapter.rows.state() : {};
            var field = adapter.field();
            return {
                locked: adapter.locked() || !field,
                selection: !!field && Tree.hasSelection(field),
                undo: history.canUndo(),
                redo: history.canRedo(),
                paste: !!clipboard,
                lines: !!rows.lines,
                equations: !!rows.equations,
                deleteline: !!rows.deleteline,
                deleteequation: !!rows.deleteequation
            };
        }

        return {execute: execute, state: state};
    }

    return /** @alias module:local_stackmatheditor/editor_commands */ {
        create: create,
        filled: filled,
        textareaOf: textareaOf
    };
});
