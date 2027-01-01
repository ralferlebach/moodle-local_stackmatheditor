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
    var SAFE_INSERTSTARS = [0, 1, 3, 4, 6];

    /**
     * Values of insertstars under which STACK inserts no star for an implied product, so "2x" is
     * refused ("You seem to be missing * characters"): 0 (don't insert stars) and 3 (stars for
     * spaces only). Every other value (1, 2, 4-7) inserts stars for implied multiplication.
     */
    var EXPLICIT_INSERTSTARS = [0, 3];

    /** Keys that only modify the next one. */
    var MODIFIERS = ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'];

    /** MathQuill's direction keys: left -1, right 1. */
    var L = -1;
    var R = 1;

    /**
     * The insertstars of an entry of slotSubscripts, or -1.
     *
     * @param {Object} entry {c, s}.
     * @returns {number} insertstars or -1.
     */
    function starsOf(entry) {
        return typeof entry.s === 'number' ? entry.s : -1;
    }

    /**
     * The insertstars of an input that slotSubscripts does not list (no consolidatesubscripts):
     * from slotInsertStars (#131: whether a product's star has to stay), or -1.
     *
     * @param {Object} ctx Runtime context.
     * @param {number|string} slot Slot.
     * @param {?string} input Input name, or null where the field's rule is unknown.
     * @returns {number} insertstars or -1.
     */
    function listedStars(ctx, slot, input) {
        var stars = (input && ctx && ctx.slotInsertStars && ctx.slotInsertStars[slot]) || {};
        return input && typeof stars[input] === 'number' ? stars[input] : -1;
    }

    /**
     * STACK's index semantics of one field.
     *
     * The map belongs to the questions the server saw the page render (#126): the question usage
     * of the attempt (field names q<usage>:<slot>_<input>) and the fields that were there when the
     * page was built. A field of another usage, or one a consumer swapped in later, may be another
     * question or version: its rule is unknown, and it is treated like "off" - typed digits stay
     * as typed, nothing is drawn other than it is written - and says so (unknown: true).
     *
     * @param {Object} ctx Runtime context with slotSubscripts (slot => input name => {c, s}),
     *     slotInsertStars (slot => input name => insertstars), subscriptsUsage and initialFields.
     * @param {number|string} slot Slot of the field.
     * @param {string} name Name attribute of the STACK input, e.g. q12:3_ans1.
     * @param {Element} [element] The STACK input itself.
     * @returns {{consolidate: boolean, insertstars: number, active: boolean, unknown: boolean}}
     *     Semantics; active is true where a typed digit after a variable becomes an index.
     */
    function ruleFor(ctx, slot, name, element) {
        var bySlot = (ctx && ctx.slotSubscripts && ctx.slotSubscripts[slot]) || {};
        var input = inputName(name);
        var usage = (/^q(\d+):/.exec(name || '') || [])[1];
        var unknown = !!(ctx && ((ctx.subscriptsUsage && usage && String(ctx.subscriptsUsage) !== usage)
            || (element && ctx.initialFields && !ctx.initialFields.has(element))));
        var entry = !unknown && input && Object.prototype.hasOwnProperty.call(bySlot, input) ? bySlot[input] : null;
        var consolidate = !!(entry && entry.c);
        var insertstars = entry ? starsOf(entry) : listedStars(ctx, slot, unknown ? null : input);
        return {
            consolidate: consolidate,
            insertstars: insertstars,
            active: consolidate && SAFE_INSERTSTARS.indexOf(insertstars) >= 0,
            unknown: unknown
        };
    }

    /**
     * Must a product a stored value writes with "*" keep its star in the editor's LaTeX? Where the
     * input's insertstars inserts no star for an implied product (EXPLICIT_INSERTSTARS), a value
     * like "2*x_2" shown as "2x_{2}" would come back as "2x_2" after any edit of the field, which
     * STACK refuses - the student never touched that product. Unknown rules keep the old display.
     *
     * @param {?Object} subs The field's rule (ruleFor()).
     * @returns {boolean} True when "2*x" has to be shown as "2\cdot x".
     */
    function keepsProductStar(subs) {
        return !!subs && !subs.unknown && EXPLICIT_INSERTSTARS.indexOf(subs.insertstars) >= 0;
    }

    /**
     * The STACK inputs on the page when it was built: the fields the server's map describes.
     *
     * @param {Document|Element} root Page.
     * @returns {WeakSet<Element>|null} The fields, or null without a page.
     */
    function initialFields(root) {
        var set;
        if (!root) {
            return null;
        }
        set = new WeakSet();
        Array.prototype.forEach.call(root.querySelectorAll('input[name], textarea[name]'), function(el) {
            if (/^q\d+:\d+_/.test(el.getAttribute('name') || '')) {
                set.add(el);
            }
        });
        return set;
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
                // A STACK string is text, not maths. Maxima escapes a quote inside it with a
                // backslash, so the string ends at the first quote that is not escaped.
                var end = i + 1;
                while (end < s.length && s.charAt(end) !== '"') {
                    end += s.charAt(end) === '\\' ? 2 : 1;
                }
                end = Math.min(end + 1, s.length);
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
     * @param {Function} [opts.takeBack] Runs the undo of an index as a step of the editor's history (1.5).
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
                if (typeof opts.takeBack === 'function') {
                    opts.takeBack(revert);
                } else {
                    revert();
                }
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
            // Whatever continues the name or makes the digits part of something else puts them
            // back on the line: "(" (a function f1(x)), a letter (x1y is x1*y for STACK, which
            // "x_1 y" or "x_1y" need not be in every variable mode), "_", "\\" (a command), "."
            // and "'". The answer is then what the student typed, read by STACK's own rules (#126).
            if (key === '(' || /^[A-Za-z_\\.']$/.test(key)) {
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

        /**
         * Is the cursor somewhere inside the given block?
         *
         * @param {Object} cursor MathQuill's cursor.
         * @param {Object} block A MathQuill block.
         * @returns {boolean} True inside the block or a block nested in it.
         */
        function within(cursor, block) {
            for (var b = cursor.parent; b; b = b.parent && b.parent.parent) {
                if (b === block) {
                    return true;
                }
            }
            return false;
        }

        /**
         * Committed text that is not a digit landed in the opened index (a bracket puts the cursor
         * inside its own block): take it out again and continue by the rule for typed characters
         * (operator after the index; a letter, "(" and the like put the digits back on the line).
         *
         * @param {string} data The committed text.
         */
        function leaveIndex(data) {
            var cursor = controller.cursor;
            var steps = 0;
            while (steps < 2 * data.length + 2 && !(cursor.parent === opened.sub
                    && (!cursor[L] || isDigit(cursor[L])))) {
                field.keystroke('Backspace');
                cursor = controller.cursor;
                steps++;
            }
            if (cursor.parent !== opened.sub || cursor[R]) {
                opened = null;
                undoable = false;
                return;
            }
            onOther(data.charAt(0));
            field.typedText(data);
        }

        /**
         * The digits right left of the cursor (committed text), or '' when there are none.
         *
         * @returns {Object} {digits, node}: the digits and the node left of them.
         */
        function digitsLeft() {
            var node = neighbour(controller.cursor, L);
            var digits = '';
            while (isDigit(node)) {
                digits = node.ctrlSeq + digits;
                node = neighbour(node, L);
            }
            return {digits: digits, node: node};
        }

        /**
         * Text an input method committed (IME, soft keyboard, "insertText" without a key event):
         * it reaches MathQuill without a keydown this behaviour could act on. Once MathQuill has
         * written it, digits right left of the cursor after a variable become its index by the same
         * rule as typed ones (#126 AK02/AK04) - once, and only for committed text, never for paste.
         *
         * @param {string} data The committed text of the input event.
         */
        function afterCommit(data) {
            var cursor = controller.cursor;
            if (opened && isIndex(opened) && data && !/^[0-9]+$/.test(data) && within(cursor, opened.sub)) {
                leaveIndex(data);
                return;
            }
            if (!cursor[L] || inOpenedIndex() || isIndex(cursor.parent && cursor.parent.parent)) {
                return;
            }
            var left = digitsLeft();
            if (!left.digits || cursor[R] && (isLetter(cursor[R]) || isDigit(cursor[R]))) {
                return;
            }
            var at = {};
            at[L] = left.node;
            var run = letterRunLeftOf(at);
            if (!run || !sameAtom(run, left.digits, opts.convert, opts.exclude)) {
                return;
            }
            for (var n = 0; n < left.digits.length; n++) {
                field.keystroke('Backspace');
            }
            field.cmd('_');
            field.typedText(left.digits);
            var owner = controller.cursor.parent && controller.cursor.parent.parent;
            opened = isIndex(owner) ? owner : null;
            undoable = !!opened;
        }

        // Set by a keydown that MathQuill's input method path will handle (229 or composing), and
        // by text that arrives without any keydown; cleared by every other keydown.
        var committing = false;
        var onCommitKeydown = function(event) {
            committing = !!(event.isComposing || event.keyCode === 229);
        };
        // The commit being handled: compositionend and the input event of the same commit come
        // together, and the text is acted on once.
        var pending = null;
        var onInput = function(event) {
            var type = event && event.inputType ? event.inputType : 'insertText';
            if (event.type === 'input' && event.isComposing) {
                // Text still being composed is not committed yet; compositionend follows.
                return;
            }
            if (type === 'insertFromPaste' || type === 'insertFromDrop' || (event.type === 'input' && !committing
                    && type !== 'insertText' && type !== 'insertCompositionText')) {
                return;
            }
            if (event.type === 'input' && !committing && event.isComposing === false && type === 'insertText'
                    && keyed) {
                // A key this behaviour already saw: handled in keydown, not again here.
                keyed = false;
                return;
            }
            committing = false;
            keyed = false;
            var data = event && typeof event.data === 'string' ? event.data : '';
            if (pending) {
                return;
            }
            pending = setTimeout(function() {
                pending = null;
                afterCommit(data);
            }, 0);
        };
        // True between a plain keydown and its input event.
        var keyed = false;
        var onPlainKeydown = function(event) {
            keyed = !(event.isComposing || event.keyCode === 229);
        };

        // Capture on the field's root runs before MathQuill's own handlers on its textarea.
        root.addEventListener('keydown', onCommitKeydown, true);
        root.addEventListener('keydown', onPlainKeydown, true);
        root.addEventListener('keydown', onKeydown, true);
        root.addEventListener('mousedown', onMousedown, true);
        root.addEventListener('input', onInput, false);
        root.addEventListener('compositionend', onInput, false);
        return {
            detach: function() {
                clearTimeout(pending);
                root.removeEventListener('keydown', onCommitKeydown, true);
                root.removeEventListener('keydown', onPlainKeydown, true);
                root.removeEventListener('keydown', onKeydown, true);
                root.removeEventListener('mousedown', onMousedown, true);
                root.removeEventListener('input', onInput, false);
                root.removeEventListener('compositionend', onInput, false);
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

    /**
     * Learn the rule of a field the page does not know, from the question usage itself (#126).
     *
     * A fragment swapped in after the page was built has no rule here (ruleFor() says unknown).
     * The usage in its field name and its slot are asked about (ctx.fetchSubscripts, the web
     * service local_stackmatheditor_get_subscripts: the question the slot holds now, for the
     * attempt's owner or a reviewer only). Fields of one moment are asked about together, one call
     * per usage. When the answer names the slot, apply() gets the field's rule; otherwise - no
     * access, another component, an error - nothing happens and the field stays "off". A field
     * that was replaced or renamed meanwhile is left alone.
     *
     * @param {Object} ctx Runtime context with fetchSubscripts(usage, slots) -> Promise of
     *     {slot: {input: {c, s}}}.
     * @param {number|string} slot Slot of the field.
     * @param {string} name Name attribute of the STACK input.
     * @param {Element} element The STACK input.
     * @param {Function} apply Called with {consolidate, insertstars, active, unknown: false}.
     * @returns {?Promise} The pending answer, or null when there is nothing to ask.
     */
    function rebind(ctx, slot, name, element, apply) {
        var usage = (/^q(\d+):/.exec(name || '') || [])[1];
        var input = inputName(name);
        if (!ctx || typeof ctx.fetchSubscripts !== 'function' || !usage || !input || !element) {
            return null;
        }
        var queues = ctx.subscriptsQueue || (ctx.subscriptsQueue = {});
        var queue = queues[usage];
        if (!queue) {
            queue = queues[usage] = {slots: []};
            queue.promise = new Promise(function(resolve) {
                setTimeout(function() {
                    delete queues[usage];
                    resolve(Promise.resolve(ctx.fetchSubscripts(Number(usage), queue.slots)).catch(function() {
                        return null;
                    }));
                }, 0);
            });
        }
        if (queue.slots.indexOf(Number(slot)) < 0) {
            queue.slots.push(Number(slot));
        }
        return queue.promise.then(function(bySlot) {
            if (!bySlot || !Object.prototype.hasOwnProperty.call(bySlot, String(slot))
                    || !element.isConnected || element.getAttribute('name') !== name) {
                return null;
            }
            var entry = bySlot[String(slot)][input] || null;
            var consolidate = !!(entry && entry.c);
            var insertstars = entry && typeof entry.s === 'number' ? entry.s : -1;
            var rule = {
                consolidate: consolidate,
                insertstars: insertstars,
                active: consolidate && SAFE_INSERTSTARS.indexOf(insertstars) >= 0,
                unknown: false
            };
            apply(rule);
            return rule;
        });
    }

    return {
        SAFE_INSERTSTARS: SAFE_INSERTSTARS,
        EXPLICIT_INSERTSTARS: EXPLICIT_INSERTSTARS,
        keepsProductStar: keepsProductStar,
        initialFields: initialFields,
        ruleFor: ruleFor,
        rebind: rebind,
        inputName: inputName,
        expandAtoms: expandAtoms,
        attach: attach,
        exclusions: exclusions,
        letterRunLeftOf: letterRunLeftOf
    };
});
