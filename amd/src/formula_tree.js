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
 * What the editor needs to know about the tree MathQuill keeps of a formula.
 *
 * MathQuill's public interface has no way to say where the cursor is, to select a part, or to find the
 * next empty place. This module is the only one that walks its nodes for that; -1 and 1 are MathQuill's
 * left and right.
 *
 * @module     local_stackmatheditor/formula_tree
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /**
     * Where the cursor is in a MathQuill field, as a path that fits an identical copy (#130 AK01).
     *
     * From the root block down: for each level the index of the command in its block and the
     * index of the block in that command (a matrix cell, a numerator, an exponent ...), and at
     * the end the number of nodes left of the cursor. A copy has the same structure as its
     * source, so the same path names the corresponding cell there.
     *
     * @param {Object} mq MathQuill field.
     * @returns {?Object[]} Path ({command, block} per level, then {offset}), or null.
     */
    function cursorPath(mq) {
        var ctrl = mq && mq.__controller;
        var cursor = ctrl && ctrl.cursor;
        if (!cursor || !cursor.parent) {
            return null;
        }
        // The nodes left of the cursor: the index of its left neighbour, plus one.
        var offset = cursor[-1] ? indexAmong(cursor.parent, cursor[-1]) + 1 : 0;
        var path = [{offset: offset}];
        var block;
        for (block = cursor.parent; block && block !== ctrl.root; block = block.parent && block.parent.parent) {
            var command = block.parent;
            if (!command || !command.parent) {
                return null;
            }
            path.unshift({command: indexAmong(command.parent, command), block: indexAmong(command, block)});
            if (path[0].command < 0 || path[0].block < 0) {
                return null;
            }
        }
        return block === ctrl.root ? path : null;
    }

    /**
     * The index of a MathQuill node among its parent's children (-1 and 1: left and right).
     *
     * @param {Object} parent MathQuill node.
     * @param {Object} child MathQuill node.
     * @returns {number} Index, or -1.
     */
    function indexAmong(parent, child) {
        var i = 0;
        for (var c = parent.ends ? parent.ends[-1] : null; c; c = c[1]) {
            if (c === child) {
                return i;
            }
            i++;
        }
        return -1;
    }

    /**
     * The n-th child of a MathQuill node, or null.
     *
     * @param {Object} parent MathQuill node.
     * @param {number} n Index.
     * @returns {?Object} Child.
     */
    function childAt(parent, n) {
        var c = parent && parent.ends ? parent.ends[-1] : null;
        for (var i = 0; c && i < n; i++) {
            c = c[1];
        }
        return c || null;
    }

    /**
     * Show another formula in a field, as a change of the answer.
     *
     * MathQuill reports what it draws anew, but it exchanges digits at the end ("12" to "17") without a
     * word: the student would see one answer and STACK would have the other. So the change is reported here;
     * a second report of the same content writes nothing.
     *
     * @param {Object} mq MathQuill field.
     * @param {string} latex Formula.
     */
    function replace(mq, latex) {
        var ctrl = mq.__controller;
        mq.latex(latex);
        if (ctrl && typeof ctrl.handle === 'function') {
            ctrl.handle('edit');
        }
    }

    /**
     * Put the cursor of a field where a path says (see cursorPath()). A path that does not fit
     * (the copy was changed before the focus) leaves the cursor at the end of the field: the
     * documented fallback.
     *
     * @param {Object} mq MathQuill field.
     * @param {?Object[]} path Path.
     * @returns {boolean} The path fitted.
     */
    function placeCursor(mq, path) {
        var ctrl = mq && mq.__controller;
        if (!ctrl || !ctrl.cursor || !path || !path.length) {
            return false;
        }
        var block = ctrl.root;
        for (var i = 0; i < path.length - 1 && block; i++) {
            block = childAt(childAt(block, path[i].command), path[i].block);
        }
        if (!block) {
            return false;
        }
        var offset = path[path.length - 1].offset;
        if (offset === 0) {
            ctrl.cursor.insAtLeftEnd(block);
            return true;
        }
        var node = childAt(block, offset - 1);
        if (!node) {
            return false;
        }
        ctrl.cursor.insRightOf(node);
        return true;
    }

    /** MathQuill's direction constants (its L and R). */
    var L = -1;
    var R = 1;

    /** One digit or the point in a number. A comma may as well separate the elements of a set. */
    var DIGIT = /^[0-9.]$/;

    /** One letter: a Latin one, or a command such as \alpha. */
    var LETTER = /^([A-Za-z]|\\[A-Za-z]+)$/;

    /** Signs that end a term: sums, relations, sets, logic, separators. */
    var SEPARATORS = [
        '+', '-', '=', '<', '>', ',', ';', '|', '\\pm', '\\mp', '\\ne', '\\neq', '\\le', '\\leq', '\\ge', '\\geq',
        '\\in', '\\notin', '\\cup', '\\cap', '\\setminus', '\\subset', '\\supset', '\\subseteq', '\\supseteq',
        '\\neg', '\\land', '\\wedge', '\\lor', '\\vee', '\\Rightarrow', '\\Leftarrow', '\\Leftrightarrow'
    ];

    /**
     * MathQuill's cursor of a field.
     *
     * @param {Object} field MathQuill field.
     * @returns {?Object} Cursor, or null.
     */
    function cursorOf(field) {
        return (field && field.__controller && field.__controller.cursor) || null;
    }

    /**
     * Is something selected?
     *
     * @param {Object} field MathQuill field.
     * @returns {boolean}
     */
    function hasSelection(field) {
        var cursor = cursorOf(field);
        return !!(cursor && cursor.selection && cursor.selection.ends && cursor.selection.ends[L]);
    }

    /**
     * The LaTeX of the selection.
     *
     * @param {Object} field MathQuill field.
     * @returns {string} LaTeX, '' without a selection.
     */
    function selectionLatex(field) {
        return hasSelection(field) ? cursorOf(field).selection.join('latex').trim() : '';
    }

    /**
     * Drop the selection, the cursor stays where it is.
     *
     * @param {Object} field MathQuill field.
     */
    function clearSelection(field) {
        var cursor = cursorOf(field);
        if (cursor) {
            if (cursor.selection) {
                cursor.clearSelection();
                cursor.show();
            }
            cursor.endSelection();
        }
    }

    /**
     * Drop the selection and go behind it.
     *
     * @param {Object} field MathQuill field.
     */
    function leaveSelection(field) {
        var cursor = cursorOf(field);
        var last = hasSelection(field) ? cursor.selection.ends[R] : null;
        clearSelection(field);
        if (last) {
            cursor.insRightOf(last);
        }
    }

    /**
     * Select the nodes from one to another of the same block.
     *
     * @param {Object} field MathQuill field.
     * @param {Object} first Leftmost MathQuill node.
     * @param {Object} last Rightmost MathQuill node.
     */
    function select(field, first, last) {
        var cursor = cursorOf(field);
        clearSelection(field);
        cursor.insLeftOf(first);
        cursor.startSelection();
        cursor.insRightOf(last);
        cursor.select();
    }

    /**
     * What a node is written as, without the space MathQuill puts after a command.
     *
     * @param {Object} node MathQuill node.
     * @returns {string} LaTeX.
     */
    function latexOf(node) {
        return String(node.latex()).trim();
    }

    /**
     * Is a node an index or an exponent?
     *
     * @param {Object} node MathQuill node.
     * @returns {boolean}
     */
    function isScript(node) {
        return !!(node && (node.sub || node.sup));
    }

    /**
     * Is a node a sign that ends a term?
     *
     * @param {Object} node MathQuill node.
     * @returns {boolean}
     */
    function isSeparator(node) {
        return SEPARATORS.indexOf(latexOf(node)) !== -1;
    }

    /**
     * Widen a pair of nodes to both sides as long as the neighbours fit.
     *
     * @param {Object} first Leftmost node.
     * @param {Object} last Rightmost node.
     * @param {Function} fits Takes a node, returns whether it belongs to the same part.
     * @returns {Object[]} The new pair.
     */
    function widen(first, last, fits) {
        while (first[L] && fits(first[L])) {
            // The neighbour of a MathQuill node; the key is a constant, -1 or 1.
            // nosemgrep: prototype-pollution-loop
            first = first[L];
        }
        while (last[R] && fits(last[R])) {
            // The neighbour of a MathQuill node; the key is a constant, -1 or 1.
            // nosemgrep: prototype-pollution-loop
            last = last[R];
        }
        return [first, last];
    }

    /**
     * The number, name or structure at the cursor, with its index and exponent.
     *
     * @param {Object} cursor MathQuill cursor.
     * @returns {?Object[]} First and last node, or null in an empty block.
     */
    function wordAt(cursor) {
        var node = cursor[L] || cursor[R];
        var pair;
        if (!node) {
            return null;
        }
        if (isScript(node) && node[L]) {
            node = node[L];
        }
        pair = [node, node];
        [DIGIT, LETTER].forEach(function(kind) {
            if (kind.test(latexOf(node))) {
                pair = widen(node, node, function(next) {
                    return kind.test(latexOf(next)) && !isSeparator(next);
                });
            }
        });
        while (isScript(pair[1][R])) {
            pair[1] = pair[1][R];
        }
        return pair;
    }

    /**
     * Select more: the word at the cursor, then its term, then the whole line or cell, then the
     * structure around it, and on from there.
     *
     * @param {Object} field MathQuill field.
     * @returns {boolean} False when there is nothing more to select.
     */
    function expand(field) {
        var cursor = cursorOf(field);
        var now;
        var pair;
        var block;
        if (!cursor) {
            return false;
        }
        if (!hasSelection(field)) {
            pair = wordAt(cursor);
            if (!pair) {
                return false;
            }
            select(field, pair[0], pair[1]);
            return true;
        }
        now = [cursor.selection.ends[L], cursor.selection.ends[R]];
        block = now[0].parent;
        pair = widen(now[0], now[1], function(next) {
            return !isSeparator(next);
        });
        if (pair[0] === now[0] && pair[1] === now[1]) {
            pair = [block.ends[L], block.ends[R]];
        }
        if (pair[0] === now[0] && pair[1] === now[1]) {
            if (block === field.__controller.root) {
                return false;
            }
            pair = [block.parent, block.parent];
            if (isScript(pair[0]) && pair[0][L]) {
                // An exponent alone is no part of a formula; it goes with what it belongs to.
                pair[0] = pair[0][L];
            }
        }
        select(field, pair[0], pair[1]);
        return true;
    }

    /**
     * The first empty place in some nodes and in what is inside them.
     *
     * @param {Object} first First node.
     * @param {Object} last Last node.
     * @returns {?Object} An empty MathQuill block, or null.
     */
    function firstEmpty(first, last) {
        var found = null;
        for (var node = first; node && !found; node = node === last ? null : node[R]) {
            for (var block = node.ends ? node.ends[L] : null; block && !found; block = block[R]) {
                found = block.ends && block.ends[L] ? firstEmpty(block.ends[L], block.ends[R]) : block;
                if (found === block && !block.ends) {
                    found = null;
                }
            }
        }
        return found;
    }

    /**
     * Remember where something is about to be inserted.
     *
     * @param {Object} field MathQuill field.
     * @returns {Object} Mark for insertedSince().
     */
    function mark(field) {
        var cursor = cursorOf(field);
        var selection = cursor.selection && cursor.selection.ends;
        return {parent: cursor.parent, left: selection ? selection[L][L] : cursor[L]};
    }

    /**
     * What was inserted between a mark and the cursor.
     *
     * @param {Object} field MathQuill field.
     * @param {Object} from Result of mark().
     * @returns {?Object[]} First and last node, or null when nothing was inserted there.
     */
    function insertedSince(field, from) {
        var cursor = cursorOf(field);
        var first = from.left ? from.left[R] : from.parent.ends[L];
        if (cursor.parent !== from.parent || !first || first === cursor[R]) {
            return null;
        }
        return [first, cursor[L]];
    }

    return /** @alias module:local_stackmatheditor/formula_tree */ {
        cursorPath: cursorPath,
        replace: replace,
        placeCursor: placeCursor,
        cursorOf: cursorOf,
        hasSelection: hasSelection,
        selectionLatex: selectionLatex,
        clearSelection: clearSelection,
        leaveSelection: leaveSelection,
        select: select,
        expand: expand,
        firstEmpty: firstEmpty,
        mark: mark,
        insertedSince: insertedSince
    };
});
