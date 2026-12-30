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
 * Multi-line MathQuill editor for STACK textarea fields.
 *
 * Supports: data-stack-input-type="equiv" and "textarea".
 *
 * @module     local_stackmatheditor/textarea_fields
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
    HeldLatex,
    SafeMount
) {
    'use strict';

    var TYPES = ['equiv', 'textarea'];

    /**
     * Log a developer debug message for textarea editors.
     *
     * @param {string} msg Debug message.
     */
    function dbg(msg) {
        if (window.M && window.M.cfg && window.M.cfg.developerdebug) {
            window.console.log('[SME-ta] ' + msg);
        }
    }

    /**
     * Inject runtime styles for the textarea-based MathQuill editor.
     *
     * Colours as in styles.css: Bootstrap 5 variables (Moodle 5.x, dark colour mode) with the
     * Moodle 4.5 values as fallback.
     */
    function ensureStyles() {
        if (document.getElementById('sme-ta-styles')) {
            return;
        }
        var style = document.createElement('style');
        style.id = 'sme-ta-styles';
        style.textContent = [
            '.sme-equiv-wrap {',
            '  display: block;',
            '  margin: 4px 0;',
            '}',
            '.sme-equiv-rows {',
            '  border: 1px solid var(--bs-gray-500, #ced4da);',
            '  border-radius: 0 0 4px 4px;',
            '  background: var(--bs-body-bg, #fff);',
            '  padding: 3px;',
            '  max-height: 500px;',
            '  overflow-y: auto;',
            '}',
            '.sme-equiv-row {',
            '  display: flex;',
            '  align-items: stretch;',
            '  padding: 2px 4px;',
            '  border-bottom: 1px solid var(--bs-border-color-translucent, #f0f0f0);',
            '}',
            '.sme-equiv-row:last-child {',
            '  border-bottom: none;',
            '}',
            '.sme-equiv-row-active {',
            '  background-color: var(--bs-tertiary-bg, #e8f0fe);',
            '  border-radius: 3px;',
            '}',
            '.sme-equiv-row:hover {',
            '  background-color: var(--bs-secondary-bg, #f5f5f5);',
            '}',
            '.sme-equiv-row-active:hover {',
            '  background-color: var(--bs-tertiary-bg, #e8f0fe);',
            '}',
            '.sme-equiv-num {',
            '  width: 28px;',
            '  min-width: 28px;',
            '  text-align: right;',
            '  padding-right: 8px;',
            '  color: var(--bs-secondary-color, #999);',
            '  font-size: 0.82em;',
            '  user-select: none;',
            '  flex-shrink: 0;',
            '  align-self: center;',
            '}',
            '.sme-equiv-step {',
            '  flex: 1 1 auto;',
            '  min-width: 100px;',
            '  display: flex;',
            '  align-items: stretch;',
            '  gap: 4px;',
            '}',
            '.sme-equiv-step-main {',
            '  flex: 1 1 auto;',
            '  min-width: 100px;',
            '  display: flex;',
            '  align-items: stretch;',
            '  gap: 4px;',
            '}',
            '.sme-equiv-system-brace {',
            '  display: flex;',
            '  flex: 0 0 16px;',
            '  flex-direction: column;',
            '  justify-content: stretch;',
            '  align-self: stretch;',
            '  width: 16px;',
            '  min-width: 16px;',
            '  margin: 1px 0;',
            '  user-select: none;',
            '  -webkit-user-select: none;',
            '}',
            '.sme-equiv-system-brace::before,',
            '.sme-equiv-system-brace::after {',
            '  content: "";',
            '  display: block;',
            '  width: 12px;',
            '  flex: 0 0 8px;',
            '  border-left: 2px solid var(--bs-body-color, #444);',
            '}',
            '.sme-equiv-system-brace::before {',
            '  border-top: 2px solid var(--bs-body-color, #444);',
            '  border-top-left-radius: 10px;',
            '}',
            '.sme-equiv-system-brace > span {',
            '  display: block;',
            '  flex: 1 1 auto;',
            '  width: 12px;',
            '  border-left: 2px solid var(--bs-body-color, #444);',
            '}',
            '.sme-equiv-system-brace::after {',
            '  border-bottom: 2px solid var(--bs-body-color, #444);',
            '  border-bottom-left-radius: 10px;',
            '}',
            '.sme-equiv-step-lines {',
            '  flex: 1 1 auto;',
            '  min-width: 100px;',
            '  display: flex;',
            '  flex-direction: column;',
            '  gap: 1px;',
            '}',
            '.sme-equiv-line {',
            '  display: flex;',
            '  align-items: center;',
            '  gap: 4px;',
            '  padding: 1px 0;',
            '  border-bottom: 1px solid var(--bs-border-color-translucent, #f0f0f0);',
            '}',
            '.sme-equiv-line:last-child {',
            '  border-bottom: none;',
            '}',
            '.sme-equiv-mqwrap {',
            '  flex: 1 1 auto;',
            '  min-width: 100px;',
            '  cursor: text;',
            '}',
            '.sme-equiv-subdel {',
            '  flex: 0 0 auto;',
            '  min-width: 2rem;',
            '  color: var(--bs-secondary-color, #666);',
            '  text-decoration: none;',
            '  opacity: 0;',
            '  transition: opacity 0.12s;',
            '  align-self: center;',
            '}',
            '.sme-equiv-line:hover .sme-equiv-subdel,',
            '.sme-equiv-line:focus-within .sme-equiv-subdel {',
            '  opacity: 0.5;',
            '}',
            '.sme-equiv-subdel:hover,',
            '.sme-equiv-subdel:focus {',
            '  opacity: 1;',
            '  color: var(--bs-emphasis-color, #111);',
            '}',
            '.sme-equiv-step-controls {',
            '  flex: 0 0 auto;',
            '  display: flex;',
            '  align-items: flex-start;',
            '}',
            '.sme-equiv-subadd {',
            '  min-width: 2rem;',
            '}',
            '.sme-equiv-subadd:hover,',
            '.sme-equiv-subadd:focus {',
            '  color: var(--bs-emphasis-color, #111);',
            '}',
            '.sme-equiv-del {',
            '  flex: 0 0 auto;',
            '  opacity: 0;',
            '  padding: 0 6px;',
            '  border: none;',
            '  background: none;',
            '  cursor: pointer;',
            '  transition: opacity 0.12s;',
            '  align-self: center;',
            '}',
            '.sme-equiv-row:hover .sme-equiv-del,',
            '.sme-equiv-row:focus-within .sme-equiv-del {',
            '  opacity: 0.5;',
            '}',
            '.sme-equiv-del:hover,',
            '.sme-equiv-del:focus {',
            '  opacity: 1;',
            '}'
        ].join('\n');
        document.head.appendChild(style);
    }

    /**
     * Build the selector for supported textarea input types.
     *
     * @returns {string} Combined textarea selector.
     */
    function selector() {
        return TYPES.map(function(t) {
            return 'textarea[data-stack-input-type="' + t + '"]';
        }).join(',');
    }

    /**
     * Check whether a character is a valid boundary for the keyword and.
     *
     * @param {string} ch Character to inspect.
     * @returns {boolean} True when the character is a boundary.
     */
    function isAndBoundaryChar(ch) {
        return !ch || /\s|[(){}[\],;]/.test(ch);
    }

    /**
     * The join word that starts at a position as a word of its own, or ''.
     *
     * @param {string} expr Expression.
     * @param {number} i Position.
     * @param {string[]} joins Join words, longest first where one ends another (nounand, and).
     * @returns {string} The join, or ''.
     */
    function joinAt(expr, i, joins) {
        var k;
        var kw;
        for (k = 0; k < joins.length; k++) {
            kw = joins[k];
            if (expr.substr(i, kw.length) === kw && isAndBoundaryChar(i > 0 ? expr.charAt(i - 1) : '')
                    && isAndBoundaryChar(expr.charAt(i + kw.length))) {
                return kw;
            }
        }
        return '';
    }

    /**
     * Split a Maxima expression at the top-level system join (nounand).
     *
     * Only a join outside every bracket - round, square, curly - and outside a string counts: a
     * nounand inside a list, a set, a function argument or a quoted string belongs to that part
     * (#127).
     *
     * @param {string} expr Source expression.
     * @param {string[]} [words] The joins; nounand alone unless given (#135: and, nounand).
     * @param {string} [scan] The text the brackets are read from, as long as expr (#135: masked()
     *     of it, so that LaTeX the editor holds does not count as brackets); expr unless given.
     * @returns {string[]} Split top-level parts (not trimmed of empty parts).
     */
    function splitTopLevelAnd(expr, words, scan) {
        var parts = [];
        var depth = 0;
        var start = 0;
        var inString = false;
        var i;
        var ch;
        var joins = words || [OperatorMap.SYSTEM_JOIN];
        var kw;
        var text = scan || expr;

        for (i = 0; i < expr.length; i++) {
            ch = text.charAt(i);
            if (inString) {
                if (ch === '\\') {
                    i++;
                } else if (ch === '"') {
                    inString = false;
                }
                continue;
            }
            if (ch === '"') {
                inString = true;
                continue;
            }
            if (ch === '(' || ch === '[' || ch === '{') {
                depth++;
            } else if (ch === ')' || ch === ']' || ch === '}') {
                depth = Math.max(0, depth - 1);
            }

            kw = depth === 0 && ch === expr.charAt(i) ? joinAt(expr, i, joins) : '';
            if (kw) {
                parts.push(expr.substring(start, i).trim());
                start = i + kw.length;
                i += kw.length - 1;
            }
        }

        parts.push(expr.substring(start).trim());
        return parts;
    }

    /**
     * Remove one or more balanced outer parentheses from an expression.
     *
     * @param {string} expr Source expression.
     * @returns {string} Expression without redundant outer parentheses.
     */
    function stripOuterParens(expr) {
        var value = expr.trim();
        var changed = true;
        var depth;
        var i;

        while (changed && value.length >= 2
                && value.charAt(0) === '('
                && value.charAt(value.length - 1) === ')') {
            changed = false;
            depth = 0;
            for (i = 0; i < value.length - 1; i++) {
                if (value.charAt(i) === '(') {
                    depth++;
                } else if (value.charAt(i) === ')') {
                    depth--;
                    if (depth === 0 && i < value.length - 2) {
                        return value;
                    }
                }
            }
            if (depth === 1) {
                value = value.substring(1, value.length - 1).trim();
                changed = true;
            }
        }

        value = value.replace(/^\)+/, '').replace(/\(+$/, '');
        value = value.replace(/^\(+/, '').replace(/\)+$/, '');
        return value.trim();
    }

    /**
     * Parse a single equivalence-reasoning step into the sub-rows of its equation system.
     *
     * A top-level nounand in a stored equiv line is the editor's own system join (a student types
     * "and", which the editor writes as "and"): it is split back into the sub-rows whether the
     * parts are complete relations or not, so an unfinished system keeps its rows after Check
     * and Reload (#127 AK03). Empty parts ("()" of older builds) carry nothing and are dropped.
     *
     * @param {string} raw Raw step value.
     * @returns {string[]} Parsed step values.
     */
    function parseEquivStep(raw) {
        var value = (raw || '').trim();
        var parts;
        if (!value) {
            return [''];
        }
        // LaTeX the editor held in a sub-row (#137) has no brackets of the line.
        parts = splitTopLevelAnd(value, undefined, masked(value));
        if (parts.length < 2) {
            return [value];
        }
        parts = parts.map(stripOuterParens).filter(function(part) {
            return !!part;
        });
        return parts.length ? parts : [''];
    }

    /** The closing bracket of each opening one. */
    var CLOSES = {'(': ')', '[': ']', '{': '}'};

    /** A logical word as a word of its own. */
    var LOGICAL = /(^|[^A-Za-z0-9_])(and|or|not|nounand|nounor)([^A-Za-z0-9_]|$)/;

    /** Held LaTeX (F8-1, #137): see held_latex.js. */
    var isHeld = HeldLatex.isHeld;
    var masked = HeldLatex.masked;

    /**
     * The top level of a text: what is outside every bracket, with each bracketed part reduced to
     * its pair of brackets ("x=[1,(2)]" -> "x=[]"). Brackets must pair by type ("(1]", "[1}" do
     * not) and close (F8-2, F9-2).
     *
     * @param {string} text Text (masked() where LaTeX may occur).
     * @returns {?string} The top level, or null for brackets that do not pair or close.
     */
    function topLevel(text) {
        var open = [];
        var out = '';
        var i;
        var ch;
        for (i = 0; i < text.length; i++) {
            ch = text.charAt(i);
            if (CLOSES[ch]) {
                if (!open.length) {
                    out += ch;
                }
                open.push(CLOSES[ch]);
            } else if (')]}'.indexOf(ch) !== -1) {
                if (open.pop() !== ch) {
                    return null;
                }
                if (!open.length) {
                    out += ch;
                }
            } else if (!open.length) {
                out += ch;
            }
        }
        return open.length ? null : out;
    }

    /**
     * The top-level relation of a text when it is one plain "=" ("x=1", "x=", "=2"), or null:
     * no other relation ("==", "<", ">", "#", ":", "~"), no second "=", no logical word, no string,
     * brackets paired by type (#135, F8-2).
     *
     * @param {string} text Candidate.
     * @returns {?{left: string, right: string}} Both sides of the top level, or null.
     */
    function oneEquality(text) {
        var top;
        var at;
        if (!text || text.indexOf('"') !== -1 || LOGICAL.test(masked(text))) {
            return null;
        }
        top = topLevel(masked(text));
        if (top === null || /[<>#:~]/.test(top)) {
            return null;
        }
        at = top.indexOf('=');
        if (at === -1 || top.indexOf('=', at + 1) !== -1) {
            return null;
        }
        return {left: top.slice(0, at).trim(), right: top.slice(at + 1).trim()};
    }

    /**
     * Is a text one complete equation: one "=" outside brackets with something on both sides,
     * no other relation, no logical word, no string, brackets paired by type? (#135)
     *
     * @param {string} text Candidate.
     * @returns {boolean} True for an equation.
     */
    function isEquation(text) {
        var sides = oneEquality(text);
        return !!sides && !!sides.left && !!sides.right;
    }

    /**
     * The equations of a line that is one state of an equation system, or null (#135).
     *
     * Only where the author chose the mode "systems" for the input. A state is a line whose
     * top-level parts, joined by "and" or "nounand" (STACK shows the author's nounand as "and"),
     * are each one equation in its own brackets: "(x+y=3) and (x-y=1)", "(x+y=3)nounand(x-y=1)".
     * Everything else stays one row as it is: "x>0 and x<3", "x=1 or y=2", "(x==1) and (y=2)",
     * "x= and y=2", "(x=1) and y=2", "(x=[1}) and (y=2)", "(x)nounand(y)", an "and" inside
     * brackets or a string. A state joined with nounand alone (the spelling the editor writes)
     * also keeps a row that is not finished yet ("(x=)nounand(y=2)") and a row the editor holds as
     * LaTeX (F8-1).
     *
     * @param {string} line Stored line.
     * @returns {?string[]} The equations (without their brackets), or null.
     */
    function systemParts(line) {
        var parts;
        var value = (line || '').trim();
        var scan = masked(value);
        // The joins are the words at the top level only: an "and" inside a row - in its brackets,
        // e.g. letters typed into a held row "(y=\int and)" - is the row's content (re-audit R1).
        var top = topLevel(scan);
        if (top === null || !/(^|[^A-Za-z0-9_])(and|nounand)([^A-Za-z0-9_]|$)/.test(top)) {
            return null;
        }
        parts = splitTopLevelAnd(value, ['and', OperatorMap.SYSTEM_JOIN], scan);
        if (parts.length < 2) {
            return null;
        }
        parts = parts.map(bracketed);
        if (/(^|[^A-Za-z0-9_])and([^A-Za-z0-9_]|$)/.test(top)) {
            // Joined with "and" - also how STACK shows the author's nounand: only equations.
            return parts.every(isEquation) ? parts : null;
        }
        // Joined with nounand only - the editor's own spelling of a state, or the author's: its
        // rows come back also when one is still unfinished ("(x=)nounand(y=2)"), so an unfinished
        // state keeps its rows after Check and Reload, as an equiv step does (#127 AK03).
        return parts.every(isRowOfState) ? parts : null;
    }

    /**
     * In a state of several rows (the author's mode "systems"), hold every edited row that is not
     * a row of a state - "y", "y=2=3", "y<2", "y=1 or y=2" - as its LaTeX (#135 AK03): the editor
     * writes only what systemParts() reads back as the same rows, and STACK refuses the state as
     * invalid until each row is one equation. A row nobody edited keeps its stored text.
     *
     * @param {Object[]} fields The state's fields.
     * @param {string[]} parts Their values (changed in place).
     * @param {string[]} problems Problem codes (one is added for a held row).
     */
    function holdNonRows(fields, parts, problems) {
        var filled = parts.filter(function(part) {
            return !!(part && part.trim());
        });
        if (filled.length < 2) {
            return;
        }
        parts.forEach(function(part, i) {
            if (part && part.trim() && fields[i].changed && !isRowOfState(part)) {
                parts[i] = heldLatex(fields[i].mq.latex());
                fields[i].maxima = parts[i];
                problems.push('system_row_not_equation');
            }
        });
    }

    /**
     * May a text be one (possibly unfinished) row of a nounand state? One plain "=" at its top
     * level, either side may still be empty ("x=", "=2"); no other relation, no second "=", no
     * logical word, no string, brackets paired by type (F8-2). A row the editor holds as LaTeX
     * (F8-1, #135 AK03) is one as long as its brackets pair, whatever it holds.
     *
     * @param {?string} text Candidate.
     * @returns {boolean} True for a row.
     */
    function isRowOfState(text) {
        if (!text) {
            return false;
        }
        if (isHeld(text)) {
            // The editor's own held row: whatever it holds ("y=1 or y=2", a quote), it is one row
            // as long as its brackets pair - it lies inside the row's own brackets (#135 AK03).
            return topLevel(masked(text)) !== null;
        }
        return text.indexOf('"') === -1 && !!oneEquality(text);
    }

    /**
     * The content of a part that is one pair of round brackets around everything, or null.
     *
     * @param {string} part Part of a line.
     * @returns {?string} "x+y=3" for "(x+y=3)"; null for "x=1", "(x=1)+(y=2)", "(x=1", "(x=1]".
     */
    function bracketed(part) {
        var scan = masked(part);
        var top = topLevel(scan);
        if (top !== '()' || scan.charAt(0) !== '(' || scan.charAt(scan.length - 1) !== ')') {
            return null;
        }
        return part.slice(1, -1).trim();
    }

    /**
     * Parse the initial textarea value into editor steps.
     *
     * @param {string} value Initial textarea value.
     * @param {string} inputType STACK input type.
     * @param {boolean} [systems] The author's mode "systems" for this textarea input (#135).
     * @returns {string[][]} Parsed editor steps.
     */
    function parseInitialSteps(value, inputType, systems) {
        // Leading/trailing blank lines are dropped (STACK trims the value as well); inner empty
        // lines are real lines of the answer and are kept.
        var raw = (value || '').trim();
        var lines;
        if (!raw) {
            return [['']];
        }
        lines = raw.split(/\r?\n/).map(function(line) {
            return line.trim();
        });
        if (inputType === 'equiv') {
            return lines.map(parseEquivStep);
        }
        // A textarea answer is STACK's list: every line one entry (textarea.class.php turns each
        // line into a list element). A line is shown as one row as it stands - a stored
        // conjunction stays one entry and is not split into rows that would be written back as
        // separate entries (#127 AK01/AK02). With the author's mode "systems", a line that is one
        // state of an equation system is that state's rows (#135).
        return lines.map(function(line) {
            return (systems && systemParts(line)) || [line];
        });
    }

    /**
     * The form a stored line is drawn in.
     *
     * A textarea line holding a top-level nounand (written by build 2026121400 for a "system"
     * typed into a textarea) is one entry of STACK's list - one conjunction. MathQuill has no
     * equation-system structure, so it is drawn as the same conjunction with "and" (STACK reads
     * "and" as nounand). The stored text itself is not changed: an untouched row writes it back
     * as it was (#127 AK02).
     *
     * @param {string} maximaVal Stored line or sub-row.
     * @param {string} inputType STACK input type.
     * @returns {string} Maxima to draw.
     */
    function displayForm(maximaVal, inputType) {
        var parts;
        if (inputType === 'equiv' || maximaVal.indexOf(OperatorMap.SYSTEM_JOIN) === -1) {
            return maximaVal;
        }
        parts = splitTopLevelAnd(maximaVal);
        if (parts.length < 2) {
            return maximaVal;
        }
        return parts.map(function(part) {
            return '(' + stripOuterParens(part) + ')';
        }).join(' and ');
    }

    /**
     * The native lines of an answer from the editor's rows, by input type (#127 AK01).
     *
     * - textarea: STACK's list - every row is one line, one list element. A row never joins
     *   others; a conjunction is what the student wrote inside one row.
     * - equiv: every row is a step of the reasoning; the sub-rows of an equation system are one
     *   conjunction "(e1)nounand(e2)", which STACK's equiv input reads as such. The join has no
     *   spaces: with insertstars 1 (and 0, 2) STACK refuses "(x=1) nounand (2y=3)" with
     *   "Illegal spaces" as soon as a later part has an implied product, while "(x=1)nounand(2y=3)"
     *   gives the same CAS expression and the verdict the parts have on their own (#127 AK04,
     *   Nachweis 127/join_probe_m45.json). Only the editor's own join is written so; a space the
     *   student typed stays (#64). Empty sub-rows are left out: nothing is invented, and "()"
     *   would be refused.
     *
     * - textarea with the author's mode "systems" (#135): a row with sub-rows is one state of an
     *   equation system, one line "(e1)nounand(e2)" like an equiv step - one list element per
     *   state. Empty sub-rows are left out as in equiv; with one equation left it is a plain line.
     *
     * @param {string[][]} steps Maxima of every row's fields.
     * @param {string} inputType STACK input type.
     * @param {boolean} [systems] The author's mode "systems" for this textarea input.
     * @returns {string[]} Lines of the textarea.
     */
    function serialise(steps, inputType, systems) {
        if (inputType !== 'equiv' && !systems) {
            return steps.reduce(function(lines, parts) {
                return lines.concat(parts.length ? parts : ['']);
            }, []);
        }
        return steps.map(function(parts) {
            var filled = parts.filter(function(part) {
                return !!(part && part.trim());
            });
            if (filled.length > 1) {
                return filled.map(function(part) {
                    return '(' + part + ')';
                }).join(OperatorMap.SYSTEM_JOIN);
            }
            return filled[0] || '';
        });
    }

    /**
     * Copy one row as the student sees it (#130 AK02).
     *
     * The live MathQuill content, not the last converted Maxima value: an unfinished matrix, an
     * empty cell or a half-typed fraction is copied as it stands and stays unfinished in the copy
     * (local validation reports it there too; nothing is filled in). A row nobody changed since
     * it was loaded keeps its stored spelling in the copy as well (x1 stays x1, #126/#127).
     *
     * @param {Object} fieldData Field data object.
     * @returns {{latex: string, loadedLatex: ?string, loadedMaxima: string}} The copy.
     */
    function copyOfField(fieldData) {
        var latex = fieldData.mq.latex();
        var unchanged = latex === fieldData.loadedLatex;
        return {
            latex: latex,
            loadedLatex: unchanged ? fieldData.loadedLatex : null,
            loadedMaxima: unchanged ? fieldData.loadedMaxima : ''
        };
    }

    /**
     * Copy every row of a step (an equation system keeps all its rows).
     *
     * @param {Object} step Step data object.
     * @returns {Object[]} One copy per row, see copyOfField().
     */
    function copyOfStep(step) {
        return step.fields.map(copyOfField);
    }

    /**
     * True when a MathQuill field holds no content.
     *
     * @param {string} latex Field LaTeX.
     * @returns {boolean} Whether the field is empty.
     */
    function isEmptyLatex(latex) {
        return !latex || !latex.trim();
    }

    /** The value of a row the editor cannot write as CAS text (F8-1, #137): held_latex.js. */
    var heldLatex = HeldLatex.held;

    /**
     * Convert a MathQuill LaTeX string to Maxima.
     *
     * @param {string} latex LaTeX input.
     * @param {Object} convOpts Converter options.
     * @param {string[]} [problems] Collects codes of incomplete structures.
     * @returns {string} Converted Maxima expression (empty for an incomplete structure).
     */
    function maximaFromLatex(latex, convOpts, problems) {
        var result;
        if (!latex || !latex.trim()) {
            return '';
        }
        try {
            result = tex2max.analyse(latex, convOpts);
            if (problems) {
                Array.prototype.push.apply(problems, result.problems.concat(result.notices || []));
            }
            return result.maxima;
        } catch (e) {
            return latex;
        }
    }

    /**
     * Convert a Maxima expression to LaTeX for MathQuill.
     *
     * @param {string} maximaVal Maxima input.
     * @param {Object} defs Function definitions.
     * @param {string} varMode Variable handling mode.
     * @param {Object} [subs] Index semantics of the input (#126), from Subscripts.ruleFor().
     * @returns {string} Converted LaTeX expression.
     */
    function latexFromMaxima(maximaVal, defs, varMode, subs) {
        if (!maximaVal) {
            return '';
        }
        try {
            return max2tex.convert(maximaVal, {
                defs: defs,
                variableMode: varMode,
                consolidateSubscripts: !!(subs && subs.active),
                subscriptExclude: subs && subs.exclude,
                keepNumberStar: Subscripts.keepsProductStar(subs)
            });
        } catch (e) {
            dbg('pre-fill error: ' + e.message);
            return maximaVal;
        }
    }

    /** Counter for the ids of the line hints. */
    var lineHints = 0;

    /**
     * Say what a row is (#127 AK05): in a textarea every row is one entry of STACK's answer list,
     * and a logical "and" is written inside a row; in an equiv input every row is a step and the
     * braced sub-rows of a step form one equation system. For screen readers and as a tooltip;
     * the numbered rows and the brace show it on screen.
     *
     * @param {jQuery} $wrap Editor wrapper.
     * @param {string} inputType STACK input type.
     * @param {Object} ctx Initialisation context (strings).
     * @param {boolean} [systems] The author's mode "systems" (#135): a braced row is one state.
     * @returns {void}
     */
    function explainLines($wrap, inputType, ctx, systems) {
        var strings = (ctx.defs && ctx.defs.strings) || {};
        var key = 'lines_hint_textarea';
        if (inputType === 'equiv') {
            key = 'lines_hint_equiv';
        } else if (systems) {
            key = 'lines_hint_systems';
        }
        var text = strings[key] || '';
        var id;
        if (!text) {
            return;
        }
        lineHints += 1;
        id = 'sme-lines-hint-' + lineHints;
        $wrap.attr('data-sme-lines', inputType === 'equiv' ? 'steps' : 'list');
        $wrap.append($('<span>').addClass('sr-only visually-hidden sme-lines-hint').attr('id', id).text(text));
        $wrap.attr('aria-describedby', (($wrap.attr('aria-describedby') || '') + ' ' + id).trim());
        $wrap.attr('title', (($wrap.attr('title') ? $wrap.attr('title') + ' ' : '') + text));
    }

    /** Counter for the ids of the index hints. */
    var subscriptHints = 0;

    /**
     * Explain the active index semantics next to the editor (#126 AK03), for screen readers and
     * as a tooltip. Nothing is added where STACK keeps x_1 and x1 apart.
     *
     * @param {jQuery} $wrap Editor wrapper.
     * @param {Object} subs Index semantics (Subscripts.ruleFor()).
     * @param {Object} ctx Initialisation context (strings).
     */
    function explainSubscripts($wrap, subs, ctx) {
        if (!subs || (!subs.consolidate && !subs.unknown)) {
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
        var id = 'sme-ta-subscripts-hint-' + (++subscriptHints);
        $wrap.attr('title', (text + ' ' + ($wrap.attr('title') || '')).trim()).attr('data-sme-subscripts', state);
        $wrap.append($('<span>').addClass('sr-only visually-hidden sme-subscripts-hint').attr('id', id).text(text));
        $wrap.attr('aria-describedby', (id + ' ' + ($wrap.attr('aria-describedby') || '')).trim());
    }

    /**
     * Remove the index hint of an editor (before a rule learnt later is explained, #126).
     *
     * @param {jQuery} $wrap Editor wrapper.
     */
    function clearSubscriptsHint($wrap) {
        $wrap.children('.sme-subscripts-hint').each(function() {
            var id = this.id;
            var text = this.textContent;
            $wrap.attr('aria-describedby', ($wrap.attr('aria-describedby') || '').split(/\s+/).filter(function(other) {
                return other && other !== id;
            }).join(' '));
            $wrap.attr('title', ($wrap.attr('title') || '').replace(text, '').trim());
        });
        $wrap.children('.sme-subscripts-hint').remove();
        $wrap.removeAttr('data-sme-subscripts');
    }

    /**
     * Is the textarea read-only or disabled? Then it is not an answer that can still change.
     *
     * @param {HTMLTextAreaElement} textarea Textarea.
     * @returns {boolean} True when the student cannot edit it.
     */
    function isLocked(textarea) {
        return !!(textarea && (textarea.readOnly || textarea.disabled
            || textarea.hasAttribute('readonly') || textarea.hasAttribute('disabled')));
    }

    /**
     * Build a multi-line MathQuill editor for a STACK textarea field.
     *
     * Runs inside a mount (#154): it may throw anywhere. The textarea is hidden and marked by the
     * mount, after this function.
     *
     * @param {HTMLTextAreaElement} textarea Source textarea.
     * @param {Object} ctx Initialisation context.
     * @param {Object} mount Transaction (safe_mount).
     */
    function EquivEditor(textarea, ctx, mount) {
        // The textarea element itself, not a selector string (#122).
        // nosemgrep: jquery-insecure-selector
        var $ta = $(textarea);
        var name = $ta.attr('name') || '';

        this.$ta = $ta;
        this.ctx = ctx;
        this.mount = mount;
        mount.undo(this.retire.bind(this));
        this.slot = ctx.extractSlot(name);
        this.config = ctx.slotConfigs[this.slot] || ctx.instanceDefaults;
        this.varMode = ctx.slotVarModes[this.slot] || ctx.instanceVarMode;
        this.inputType = $ta.attr('data-stack-input-type') || 'textarea';
        // The author's mode "systems" for this textarea input (#135).
        var input = (/_([A-Za-z][A-Za-z0-9_]*)$/.exec(name) || [])[1];
        var usage = (/^q(\d+):/.exec(name) || [])[1];
        var modes = (ctx.slotInputModes || {})[this.slot] || {};
        // The map belongs to the usage of the page (#126): a swapped-in question of another usage keeps
        // the normal behaviour.
        this.systems = this.inputType === 'textarea' && !!input
            && !(ctx.subscriptsUsage && usage && String(ctx.subscriptsUsage) !== usage)
            && Object.prototype.hasOwnProperty.call(modes, input) && (modes[input] || {}).mode === 'systems';
        this.commaDecimal = ctx.isCommaDecimal($ta, ctx.localeComma);

        this.convOpts = {
            commaDecimal: this.commaDecimal,
            // With the names of the question's variables (1.5).
            defs: InputMethods.defsFor(ctx, this.slot),
            variableMode: this.varMode,
            // #106: a typed "×" is the cross product only where the question offers it.
            crossProduct: !!(this.config && this.config.vector_products)
        };
        // #126: STACK's consolidatesubscripts of this input.
        this.subscripts = Subscripts.ruleFor(ctx, this.slot, name, textarea);
        this.subscripts.exclude = Subscripts.exclusions(ctx.defs, false);

        this.rows = [];
        this.activeStepIdx = 0;
        this.activeFieldIdx = 0;
        this.syncTimer = null;
        // True once the student changed the editor since it last took its steps from the
        // textarea. Until then the textarea holds the answer and nothing writes over it (#100).
        this.dirty = false;

        dbg('Init: ' + name
            + ' (slot ' + this.slot
            + ', type=' + this.inputType
            + ', varMode=' + this.varMode + ')');

        this.build();

        // Check / Submit send the visible state, even while a debounced sync is still pending -
        // but only the editor's own changes, and never while the editor is switched off: then
        // the textarea is what the student sees and edits (#100). A stale "invalid" result from
        // STACK is re-checked once.
        var self = this;
        mount.undo(Bridge.register(function() {
            self.writeEditorState();
        }, $ta[0]));
        mount.undo(Bridge.guardStaleValidation($ta[0]));
        this.watchLock();
    }

    /**
     * Step back when the textarea becomes read-only or disabled while the editor is on (#112).
     *
     * A script, a behaviour or a partial re-render may lock the answer after the editor was
     * built. From then on nothing of the editor writes: pending syncs are cancelled, the flush
     * on Check and Submit does nothing, and the textarea comes back as STACK rendered it.
     *
     * @returns {void}
     */
    EquivEditor.prototype.watchLock = function() {
        var self = this;
        var ta = this.$ta[0];

        if (typeof window.MutationObserver !== 'function') {
            return;
        }
        this.lockObserver = new window.MutationObserver(function() {
            if (!self.locked && isLocked(ta)) {
                self.lock();
            }
        });
        this.lockObserver.observe(ta, {attributes: true, attributeFilter: ['readonly', 'disabled']});
    };

    /**
     * Stop everything the editor would still do: nothing of it writes from now on.
     *
     * @returns {void}
     */
    EquivEditor.prototype.retire = function() {
        this.locked = true;
        if (this.syncTimer) {
            clearTimeout(this.syncTimer);
            this.syncTimer = null;
        }
        this.dirty = false;
        if (this.lockObserver) {
            this.lockObserver.disconnect();
            this.lockObserver = null;
        }
    };

    /**
     * Retire the editor in favour of the native, locked textarea.
     *
     * @returns {void}
     */
    EquivEditor.prototype.lock = function() {
        this.retire();
        if (this.$wrap) {
            this.$wrap.remove();
        }
        Toggle.showOriginal(this.$ta[0]);
        dbg('locked: ' + (this.$ta.attr('name') || '') + ' - native textarea restored');
    };

    /**
     * The chooser limit for this editor's slot.
     *
     * Same rule as for single-line inputs: the slot map answers per question, the site value
     * only where the map says nothing.
     *
     * @returns {number} Largest structure the choosers may offer here.
     */
    EquivEditor.prototype.maxDimension = function() {
        var perslot = this.ctx.slotMaxDimension || {};
        var slot = String(this.slot || '');

        if (slot && Object.prototype.hasOwnProperty.call(perslot, slot)) {
            return perslot[slot];
        }

        return this.ctx.maxDimension || 0;
    };

    /**
     * Build the editor DOM and initialise all rows.
     */
    EquivEditor.prototype.build = function() {
        var self = this;
        var startValue;
        var steps;
        var i;

        this.$wrap = $('<div>').addClass('sme-equiv-wrap');
        explainSubscripts(this.$wrap, this.subscripts, this.ctx);
        explainLines(this.$wrap, this.inputType, this.ctx, this.systems);
        this.rebindSubscripts();
        this.openSession();
        this.$tb = this.session.$el;
        this.$wrap.append(this.$tb);

        this.$rows = $('<div>').addClass('sme-equiv-rows');
        this.$wrap.append(this.$rows);

        this.$addBtn = $('<button>')
            .attr('type', 'button')
            .addClass('btn btn-sm btn-outline-secondary mt-1')
            .html('<i class="fa fa-plus" aria-hidden="true"></i>')
            .on('click', function(e) {
                var template = [''];
                var target = {fieldIdx: 0, path: null};
                var source;
                e.preventDefault();
                // The new line starts as a copy of the active step - or of the last one - in a
                // textarea as in an equiv input (#130 AK01, revising #23's empty textarea line).
                // It goes to the end, where this button is; the focus goes to the row and the
                // place of the copy that correspond to where the cursor was in the active step.
                if (self.rows.length) {
                    source = self.rows[self.activeStepIdx] || self.rows[self.rows.length - 1];
                    template = copyOfStep(source);
                    target = self.copyFocus(source, source === self.rows[self.activeStepIdx] ? self.activeFieldIdx : -1);
                }
                self.addStep(template);
                self.focusStep(self.rows.length - 1, target.fieldIdx, target.path);
                // A new line changes the answer (a copied step, or an empty one copied from an
                // empty line): it reaches STACK like typing does, not only on submit (#23).
                self.debouncedSync();
                // The "+" (Add line) button adds a line like Enter does, and says so.
                Bridge.signalEnter(self.$ta[0], {trigger: 'button', inputType: self.inputType, slot: self.slot});
            });
        A11y.label(this.$addBtn[0], 'aria_add_line', true);
        this.$wrap.append(this.$addBtn);

        // The textarea's current value, not its default: a value the browser restored, a script
        // wrote or the student emptied is the answer, and the default would bring back steps
        // nobody sees any more (#101).
        this.loading = true;
        this.source = this.$ta.val();
        startValue = this.$ta[0].value.trim();
        steps = parseInitialSteps(startValue, this.inputType, this.systems);
        for (i = 0; i < steps.length; i++) {
            this.addStep(steps[i]);
        }

        this.$ta.before(this.$wrap);
        this.mount.own(this.$wrap[0]);

        this.buildToggle();
        this.watchExternalChanges();

        // The first step is the active one, but the page keeps its focus: an editor that took it
        // at load would scroll the page to the last multi-line question and keep a blinking
        // cursor there (the idle page never came to rest; WCAG 3.2.1).
        if (this.rows.length > 0) {
            this.setActive(0, 0);
        }

        dbg('created: ' + this.rows.length + ' steps, id=' + this.$ta.attr('id'));
        // Nothing is written back at start: the steps were read from the textarea, which already
        // holds the answer. Writing the editor's serialisation over it would change an answer
        // nobody touched, including prescribed start lines (#101).
        this.loading = false;
        this.dirty = false;
        if (this.syncTimer) {
            clearTimeout(this.syncTimer);
            this.syncTimer = null;
        }
    };

    /**
     * Open the session of the editor: the input method, the commands on its rows and the history (1.5).
     *
     * @returns {void}
     */
    EquivEditor.prototype.openSession = function() {
        var self = this;
        this.methods = InputMethods.allowed(this.ctx, this.slot, 'lines');
        this.startsOff = InputMethods.start(this.ctx, this.slot, 'lines') === InputMethods.NONE;
        this.session = Session.create({
            adapter: {
                field: function() {
                    return self.activeField();
                },
                locked: function() {
                    return self.locked || isLocked(self.$ta[0]) || !self.$rows || self.isHidden();
                },
                snapshot: function() {
                    return self.snapshot();
                },
                restore: function(state) {
                    self.restore(state);
                },
                rows: {
                    state: function() {
                        var step = self.rows[self.activeStepIdx];
                        return {
                            lines: true, equations: self.inputType === 'equiv' || self.systems,
                            deleteline: self.rows.length > 1, deleteequation: !!step && step.fields.length > 1
                        };
                    },
                    move: function(direction) {
                        self.moveRow(direction);
                    },
                    run: function(action) {
                        return self.rowCommand(action);
                    }
                }
            },
            config: this.config,
            defs: this.convOpts.defs,
            maxdimension: this.maxDimension(),
            methods: this.methods.filter(function(name) {
                return name !== InputMethods.NONE;
            }),
            start: InputMethods.startShown(this.ctx, this.slot, 'lines'),
            variables: InputMethods.variables(this.ctx, this.slot),
            comma: this.commaDecimal,
            MQ: this.ctx.MQ,
            name: A11y.labelEditor,
            input: this.$ta[0],
            giveUp: function() {
                // No input method works: the textarea, as if the editor were switched off.
                self.mount.later(function() {
                    self.toggle.apply(false, true);
                });
            }
        });
        this.mount.undo(function() {
            self.session.close(true);
        });
        this.session.watch(this.$wrap[0]);
    };

    /**
     * Every row with the place of the cursor, for the history (1.5). A row nobody changed keeps its
     * stored spelling in it (copyOfField()).
     *
     * @returns {Object} {rows: LaTeX per step and field, steps: copies, step, field, path}.
     */
    EquivEditor.prototype.snapshot = function() {
        var steps = this.rows.map(copyOfStep);
        var field = this.activeField();
        return {
            rows: steps.map(function(step) {
                return step.map(function(copy) {
                    return copy.latex;
                });
            }),
            steps: steps, step: this.activeStepIdx, field: this.activeFieldIdx, path: field ? Tree.cursorPath(field) : null
        };
    };

    /**
     * Show a state of the history again and hand it to STACK like any other change.
     *
     * @param {Object} state Result of snapshot().
     * @returns {void}
     */
    EquivEditor.prototype.restore = function(state) {
        var self = this;
        this.loading = true;
        this.rows = [];
        this.$rows.empty();
        state.steps.forEach(function(step) {
            self.addStep(step);
        });
        this.focusStep(state.step, state.field, state.path);
        this.loading = false;
        this.syncNow();
    };

    /**
     * Go to the row above or below, the rows of an equation system included.
     *
     * @param {number} direction -1 or 1.
     * @returns {void}
     */
    EquivEditor.prototype.moveRow = function(direction) {
        var step = this.activeStepIdx;
        var field = this.activeFieldIdx + direction;
        if (!this.rows[step]) {
            return;
        }
        if (!this.rows[step].fields[field]) {
            step += direction;
            if (!this.rows[step]) {
                return;
            }
            field = direction < 0 ? this.rows[step].fields.length - 1 : 0;
        }
        this.focusStep(step, field);
    };

    /**
     * Carry out a command on the rows (editor_commands.js).
     *
     * @param {string} action 'new', 'above', 'below', 'delete', 'equation' or 'deleteequation'.
     * @returns {boolean} False when it does not apply here.
     */
    EquivEditor.prototype.rowCommand = function(action) {
        var at = this.activeStepIdx;
        var step = this.rows[at];
        var target;
        if (!step) {
            return false;
        }
        target = this.copyFocus(step, this.activeFieldIdx);
        if (action === 'new') {
            // A copy of the line, as with Enter (#130).
            this.addStep(copyOfStep(step), at + 1);
            this.focusStep(at + 1, target.fieldIdx, target.path);
        } else if (action === 'above' || action === 'below') {
            at += action === 'below' ? 1 : 0;
            this.addStep([''], at);
            this.focusStep(at, 0);
        } else if (action === 'delete' && this.rows.length > 1) {
            this.removeStep(at);
            this.focusStep(Math.min(at, this.rows.length - 1), 0);
            return true;
        } else if (action === 'equation' && (this.inputType === 'equiv' || this.systems)) {
            // A copy of the row it follows, as with the "+" of a step (#130 AK03).
            this.addField(at, copyOfField(step.fields[target.fieldIdx]), target.fieldIdx + 1);
            this.focusStep(at, target.fieldIdx + 1, target.path);
        } else if (action === 'deleteequation' && step.fields.length > 1) {
            this.removeField(at, this.activeFieldIdx);
            return true;
        } else {
            return false;
        }
        this.debouncedSync();
        Bridge.signalEnter(this.$ta[0], {trigger: 'button', inputType: this.inputType, slot: this.slot});
        return true;
    };

    /**
     * Is the editor switched off? Then the textarea is what the student sees.
     *
     * @returns {boolean} True while the editor is hidden.
     */
    EquivEditor.prototype.isHidden = function() {
        return this.$rows.hasClass(Toggle.HIDDEN_CLASS);
    };

    /**
     * Write the editor's changes into the textarea without events (before Check or Submit, and
     * when the editor is switched off).
     *
     * @returns {void}
     */
    EquivEditor.prototype.writeEditorState = function() {
        if (this.locked || isLocked(this.$ta[0])) {
            // A locked answer is not written to (#112).
            return;
        }
        if (this.isHidden() || !(this.dirty || this.syncTimer)) {
            return;
        }
        this.syncNow({silent: true});
    };

    /**
     * Take a value somebody else wrote into the textarea back into the editor.
     *
     * The same contract as for a single-line input: the original field is the integration point
     * in both directions, and an external script may write into it and dispatch an event that
     * does not bubble.
     *
     * @returns {void}
     */
    EquivEditor.prototype.watchExternalChanges = function() {
        var self = this;

        this.lastwritten = this.$ta.val();

        var adopt = function(e) {
            var current = self.$ta.val();

            if (self.locked) {
                // Retired: the native textarea is all there is (#112).
                return;
            }

            if (current === self.lastwritten) {
                return;
            }
            if (self.$rows && self.$rows.hasClass('sme-hidden')) {
                // The editor is switched off; the textarea is what the student sees.
                self.lastwritten = current;
                return;
            }

            self.ctx.dbg('External change on the textarea (' + (e && e.type) + ')');
            self.rebuildFrom(current);
            self.$ta.val(current);
            self.lastwritten = current;
            self.session.adopted();
        };

        this.mount.listen(['input', 'change'], adopt);
    };

    /**
     * Put the on/off switch above the editor.
     *
     * The way back is simpler here than in the system editor: the lines of a textarea answer are
     * separated by newlines, so reading them back is splitting a string, not parsing one.
     *
     * @returns {void}
     */
    EquivEditor.prototype.buildToggle = function() {
        var self = this;
        this.toggle = Toggle.create({
            input: this.$ta[0],
            editor: [this.$tb[0], this.$rows[0], this.$addBtn ? this.$addBtn[0] : null],
            strings: (this.ctx.defs && this.ctx.defs.strings) || {},
            methods: {
                names: this.methods,
                label: function(name) {
                    return InputMethods.info(name).label || name;
                },
                current: this.session.method,
                choose: this.session.choose
            },
            toInput: function() {
                // Called while the editor is still visible.
                self.writeEditorState();
                self.session.close(false);
            },
            toEditor: this.mount.guard(function() {
                self.takeSteps();
                // Also when nothing changed: an editor that started switched off has not been
                // asked yet.
                self.requireShown();
                self.session.adopted();
            })
        });
        this.session.onchange = this.toggle.refresh;

        if (this.methods.length > 1) {
            this.$wrap.prepend(this.toggle.element);
        }

        this.mount.later(function() {
            var off = self.startsOff || self.session.method() === '';
            if (self.locked || isLocked(self.$ta[0])) {
                // Locked before it stood (#112): the textarea is all there is.
                self.retire();
                self.mount.withdraw();
                return;
            }
            // The textarea was usable until now: what it holds may be newer than the steps.
            self.takeSteps();
            // Switched off, the editor hides nothing; switching it on asks.
            if (!off) {
                self.requireShown();
            }
            self.toggle.apply(!off, true);
            self.session.opened();
            self.mount.stand(off);
        });
    };

    /**
     * The steps stand for what the textarea holds (#154): a value that came without them - while the
     * editor was being built or switched off - is read into new steps. this.source is the value they
     * were read from or written as last.
     *
     * @returns {void}
     */
    EquivEditor.prototype.takeSteps = function() {
        var current = this.$ta.val();
        if (current === this.source) {
            return;
        }
        this.rebuildFrom(current);
        if (this.$ta.val() !== current) {
            this.$ta.val(current);
        }
        this.lastwritten = current;
    };

    /**
     * Every line the editor took over has to be visible in it (#154).
     *
     * MathQuill refuses LaTeX it cannot parse without an error: a stored "x^" is an empty line.
     * The textarea is hidden behind the editor, so nobody would see that the line has content.
     * Throwing here makes the mount step back, and the student has the textarea. A line the student
     * emptied is a different matter: it showed something when it was read.
     *
     * @returns {void}
     * @throws {Error} When a line is empty although its stored value is not.
     */
    EquivEditor.prototype.requireShown = function() {
        this.rows.forEach(function(step) {
            step.fields.forEach(function(field) {
                if (field.loadedMaxima && field.loadedMaxima.trim() && isEmptyLatex(field.loadedLatex)
                        && isEmptyLatex(field.mq.latex())) {
                    throw new Error('the editor shows nothing of a stored line');
                }
            });
        });
    };

    /**
     * Rebuild the steps from the plain text of the textarea.
     *
     * Used when the editor comes back after the student has typed into the textarea: the rows on
     * screen are stale then, and what counts is what the textarea holds.
     *
     * @param {string} value Current textarea value.
     * @returns {void}
     */
    EquivEditor.prototype.rebuildFrom = function(value) {
        var steps = parseInitialSteps(value, this.inputType, this.systems);
        var i;

        if (this.syncTimer) {
            clearTimeout(this.syncTimer);
            this.syncTimer = null;
        }
        this.source = value;
        // Reading the textarea is not a change by the student (see debouncedSync()).
        this.loading = true;
        var hadFocus = !!(this.$wrap && this.$wrap[0] && document.activeElement
            && this.$wrap[0].contains(document.activeElement));

        this.rows = [];
        this.$rows.empty();
        this.activeStepIdx = 0;
        this.activeFieldIdx = 0;

        for (i = 0; i < steps.length; i++) {
            this.addStep(steps[i]);
        }

        // Focus only where the student was: a script that changed the answer does not move it.
        if (this.rows.length && hadFocus) {
            this.focusStep(0, 0);
        } else if (this.rows.length) {
            this.setActive(0, 0);
        }
        this.loading = false;
        this.dirty = false;
    };

    /**
     * Get the currently active MathQuill field.
     *
     * @returns {?Object} Active MathQuill field.
     */
    EquivEditor.prototype.activeField = function() {
        var step = this.rows[this.activeStepIdx];
        if (!step) {
            return null;
        }
        if (step.fields[this.activeFieldIdx]) {
            return step.fields[this.activeFieldIdx].mq;
        }
        return step.fields.length ? step.fields[0].mq : null;
    };

    /**
     * Mark the given step and field as active.
     *
     * @param {number} stepIdx Active step index.
     * @param {number} fieldIdx Active field index.
     */
    EquivEditor.prototype.setActive = function(stepIdx, fieldIdx) {
        this.$rows.find('.sme-equiv-row').removeClass('sme-equiv-row-active');
        this.activeStepIdx = stepIdx;
        this.activeFieldIdx = fieldIdx || 0;
        if (this.rows[stepIdx]) {
            this.rows[stepIdx].$row.addClass('sme-equiv-row-active');
        }
    };

    /**
     * Focus a specific field inside a step.
     *
     * @param {number} stepIdx Target step index.
     * @param {number} fieldIdx Target field index.
     * @param {?Object[]} [path] Cursor path in that field (cursorPath() of a copied source).
     */
    EquivEditor.prototype.focusStep = function(stepIdx, fieldIdx, path) {
        var step = this.rows[stepIdx];
        var targetIdx = fieldIdx || 0;
        if (!step || !step.fields[targetIdx]) {
            return;
        }
        this.setActive(stepIdx, targetIdx);
        // A copied line gets the cursor where it was in its source: the same row of a system,
        // the same matrix cell (#130 AK01). Without a fitting path: the end of the row.
        if (path && !Tree.placeCursor(step.fields[targetIdx].mq, path)) {
            step.fields[targetIdx].mq.moveToRightEnd();
        }
        step.fields[targetIdx].mq.focus();
    };

    /**
     * Where a copy of a step gets the focus: the row of the system and the place in it where the
     * cursor was in the source step (#130 AK01).
     *
     * @param {Object} step Source step.
     * @param {number} fieldIdx Row of the source step the cursor was in, or -1 if none.
     * @returns {{fieldIdx: number, path: ?Object[]}} Focus target in the copy.
     */
    EquivEditor.prototype.copyFocus = function(step, fieldIdx) {
        if (fieldIdx < 0 || !step || !step.fields[fieldIdx]) {
            return {fieldIdx: 0, path: null};
        }
        return {fieldIdx: fieldIdx, path: Tree.cursorPath(step.fields[fieldIdx].mq)};
    };

    /**
     * Find the step and field index for a MathQuill instance.
     *
     * @param {Object} mq MathQuill field instance.
     * @returns {?Object} Step and field position.
     */
    EquivEditor.prototype.indexOfField = function(mq) {
        var stepIdx;
        var fieldIdx;
        for (stepIdx = 0; stepIdx < this.rows.length; stepIdx++) {
            for (fieldIdx = 0; fieldIdx < this.rows[stepIdx].fields.length; fieldIdx++) {
                if (this.rows[stepIdx].fields[fieldIdx].mq === mq) {
                    return {
                        stepIdx: stepIdx,
                        fieldIdx: fieldIdx
                    };
                }
            }
        }
        return null;
    };


    /**
     * Update controls and brace visibility for one step.
     *
     * @param {Object} stepData Step data object.
     */
    EquivEditor.prototype.updateStepControls = function(stepData) {
        var isSystem = stepData.fields.length > 1;

        if (isSystem) {
            if (!stepData.$brace.parent().length) {
                stepData.$main.prepend(stepData.$brace);
            }
            stepData.$subadd.removeAttr('disabled');
            stepData.fields.forEach(function(fieldData) {
                fieldData.$subdel.css('visibility', 'visible');
            });
        } else {
            stepData.$brace.detach();
            stepData.$subadd.removeAttr('disabled');
            stepData.fields.forEach(function(fieldData) {
                fieldData.$subdel.css('visibility', 'hidden');
            });
        }
    };

    /**
     * Where the rule is active, a digit typed after a variable becomes its index - once per field.
     *
     * @param {Object} mq MathQuill field.
     */
    EquivEditor.prototype.attachIndices = function(mq) {
        var self = this;
        if (!this.subscripts.active || mq.smeIndicesAttached) {
            return;
        }
        mq.smeIndicesAttached = true;
        Subscripts.attach(mq, {
            exclude: this.subscripts.exclude,
            takeBack: this.session.history.takeBack,
            convert: function(latex) {
                return tex2max.convert(latex, self.convOpts);
            }
        });
    };

    /**
     * A textarea the page did not know when it was built (a fragment swapped in later): learn its
     * rule from the question usage, then explain and apply it to every row (#126). Rows already
     * there are not redrawn or written.
     */
    EquivEditor.prototype.rebindSubscripts = function() {
        var self = this;
        if (!this.subscripts.unknown) {
            return;
        }
        Subscripts.rebind(this.ctx, this.slot, this.$ta.attr('name'), this.$ta[0], this.mount.guard(function(rule) {
            self.subscripts.consolidate = rule.consolidate;
            self.subscripts.insertstars = rule.insertstars;
            self.subscripts.active = rule.active;
            self.subscripts.unknown = false;
            clearSubscriptsHint(self.$wrap);
            explainSubscripts(self.$wrap, self.subscripts, self.ctx);
            self.rows.forEach(function(step) {
                step.fields.forEach(function(fieldData) {
                    self.attachIndices(fieldData.mq);
                });
            });
        }));
    };

    /**
     * Create one MathQuill subrow inside a step.
     *
     * @param {Object} stepData Step data object.
     * @param {string|Object} value Initial Maxima value, or a copy of a row (copyOfField()).
     * @param {number=} fieldIdx Optional insertion index.
     * @returns {Object} Created field data object.
     */
    EquivEditor.prototype.createStepField = function(stepData, value, fieldIdx) {
        var self = this;
        var $line = $('<div>').addClass('sme-equiv-line');
        var $mqWrap = $('<div>').addClass('sme-equiv-mqwrap');
        var $mqSpan = $('<span>');
        var $subdel = $('<button>')
            .attr('type', 'button')
            .addClass('btn btn-link sme-equiv-subdel')
            .text('×');
        A11y.label($subdel[0], 'aria_remove_row', true);
        var mq;
        var fieldData;

        $mqWrap.append($mqSpan);
        $line.append($mqWrap).append($subdel);

        if (typeof fieldIdx === 'number' && fieldIdx < stepData.fields.length) {
            stepData.fields[fieldIdx].$line.before($line);
        } else {
            stepData.$lines.append($line);
        }

        mq = self.ctx.MQ.MathField($mqSpan[0], {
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
                    fieldData.maxima = maximaFromLatex(mq.latex(), self.convOpts);
                    self.debouncedSync();
                    if (!self.loading) {
                        self.session.changed();
                    }
                },
                enter: function() {
                    var pos = self.indexOfField(mq);
                    var template;
                    if (!pos) {
                        return;
                    }
                    // Enter copies the step it was pressed in, right below it - textarea and
                    // equiv alike (#130 AK01).
                    template = copyOfStep(self.rows[pos.stepIdx]);
                    var target = self.copyFocus(self.rows[pos.stepIdx], pos.fieldIdx);
                    self.addStep(template, pos.stepIdx + 1);
                    self.focusStep(pos.stepIdx + 1, target.fieldIdx, target.path);
                    self.debouncedSync();
                    // Enter stays observable for external scripts.
                    Bridge.signalEnter(self.$ta[0], {trigger: 'key', inputType: self.inputType, slot: self.slot});
                }
            }
        });
        A11y.labelEditor(mq);
        TextCommit.attach(mq);
        self.attachIndices(mq);

        fieldData = {
            $line: $line,
            $mqWrap: $mqWrap,
            $subdel: $subdel,
            mq: mq,
            maxima: (value && typeof value === 'object' ? value.loadedMaxima : value) || ''
        };

        if (typeof fieldIdx === 'number' && fieldIdx < stepData.fields.length) {
            stepData.fields.splice(fieldIdx, 0, fieldData);
        } else {
            stepData.fields.push(fieldData);
        }
        // A typed integral sign starts the integral template where the question offers it (#106).
        self.session.add(mq);

        $mqWrap.on('click', function() {
            mq.focus();
        });
        // MathQuill does not raise "edit" for every structural change. A key release, paste or
        // cut always schedules a sync, so no intermediate state can outlive the final one.
        $mqWrap.on('keyup paste cut', function() {
            self.debouncedSync();
        });
        $mqWrap.on('focusin', function() {
            var pos = self.indexOfField(mq);
            if (pos) {
                self.setActive(pos.stepIdx, pos.fieldIdx);
            }
        });
        // Normal lines: two-stage deletion. MathQuill deletes the content down to an
        // empty line, which then stays as a real empty line; only Backspace or Delete in a line
        // that was ALREADY empty removes it. The capture phase runs before MathQuill's own key
        // handler, so it sees the line as it was before this key. At least one line remains.
        $mqWrap[0].addEventListener('keydown', function(e) {
            var pos;
            if (e.key !== 'Backspace' && e.key !== 'Delete') {
                return;
            }
            pos = self.indexOfField(mq);
            if (!pos || self.rows[pos.stepIdx].fields.length > 1) {
                return;
            }
            if (!isEmptyLatex(mq.latex()) || self.rows.length <= 1) {
                return;
            }
            // Only here a structure is removed, and only here the key is claimed.
            e.preventDefault();
            self.removeStep(pos.stepIdx);
            self.focusStep(e.key === 'Backspace'
                ? Math.max(0, pos.stepIdx - 1)
                : Math.min(pos.stepIdx, self.rows.length - 1), 0);
        }, true);
        // Equation-system sub-rows keep their behaviour: a Backspace that leaves a sub-row
        // empty removes that sub-row.
        $mqWrap.on('keydown', function(e) {
            var pos = self.indexOfField(mq);
            if (!pos || e.key !== 'Backspace' || !isEmptyLatex(mq.latex())) {
                return;
            }
            if (self.rows[pos.stepIdx].fields.length > 1) {
                e.preventDefault();
                self.removeField(pos.stepIdx, pos.fieldIdx);
            }
        });

        $subdel.on('click', function(e) {
            var pos;
            e.preventDefault();
            pos = self.indexOfField(mq);
            if (!pos) {
                return;
            }
            self.removeField(pos.stepIdx, pos.fieldIdx);
        });

        if (value && typeof value === 'object') {
            // A copy of a row (#130): its LaTeX as it was on screen. It is converted when the
            // answer is written, like a typed row - unless the source was the unchanged stored
            // line, whose spelling the copy keeps.
            if (value.latex) {
                mq.latex(value.latex);
            }
            fieldData.loadedLatex = value.loadedLatex === null ? null : mq.latex();
            fieldData.loadedMaxima = value.loadedLatex === null ? '' : value.loadedMaxima || '';
        } else {
            if (value && isHeld(value)) {
                // A row the editor held as LaTeX (F8-1, #137) is shown as it was typed.
                mq.latex(HeldLatex.shown(value));
            } else if (value) {
                mq.latex(latexFromMaxima(displayForm(value, self.inputType), self.ctx.defs, self.varMode, self.subscripts));
            }
            // What the field was built from. A field nobody changed writes exactly this back, so
            // a sync caused by another row never re-spells a stored line - x1 stays x1, an older
            // nounand stays nounand, 2*x stays 2*x (#127 AK02/AK03, #126 AK08).
            fieldData.loadedLatex = mq.latex();
            fieldData.loadedMaxima = value || '';
        }

        self.updateStepControls(stepData);
        return fieldData;
    };

    /**
     * Add a new field to an existing step.
     *
     * @param {number} stepIdx Step index.
     * @param {string|Object} value Initial Maxima value, or a copy of a row (copyOfField()).
     * @param {number=} atFieldIdx Optional insertion index.
     * @returns {?Object} Created field data object.
     */
    EquivEditor.prototype.addField = function(stepIdx, value, atFieldIdx) {
        var stepData = this.rows[stepIdx];
        var fieldData;
        if (!stepData) {
            return null;
        }
        fieldData = this.createStepField(stepData, value || '', atFieldIdx);
        this.syncNow();
        return fieldData;
    };

    /**
     * Remove a field from an existing step.
     *
     * @param {number} stepIdx Step index.
     * @param {number} fieldIdx Field index.
     */
    EquivEditor.prototype.removeField = function(stepIdx, fieldIdx) {
        var stepData = this.rows[stepIdx];
        var focusIdx;
        if (!stepData || stepData.fields.length <= 1 || fieldIdx < 0 || fieldIdx >= stepData.fields.length) {
            return;
        }
        stepData.fields[fieldIdx].$line.remove();
        stepData.fields.splice(fieldIdx, 1);
        this.updateStepControls(stepData);
        this.syncNow();
        focusIdx = Math.min(fieldIdx, stepData.fields.length - 1);
        this.focusStep(stepIdx, focusIdx);
    };

    /**
     * Add a new editor step.
     *
     * @param {Array<string|Object>} stepVals Step values: Maxima strings, or copies of rows.
     * @param {number=} atIdx Optional insertion index.
     */
    EquivEditor.prototype.addStep = function(stepVals, atIdx) {
        var self = this;
        var idx = (typeof atIdx === 'number') ? atIdx : this.rows.length;
        var values = Array.isArray(stepVals) && stepVals.length ? stepVals : [''];
        var $row = $('<div>').addClass('sme-equiv-row');
        var $num = $('<div>').addClass('sme-equiv-num').text(idx + 1);
        var $step = $('<div>').addClass('sme-equiv-step');
        var $main = $('<div>').addClass('sme-equiv-step-main');
        var $brace = $('<div>').addClass('sme-equiv-system-brace')
            .append($('<span>'));
        var $lines = $('<div>').addClass('sme-equiv-step-lines');
        var $stepControls = $('<div>').addClass('sme-equiv-step-controls');
        var $subadd = $('<button>')
            .attr('type', 'button')
            .addClass('btn btn-link sme-equiv-subadd')
            .text('+');
        // Equiv: a sub-row of this step's equation system; textarea: a new line below (#127).
        A11y.label($subadd[0], this.inputType === 'equiv' ? 'aria_add_row' : 'aria_add_line_below', true);
        var $del = $('<button>')
            .attr('type', 'button')
            .addClass('sme-equiv-del')
            .html('<i class="fa fa-times text-danger" aria-hidden="true"></i>');
        A11y.label($del[0], 'aria_remove_step', true);
        var stepData = {
            $row: $row,
            $num: $num,
            $step: $step,
            $main: $main,
            $brace: $brace,
            $lines: $lines,
            $subadd: $subadd,
            fields: []
        };

        $stepControls.append($subadd);
        $main.append($lines);
        $step.append($main).append($stepControls);
        $row.append($num).append($step).append($del);

        if (idx < this.rows.length) {
            this.rows[idx].$row.before($row);
        } else {
            this.$rows.append($row);
        }

        values.forEach(function(value, fieldIdx) {
            self.createStepField(stepData, value, fieldIdx);
        });

        $subadd.on('click', function(e) {
            var focusField = self.activeStepIdx === self.rows.indexOf(stepData)
                ? self.activeFieldIdx
                : (stepData.fields.length - 1);
            var templateValue = '';
            var here;
            e.preventDefault();
            if (self.inputType !== 'equiv') {
                // A textarea answer has no equation systems: "+" opens the next line, which is
                // the next entry of STACK's list - the same as Enter (#127 AK01/AK05) - as a copy
                // of the line it belongs to (#130 AK03).
                here = self.rows.indexOf(stepData);
                var target = self.copyFocus(stepData, self.activeStepIdx === here ? self.activeFieldIdx : -1);
                self.addStep(copyOfStep(stepData), here + 1);
                self.focusStep(here + 1, target.fieldIdx, target.path);
                self.debouncedSync();
                Bridge.signalEnter(self.$ta[0], {trigger: 'button', inputType: self.inputType, slot: self.slot});
                return;
            }
            // Equiv: a new row of this step's equation system, a copy of the row it follows
            // (#130 AK03).
            var subPath = null;
            if (focusField >= 0 && stepData.fields[focusField]) {
                templateValue = copyOfField(stepData.fields[focusField]);
                subPath = self.activeStepIdx === self.rows.indexOf(stepData)
                    ? Tree.cursorPath(stepData.fields[focusField].mq) : null;
            }
            self.addField(self.rows.indexOf(stepData), templateValue, focusField + 1);
            self.focusStep(self.rows.indexOf(stepData), focusField + 1, subPath);
            // The "+" button adds a row like Enter does, and says so.
            Bridge.signalEnter(self.$ta[0], {trigger: 'button', inputType: self.inputType, slot: self.slot});
        });

        $del.on('click', function(e) {
            e.preventDefault();
            if (self.rows.length <= 1) {
                return;
            }
            var removeIdx = self.rows.indexOf(stepData);
            self.removeStep(removeIdx);
            self.focusStep(Math.min(removeIdx, self.rows.length - 1), 0);
        });

        if (idx < this.rows.length) {
            this.rows.splice(idx, 0, stepData);
        } else {
            this.rows.push(stepData);
        }

        this.updateStepControls(stepData);
        this.renumber();
    };

    /**
     * Remove an editor step.
     *
     * @param {number} idx Step index to remove.
     */
    EquivEditor.prototype.removeStep = function(idx) {
        if (idx < 0 || idx >= this.rows.length || this.rows.length <= 1) {
            return;
        }
        this.rows[idx].$row.remove();
        this.rows.splice(idx, 1);
        this.renumber();
        this.syncNow();
        dbg('removed step ' + idx + ', ' + this.rows.length + ' left');
    };

    /**
     * Refresh visual step numbering.
     */
    EquivEditor.prototype.renumber = function() {
        var i;
        for (i = 0; i < this.rows.length; i++) {
            this.rows[i].$num.text(i + 1);
        }
    };

    /**
     * Schedule a delayed sync from visible editors to the textarea value.
     */
    EquivEditor.prototype.debouncedSync = function() {
        var self = this;
        // MathQuill reports the content the editor is built with as an edit as well; that is
        // the textarea's own answer, not a change to write back.
        if (this.loading) {
            return;
        }
        this.dirty = true;
        if (this.syncTimer) {
            clearTimeout(this.syncTimer);
        }
        this.syncTimer = setTimeout(function() {
            self.syncNow();
        }, 150);
    };

    /**
     * Sync all visible editor rows back into the hidden textarea.
     *
     * Every row is converted afresh from its MathQuill field, so a conversion
     * that failed for a transient state never blocks the next sync, and no row
     * keeps an outdated value.
     *
     * @param {Object} [options] Options.
     * @param {boolean} [options.silent] Write without raising events (used right
     *     before a submit, where STACK validates the posted value anyway).
     */
    EquivEditor.prototype.syncNow = function(options) {
        var self = this;
        var silent = !!(options && options.silent);

        if (this.syncTimer) {
            clearTimeout(this.syncTimer);
            this.syncTimer = null;
        }
        if (this.locked || isLocked(this.$ta[0])) {
            // Read-only or disabled meanwhile: the editor steps back instead of writing (#112).
            if (!this.locked) {
                this.lock();
            }
            return;
        }
        var problems = [];
        var lines = serialise(this.rows.map(function(step) {
            var parts = step.fields.map(function(fieldData) {
                var latex = fieldData.mq.latex();
                var own;
                fieldData.changed = latex !== fieldData.loadedLatex;
                if (!fieldData.changed) {
                    fieldData.maxima = fieldData.loadedMaxima;
                } else {
                    own = [];
                    fieldData.maxima = maximaFromLatex(latex, self.convOpts, own);
                    Array.prototype.push.apply(problems, own);
                    if (!fieldData.maxima && !isEmptyLatex(latex)) {
                        // A row or sub-row the converter cannot write yet (an empty matrix cell,
                        // an integral without its variable) is neither left out nor an empty line:
                        // its LaTeX goes to STACK, which refuses it as invalid, so no shortened
                        // answer and no earlier answer is graded - in every textarea (F8-1, #137).
                        fieldData.maxima = heldLatex(latex);
                    }
                }
                return fieldData.maxima;
            });
            if (self.systems) {
                holdNonRows(step.fields, parts, problems);
            }
            return parts;
        }), this.inputType, this.systems);
        var value = lines.join('\n');
        var oldVal = this.$ta.val();
        this.dirty = false;
        LocalValidation.show(this.$rows[0], problems);
        this.$ta.val(value);
        this.lastwritten = value;
        this.source = value;
        if (value !== oldVal && !silent) {
            Bridge.triggerValidation(this.$ta[0]);
            dbg('sync: ' + lines.length + ' steps');
        }
    };

    /**
     * Attach an editor to every supported textarea that does not have one yet.
     *
     * Idempotent: every textarea dealt with is marked (safe_mount), so a second pass touches only
     * textareas that are new. One editor that cannot be built does not keep the others (#154).
     *
     * @param {Object} ctx Shared context.
     */
    function attach(ctx) {
        var $areas = $(selector());
        if (!$areas.length) {
            ctx.dbg('No supported textareas found');
            return;
        }
        $areas.each(function() {
            var textarea = this;
            if (SafeMount.seen(textarea)) {
                return;
            }
            var aname = $(this).attr('name') || '';
            // Only an editable textarea gets an editor (#112), as for single-line inputs: a review
            // page or a teacher-rendered answer shows the answer read-only, natively.
            if (isLocked(this)) {
                ctx.dbg('Skipping read-only textarea: ' + aname);
                return;
            }
            var aslot = ctx.extractSlot(aname);
            // Same rule as for single-line inputs: the slot map answers per question,
            // and where it says nothing the page default decides.
            var aknown = ctx.slotEnabled
                && Object.prototype.hasOwnProperty.call(ctx.slotEnabled, aslot);
            if ((aknown ? !ctx.slotEnabled[aslot] : ctx.defaultEnabled === false)
                    // Where no input method is allowed the student has the plain textarea (1.5).
                    || !InputMethods.any(ctx, aslot, 'lines')) {
                ctx.dbg('Textarea ' + aname + ' -> slot ' + aslot + ' not enabled, skipping');
                return;
            }
            SafeMount.mount(textarea, ctx, function(mount) {
                new EquivEditor(textarea, ctx, mount);
            });
        });
    }

    /**
     * Watch for questions rendered after page load, as input_fields.js does.
     *
     * CAPQuiz, StudentQuiz, StackMathGame and embedded questions replace a question in place; a
     * multi-line input in the new question gets its editor as a single-line one does (#101).
     * Throttled through a timeout, so a burst of mutations leads to one pass.
     *
     * @param {Object} ctx Shared context.
     */
    function observe(ctx) {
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

    return {
        init: function(ctx) {
            A11y.useStrings(ctx.defs && ctx.defs.strings);
            ensureStyles();
            ctx.dbg('Found ' + $(selector()).length + ' textareas');
            attach(ctx);
            observe(ctx);
        },
        attach: attach,
        systemParts: systemParts
    };
});
