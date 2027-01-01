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
 * Ways through the Flick keys and the choosers that no other test takes (#178 AK02).
 *
 * Found by the branch figures of single files: signs and indices on a key, a click of a pointer and one
 * without, what a controller does where there is nothing to do, a whole structure selected, a field or a
 * place that is gone. Each case checks what the student gets.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {modules, editor, pointer, mathquill} = require('./method_harness');
const {loadAmd} = require('./amd_loader');

const View = loadAmd('smeinput_flick/view');

let mods;
const open = [];

beforeEach(() => {
    document.body.innerHTML = '';
    document.documentElement.className = '';
    window.innerWidth = 390;
    window.innerHeight = 844;
    mods = modules();
});

afterEach(() => {
    open.splice(0).forEach((session) => session.close(true));
    delete window.navigator.getGamepads;
});

/**
 * An editor with the Flick keys, its field focused.
 *
 * @param {Object} [spec] Overrides of editor().
 * @returns {Object} Editor with key(id), tap(id), petals().
 */
function flicking(spec = {}) {
    const it = editor(mods, Object.assign({}, spec, {session: Object.assign({methods: ['flick', 'softkeyboard']}, spec.session)}));
    it.key = (id) => document.querySelector(`.sme-flick-key[data-key="${id}"]`);
    it.petals = () => Array.from(document.querySelectorAll('.sme-flick-petal'));
    it.tap = (id) => {
        pointer(it.key(id), 'pointerdown', 100, 100, {time: 0});
        pointer(document, 'pointerup', 100, 100, {time: 50});
    };
    it.field.focus();
    open.push(it.session);
    return it;
}

/**
 * A click as the browser sends it.
 *
 * @param {Element} element Element.
 * @param {number} detail 1 after a pointer, 0 from the keyboard or a screen reader.
 */
function click(element, detail) {
    element.dispatchEvent(new window.MouseEvent('click', {bubbles: true, cancelable: true, detail}));
}

/** A place of a key. */
const entry = (face, more = {}) => Object.assign(
    {face, name: `N ${face}`, commands: [{type: 'text', text: face}], wraps: false, opens: '', needs: '', html: '', index: ''}, more);

describe('the Flick keys', () => {
    describe('what is written on a key', () => {
        let view;
        const draw = (places, tabs = []) => view.draw({
            arrangement: 'narrow', tabs, tab: '', state: {}, device: false,
            keys: {tab: [places], operations: [], foot: [], numbers: null},
        });
        const nine = (...places) => places.concat(new Array(9 - places.length).fill(null));

        beforeEach(() => {
            const nothing = jest.fn();
            view = View.create({}, {press: nothing, tab: nothing, keyboard: nothing, place: nothing, leave: nothing, escape: nothing});
            document.body.appendChild(view.root);
            document.body.appendChild(view.petals);
        });

        test('the sign of a formula stands for itself, in the middle and as one of the places', () => {
            const html = '<sup>□</sup>⁄<sub>□</sub>';
            draw(nine(entry('□⁄□', {html})));
            const face = document.querySelector('.sme-flick-face');
            expect(face.querySelectorAll('sup, sub')).toHaveLength(2);
            expect(face.dataset.size).toBeUndefined();
            draw(nine(entry('7'), null, entry('□⁄□', {html})));
            expect(document.querySelector('.sme-flick-hint').dataset.sign).toBe('⁄');
            view.open('tab0', nine(entry('7'), null, entry('□⁄□', {html})), 0);
            const petal = document.querySelectorAll('.sme-flick-petal')[1];
            expect(petal.querySelectorAll('sup, sub')).toHaveLength(2);
            expect(petal.dataset.size).toBe('');
        });

        test('a variable with an index shows it on the key, beside it and among the places', () => {
            const force = entry('F', {index: 'res'});
            draw(nine(force, null, entry('v', {index: 'start'})));
            expect(document.querySelector('.sme-flick-face').textContent).toBe('Fres');
            expect(document.querySelector('.sme-flick-face sub').textContent).toBe('res');
            expect(document.querySelector('.sme-flick-hint').dataset).toMatchObject({sign: 'v', index: 'st…'});
            view.open('tab0', nine(force), 0);
            expect(document.querySelector('.sme-flick-petal').textContent).toBe('Fres');
        });

        test('a key that is not there opens nothing; the open one only changes what is pointed at', () => {
            const places = nine(entry('7'), entry('8'));
            draw(places);
            view.open('tab5', places, 0);
            expect(view.opened()).toBe('');
            expect(view.petals.hidden).toBe(true);
            view.open('tab0', places, 0);
            const petal = document.querySelector('.sme-flick-petal');
            view.open('tab0', places, 1);
            expect(document.querySelector('.sme-flick-petal')).toBe(petal);
            expect(document.querySelector('.sme-flick-chosen').dataset.place).toBe('1');
            // Nothing to put the focus on: it stays where it is.
            view.close();
            const before = document.activeElement;
            view.focus('tab5');
            expect(document.activeElement).toBe(before);
        });
    });

    test('the click after a pointer writes nothing a second time; one without a pointer writes', () => {
        const it = flicking();
        it.tap('tab0');
        click(it.key('tab0'), 1);
        expect(it.latex()).toBe('7');
        // The space between the keys.
        click(document.querySelector('.sme-flick'), 0);
        expect(it.latex()).toBe('7');
        // A key with one symbol only, from the keyboard: written at once, the focus stays on it.
        document.querySelector('[data-tab="fx"]').click();
        click(it.key('tab4'), 0);
        expect(it.petals()).toHaveLength(0);
        expect(it.latex()).toContain('\\exp');
        expect(document.activeElement).toBe(it.key('tab4'));
    });

    test('a click between the places chooses none', () => {
        const it = flicking();
        click(it.key('operations5'), 0);
        expect(it.petals().length).toBeGreaterThan(1);
        click(document.querySelector('.sme-flick-petals'), 1);
        expect(it.petals().length).toBeGreaterThan(1);
        expect(it.latex()).toBe('');
    });

    test('the button in the editor leaves the focus in the formula after a pointer', () => {
        const it = flicking();
        click(it.wrap.querySelector('.sme-flick-open'), 1);
        expect(it.wrap.contains(document.activeElement)).toBe(true);
        click(it.wrap.querySelector('.sme-flick-open'), 0);
        expect(document.querySelector('.sme-flick').contains(document.activeElement)).toBe(true);
    });

    test('a finger that lets go over a place without a symbol writes nothing', () => {
        const it = flicking();
        // Beside the decimal point, to the left, there is none.
        pointer(it.key('foot2'), 'pointerdown', 100, 100, {time: 0});
        pointer(document, 'pointerup', 60, 100, {time: 50});
        expect(it.latex()).toBe('');
        expect(it.petals()).toHaveLength(0);
    });

    test('a controller where there is nothing to do: no line to add, the device\'s keyboard in use', () => {
        const frames = [];
        window.requestAnimationFrame = (callback) => frames.push(callback);
        window.cancelAnimationFrame = () => frames.splice(0);
        const pads = [{index: 0, mapping: 'standard', axes: [0, 0, 0, 0],
            buttons: Array.from({length: 17}, () => ({pressed: false, value: 0}))}];
        const press = (number) => [true, false].forEach((on) => {
            pads[0].buttons[number] = {pressed: on, value: on ? 1 : 0};
            frames.splice(0).forEach((callback) => callback());
        });
        window.navigator.getGamepads = () => pads;
        const it = flicking();
        // X adds a line: a field of one line has none, and nothing is written or said to be refused.
        press(2);
        expect(it.latex()).toBe('');
        expect(document.querySelector('.sme-flick-note').textContent).not.toContain('refused');
        // With the keyboard of the device the pages are away: a press brings them back and writes nothing
        // that could not be seen; the next one writes.
        it.tap('foot0');
        expect(it.key('tab4')).toBeNull();
        press(0);
        expect(it.latex()).toBe('');
        expect(it.key('tab4').classList.contains('sme-flick-marked')).toBe(true);
        press(0);
        expect(it.latex()).toBe('5');
    });

    test('starting twice is starting once', () => {
        const it = flicking();
        it.field.focus();
        it.session.changed();
        expect(document.querySelectorAll('.sme-flick')).toHaveLength(1);
        it.session.leave();
        it.session.leave();
        expect(document.querySelectorAll('.sme-flick')).toHaveLength(0);
    });
});

describe('the choosers', () => {
    const STRINGS = {structure_target_gone: 'gone', resize_confirm: 'This removes {a} filled cells.'}; // eslint-disable-line camelcase
    let chooser;
    let button;

    /**
     * A field and the module, its chooser answered by the test.
     *
     * @param {string} [latex] Content.
     * @returns {Object} MathQuill field.
     */
    const field = (latex = '') => {
        const span = document.createElement('span');
        document.body.appendChild(span);
        const made = mathquill().MathField(span);
        made.latex(latex);
        made.focus();
        return made;
    };
    const vector = (elements, orientation) => mods.structured_input.createVector(elements, orientation);

    beforeEach(() => {
        chooser = {openVectorChooser: jest.fn(), openMatrixGrid: jest.fn()};
        const Structures = loadAmd('structure_commands', {
            'local_stackmatheditor/structured_input': mods.structured_input, 'local_stackmatheditor/structured_popup': chooser});
        chooser.choose = (target, kind, model, defs = {strings: STRINGS}) => {
            const opener = kind === 'vector' ? chooser.openVectorChooser : chooser.openMatrixGrid;
            Structures.insertFromPopup(kind, button, target, defs);
            const [, callback, current, max] = opener.mock.calls[opener.mock.calls.length - 1];
            if (model) {
                callback(model);
            }
            return {current, max};
        };
        button = document.createElement('button');
        document.body.appendChild(button);
        window.confirm = jest.fn(() => true);
    });

    test('a vector selected as a whole is turned, and the selection is over', () => {
        const mq = field('\\begin{pmatrix}1\\\\2\\end{pmatrix}');
        mq.select();
        const {current} = chooser.choose(mq, 'vector', vector(2, 'row'));
        expect(current).toMatchObject({isVector: true});
        expect(mq.latex()).toBe('\\begin{pmatrix}1&2\\end{pmatrix}');
        expect(mq.__controller.cursor.selection).toBeFalsy();
        // And resized, selected again.
        mq.select();
        chooser.choose(mq, 'vector', vector(3, 'row'));
        expect(mq.latex()).toMatch(/^\\begin\{pmatrix\}1&2&\s*\\end\{pmatrix\}$/);
        expect(mq.__controller.cursor.selection).toBeFalsy();
    });

    test('a field that is gone when the chooser opens or confirms: nothing happens, nothing is thrown', () => {
        expect(chooser.choose(null, 'matrix', mods.structured_input.createMatrix(2, 2)).current).toBeNull();
        const mq = field('x');
        let now = mq;
        const before = mq.latex();
        const late = () => now;
        chooser.openMatrixGrid.mockImplementationOnce((owner, callback) => {
            now = null;
            callback(mods.structured_input.createMatrix(2, 2));
        });
        chooser.choose(late, 'matrix', null);
        expect(mq.latex()).toBe(before);
    });

    test('a place that is gone and a button that is gone: no notice without a place for it', () => {
        const mq = field('\\begin{pmatrix}1\\\\2\\end{pmatrix}');
        mq.select();
        button.remove();
        chooser.openVectorChooser.mockImplementationOnce((owner, callback) => {
            mq.latex('y');
            callback(vector(3, 'column'));
        });
        chooser.choose(mq, 'vector', null);
        expect(mq.latex()).toBe('y');
        expect(document.querySelector('.sme-structure-status')).toBeNull();
    });

    test('without definitions the chooser offers the size of the contract; a question without a text shows its key', () => {
        const mq = field('\\begin{pmatrix}1\\\\2\\\\3\\end{pmatrix}');
        mq.select();
        window.confirm = jest.fn(() => false);
        expect(chooser.choose(mq, 'vector', vector(2, 'row'), null).max).toBe(5);
        expect(window.confirm).toHaveBeenCalledWith('[[resize_confirm]]');
        expect(mq.latex()).toContain('3');
    });
});

test('the history of a toolbar that is not there', () => {
    const $ = require('jquery');
    const deps = {jquery: $};
    Object.keys(mods).forEach((name) => {
        deps[`local_stackmatheditor/${name}`] = mods[name];
    });
    const Toolbar = loadAmd('toolbar', deps);
    expect(() => [null, $(), $('<div>')].forEach(Toolbar.opened)).not.toThrow();
});
