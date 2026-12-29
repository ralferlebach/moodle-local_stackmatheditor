/**
 * @jest-environment ./jsdom_environment.js
 */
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
 * #132 (re-audit 2026121800: critical fork paths, tested on purpose): paths of the shipped MathQuill
 * fork that the plugin relies on and that no other test of this repository runs - read in the
 * fork's report of build 2026121800 (mathquill-fork.json, uncovered lines): the matrix parser's
 * padding of short rows and its refusal of an unknown environment, the matrix's text() (what the
 * editor hands to the converter) and mathspeak() (what a screen reader hears), deleting out of an
 * empty row or column, adding a row with Shift+Enter, and the other matrix environments.
 *
 * Each case uses the shipped bundle (thirdparty/mathquill/mathquill.js) with the real keys.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const $ = require('jquery');
window.jQuery = $;
// eslint-disable-next-line no-new-func
new Function('window', 'document', 'jQuery',
    fs.readFileSync(path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js'), 'utf8')
).call(window, window, document, $);

/**
 * A fresh MathQuill field.
 *
 * @returns {Object} MathQuill field.
 */
function field() {
    const el = document.createElement('span');
    document.body.appendChild(el);
    return window.MathQuill.getInterface(2).MathField(el, {});
}

/**
 * Put the cursor into the last cell of the field's matrix (the field holds the matrix only).
 *
 * @param {Object} f MathQuill field.
 * @returns {Object} The field.
 */
function lastCell(f) {
    f.moveToRightEnd();
    f.keystroke('Left');
    return f;
}

describe('#132: critical paths of the MathQuill fork', () => {
    test('the parser pads a short row to the longest row instead of refusing the matrix', () => {
        const f = field();
        f.latex('\\begin{pmatrix}1&2\\\\3\\end{pmatrix}');
        expect(f.latex()).toBe('\\begin{pmatrix}1&2\\\\3&\\end{pmatrix}');
        f.latex('\\begin{bmatrix}1\\\\2&3&4\\end{bmatrix}');
        expect(f.latex()).toBe('\\begin{bmatrix}1&&\\\\2&3&4\\end{bmatrix}');
    });

    test('an unknown environment is refused: nothing of it reaches the field', () => {
        const f = field();
        f.latex('\\begin{foo}1\\end{foo}');
        expect(f.latex()).toBe('');
        f.latex('\\begin{array}1\\end{array}');
        expect(f.latex()).toBe('');
    });

    test.each(['matrix', 'pmatrix', 'bmatrix', 'Bmatrix', 'vmatrix'])('the %s environment round-trips', (env) => {
        const f = field();
        const latex = `\\begin{${env}}a&b\\\\c&d\\end{${env}}`;
        f.latex(latex);
        expect(f.latex()).toBe(latex);
    });

    test('text() is the matrix in Maxima\'s notation; mathspeak() names size, rows and columns', () => {
        const f = field();
        f.latex('\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}');
        expect(f.text()).toBe('matrix([1,2],[3,4])');
        expect(f.mathspeak().replace(/\s+/g, ' ').trim())
            .toBe('Start 2 by 2 Matrix Row 1 Column 1, 1 Column 2, 2 Row 2 Column 1, 3 Column 2, 4 , End Matrix');
    });

    test('Backspace out of an empty cell of an empty last row removes that row', () => {
        const f = lastCell(field().latex('\\begin{pmatrix}1&2\\\\&\\end{pmatrix}'));
        f.keystroke('Backspace');
        expect(f.latex()).toBe('\\begin{pmatrix}1&2\\end{pmatrix}');
    });

    test('Backspace out of an empty cell of an empty last column removes that column', () => {
        const f = lastCell(field().latex('\\begin{pmatrix}1&\\\\3&\\end{pmatrix}'));
        f.keystroke('Backspace');
        expect(f.latex()).toBe('\\begin{pmatrix}1\\\\3\\end{pmatrix}');
    });

    test('Backspace in a filled cell deletes its content only; the matrix keeps its size', () => {
        const f = lastCell(field().latex('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}'));
        f.keystroke('Backspace');
        expect(f.latex()).toBe('\\begin{pmatrix}1&2\\\\3&\\end{pmatrix}');
        // Out of the now empty cell: its row and column still hold numbers, so nothing is removed.
        f.keystroke('Backspace');
        expect(f.latex()).toBe('\\begin{pmatrix}1&2\\\\3&\\end{pmatrix}');
    });

    test('Shift+Enter in the last row adds an empty row', () => {
        const f = lastCell(field().latex('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}'));
        f.keystroke('Shift-Enter');
        expect(f.latex()).toBe('\\begin{pmatrix}1&2\\\\3&4\\\\&\\end{pmatrix}');
    });
});
