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
 * #132 AK04/D02 (re-audit 2026122100: the fork's branches, risk first): paths of the shipped
 * MathQuill fork that decide what a device's keyboard writes and what a deletion in a matrix leaves
 * - none of them ran in a test so far:
 *
 * - Chrome's Ctrl-Shift-U Unicode entry is not taken as typed text, a bare "Unidentified" keydown
 *   only without the IME marker 229 (the Android keydown before every character is typed);
 * - text an IME composes is committed once, at compositionend, character by character; an input
 *   event while composing, a deletion's input event and an empty composition insert nothing;
 * - the overrideTypedText and disableCopyPaste options of the fork;
 * - Delete (forward) out of an empty row or column, the first row or column, and an empty 1x1
 *   matrix, which is removed with the cursor where it stood;
 * - the insertion API the toolbar calls: a selection replaced by the matrix, the environments of
 *   vectors and matrices, an unknown environment or an impossible size refused, resizing where
 *   there is no matrix.
 *
 * The device acceptance stays #106's (docs/MANUAL-ACCEPTANCE.md); this pins the fork's own logic.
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
 * A fresh MathQuill field and its textarea.
 *
 * @param {Object} [options] MathQuill options.
 * @returns {{field: Object, textarea: HTMLTextAreaElement}} Field.
 */
function make(options = {}) {
    const el = document.createElement('span');
    document.body.appendChild(el);
    const field = window.MathQuill.getInterface(2).MathField(el, options);
    return {field, textarea: el.querySelector('textarea')};
}

/** Let MathQuill's poller run. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 30));

/**
 * A keydown on the textarea.
 *
 * @param {HTMLTextAreaElement} textarea Textarea.
 * @param {Object} init KeyboardEvent init.
 * @returns {KeyboardEvent} The event.
 */
function keydown(textarea, init) {
    const event = new window.KeyboardEvent('keydown', Object.assign({bubbles: true, cancelable: true}, init));
    textarea.dispatchEvent(event);
    return event;
}

/**
 * Text in the textarea and its input event, as a browser delivers typed text.
 *
 * @param {HTMLTextAreaElement} textarea Textarea.
 * @param {string} text Text.
 * @param {Object} [init] InputEvent init.
 * @returns {Promise<void>}
 */
async function input(textarea, text, init = {}) {
    textarea.value = text;
    textarea.dispatchEvent(new window.InputEvent('input', Object.assign({inputType: 'insertText', data: text, bubbles: true}, init)));
    await tick();
}

describe('#132: what a keyboard writes through the fork', () => {
    test('Ctrl-Shift-U (Chrome\'s Unicode entry) types nothing; its "Process" and "Unidentified" keys neither', async() => {
        for (const key of ['U', 'Process', 'Unidentified']) {
            const f = make();
            keydown(f.textarea, {key, ctrlKey: true, shiftKey: true});
            await input(f.textarea, 'u');
            expect([key, f.field.latex()]).toEqual([key, '']);
        }
        // With Alt or Meta it is no Unicode entry: Ctrl-Shift-U with Alt is no such keydown, and the
        // "Unidentified" fallback is what decides then.
        const g = make();
        keydown(g.textarea, {key: 'U', ctrlKey: true, shiftKey: true, altKey: true});
        await input(g.textarea, 'u');
        expect(g.field.latex()).toBe('u');
    });

    test('a bare "Unidentified" keydown is ignored, the Android one (keyCode 229) is typed', async() => {
        const f = make();
        keydown(f.textarea, {key: 'Unidentified'});
        await input(f.textarea, 'x');
        expect(f.field.latex()).toBe('');
        const g = make();
        keydown(g.textarea, {key: 'Unidentified', keyCode: 229});
        await input(g.textarea, 'x');
        expect(g.field.latex()).toBe('x');
    });

    test('a composition is committed once, character by character; nothing while composing', async() => {
        const f = make();
        f.textarea.dispatchEvent(new window.CompositionEvent('compositionstart', {bubbles: true}));
        await input(f.textarea, 'si', {inputType: 'insertCompositionText', isComposing: true});
        expect(f.field.latex()).toBe('');
        f.textarea.value = 'sin';
        f.textarea.dispatchEvent(new window.CompositionEvent('compositionend', {data: 'sin', bubbles: true}));
        await tick();
        expect(f.field.latex()).toBe('\\sin');
        expect(f.textarea.value).toBe('');
        // An empty composition (cancelled) commits nothing.
        const g = make();
        g.textarea.dispatchEvent(new window.CompositionEvent('compositionstart', {bubbles: true}));
        g.textarea.value = '';
        g.textarea.dispatchEvent(new window.CompositionEvent('compositionend', {data: '', bubbles: true}));
        await tick();
        expect(g.field.latex()).toBe('');
    });

    test('a deletion\'s input event inserts nothing; the keystroke path deletes', async() => {
        const f = make();
        f.field.latex('ab');
        await input(f.textarea, '', {inputType: 'deleteContentBackward', data: null});
        expect(f.field.latex()).toBe('ab');
        f.field.keystroke('Backspace');
        expect(f.field.latex()).toBe('a');
    });

    test('overrideTypedText gets every character instead of the field - typed and composed', async() => {
        const typed = [];
        const f = make({overrideTypedText: (text) => typed.push(text)});
        keydown(f.textarea, {key: 'Unidentified', keyCode: 229});
        await input(f.textarea, 'x');
        f.textarea.dispatchEvent(new window.CompositionEvent('compositionstart', {bubbles: true}));
        f.textarea.value = 'ab';
        f.textarea.dispatchEvent(new window.CompositionEvent('compositionend', {data: 'ab', bubbles: true}));
        await tick();
        expect(typed).toEqual(['x', 'a', 'b']);
        expect(f.field.latex()).toBe('');
    });

    test('disableCopyPaste: copy and paste are refused, typing still works', async() => {
        const f = make({disableCopyPaste: true});
        f.field.latex('ab');
        f.field.select();
        const copy = new window.Event('copy', {bubbles: true, cancelable: true});
        f.textarea.dispatchEvent(copy);
        expect(copy.defaultPrevented).toBe(true);
        const paste = new window.Event('paste', {bubbles: true, cancelable: true});
        f.textarea.dispatchEvent(paste);
        expect(paste.defaultPrevented).toBe(true);
        f.field.moveToRightEnd();
        f.field.typedText('c');
        expect(f.field.latex()).toBe('abc');
    });
});

describe('#132: what a deletion in a matrix leaves', () => {
    /**
     * A field holding a matrix, the cursor at the left end of its first cell.
     *
     * @param {string} latex The field's content.
     * @param {number} [before] Rights before the matrix is entered (what stands left of it).
     * @returns {Object} Field.
     */
    function inFirstCell(latex, before = 0) {
        const f = make().field;
        f.latex(latex);
        f.moveToLeftEnd();
        for (let i = 0; i <= before; i++) {
            f.keystroke('Right');
        }
        return f;
    }

    test('the cursor helper: the first cell, nothing else', () => {
        const f = inFirstCell('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}');
        f.typedText('x');
        expect(f.latex()).toBe('\\begin{pmatrix}x1&2\\\\3&4\\end{pmatrix}');
    });

    test.each(['Del', 'Backspace'])('%s out of an empty first row removes it; the cursor starts the next row', (key) => {
        const f = inFirstCell('\\begin{pmatrix}&\\\\1&2\\end{pmatrix}');
        f.keystroke(key);
        f.typedText('x');
        expect(f.latex()).toBe('\\begin{pmatrix}x1&2\\end{pmatrix}');
    });

    test.each(['Del', 'Backspace'])('%s out of an empty first column removes it; the cursor goes into the next column', (key) => {
        const f = inFirstCell('\\begin{pmatrix}&1\\\\&2\\end{pmatrix}');
        f.keystroke(key);
        f.typedText('x');
        expect(f.latex()).toBe('\\begin{pmatrix}x1\\\\2\\end{pmatrix}');
    });

    test.each(['Del', 'Backspace'])('%s in an empty 1x1 matrix removes it; the cursor stays where it stood', (key) => {
        const f = inFirstCell('a\\begin{pmatrix}\\end{pmatrix}c', 1);
        f.keystroke(key);
        f.typedText('b');
        expect(f.latex()).toBe('abc');
        const g = inFirstCell('\\begin{pmatrix}\\end{pmatrix}');
        g.keystroke(key);
        g.typedText('b');
        expect(g.latex()).toBe('b');
    });

    test('an emptied cell of a single row or column: the cursor moves on, the matrix keeps its row', () => {
        const f = inFirstCell('\\begin{pmatrix}&1\\end{pmatrix}');
        f.keystroke('Del');
        // The empty first column of the single row goes; the row stays.
        expect(f.latex()).toBe('\\begin{pmatrix}1\\end{pmatrix}');
        const g = inFirstCell('\\begin{pmatrix}\\\\1\\end{pmatrix}');
        g.keystroke('Del');
        expect(g.latex()).toBe('\\begin{pmatrix}1\\end{pmatrix}');
    });
});

describe('#132: the matrix insertion API the toolbar calls', () => {
    test('a selection is replaced by the inserted matrix, its content in the first cell', () => {
        const f = make().field;
        f.latex('a+b');
        f.select();
        f.insertMatrix({rows: 2, columns: 2, environment: 'pmatrix'});
        expect(f.latex()).toBe('\\begin{pmatrix}a+b&\\\\&\\end{pmatrix}');
    });

    test('vectors take the given environment, else pmatrix; insertMatrix without one takes bmatrix', () => {
        const f = make().field;
        f.insertColumnVector(2, 'bmatrix');
        expect(f.latex()).toBe('\\begin{bmatrix}\\\\\\end{bmatrix}');
        const g = make().field;
        g.insertRowVector(3, 'vmatrix');
        expect(g.latex()).toBe('\\begin{vmatrix}&&\\end{vmatrix}');
        const h = make().field;
        h.insertColumnVector(2);
        expect(h.latex()).toBe('\\begin{pmatrix}\\\\\\end{pmatrix}');
        const m = make().field;
        m.insertMatrix(1, 2);
        expect(m.latex()).toBe('\\begin{bmatrix}&\\end{bmatrix}');
    });

    test('an unknown environment or an impossible size is refused; nothing is inserted', () => {
        const f = make().field;
        expect(() => f.insertMatrix({rows: 2, columns: 2, environment: 'array'})).toThrow(/unknown matrix environment: array/);
        for (const size of [0, 1.5, '2', Infinity, NaN, 1000]) {
            expect(() => f.insertMatrix({rows: size, columns: 2})).toThrow(/matrix rows must be an integer/);
            expect(() => f.insertMatrix({rows: 2, columns: size})).toThrow(/matrix columns must be an integer/);
        }
        expect(f.latex()).toBe('');
    });

    test('resizing where there is no matrix changes nothing and says so', () => {
        const f = make().field;
        f.latex('x');
        expect(f.matrixAtCursor()).toBe(null);
        expect(f.resizeMatrix({rows: 3, columns: 2})).toEqual({
            resized: false, from: null, to: {rows: 3, columns: 2}, cellsLost: 0,
        });
        expect(f.latex()).toBe('x');
        expect(() => f.resizeMatrix({rows: 0, columns: 2})).toThrow(/matrix rows/);
    });
});
