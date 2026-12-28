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

/**
 * #178: the fork's own changes in the shipped MathQuill bundle, the decisions no other test takes:
 * keys and events that are not the field's, a field without focus, the options and keys of the
 * fork the plugin does not use itself, and the limits of the matrix' own functions.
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

let field;
let textarea;

/**
 * A fresh field.
 *
 * @param {Object} [options] MathQuill options.
 * @returns {Object} The field.
 */
function make(options = {}) {
    document.body.innerHTML = '<span></span><input id="other">';
    field = window.MathQuill.getInterface(2).MathField(document.querySelector('span'), options);
    textarea = field.el().querySelector('textarea');
    return field;
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 30));
const send = (el, type, more) => el.dispatchEvent(Object.assign(new Event(type, {bubbles: true, cancelable: true}), more));
const matrix = () => {
    let node = field.__controller.cursor.parent;
    while (node && !node.cells) {
        node = node.parent;
    }
    return node;
};
const size = () => field.latex().replace(/^\\begin\{\w+\}|\\end\{\w+\}$/g, '').split('\\\\').map((row) => row.split('&').length);

describe('keys and events of the field', () => {
    test('while an input method composes, its text is neither taken nor selected', async() => {
        make();
        field.focus();
        send(textarea, 'compositionstart');
        textarea.value = 'xy';
        let selected = 0;
        textarea.select = () => selected++;
        send(textarea, 'input', {inputType: 'insertCompositionText', isComposing: true});
        textarea.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', keyCode: 39, which: 39, bubbles: true}));
        send(textarea, 'keyup');
        await tick();
        field.select();
        await tick();
        expect([textarea.value, selected, field.latex()]).toEqual(['xy', 0, '']);
        field.moveToRightEnd();
        textarea.value = 'xy';
        send(textarea, 'compositionend');
        expect(field.latex()).toBe('xy');
    });

    test('a selection of the field is not set again once the input method has started', async() => {
        make();
        field.latex('a+b');
        field.focus();
        const key = (type, name, keyCode) => textarea.dispatchEvent(new KeyboardEvent(type, {key: name, keyCode, which: keyCode, bubbles: true}));
        let selected = 0;
        for (const [name, keyCode] of [['ArrowLeft', 37], ['F9', 120]]) {
            field.select();
            await tick();
            key('keydown', name, keyCode);
            key('keyup', name, keyCode);
            if (name === 'F9') {
                key('keydown', name, keyCode);
            }
            textarea.select = () => selected++;
            send(textarea, 'compositionstart');
            await tick();
            expect(selected).toBe(0);
            delete textarea.select;
            textarea.value = '';
            send(textarea, 'compositionend');
        }
        expect(field.latex()).toBe('a+b');
    });

    test('events of another element inside the textarea\'s place change nothing', async() => {
        make();
        const inner = document.createElement('option');
        textarea.appendChild(inner);
        textarea.value = 'q';
        ['paste', 'input', 'compositionstart', 'compositionend'].forEach((type) => send(inner, type));
        await tick();
        expect(field.latex()).toBe('');
    });

    test('a fullwidth space is a space, a fullwidth digit a digit', () => {
        make();
        field.typedText('a\u3000\uff12');
        expect(field.latex()).toBe('a\\ 2');
    });

    test('the option for a typed asterisk writes the times sign, never the typed character', () => {
        make({typingAsteriskWritesTimesSymbol: true});
        field.typedText('2*3');
        expect(field.latex()).toBe('2\\times3');
        make();
        field.typedText('2*3');
        expect(field.latex()).toBe('2\\cdot3');
    });
});

describe('a matrix', () => {
    test('Shift+Space adds a column, Shift+Enter a row, also without a key event', () => {
        make();
        field.insertMatrix({rows: 1, columns: 1});
        const press = (key, keyCode) => {
            const e = new KeyboardEvent('keydown', {key, keyCode, which: keyCode, shiftKey: true, bubbles: true, cancelable: true});
            textarea.dispatchEvent(e);
            return e.defaultPrevented;
        };
        expect(press(' ', 32)).toBe(true);
        expect(size()).toEqual([2]);
        expect(press('Enter', 13)).toBe(true);
        expect(size()).toEqual([2, 2]);
        field.keystroke('Shift-Spacebar');
        expect(size()).toEqual([3, 3]);
        const cell = field.__controller.cursor.parent;
        cell.keystroke('Shift-Spacebar', undefined, field.__controller);
        cell.keystroke('Shift-Enter', undefined, field.__controller);
        expect(size()).toEqual([4, 4, 4]);
    });

    test('inserted and resized in a field with and without the focus', () => {
        make();
        for (const focused of [true, false]) {
            field.latex('');
            if (focused) {
                field.focus();
            } else {
                field.blur();
            }
            field.__controller.blurred = !focused;
            field.insertMatrix({rows: 2, columns: 2});
            expect(field.resizeMatrix({rows: 1, columns: 3}).resized).toBe(true);
            expect(size()).toEqual([3]);
        }
    });

    test('not deeper than the field allows', () => {
        make({maxDepth: 1});
        field.insertMatrix({rows: 2, columns: 1});
        const before = field.latex();
        field.typedText('/');
        field.insertMatrix({rows: 2, columns: 2});
        field.insertMatrix({rows: 2, columns: 2});
        expect((field.latex().match(/begin/g) || []).length).toBeLessThan(3);
        expect(field.latex().indexOf(before.slice(0, 15))).toBe(0);
    });

    test('a row vector without an environment is a pmatrix', () => {
        make();
        field.insertRowVector(2);
        expect(field.latex()).toBe('\\begin{pmatrix}&\\end{pmatrix}');
    });

    test('the last row and the last column cannot be taken away', () => {
        make();
        field.latex('\\begin{pmatrix}1\\end{pmatrix}');
        field.moveToLeftEnd();
        field.keystroke('Right');
        const node = matrix();
        node.deleteRow(0);
        node.deleteColumn(0);
        expect(field.latex()).toBe('\\begin{pmatrix}1\\end{pmatrix}');
    });

    test('Delete out of an empty last row or column: the cursor goes to the cell before it', () => {
        make();
        field.latex('\\begin{pmatrix}1\\\\\\end{pmatrix}');
        field.moveToRightEnd();
        field.keystroke('Left');
        field.keystroke('Del');
        expect(field.latex()).toBe('\\begin{pmatrix}1\\end{pmatrix}');
        field.typedText('2');
        expect(field.latex()).toBe('\\begin{pmatrix}12\\end{pmatrix}');
        field.latex('\\begin{pmatrix}1&\\end{pmatrix}');
        field.moveToRightEnd();
        field.keystroke('Left');
        field.keystroke('Del');
        field.typedText('2');
        expect(field.latex()).toBe('\\begin{pmatrix}12\\end{pmatrix}');
    });

    test('Backspace at the left end of a filled cell only moves the cursor', () => {
        make();
        field.latex('\\begin{pmatrix}1&2\\end{pmatrix}');
        field.moveToRightEnd();
        field.keystroke('Left');
        field.keystroke('Left');
        field.keystroke('Backspace');
        expect(field.latex()).toBe('\\begin{pmatrix}1&2\\end{pmatrix}');
        field.typedText('3');
        expect(field.latex()).toBe('\\begin{pmatrix}13&2\\end{pmatrix}');
    });

    test('its table was taken out of the page by something else: the formula itself still changes', () => {
        make();
        field.latex('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}');
        field.moveToRightEnd();
        field.keystroke('Left');
        const node = matrix();
        field.el().querySelector('table').remove();
        node.insertRowAfter(node.cells[1][0], null);
        node.insertColumnAfter(node.cells[0][0], null);
        expect(field.latex()).toBe('\\begin{pmatrix}1&&2\\\\3&&4\\\\&&\\end{pmatrix}');
        node.deleteRow(2);
        expect(field.latex()).toBe('\\begin{pmatrix}1&&2\\\\3&&4\\end{pmatrix}');
    });
});
