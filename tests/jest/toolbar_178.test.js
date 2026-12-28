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

/**
 * #178: the toolbar and its choosers on a real MathQuill field - what each kind of button does, the
 * choosers with pointer and keyboard and everything that ends them, structures that are changed,
 * too large or gone.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const {loadAmd, loadDefinitions} = require('./amd_loader');

const $ = require('jquery');
window.jQuery = $;
// eslint-disable-next-line no-new-func
new Function('window', 'document', 'jQuery',
    fs.readFileSync(path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js'), 'utf8')
).call(window, window, document, $);
const MQ = window.MathQuill.getInterface(2);

let Toolbar;
let Popup;
let field;
let $bar;

const strings = {
    // eslint-disable-next-line camelcase
    resize_confirm: 'lose {a}?', structure_target_gone: 'gone', structure_too_large: 'too large',
};
const GROUPS = {
    basic: {elements: [
        {display: '+', write: '+', tooltip: 'plus'},
        {display: '·', cmd: '\\cdot'},
        {display: '∫', write: '\\int_{}^{}{}', left: 3, tooltip: 'integral'},
        // eslint-disable-next-line camelcase
        {display_html: '<sup>a</sup>', write: '\\frac{}{}', left: 2, tooltip: 'fraction'},
        {cmd: '\\pi'},
        {display: 'nothing'},
    ]},
    structures: {elements: [
        {display: 'M', popup: 'matrix', tooltip: 'matrix'}, {display: 'V', popup: 'vector', tooltip: 'vector'},
    ]},
    empty: {elements: []},
    none: {},
};

/**
 * A field with its toolbar.
 *
 * @param {string} latex Content.
 * @param {Object} [more] {defs, target, max}.
 */
function open(latex, more = {}) {
    document.body.innerHTML = '<div class="sme-input-wrap"><div id="bar"></div><span id="f"></span></div><p id="other">x</p>';
    field = MQ.MathField(document.getElementById('f'));
    field.latex(latex);
    const defs = 'defs' in more ? more.defs : Object.assign(loadDefinitions(), {elementGroups: GROUPS, strings});
    $bar = Toolbar.build('target' in more ? more.target : () => field, {basic: 1, structures: 1, empty: 1, none: 1, unknown: 1, off: 0},
        defs, 'max' in more ? more.max : 5);
    document.getElementById('bar').appendChild($bar[0]);
}
const button = (title) => Array.from(document.querySelectorAll('button')).find((b) => b.title === title);
const popup = () => document.querySelector('.sme-structured-popup');
const note = () => (document.querySelector('.sme-structure-status') || {}).textContent;
const pointer = (el, type, more = {}) => el.dispatchEvent(Object.assign(new Event(type, {bubbles: true, cancelable: true}),
    {clientX: 0, clientY: 0}, more));
const press = (el, key) => el.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true}));
const cell = (row, column) => document.querySelector(`.sme-matrix-grid-cell[data-row="${row}"][data-column="${column}"]`);

/**
 * Tap a button: a press and its click.
 *
 * @param {string} title Title.
 */
function tap(title) {
    pointer(button(title), 'pointerdown');
    button(title).click();
}

/** Choose a matrix size in the open grid. */
function choose(row, column) {
    pointer(cell(row, column), 'pointerdown', {pointerId: 1});
    pointer(cell(row, column), 'pointerup', {pointerId: 1});
}

beforeEach(() => {
    Popup = loadAmd('structured_popup');
    Toolbar = loadAmd('toolbar', {'jquery': $, 'local_stackmatheditor/structured_popup': Popup});
    // jsdom has no layout: the element a pointer is over is the one the event names.
    delete document.elementFromPoint;
});
afterEach(() => {
    document.querySelectorAll('.sme-structured-popup').forEach((el) => el.remove());
    delete window.M;
});

describe('buttons', () => {
    test('each kind does what its definition says, with a face and a name', () => {
        open('');
        expect(document.querySelectorAll('.sme-tb-group').length).toBe(2);
        expect(Array.from(document.querySelectorAll('[data-group="basic"] button')).map((b) => [b.textContent, b.title])).toEqual([
            ['+', 'plus'], ['·', '·'], ['∫', 'integral'], ['a', 'fraction'], ['\\pi', '\\pi'],
        ]);
        expect(button('fraction').querySelector('sup')).not.toBeNull();
        expect(button('integral').getAttribute('data-sme-glyph')).toBe('∫');
        expect(button('·').getAttribute('aria-label')).toBeNull();
        button('fraction').click();
        field.typedText('1');
        expect(field.latex()).toBe('\\frac{1}{ }');
        field.latex('a');
        field.moveToRightEnd();
        button('·').click();
        button('\\pi').click();
        button('plus').click();
        expect(field.latex()).toBe('a\\cdot\\pi+');
        // The press does not take the focus from the field.
        expect(pointer(button('plus'), 'mousedown')).toBe(false);
    });

    test('without a field nothing happens, and an error of the field stays in the log', () => {
        window.M = {cfg: {developerdebug: true}};
        const said = jest.spyOn(window.console, 'log').mockImplementation(() => undefined);
        open('a', {target: () => null});
        button('plus').click();
        tap('matrix');
        choose(2, 2);
        expect(field.latex()).toBe('a');
        open('a', {target: null});
        button('plus').click();
        open('a', {target: {write: () => {
            throw new Error('no');
        }}});
        button('plus').click();
        expect(said.mock.calls.flat().join('\n')).toContain('Error: no');
        said.mockRestore();
    });

    test('a configuration without groups, and definitions without extras', () => {
        expect(Toolbar.build(field, null, {}).children().length).toBe(0);
        expect(Toolbar.build(field, 'text', {groups: GROUPS}).children().length).toBe(0);
        const $plain = Toolbar.build(field, {basic: 1}, {groups: GROUPS});
        expect($plain.find('button').length).toBe(5);
    });

    test('a typed symbol starts the template of its button, letters and digits never do', () => {
        open('');
        Toolbar.bindTypedStructures(field, $bar);
        Toolbar.bindTypedStructures(null, $bar);
        Toolbar.bindTypedStructures(field, null);
        const input = field.el().querySelector('textarea');
        const type = (data, inputType = 'insertText') => input.dispatchEvent(
            Object.assign(new Event('beforeinput', {bubbles: true, cancelable: true}), {data, inputType}));
        expect(type('∂')).toBe(true);
        expect(type('+')).toBe(true);
        expect(type('∫∫')).toBe(true);
        expect(type(null)).toBe(true);
        expect(type('∫', 'insertCompositionText')).toBe(true);
        button('integral').disabled = true;
        expect(type('∫')).toBe(true);
        expect(field.latex()).toBe('');
        button('integral').disabled = false;
        expect(type('∫')).toBe(false);
        expect(field.latex()).toContain('\\int');
    });
});

describe('the matrix chooser', () => {
    test('a tap chooses, the click after it is swallowed once', () => {
        open('');
        tap('matrix');
        expect(button('matrix').getAttribute('aria-expanded')).toBe('true');
        choose(2, 3);
        expect(popup()).toBeNull();
        expect(field.latex()).toBe('\\begin{bmatrix}&&\\\\&&\\end{bmatrix}');
        let clicks = 0;
        const other = document.getElementById('other');
        other.addEventListener('click', () => clicks++);
        other.click();
        other.click();
        expect(clicks).toBe(1);
        // A new press ends the moment as well.
        field.latex('');
        tap('matrix');
        choose(1, 2);
        pointer(other, 'pointerdown');
        other.click();
        expect(clicks).toBe(2);
    });

    test('a drag over the cells; outside the grid and after a cancel nothing is chosen', () => {
        open('');
        tap('matrix');
        const grid = document.querySelector('.sme-matrix-grid');
        let under = null;
        document.elementFromPoint = () => under;
        const captured = [];
        grid.setPointerCapture = (id) => {
            captured.push(id);
            throw new Error('not captured');
        };
        // Nothing pressed yet, and a press beside the cells.
        pointer(grid, 'pointermove', {pointerId: 4});
        pointer(grid, 'pointerup', {pointerId: 4});
        pointer(grid, 'pointerdown', {pointerId: 4});
        expect(popup()).not.toBeNull();
        under = cell(1, 1);
        pointer(grid, 'pointerdown', {pointerId: 4});
        expect(captured).toEqual([4]);
        under = cell(3, 2);
        pointer(grid, 'pointermove', {pointerId: 4});
        under = document.body;
        pointer(grid, 'pointermove', {pointerId: 4});
        pointer(grid, 'pointercancel', {pointerId: 4});
        expect(popup()).not.toBeNull();
        expect(field.latex()).toBe('');
        under = cell(1, 1);
        pointer(grid, 'pointerdown');
        under = cell(3, 2);
        pointer(grid, 'pointermove');
        under = null;
        pointer(grid, 'pointerup');
        expect(field.latex().split('\\\\').length).toBe(3);
    });

    test('the keyboard: arrows inside the limits, other keys nothing, Enter and Space choose', () => {
        open('', {max: 3});
        tap('matrix');
        const grid = cell(1, 1).parentNode;
        ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'x']
            .forEach((key) => press(grid, key));
        press(grid, 'Enter');
        expect(field.latex().split('\\\\').map((row) => row.split('&').length)).toEqual([2, 2, 2]);
        field.latex('');
        tap('matrix');
        press(cell(1, 1).parentNode, ' ');
        expect(field.latex()).toContain('bmatrix');
    });

    test('what closes it without a choice', () => {
        open('');
        tap('matrix');
        pointer(popup(), 'mousedown');
        pointer(button('matrix'), 'mousedown');
        press(document.body, 'a');
        expect(popup()).not.toBeNull();
        pointer(document.getElementById('other'), 'mousedown');
        expect(popup()).toBeNull();
        expect(button('matrix').getAttribute('aria-expanded')).toBe('false');
        tap('matrix');
        press(document.body, 'Escape');
        expect(popup()).toBeNull();
        expect(document.activeElement).toBe(button('matrix'));
        // Another chooser replaces the open one.
        tap('matrix');
        tap('vector');
        expect(document.querySelectorAll('.sme-structured-popup').length).toBe(1);
        expect(field.latex()).toBe('');
    });

    test('in a right-to-left page it opens at the right edge of its button', () => {
        open('');
        document.querySelector('.sme-toolbar').style.direction = 'rtl';
        const real = window.HTMLElement.prototype.getBoundingClientRect;
        Object.defineProperty(document.documentElement, 'clientWidth', {value: 800, configurable: true});
        window.HTMLElement.prototype.getBoundingClientRect = () => ({left: 100, right: 160, bottom: 20, top: 0});
        tap('matrix');
        expect(popup().style.left).toBe('160px');
        document.querySelector('.sme-toolbar').style.direction = 'ltr';
        tap('matrix');
        expect(popup().style.left).toBe('100px');
        window.HTMLElement.prototype.getBoundingClientRect = real;
        delete document.documentElement.clientWidth;
    });

    test('changing the matrix at the cursor: larger, smaller only after a question, the same size nothing', () => {
        open('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}');
        const inside = () => {
            field.focus();
            field.moveToLeftEnd();
            field.keystroke('Right');
        };
        const sizes = () => field.latex().split('\\\\').map((row) => row.split('&').length);
        inside();
        tap('matrix');
        choose(2, 2);
        expect(sizes()).toEqual([2, 2]);
        inside();
        tap('matrix');
        choose(3, 3);
        expect(sizes()).toEqual([3, 3, 3]);
        const asked = jest.spyOn(window, 'confirm').mockImplementation(() => false);
        inside();
        tap('matrix');
        choose(1, 1);
        expect(asked).toHaveBeenCalledWith('lose 3?');
        expect(sizes()).toEqual([3, 3, 3]);
        asked.mockImplementation(() => true);
        inside();
        tap('matrix');
        choose(1, 1);
        expect(sizes()).toEqual([1]);
        asked.mockRestore();
    });

    test('a matrix larger than the limit is left alone, the new one goes behind it', () => {
        open('\\begin{pmatrix}1&2&3\\\\4&5&6\\end{pmatrix}', {max: 2});
        field.focus();
        field.moveToLeftEnd();
        field.keystroke('Right');
        tap('matrix');
        expect(popup().querySelector('[role="note"]').textContent).toBe('too large');
        choose(1, 2);
        expect(field.latex()).toMatch(/^\\begin\{pmatrix\}1&2&3\\\\4&5&6\\end\{pmatrix\}\\begin\{bmatrix\}/);
    });

    test('the structure or the field is gone when the choice comes: said, and nothing inserted', () => {
        for (const size of [5, 1]) {
            open('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', {max: size});
            field.focus();
            field.moveToLeftEnd();
            field.keystroke('Right');
            tap('matrix');
            field.latex('x');
            choose(1, 1);
            expect(field.latex()).toBe('x');
            expect(note()).toBe('gone');
        }
        // The next confirmation takes the notice away.
        tap('matrix');
        choose(1, 1);
        expect(note()).toBe('');
    });

    test('a selection with a structure among other terms: inserted after it', () => {
        open('a+\\begin{pmatrix}1&2\\end{pmatrix}+b');
        field.focus();
        field.select();
        tap('matrix');
        choose(1, 1);
        expect(field.latex()).toMatch(/^a\+\\begin\{pmatrix\}1&2\\end\{pmatrix\}\+b\\begin/);
        // A selection without one is replaced by nothing either: the chooser inserts at the cursor.
        field.latex('a+b');
        field.select();
        tap('matrix');
        choose(1, 1);
        expect(field.latex()).toContain('bmatrix');
    });
});

describe('the vector chooser', () => {
    const pad = () => document.querySelector('.sme-vector-pad');

    test('a drag that is cancelled is no choice; one that ends beside the cells keeps the size shown', () => {
        open('');
        tap('vector');
        const captured = [];
        pad().setPointerCapture = (id) => {
            captured.push(id);
            throw new Error('not captured');
        };
        // Nothing pressed yet.
        pointer(pad(), 'pointermove', {pointerId: 2});
        pointer(pad(), 'pointerup', {pointerId: 2});
        pointer(pad(), 'pointercancel', {pointerId: 2});
        expect(popup()).not.toBeNull();
        pointer(pad(), 'pointerdown', {pointerId: 2});
        pointer(pad(), 'pointermove', {pointerId: 2, clientX: 60});
        pointer(pad(), 'pointercancel', {pointerId: 2});
        expect(captured).toEqual([2]);
        expect(field.latex()).toBe('');
        pointer(pad(), 'pointerdown');
        pointer(pad(), 'pointerup');
        expect(popup()).toBeNull();
        expect(field.latex()).toContain('pmatrix');
    });

    test('a vector at the cursor is opened as a vector, a matrix is not', () => {
        open('\\begin{pmatrix}1\\\\2\\\\3\\end{pmatrix}');
        field.focus();
        field.moveToLeftEnd();
        field.keystroke('Right');
        tap('vector');
        expect(popup()).not.toBeNull();
        press(document.body, 'Escape');
        open('\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}');
        field.focus();
        field.moveToLeftEnd();
        field.keystroke('Right');
        tap('vector');
        expect(popup()).not.toBeNull();
        press(document.body, 'Esc');
        expect(popup()).toBeNull();
    });
});
