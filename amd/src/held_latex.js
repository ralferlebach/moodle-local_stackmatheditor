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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * What the editor sends for an edit it cannot write as CAS text (#135, #136, #137).
 *
 * A content the converter cannot write yet - an empty matrix cell, an integral without its
 * variable, a derivative without its operand - is neither "no answer" nor an earlier answer: the
 * input gets the editor's LaTeX of it. STACK refuses a backslash in every answer (illegalcaschars),
 * so the answer is invalid - required or optional (allowempty), it is never STACK's EMPTYANSWER,
 * never a shortened system and never a stale value. A reload shows the LaTeX as it was typed; once
 * the edit is complete it is written as usual.
 *
 * The same holds for a row of an equation-system state (the author's mode "systems") that is not
 * one equation yet ("y", "y=2=3"): the editor writes only what it reads back as the same rows.
 *
 * @module     local_stackmatheditor/held_latex
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {

    /**
     * The thin space put after a held LaTeX that needs it: one without a backslash of its own (a
     * system row "y") - the backslash makes STACK refuse it -, one that ends in white space (a
     * LaTeX space "\ " at its end: STACK, a state's rows and the lines of a textarea are trimmed)
     * and one that ends in a thin space of its own. shown() takes exactly this one away again.
     */
    var MARK = '\\,';

    /** LaTeX commands whose braced argument is text, not mathematics ("\text{and}"). */
    var TEXT_COMMANDS = ['text', 'textrm', 'textit', 'textbf', 'textsf', 'texttt', 'mathrm', 'mathit',
        'mathbf', 'mathsf', 'mathtt', 'operatorname', 'mbox'];

    /**
     * Is a value LaTeX the editor held? STACK never accepts a backslash in an answer, so no
     * answer STACK took is read as one.
     *
     * @param {?string} value The input's value, a stored line or a part of it.
     * @returns {boolean} True for held LaTeX.
     */
    function isHeld(value) {
        return typeof value === 'string' && value.indexOf('\\') !== -1;
    }

    /**
     * Does a value end in the mark: a thin space whose backslash is not the second half of "\\"?
     *
     * @param {string} value Value.
     * @returns {boolean} True when the last two characters are the mark.
     */
    function endsInMark(value) {
        return value.length > MARK.length && value.slice(-MARK.length) === MARK
            && value.charAt(value.length - MARK.length - 1) !== '\\';
    }

    /**
     * The value for an edit the editor cannot write as CAS text: its LaTeX, with a backslash.
     *
     * Without a mark where the LaTeX has a backslash of its own, so an answer like "w=\int x" is
     * sent as typed. The mark is added where the LaTeX alone would not come back as typed: no
     * backslash (it would not be held), white space at the end (it would be trimmed: "\ " lost
     * its space), or a thin space of its own at the end (shown() would take it for the mark). So
     * shown(held(latex)) is always the LaTeX (#137 re-audit 2026121800, R2).
     *
     * @param {string} latex The editor's LaTeX (not empty).
     * @returns {string} The value.
     */
    function held(latex) {
        return isHeld(latex) && !/\s$/.test(latex) && !endsInMark(latex) ? latex : latex + MARK;
    }

    /**
     * The LaTeX to show for a held value: as it was typed, without the mark held() added.
     *
     * @param {string} value A held value.
     * @returns {string} LaTeX.
     */
    function shown(value) {
        return endsInMark(value) ? value.slice(0, -MARK.length) : value;
    }

    /**
     * The end of a run of letters.
     *
     * @param {string} text Text.
     * @param {number} j Start.
     * @returns {number} Index of the first character that is no letter.
     */
    function letters(text, j) {
        while (j < text.length && /[A-Za-z]/.test(text.charAt(j))) {
            j++;
        }
        return j;
    }

    /**
     * The end of the delimiter after "\left" or "\right": one character, or "\{" / "\langle".
     *
     * @param {string} text Text.
     * @param {number} j Index right after the command name.
     * @returns {number} Index after the delimiter.
     */
    function delimiterEnd(text, j) {
        if (text.charAt(j) !== '\\') {
            return j + 1;
        }
        j = letters(text, j + 1);
        return text.charAt(j - 1) === '\\' ? j + 1 : j;
    }

    /**
     * The end of a braced argument starting at j (with nested braces).
     *
     * @param {string} text Text.
     * @param {number} j Index of the opening brace.
     * @returns {number} Index after the closing brace (or the end of the text).
     */
    function argumentEnd(text, j) {
        var depth = 0;
        do {
            if (text.charAt(j) === '{' && text.charAt(j - 1) !== '\\') {
                depth++;
            } else if (text.charAt(j) === '}' && text.charAt(j - 1) !== '\\') {
                depth--;
            }
            j++;
        } while (j < text.length && depth > 0);
        return j;
    }

    /**
     * The end of the LaTeX command that starts at i (a backslash), with what belongs to it.
     *
     * @param {string} text Text.
     * @param {number} i Index of the backslash.
     * @returns {number} Index after the command.
     */
    function commandEnd(text, i) {
        var j = letters(text, i + 1);
        var name;
        if (j === i + 1) {
            // "\\", "\{", "\,": the backslash and the one character after it.
            return Math.min(text.length, i + 2);
        }
        name = text.slice(i + 1, j);
        if ((name === 'left' || name === 'right') && j < text.length) {
            return delimiterEnd(text, j);
        }
        if (TEXT_COMMANDS.indexOf(name) !== -1 && text.charAt(j) === '{') {
            return argumentEnd(text, j);
        }
        return j;
    }

    /**
     * A text with its LaTeX commands blanked, as long as the text: "\begin", "\\", "\{", the
     * delimiter after "\left" or "\right" ("\left[0,1\right)"), the argument of a text command
     * ("\text{and}") and a quote are no brackets, relations, words or strings of the line. A text
     * without a backslash - every Maxima line - is unchanged.
     *
     * @param {string} text Text.
     * @returns {string} The masked text.
     */
    function masked(text) {
        var out = '';
        var i = 0;
        var j;
        if (!isHeld(text)) {
            return text;
        }
        while (i < text.length) {
            if (text.charAt(i) === '\\') {
                j = commandEnd(text, i);
                out += new Array(j - i + 1).join(' ');
                i = j;
            } else {
                // In held LaTeX a quote is a character the student typed, not a Maxima string.
                out += text.charAt(i) === '"' ? ' ' : text.charAt(i);
                i++;
            }
        }
        return out;
    }

    return {
        isHeld: isHeld,
        held: held,
        shown: shown,
        masked: masked
    };
});
