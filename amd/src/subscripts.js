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
 * Numeric variable indices and STACK's consolidatesubscripts option (#126).
 *
 * STACK decides per input whether x_1 and x1 are the same variable: with the input option
 * consolidatesubscripts its AST filter 420 rewrites every non-function identifier of the form
 * letters_digits into letters digits. The editor follows that decision and never makes its own:
 *
 * - the server reads the option of every input of the shown question version (stack_inputs) and
 *   hands it to the runtime with the input's insertstars value;
 * - where STACK reads a typed x1 and x_1 alike (option on, insertstars 0, 1, 3 or 4), a number
 *   typed right after a variable becomes its index, and an answer x1 is drawn as x_1;
 * - everywhere else (option off or missing, single-character variables, an adaptive quiz without
 *   slot data) nothing changes: x1 stays on the line and x_1 is an index, as before.
 *
 * The payload of an index is x_1; STACK consolidates it itself. Only a whole atom of letters and
 * digits is touched, never a function name (f1(x)), a number (1e3, 2x), a double index (x_1_2),
 * a letter index (x_y, U_max) or a unit. Before a typed digit becomes an index the editor checks
 * with its own converter that the field sends the same atom with and without the index; if not,
 * the digit stays on the line. Nothing is written when an answer is only shown (mount, reload,
 * switch, review): the drawing changes, the stored value does not.
 *
 * @module     local_stackmatheditor/subscripts
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {

    /** Values of insertstars under which STACK reads x1 and x_1 alike (stack_inputs::SUBSCRIPT_SAFE_INSERTSTARS). */
    var SAFE_INSERTSTARS = [0, 1, 3, 4];

    /** Keys that only modify the next one. */
    var MODIFIERS = ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'];

    /** MathQuill's direction keys: left -1, right 1. */
    var L = -1;
    var R = 1;

    /**
     * STACK's index semantics of one field.
     *
     * @param {Object} ctx Runtime context with slotSubscripts (slot => input name => {c, s}).
     * @param {number|string} slot Slot of the field.
     * @param {string} name Name attribute of the STACK input, e.g. q12:3_ans1.
     * @returns {{consolidate: boolean, insertstars: number, active: boolean}} Semantics; active is
     *     true where a typed digit after a variable becomes an index.
     */
    function ruleFor(ctx, slot, name) {
        var bySlot = (ctx && ctx.slotSubscripts && ctx.slotSubscripts[slot]) || {};
        var input = inputName(name);
        var entry = input && Object.prototype.hasOwnProperty.call(bySlot, input) ? bySlot[input] : null;
        var consolidate = !!(entry && entry.c);
        var insertstars = entry && typeof entry.s === 'number' ? entry.s : -1;
        return {
            consolidate: consolidate,
            insertstars: insertstars,
            active: consolidate && SAFE_INSERTSTARS.indexOf(insertstars) >= 0
        };
    }

    /**
     * The STACK input name in a field name: q12:3_ans1 -> ans1.
     *
     * @param {string} name Field name.
     * @returns {string} Input name, or '' when the name has no slot prefix.
     */
    function inputName(name) {
        var m = /^q\d+:\d+_([A-Za-z][A-Za-z0-9_]*)$/.exec(name || '');
        return m ? m[1] : '';
    }

    /**
     * Draw whole letter-digit atoms of an answer as indices: x1 -> x_1, omega2 -> omega_2.
     *
     * Used before the answer is converted for display, only where the rule is active. A function
     * call (f1(x)), a part of a longer token (1e3, %e1, a.b1, x_1_2, x1y), a quoted string and the
     * words of a unit input are left alone; leading zeros are kept (x01 -> x_01).
     *
     * @param {string} maxima Answer as STACK stores it.
     * @param {Object} [opts] Options.
     * @param {Object} [opts.exclude] Words that are never given an index (as written).
     * @returns {string} The answer with letter_digit atoms.
     */
    function expandAtoms(maxima, opts) {
        var exclude = (opts && opts.exclude) || {};
        var s = String(maxima || '');
        var out = '';
        var i = 0;
        while (i < s.length) {
            var ch = s.charAt(i);
            if (ch === '"') {
                // A STACK string is text, not maths.
                var end = s.indexOf('"', i + 1);
                end = end < 0 ? s.length : end + 1;
                out += s.substring(i, end);
                i = end;
                continue;
            }
            var m = /^[A-Za-z_%][A-Za-z0-9_%]*/.exec(s.substring(i));
            if (!m) {
                out += ch;
                i++;
                continue;
            }
            var token = m[0];
            var before = i > 0 ? s.charAt(i - 1) : '';
            var rest = s.substring(i + token.length);
            var atom = /^([A-Za-z]+)([0-9]+)$/.exec(token);
            if (atom && !/[A-Za-z0-9_%.'\\]/.test(before) && !/^\s*\(/.test(rest) && !/^[.']/.test(rest)
                    && !Object.prototype.hasOwnProperty.call(exclude, atom[1])) {
                out += atom[1] + '_' + atom[2];
            } else {
                out += token;
            }
            i += token.length;
        }
        return out;
    }

    /**
     * Is this MathQuill node an italic letter or a Greek letter - part of a variable name?
     *
     * @param {Object} node MathQuill node.
     * @returns {boolean} True for a variable letter.
     */
    function isLetter(node) {
        if (!node || typeof node.ctrlSeq !== 'string' || node.blocks || node.isItalic === false) {
            return false;
        }
        return /^[A-Za-z]$/.test(node.ctrlSeq) || /^\\[A-Za-z]+ ?$/.test(node.ctrlSeq);
    }

    /**
     * Is this MathQuill node a digit?
     *
     * @param {Object} node MathQuill node.
     * @returns {boolean} True for a digit.
     */
    function isDigit(node) {
        return !!node && typeof node.ctrlSeq === 'string' && !node.blocks && /^[0-9]$/.test(node.ctrlSeq);
    }

    /**
     * Is this node a subscript-only index (no exponent)?
     *
     * @param {Object} node MathQuill node.
     * @returns {boolean} True for x_{...} without ^.
     */
    function isIndex(node) {
        return !!node && !!node.sub && !node.sup;
    }

    /**
     * The neighbour of a MathQuill node in a direction.
     *
     * @param {Object} node MathQuill node.
     * @param {number} dir L or R.
     * @returns {Object|undefined} The neighbour, or nothing at the end of the block.
     */
    function neighbour(node, dir) {
        return dir === L ? node[L] : node[R];
    }

    /**
     * The variable letters directly left of the cursor, if a typed digit may become their index.
     *
     * @param {Object} cursor MathQuill cursor.
     * @returns {Object[]|null} The letter nodes, left to right, or null.
     */
    function letterRunLeftOf(cursor) {
        if (!cursor || cursor.selection) {
            return null;
        }
        // Not inside an index or an exponent: STACK consolidates single indices only.
        var owner = cursor.parent && cursor.parent.parent;
        if (owner && (owner.sub === cursor.parent || owner.sup === cursor.parent)) {
            return null;
        }
        // At the end of the name: a digit typed into x|y would split one identifier.
        var right = cursor[R];
        if (right && (isLetter(right) || isDigit(right) || right.sub || right.sup)) {
            return null;
        }
        var run = [];
        var node = neighbour(cursor, L);
        while (isLetter(node)) {
            run.unshift(node);
            node = neighbour(node, L);
        }
        if (!run.length) {
            return null;
        }
        // Digits in front of the letters: a number (2x) is fine, an identifier (a1b) is not.
        if (isDigit(node)) {
            while (isDigit(node)) {
                node = neighbour(node, L);
            }
            if (isLetter(node)) {
                return null;
            }
        }
        return run;
    }

    /**
     * Would the field send the same atom for the letters with the digit on the line and as index?
     *
     * @param {Object[]} run Letter nodes.
     * @param {string} digit Typed digit.
     * @param {Function} convert LaTeX -> Maxima of this field (its own options).
     * @param {Object} exclude Words that are never given an index.
     * @returns {boolean} True when the only difference is the underscore.
     */
    function sameAtom(run, digit, convert, exclude) {
        var latex = run.map(function(node) {
            return node.ctrlSeq;
        }).join('');
        var word = latex.replace(/\\|\s/g, '');
        if (Object.prototype.hasOwnProperty.call(exclude || {}, word)) {
            return false;
        }
        try {
            var line = String(convert(latex + digit)).replace(/\s+/g, '');
            var index = String(convert(latex + '_{' + digit + '}')).replace(/\s+/g, '');
            var m = /^(.*[A-Za-z])([0-9])$/.exec(line);
            return !!m && index === m[1] + '_' + m[2];
        } catch (e) {
            return false;
        }
    }

    /**
     * Give a MathQuill field the typing behaviour of an input that consolidates subscripts.
     *
     * A digit typed right after a variable opens an index with the digit in it; further digits
     * extend it; anything else leaves it first. An opening bracket right after such an index turns
     * it back into digits on the line (f1(x) is a function), and so does Ctrl+Z (Cmd+Z) directly
     * after the index was opened. Composition (IME), selections, modified keys and keys without a
     * character are left to MathQuill.
     *
     * @param {Object} field MathQuill field (MathQuill API object).
     * @param {Object} opts Options.
     * @param {Function} opts.convert LaTeX -> Maxima with the field's own conversion options.
     * @param {Object} [opts.exclude] Words that are never given an index.
     * @returns {Object|null} Handle with detach(), or null when the field cannot be watched.
     */
    function attach(field, opts) {
        var controller = field && field.__controller;
        var root = field && typeof field.el === 'function' ? field.el() : null;
        if (!controller || !controller.cursor || !root || !opts || typeof opts.convert !== 'function') {
            return null;
        }
        // The index this behaviour opened and the cursor is still in, or null.
        var opened = null;
        // True only right after an index was opened: the next Ctrl+Z puts the digit back.
        var undoable = false;

        /**
         * Is the cursor at the end of the index this behaviour opened?
         *
         * @returns {boolean} True while typing into the opened index.
         */
        function inOpenedIndex() {
            var cursor = controller.cursor;
            if (!opened || !isIndex(opened) || cursor.parent !== opened.sub || cursor[R]) {
                return false;
            }
            for (var node = opened.sub.ends ? opened.sub.ends[L] : null; node; node = node[R]) {
                if (!isDigit(node)) {
                    return false;
                }
            }
            return true;
        }

        /**
         * Put the digits of the opened index back on the line, cursor after them.
         */
        function revert() {
            var digits = opened.sub.ends ? digitsOf(opened.sub) : '';
            // Backspace empties the index and then removes it; the digits come back as typed text,
            // which does not pass through this handler.
            for (var n = 0; n <= digits.length; n++) {
                field.keystroke('Backspace');
            }
            field.typedText(digits);
            opened = null;
            undoable = false;
        }

        /**
         * Ctrl+Z (Cmd+Z) right after an index was opened puts the digit back on the line.
         *
         * @param {KeyboardEvent} event Key event.
         */
        function onUndo(event) {
            if (undoable && inOpenedIndex()) {
                event.preventDefault();
                event.stopImmediatePropagation();
                revert();
            }
        }

        /**
         * A digit: extend the opened index, or open one after a variable whose atom stays the same.
         *
         * @param {KeyboardEvent} event Key event.
         * @param {string} key The digit.
         */
        function onDigit(event, key) {
            if (inOpenedIndex()) {
                // Further digits extend the index.
                undoable = false;
                return;
            }
            opened = null;
            var run = letterRunLeftOf(controller.cursor);
            if (!run || !sameAtom(run, key, opts.convert, opts.exclude)) {
                undoable = false;
                return;
            }
            event.preventDefault();
            event.stopImmediatePropagation();
            field.cmd('_');
            field.typedText(key);
            var owner = controller.cursor.parent && controller.cursor.parent.parent;
            opened = isIndex(owner) ? owner : null;
            undoable = !!opened;
        }

        /**
         * Any other character: an opening bracket turns the index back (a function such as f1(x)
         * keeps its digits), everything else continues after the index.
         *
         * @param {string} key The character.
         */
        function onOther(key) {
            undoable = false;
            if (!inOpenedIndex()) {
                opened = null;
                return;
            }
            if (key === '(') {
                revert();
                return;
            }
            field.keystroke('Right');
            opened = null;
        }

        var onKeydown = function(event) {
            var key = event.key || '';
            if (event.isComposing || event.keyCode === 229 || MODIFIERS.indexOf(key) !== -1) {
                // Composition is MathQuill's; a modifier on its own changes nothing, the key it
                // modifies comes next.
                return;
            }
            var command = event.ctrlKey || event.metaKey;
            if (command && !event.altKey && !event.shiftKey && (key === 'z' || key === 'Z')) {
                onUndo(event);
            } else if (command || event.altKey || key.length !== 1) {
                undoable = false;
                opened = key === 'Backspace' && inOpenedIndex() ? opened : null;
            } else if (/^[0-9]$/.test(key)) {
                onDigit(event, key);
            } else {
                onOther(key);
            }
        };
        var onMousedown = function() {
            opened = null;
            undoable = false;
        };

        // Capture on the field's root runs before MathQuill's own handlers on its textarea.
        root.addEventListener('keydown', onKeydown, true);
        root.addEventListener('mousedown', onMousedown, true);
        return {
            detach: function() {
                root.removeEventListener('keydown', onKeydown, true);
                root.removeEventListener('mousedown', onMousedown, true);
            }
        };
    }

    /**
     * The digits of an index block.
     *
     * @param {Object} block MathQuill block.
     * @returns {string} Its digits, left to right.
     */
    function digitsOf(block) {
        var text = '';
        for (var node = block.ends[L]; node; node = node[R]) {
            text += node.ctrlSeq;
        }
        return text;
    }

    /**
     * Words that never get an index in a field: the units of a STACK units input.
     *
     * @param {Object} defs Runtime definitions (units).
     * @param {boolean} units True for a STACK units input.
     * @returns {Object} Word (as written, case matters) => true.
     */
    function exclusions(defs, units) {
        var words = {};
        if (units && defs && Array.isArray(defs.units)) {
            defs.units.forEach(function(unit) {
                var name = typeof unit === 'string' ? unit : (unit && (unit.name || unit.symbol));
                if (typeof name === 'string' && /^[A-Za-z]+$/.test(name)) {
                    words[name] = true;
                }
            });
        }
        return words;
    }

    return {
        SAFE_INSERTSTARS: SAFE_INSERTSTARS,
        ruleFor: ruleFor,
        inputName: inputName,
        expandAtoms: expandAtoms,
        attach: attach,
        exclusions: exclusions,
        letterRunLeftOf: letterRunLeftOf
    };
});
