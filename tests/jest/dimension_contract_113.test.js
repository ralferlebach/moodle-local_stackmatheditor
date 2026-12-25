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
 * #113: the matrix and vector choosers follow the server's dimension contract (2 - 20, default 5).
 *
 * The client used to stop at 10: a quiz configured for 15 or 20 got a 10 x 10 grid. These cases
 * run the issue's values 2, 5, 10, 11, 15, 20, 21 and invalid ones through the grid, the vector
 * chooser, the keyboard, the pointer, the model and the serialiser, check that a structure larger
 * than the limit is not cut down by the chooser, and that points keep their own limit.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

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

let Model;
let Popup;
let Serializer;
let owner;

beforeEach(() => {
    // One model instance shared by popup and test, as RequireJS shares it on a page.
    Model = loadAmd('structured_input');
    Popup = loadAmd('structured_popup', {'local_stackmatheditor/structured_input': Model});
    Serializer = loadAmd('structured_serializer', {'local_stackmatheditor/structured_input': Model});
    Model.setLimits(CONTRACT);
    Popup.setStrings(STRINGS);
    document.body.innerHTML = '';
    owner = document.createElement('button');
    document.body.appendChild(owner);
});

/**
 * Press a key on an element.
 *
 * @param {HTMLElement} el Element.
 * @param {string} name Key.
 * @param {number} [times] How often.
 */
function key(el, name, times = 1) {
    for (let i = 0; i < times; i++) {
        el.dispatchEvent(new window.KeyboardEvent('keydown', {key: name, bubbles: true}));
    }
}

describe('#113: the contract', () => {
    test('the server export is what the client uses; the start values are the same numbers', () => {
        const fresh = loadAmd('structured_input');
        expect(fresh.getLimits()).toEqual({min: 2, max: 20, fallback: 5});
        expect(Model.setLimits({min: 2, max: 20, 'default': 5})).toBe(true);
        expect(Model.getLimits()).toEqual({min: 2, max: 20, fallback: 5});
    });

    test.each([
        [null], [{}], [{min: 'a', max: 20}], [{min: 5, max: 2}], [{min: 0, max: 20}], [{min: 2, max: 1000}],
        [{min: 2.5, max: 20}],
    ])('an unusable contract %j is ignored, not half applied', (contract) => {
        expect(Model.setLimits(contract)).toBe(false);
        expect(Model.getLimits()).toEqual({min: 2, max: 20, fallback: 5});
    });

    test.each([[2, 2], [5, 5], [10, 10], [11, 11], [15, 15], [20, 20], [21, 20], [1, 5], [0, 5], ['x', 5],
        [null, 5], [-3, 5], ['15', 15]])('clampDimension(%j) = %d', (input, expected) => {
        expect(Model.clampDimension(input)).toBe(expected);
    });

    test('the model accepts 20 and refuses 21', () => {
        expect(Model.dimensions(Model.createMatrix(20, 20))).toEqual({rows: 20, columns: 20});
        expect(Model.createVector(20, 'column').elements).toHaveLength(20);
        expect(() => Model.createMatrix(21, 1)).toThrow();
        expect(() => Model.createVector(21, 'row')).toThrow();
    });

    test('points keep their own limit of 10 coordinates', () => {
        expect(Model.MAX_POINT_COORDINATES).toBe(10);
        expect(Model.createPoint(new Array(10).fill('1'), 'P').coordinates).toHaveLength(10);
        expect(() => Model.createPoint(new Array(11).fill('1'), 'P')).toThrow();
    });
});

describe('#113: the matrix grid', () => {
    test.each([[2, 2], [5, 5], [10, 10], [11, 11], [15, 15], [20, 20], [21, 20], [undefined, 5], [1, 5]])(
        'configured %j: a %d-square grid, the keyboard reaches its last cell, Enter builds that matrix',
        (max, size) => {
            const chosen = [];
            Popup.openMatrixGrid(owner, (model) => chosen.push(model), null, max);
            const grid = document.querySelector('.sme-matrix-grid');
            expect(document.querySelectorAll('.sme-matrix-grid-cell')).toHaveLength(size * size);
            expect(grid.style.getPropertyValue('--sme-grid-size')).toBe(String(size));

            // Past the edge on purpose: the selection stops at the limit.
            key(grid, 'ArrowRight', size + 3);
            key(grid, 'ArrowDown', size + 3);
            expect(document.querySelector('.sme-structured-popup-label').textContent).toBe(`${size} × ${size} matrix`);
            key(grid, 'Enter');
            expect(chosen).toHaveLength(1);
            expect(Model.dimensions(chosen[0])).toEqual({rows: size, columns: size});
        });

    test('the pointer selects 15 x 20 in a 20 grid', () => {
        const chosen = [];
        Popup.openMatrixGrid(owner, (model) => chosen.push(model), null, 20);
        const cells = Array.from(document.querySelectorAll('.sme-matrix-grid-cell'));
        const at = (r, c) => cells.find((el) => Number(el.dataset.row) === r && Number(el.dataset.column) === c);
        const ev = (target, type) => {
            const e = new window.MouseEvent(type, {bubbles: true, clientX: 1, clientY: 1});
            Object.defineProperty(e, 'pointerId', {value: 1});
            target.dispatchEvent(e);
        };
        ev(at(1, 1), 'pointerdown');
        ev(at(15, 20), 'pointermove');
        ev(at(15, 20), 'pointerup');
        expect(Model.dimensions(chosen[0])).toEqual({rows: 15, columns: 20});
    });

    test('an existing 15 x 15 matrix opens on its size in a 20 grid', () => {
        Popup.openMatrixGrid(owner, () => undefined, {rows: 15, columns: 15}, 20);
        expect(document.querySelector('.sme-structured-popup-label').textContent).toBe('15 × 15 matrix');
    });
});

describe('#113: the vector chooser', () => {
    test.each([[5, 4], [10, 9], [15, 14], [20, 19], [21, 19]])('configured %d: %d dimension buttons (2..max), gesture to the end',
        (max, buttons) => {
            const chosen = [];
            Popup.openVectorChooser(owner, (model) => chosen.push(model), null, max);
            const dims = document.querySelectorAll('.sme-vector-dimension');
            expect(dims).toHaveLength(buttons);
            const pad = document.querySelector('.sme-vector-pad');
            expect(pad.querySelectorAll('.sme-vector-pad-cell')).toHaveLength(Math.min(max, 20));
            expect(pad.style.getPropertyValue('--sme-grid-size')).toBe(String(Math.min(max, 20)));
            const last = dims[dims.length - 1];
            // A dimension confirms itself (#128 AK02): one click, one vector, the popup closed.
            last.click();
            expect(chosen).toHaveLength(1);
            expect(chosen[0].elements).toHaveLength(buttons + 1);
            expect(Popup.isOpen()).toBe(false);
            expect(Model.dimensionFromDistance(99999, 20, max)).toBe(Math.min(max, 20));
        });
});

describe('#113: what reaches STACK', () => {
    test.each([[15, 15], [20, 20], [20, 1], [1, 20]])('a %d x %d matrix becomes a Maxima matrix of that size', (rows, columns) => {
        const model = Model.createMatrix(rows, columns);
        model.rows = model.rows.map((row, r) => row.map((cell, c) => String(r * columns + c + 1)));
        const maxima = Serializer.toMaxima(model, loadDefinitions({vectorFormat: 'matrix'}));
        const parsed = maxima.match(/^matrix\((.*)\)$/);
        expect(parsed).not.toBeNull();
        const rowsOut = parsed[1].match(/\[[^\]]*\]/g);
        expect(rowsOut).toHaveLength(rows);
        rowsOut.forEach((row) => expect(row.split(',')).toHaveLength(columns));
    });
});

describe('#113: an existing structure larger than the limit is not cut down', () => {
    /**
     * A toolbar with the matrix group for one field, as the editor builds it.
     *
     * @param {Object} field MathQuill field.
     * @param {number} max Slot limit.
     * @returns {jQuery} Toolbar.
     */
    function toolbarFor(field, max) {
        const Toolbar = loadAmd('toolbar', {
            'jquery': $,
            'local_stackmatheditor/structured_input': Model,
            'local_stackmatheditor/structured_popup': Popup,
        });
        const defs = Object.assign(loadDefinitions(), {
            structuredDimension: CONTRACT,
            popupStrings: STRINGS,
            strings: {},
            elementGroups: {
                // eslint-disable-next-line camelcase
                matrix_operators: {elements: [{display: 'M', popup: 'matrix', tooltip: 'Matrix'}]},
            },
        });
        // eslint-disable-next-line camelcase
        const $bar = Toolbar.build(() => field, {matrix_operators: true}, defs, max);
        document.body.appendChild($bar[0]);
        return $bar;
    }

    test('a 12 x 12 matrix under a limit of 10: the chooser inserts a new matrix, the old one stays', () => {
        const span = document.createElement('span');
        document.body.appendChild(span);
        const field = window.MathQuill.getInterface(2).MathField(span);
        const cells = Array.from({length: 12}, (_, r) => Array.from({length: 12}, (__, c) => String(r + c)).join('&'));
        field.latex('\\begin{bmatrix}' + cells.join('\\\\') + '\\end{bmatrix}');
        // The cursor into the matrix.
        field.focus();
        field.keystroke('Left');
        expect(field.matrixAtCursor && field.matrixAtCursor()).toEqual(expect.objectContaining({rows: 12, columns: 12}));
        const before = field.latex();

        const $bar = toolbarFor(field, 10);
        $bar.find('button').first().trigger('click');
        const grid = document.querySelector('.sme-matrix-grid');
        expect(document.querySelectorAll('.sme-matrix-grid-cell')).toHaveLength(100);
        // The grid opens on 1 x 1 (a new structure), not on a cut-down 10 x 10 of the old one.
        expect(document.querySelector('.sme-structured-popup-label').textContent).toBe('1 × 1 matrix');
        key(grid, 'ArrowRight');
        key(grid, 'Enter');

        // The old matrix is still all there; a new 1 x 2 matrix was inserted next to it.
        expect(field.latex()).toContain(before.replace(/\\end\{bmatrix\}.*$/, ''));
        expect((field.latex().match(/\\begin\{bmatrix\}/g) || []).length).toBe(2);
    });
});
