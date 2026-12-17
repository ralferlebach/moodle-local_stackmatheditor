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
 * The start of a calculation an author gives, completed by the student (#136).
 *
 * The contract, chosen per input by the author ("chain" in the question's configuration) and only
 * for an algebraic input whose syntax hint is shown as its value: the syntax hint is the start of a
 * calculation, a chain of equalities whose last member is still empty - "s =", "w = matrix([4],[2])
 * - matrix([2],[1]) =". The server sends that hint as the template; nothing on the page decides
 * what a template is.
 *
 * - toInput(): what the editor writes into the input. The editor's own Maxima of the template
 *   (templateMaxima, converted the same way as the student's content) followed by a result R
 *   becomes "first = R" - "w = matrix([2],[1])". R must be one expression: not empty, brackets
 *   balanced, no string, and outside brackets no "=", no other relation and no logical word.
 *   Exactly the template (nothing added) is no answer: "". Anything else - a changed start, a
 *   further "=", "x=2=3", "x=1==2", "x==" - is written as the editor has it, so STACK validates it
 *   as typed: no member is dropped, no unfinished answer becomes empty.
 * - toEditor(): what the editor shows for a stored answer. "first = R" of this template is shown as
 *   the whole calculation again, the template followed by R - rebuilt from the template, not from
 *   anything the student wrote. Any other value is shown as it is.
 * - isTemplate(): the input still holds the template itself (STACK renders the syntax hint as the
 *   value of a blank answer); the submit then sends no answer.
 *
 * - held(): a content the converter cannot write yet - an empty matrix cell, an integral without
 *   its variable, a derivative without its operand - is neither "no answer" nor an earlier answer:
 *   the input gets the editor's LaTeX of it, which STACK always refuses as invalid ("\" is not
 *   allowed in an answer). Check, submit and finish see an invalid answer, never an empty one
 *   (EMPTYANSWER) or a stale one; a reload shows the LaTeX as it was; once corrected, the result
 *   is written as usual (re-audit 2026121506, F9-1).
 *
 * Brackets are paired by type: "(1]", "[1}" are no brackets of a template or a result (F9-2).
 * Templates are compared without spaces only where a space separates no two names: "a b" and
 * "ab" stay different (F9-2).
 *
 * The same rules as stack_inputs::chain_first_member() on the server; the cases they share are in
 * tests/fixtures/input_modes_contracts.json.
 *
 * @module     local_stackmatheditor/chain_template
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    var WORDS = /(^|[^A-Za-z0-9_])(and|or|not|nounand|nounor)([^A-Za-z0-9_]|$)/;

    /** The closing bracket of each opening one. */
    var CLOSES = {'(': ')', '[': ']', '{': '}'};

    /**
     * Split a text at its top-level plain equalities.
     *
     * @param {string} text Maxima text.
     * @returns {?string[]} The members (untrimmed), or null when the text has a string, a line
     *     break (CR or LF), brackets that do not pair by type ("(1]") or do not close, or outside
     *     brackets another relation ("==", "<", ">", "#", ":", "~").
     */
    function members(text) {
        var parts = [];
        var open = [];
        var start = 0;
        var i;
        var ch;
        if (text.indexOf('"') !== -1 || /[\r\n]/.test(text)) {
            return null;
        }
        for (i = 0; i < text.length; i++) {
            ch = text.charAt(i);
            if (CLOSES[ch]) {
                open.push(CLOSES[ch]);
            } else if (')]}'.indexOf(ch) !== -1) {
                if (open.pop() !== ch) {
                    return null;
                }
            } else if (!open.length) {
                if ('<>#:~'.indexOf(ch) !== -1) {
                    return null;
                }
                if (ch === '=') {
                    if (text.charAt(i + 1) === '=') {
                        return null;
                    }
                    parts.push(text.slice(start, i));
                    start = i + 1;
                }
            }
        }
        if (open.length) {
            return null;
        }
        parts.push(text.slice(start));
        return parts;
    }

    /**
     * Is a text one expression a result may be: no top-level relation, no logical word?
     *
     * @param {string} text Candidate.
     * @returns {boolean} True for a result.
     */
    function isResult(text) {
        var parts;
        if (!text || !text.trim()) {
            return false;
        }
        parts = members(text);
        return !!parts && parts.length === 1 && !WORDS.test(text);
    }

    /**
     * Read a template.
     *
     * @param {?string} text The syntax hint the server sent.
     * @returns {?{text: string, first: string, members: number}} The template, or null when the
     *     text is no start of a calculation (then the input keeps its normal behaviour).
     */
    function parse(text) {
        var parts;
        var given;
        if (typeof text !== 'string') {
            return null;
        }
        parts = members(text.trim());
        if (!parts || parts.length < 2 || parts[parts.length - 1].trim() !== '') {
            return null;
        }
        given = parts.slice(0, -1);
        if (given.some(function(member) {
            return !member.trim() || WORDS.test(member);
        })) {
            return null;
        }
        return {text: text.trim(), first: given[0].trim(), members: parts.length};
    }

    /**
     * Is a character part of a name or a number? A space between two of them means something in
     * STACK ("a b" is a product, "ab" one name; "2 .5" is no number).
     *
     * @param {string} ch Character ('' outside the text).
     * @returns {boolean} True for a letter, digit, "_", "%" or ".".
     */
    function isWordChar(ch) {
        return !!ch && /[A-Za-z0-9_%.]/.test(ch);
    }

    /**
     * A text in the form two spellings of the same template share: white space dropped, except
     * one space where it separates two names or numbers.
     *
     * @param {string} text Text.
     * @returns {{text: string, ends: number[]}} The form, and for each of its characters the index
     *     in text right after it.
     */
    function normal(text) {
        var out = '';
        var ends = [];
        var i = 0;
        var gap;
        var ch;
        while (i < text.length) {
            ch = text.charAt(i);
            if (/\s/.test(ch)) {
                gap = i;
                while (i < text.length && /\s/.test(text.charAt(i))) {
                    i++;
                }
                if (out && i < text.length && isWordChar(out.charAt(out.length - 1)) && isWordChar(text.charAt(i))) {
                    out += ' ';
                    ends.push(gap + 1);
                }
                continue;
            }
            out += ch;
            ends.push(i + 1);
            i++;
        }
        return {text: out, ends: ends};
    }

    /**
     * Where a text continues after a prefix, comparing in normal() form.
     *
     * @param {string} text Text.
     * @param {string} prefix Prefix.
     * @returns {number} Index in text right after the prefix, or -1 when text does not start with
     *     it - also when the prefix would end inside a name ("s" is no prefix of "sx").
     */
    function after(text, prefix) {
        var t = normal(text);
        var p = normal(prefix).text;
        var next;
        if (!p || t.text.slice(0, p.length) !== p) {
            return -1;
        }
        next = t.text.charAt(p.length);
        if (isWordChar(p.charAt(p.length - 1)) && isWordChar(next)) {
            return -1;
        }
        return t.ends[p.length - 1];
    }

    /**
     * The input's value for a content the converter cannot write yet (F9-1): the editor's LaTeX,
     * which STACK refuses as invalid - never "no answer" and never an earlier answer.
     *
     * @param {string} latex The editor's LaTeX (not empty).
     * @returns {string} The value.
     */
    function held(latex) {
        // Every structure the converter cannot write yet is a LaTeX command, so the backslash
        // that makes STACK refuse the value is there; "\," (a thin space) only in case.
        return latex.indexOf('\\') === -1 ? latex + '\\,' : latex;
    }

    /**
     * Is a value of the input such LaTeX? STACK never accepts a backslash in an answer, so no
     * answer STACK took is read as one.
     *
     * @param {?string} value The input's value.
     * @returns {boolean} True for held LaTeX.
     */
    function isHeld(value) {
        return typeof value === 'string' && value.indexOf('\\') !== -1;
    }

    /**
     * The value for the input from the editor's Maxima.
     *
     * @param {string} maxima The editor's Maxima.
     * @param {?Object} template parse() result.
     * @param {?string} templateMaxima The editor's own Maxima of the template.
     * @returns {string} The value to write.
     */
    function toInput(maxima, template, templateMaxima) {
        var at;
        var rest;
        if (!template || !templateMaxima || typeof maxima !== 'string') {
            return maxima;
        }
        at = after(maxima, templateMaxima);
        if (at < 0) {
            return maxima;
        }
        rest = maxima.slice(at).trim();
        if (rest === '') {
            // Exactly the given start: no answer yet.
            return '';
        }
        if (!isResult(rest)) {
            return maxima;
        }
        return template.first + ' = ' + rest;
    }

    /**
     * What the editor shows for a value of the input.
     *
     * @param {string} value The input's value.
     * @param {?Object} template parse() result.
     * @returns {string} The Maxima to show.
     */
    function toEditor(value, template) {
        var parts;
        if (!template || typeof value !== 'string' || template.members < 3) {
            // "s =": "s = 5" already is the whole calculation.
            return value;
        }
        parts = members(value.trim());
        if (!parts || parts.length !== 2 || normal(parts[0]).text !== normal(template.first).text || !isResult(parts[1])) {
            return value;
        }
        return template.text + ' ' + parts[1].trim();
    }

    /**
     * Does the input hold the template itself?
     *
     * @param {string} value The input's value.
     * @param {?Object} template parse() result.
     * @returns {boolean} True for the unchanged template.
     */
    function isTemplate(value, template) {
        return !!template && typeof value === 'string' && normal(value).text === normal(template.text).text;
    }

    return {
        parse: parse,
        toInput: toInput,
        toEditor: toEditor,
        isTemplate: isTemplate,
        isResult: isResult,
        held: held,
        isHeld: isHeld
    };
});
