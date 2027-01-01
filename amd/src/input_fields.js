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
 * Single-line MathQuill editor for STACK input fields.
 *
 * Supports: data-stack-input-type="algebraic" and "units".
 *
 * @module     local_stackmatheditor/input_fields
 * @package
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'jquery',
    'local_stackmatheditor/tex2max',
    'local_stackmatheditor/max2tex',
    'local_stackmatheditor/input_methods',
    'local_stackmatheditor/editor_session',
    'local_stackmatheditor/formula_tree',
    'local_stackmatheditor/operator_map',
    'local_stackmatheditor/stack_bridge',
    'local_stackmatheditor/local_validation',
    'local_stackmatheditor/a11y',
    'local_stackmatheditor/editor_toggle',
    'local_stackmatheditor/subscripts',
    'local_stackmatheditor/text_commit',
    'local_stackmatheditor/chain_template',
    'local_stackmatheditor/held_latex',
    'local_stackmatheditor/safe_mount'
], function(
    $,
    tex2max,
    max2tex,
    InputMethods,
    Session,
    Tree,
    OperatorMap,
    Bridge,
    LocalValidation,
    A11y,
    Toggle,
    Subscripts,
    TextCommit,
    ChainTemplate,
    HeldLatex,
    SafeMount
) {
    'use strict';

    var TYPES = ['algebraic', 'units'];

    /**
     * A STACK field name or id: ..._ansN, the end of the name, never a sub-field (..._ansN_val,
     * ..._ansN_sub_0_0).
     */
    var LEGACY_NAME = /(^|_)ans\d+$/;

    /**
     * Build the selector for candidate fields.
     *
     * The typed selectors find what STACK 4.4+ marks; the *_ans* selectors only find candidates
     * for the legacy path - which of them really gets an editor is decided by fieldKind().
     *
     * @returns {string} Selector.
     */
    function selector() {
        var attrSelectors = TYPES.map(function(t) {
            return 'input[data-stack-input-type="' + t + '"]';
        });
        attrSelectors.push('input[name*="_ans"]', 'input[id*="_ans"]');
        return attrSelectors.join(',');
    }

    /**
     * Decide from the STACK metadata whether a field is one the editor supports.
     *
     * The explicit data-stack-input-type is authoritative: algebraic and units are supported, any
     * other value - geogebra, string (also the field of a Parsons block or of a JSXGraph custom
     * binding), json, freetext, numerical, singlechar, matrix, varmatrix, or a type a later STACK
     * adds - is not, whatever the field is called. Without the metadata (STACK before 4.4) a field
     * is supported only when it is positively an algebraic STACK input: a text input with STACK's
     * class "algebraic" (or "algebraic-right"), in a STACK question, whose name or id ends in
     * _ansN. The name convention alone is no proof of the type.
     *
     * @param {jQuery} $input Candidate input.
     * @returns {string} 'supported', 'foreign' (typed, not supported) or 'unknown'.
     */
    function fieldKind($input) {
        var type = $input.attr('data-stack-input-type');
        if (typeof type === 'string') {
            return TYPES.indexOf(type) !== -1 ? 'supported' : 'foreign';
        }
        var htmltype = ($input.attr('type') || 'text').toLowerCase();
        var cls = ' ' + ($input.attr('class') || '') + ' ';
        var named = LEGACY_NAME.test($input.attr('name') || '') || LEGACY_NAME.test($input.attr('id') || '');
        if (htmltype === 'text' && named
                && (cls.indexOf(' algebraic ') !== -1 || cls.indexOf(' algebraic-right ') !== -1)
                && $input.closest('.que.stack').length) {
            return 'supported';
        }
        return 'unknown';
    }

    /**
     * Trigger STACK's validation mechanism.
     * STACK listens for specific events on inputs.
     *
     * @param {jQuery} $input Hidden input.
     */
    function triggerStackValidation($input) {
        // One native input + change event; they reach jQuery handlers too.
        Bridge.triggerValidation($input[0]);
    }

    /**
     * The value an input holds now.
     *
     * The current value, not the value attribute: a browser that restored a form after reload,
     * a script that wrote the input, or a student who emptied it all leave the attribute behind,
     * and reading the attribute would bring back an answer nobody sees any more (#101).
     *
     * @param {HTMLElement} el Input or textarea.
     * @returns {string} Value.
     */
    function currentValue(el) {
        return el.value;
    }

    /**
     * May a callback that runs after creation still touch this input? Not once it has left the
     * page (a replaced question fragment) or became read-only or disabled (#112).
     *
     * @param {HTMLElement} el Input.
     * @returns {boolean} True while the input is attached and editable.
     */
    function attachedAndEditable(el) {
        return $.contains(document.documentElement, el) && !el.readOnly && !el.disabled;
    }

    /**
     * Sync MathQuill to hidden input.
     *
     * @param {Object} mqField MathQuill field.
     * @param {jQuery} $input Hidden input.
     * @param {Object} convOpts Conversion options.
     * @param {Function} dbg Debug logger.
     * @param {boolean} [silent] Write without raising events (right before a submit).
     * @param {Function} [finish] Turns the editor's Maxima into the input's value (#136).
     * @returns {string} The Maxima string that was written.
     */
    function syncToInput(mqField, $input, convOpts, dbg, silent, finish) {
        var latex = mqField.latex();
        var maxima = '';
        var result;
        var problems = [];
        if (latex && latex.trim()) {
            try {
                // An incomplete structure yields no CAS text and a local message.
                result = tex2max.analyse(latex, convOpts);
                maxima = result.maxima;
                problems = result.problems;
                LocalValidation.show(mqField.el(), result.problems.concat(result.notices || []));
            } catch (e) {
                maxima = latex;
            }
            if (problems.length) {
                // What the converter cannot write yet goes to STACK as the editor's LaTeX, which
                // STACK refuses as invalid: never an empty answer (EMPTYANSWER with allowempty),
                // never an earlier one - with a start of a calculation (F9-1) or without (#137).
                maxima = HeldLatex.held(latex);
            } else if (finish) {
                maxima = finish(maxima);
            }
        } else {
            LocalValidation.show(mqField.el(), []);
        }
        var oldVal = $input.val();
        $input.val(maxima);

        // Only trigger validation if value changed.
        if (maxima !== oldVal && !silent) {
            triggerStackValidation($input);
            dbg('Sync: LaTeX="' + latex
                + '" Maxima="' + maxima + '"');
        }

        // What we last wrote, so that the return channel can tell its own echo from a
        // change somebody else made.
        return maxima;
    }


    /**
     * Find a top-level relation operator in one expression.
     *
     * @param {string} expr Maxima fragment.
     * @returns {boolean} True if a top-level relation exists.
     */
    function hasTopLevelRelation(expr) {
        // Held LaTeX (#137): its commands are no relations or brackets of the line.
        var scan = HeldLatex.masked(expr);
        var depth = 0;
        var i;
        var twochar;
        for (i = 0; i < scan.length; i++) {
            if (scan.charAt(i) === '(') {
                depth++;
                continue;
            }
            if (scan.charAt(i) === ')') {
                depth = Math.max(0, depth - 1);
                continue;
            }
            if (depth !== 0) {
                continue;
            }
            twochar = scan.slice(i, i + 2);
            if (twochar === '<=' || twochar === '>=' || twochar === '#=' ||
                    twochar === '~=') {
                return true;
            }
            if (scan.charAt(i) === '=' || scan.charAt(i) === '<' ||
                    scan.charAt(i) === '>' || scan.charAt(i) === '#') {
                return true;
            }
        }
        return false;
    }

    /**
     * Split a Maxima expression at the top-level system join (nounand).
     *
     * @param {string} expr Maxima expression.
     * @returns {string[]} Parts or the original expression.
     */
    function splitTopLevelAnd(expr) {
        var parts = [];
        var depth = 0;
        var start = 0;
        var i;
        var prev;
        var next;
        var part;
        var kw = OperatorMap.SYSTEM_JOIN;
        // Brackets and joins are read from the masked text: in held LaTeX (#137) "\left(" or
        // "\text{nounand}" are none. As long as expr; the same text for every Maxima value.
        var scan = HeldLatex.masked(expr);

        for (i = 0; i < expr.length; i++) {
            if (scan.charAt(i) === '(') {
                depth++;
                continue;
            }
            if (scan.charAt(i) === ')') {
                depth = Math.max(0, depth - 1);
                continue;
            }
            if (depth !== 0 || scan.slice(i, i + kw.length) !== kw) {
                continue;
            }
            prev = i > 0 ? expr.charAt(i - 1) : '';
            next = i + kw.length < expr.length ? expr.charAt(i + kw.length) : '';
            if ((prev && /[A-Za-z0-9_]/.test(prev)) ||
                    (next && /[A-Za-z0-9_]/.test(next))) {
                continue;
            }
            part = expr.slice(start, i).trim();
            if (part) {
                parts.push(part);
            }
            start = i + kw.length;
            i += kw.length - 1;
        }

        part = expr.slice(start).trim();
        if (part) {
            parts.push(part);
        }

        return parts;
    }

    /**
     * Remove one pair of outer parentheses if they wrap the whole expression.
     *
     * @param {string} expr Expression.
     * @returns {string} Unwrapped expression.
     */
    function unwrapOuterParens(expr) {
        var text = (expr || '').trim();
        // Held LaTeX (#137): "\left(" and "\right)" are no brackets of the line.
        var scan = HeldLatex.masked(text);
        var depth = 0;
        var i;

        if (!text || scan.charAt(0) !== '(' ||
                scan.charAt(text.length - 1) !== ')') {
            return text;
        }

        for (i = 0; i < text.length; i++) {
            if (scan.charAt(i) === '(') {
                depth++;
            } else if (scan.charAt(i) === ')') {
                depth--;
                if (depth === 0 && i < text.length - 1) {
                    return text;
                }
            }
        }

        return text.slice(1, -1).trim();
    }

    /**
     * Detect a relation system: relations joined by the structural nounand.
     * A logical "and" (∧ button) is a statement, not a system.
     *
     * @param {string} maxima Maxima input.
     * @returns {?Array} Relation parts or null.
     */
    function getRelationSystemParts(maxima) {
        var trimmed = (maxima || '').trim();
        var parts;
        if (!trimmed) {
            return null;
        }
        parts = splitTopLevelAnd(trimmed);
        if (parts.length < 2) {
            return null;
        }
        if (!parts.every(function(part) {
            // A row the editor held as LaTeX (#137) is a row of the system it was written in.
            return HeldLatex.isHeld(part) || hasTopLevelRelation(unwrapOuterParens(part));
        })) {
            return null;
        }
        return parts.map(function(part) {
            return unwrapOuterParens(part);
        });
    }

    /**
     * Convert one MathQuill field to Maxima.
     *
     * @param {Object} mqField MathQuill field.
     * @param {Object} convOpts Conversion options.
     * @returns {string} Maxima fragment.
     */
    function latexFieldToMaxima(mqField, convOpts) {
        var latex = mqField.latex();
        var result;
        if (!latex || !latex.trim()) {
            LocalValidation.show(mqField.el(), []);
            return '';
        }
        try {
            result = tex2max.analyse(latex, convOpts);
            LocalValidation.show(mqField.el(), result.problems.concat(result.notices || []));
            // A row the converter cannot write yet stays in the system as its LaTeX, which STACK
            // refuses as invalid - no shortened system (#137 AK01).
            return result.problems.length ? HeldLatex.held(latex) : result.maxima;
        } catch (e) {
            return latex;
        }
    }

    /**
     * Sync a graphical relation system editor back to the hidden input.
     *
     * @param {Array} rows Row descriptors.
     * @param {jQuery} $input Hidden input.
     * @param {Object} convOpts Conversion options.
     * @param {Function} dbg Debug logger.
     * @param {boolean} [silent] Write without raising events (right before a submit).
     */
    function syncSystemToInput(rows, $input, convOpts, dbg, silent) {
        var maxima = rows.map(function(row) {
            return latexFieldToMaxima(row.mqField, convOpts).trim();
        }).filter(function(value) {
            return !!value;
        }).map(function(value) {
            return '(' + value + ')';
        // No spaces around the join (#131): STACK's algebraic input refuses them with insertstars 1
        // or 2 as soon as a later row has an implied product; "(a)nounand(b)" means the same.
        }).join(OperatorMap.SYSTEM_JOIN);
        var oldVal = $input.val();

        $input.val(maxima);
        // The rows and the input agree again: the events raised below are our own echo (#77).
        rows.source = $input.val();

        if (maxima !== oldVal && !silent) {
            rows.syncing = true;
            try {
                triggerStackValidation($input);
            } finally {
                rows.syncing = false;
            }
            dbg('System sync: Maxima="' + maxima + '"');
        }
    }

    /**
     * Show a Maxima string in the rows of the system editor.
     *
     * Used when the input holds a value that did not come from the rows: the student typed into the
     * plain input, or a script wrote into it (#77). A value that is not a system becomes one row
     * rather than nothing. A row that shows its part already is left alone, so a script that changes
     * one row disturbs neither the others nor the student's place in them.
     *
     * @param {Object} spec Same object attachSystemToggle() works with.
     * @param {string} maxima Current value of the input.
     */
    function showInSystemRows(spec, maxima) {
        var rows = spec.rows;
        var parts = getRelationSystemParts(maxima);
        var hadFocus = spec.$rowsWrap[0].contains(document.activeElement);
        var active = spec.getActiveField();
        var activeRow;

        if (!parts || !parts.length) {
            // A system of one row is written "(x=1)"; the brackets are the join's, not the row's.
            parts = [unwrapOuterParens((maxima || '').trim())];
        }

        parts.forEach(function(part, index) {
            var row = rows[index] || createSystemRow(
                spec.$rowsWrap,
                rows,
                spec.ctx,
                spec.$input,
                spec.convOpts,
                '',
                spec.varMode,
                spec.getActiveField
            );
            if (row.prefilling || row.unshown || latexFieldToMaxima(row.mqField, spec.convOpts).trim() !== part.trim()) {
                // At once: the caller checks the rows before it hides the input.
                row.fill(part);
            }
        });
        rows.splice(parts.length).forEach(function(row) {
            row.$row.remove();
        });

        activeRow = rows.filter(function(row) {
            return row.mqField === active;
        })[0];
        if (!activeRow) {
            activeRow = rows[rows.length - 1];
            activeRow.$row.addClass('sme-system-row-active');
            spec.getActiveField(activeRow.mqField);
        }
        if (hadFocus && !spec.$rowsWrap[0].contains(document.activeElement)) {
            // The row the student was in is gone.
            activeRow.mqField.focus();
        }
    }

    /**
     * Open the session of an editor: the input method and the history (1.5).
     *
     * @param {Object} ctx Shared context.
     * @param {number|string} slot Slot.
     * @param {HTMLInputElement} input STACK input.
     * @param {Object} config Symbol groups of the slot.
     * @param {Object} convOpts Conversion options.
     * @param {Object} adapter See editor_session.js.
     * @param {Function} giveUp No input method works.
     * @returns {Object} Session.
     */
    function openSession(ctx, slot, input, config, convOpts, adapter, giveUp) {
        return Session.create({
            adapter: adapter,
            config: config,
            defs: convOpts.defs,
            maxdimension: maxDimensionForSlot(ctx, slot),
            methods: InputMethods.allowed(ctx, slot, 'line').filter(function(name) {
                return name !== InputMethods.NONE;
            }),
            start: InputMethods.startShown(ctx, slot, 'line'),
            variables: InputMethods.variables(ctx, slot),
            comma: convOpts.commaDecimal,
            MQ: ctx.MQ,
            name: A11y.labelEditor,
            input: input,
            giveUp: giveUp
        });
    }

    /**
     * What a relation system adds to the session: its rows, and a history of all of them.
     *
     * @param {Object} adapter Adapter of the session, completed in place.
     * @param {Object} spec Same as for attachSystemToggle().
     */
    function systemAdapter(adapter, spec) {
        var rows = spec.rows;
        /**
         * The index of the row with the cursor.
         *
         * @returns {number}
         */
        function at() {
            var field = spec.getActiveField();
            return Math.max(0, rows.map(function(row) {
                return row.mqField;
            }).indexOf(field));
        }
        /**
         * Put the cursor into a row.
         *
         * @param {number} index Row.
         * @param {?Object[]} [path] Place in it.
         */
        function go(index, path) {
            var row = rows[index];
            spec.getActiveField(row.mqField);
            row.mqField.focus();
            if (path) {
                Tree.placeCursor(row.mqField, path);
            }
        }
        /**
         * Add a row at the end, without the start value of a row read from the input.
         *
         * @returns {Object} Row.
         */
        function append() {
            var row = createSystemRow(spec.$rowsWrap, rows, spec.ctx, spec.$input, spec.convOpts, '', spec.varMode,
                spec.getActiveField);
            row.prefilling = false;
            return row;
        }
        /**
         * The rows are what the student wants now.
         */
        function written() {
            rows.changed();
            syncSystemToInput(rows, spec.$input, spec.convOpts, spec.ctx.dbg);
        }
        /**
         * Let the rows show some LaTeX, one entry each, without a word to STACK in between.
         *
         * @param {string[]} contents LaTeX of every row.
         */
        function show(contents) {
            while (rows.length > contents.length) {
                rows.pop().$row.remove();
            }
            while (rows.length < contents.length) {
                append();
            }
            rows.forEach(function(row, index) {
                if (row.mqField.latex() !== contents[index]) {
                    row.prefilling = true;
                    row.mqField.latex(contents[index]);
                    row.prefilling = false;
                }
            });
        }
        /**
         * The rows as they are.
         *
         * @returns {string[]} LaTeX.
         */
        function contents() {
            return rows.map(function(row) {
                return row.mqField.latex();
            });
        }

        adapter.snapshot = function() {
            return {rows: contents().map(function(latex) {
                return [latex];
            }), row: at(), path: Tree.cursorPath(rows[at()].mqField)};
        };
        adapter.restore = function(state) {
            show(state.rows.map(function(parts) {
                return parts[0];
            }));
            go(Math.min(state.row, rows.length - 1), state.path);
            written();
        };
        adapter.rows = {
            state: function() {
                return {lines: false, equations: true, deleteequation: rows.length > 1};
            },
            move: function(direction) {
                if (rows[at() + direction]) {
                    go(at() + direction);
                }
            },
            run: function(action) {
                var index = at();
                var all = contents();
                var path = Tree.cursorPath(rows[index].mqField);
                if (action === 'equation') {
                    // A copy of the row with the cursor, right below it (#130).
                    all.splice(index + 1, 0, all[index]);
                    show(all);
                    go(index + 1, path);
                    written();
                    Bridge.signalEnter(spec.$input[0], {trigger: 'button', inputType: 'system'});
                    return true;
                }
                if (action === 'deleteequation' && rows.length > 1) {
                    all.splice(index, 1);
                    show(all);
                    go(Math.min(index, rows.length - 1));
                    written();
                    return true;
                }
                return false;
            }
        };
    }

    /**
     * The choice of the input method for a field, as editor_toggle.js takes it.
     *
     * @param {Object} session Session of the editor.
     * @param {string[]} names Methods of the field, "none" among them where it is allowed.
     * @returns {Object} {names, label(), current(), choose()}.
     */
    function choiceOf(session, names) {
        return {
            names: names,
            label: function(name) {
                return InputMethods.info(name).label || name;
            },
            current: session.method,
            choose: session.choose
        };
    }

    /**
     * Put the on/off switch above the system editor.
     *
     * Off hands the lines over as one nounand-joined answer and brings the plain input back
     * into its place; on reads that answer - or whatever was typed in the meantime - back into
     * the lines.
     *
     * @param {Object} spec Everything the switch needs.
     * @returns {Object} The toggle, as editor_toggle returns it.
     */
    function attachSystemToggle(spec) {
        // The rows stand for what the input holds (#154): a value that came without them is read
        // into the rows. rows.source is the value they were read from or written as last.
        var takeRows = function() {
            var current = spec.$input.val();
            if (current === spec.rows.source) {
                return;
            }
            showInSystemRows(spec, current);
            spec.rows.source = current;
            spec.changed = false;
            if (spec.$input.val() !== current) {
                spec.$input.val(current);
            }
        };
        // Rows that were filled and stayed empty (#154). A row the student emptied is not one of them.
        var requireRowsShown = function() {
            spec.rows.forEach(function(row) {
                if (row.unshown) {
                    requireShown(row.mqField, row.loaded);
                }
            });
        };
        var strings = (spec.ctx.defs && spec.ctx.defs.strings) || {};
        var toggle = Toggle.create({
            input: spec.$input[0],
            editor: [spec.$tb[0], spec.$container[0]],
            strings: strings,
            methods: choiceOf(spec.session, spec.methods),
            toInput: function() {
                spec.session.close(false);
                // Only a change in the rows is handed over: unchanged rows were read from the
                // input, and writing them back would replace what the student typed there with
                // its round trip through the editor (#100).
                if (spec.mayWrite()) {
                    syncSystemToInput(spec.rows, spec.$input, spec.convOpts, spec.ctx.dbg, true);
                    spec.changed = false;
                }
            },
            toEditor: spec.mount.guard(function() {
                takeRows();
                // Also when nothing changed: an editor that started switched off has not been
                // asked yet.
                requireRowsShown();
                spec.session.adopted();
            })
        });
        toggle.takeRows = takeRows;
        toggle.requireRowsShown = requireRowsShown;

        if (spec.mayToggle) {
            spec.$wrap.prepend(toggle.element);
        }

        return toggle;
    }

    /**
     * Create one graphical system row.
     *
     * @param {jQuery} $rowsWrap Rows wrapper.
     * @param {Array} rows Row registry.
     * @param {Object} ctx Shared context.
     * @param {jQuery} $input Hidden input.
     * @param {Object} convOpts Conversion options.
     * @param {string} maximaPart Initial maxima fragment.
     * @param {string} varMode Variable mode.
     * @param {Function} getActiveField Active field setter/getter.
     */
    function createSystemRow(
            $rowsWrap,
            rows,
            ctx,
            $input,
            convOpts,
            maximaPart,
            varMode,
            getActiveField) {
        var row = {
            prefilling: !!(maximaPart && maximaPart.trim()),
            loaded: maximaPart,
            // True when the field stayed empty although it was given something (#154).
            unshown: false,
            // The timer that ends the last fill().
            settling: null
        };
        var $row = $('<div>').addClass('sme-system-row');
        var $mqWrap = $('<div>').addClass('sme-system-mqwrap');
        var $mqSpan = $('<span>');
        var $remove = $('<button>')
            .attr('type', 'button')
            .addClass('btn btn-link sme-system-del')
            .text('×');
        A11y.label($remove[0], 'aria_remove_row', true);

        $mqWrap.append($mqSpan);
        $row.append($mqWrap).append($remove);
        $rowsWrap.append($row);
        row.$row = $row;
        row.$mqWrap = $mqWrap;
        row.$mqSpan = $mqSpan;

        row.mqField = ctx.MQ.MathField($mqSpan[0], {
            // Space inserts a space, it does not navigate. STACK's space-sensitive
            // "insert stars" variants read "a b" differently from "ab", so the editor has to be
            // able to produce that boundary at all. Tab and Shift-Tab still leave the block.
            spaceBehavesLikeTab: false,
            // Typing "U_max" would otherwise give U_{\max}: a subscript is a label, not a
            // function call. Ignored by MathQuill 0.10.1, which lacks the option.
            disableAutoSubstitutionInSubscripts: true,
            // "Umax" is one variable, not U times max: an operator name counts only
            // when it is the whole word. Needs the fork build; MathQuill 0.10.1 ignores it.
            autoOperatorNamesOnlyWholeWord: true,
            handlers: {
                edit: function() {
                    if (row.prefilling || !rows.mount.alive()) {
                        return;
                    }
                    row.unshown = false;
                    if (rows.changed) {
                        rows.changed();
                    }
                    syncSystemToInput(rows, $input, convOpts, ctx.dbg);
                    rows.session.changed();
                },
                enter: function() {
                    Bridge.signalEnter($input[0], {trigger: 'key', inputType: 'system'});
                }
            }
        });
        A11y.labelEditor(row.mqField);
        TextCommit.attach(row.mqField);
        watchSubscripts(row.mqField, convOpts);

        /**
         * Mark the current system row as active.
         */
        function activateRow() {
            rows.forEach(function(entry) {
                entry.$row.removeClass('sme-system-row-active');
            });
            $row.addClass('sme-system-row-active');
            getActiveField(row.mqField);
        }

        $mqWrap.on('click', function() {
            activateRow();
            row.mqField.focus();
        });

        $row.on('mousedown focusin', function() {
            activateRow();
        });

        $remove.on('click', function() {
            // The last row stays: a system without rows would be no answer field any more.
            if (rows.length <= 1) {
                return;
            }
            var index = rows.indexOf(row);
            row.$row.remove();
            rows.splice(index, 1);
            rows[Math.min(index, rows.length - 1)].mqField.focus();
            rows.changed();
            syncSystemToInput(rows, $input, convOpts, ctx.dbg);
            rows.session.adopted();
        });

        rows.push(row);
        rows.session.add(row.mqField);

        /**
         * Show a part of the answer in the row. Nothing is written into the input.
         *
         * @param {string} part Maxima.
         */
        row.fill = function(part) {
            row.loaded = part;
            row.prefilling = true;
            LocalValidation.show(row.mqField.el(), []);
            row.mqField.latex('');
            if (HeldLatex.isHeld(part)) {
                // A row the editor held as LaTeX (#137) is shown as it was typed.
                row.mqField.latex(HeldLatex.shown(part));
            } else if (part.trim()) {
                prefill(row.mqField, part, ctx.defs, varMode, ctx.dbg);
            }
            row.unshown = !!part.trim() && !row.mqField.latex().trim();
            clearTimeout(row.settling);
            row.settling = setTimeout(function() {
                row.prefilling = false;
            }, 0);
        };

        if (row.prefilling) {
            rows.mount.later(function() {
                row.fill(maximaPart);
            });
        }

        return row;
    }

    /**
     * The answer an editor takes over has to be visible in it (#154).
     *
     * MathQuill refuses LaTeX it cannot parse without an error: the field is just empty, for a
     * stored "x^" as for "a\\b". The input is hidden behind the editor, so nobody would see that
     * there is an answer. Throwing here makes the mount step back.
     *
     * @param {Object} mqField MathQuill field.
     * @param {string} value What the field was given.
     * @throws {Error} When the field is empty although the value is not.
     */
    function requireShown(mqField, value) {
        if (value && value.trim() && !mqField.latex().trim()) {
            throw new Error('the editor shows nothing of the stored answer');
        }
    }

    /**
     * Pre-fill MathQuill from Maxima.
     *
     * @param {Object} mqField MathQuill field.
     * @param {string} maxima Maxima expression.
     * @param {Object} defs Definitions.
     * @param {string} varMode Variable mode.
     * @param {Function} dbg Debug logger.
     */
    function prefill(mqField, maxima, defs, varMode, dbg) {
        if (!maxima || !maxima.trim()) {
            return;
        }
        try {
            // #126: the field's index semantics, set by watchSubscripts().
            var subs = mqField.smeSubscripts || {};
            var latex = max2tex.convert(maxima, {
                defs: defs,
                variableMode: varMode,
                consolidateSubscripts: !!subs.active,
                subscriptExclude: subs.exclude,
                keepNumberStar: Subscripts.keepsProductStar(subs)
            });
            mqField.latex(latex);
            dbg('Pre-fill: Maxima="' + maxima
                + '" -> LaTeX="' + latex + '"');
        } catch (e) {
            dbg('Pre-fill error: ' + e.message);
            try {
                mqField.latex(maxima);
                dbg('Pre-fill fallback with raw value: "' + maxima + '"');
            } catch (fallbackError) {
                // The field takes no content at all: the caller's mount steps back (#154), so the
                // answer is not left behind an empty editor.
                dbg('Pre-fill fallback error: ' + fallbackError.message);
                throw fallbackError;
            }
        }
    }

    /**
     * Give a MathQuill field its input's index semantics (#126).
     *
     * Remembered on the field for prefill(); where STACK reads x1 and x_1 alike, a digit typed
     * after a variable becomes its index (Subscripts.attach). The check whether the field would
     * send the same atom uses the field's own conversion options.
     *
     * @param {Object} field MathQuill field.
     * @param {Object} convOpts Conversion options of the field (with subscripts from subscriptOptions()).
     */
    function watchSubscripts(field, convOpts) {
        var subs = convOpts.subscripts || {active: false};
        field.smeSubscripts = subs;
        // The fields of the editor, for a rule learnt later (rebindSubscripts()).
        if (convOpts.subscripts) {
            subscriptFields(subs).push(field);
        }
        attachIndices(field, convOpts);
    }

    /**
     * The fields that share one rule object.
     *
     * @param {Object} subs Rule object of an editor.
     * @returns {Object[]} Its MathQuill fields (not enumerable, not seen by the converter).
     */
    function subscriptFields(subs) {
        if (!subs.smeFields) {
            Object.defineProperty(subs, 'smeFields', {value: [], enumerable: false});
        }
        return subs.smeFields;
    }

    /**
     * Where the rule is active, a digit typed after a variable becomes its index - once per field.
     *
     * @param {Object} field MathQuill field.
     * @param {Object} convOpts Conversion options of the field.
     */
    function attachIndices(field, convOpts) {
        var subs = convOpts.subscripts || {active: false};
        if (!subs.active || field.smeIndicesAttached) {
            return;
        }
        field.smeIndicesAttached = true;
        Subscripts.attach(field, {
            exclude: subs.exclude,
            takeBack: convOpts.takeBack,
            convert: function(latex) {
                return tex2max.convert(latex, convOpts);
            }
        });
    }

    /**
     * A field the page did not know when it was built (a fragment swapped in later): learn its
     * rule from the question usage, then explain and apply it (#126). What is already in the field
     * is not redrawn or written; the rule applies to what is typed from then on.
     *
     * @param {Object} ctx Shared context.
     * @param {number|string} slot Slot.
     * @param {string} name Name attribute of the STACK input.
     * @param {Element} element The STACK input.
     * @param {Object} convOpts Conversion options of the editor.
     * @param {jQuery} $container Element that carries the hint.
     * @param {Object} mount Transaction of the editor (safe_mount).
     */
    function rebindSubscripts(ctx, slot, name, element, convOpts, $container, mount) {
        var subs = convOpts.subscripts;
        if (!subs || !subs.unknown) {
            return;
        }
        Subscripts.rebind(ctx, slot, name, element, mount.guard(function(rule) {
            subs.consolidate = rule.consolidate;
            subs.insertstars = rule.insertstars;
            subs.active = rule.active;
            subs.unknown = false;
            clearSubscriptsHint($container);
            explainSubscripts($container, subs, ctx);
            subscriptFields(subs).forEach(function(field) {
                attachIndices(field, convOpts);
            });
        }));
    }

    /**
     * Remove the index hint of an editor (before a new one is explained).
     *
     * @param {jQuery} $container Element that carries the hint.
     */
    function clearSubscriptsHint($container) {
        var $hints = $container.children('.sme-subscripts-hint');
        var ids = $hints.map(function() {
            return this.id;
        }).get();
        $hints.remove();
        var described = ($container.attr('aria-describedby') || '').split(/\s+/).filter(function(id) {
            return id && ids.indexOf(id) < 0;
        });
        if (described.length) {
            $container.attr('aria-describedby', described.join(' '));
        } else {
            $container.removeAttr('aria-describedby');
        }
        $container.removeAttr('title').removeAttr('data-sme-subscripts');
    }

    /**
     * Index semantics of a field from the runtime (#126), and the hint that explains them.
     *
     * @param {Object} ctx Shared context.
     * @param {number|string} slot Slot.
     * @param {string} name Name attribute of the STACK input.
     * @param {boolean} units True for a STACK units input.
     * @param {Element} [element] The STACK input.
     * @returns {Object} {consolidate, insertstars, active, unknown, exclude}.
     */
    function subscriptOptions(ctx, slot, name, units, element) {
        var rule = Subscripts.ruleFor(ctx, slot, name, element);
        rule.exclude = Subscripts.exclusions(ctx.defs, units);
        return rule;
    }

    /**
     * Explain the active index semantics next to the editor (#126 AK03), for screen readers and
     * as a tooltip. Nothing is added where STACK keeps x_1 and x1 apart.
     *
     * @param {jQuery} $container Editor container.
     * @param {Object} subs Result of subscriptOptions().
     * @param {Object} ctx Shared context (strings).
     */
    function explainSubscripts($container, subs, ctx) {
        if (!subs.consolidate && !subs.unknown) {
            return;
        }
        var strings = (ctx.defs && ctx.defs.strings) || {};
        var state = 'line';
        if (subs.unknown) {
            state = 'unknown';
        } else if (subs.active) {
            state = 'index';
        }
        var key = {unknown: 'subscripts_hint_unknown', index: 'subscripts_hint', line: 'subscripts_hint_singlechar'}[state];
        var text = strings[key] || '';
        if (!text) {
            return;
        }
        var id = 'sme-subscripts-hint-' + (++subscriptHints);
        $container.attr('title', text)
            .attr('data-sme-subscripts', state);
        $container.append($('<span>').addClass('sr-only visually-hidden sme-subscripts-hint').attr('id', id).text(text));
        var described = ($container.attr('aria-describedby') || '').trim();
        $container.attr('aria-describedby', (described ? described + ' ' : '') + id);
    }

    /** Counter for the ids of the index hints. */
    var subscriptHints = 0;

    /**
     * The start of a calculation the author gives for one input (#136), or null.
     *
     * @param {Object} ctx Shared context.
     * @param {string} slot Slot number as a string.
     * @param {string} name Field name.
     * @returns {?Object} ChainTemplate.parse() result, or null.
     */
    function chainOf(ctx, slot, name) {
        var mode = inputModeOf(ctx, slot, name);
        return mode && mode.mode === 'chain' ? ChainTemplate.parse(mode.template) : null;
    }

    /**
     * Mark an editor with a template and tell the student how it is completed (#136).
     *
     * @param {jQuery} $container Editor container.
     * @param {Object} ctx Shared context (strings).
     * @param {?Object} chain The template, or null (then nothing happens).
     */
    function explainChain($container, ctx, chain) {
        var text = ((ctx.defs && ctx.defs.strings) || {}).chain_hint || '';
        var id;
        if (!chain) {
            return;
        }
        $container.attr('data-sme-chain', '1');
        if (!text) {
            return;
        }
        id = 'sme-chain-hint-' + (++subscriptHints);
        $container.append($('<span>').addClass('sme-chain-hint small text-muted d-block').attr('id', id).text(text));
        var described = ($container.attr('aria-describedby') || '').trim();
        $container.attr('aria-describedby', (described ? described + ' ' : '') + id);
    }

    /**
     * The author's mode for one input (#135, #136), or null.
     *
     * The map is the server's, for the question usage of the page (ctx.subscriptsUsage, #126).
     *
     * @param {Object} ctx Shared context.
     * @param {string} slot Slot number as a string.
     * @param {string} name Field name ("q5:1_ans1").
     * @returns {?Object} {mode, template?} from slotInputModes, or null.
     */
    function inputModeOf(ctx, slot, name) {
        var modes = (ctx.slotInputModes || {})[slot] || {};
        var input = (/_([A-Za-z][A-Za-z0-9_]*)$/.exec(name) || [])[1];
        var usage = (/^q(\d+):/.exec(name) || [])[1];
        if (ctx.subscriptsUsage && usage && String(ctx.subscriptsUsage) !== usage) {
            // A question of another usage (a fragment swapped in): its slot is not the one the map
            // was read for.
            return null;
        }
        return (input && Object.prototype.hasOwnProperty.call(modes, input)) ? modes[input] : null;
    }

    /**
     * Is the editor enabled for this slot?
     *
     * The slot map is the per-question answer; where it says nothing - an adaptive quiz has no
     * per-question configuration - the page default applies. The page gate does not decide
     * this, so a missing entry must not be read as "on".
     *
     * @param {Object} ctx Shared context.
     * @param {string} slot Slot number as a string.
     * @returns {boolean} True when this field gets an editor.
     */
    function slotIsEnabled(ctx, slot) {
        if (ctx.slotEnabled
                && Object.prototype.hasOwnProperty.call(ctx.slotEnabled, slot)) {
            return !!ctx.slotEnabled[slot];
        }

        return ctx.defaultEnabled !== false;
    }

    /**
     * The chooser limit for a slot.
     *
     * @param {Object} ctx Shared context.
     * @param {string} slot Slot number as a string.
     * @returns {number} Largest structure the choosers may offer here.
     */
    function maxDimensionForSlot(ctx, slot) {
        var perslot = ctx.slotMaxDimension || {};

        if (slot && Object.prototype.hasOwnProperty.call(perslot, slot)) {
            return perslot[slot];
        }

        return ctx.maxDimension || 0;
    }

    /**
     * Decide whether an input is none of the editor's business.
     *
     * Split out of initField() so that both stay within the complexity the Moodle ESLint
     * configuration allows.
     *
     * @param {jQuery} $input Candidate input.
     * @param {Object} ctx Shared context.
     * @returns {boolean} True when the input must be left alone.
     */
    function skipField($input, ctx) {
        var name = $input.attr('name') || '';
        var inputid = $input.attr('id') || '';

        if (SafeMount.seen($input[0])) {
            return true;
        }

        // Anything the editor built itself is not an answer field: the on/off switch is an
        // <input> too, and an id ending in _ans1 would make it look like a STACK input - it
        // would get an editor of its own, whose switch would get another one.
        if ($input.closest('.sme-input-wrap').length) {
            return true;
        }

        // A STACK answer is typed, not ticked.
        if (['checkbox', 'radio', 'button', 'submit', 'file'].indexOf(
            ($input.attr('type') || '').toLowerCase()
        ) !== -1) {
            return true;
        }

        // Only an editable input gets an editor: a review page or a teacher-rendered
        // answer shows the value read-only, and a MathQuill field there would suggest the
        // answer could still be changed.
        if ($input.prop('disabled') || $input.prop('readonly')) {
            ctx.dbg('Skipping read-only input: ' + name);
            return true;
        }

        // Only a type the editor supports gets an editor (#102, #104): a foreign STACK input
        // keeps its own widget, events and stored format, and an unknown field is not converted.
        var kind = fieldKind($input);
        if (kind !== 'supported') {
            ctx.dbg('Leaving ' + kind + ' input alone: ' + name + ' (type='
                + ($input.attr('data-stack-input-type') || 'none') + ', id=' + inputid + ')');
            return true;
        }

        return false;
    }

    /**
     * Initialize one field.
     *
     * @param {HTMLInputElement} input Original input.
     * @param {Object} ctx Shared context.
     */
    function initField(input, ctx) {
        // The input element itself, not a selector string (#122).
        // nosemgrep: jquery-insecure-selector
        var $input = $(input);

        if (skipField($input, ctx)) {
            return;
        }

        var name = $input.attr('name') || '';
        var slot = ctx.extractSlot(name);

        // Check per-slot enabled map.
        // Where no input method is allowed the student has the plain STACK input (1.5).
        if (!slotIsEnabled(ctx, slot) || !InputMethods.any(ctx, slot, 'line')) {
            ctx.dbg('Input ' + name + ' -> slot ' + slot + ' not enabled, skipping');
            return;
        }

        SafeMount.mount(input, ctx, function(mount) {
            buildEditor($input, ctx, slot, mount);
        });
    }

    /**
     * Build the editor of one field: a formula, or the rows of a relation system.
     *
     * Runs inside a mount (#154): it may throw anywhere. The original input stays shown until the
     * answer has been drawn, some ticks after this function; mount.stand() hides it then.
     *
     * @param {jQuery} $input Original input.
     * @param {Object} ctx Shared context.
     * @param {number|string} slot Slot.
     * @param {Object} mount Transaction (safe_mount): undo(), own(), listen(), guard(), later(), alive(),
     *     stand(), withdraw().
     */
    function buildEditor($input, ctx, slot, mount) {
        var input = $input[0];
        var name = $input.attr('name') || '';
        var config = ctx.slotConfigs[slot]
            || ctx.instanceDefaults;
        var varMode = ctx.slotVarModes[slot]
            || ctx.instanceVarMode;
        var commaDecimal = ctx.isCommaDecimal(
            $input, ctx.localeComma);
        var inputType = $input.attr(
            'data-stack-input-type') || 'algebraic';

        ctx.dbg('Input ' + name
            + ' -> slot ' + slot
            + ' -> type=' + inputType
            + ', varMode=' + varMode);

        var convOpts = {
            commaDecimal: commaDecimal,
            // With the names of the question's variables (1.5).
            defs: InputMethods.defsFor(ctx, slot),
            variableMode: varMode,
            // #106: the cross product button writes \times only where the question offers it.
            crossProduct: !!(config && config.vector_products),
            // #106: the micro sign is a unit prefix only in a STACK units input.
            units: inputType === 'units',
            // #126: STACK's consolidatesubscripts of this input.
            subscripts: subscriptOptions(ctx, slot, name, inputType === 'units', input)
        };

        // Build editor wrapper.
        var $wrap = $('<div>')
            .addClass('sme-input-wrap');

        // The input method writes into the formula, in a relation system into the row the cursor was
        // in last. Neither exists yet.
        var mqField = null;
        var activeMqField = null;
        // The rows of a relation system, for the input method and the history; see systemAdapter().
        var adapter = {
            field: function() {
                return activeMqField || mqField;
            },
            locked: function() {
                return !mount.alive() || !attachedAndEditable(input) || !$container
                    || $container.hasClass(Toggle.HIDDEN_CLASS);
            },
            rows: null
        };
        var toggle = null;
        // The input methods of this field, and whether the student or the author starts without one.
        var methods = InputMethods.allowed(ctx, slot, 'line');
        var startsOff = InputMethods.start(ctx, slot, 'line') === InputMethods.NONE;
        var session = openSession(ctx, slot, input, config, convOpts, adapter, function() {
            // No input method works: the STACK input, as if the editor were switched off.
            mount.later(function() {
                if (toggle) {
                    toggle.apply(false, true);
                }
            });
        });
        convOpts.takeBack = session.history.takeBack;
        var $tb = session.$el;
        $wrap.append($tb);
        mount.undo(function() {
            session.close(true);
        });

        // MQ container.
        var $container = $('<div>')
            .addClass('sme-mq-container');
        var $mqSpan = $('<span>');
        $container.append($mqSpan);
        $wrap.append($container);
        explainSubscripts($container, convOpts.subscripts, ctx);
        rebindSubscripts(ctx, slot, name, input, convOpts, $container, mount);

        $container.on('click', function() {
            (activeMqField || mqField).focus();
        });

        // Insert BEFORE the input, keep input in
        // its original DOM position so STACK's
        // validation feedback stays correctly placed.
        // A jQuery element, not a string (#122).
        // nosemgrep: jquery-insecure-method
        $input.before($wrap);
        mount.own($wrap[0]);

        // The answer the editor starts from is what the input holds now (#101). Earlier versions
        // preferred the value attribute, which brought an old answer back over a value the
        // browser had restored or a script had written, and over a deliberately emptied input.
        var initialMaxima = currentValue($input[0]);

        var systemParts = getRelationSystemParts(initialMaxima);
        var prefilling = (initialMaxima && initialMaxima.trim()) ? true : false;
        // True until the initial value has been written into the editor (two ticks after
        // creation, see the pre-fill below). External values are not taken before that.
        var initialPending = prefilling;
        // True while adoptExternalValue() is writing into the editor - its re-entrancy guard.
        var adopting = false;
        // The last value this editor wrote into the input, so the return channel can tell
        // its own echo from a change somebody else made.
        var lastwritten = initialMaxima || '';
        // True while this editor is writing into the input. syncToInput() dispatches the events
        // STACK listens for from inside itself, so they arrive before it has returned and before
        // lastwritten can be updated - the flag is what covers that window.
        var syncingToInput = false;
        var getActiveField = null;

        if (systemParts) {
            var rows = [];
            // Each row's field belongs to the session (typed template symbols #106, history).
            rows.session = session;
            rows.mount = mount;
            var $systemWrap = $('<div>').addClass('sme-system-wrap');
            var $brace = $('<div>').addClass('sme-system-brace')
                .append($('<span>').addClass('sme-system-brace-top'))
                .append($('<span>').addClass('sme-system-brace-mid'))
                .append($('<span>').addClass('sme-system-brace-bottom'));
            var $rowsWrap = $('<div>').addClass('sme-system-rows');
            var $controls = $('<div>').addClass('sme-system-controls');
            var $add = $('<button>')
                .attr('type', 'button')
                .addClass('btn btn-secondary btn-sm sme-system-add')
                .text('+');

            $controls.append($add);
            $container.empty()
                .append($systemWrap);
            $systemWrap.append($brace)
                .append($rowsWrap)
                .append($controls);

            getActiveField = function(field) {
                if (typeof field !== 'undefined') {
                    activeMqField = field;
                }
                return activeMqField;
            };

            systemParts.forEach(function(part) {
                createSystemRow(
                    $rowsWrap,
                    rows,
                    ctx,
                    $input,
                    convOpts,
                    part,
                    varMode,
                    getActiveField
                );
            });

            // A system has two rows at least (getRelationSystemParts()).
            getActiveField(rows[0].mqField);
            rows[0].$row.addClass('sme-system-row-active');

            $add.on('click', function() {
                var row = createSystemRow(
                    $rowsWrap,
                    rows,
                    ctx,
                    $input,
                    convOpts,
                    '',
                    varMode,
                    getActiveField
                );
                row.prefilling = false;
                row.mqField.focus();
                rows.changed();
                syncSystemToInput(rows, $input, convOpts, ctx.dbg);
                session.adopted();
                // The "+" button adds a row like Enter does, and says so.
                Bridge.signalEnter($input[0], {trigger: 'button', inputType: 'system'});
            });

            // On/off switch for the system editor; see attachSystemToggle().
            var systemSpec = {
                ctx: ctx,
                mount: mount,
                $input: $input,
                $wrap: $wrap,
                $tb: $tb,
                $container: $container,
                $rowsWrap: $rowsWrap,
                rows: rows,
                convOpts: convOpts,
                varMode: varMode,
                getActiveField: getActiveField,
                slot: slot,
                session: session,
                methods: methods,
                mayToggle: methods.length > 1,
                // Set by every change in the rows, cleared when the rows are read from the input.
                changed: false,
                // Not over a value that is newer than the rows, with or without an event (#77).
                mayWrite: function() {
                    var settling = rows.some(function(row) {
                        return row.prefilling;
                    });
                    return systemSpec.changed && !settling && !$container.hasClass(Toggle.HIDDEN_CLASS)
                        && $input.val() === rows.source;
                }
            };
            // The input's value the rows stand for; see attachSystemToggle().
            rows.source = initialMaxima;
            rows.changed = function() {
                systemSpec.changed = true;
            };
            var systemToggle = attachSystemToggle(systemSpec);
            toggle = systemToggle;
            session.onchange = systemToggle.refresh;
            systemAdapter(adapter, systemSpec);
            session.watch($wrap[0]);

            /**
             * Take a value somebody else wrote into the input into the rows (#77), as the one-line
             * editor does below. Told, not asked: nothing is written back and no event is raised.
             */
            var adoptIntoRows = function() {
                if (!mount.standing || $input.val() === rows.source || $container.hasClass(Toggle.HIDDEN_CLASS)) {
                    // Not in charge yet, our own echo, or switched off: the switch and the last step
                    // of the mount read the input themselves.
                    return;
                }
                if (rows.syncing) {
                    // A script answers the student's edit from inside its events. MathQuill is still
                    // in that edit; the answer is shown when it is through.
                    mount.later(adoptIntoRows);
                    return;
                }
                ctx.dbg('External change on ' + ($input.attr('name') || '') + ': "' + $input.val() + '"');
                systemToggle.takeRows();
                session.adopted();
                // A value the rows cannot show ends the editor; the student gets the input (#154).
                systemToggle.requireRowsShown();
            };
            mount.listen(['input', 'change'], adoptIntoRows);

            // Nothing is written at start (#112): the rows were read from the input, which holds
            // the answer. Writing their round trip - "(a) nounand (b)" - over it would change an
            // answer nobody touched and ask STACK to validate it. The switch is applied after the
            // rows have settled (two ticks, as for the single-line pre-fill).
            mount.later(function() {
                mount.later(function() {
                    // Neither when no input method works.
                    var off = startsOff || session.method() === '';
                    if (!attachedAndEditable($input[0])) {
                        mount.withdraw();
                        return;
                    }
                    // The input was usable until now: what it holds may be newer than the rows.
                    systemToggle.takeRows();
                    // Switched off, the editor hides nothing; switching it on asks.
                    if (!off) {
                        systemToggle.requireRowsShown();
                    }
                    systemToggle.apply(!off, true);
                    session.opened();
                    mount.stand(off);
                });
            });

            // Check / Submit send the visible system - but only while the editor is visible and
            // has been changed since it last took its rows from the input. Switched off, the
            // plain input is what the student sees and edits; its value is the answer (#100).
            mount.undo(Bridge.register(function() {
                if (systemSpec.mayWrite()) {
                    syncSystemToInput(rows, $input, convOpts, ctx.dbg, true);
                }
            }, $input[0]));
            mount.undo(Bridge.guardStaleValidation($input[0]));
            return;
        }

        // Create MathQuill.
        mqField = ctx.MQ.MathField($mqSpan[0], {
            // Space inserts a space, it does not navigate. STACK's space-sensitive
            // "insert stars" variants read "a b" differently from "ab", so the editor has to be
            // able to produce that boundary at all. Tab and Shift-Tab still leave the block.
            spaceBehavesLikeTab: false,
            // Typing "U_max" would otherwise give U_{\max}: a subscript is a label, not a
            // function call. Ignored by MathQuill 0.10.1, which lacks the option.
            disableAutoSubstitutionInSubscripts: true,
            // "Umax" is one variable, not U times max: an operator name counts only
            // when it is the whole word. Needs the fork build; MathQuill 0.10.1 ignores it.
            autoOperatorNamesOnlyWholeWord: true,
            handlers: {
                edit: function() {
                    if (prefilling || !mount.alive()) {
                        return;
                    }
                    syncingToInput = true;
                    try {
                        lastwritten = syncToInput(
                            mqField, $input,
                            convOpts, ctx.dbg, false, chainValue);
                    } finally {
                        syncingToInput = false;
                    }
                    session.changed();
                },
                enter: function() {
                    // No editor action on Enter; the signal stays observable.
                    Bridge.signalEnter($input[0], {trigger: 'key', inputType: 'algebraic'});
                }
            }
        });
        A11y.labelEditor(mqField);
        TextCommit.attach(mqField);
        watchSubscripts(mqField, convOpts);

        // What the editor showed when it last took its content from the input. Until the
        // student changes the editor, the input already holds the answer - possibly written
        // differently from the editor's own serialisation - and nothing may write over it (#100).
        var shownLatex = '';

        // The start of a calculation the author gives for this input (#136), or null.
        var chain = chainOf(ctx, slot, name);
        var chainMaxima = null;
        explainChain($container, ctx, chain);

        /**
         * The editor's own Maxima of the template: the template drawn in a MathQuill field of its
         * own and converted back like the student's content, so both are spelled alike.
         *
         * @returns {string} Maxima, or '' when the template cannot be drawn.
         */
        function templateMaxima() {
            var probe;
            var subs;
            if (chainMaxima === null) {
                chainMaxima = '';
                try {
                    subs = mqField.smeSubscripts || {};
                    probe = ctx.MQ.MathField(document.createElement('span'));
                    probe.latex(max2tex.convert(chain.text, {
                        defs: ctx.defs,
                        variableMode: varMode,
                        consolidateSubscripts: !!subs.active,
                        subscriptExclude: subs.exclude,
                        keepNumberStar: Subscripts.keepsProductStar(subs)
                    }));
                    chainMaxima = tex2max.analyse(probe.latex(), convOpts).maxima || '';
                } catch (e) {
                    ctx.dbg('Chain template not drawable: ' + e.message);
                }
            }
            return chainMaxima;
        }

        /**
         * The input's value from the editor's Maxima (#136); unchanged without a template. A
         * content the converter cannot write yet never gets here: syncToInput() holds it (F9-1).
         *
         * @param {string} maxima The editor's Maxima.
         * @returns {string} The value.
         */
        function chainValue(maxima) {
            return chain ? ChainTemplate.toInput(maxima, chain, templateMaxima()) : maxima;
        }

        /**
         * Show a value of the input in the editor - with a template, a stored "first = result" as the
         * whole calculation again (#136).
         *
         * @param {string} value The input's value.
         */
        function prefillShown(value) {
            if (HeldLatex.isHeld(value)) {
                // What the editor held as LaTeX (F9-1, #137) is shown as it was typed.
                mqField.latex(HeldLatex.shown(value));
                return;
            }
            prefill(mqField, chain ? ChainTemplate.toEditor(value, chain) : value, ctx.defs, varMode, ctx.dbg);
        }

        /**
         * Remember the editor's content as the one read from the input.
         */
        function markShown() {
            shownLatex = mqField.latex();
        }

        /**
         * Is the editor switched off? Then the original input is what the student sees.
         *
         * @returns {boolean} True while the editor is hidden.
         */
        function editorHidden() {
            return $container.hasClass(Toggle.HIDDEN_CLASS);
        }

        /**
         * Write the editor into the input before a submit or a switch-off, when there is
         * something of the editor's own to write.
         *
         * Never while the editor is hidden: the student is editing the input itself then, and a
         * stale editor value written over it would replace the visible answer (#100). Never while
         * the pre-fill is settling or the input holds a value the editor could not show, and not
         * when the editor still shows what it read from the input. Every edit has been written
         * already, so an input that holds something else was written later by somebody else, without
         * an event: that value stays (#77).
         */
        function writeEditorState() {
            if (editorHidden() || prefilling || holdsUnshownValue() || mqField.latex() === shownLatex
                    || $input.val() !== lastwritten) {
                return;
            }
            syncingToInput = true;
            try {
                lastwritten = syncToInput(mqField, $input, convOpts, ctx.dbg, true, chainValue);
            } finally {
                syncingToInput = false;
            }
        }

        /**
         * Before a submit: the editor's state, and the template the student left as it was is no
         * answer (#136). Only while the editor is shown - with it switched off the student
         * submits the input as STACK shows it, and STACK validates that (#100).
         */
        function flushForSubmit() {
            writeEditorState();
            if (chain && !editorHidden() && !prefilling && ChainTemplate.isTemplate($input.val(), chain)) {
                $input.val('');
                lastwritten = '';
            }
        }

        // The original STACK input is the integration point in both directions. STACK's
        // JSXGraph bindings, and any other script, write into it and dispatch an event; without
        // this the visible editor would keep showing the old answer while STACK already has the
        // new one - two different answers on one screen.
        //
        // The listeners sit on the element itself rather than on a container: an external
        // library is under no obligation to let its events bubble, and STACK's do not.
        /**
         * Take a value somebody else wrote into the input back into the editor.
         *
         * @param {Event} e The input or change event.
         */
        function adoptExternalValue(e) {
            var current = $input.val();

            // Our own write, echoed back by the event we raised for STACK, or a call from inside
            // an adoption. Not the prefilling flag: an adoption releases it only one tick later,
            // and a fast slider drag delivers its next pointer events - Chrome runs input before
            // timers - while it is still up. Checking that flag would drop the last value of a
            // drag and leave the editor one step behind the input.
            if (syncingToInput || adopting || initialPending || current === lastwritten) {
                return;
            }

            // With the editor switched off the input is what the student sees and types in;
            // taking its value into a hidden editor would be busywork, and switching back on
            // reads it anyway.
            if ($container.hasClass('sme-hidden')) {
                lastwritten = current;
                return;
            }

            ctx.dbg('External change on ' + ($input.attr('name') || '') + ': "' + current
                + '" (' + (e && e.type) + ')');

            // The editor is being told, not asked: writing the value back out now would raise a
            // second validation for a value STACK already has.
            prefilling = true;
            adopting = true;
            try {
                if (current && current.trim()) {
                    prefillShown(current);
                } else {
                    mqField.latex('');
                }
                markShown();
                $input.val(current);
                lastwritten = current;
            } finally {
                adopting = false;
            }
            session.adopted();
            setTimeout(function() {
                prefilling = false;
            }, 0);
        }

        mount.listen(['input', 'change'], adoptExternalValue);

        /**
         * May a callback that runs after creation still touch this field? (#112)
         *
         * @returns {boolean} True while the field is attached and editable.
         */
        function mayWriteLate() {
            return attachedAndEditable($input[0]);
        }

        /**
         * Show a value that reached the input without an event during the pre-fill (#112 AK04).
         *
         * Into the editor only: the input already holds the value and keeps it, no event is
         * raised and nothing is written back.
         *
         * @param {string} value The input's current value.
         */
        function adoptLateValue(value) {
            if (editorHidden()) {
                lastwritten = value;
                return;
            }
            ctx.dbg('Late external value on ' + ($input.attr('name') || '') + ': "' + value + '"');
            prefilling = true;
            adopting = true;
            try {
                if (value && value.trim()) {
                    prefillShown(value);
                } else {
                    mqField.latex('');
                }
                markShown();
                if ($input.val() !== value) {
                    $input.val(value);
                }
                lastwritten = value;
            } finally {
                adopting = false;
            }
            setTimeout(function() {
                prefilling = false;
            }, 0);
        }

        /**
         * Does the input hold a value this editor was given but could not show?
         *
         * A single-line editor cannot display everything a script may write into the input - a
         * relation system, for one. The editor is then empty although the input is not, and the
         * forced hand-over on Check and Submit must not write that emptiness over the value, or
         * the answer would be gone without anybody having deleted it. An empty editor that was
         * never edited has nothing to say. Once the student types or deletes, the edit handler has
         * written the editor's state and this is false again.
         *
         * @returns {boolean} True while the input's value must be left alone.
         */
        function holdsUnshownValue() {
            var current = $input.val();

            return !!(current && current.trim())
                && current === lastwritten
                && !mqField.latex().trim();
        }

        // On/off switch for the editor. Only for the single-line editor: a relation
        // system would have to be rebuilt from the plain text on the way back, and silently
        // dropping what a student typed while the editor was off is not an option.
        toggle = Toggle.create({
            input: $input[0],
            editor: [$tb[0], $container[0]],
            strings: (ctx.defs && ctx.defs.strings) || {},
            methods: choiceOf(session, methods),
            toInput: function() {
                // Called while the editor is still visible.
                writeEditorState();
                session.close(false);
            },
            toEditor: mount.guard(function() {
                var current = $input.val();
                lastwritten = current;
                prefilling = true;
                if (current && current.trim()) {
                    prefillShown(current);
                } else {
                    mqField.latex('');
                }
                requireShown(mqField, current);
                markShown();
                $input.val(current);
                session.adopted();
                setTimeout(function() {
                    prefilling = false;
                }, 0);
            })
        });
        session.onchange = toggle.refresh;
        if (methods.length > 1) {
            $wrap.prepend(toggle.element);
        }

        // Check / Submit send the visible state: the editor's while it is on, the input's own
        // while it is off (#100).
        // A typed integral sign starts the integral template where the question offers it (#106).
        session.add(mqField);
        session.watch($wrap[0]);
        mount.undo(Bridge.register(flushForSubmit, $input[0]));
        mount.undo(Bridge.guardStaleValidation($input[0]));

        // Typeset toolbar (delayed for MathJax).

        // An empty answer has no pre-fill, whatever is written into the input meanwhile.
        var prefilledLater = initialPending;

        /**
         * The last step of the mount (#154): the editor shows what the input holds now - it was
         * usable until this moment, and a script may write without an event (#112 AK04) -, and
         * takes its place. An answer it cannot show keeps the input. Switched off, the editor hides
         * nothing; switching it on reads the input and asks again.
         */
        function takePlace() {
            var now = currentValue($input[0]);
            if (now !== lastwritten) {
                adoptLateValue(now);
            }
            if (!editorHidden()) {
                requireShown(mqField, now);
            }
            session.opened();
            mount.stand(editorHidden());
        }

        // Apply the remembered choice after the pre-fill has settled, so that switching off
        // right away still hands the answer over correctly.
        mount.later(function() {
            if (!mayWriteLate()) {
                mount.withdraw();
                return;
            }
            // Without the permission the editor stays as the author configured it, whatever
            // the browser remembers.
            toggle.apply(!startsOff && session.method() !== '', true);
            if (!prefilledLater) {
                // An empty answer: nothing to draw first.
                takePlace();
            }
        });

        // Pre-fill: two nested ticks are used intentionally. Both belong to the mount (#154): an
        // answer the editor cannot draw brings the original input back, whether MathQuill throws
        // or silently stays empty.
        //
        // Outer tick: lets MathQuill finish building its internal DOM
        //   after MathField() returns, before we write LaTeX into it.
        //
        // Inner tick: clears the prefilling flag only AFTER all
        //   synchronous and microtask-queued MathQuill edit events from the
        //   latex() setter have fired and been suppressed. If we cleared the
        //   flag synchronously inside the outer callback, a MathQuill-internal
        //   deferred edit event could still fire with an empty value afterwards.
        //
        // The input keeps its raw value throughout: the pre-fill only writes into the editor,
        // and whatever MathQuill's edit events wrote meanwhile is put back to the value the
        // input held right before - never to the value at creation, which a script may have
        // replaced since (#112). syncToInput() would round-trip through tex2max and could
        // produce a slightly different Maxima string.
        if (initialMaxima && initialMaxima.trim()) {
            mount.later(function() {
                if (!mayWriteLate()) {
                    prefilling = false;
                    initialPending = false;
                    mount.withdraw();
                    return;
                }
                // The value now, not the one at creation: a late external write wins.
                var raw = currentValue($input[0]);
                // Write the pre-filled LaTeX into the MathQuill field.
                prefillShown(raw);
                markShown();
                if ($input.val() !== raw) {
                    $input.val(raw);
                }
                lastwritten = raw;
                initialPending = false;
                // Release the prefilling guard after one more tick so that any
                // async MathQuill edit events triggered by the latex() call above
                // (which MathQuill can fire on a deferred internal setTimeout) are
                // still suppressed before normal user-edit handling resumes.
                mount.later(function() {
                    prefilling = false;
                    if (!mayWriteLate()) {
                        mount.withdraw();
                        return;
                    }
                    // The value the retry works from is the one the input holds now (#112 AK04).
                    // Somebody may have written between the two ticks - with an event, which
                    // adoptExternalValue() took, or without one. Either way that value is the
                    // answer; the snapshot from the first tick must never be put back over it.
                    var now = currentValue($input[0]);
                    // Final consistency check: if MathQuill is still empty at
                    // this point (e.g. latex() silently failed), try once more.
                    if (now && now.trim() && !mqField.latex().trim()) {
                        ctx.dbg('Pre-fill retry for: ' + now);
                        prefilling = true;
                        prefillShown(now);
                        markShown();
                        // Only undo what MathQuill's own edit events may have written meanwhile;
                        // the input keeps the value it held a moment ago.
                        if ($input.val() !== now) {
                            $input.val(now);
                        }
                        lastwritten = now;
                        setTimeout(function() {
                            prefilling = false;
                        }, 0);
                    }
                    takePlace();
                });
            });
        }
    }

    /**
     * Watch for questions rendered after page load.
     *
     * CAPQuiz, StudentQuiz and embedded questions replace the question in place over AJAX. The
     * observer is throttled through a timeout so that a burst of mutations leads to one pass,
     * and the pass itself is idempotent.
     *
     * @param {Object} ctx Shared context.
     * @param {Function} attach Called when new nodes may carry a STACK input.
     */
    function observe(ctx, attach) {
        var pending = null;

        if (typeof window.MutationObserver !== 'function' || !document.body) {
            return;
        }

        new window.MutationObserver(function(mutations) {
            var relevant = mutations.some(function(mutation) {
                return mutation.addedNodes && mutation.addedNodes.length;
            });

            if (!relevant || pending) {
                return;
            }

            pending = window.setTimeout(function() {
                pending = null;
                attach(ctx);
            }, 50);
        }).observe(document.body, {childList: true, subtree: true});
    }

    return /** @alias module:local_stackmatheditor/input_fields */ {

        /**
         * Find and init all supported input fields.
         *
         * @param {Object} ctx Shared context.
         */
        init: function(ctx) {
            A11y.useStrings(ctx.defs && ctx.defs.strings);
            this.attach(ctx);
            observe(ctx, this.attach.bind(this));
        },

        /**
         * Attach an editor to every STACK input that does not have one yet.
         *
         * Idempotent: initField() leaves a marker on the input, so calling this again after a
         * question has been replaced touches only the new one.
         *
         * @param {Object} ctx Shared context.
         */
        attach: function(ctx) {
            var $inputs = $(selector());
            if (!$inputs.length) {
                ctx.dbg('No supported input fields found');
                return;
            }
            ctx.dbg('Found ' + $inputs.length + ' input fields');
            $inputs.each(function() {
                initField(this, ctx);
            });
        }
    };
});
