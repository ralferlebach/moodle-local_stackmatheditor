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
 * The Flick keys (#117) and the controller (#118): the finger, the places in the window, the arrangements, use
 * without a flick, with the keyboard and with a controller.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {modules, editor, definitions, pointer} = require('./method_harness');
const {loadAmd} = require('./amd_loader');

const Gesture = loadAmd('smeinput_flick/gesture');
const Layout = loadAmd('smeinput_flick/layout');
const View = loadAmd('smeinput_flick/view');
const Gamepad = loadAmd('smeinput_flick/gamepad');

/**
 * Give the window a size.
 *
 * @param {number} width Width.
 * @param {number} height Height.
 */
function size(width, height) {
    window.innerWidth = width;
    window.innerHeight = height;
}

let mods;
const open = [];

beforeEach(() => {
    document.body.innerHTML = '';
    document.documentElement.className = '';
    mods = modules();
    size(390, 844);
});

afterEach(() => {
    open.splice(0).forEach((session) => session.close(true));
    delete window.visualViewport;
});

describe('the finger', () => {
    test('nine places; the main directions are wider than the corners', () => {
        const at = (angle, distance = 50) => Gesture.place(
            distance * Math.cos(angle * Math.PI / 180), distance * Math.sin(angle * Math.PI / 180));
        expect(Gesture.place(5, 5)).toBe(0);
        expect([0, 90, 180, 270].map((angle) => at(angle))).toEqual([3, 4, 1, 2]);
        expect([45, 135, 225, 315].map((angle) => at(angle))).toEqual([7, 8, 5, 6]);
        expect([24, 336, 66, 114].map((angle) => at(angle))).toEqual([3, 3, 4, 4]);
        expect([26, 334].map((angle) => at(angle))).toEqual([7, 6]);
        expect(at(0, Gesture.FAR + 1)).toBe(-1);
        const seen = {};
        for (let angle = 0; angle < 360; angle++) {
            seen[at(angle)] = (seen[at(angle)] || 0) + 1;
        }
        [1, 2, 3, 4].forEach((place) => expect(seen[place]).toBeGreaterThanOrEqual(49));
        [5, 6, 7, 8].forEach((place) => expect(seen[place]).toBeGreaterThanOrEqual(38));
    });

    test('the thresholds: 18 pixels are still a tap, 150 still a flick, in every direction', () => {
        const at = (angle, distance) => Gesture.place(
            distance * Math.cos(angle * Math.PI / 180), distance * Math.sin(angle * Math.PI / 180));
        expect([Gesture.TAP, Gesture.FAR]).toEqual([18, 150]);
        expect([17.99, 18, 18.01, 150, 150.01].map((dx) => Gesture.place(dx, 0))).toEqual([0, 0, 3, 3, -1]);
        expect([17.99, 18, 18.01, 150, 150.01].map((dy) => Gesture.place(0, -dy))).toEqual([0, 0, 2, 2, -1]);
        [[0, 3], [45, 7], [90, 4], [135, 8], [180, 1], [225, 5], [270, 2], [315, 6]].forEach(([angle, place]) => {
            expect([17.9, 18.1, 149.9, 150.1].map((distance) => at(angle, distance))).toEqual([0, place, place, -1]);
        });
    });

    test('no place lies outside the window, wherever the key is', () => {
        const place = {width: 64, height: 46, gap: 4};
        [[360, 640], [390, 844], [844, 390], [820, 1180]].forEach(([width, height]) => {
            const bounds = {left: 4, top: 4, right: width - 4, bottom: height - 4};
            [0, width / 2, width - 60].forEach((left) => [0, height / 2, height - 48].forEach((top) => {
                Gesture.boxes({left, top, width: 60, height: 48}, new Array(9).fill(true), place, bounds).forEach((box) => {
                    expect(box.left).toBeGreaterThanOrEqual(bounds.left);
                    expect(box.top).toBeGreaterThanOrEqual(bounds.top);
                    expect(box.left + place.width).toBeLessThanOrEqual(bounds.right);
                    expect(box.top + place.height).toBeLessThanOrEqual(bounds.bottom);
                });
            }));
        });
        const boxes = Gesture.boxes({left: 100, top: 100, width: 64, height: 46}, [true, false, true], place,
            {left: 0, top: 0, right: 390, bottom: 844});
        expect(boxes[0]).toEqual({left: 100, top: 100});
        expect(boxes[1]).toBeNull();
        expect(boxes[2]).toEqual({left: 100, top: 50});
    });
});

/**
 * A layout.
 *
 * @param {string[]} [groups] Groups; every one by default.
 * @param {Object} [more] Overrides of the host.
 * @returns {Object} Layout.
 */
function layoutOf(groups, more = {}) {
    const defs = definitions();
    const config = {};
    (groups || Object.keys(defs.groups)).forEach((key) => {
        config[key] = true;
    });
    return Layout.create(Object.assign({
        groups: mods.symbol_catalogue.create(config, defs).groups, variables: {first: [], second: []}, strings: {}, comma: false,
        variableLabel: mods.editor_session.variableLabel
    }, more));
}

const keyOf = (layout, tab) => layout.tabs.filter((page) => page.key === tab)[0].keys;

describe('the layout', () => {
    test('a group that is off leaves a gap; pages without a symbol are not shown', () => {
        const all = layoutOf();
        const few = layoutOf(['numbers', 'power_root', 'basic_operators', 'logic']);
        expect(all.tabs.map((tab) => tab.key)).toEqual(['num', 'abc', 'fx', 'mat', 'rel']);
        expect(few.tabs.map((tab) => tab.key)).toEqual(['num', 'rel']);
        expect(few.operations[4][0].commands).toEqual(all.operations[4][0].commands);
        expect(few.operations[1]).toEqual(new Array(9).fill(null));
        expect(few.operations[4][4]).toBeNull();
    });

    test('a symbol the table does not know gets a place, too', () => {
        const defs = {groups: {own: {label: 'Own', elements: [{display: '☂', write: '\\alpha'}, {display: '☃', write: '\\beta'}]}}};
        const layout = layoutOf([], {groups: mods.symbol_catalogue.create({own: true}, defs).groups});
        expect(layout.tabs.map((tab) => tab.key)).toEqual(['more']);
        expect(layout.tabs[0].keys[0].slice(0, 2).map((place) => place.face)).toEqual(['☂', '☃']);
        expect(layout.rest).toHaveLength(2);
    });

    test('variables: on their key, with the digits, in integral and derivative; long names whole', () => {
        const layout = layoutOf(undefined, {variables: {first: ['t', 'A', 'phi', 'Kosten', 's'], second: ['F_res', 'g', 'h', 'k']}});
        const variables = layout.foot[3];
        expect(variables.filter(Boolean).map((place) => place.commands[0].name).sort())
            .toEqual(['A', 'F_res', 'Kosten', 'g', 'h', 'k', 'phi', 's', 't']);
        expect(variables[0]).toMatchObject({face: 't', commands: [{type: 'variable', name: 't'}]});
        expect(variables.filter((place) => place.index)[0]).toMatchObject({face: 'F', index: 'res', name: 'F_res'});
        expect(keyOf(layout, 'num')[1][1].commands).toEqual([{type: 'text', text: '8'}, {type: 'variable', name: 't'}]);
        expect(keyOf(layout, 'fx')[6].slice(0, 5).map((place) => place.commands[0].variables[0]))
            .toEqual(['t', 'A', 'Kosten', 'phi', 's'].map((name, at) => ['t', 'A', 'Kosten', 'phi', 's'][at]));
        expect(keyOf(layout, 'fx')[7][4].commands[0].variables).toEqual(['t', 'A']);
        expect(View.sizeOf('Kosten')).toBe('s');
        expect(['x', 'sin', 'Umsatzwert'].map(View.sizeOf)).toEqual(['', 'm', 'xs']);
    });

    test('without named variables x, y and z, but only where letters may be written', () => {
        expect(layoutOf().foot[3][0].face).toBe('x');
        const digits = layoutOf(['numbers', 'integral_operators', 'differential_operators']);
        expect(digits.foot[3].filter(Boolean)).toEqual([]);
        expect(keyOf(digits, 'fx')[6][0].commands[0].variables).toEqual(['x']);
        expect(keyOf(digits, 'fx')[7][4].commands[0]).toEqual(expect.not.objectContaining({variables: expect.anything()}));
    });

    test('the decimal mark of the question comes first', () => {
        const faces = (comma, groups) => layoutOf(groups, {comma}).foot[2].slice(0, 3).map((place) => place && place.face);
        expect(faces(true)).toEqual([',', null, '.']);
        expect(faces(false)).toEqual(['.', null, ',']);
        expect(faces(false, ['power_root'])).toEqual([null, null, null]);
    });

    test('capitals, and only of Latin letters', () => {
        const abc = keyOf(layoutOf(), 'abc');
        const big = Layout.shifted(abc[0]);
        expect(big.readable).toBe(true);
        expect(big[5]).toMatchObject({face: 'A', commands: [{type: 'text', text: 'A'}]});
        expect(Layout.shifted(abc[3])[5]).toBe(abc[3][5]);
        expect(Layout.shifted(abc[2])[7].commands[0].action).toBe('shift');
    });

    test('what cannot be used now is not there; the first of the others takes the middle', () => {
        const foot = layoutOf().foot[6];
        const faces = (state) => Layout.live(foot, state).map((place) => place && place.face);
        expect(faces({lines: true, deleteline: true})).toEqual(['↵', null, '↥', null, '↧', null, null, '✓', '↵✕']);
        expect(faces({equations: true, deleteequation: true})).toEqual(['{＋', '{✕', null, null, null, null, null, '✓', null]);
        expect(faces({})).toEqual(['✓', null, null, null, null, null, null, null, null]);
        expect(Layout.live(new Array(9).fill(null), {})[0]).toBeNull();
    });
});

/**
 * An editor with the Flick keys, its field focused.
 *
 * @param {Object} [spec] Overrides of editor().
 * @returns {Object} Editor with key(id), flick(id, at), tab(name), petals().
 */
function flicking(spec = {}) {
    const it = editor(mods, Object.assign({}, spec, {session: Object.assign({methods: ['flick', 'softkeyboard']}, spec.session)}));
    const moves = [[0, 0], [-40, 0], [0, -40], [40, 0], [0, 40], [-40, -40], [40, -40], [40, 40], [-40, 40]];
    it.key = (id) => document.querySelector(`.sme-flick-key[data-key="${id}"]`);
    it.tab = (name) => document.querySelector(`.sme-flick-tab[data-tab="${name}"]`).click();
    it.petals = () => Array.from(document.querySelectorAll('.sme-flick-petal'));
    it.down = (id, more) => pointer(it.key(id), 'pointerdown', 100, 100, Object.assign({time: 0}, more));
    it.up = (at = 0, time = 50, more = {}) => pointer(document, 'pointerup', 100 + moves[at][0], 100 + moves[at][1],
        Object.assign({time}, more));
    it.flick = (id, at = 0) => {
        it.down(id);
        pointer(document, 'pointermove', 100 + moves[at][0], 100 + moves[at][1]);
        it.up(at);
    };
    it.note = () => document.querySelector('.sme-flick-note').textContent;
    it.field.focus();
    open.push(it.session);
    return it;
}

describe('on the page', () => {
    test('three arrangements by the room there is', () => {
        expect([[390, 844], [844, 390], [820, 1180], [1180, 820], [1300, 500]].map((room) => View.arrangement(...room)))
            .toEqual(['narrow', 'flat', 'wide', 'wide', 'flat']);
        const it = flicking();
        const root = document.querySelector('.sme-flick');
        expect(root.dataset).toMatchObject({arrangement: 'narrow', pads: '2'});
        expect(it.key('numbers0')).toBeNull();
        size(1180, 820);
        window.dispatchEvent(new window.Event('resize'));
        expect(root.dataset).toMatchObject({arrangement: 'wide', pads: '3'});
        expect(document.querySelector('[data-tab="num"]')).toBeNull();
        it.flick('numbers0');
        expect(it.latex()).toBe('7');
    });

    test('tap, flick, and a finger that went too far', () => {
        const it = flicking();
        it.flick('tab0');
        it.flick('tab1', 1);
        it.flick('operations4', 0);
        it.flick('tab2');
        expect(it.latex()).toBe('78x^{9}');
        it.down('tab0');
        expect(it.petals().filter((petal) => petal.classList.contains('sme-flick-chosen')).map((petal) => petal.dataset.place))
            .toEqual(['0']);
        pointer(document, 'pointermove', 400, 100);
        expect(document.querySelector('.sme-flick-chosen')).toBeNull();
        pointer(document, 'pointerup', 400, 100, {time: 50});
        expect(it.latex()).toBe('78x^{9}');
        expect(it.petals()).toHaveLength(0);
    });

    test('a digit with an exponent, an index and a fraction leaves the cursor behind it', () => {
        const it = flicking({latex: 'x'});
        it.flick('tab8', 2);
        it.flick('operations7');
        it.flick('tab4', 5);
        it.flick('tab6');
        expect(it.latex()).toBe('x^{3}+\\frac{1}{5}1');
    });

    test('held, the places stay and are tapped one by one; beside them closes', () => {
        const it = flicking();
        it.down('operations5');
        it.up(0, 600);
        expect(it.petals()).toHaveLength(6);
        expect(it.key('operations5').getAttribute('aria-expanded')).toBe('true');
        it.petals().filter((petal) => petal.dataset.place === '4')[0].dispatchEvent(
            new window.MouseEvent('click', {bubbles: true, cancelable: true, detail: 1}));
        expect(it.latex()).toBe('\\le');
        expect(it.petals()).toHaveLength(0);
        it.down('operations5');
        it.up(0, 600);
        pointer(document.body, 'pointerdown', 5, 5);
        expect(it.petals()).toHaveLength(0);
        // A key with one symbol only has nothing to stay open.
        it.tab('fx');
        it.down('tab4');
        it.up(0, 900);
        expect(it.petals()).toHaveLength(0);
        expect(it.latex()).toContain('\\exp');
    });

    test('a second finger and a finger the system took write nothing', () => {
        const it = flicking();
        it.down('tab0');
        it.down('tab1', {pointerId: 2});
        it.up();
        it.down('tab0');
        pointer(document, 'pointercancel', 100, 100);
        it.up();
        it.down('tab0');
        it.up(0, 50, {pointerId: 9});
        pointer(document, 'pointermove', 140, 100, {pointerId: 9});
        expect(it.latex()).toBe('');
        it.up();
        expect(it.latex()).toBe('7');
        // A mouse let go outside the window: the next key is a new start.
        it.down('tab0');
        it.down('tab1');
        it.up();
        expect(it.latex()).toBe('78');
    });

    test('the keys are not drawn anew under the finger', () => {
        const it = flicking();
        const before = it.key('tab0');
        it.down('tab0');
        it.run({type: 'text', text: 'a'});
        window.dispatchEvent(new window.Event('resize'));
        expect(it.key('tab0')).toBe(before);
        it.up(3 - 3);
        expect(it.key('tab0')).not.toBe(before);
        it.down('tab0');
        window.dispatchEvent(new window.Event('resize'));
        pointer(document, 'pointercancel', 1, 1);
        expect(it.latex()).toBe('a7');
    });

    test('with the keyboard: a key opens its places, arrows, Enter, Escape', () => {
        const it = flicking();
        const opener = it.wrap.querySelector('.sme-flick-open');
        const press = (key) => document.activeElement.dispatchEvent(
            new window.KeyboardEvent('keydown', {key, bubbles: true, cancelable: true}));
        opener.click();
        expect(document.querySelector('.sme-flick').contains(document.activeElement)).toBe(true);
        it.key('operations5').focus();
        it.key('operations5').click();
        expect(document.activeElement).toBe(it.petals()[0]);
        press('ArrowRight');
        press('ArrowDown');
        press('ArrowLeft');
        expect(document.activeElement).toBe(it.petals()[1]);
        press('ArrowUp');
        press('ArrowUp');
        expect(document.activeElement).toBe(it.petals()[5]);
        press('x');
        document.activeElement.click();
        expect(it.latex()).toBe('\\ne');
        expect(document.activeElement).toBe(it.key('operations5'));
        document.activeElement.click();
        press('Escape');
        expect(it.petals()).toHaveLength(0);
        expect(document.activeElement).toBe(it.key('operations5'));
        // A key with one symbol writes at once and keeps the focus.
        it.key('operations6').focus();
        it.key('operations6').click();
        expect(document.activeElement).toBe(it.key('operations6'));
        press('a');
        press('Escape');
        expect(it.session.has(document.activeElement)).toBe(true);
    });

    test('names for a screen reader; what is only a hint is hidden from it', () => {
        const it = flicking();
        document.querySelectorAll('.sme-flick button').forEach((button) => {
            expect(button.getAttribute('aria-hidden') === 'true' || !!button.getAttribute('aria-label') || !!button.textContent)
                .toBe(true);
        });
        document.querySelectorAll('.sme-flick-hint').forEach((hint) => expect(hint.getAttribute('aria-hidden')).toBe('true'));
        // The other signs are drawn by the style sheet: they are no part of the key's label.
        expect(it.key('operations5').textContent).toBe('=');
        expect(it.key('operations5').querySelector('.sme-flick-l').dataset.sign).toBe('<');
        expect(document.querySelector('.sme-flick').getAttribute('role')).toBe('group');
        expect(it.key('operations5').getAttribute('aria-haspopup')).toBe('true');
        expect(it.key('operations6').hasAttribute('aria-haspopup')).toBe(false);
    });

    test('the keyboard of the device and back; shift; the pages', () => {
        const it = flicking();
        const textarea = it.field.el().querySelector('textarea');
        expect(textarea.getAttribute('inputmode')).toBe('none');
        it.flick('foot0');
        expect(textarea.hasAttribute('inputmode')).toBe(false);
        expect(it.key('tab0')).toBeNull();
        expect(it.key('operations0')).not.toBeNull();
        it.tab('flick');
        expect(textarea.getAttribute('inputmode')).toBe('none');
        it.flick('foot0');
        it.wrap.querySelector('.sme-flick-open').click();
        expect(it.key('tab0')).not.toBeNull();
        it.tab('abc');
        it.flick('tab2', 7);
        it.flick('tab0', 5);
        it.flick('tab2', 7);
        it.flick('tab0', 5);
        expect(it.latex()).toBe('Aa');
        const tab = document.querySelector('[data-tab="rel"]');
        tab.focus();
        tab.click();
        expect(document.activeElement.dataset.tab).toBe('rel');
        expect(document.activeElement.getAttribute('aria-pressed')).toBe('true');
    });

    test('a chooser opens at the field, not at a key that is drawn again', () => {
        const it = flicking();
        it.tab('mat');
        it.flick('tab0');
        expect(document.querySelector('.sme-structured-popup')).not.toBeNull();
        expect(it.wrap.querySelector('.sme-flick-open').getAttribute('aria-expanded')).toBe('true');
    });

    test('what the editor refuses is said; a selection too', () => {
        const strings = {refused: 'Not here.', wraps_hint: 'Goes into it.'}; // eslint-disable-line camelcase
        mods.input_methods.info('flick').strings = strings;
        const it = flicking({latex: 'x'});
        it.flick('foot4', 2);
        expect(it.note()).toBe('Goes into it.');
        expect(document.querySelectorAll('.sme-flick-wraps').length).toBeGreaterThan(0);
        it.flick('foot4', 4);
        expect(it.note()).toBe('');
        it.flick('foot4');
        it.flick('foot4');
        expect(it.latex()).toBe('x');
        expect(it.note()).toMatch(/Not here|Goes into/);
    });

    test('the field is scrolled above the keys, in the part of the page that scrolls', () => {
        const it = flicking();
        const box = {top: 700, bottom: 740};
        it.field.el().getBoundingClientRect = () => box;
        document.querySelector('.sme-flick').getBoundingClientRect = () => ({height: 300});
        it.session.changed();
        window.dispatchEvent(new window.Event('resize'));
        expect(window.scrollBy).toHaveBeenLastCalledWith(0, 740 - (844 - 300 - 12));
        box.top = -50;
        box.bottom = -10;
        window.dispatchEvent(new window.Event('resize'));
        expect(window.scrollBy).toHaveBeenLastCalledWith(0, -110);
        const calls = window.scrollBy.mock.calls.length;
        const scroller = document.createElement('div');
        scroller.style.overflowY = 'auto';
        Object.defineProperty(scroller, 'scrollHeight', {value: 900});
        Object.defineProperty(scroller, 'clientHeight', {value: 300});
        document.body.appendChild(scroller);
        scroller.appendChild(it.wrap);
        box.top = 700;
        box.bottom = 740;
        window.dispatchEvent(new window.Event('resize'));
        expect(scroller.scrollTop).toBe(208);
        expect(window.scrollBy.mock.calls).toHaveLength(calls);
        // The keyboard of the device covers a part of the window.
        window.visualViewport = {offsetLeft: 0, offsetTop: 0, width: 390, height: 500, addEventListener: jest.fn(),
            removeEventListener: jest.fn()};
        window.dispatchEvent(new window.Event('resize'));
        expect(document.querySelector('.sme-flick').style.bottom).toBe('344px');
    });

    test('gone with the focus and with the method: nothing stays on the page', () => {
        window.visualViewport = {offsetLeft: 0, offsetTop: 0, width: 390, height: 844, addEventListener: jest.fn(),
            removeEventListener: jest.fn()};
        const it = flicking();
        expect(document.documentElement.classList.contains('sme-flick-shown')).toBe(true);
        it.session.leave();
        expect(document.querySelector('.sme-flick, .sme-flick-petals')).toBeNull();
        expect(document.documentElement.classList.contains('sme-flick-shown')).toBe(false);
        expect(window.visualViewport.removeEventListener).toHaveBeenCalledTimes(1);
        it.session.choose('softkeyboard');
        expect(it.wrap.querySelector('.sme-flick-open')).toBeNull();
    });

    describe('the focus goes because a button of the page is being pressed', () => {
        const shown = () => document.documentElement.classList.contains('sme-flick-shown');
        const quiet = (it) => it.wrap.querySelector('.sme-flick-open').classList.contains('sme-flick-quiet');
        const mouse = (name) => document.body.dispatchEvent(new window.MouseEvent(name, {bubbles: true}));

        beforeEach(() => jest.useFakeTimers());
        afterEach(() => jest.useRealTimers());

        test.each(['mouseup', 'dragend', 'pointercancel'])('the page keeps its form until %s and the click after it', (name) => {
            const it = flicking();
            mouse('mousedown');
            it.session.leave();
            expect(document.querySelector('.sme-flick')).toBeNull();
            jest.advanceTimersByTime(5000);
            expect([shown(), quiet(it)]).toEqual([true, true]);
            mouse(name);
            // The click is sent now.
            expect([shown(), quiet(it)]).toEqual([true, true]);
            jest.advanceTimersByTime(0);
            expect([shown(), quiet(it)]).toEqual([false, false]);
        });

        test('a press that is over does not hold the page', () => {
            const it = flicking();
            mouse('mousedown');
            mouse('mouseup');
            it.session.leave();
            expect([shown(), quiet(it)]).toEqual([false, false]);
        });

        test('the focus is back, or in another field, before the button is up: the keys have their room', () => {
            const it = flicking();
            mouse('mousedown');
            it.session.leave();
            it.field.blur();
            it.field.focus();
            jest.advanceTimersByTime(0);
            mouse('mouseup');
            jest.advanceTimersByTime(10);
            expect([shown(), quiet(it)]).toEqual([true, true]);
            mouse('mousedown');
            it.session.leave();
            const other = flicking();
            mouse('mouseup');
            jest.advanceTimersByTime(10);
            expect([shown(), quiet(it), quiet(other)]).toEqual([true, false, true]);
        });

        test('the method is changed meanwhile: nothing is left to wait for', () => {
            const it = flicking();
            mouse('mousedown');
            it.session.leave();
            it.session.close(true);
            expect(shown()).toBe(false);
            mouse('mouseup');
            jest.advanceTimersByTime(10);
            expect(shown()).toBe(false);
        });
    });

    test('the browser sends no click after a finger on a key: it would hit what lies there by then', () => {
        const it = flicking();
        const touch = (element, cancelable = true) => {
            const event = new window.Event('touchstart', {bubbles: true, cancelable});
            element.dispatchEvent(event);
            return event.defaultPrevented;
        };
        expect(touch(it.key('foot0').querySelector('.sme-flick-face'))).toBe(true);
        expect(touch(it.key('foot6'))).toBe(true);
        // The pages and the choice are clicked; a touch that scrolls already cannot be stopped.
        expect(touch(document.querySelector('.sme-flick-tab'))).toBe(false);
        expect(touch(it.key('foot6'), false)).toBe(false);
    });

    test('touching the keys does not take the focus from the formula', () => {
        const it = flicking();
        ['mousedown', 'contextmenu'].forEach((type) => {
            const event = new window.MouseEvent(type, {bubbles: true, cancelable: true});
            it.key('tab0').dispatchEvent(event);
            expect(event.defaultPrevented).toBe(true);
        });
        const event = new window.MouseEvent('mousedown', {bubbles: true, cancelable: true});
        it.wrap.querySelector('.sme-flick-open').dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        // A gap does nothing.
        const gap = document.querySelector('.sme-flick-gap');
        if (gap) {
            pointer(gap, 'pointerdown', 1, 1);
        }
        expect(it.petals()).toHaveLength(0);
    });
});

/**
 * A controller at rest.
 *
 * @param {Object} [more] Overrides.
 * @returns {Object} Gamepad.
 */
function controller(more = {}) {
    return Object.assign({index: 0, mapping: 'standard', axes: [0, 0, 0, 0],
        buttons: Array.from({length: 17}, () => ({pressed: false, value: 0}))}, more);
}

describe('a controller', () => {
    let pads;
    let reader;
    let log;
    let hidden;
    const press = (number, on = true, at = 0) => {
        pads[at].buttons[number] = {pressed: on, value: on ? 1 : 0};
    };

    beforeEach(() => {
        pads = [controller()];
        log = [];
        hidden = false;
        const surface = {};
        ['point', 'show', 'write', 'hide', 'press', 'say'].forEach((name) => {
            surface[name] = (...args) => log.push([name, ...args]);
        });
        reader = Gamepad.create(surface, {pads: () => pads, frame: () => 7, cancel: (id) => log.push(['cancel', id]), hidden: () => hidden});
    });

    test('left stick: a key; right stick: a place, letting go writes it', () => {
        reader.read();
        expect(log).toEqual([['say', 'controller_connected'], ['point', 'tab', 4]]);
        log = [];
        pads[0].axes = [1, -1, 0, 0];
        reader.read();
        pads[0].axes = [1, -1, 0, -1];
        reader.read();
        reader.read();
        pads[0].axes = [1, -1, 0, -0.5];
        reader.read();
        pads[0].axes = [1, -1, 0.1, 0];
        reader.read();
        expect(log).toEqual([['point', 'tab', 2], ['show', 2], ['write', 2]]);
    });

    test('a finger that only rests on a trigger does not hold it; a button without a way counts as the browser says', () => {
        reader.read();
        log = [];
        // Browsers say "pressed" from an eighth of the way on.
        [0.12, 0.3, 0.5].forEach((value) => {
            pads[0].buttons[7] = {pressed: true, value};
            reader.read();
        });
        expect(log).toEqual([]);
        pads[0].buttons[7] = {pressed: true, value: 0.51};
        reader.read();
        pads[0].buttons[7] = {pressed: true, value: 0};
        reader.read();
        expect(log).toEqual([['point', 'foot', 3]]);
        pads[0].buttons[7] = undefined;
        reader.read();
        expect(log).toEqual([['point', 'foot', 3], ['point', 'tab', 4]]);
    });

    test('of two controllers a trigger that is only touched does not take over', () => {
        pads = [controller(), controller({index: 1})];
        reader.read();
        pads[1].buttons[7] = {pressed: true, value: 0.2};
        press(0);
        reader.read();
        expect(log.filter(([name]) => name === 'write')).toEqual([['write', 0]]);
    });

    test('shoulder buttons choose the pad; the sticks reach every key', () => {
        reader.read();
        log = [];
        press(6);
        pads[0].axes = [-1, 1, 0, 0];
        reader.read();
        press(6, false);
        press(7);
        reader.read();
        pads[0].axes = [1, 0, 0, 0];
        reader.read();
        expect(log).toEqual([['point', 'operations', 6], ['point', 'foot', 0], ['point', 'foot', 6]]);
    });

    test('a button counts once per press; B takes a place back; directions select while the foot is held', () => {
        reader.read();
        log = [];
        press(0);
        reader.read();
        reader.read();
        press(0, false);
        reader.read();
        press(1);
        reader.read();
        press(1, false);
        pads[0].axes = [0, 0, 1, 0];
        reader.read();
        press(1);
        reader.read();
        pads[0].axes = [0, 0, 0, 0];
        reader.read();
        press(12);
        reader.read();
        press(12, false);
        press(7);
        reader.read();
        press(12);
        reader.read();
        expect(log).toEqual([['write', 0], ['press', 'erase'], ['show', 3], ['hide'], ['press', 'up'], ['point', 'foot', 3],
            ['press', 'selectup']]);
    });

    test('one the browser does not know is reported once and not guessed at', () => {
        pads = [null, controller({mapping: ''})];
        press(0, true, 1);
        expect(reader.read()).toBe(false);
        reader.read();
        expect(log).toEqual([['say', 'controller_unsupported']]);
    });

    // What the button would do once: "write 0" for A, "erase" for B, "done" for Start.
    const once = (number) => ({0: ['write', 0], 1: ['press', 'erase'], 9: ['press', 'done']})[number];
    const commands = () => log.filter((entry) => ['write', 'press', 'show'].indexOf(entry[0]) !== -1);

    test('of two controllers the one that is used; what is held when it takes over is no press', () => {
        pads.push(controller({index: 1}));
        reader.read();
        log = [];
        press(0, true, 1);
        reader.read();
        expect(commands()).toEqual([]);
        press(0, false, 1);
        reader.read();
        press(0, true, 1);
        reader.read();
        expect(commands()).toEqual([['write', 0]]);
    });

    describe.each([0, 1, 9])('button %i is held while somebody else gets the controller', (number) => {
        const again = () => {
            reader.read();
            reader.read();
            // Held: nothing yet.
            expect(commands()).toEqual([]);
            press(number, false);
            reader.read();
            press(number);
            reader.read();
            reader.read();
            expect(commands()).toEqual([once(number)]);
        };

        test('the field loses the focus and gets it back', () => {
            press(number);
            reader.start();
            reader.stop();
            reader.start();
            again();
        });

        test('pressed while the focus was elsewhere', () => {
            reader.start();
            reader.stop();
            press(number);
            reader.start();
            again();
        });

        test('pressed while the page was hidden', () => {
            reader.read();
            hidden = true;
            reader.read();
            press(number);
            reader.read();
            hidden = false;
            again();
        });

        test('plugged in again with the same number', () => {
            reader.read();
            const same = pads;
            pads = [];
            reader.read();
            pads = same;
            press(number);
            again();
        });

        test('the press by which the browser learns of the controller', () => {
            pads = [];
            reader.read();
            pads = [controller()];
            press(number);
            again();
        });
    });

    test('a stick held to one side points only after it has been in the middle', () => {
        pads[0].axes = [0, 0, 0, -1];
        reader.start();
        reader.read();
        reader.stop();
        reader.start();
        reader.read();
        pads[0].axes = [0, 0, 0, 0];
        reader.read();
        expect(commands()).toEqual([]);
        pads[0].axes = [0, 0, 0, -1];
        reader.read();
        expect(commands()).toEqual([['show', 2]]);
        // Leaving the field takes the place back; it is not written later.
        reader.stop();
        pads[0].axes = [0, 0, 0, 0];
        reader.start();
        reader.read();
        expect(commands()).toEqual([['show', 2]]);
        expect(log).toContainEqual(['hide']);
    });

    test('a stick that does not rest exactly in the middle does nothing', () => {
        reader.read();
        log = [];
        [[0.2, -0.2, 0.2, 0.2], [-0.3, 0.3, 0, 0.29]].forEach((axes) => {
            pads[0].axes = axes;
            reader.read();
        });
        expect(commands()).toEqual([]);
        expect(log).toEqual([]);
    });

    test('a browser without controllers', () => {
        delete window.navigator.getGamepads;
        const plain = Gamepad.create({say: () => undefined, point: () => undefined, hide: () => undefined});
        expect(plain.read()).toBe(false);
        const it = flicking();
        it.flick('tab0');
        expect(it.latex()).toBe('7');
    });

    test('nothing while the page is hidden, without a controller, or where the page may not ask', () => {
        reader.read();
        hidden = true;
        expect(reader.read()).toBe(false);
        expect(log.pop()).toEqual(['point', '', -1]);
        hidden = false;
        pads = [];
        expect(reader.read()).toBe(false);
        reader = Gamepad.create({say: () => undefined, point: () => undefined}, {pads: () => {
            throw new Error('SecurityError');
        }, hidden: () => false});
        expect(reader.read()).toBe(false);
    });

    test('read once per frame while the field has the focus', () => {
        reader.start();
        reader.start();
        reader.stop();
        reader.stop();
        expect(log.filter((entry) => entry[0] === 'cancel')).toEqual([['cancel', 7]]);
    });

    test('works the keys on the page', () => {
        const frames = [];
        window.requestAnimationFrame = (callback) => frames.push(callback);
        window.cancelAnimationFrame = () => frames.splice(0);
        const frame = () => frames.splice(0).forEach((callback) => callback());
        const click = (number) => {
            press(number);
            frame();
            press(number, false);
            frame();
        };
        window.navigator.getGamepads = () => pads;
        const it = flicking({adapter: {rows: {state: () => ({lines: true}), run: (action) => action === 'new' && !!(it.rows = true),
            move: () => undefined}}});
        // It has the middle key.
        expect(it.key('tab4').classList.contains('sme-flick-marked')).toBe(true);
        click(0);
        expect(it.latex()).toBe('5');
        pads[0].axes = [0, 0, 0, -1];
        frame();
        expect(it.petals().length).toBeGreaterThan(0);
        pads[0].axes = [0, 0, 0, 0];
        frame();
        expect(it.latex()).toBe('5^{5}');
        click(8);
        expect(it.latex()).toBe('5');
        click(3);
        expect(it.latex()).toBe('5x');
        click(1);
        expect(it.latex()).toBe('5');
        click(2);
        expect(it.rows).toBe(true);
        click(5);
        expect(document.querySelector('[aria-pressed="true"]').dataset.tab).toBe('abc');
        click(4);
        click(4);
        expect(document.querySelector('[aria-pressed="true"]').dataset.tab).toBe('rel');
        pads[0].axes = [0, 0, 1, 0];
        frame();
        click(1);
        expect(it.petals()).toHaveLength(0);
        click(9);
        delete window.navigator.getGamepads;
        it.session.leave();
        expect(frames).toHaveLength(0);
    });
});
