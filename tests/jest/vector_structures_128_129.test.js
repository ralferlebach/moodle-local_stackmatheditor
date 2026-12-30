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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * #128 (vector chooser: one confirmation, preview, tap and drag) and #129 (an existing vector or
 * matrix is recognised, resized and transposed without loss) on the real modules: the popup,
 * the toolbar and the vendored MathQuill fork with its structure API. No replica of the toolbar's
 * logic; what the student types goes through MathQuill's own keyboard handling.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

'use strict';

const fs = require('fs');
const path = require('path');
const $ = require('jquery');
const {loadAmd, loadDefinitions} = require('./amd_loader');

window.jQuery = $;
// eslint-disable-next-line no-new-func
new Function('window', 'document', 'jQuery',
    fs.readFileSync(path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js'), 'utf8')
).call(window, window, document, $);

const CONTRACT = {min: 2, max: 20, 'default': 5};
const STRINGS = {
    matrixTitle: 'Matrix', vectorTitle: 'Vector', size: '{a} × {b} matrix', dimension: 'Dimension',
    orientation: 'Orientation', rowVector: 'Row vector', columnVector: 'Column vector',
    vectorSize: '{a}-dimensional {b}',
};
const LANG = {
    // eslint-disable-next-line camelcase
    resize_confirm: 'This removes {a} filled cells. Continue?',
    // eslint-disable-next-line camelcase
    structure_too_large: 'Larger than the chooser offers: a new structure goes to the right.',
    // eslint-disable-next-line camelcase
    structure_target_gone: 'The place this chooser was opened on is gone: nothing was changed.',
};

let Model;
let Popup;
let Toolbar;
let tex2max;
let owner;

beforeEach(() => {
    jest.resetModules();
    Model = loadAmd('structured_input');
    Popup = loadAmd('structured_popup', {'local_stackmatheditor/structured_input': Model});
    Toolbar = loadAmd('toolbar', {
        'jquery': $,
        'local_stackmatheditor/structured_input': Model,
        'local_stackmatheditor/structured_popup': Popup,
    });
    tex2max = loadAmd('tex2max');
    Model.setLimits(CONTRACT);
    Popup.setStrings(STRINGS);
    document.body.innerHTML = '';
    owner = document.createElement('button');
    document.body.appendChild(owner);
    window.confirm = jest.fn(() => true);
});

/**
 * Press a key on an element.
 *
 * @param {HTMLElement} el Element.
 * @param {string} name Key.
 */
function key(el, name) {
    el.dispatchEvent(new window.KeyboardEvent('keydown', {key: name, bubbles: true}));
}

/**
 * A pointer event with coordinates (jsdom has no PointerEvent).
 *
 * @param {HTMLElement} target Element.
 * @param {string} type Event type.
 * @param {number} x Client x.
 * @param {number} y Client y.
 */
function pointer(target, type, x, y) {
    const event = new window.MouseEvent(type, {bubbles: true, clientX: x, clientY: y});
    Object.defineProperty(event, 'pointerId', {value: 1});
    target.dispatchEvent(event);
}

/**
 * Give the pad cells a layout: jsdom has none. Cells of 20 px with a gap of 4 px along the axis
 * the pad currently shows.
 *
 * @param {number} step Pixels from one cell to the next.
 */
function layoutPad(step) {
    const pad = document.querySelector('.sme-vector-pad');
    pad.querySelectorAll('.sme-vector-pad-cell').forEach((cell, i) => {
        cell.getBoundingClientRect = () => {
            const row = pad.classList.contains('sme-vector-pad-row');
            const left = row ? i * step : 0;
            const top = row ? 0 : i * step;
            return {left, top, width: 20, height: 20, right: left + 20, bottom: top + 20};
        };
    });
}

/**
 * A MathQuill field as the editor makes it.
 *
 * @param {string} [latex] Starting content.
 * @returns {Object} MathQuill field.
 */
function makeField(latex) {
    const span = document.createElement('span');
    document.body.appendChild(span);
    const field = window.MathQuill.getInterface(2).MathField(span);
    if (latex) {
        field.latex(latex);
    }
    field.focus();
    return field;
}

/**
 * The toolbar with the vector and the matrix button for one field.
 *
 * @param {Object} field MathQuill field (or getter result).
 * @param {number} [max] Slot limit.
 * @param {Function} [target] Getter instead of the field.
 * @returns {{vector: jQuery, matrix: jQuery}} The two buttons.
 */
function toolbarFor(field, max = 5, target = null) {
    const defs = Object.assign(loadDefinitions(), {
        structuredDimension: CONTRACT,
        popupStrings: STRINGS,
        strings: LANG,
        elementGroups: {
            // eslint-disable-next-line camelcase
            matrix_operators: {elements: [
                {display: 'V', popup: 'vector', tooltip: 'Vector'},
                {display: 'M', popup: 'matrix', tooltip: 'Matrix'},
            ]},
        },
    });
    // eslint-disable-next-line camelcase
    const $bar = Toolbar.build(target || (() => field), {matrix_operators: true}, defs, max);
    document.body.appendChild($bar[0]);
    const buttons = $bar.find('button');
    return {vector: buttons.eq(0), matrix: buttons.eq(1)};
}

/**
 * Press a button as a finger or the mouse does: the pointer first. It ends the moment in which a
 * chooser swallows the click that follows its confirmation.
 *
 * @param {jQuery} $button Button.
 */
function press($button) {
    $button[0].dispatchEvent(new window.Event('pointerdown', {bubbles: true}));
    $button[0].click();
}

/**
 * Type into the field the way a keyboard does.
 *
 * @param {Object} field MathQuill field.
 * @param {...string} parts Text, or a key name in braces such as "{Right}".
 */
function type(field, ...parts) {
    parts.forEach((part) => {
        const m = part.match(/^\{(.+)\}$/);
        if (m) {
            field.keystroke(m[1]);
        } else {
            field.typedText(part);
        }
    });
}

/**
 * The dimension button for n.
 *
 * @param {number} n Dimension.
 * @returns {HTMLElement} Button.
 */
function dimensionButton(n) {
    return document.querySelector('.sme-vector-dimension[data-dimension="' + n + '"]');
}

/**
 * The orientation button.
 *
 * @param {string} o "row" or "column".
 * @returns {HTMLElement} Button.
 */
function orientationButton(o) {
    return document.querySelector('.sme-vector-orientation[data-orientation="' + o + '"]');
}

/**
 * Count the vectors/matrices in a LaTeX string.
 *
 * @param {string} latex LaTeX.
 * @returns {number} Number of \begin.
 */
function structures(latex) {
    return (latex.match(/\\begin\{/g) || []).length;
}

describe('#128: the vector chooser on the real popup', () => {
    test('n = 3 is preselected; one click on it confirms, exactly one callback', () => {
        const chosen = [];
        Popup.openVectorChooser(owner, (m) => chosen.push(m), null, 5);
        expect(dimensionButton(3).getAttribute('aria-pressed')).toBe('true');
        expect(document.querySelectorAll('.sme-vector-pad-cell.sme-selected')).toHaveLength(3);

        const three = dimensionButton(3);
        three.click();
        // A second click on the same button (the click that follows a release, a double tap)
        // is no second choice.
        three.click();
        key(three, 'Enter');
        expect(chosen).toHaveLength(1);
        expect(chosen[0].orientation).toBe('column');
        expect(chosen[0].elements).toHaveLength(3);
        expect(Popup.isOpen()).toBe(false);
    });

    test('row and column: the orientation repaints pad, highlight, label and ARIA, inserts nothing', () => {
        const chosen = [];
        Popup.openVectorChooser(owner, (m) => chosen.push(m), null, 5);
        const pad = document.querySelector('.sme-vector-pad');
        expect(pad.classList.contains('sme-vector-pad-column')).toBe(true);

        orientationButton('row').click();
        expect(chosen).toEqual([]);
        expect(pad.classList.contains('sme-vector-pad-row')).toBe(true);
        expect(pad.classList.contains('sme-vector-pad-column')).toBe(false);
        expect(orientationButton('row').getAttribute('aria-pressed')).toBe('true');
        expect(orientationButton('column').getAttribute('aria-pressed')).toBe('false');
        expect(document.querySelector('.sme-structured-popup-label').textContent).toBe('3-dimensional Row vector');

        orientationButton('column').click();
        expect(pad.classList.contains('sme-vector-pad-column')).toBe(true);
        expect(document.querySelector('.sme-structured-popup-label').textContent).toBe('3-dimensional Column vector');
        expect(chosen).toEqual([]);

        orientationButton('row').click();
        dimensionButton(4).click();
        expect(chosen).toHaveLength(1);
        expect(chosen[0].orientation).toBe('row');
        expect(chosen[0].elements).toHaveLength(4);
    });

    test('the keyboard: Enter on a dimension button chooses that dimension, on an orientation only previews', () => {
        const chosen = [];
        const popup = Popup.openVectorChooser(owner, (m) => chosen.push(m), null, 5);
        expect(document.activeElement).toBe(dimensionButton(2));

        orientationButton('row').focus();
        key(orientationButton('row'), 'Enter');
        expect(chosen).toEqual([]);
        expect(orientationButton('row').getAttribute('aria-pressed')).toBe('true');

        dimensionButton(4).focus();
        key(dimensionButton(4), 'Enter');
        expect(chosen).toHaveLength(1);
        expect(chosen[0].orientation).toBe('row');
        expect(chosen[0].elements).toHaveLength(4);
        expect(popup.isConnected).toBe(false);
    });

    test('Enter outside the buttons confirms what is shown', () => {
        const chosen = [];
        const popup = Popup.openVectorChooser(owner, (m) => chosen.push(m), null, 5);
        key(popup, 'Enter');
        expect(chosen).toHaveLength(1);
        expect(chosen[0].elements).toHaveLength(3);
    });

    test('a tap without a drag takes the tapped cell, never one cell', () => {
        const chosen = [];
        Popup.openVectorChooser(owner, (m) => chosen.push(m), null, 5);
        layoutPad(24);
        const cells = document.querySelectorAll('.sme-vector-pad-cell');
        pointer(cells[3], 'pointerdown', 5, 80);
        pointer(cells[3], 'pointerup', 6, 81);
        expect(chosen).toHaveLength(1);
        expect(chosen[0].orientation).toBe('column');
        expect(chosen[0].elements).toHaveLength(4);
    });

    test('the click that follows a tap does not reach what lies under the closed popup', () => {
        const chosen = [];
        const under = document.createElement('button');
        const clicked = jest.fn();
        under.addEventListener('click', clicked);
        document.body.appendChild(under);
        Popup.openVectorChooser(owner, (m) => chosen.push(m), null, 5);
        layoutPad(24);
        const cell = document.querySelectorAll('.sme-vector-pad-cell')[2];
        pointer(cell, 'pointerdown', 5, 58);
        pointer(cell, 'pointerup', 5, 58);
        expect(chosen).toHaveLength(1);
        // The browser's click of the same tap lands on the element now at that point.
        under.dispatchEvent(new window.MouseEvent('click', {bubbles: true, cancelable: true}));
        expect(clicked).not.toHaveBeenCalled();
        // A new press is a new action.
        pointer(under, 'pointerdown', 5, 58);
        under.dispatchEvent(new window.MouseEvent('click', {bubbles: true, cancelable: true}));
        expect(clicked).toHaveBeenCalledTimes(1);
    });

    test('a tap on the first cell gives the smallest vector, 2', () => {
        const chosen = [];
        Popup.openVectorChooser(owner, (m) => chosen.push(m), null, 5);
        layoutPad(24);
        const cells = document.querySelectorAll('.sme-vector-pad-cell');
        pointer(cells[0], 'pointerdown', 5, 5);
        pointer(cells[0], 'pointerup', 5, 5);
        expect(chosen[0].elements).toHaveLength(2);
    });

    test.each([
        ['column', 0, 3 * 24 + 2, 4],
        ['row', 2 * 24 + 2, 0, 3],
    ])('a drag along the %s axis counts the real cell step (cell + gap)', (axis, dx, dy, n) => {
        const chosen = [];
        Popup.openVectorChooser(owner, (m) => chosen.push(m), null, 5);
        layoutPad(24);
        const cells = document.querySelectorAll('.sme-vector-pad-cell');
        pointer(cells[0], 'pointerdown', 10, 10);
        pointer(cells[0], 'pointermove', 10 + dx, 10 + dy);
        expect(document.querySelector('.sme-vector-pad').classList.contains('sme-vector-pad-' + axis)).toBe(true);
        pointer(cells[0], 'pointerup', 10 + dx, 10 + dy);
        expect(chosen).toHaveLength(1);
        expect(chosen[0].orientation).toBe(axis);
        expect(chosen[0].elements).toHaveLength(n);
    });

    test('a drag continues from the cell it started on', () => {
        const chosen = [];
        Popup.openVectorChooser(owner, (m) => chosen.push(m), null, 6);
        layoutPad(24);
        const cells = document.querySelectorAll('.sme-vector-pad-cell');
        pointer(cells[2], 'pointerdown', 10, 58);
        pointer(cells[2], 'pointermove', 10, 58 + 48 + 2);
        pointer(cells[2], 'pointerup', 10, 58 + 48 + 2);
        expect(chosen[0].elements).toHaveLength(5);
    });

    test('the drag stops at the limit', () => {
        const chosen = [];
        Popup.openVectorChooser(owner, (m) => chosen.push(m), null, 4);
        layoutPad(24);
        const cells = document.querySelectorAll('.sme-vector-pad-cell');
        expect(cells).toHaveLength(4);
        expect(document.querySelectorAll('.sme-vector-dimension')).toHaveLength(3);
        pointer(cells[0], 'pointerdown', 10, 10);
        pointer(cells[0], 'pointermove', 10, 900);
        pointer(cells[0], 'pointerup', 10, 900);
        expect(chosen[0].elements).toHaveLength(4);
    });

    test('a cancelled gesture restores the previous choice and chooses nothing', () => {
        const chosen = [];
        Popup.openVectorChooser(owner, (m) => chosen.push(m), null, 5);
        layoutPad(24);
        const pad = document.querySelector('.sme-vector-pad');
        const cells = document.querySelectorAll('.sme-vector-pad-cell');
        pointer(cells[0], 'pointerdown', 10, 10);
        pointer(cells[0], 'pointermove', 80, 10);
        expect(pad.classList.contains('sme-vector-pad-row')).toBe(true);
        pad.dispatchEvent(new window.Event('pointercancel', {bubbles: true}));
        expect(chosen).toEqual([]);
        expect(pad.classList.contains('sme-vector-pad-column')).toBe(true);
        expect(dimensionButton(3).getAttribute('aria-pressed')).toBe('true');
        expect(Popup.isOpen()).toBe(true);
    });

    test('Escape closes without a choice', () => {
        const chosen = [];
        Popup.openVectorChooser(owner, (m) => chosen.push(m), null, 5);
        key(document, 'Escape');
        expect(chosen).toEqual([]);
        expect(Popup.isOpen()).toBe(false);
    });
});

describe('#128: inserting vectors through the real toolbar into MathQuill', () => {
    test('3 x 1: three editable cells, the cursor in the first; typed values reach Maxima', () => {
        const field = makeField();
        const bar = toolbarFor(field);
        press(bar.vector);
        dimensionButton(3).click();

        expect(field.matrixAtCursor()).toEqual(expect.objectContaining({rows: 3, columns: 1}));
        // Incomplete: the converter keeps its guard, nothing is filled with zeros.
        const draft = tex2max.analyse(field.latex());
        expect(draft.problems).toContain('matrix_cell_empty');
        expect(draft.maxima).toBe('');
        type(field, '1', '{Down}', '2', '{Down}', '3');
        expect(field.matrixAtCursor().cells).toEqual([['1'], ['2'], ['3']]);
        expect(tex2max.convert(field.latex())).toBe('matrix([1],[2],[3])');
    });

    test('1 x 3 through orientation then dimension', () => {
        const field = makeField();
        const bar = toolbarFor(field);
        press(bar.vector);
        orientationButton('row').click();
        dimensionButton(3).click();
        type(field, '1', '{Right}', '2', '{Right}', '3');
        expect(tex2max.convert(field.latex())).toBe('matrix([1,2,3])');
    });

    test('a second vector of the same size after leaving the first: each request inserts', () => {
        const field = makeField();
        const bar = toolbarFor(field);
        press(bar.vector);
        dimensionButton(3).click();
        type(field, '1', '{Down}', '2', '{Down}', '3');
        // Out of the vector, an operator, and the same chooser again.
        type(field, '{Right}', '+');
        expect(field.matrixAtCursor()).toBeNull();
        press(bar.vector);
        expect(dimensionButton(3).getAttribute('aria-pressed')).toBe('true');
        dimensionButton(3).click();
        type(field, '4', '{Down}', '5', '{Down}', '6');
        expect(structures(field.latex())).toBe(2);
        expect(tex2max.convert(field.latex())).toBe('matrix([1],[2],[3])+matrix([4],[5],[6])');

        // And a third one.
        type(field, '{Right}', '-');
        press(bar.vector);
        dimensionButton(3).click();
        expect(structures(field.latex())).toBe(3);
    });
});

describe('#129: recognising an existing structure', () => {
    test('the cursor in any cell: the chooser shows its size and orientation', () => {
        const field = makeField('\\begin{pmatrix}a\\\\b\\\\c\\end{pmatrix}');
        type(field, '{Left}', '{Up}');
        expect(Toolbar.structureAtCursor(field)).toEqual(expect.objectContaining({
            isVector: true, orientation: 'column', dimension: 3, cells: ['a', 'b', 'c'],
        }));
        const bar = toolbarFor(field);
        press(bar.vector);
        expect(dimensionButton(3).getAttribute('aria-pressed')).toBe('true');
        expect(orientationButton('column').getAttribute('aria-pressed')).toBe('true');
    });

    test('the whole object selected is recognised too', () => {
        const field = makeField('x+\\begin{pmatrix}a&b&c\\end{pmatrix}');
        type(field, '{Shift-Left}');
        expect(Toolbar.structureAtCursor(field)).toEqual(expect.objectContaining({
            isVector: true, orientation: 'row', dimension: 3,
        }));
    });

    test('a structure inside a fraction is found from its cell', () => {
        const field = makeField('\\frac{1}{2}\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}');
        type(field, '{Left}');
        expect(Toolbar.structureAtCursor(field)).toEqual(expect.objectContaining({rows: 2, columns: 2}));
    });

    test('no structure, and a selection of several things: no target, no guessing', () => {
        const field = makeField('x+y');
        expect(Toolbar.structureAtCursor(field)).toBeNull();

        const two = makeField('\\begin{pmatrix}1\\\\2\\end{pmatrix}+\\begin{pmatrix}3\\\\4\\end{pmatrix}');
        type(two, '{Shift-Left}', '{Shift-Left}', '{Shift-Left}');
        expect(Toolbar.structureAtCursor(two)).toBeNull();
        const before = two.latex();
        const bar = toolbarFor(two);
        press(bar.vector);
        dimensionButton(2).click();
        // Neither vector changed, the selection was not replaced: a new one follows it.
        expect(two.latex().startsWith(before)).toBe(true);
        expect(structures(two.latex())).toBe(3);
    });

    test('a 1 x 1 matrix is a matrix, not a vector', () => {
        const field = makeField('\\begin{bmatrix}7\\end{bmatrix}');
        type(field, '{Left}');
        expect(Toolbar.structureAtCursor(field)).toEqual(expect.objectContaining({isVector: false, rows: 1, columns: 1}));
    });
});

describe('#129: changing an existing vector', () => {
    /**
     * A field with the column vector (-1, 1/2, x_1) and the cursor in its middle cell.
     *
     * @returns {Object} Field.
     */
    function columnField() {
        const field = makeField('y+\\begin{pmatrix}-1\\\\\\frac{1}{2}\\\\x_1\\end{pmatrix}+z');
        type(field, '{Left}', '{Left}', '{Left}', '{Up}');
        expect(field.matrixAtCursor()).not.toBeNull();
        return field;
    }

    test('unchanged confirmation is a no-op: no second vector, no edit event', () => {
        const field = columnField();
        const before = field.latex();
        const edits = jest.fn();
        field.__controller.handle = ((orig) => function(name, ...rest) {
            if (name === 'edit') {
                edits();
            }
            return orig.call(this, name, ...rest);
        })(field.__controller.handle);
        const bar = toolbarFor(field);
        press(bar.vector);
        dimensionButton(3).click();
        expect(field.latex()).toBe(before);
        expect(edits).not.toHaveBeenCalled();
    });

    test('column -> row keeps every component in order, back again restores the original', () => {
        const field = columnField();
        const before = field.latex();
        const bar = toolbarFor(field);
        press(bar.vector);
        orientationButton('row').click();
        expect(field.latex()).toBe(before);
        dimensionButton(3).click();
        expect(window.confirm).not.toHaveBeenCalled();
        expect(field.latex()).toBe('y+\\begin{pmatrix}-1&\\frac{1}{2}&x_{1}\\end{pmatrix}+z');
        expect(Toolbar.structureAtCursor(field)).toEqual(expect.objectContaining({orientation: 'row'}));

        press(bar.vector);
        expect(orientationButton('row').getAttribute('aria-pressed')).toBe('true');
        orientationButton('column').click();
        dimensionButton(3).click();
        expect(field.latex()).toBe(before);
    });

    test('row -> column with an empty component keeps the empty place', () => {
        const field = makeField('\\begin{bmatrix}a&&c\\end{bmatrix}');
        type(field, '{Left}');
        const bar = toolbarFor(field);
        press(bar.vector);
        orientationButton('column').click();
        dimensionButton(3).click();
        expect(field.matrixAtCursor().cells).toEqual([['a'], [''], ['c']]);
        expect(field.latex()).toContain('\\begin{bmatrix}');
    });

    test('grow 3 -> 5 adds two empty components at the end', () => {
        const field = columnField();
        const bar = toolbarFor(field);
        press(bar.vector);
        dimensionButton(5).click();
        expect(window.confirm).not.toHaveBeenCalled();
        expect(field.matrixAtCursor().cells.map((r) => r[0])).toEqual(['-1', '\\frac{1}{2}', 'x_{1}', '', '']);
    });

    test('shrink 3 -> 2 asks, cancel keeps everything, confirm removes only the last', () => {
        const field = columnField();
        const before = field.latex();
        const bar = toolbarFor(field);
        window.confirm = jest.fn(() => false);
        press(bar.vector);
        dimensionButton(2).click();
        expect(window.confirm).toHaveBeenCalledWith('This removes 1 filled cells. Continue?');
        expect(field.latex()).toBe(before);

        window.confirm = jest.fn(() => true);
        press(bar.vector);
        dimensionButton(2).click();
        expect(field.latex()).toBe('y+\\begin{pmatrix}-1\\\\\\frac{1}{2}\\end{pmatrix}+z');
    });

    test('transpose and shrink in one step: only the component that really goes counts', () => {
        const field = columnField();
        const bar = toolbarFor(field);
        press(bar.vector);
        orientationButton('row').click();
        dimensionButton(2).click();
        expect(window.confirm).toHaveBeenCalledWith('This removes 1 filled cells. Continue?');
        expect(field.latex()).toBe('y+\\begin{pmatrix}-1&\\frac{1}{2}\\end{pmatrix}+z');
    });

    test('transpose and grow in one step', () => {
        const field = columnField();
        const bar = toolbarFor(field);
        press(bar.vector);
        orientationButton('row').click();
        dimensionButton(4).click();
        expect(window.confirm).not.toHaveBeenCalled();
        expect(field.matrixAtCursor().cells).toEqual([['-1', '\\frac{1}{2}', 'x_{1}', '']]);
    });

    test('transpose with a declined loss changes nothing', () => {
        const field = columnField();
        const before = field.latex();
        window.confirm = jest.fn(() => false);
        const bar = toolbarFor(field);
        press(bar.vector);
        orientationButton('row').click();
        dimensionButton(2).click();
        expect(field.latex()).toBe(before);
    });

    test('two vectors in one expression: only the target changes', () => {
        const field = makeField('\\begin{pmatrix}1\\\\2\\end{pmatrix}+\\begin{pmatrix}3\\\\4\\end{pmatrix}');
        type(field, '{Left}');
        const bar = toolbarFor(field);
        press(bar.vector);
        orientationButton('row').click();
        dimensionButton(2).click();
        expect(field.latex()).toBe('\\begin{pmatrix}1\\\\2\\end{pmatrix}+\\begin{pmatrix}3&4\\end{pmatrix}');
    });

    test('a target that is gone when the chooser confirms: nothing is changed or inserted', () => {
        const field = columnField();
        const bar = toolbarFor(field);
        press(bar.vector);
        field.latex('q');
        dimensionButton(5).click();
        expect(field.latex()).toBe('q');
    });

    test('a field replaced while the chooser is open: nothing is changed', () => {
        const first = columnField();
        let current = first;
        const bar = toolbarFor(first, 5, () => current);
        press(bar.vector);
        current = makeField('w');
        const before = first.latex();
        dimensionButton(5).click();
        expect(first.latex()).toBe(before);
        expect(current.latex()).toBe('w');
    });

    test('a vector larger than the limit is not cut down: a new one goes to its right, with a note', () => {
        const field = makeField('\\begin{pmatrix}1\\\\2\\\\3\\\\4\\\\5\\\\6\\end{pmatrix}');
        type(field, '{Left}');
        const before = field.latex();
        const bar = toolbarFor(field, 4);
        press(bar.vector);
        const note = document.querySelector('.sme-structured-popup-note');
        expect(note.textContent).toBe(LANG.structure_too_large);
        expect(document.querySelector('.sme-vector-popup').getAttribute('aria-describedby')).toBe(note.id);
        dimensionButton(2).click();
        expect(field.latex().startsWith(before)).toBe(true);
        expect(structures(field.latex())).toBe(2);
    });
});

describe('#129: changing an existing matrix', () => {
    /**
     * Open the matrix chooser and tap rows x columns.
     *
     * @param {Object} bar Toolbar buttons.
     * @param {number} rows Rows.
     * @param {number} columns Columns.
     */
    function chooseMatrix(bar, rows, columns) {
        press(bar.matrix);
        const cell = document.querySelector(
            '.sme-matrix-grid-cell[data-row="' + rows + '"][data-column="' + columns + '"]'
        );
        // A tap on the cell: jsdom has no layout, the event target decides (as for a real tap).
        pointer(cell, 'pointerdown', 5, 5);
        pointer(cell, 'pointerup', 5, 5);
    }

    test('2 x 3 -> 3 x 4 -> 2 x 2: the top left part stays, new cells are empty, a loss is asked', () => {
        const field = makeField('\\begin{bmatrix}1&2&3\\\\4&5&6\\end{bmatrix}');
        type(field, '{Left}');
        const bar = toolbarFor(field);
        press(bar.matrix);
        expect(document.querySelector('.sme-structured-popup-label').textContent).toBe('2 × 3 matrix');
        Popup.close();

        chooseMatrix(bar, 3, 4);
        expect(field.matrixAtCursor().cells).toEqual([
            ['1', '2', '3', ''], ['4', '5', '6', ''], ['', '', '', ''],
        ]);
        expect(window.confirm).not.toHaveBeenCalled();

        window.confirm = jest.fn(() => false);
        chooseMatrix(bar, 2, 2);
        expect(window.confirm).toHaveBeenCalledWith('This removes 2 filled cells. Continue?');
        expect(field.matrixAtCursor()).toEqual(expect.objectContaining({rows: 3, columns: 4}));

        window.confirm = jest.fn(() => true);
        chooseMatrix(bar, 2, 2);
        expect(field.latex()).toBe('\\begin{bmatrix}1&2\\\\4&5\\end{bmatrix}');
        expect(tex2max.convert(field.latex())).toBe('matrix([1,2],[4,5])');
    });

    test('a matrix inside a formula keeps its surroundings', () => {
        const field = makeField('2\\cdot\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}-I');
        type(field, '{Left}', '{Left}', '{Left}');
        const bar = toolbarFor(field);
        chooseMatrix(bar, 2, 3);
        expect(field.latex()).toBe('2\\cdot\\begin{bmatrix}a&b&\\\\c&d&\\end{bmatrix}-I');
    });
});

describe('#129 AK02/AK07: a chooser whose place is gone changes nothing', () => {
    /**
     * Count the edit events of a field (the editor writes its hidden input on them).
     *
     * @param {Object} field MathQuill field.
     * @returns {Function} jest mock called once per edit event.
     */
    function editsOf(field) {
        const edits = jest.fn();
        field.__controller.handle = ((orig) => function(name, ...rest) {
            if (name === 'edit') {
                edits();
            }
            return orig.call(this, name, ...rest);
        })(field.__controller.handle);
        return edits;
    }

    /**
     * The notice next to the toolbar, or null.
     *
     * @returns {?HTMLElement} The status element when it shows text.
     */
    function notice() {
        const status = document.querySelector('.sme-structure-status');
        return status && !status.hidden ? status : null;
    }

    const LARGE = '\\begin{pmatrix}1\\\\2\\\\3\\\\4\\\\5\\\\6\\end{pmatrix}';
    const TWO = '\\begin{pmatrix}1\\\\2\\end{pmatrix}+\\begin{pmatrix}3\\\\4\\end{pmatrix}';

    test('over the limit, the structure deleted before the confirmation: nothing inserted, no edit, a notice', () => {
        const field = makeField(LARGE);
        type(field, '{Left}');
        const bar = toolbarFor(field, 4);
        press(bar.vector);
        field.latex('k+1');
        const edits = editsOf(field);
        dimensionButton(2).click();
        expect(field.latex()).toBe('k+1');
        expect(edits).not.toHaveBeenCalled();
        expect(notice().textContent).toBe(LANG.structure_target_gone);
        expect(notice().getAttribute('role')).toBe('status');
    });

    test('over the limit, the field replaced while the chooser is open: neither field changes', () => {
        const first = makeField(LARGE);
        type(first, '{Left}');
        let current = first;
        const bar = toolbarFor(first, 4, () => current);
        press(bar.vector);
        const before = first.latex();
        current = makeField('w');
        const edits = editsOf(current);
        dimensionButton(2).click();
        expect(first.latex()).toBe(before);
        expect(current.latex()).toBe('w');
        expect(edits).not.toHaveBeenCalled();
        expect(notice()).not.toBeNull();
    });

    test('an ambiguous selection whose structures are gone: nothing inserted, no edit', () => {
        const field = makeField(TWO);
        type(field, '{Shift-Left}', '{Shift-Left}', '{Shift-Left}');
        const bar = toolbarFor(field);
        press(bar.vector);
        field.latex('a');
        const edits = editsOf(field);
        dimensionButton(3).click();
        expect(field.latex()).toBe('a');
        expect(edits).not.toHaveBeenCalled();
        expect(notice()).not.toBeNull();
    });

    test('an ambiguous selection and another field active at the confirmation: neither field changes', () => {
        const field = makeField(TWO);
        type(field, '{Shift-Left}', '{Shift-Left}', '{Shift-Left}');
        let current = field;
        const bar = toolbarFor(field, 5, () => current);
        press(bar.matrix);
        const before = field.latex();
        current = makeField('v');
        const cell = document.querySelector('.sme-matrix-grid-cell[data-row="2"][data-column="2"]');
        pointer(cell, 'pointerdown', 5, 5);
        pointer(cell, 'pointerup', 5, 5);
        expect(field.latex()).toBe(before);
        expect(current.latex()).toBe('v');
    });

    test('Escape and a cancelled gesture: nothing changes, no notice', () => {
        const field = makeField(LARGE);
        type(field, '{Left}');
        const before = field.latex();
        const bar = toolbarFor(field, 4);
        press(bar.vector);
        key(document.querySelector('.sme-vector-popup'), 'Escape');
        expect(field.latex()).toBe(before);
        expect(notice()).toBeNull();
    });

    test('a valid place: the new structure goes right of it, and a notice from before is cleared', () => {
        const field = makeField(LARGE);
        type(field, '{Left}');
        const bar = toolbarFor(field, 4);
        press(bar.vector);
        field.latex('k');
        dimensionButton(2).click();
        expect(notice()).not.toBeNull();

        // The student opens the chooser again: the cursor is the place now, a deliberate new insert.
        field.latex(LARGE);
        type(field, '{Left}');
        const before = field.latex();
        press(bar.vector);
        dimensionButton(2).click();
        expect(field.latex().startsWith(before)).toBe(true);
        expect(structures(field.latex())).toBe(2);
        expect(notice()).toBeNull();
    });

    test('the same for an edit whose structure is gone: a notice, nothing inserted', () => {
        const field = makeField('\\begin{pmatrix}a\\\\b\\end{pmatrix}');
        type(field, '{Left}', '{Up}');
        const bar = toolbarFor(field);
        press(bar.vector);
        field.latex('c');
        dimensionButton(4).click();
        expect(field.latex()).toBe('c');
        expect(notice().textContent).toBe(LANG.structure_target_gone);
    });
});

describe('#129: the matrix grid keeps its starting size until the pointer really moves', () => {
    test('a mouse report without movement does not undo the start or a keyboard choice', () => {
        const chosen = [];
        Popup.openMatrixGrid(owner, (m) => chosen.push(m), {rows: 2, columns: 3}, 5);
        const label = document.querySelector('.sme-structured-popup-label');
        expect(label.textContent).toBe('2 × 3 matrix');
        const at = (r, c) => document.querySelector(`.sme-matrix-grid-cell[data-row="${r}"][data-column="${c}"]`);
        const move = (cell, x, y) => cell.dispatchEvent(new window.MouseEvent('mousemove', {bubbles: true, clientX: x, clientY: y}));
        // The cell under the pointer that opened the grid reports itself: no change.
        move(at(1, 1), 10, 10);
        expect(label.textContent).toBe('2 × 3 matrix');
        key(document.querySelector('.sme-matrix-grid'), 'ArrowDown');
        expect(label.textContent).toBe('3 × 3 matrix');
        move(at(1, 1), 10, 10);
        expect(label.textContent).toBe('3 × 3 matrix');
        // A real movement chooses by hover.
        move(at(1, 2), 30, 10);
        expect(label.textContent).toBe('1 × 2 matrix');
    });
});
