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
 * Selecting parts of a formula (1.5): what "more" selects, and how a finger does it.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {modules, editor, pointer} = require('./method_harness');

let mods;
let Tree;

beforeEach(() => {
    document.body.innerHTML = '';
    mods = modules();
    Tree = mods.formula_tree;
    document.elementFromPoint = () => null;
});

/**
 * What each "select more" selects, from a place of the cursor on.
 *
 * @param {string} latex Formula.
 * @param {string} keys Keys from the end of the formula to the place.
 * @returns {string[]} Selections.
 */
function growing(latex, keys = '') {
    const it = editor(mods, {latex});
    const found = [];
    it.field.moveToRightEnd();
    if (keys) {
        it.field.keystroke(keys);
    }
    while (Tree.expand(it.field) && found.length < 9) {
        found.push(Tree.selectionLatex(it.field).replace(/\s/g, ''));
    }
    return found;
}

test('a word, its term, the line', () => {
    expect(growing('2ab+c^{2}')).toEqual(['c^{2}', '2ab+c^{2}']);
    expect(growing('2ab+c', 'Left Left')).toEqual(['ab', '2ab', '2ab+c']);
    expect(growing('12.5')).toEqual(['12.5']);
    // A comma may as well separate the elements of a set.
    expect(growing('12,5')).toEqual(['5', '12,5']);
    expect(growing('a=\\alpha')).toEqual(['\\alpha', 'a=\\alpha']);
    expect(growing('+')).toEqual(['+']);
    expect(growing('')).toEqual([]);
});

test('out of a fraction and an exponent with what they belong to', () => {
    expect(growing('1+\\frac{a+b}{2}', 'Left Left Left')).toEqual(['b', 'a+b', '\\frac{a+b}{2}', '1+\\frac{a+b}{2}']);
    expect(growing('x^{n+1}', 'Left').slice(-1)).toEqual(['x^{n+1}']);
});

test('a path of the cursor fits a copy, and a wrong one is refused', () => {
    const it = editor(mods, {latex: '\\frac{a}{b}+c'});
    it.field.keystroke('Home Right');
    const path = Tree.cursorPath(it.field);
    const copy = editor(mods, {latex: '\\frac{a}{b}+c'});
    expect(Tree.placeCursor(copy.field, path)).toBe(true);
    expect(Tree.cursorPath(copy.field)).toEqual(path);
    copy.field.latex('x');
    expect(Tree.placeCursor(copy.field, path)).toBe(false);
    expect(Tree.placeCursor(copy.field, [{offset: 7}])).toBe(false);
    expect(Tree.placeCursor(copy.field, null)).toBe(false);
    expect(Tree.placeCursor(null, path)).toBe(false);
    expect(Tree.cursorPath(null)).toBeNull();
    expect(Tree.cursorOf(null)).toBeNull();
    expect(Tree.expand(null)).toBe(false);
    expect(Tree.selectionLatex(copy.field)).toBe('');
    Tree.clearSelection(null);
});

test('the first empty place, in depth', () => {
    const it = editor(mods, {latex: '\\frac{\\sqrt{}}{}'});
    const root = it.field.__controller.root;
    const empty = Tree.firstEmpty(root.ends[-1], root.ends[1]);
    expect(empty).toBe(root.ends[-1].ends[-1].ends[-1].ends[-1]);
    it.field.latex('\\frac{1}{2}');
    expect(Tree.firstEmpty(root.ends[-1], root.ends[1])).toBeNull();
});

describe('with a finger', () => {
    let it_;
    let root;
    let told;
    const tap = (x, time, more = {}) => {
        const target = more.target || root;
        pointer(target, 'pointerdown', x, 5, Object.assign({time}, more));
        pointer(target, 'pointerup', x, 5, Object.assign({time: time + 20}, more));
    };

    beforeEach(() => {
        told = jest.fn();
        const MQ = window.MathQuill.getInterface(2);
        const span = document.createElement('span');
        document.body.appendChild(span);
        it_ = {field: MQ.MathField(span)};
        it_.field.latex('ab+c');
        root = it_.field.el();
        // Without a layout MathQuill cannot find the place: the cursor is where the test puts it.
        it_.field.__controller.seek = jest.fn(() => it_.field.__controller);
        expect(mods.touch_select.attach(it_.field, told)).toBe(true);
    });

    test('a double tap selects the word, taps on the selection select more', () => {
        tap(10, 1000);
        expect(Tree.hasSelection(it_.field)).toBe(false);
        tap(12, 1200);
        expect(Tree.selectionLatex(it_.field)).toBe('c');
        expect(told).toHaveBeenCalledTimes(1);
        root.querySelector('.mq-selection').getBoundingClientRect = () => ({left: 0, right: 50, top: 0, bottom: 20});
        tap(20, 5000);
        expect(Tree.selectionLatex(it_.field)).toBe('ab+c');
    });

    test('two slow taps, or two at different places, are two taps', () => {
        tap(10, 1000);
        tap(10, 1500);
        tap(90, 1600);
        expect(Tree.hasSelection(it_.field)).toBe(false);
    });

    test('with another press between them two taps are no double tap, however fast', () => {
        const button = document.body.appendChild(document.createElement('button'));
        tap(10, 1000);
        tap(10, 1100, {target: button});
        tap(12, 1200);
        expect(Tree.hasSelection(it_.field)).toBe(false);
        expect(told).not.toHaveBeenCalled();
        // The third tap is the first one of a double tap.
        tap(12, 1300);
        expect(Tree.selectionLatex(it_.field)).toBe('c');
        expect(told).toHaveBeenCalledTimes(1);
    });

    test('dragging selects; a second finger and a mouse are ignored; the browser may take the finger', () => {
        pointer(root, 'pointerdown', 10, 5, {time: 100});
        pointer(root, 'pointermove', 15, 5);
        pointer(root, 'pointermove', 60, 5, {pointerId: 2});
        expect(it_.field.__controller.seek).not.toHaveBeenCalled();
        pointer(root, 'pointermove', 40, 5);
        expect(it_.field.__controller.seek).toHaveBeenCalledTimes(2);
        pointer(root, 'pointerup', 40, 5, {pointerId: 2});
        pointer(root, 'pointerdown', 10, 5, {time: 200});
        pointer(root, 'pointermove', 40, 5);
        pointer(root, 'pointerup', 40, 5, {time: 300});
        expect(told).toHaveBeenCalledTimes(1);
        pointer(root, 'pointerdown', 10, 5);
        pointer(root, 'pointercancel', 10, 5);
        pointer(root, 'pointermove', 90, 5);
        pointer(root, 'pointerup', 90, 5);
        pointer(root, 'pointerdown', 10, 5, {pointerType: 'mouse'});
        pointer(root, 'pointerup', 10, 5, {pointerType: 'mouse'});
        expect(told).toHaveBeenCalledTimes(1);
    });

    test('the mouse events behind a touch do not undo it; a double click selects', () => {
        const mouse = (type, time) => pointer(root, type, 12, 5, {time}).defaultPrevented;
        tap(10, 1000);
        tap(12, 1200);
        expect(mouse('mousedown', 1300)).toBe(true);
        expect(Tree.selectionLatex(it_.field)).toBe('c');
        mouse('dblclick', 1310);
        expect(Tree.selectionLatex(it_.field)).toBe('c');
        Tree.clearSelection(it_.field);
        mouse('dblclick', 9000);
        expect(Tree.selectionLatex(it_.field)).toBe('c');
        mouse('dblclick', 9900);
        expect(Tree.selectionLatex(it_.field)).toBe('c');
    });

    test('only an editable field, once', () => {
        expect(mods.touch_select.attach(it_.field)).toBe(false);
        expect(mods.touch_select.attach(null)).toBe(false);
        expect(mods.touch_select.attach({el: () => document.createElement('span')})).toBe(false);
    });
});
