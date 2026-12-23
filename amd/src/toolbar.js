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
 * Shared toolbar builder for STACK MathEditor.
 *
 * @module     local_stackmatheditor/toolbar
 * @package
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'jquery',
    'local_stackmatheditor/structured_input',
    'local_stackmatheditor/structured_popup',
    'local_stackmatheditor/toolbar_layout',
    'local_stackmatheditor/button_name'
], function($, Model, Popup, Layout, ButtonName) {
    'use strict';

    /**
     * Write a developer-level debug message to the browser console.
     *
     * Only active when Moodle developer debug mode is enabled
     * (M.cfg.developerdebug is truthy). Silent on production sites.
     *
     * @param {string} msg Message to log.
     */
    function dbg(msg) {
        if (window.M && window.M.cfg && window.M.cfg.developerdebug) {
            window.console.log('[SME-tb] ' + msg);
        }
    }


    /**
     * Resolve the target MQ field.
     *
     * @param {Object|Function} target MQ field or getter.
     * @returns {Object|null} MathQuill field.
     */
    function resolve(target) {
        if (typeof target === 'function') {
            return target();
        }
        return target || null;
    }

    /**
     * Extract button elements from a group definition.
     * Handles:
     * - {label, elements: [...]}  (definitions.php)
     * - {label, elements: {0:..}} (PHP object)
     * - [...]                     (direct array)
     *
     * @param {*} group Group definition.
     * @returns {Array} Array of button element objects.
     */
    function extractElements(group) {
        if (!group) {
            return [];
        }
        if (group.elements) {
            var els = group.elements;
            if (Array.isArray(els)) {
                return els;
            }
            if (typeof els === 'object') {
                return Object.values(els);
            }
        }
        if (Array.isArray(group)) {
            return group;
        }
        if (typeof group === 'object'
            && !group.label
            && !group.default_enabled) {
            return Object.values(group);
        }
        return [];
    }

    /**
     * Determine the MathQuill action and command
     * from an element definition. Supports multiple
     * property name conventions:
     *
     * - {cmd: "\\sqrt"}           → cmd("\\sqrt")
     * - {write: "\\frac{}{}")}    → write("\\frac{}{}")
     * - {latex: "\\pi"}           → cmd("\\pi")
     * - {keystroke: "Backspace"}  → keystroke(...)
     * - {matrix: {rows, columns}} → insertMatrix(...)
     * - {action: "write", cmd: …} → explicit action
     *
     * @param {Object} el Element definition.
     * @returns {Object} {action, command} or null.
     */
    function resolveCommand(el) {
        // "popup" property → the toolbar opens a chooser. The structure itself is built
        // from the structured model, never from a LaTeX string.
        if (el.popup) {
            return {action: 'popup', command: el.popup};
        }

        // "matrix" property → insertMatrix action. A matrix is a structure with its own API in
        // MathQuill, not a LaTeX string that could be written into the field.
        if (el.matrix) {
            return {action: 'matrix', command: el.matrix};
        }

        // Explicit action property.
        if (el.action && el.cmd) {
            return {action: el.action, command: el.cmd};
        }

        // "write" property → write action.
        if (el.write) {
            return {action: 'write', command: el.write};
        }

        // "cmd" property → cmd action.
        if (el.cmd) {
            return {action: 'cmd', command: el.cmd};
        }

        // "latex" property → cmd action.
        if (el.latex) {
            return {action: 'cmd', command: el.latex};
        }

        // "keystroke" property → keystroke action.
        if (el.keystroke) {
            return {
                action: 'keystroke',
                command: el.keystroke
            };
        }

        // "command" property (alternative name).
        if (el.command) {
            return {action: 'cmd', command: el.command};
        }

        return null;
    }

    /**
     * Determine the button label from an element definition.
     *
     * Checks properties in this priority order: display_html (raw HTML,
     * no MathJax), display (plain text), display_latex / displayLatex
     * (MathJax rendered), label containing backslash (MathJax rendered),
     * label (plain text).
     *
     * @param {Object} el Element definition.
     * @returns {Object} {html, latex, text, needsTypeset} or null.
     */
    function resolveLabel(el) {
        // Property display_html: raw HTML label, highest priority, no MathJax.
        if (el.display_html) {
            return {
                html: '<span class="sme-tb-lbl sme-tb-lbl-html">'
                    + el.display_html + '</span>',
                needsTypeset: false
            };
        }

        // Property display: plain-text label.
        if (el.display) {
            return {html: null, text: el.display, needsTypeset: false};
        }

        // Property display_latex / displayLatex: MathJax-rendered label.
        // The LaTeX goes in as text: MathJax typesets the text content, and a "<" or "&" in it
        // stays a character instead of becoming markup (#122).
        var dl = el.display_latex || el.displayLatex;
        if (dl) {
            return {html: null, latex: '\\(' + dl + '\\)', needsTypeset: true};
        }

        // Label containing backslash: treat as LaTeX, render with MathJax.
        if (el.label && el.label.indexOf('\\') >= 0) {
            return {html: null, latex: '\\(' + el.label + '\\)', needsTypeset: true};
        }

        // Plain label: render as text.
        if (el.label) {
            return {html: null, text: el.label, needsTypeset: false};
        }

        return null;
    }

    /**
     * Insert a structured model into the field.
     *
     * The model decides; MathQuill gets the shape through its own structure API, so no LaTeX
     * string is assembled here.
     *
     * @param {Object} field MathQuill field.
     * @param {Object} model Structured model.
     */
    function insertModel(field, model) {
        var size = Model.dimensions(model);

        if (model.type === 'vector') {
            if (model.orientation === 'row') {
                field.insertRowVector(model.elements.length, Model.ENVIRONMENTS.vector);
            } else {
                field.insertColumnVector(model.elements.length, Model.ENVIRONMENTS.vector);
            }
        } else {
            field.insertMatrix({
                rows: size.rows,
                columns: size.columns,
                environment: Model.ENVIRONMENTS.matrix
            });
        }

        field.focus();
    }

    /** MathQuill's direction constants (its L and R). */
    var L = -1;
    var R = 1;

    /**
     * Is this MathQuill node a matrix (the fork's Matrix: a grid of cells)?
     *
     * @param {*} node MathQuill node.
     * @returns {boolean}
     */
    function isMatrixNode(node) {
        return !!(node && Array.isArray(node.cells) && typeof node.rowCount === 'number'
            && typeof node.columnCount === 'number');
    }

    /**
     * The structure a chooser would change: the matrix or vector selected as a whole object, or
     * the innermost one whose cell holds the cursor (#129 AK01). A selection of anything else -
     * several objects, a structure with other terms - is no target: the chooser then inserts,
     * it does not guess.
     *
     * @param {Object} field MathQuill field.
     * @returns {?Object} The MathQuill matrix node, or null.
     */
    function structureNode(field) {
        var controller = field && field.__controller;
        var cursor = controller && controller.cursor;
        if (!cursor) {
            return null;
        }
        var selection = cursor.selection;
        if (selection && selection.ends) {
            var first = selection.ends[L];
            return first && first === selection.ends[R] && isMatrixNode(first) ? first : null;
        }
        for (var block = cursor.parent; block; block = block.parent ? block.parent.parent : null) {
            if (isMatrixNode(block.parent)) {
                return block.parent;
            }
        }
        return null;
    }

    /**
     * The last node of a selection that holds a structure without being exactly one.
     *
     * @param {Object} field MathQuill field.
     * @returns {?Object} MathQuill node to insert after, or null.
     */
    function ambiguousSelectionEnd(field) {
        var cursor = field.__controller && field.__controller.cursor;
        var selection = cursor && cursor.selection;
        if (!selection || !selection.ends || !selection.ends[L]) {
            return null;
        }
        var found = false;
        for (var n = selection.ends[L]; n; n = n === selection.ends[R] ? null : n[R]) {
            found = found || containsStructure(n);
        }
        return found ? selection.ends[R] : null;
    }

    /**
     * Is this node a structure, or is there one inside it?
     *
     * @param {Object} node MathQuill node.
     * @returns {boolean}
     */
    function containsStructure(node) {
        if (isMatrixNode(node)) {
            return true;
        }
        var children = [];
        for (var c = node && node.ends ? node.ends[L] : null; c; c = c[R]) {
            children.push(c);
        }
        return children.some(containsStructure);
    }

    /**
     * Describe a structure in the terms the choosers use.
     *
     * A 1 x n or n x 1 matrix is a vector to this editor, which is how it was inserted, so the
     * vector chooser recognises it as one and the matrix chooser as a matrix. A 1 x 1 matrix is a
     * matrix: one component is no vector (the choosers start vectors at 2, #128 AK04).
     *
     * @param {Object} node MathQuill matrix node.
     * @returns {Object} {rows, columns, dimension, orientation, isVector, cells}.
     */
    function describeNode(node) {
        var rows = node.rowCount;
        var columns = node.columnCount;
        var cells = [];
        for (var r = 0; r < rows; r++) {
            for (var c = 0; c < columns; c++) {
                cells.push(node.cells[r][c].latex());
            }
        }
        return {
            rows: rows,
            columns: columns,
            isVector: (rows === 1 || columns === 1) && rows * columns > 1,
            orientation: rows === 1 ? 'row' : 'column',
            dimension: rows === 1 ? columns : rows,
            cells: cells
        };
    }

    /**
     * Describe the structure the cursor is in or that is selected, in the terms the choosers use.
     *
     * @param {Object} field MathQuill field.
     * @returns {?Object} {rows, columns, dimension, orientation, isVector, cells} or null.
     */
    function structureAtCursor(field) {
        var node = structureNode(field);
        return node ? describeNode(node) : null;
    }

    /**
     * Is the node still part of this field (not removed, the field not replaced)?
     *
     * @param {Object} field MathQuill field.
     * @param {Object} node MathQuill node.
     * @returns {boolean}
     */
    function stillInField(field, node) {
        var root = field && field.__controller && field.__controller.root;
        for (var n = node; n; n = n.parent) {
            if (n === root) {
                return true;
            }
            // MathQuill keeps the parent of a removed node (Fragment.disown): only a node its
            // parent still lists among its children is in the tree. Without this, a structure
            // replaced by field.latex() still looked attached, and the insertion next to it threw
            // inside MathQuill instead of being refused (#129 AK07).
            if (!n.parent || !listsChild(n.parent, n)) {
                return false;
            }
        }
        return false;
    }

    /**
     * Whether a MathQuill node lists another one among its children (its ends and the sibling
     * links between them; -1 and 1 are MathQuill's left and right).
     *
     * @param {Object} parent MathQuill node.
     * @param {Object} child MathQuill node.
     * @returns {boolean} The child is one of the parent's children.
     */
    function listsChild(parent, child) {
        for (var c = parent.ends ? parent.ends[-1] : null; c; c = c[1]) {
            if (c === child) {
                return true;
            }
        }
        return false;
    }

    /**
     * Put the cursor into the first cell of a structure (no selection), so that the fork's
     * structure API acts on it.
     *
     * @param {Object} field MathQuill field.
     * @param {Object} node MathQuill matrix node.
     */
    function enterStructure(field, node) {
        var cursor = field.__controller.cursor;
        if (cursor.selection && typeof cursor.clearSelection === 'function') {
            cursor.clearSelection();
        }
        cursor.insAtRightEnd(node.cells[0][0]);
    }

    /**
     * Tell the editor's own handler that the field changed (it syncs the STACK input once).
     *
     * @param {Object} field MathQuill field.
     */
    function edited(field) {
        var controller = field.__controller;
        if (controller && typeof controller.handle === 'function') {
            controller.handle('edit');
        }
    }

    /**
     * Change the size of the structure the cursor is in.
     *
     * Asks first when filled cells would be discarded: growing is free, shrinking is not, and a
     * student should not lose an entry to a menu choice.
     *
     * @param {Object} field MathQuill field.
     * @param {Object} model Structured model with the requested size.
     * @param {Object} strings Language strings.
     * @returns {boolean} True when the structure was resized.
     */
    function resizeStructure(field, model, strings) {
        var size = Model.dimensions(model);
        var preview = field.resizeMatrix({
            rows: size.rows,
            columns: size.columns,
            dryRun: true
        });

        if (!preview.from) {
            return false;
        }

        if (preview.cellsLost > 0 && !confirmLoss(preview.cellsLost, strings)) {
            return true;
        }

        field.resizeMatrix({rows: size.rows, columns: size.columns});
        field.focus();

        return true;
    }

    /**
     * Ask before filled cells are discarded.
     *
     * @param {number} count Filled cells that would go.
     * @param {Object} strings Language strings.
     * @returns {boolean} True to go on.
     */
    function confirmLoss(count, strings) {
        // No English fallback: a missing string shows as Moodle's "[[key]]" marker.
        var question = (strings.resize_confirm || '[[resize_confirm]]').replace('{a}', count);
        // eslint-disable-next-line no-alert
        return window.confirm(question);
    }

    /**
     * Turn a column vector into a row vector or back, keeping every component (#129 AK03, AK04).
     *
     * The components are read from the cells, a vector of the new shape takes the old one's
     * place, and each component is written into its new cell - in order, empty ones stay empty.
     * A dimension chosen at the same time applies after the transposition: growing adds empty
     * components at the end, shrinking asks first when filled components would go.
     *
     * @param {Object} field MathQuill field.
     * @param {Object} node MathQuill matrix node of the vector.
     * @param {Object} model The vector model chosen (new dimension and orientation).
     * @param {Object} strings Language strings.
     * @returns {boolean} True when the vector was changed or the change was declined.
     */
    function transposeVector(field, node, model, strings) {
        var values = describeNode(node).cells;
        var dimension = model.elements.length;
        var lost = values.slice(dimension).filter(function(v) {
            return v.trim() !== '';
        }).length;
        if (lost > 0 && !confirmLoss(lost, strings)) {
            return true;
        }
        var kept = values.slice(0, dimension);
        while (kept.length < dimension) {
            kept.push('');
        }
        var cursor = field.__controller.cursor;
        if (cursor.selection && typeof cursor.clearSelection === 'function') {
            cursor.clearSelection();
        }
        cursor.insRightOf(node);
        if (model.orientation === 'row') {
            field.insertRowVector(dimension, node.environment || Model.ENVIRONMENTS.vector);
        } else {
            field.insertColumnVector(dimension, node.environment || Model.ENVIRONMENTS.vector);
        }
        var made = structureNode(field);
        node.remove();
        kept.forEach(function(value, index) {
            if (value === '') {
                return;
            }
            cursor.insAtRightEnd(model.orientation === 'row' ? made.cells[0][index] : made.cells[index][0]);
            field.write(value);
        });
        cursor.insAtRightEnd(made.cells[0][0]);
        made.bubble(function(n) {
            if (typeof n.reflow === 'function') {
                n.reflow();
            }
            return undefined;
        });
        edited(field);
        field.focus();
        return true;
    }

    /**
     * Apply a chooser's result to the structure it was opened on (#129).
     *
     * The same size and orientation change nothing - no write, no second vector. A vector whose
     * orientation changes is transposed; any other change of size is a resize that keeps the top
     * left part. A structure that is gone, or a field that was replaced meanwhile, is left alone:
     * nothing is inserted in its place.
     *
     * @param {Object} field MathQuill field at confirmation.
     * @param {Object} target {field, node, described} captured when the chooser opened.
     * @param {Object} model Chosen model.
     * @param {Object} strings Language strings.
     * @returns {boolean} False when the structure is gone and nothing was changed.
     */
    function editStructure(field, target, model, strings) {
        if (field !== target.field || !stillInField(field, target.node)) {
            dbg('the structure the chooser was opened on is gone: nothing changed');
            return false;
        }
        var size = Model.dimensions(model);
        var was = target.described;
        if (model.type === 'vector' && was.isVector && model.orientation !== was.orientation) {
            transposeVector(field, target.node, model, strings);
            return true;
        }
        if (size.rows === was.rows && size.columns === was.columns) {
            enterStructure(field, target.node);
            field.focus();
            return true;
        }
        enterStructure(field, target.node);
        resizeStructure(field, model, strings);
        return true;
    }

    /**
     * Open the chooser for a structure, then change what is there or insert something new.
     *
     * @param {string} kind Either "matrix" or "vector".
     * @param {HTMLElement} button Button that was activated.
     * @param {Object|Function} target MQ field or getter.
     * @param {Object} defs Runtime definitions, for the language strings.
     */
    function insertFromPopup(kind, button, target, defs) {
        var open = kind === 'vector' ? Popup.openVectorChooser : Popup.openMatrixGrid;
        var field = resolve(target);
        var node = field ? structureNode(field) : null;
        var current = node ? describeNode(node) : null;
        var strings = (defs && defs.strings) || {};

        // The chooser only offers to change what it could have made: the vector chooser for a
        // single row or column, the matrix chooser for everything else.
        if (current && current.isVector !== (kind === 'vector')) {
            current = null;
            node = null;
        }

        var max = maxDimensionFor(defs);

        // A structure larger than the chooser offers here (an older answer, a pasted one, a
        // lower limit since) is not resized by it: confirming would cut it down to the limit.
        // The chooser then makes a new structure, right of the large one and not inside it, and
        // says so (#113, #129 AK02).
        var limit = Model.clampDimension(max);
        var tooLarge = null;
        if (current && Math.max(current.rows || 0, current.columns || 0, current.dimension || 0) > limit) {
            tooLarge = node;
            current = null;
            node = null;
        }
        var edit = node ? {field: field, node: node, described: current} : null;
        // A selection that holds structures but is not one of them is ambiguous: the chooser
        // neither guesses a target nor replaces the selection, it inserts after it (#129 AK01).
        var after = !edit && !tooLarge && field ? ambiguousSelectionEnd(field) : null;

        var element = open(button, function(model) {
            var f = resolve(target);
            if (!f) {
                return;
            }
            try {
                structureNotice(button, '');
                if (edit) {
                    if (editStructure(f, edit, model, strings) === false) {
                        structureNotice(button, strings.structure_target_gone);
                    }
                    return;
                }
                // A chooser opened on a structure it may not change, or on an ambiguous selection,
                // inserts right after that structure or selection - and only there. When that place
                // is gone by the time of the confirmation (the structure deleted, the field
                // replaced, another field active), nothing is inserted anywhere else: the field
                // stays as it is, and the notice says so (#129 AK02/AK07).
                var anchor = tooLarge || after;
                if (anchor) {
                    if (f !== field || !stillInField(f, anchor)) {
                        dbg('the place the chooser was opened on is gone: nothing inserted');
                        structureNotice(button, strings.structure_target_gone);
                        return;
                    }
                    var cursor = f.__controller.cursor;
                    if (cursor.selection && typeof cursor.clearSelection === 'function') {
                        cursor.clearSelection();
                    }
                    cursor.insRightOf(anchor);
                }
                insertModel(f, model);
            } catch (ex) {
                dbg('Error: ' + ex.message);
            }
        }, current, max);
        if (tooLarge && element && strings.structure_too_large) {
            var note = document.createElement('div');
            note.className = 'sme-structured-popup-note';
            note.setAttribute('role', 'note');
            note.id = 'sme-structured-popup-note-' + Date.now();
            note.textContent = strings.structure_too_large;
            element.insertBefore(note, element.firstChild);
            element.setAttribute('aria-describedby', note.id);
        }
    }

    /**
     * Say next to the toolbar that a chooser's confirmation changed nothing, or clear that notice.
     *
     * A polite status in the editor's own wrapper (one per editor), visible and read by screen
     * readers; the next confirmation of a chooser clears it.
     *
     * @param {HTMLElement} button The chooser's toolbar button.
     * @param {string} text Notice, or '' to clear it.
     */
    function structureNotice(button, text) {
        var wrap = button && button.closest ? (button.closest('.sme-input-wrap') || button.parentNode) : null;
        if (!wrap) {
            return;
        }
        var status = wrap.querySelector('.sme-structure-status');
        if (!status) {
            if (!text) {
                return;
            }
            status = document.createElement('div');
            status.className = 'sme-structure-status';
            status.setAttribute('role', 'status');
            status.setAttribute('aria-live', 'polite');
            wrap.appendChild(status);
        }
        status.textContent = text || '';
        status.hidden = !text;
    }

    /**
     * The chooser limit for this editor.
     *
     * Already resolved on the server; the client only has to find the number for its slot.
     *
     * @param {Object} defs Runtime definitions, with the slot's limit attached by the caller.
     * @returns {number} Largest structure the choosers may offer.
     */
    function maxDimensionFor(defs) {
        return (defs && defs._maxDimension) || Model.getLimits().fallback;
    }

    /**
     * Give a group the structure its break rule needs.
     *
     * Up to five buttons: nothing to do, the group stays whole. Beyond that, the first three and
     * the last three move into a cluster each, and the buttons in between stay direct children
     * of the group so that flexbox can break between them.
     *
     * The middle buttons are deliberately not wrapped in an element of their own, not even in
     * one with display:contents: a wrapper that has to be made invisible to the layout is a
     * wrapper that does not need to exist, and display:contents has a history of
     * dropping elements from the accessibility tree. Direct children wrap natively and no
     * browser has an opinion about them.
     *
     * The order of the buttons is untouched, so the DOM order, the visual order and the tab
     * order stay the same.
     *
     * @param {jQuery} $group Group element with its buttons already appended.
     */
    function clusterGroup($group) {
        var $buttons = $group.children();
        var layout = Layout.plan($buttons.length);

        if (layout.atomic) {
            return;
        }

        var $start = $('<span>').addClass('sme-tb-cluster sme-tb-cluster-start');
        var $end = $('<span>').addClass('sme-tb-cluster sme-tb-cluster-end');

        $buttons.slice(0, layout.start).appendTo($start);
        $buttons.slice($buttons.length - layout.end).appendTo($end);

        $group.addClass('sme-tb-group-wrap');
        $group.prepend($start);
        $group.append($end);
    }

    /**
     * Give a button its accessible name, once its face is set.
     *
     * The visible content is a symbol ("√") or an abbreviation ("sin"); screen readers need the
     * word from the language pack, and voice users say what they see: the name holds both
     * (WCAG 2.5.3, #147). A label MathJax typesets later shows other text than its source.
     *
     * @param {jQuery} $btn Button with its face.
     * @param {Object} el Element definition.
     * @param {?Object} labelInfo resolveLabel() of the element.
     */
    function nameButton($btn, el, labelInfo) {
        if (el.tooltip) {
            $btn.attr('aria-label', ButtonName.forButton(el.tooltip,
                labelInfo && labelInfo.needsTypeset ? '' : $btn.text()));
        }
    }

    /**
     * Create one toolbar button.
     *
     * @param {Object} el Element definition.
     * @param {Object|Function} target MQ field or getter.
     * @param {Object} defs Runtime definitions, for the language strings.
     * @returns {jQuery|null} Button or null.
     */
    function makeButton(el, target, defs) {
        if (!el || typeof el !== 'object') {
            return null;
        }

        var resolved = resolveCommand(el);
        if (!resolved) {
            return null;
        }

        var action = resolved.action;
        var command = resolved.command;

        var labelInfo = resolveLabel(el);

        var $btn = $('<button>')
            .attr('type', 'button')
            .addClass(
                'btn btn-sm btn-outline-secondary'
                + ' sme-tb-btn')
            .attr('title',
                el.tooltip || el.display
                || el.label || command);
        // Apply label.
        if (labelInfo && labelInfo.html) {
            // Only display_html, a constant of classes/definitions.php (the fraction glyph
            // <sup>a</sup>&#x2044;<sub>b</sub>), never user or teacher content (#122).
            // nosemgrep: sme-dom-xss-html-sink, prohibit-jquery-html
            $btn.html(labelInfo.html);
        } else if (labelInfo && labelInfo.latex) {
            $btn.append($('<span>').addClass('sme-tb-lbl').text(labelInfo.latex));
        } else if (labelInfo && labelInfo.text) {
            $btn.text(labelInfo.text);
        } else {
            $btn.text(command);
        }
        nameButton($btn, el, labelInfo);

        // Prevent focus steal from MQ field.
        $btn.on('mousedown', function(e) {
            e.preventDefault();
            e.stopPropagation();
        });

        // A template button whose symbol is one character (the integral "∫") is what that
        // character means when it is typed (#106): bindTypedStructures() routes it here. Not a
        // letter or digit: the "i" and "e" buttons must not turn typed letters into constants.
        if (action === 'write' && typeof el.display === 'string' && Array.from(el.display).length === 1
                && el.display.charCodeAt(0) >= 128) {
            $btn.attr('data-sme-glyph', el.display);
        }

        if (action === 'popup') {
            $btn.attr('aria-haspopup', 'dialog').attr('aria-expanded', 'false');
            // Which chooser this button opens, so a browser test can find it without relying on
            // a translated label.
            $btn.attr('data-command', command);
        }

        $btn.on('click', function(e) {
            e.preventDefault();
            e.stopPropagation();

            if (action === 'popup') {
                insertFromPopup(command, this, target, defs);
                return;
            }

            var f = resolve(target);
            if (!f) {
                return;
            }

            try {
                if (action === 'write') {
                    f.write(command);
                    // Templates: MathQuill leaves the cursor after the written LaTeX;
                    // 'left' moves it back into the template's first field (e.g. the integrand).
                    for (var steps = parseInt(el.left, 10) || 0; steps > 0; steps--) {
                        f.keystroke('Left');
                    }
                } else if (action === 'keystroke') {
                    f.keystroke(command);
                } else if (action === 'matrix') {
                    f.insertMatrix({
                        rows: parseInt(command.rows, 10) || 2,
                        columns: parseInt(command.columns, 10) || 2,
                        environment: command.environment || 'pmatrix'
                    });
                } else {
                    f.cmd(command);
                }
                f.focus();
            } catch (ex) {
                dbg('Error: ' + ex.message);
            }
        });

        return $btn;
    }

    /**
     * A typed character that is the symbol of a template button starts that template (#106).
     *
     * The integral sign typed through a keyboard layout or the character viewer becomes the same
     * structure the integral button builds - limits, integrand, "dx" - with the cursor in the
     * integrand, and only where the question offers that button. Elsewhere the character goes
     * to MathQuill as before; nothing is rebuilt from text typed later. Only a plain text insert
     * is taken over: an IME commit cannot be cancelled and is left alone.
     *
     * @param {Object} field MathQuill field.
     * @param {jQuery} $bar Its toolbar.
     */
    function bindTypedStructures(field, $bar) {
        var textarea = field && field.el && field.el().querySelector('textarea');
        if (!textarea || !$bar || !$bar.length) {
            return;
        }
        textarea.addEventListener('beforeinput', function(e) {
            if (e.inputType !== 'insertText' || !e.data || Array.from(e.data).length !== 1) {
                return;
            }
            // Only typed symbols (∫, ∂, ...): a letter or digit on the keyboard stays what it is,
            // even where a button shows it as its glyph (the imaginary unit i, Euler's e).
            if (e.data.charCodeAt(0) < 128) {
                return;
            }
            var $btn = $bar.find('button[data-sme-glyph]').filter(function() {
                return this.getAttribute('data-sme-glyph') === e.data;
            }).first();
            if (!$btn.length || $btn.prop('disabled')) {
                return;
            }
            e.preventDefault();
            $btn.trigger('click');
        }, true);
    }

    return /** @alias module:local_stackmatheditor/toolbar */ {

        bindTypedStructures: bindTypedStructures,
        structureAtCursor: structureAtCursor,

        /**
         * Build a toolbar from config and definitions.
         *
         * @param {Object|Function} target MQ field or getter.
         * @param {Object} config Enabled group flags.
         * @param {Object} defs Definitions.
         * @param {number} maxdimension Chooser limit for this slot, resolved on the server.
         * @returns {jQuery} Toolbar element.
         */
        build: function(target, config, defs, maxdimension) {
            var $bar = $('<div>').addClass('sme-toolbar');

            // The chooser limit is resolved per slot on the server; the caller knows the
            // slot, the toolbar only the number. It belongs to THIS toolbar: the definitions are
            // shared by every editor on the page, and writing the limit into them would let the
            // last toolbar built decide for all the others. A view of the definitions carries it.
            if (defs && maxdimension) {
                defs = Object.create(defs);
                defs._maxDimension = maxdimension;
            }

            // The dimension contract comes from the server, as everything else (#113).
            if (defs && defs.structuredDimension) {
                Model.setLimits(defs.structuredDimension);
            }

            // The popup labels come from the language pack via the definitions export.
            if (defs && defs.popupStrings) {
                Popup.setStrings(defs.popupStrings);
            }

            var groups = defs.groups
                || defs.elementGroups
                || {};

            var elements;
            var i;
            var $btn;
            var buttonCount = 0;

            // Only groups the definitions have, asked for by name (#153): a configuration is data, and
            // a key in it may be spelt like one of Object's own members.
            var isObject = !!config && typeof config === 'object';
            Object.keys(isObject ? config : {}).forEach(function(key) {
                if (!config[key] || !Object.prototype.hasOwnProperty.call(groups, key)) {
                    return;
                }

                elements = extractElements(groups[key]);
                if (!elements.length) {
                    return;
                }

                var $grp = $('<span>')
                    .addClass('sme-tb-group')
                    .attr('data-group', key);

                for (i = 0; i < elements.length; i++) {
                    $btn = makeButton(
                        elements[i], target, defs);
                    if ($btn) {
                        $grp.append($btn);
                        buttonCount++;
                    }
                }

                if ($grp.children().length > 0) {
                    clusterGroup($grp);
                    $bar.append($grp);
                }
            });

            dbg('built: ' + buttonCount
                + ' buttons');

            return $bar;
        },

        /**
         * Typeset toolbar labels via MathJax.
         * Retries if MathJax not ready yet.
         *
         * @param {jQuery} $bar Toolbar element.
         */
        typeset: function($bar) {
            if (!$bar || !$bar.length) {
                return;
            }

            /**
             * Try to typeset, retry if needed.
             *
             * @param {number} attempt Current attempt.
             */
            function tryTypeset(attempt) {
                if (window.MathJax
                    && window.MathJax.typesetPromise) {
                    window.MathJax.typesetPromise(
                        [$bar[0]]
                    ).then(function() {
                        dbg('MathJax typeset OK');
                        return null;
                    }).catch(function(e) {
                        dbg('MathJax error: ' + e);
                    });
                    return;
                }
                if (window.MathJax
                    && window.MathJax.Hub) {
                    window.MathJax.Hub.Queue(
                        ['Typeset',
                            window.MathJax.Hub, $bar[0]]);
                    return;
                }
                if (attempt < 10) {
                    setTimeout(function() {
                        tryTypeset(attempt + 1);
                    }, 300);
                }
            }

            setTimeout(function() {
                tryTypeset(0);
            }, 100);
        }
    };
});
