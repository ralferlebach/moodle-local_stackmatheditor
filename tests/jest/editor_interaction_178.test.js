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
 * #178: what a student does in the editors of a page - keys, buttons, clicks - with the real
 * modules, the real bundled MathQuill and jQuery in jsdom. Asserted is what the student sees (rows,
 * the active one, its content) and what STACK gets (the original input).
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
const strStub = {
    // eslint-disable-next-line camelcase
    get_string: () => Promise.resolve(''),
    // eslint-disable-next-line camelcase
    get_strings: (list) => Promise.resolve(list.map(() => '')),
};
const HIDDEN = 'sme-original-hidden';
const settle = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

let Bridge;
let modules;
let log;

/** Fresh modules sharing one bridge, as RequireJS gives a page. */
function loadModules() {
    Bridge = loadAmd('stack_bridge');
    const deps = {
        'jquery': $,
        'core/str': strStub,
        'local_stackmatheditor/stack_bridge': Bridge,
        'local_stackmatheditor/editor_toggle': loadAmd('editor_toggle'),
    };
    modules = {input: loadAmd('input_fields', deps), textarea: loadAmd('textarea_fields', deps)};
}

/**
 * The context mathquill_init builds.
 *
 * @param {Object} [more] Overrides.
 * @returns {Object} Context.
 */
function context(more = {}) {
    const defs = loadDefinitions();
    defs.elementGroups = {
        // eslint-disable-next-line camelcase
        basic_operators: {elements: [{display: '+', write: '+', tooltip: 'plus'}, {display: '·', cmd: '\\cdot'}]},
    };
    defs.strings = Object.assign({}, defs.strings, {
        // eslint-disable-next-line camelcase
        subscripts_hint: 'x1 is an index', subscripts_hint_singlechar: 'x1 is x times 1',
        // eslint-disable-next-line camelcase
        subscripts_hint_unknown: 'indices unknown', chain_hint: 'complete the calculation',
    });
    return Object.assign({
        MQ,
        defs,
        slotConfigs: {},
        // eslint-disable-next-line camelcase
        instanceDefaults: {basic_operators: true},
        slotVarModes: {},
        instanceVarMode: 'stack',
        isCommaDecimal: () => false,
        localeComma: false,
        extractSlot: (name) => {
            const m = (name || '').match(/:(\d+)_/);
            return m ? parseInt(m[1], 10) : 0;
        },
        slotEnabled: null,
        defaultEnabled: true,
        maxDimension: 5,
        slotMaxDimension: {},
        dbg: (msg) => log.push(msg),
    }, more);
}

/**
 * One question per input in one response form.
 *
 * @param {string[]} inputs Markup.
 * @returns {HTMLElement[]} The inputs.
 */
function page(inputs) {
    document.body.innerHTML = '<form id="responseform">' + inputs.map((html, i) =>
        `<div class="que stack" id="que${i + 1}">${html}<button type="submit" name="q1:${i + 1}_-submit">Check</button></div>`
    ).join('') + '</form>';
    document.getElementById('responseform').addEventListener('submit', (e) => e.preventDefault());
    return Array.from(document.querySelectorAll('[name*="_ans1"]'));
}
const multi = (slot, value, type = 'textarea') =>
    `<textarea name="q1:${slot}_ans1" id="q1:${slot}_ans1" data-stack-input-type="${type}">${value}</textarea>`;
const single = (slot, value, more = '') =>
    `<input type="text" name="q1:${slot}_ans1" id="q1:${slot}_ans1" value="${value}" data-stack-input-type="algebraic" ${more}>`;

const steps = () => Array.from(document.querySelectorAll('.sme-equiv-row'));
const fieldsOf = (root) => Array.from(root.querySelectorAll('.mq-editable-field')).map((el) => MQ(el));
const lines = () => steps().map((row) => fieldsOf(row).map((f) => f.latex()));
const active = () => steps().findIndex((row) => row.classList.contains('sme-equiv-row-active'));
const wrapOf = (row, n = 0) => row.querySelectorAll('.sme-equiv-mqwrap')[n];

/** A key as the browser sends it to MathQuill's hidden textarea; false when it was cancelled. */
function key(wrap, name) {
    return wrap.querySelector('textarea').dispatchEvent(
        new KeyboardEvent('keydown', {key: name, bubbles: true, cancelable: true}));
}

// The editors watch the page for new questions as long as it is open; each test is a page of its own.
const RealObserver = window.MutationObserver;
let observers = [];
window.MutationObserver = class extends RealObserver {
    /** @param {Function} callback Callback. */
    constructor(callback) {
        super(callback);
        observers.push(this);
    }
};

beforeEach(() => {
    observers.forEach((observer) => observer.disconnect());
    observers = [];
    window.localStorage.clear();
    log = [];
    loadModules();
});
afterEach(() => {
    delete window.M;
});

describe('a multi-line answer', () => {
    /**
     * An editor on a textarea.
     *
     * @param {string} value Stored answer.
     * @param {string} [type] STACK input type.
     * @param {Object} [more] Context.
     * @returns {Promise<HTMLElement>} The textarea.
     */
    async function open(value, type = 'textarea', more = {}) {
        const [ta] = page([multi(1, value, type)]);
        modules.textarea.init(context(more));
        await settle();
        expect(ta.classList.contains(HIDDEN)).toBe(true);
        return ta;
    }

    test('Backspace and Delete remove a line only when it was empty before, and keep the last one', async() => {
        window.M = {cfg: {developerdebug: true}};
        const said = jest.spyOn(window.console, 'log').mockImplementation(() => undefined);
        const ta = await open('a\nb\nc');
        expect(lines()).toEqual([['a'], ['b'], ['c']]);
        // Another key, and a line with content: MathQuill's business.
        expect(key(wrapOf(steps()[1]), 'x')).toBe(true);
        key(wrapOf(steps()[1]), 'Delete');
        expect(steps().length).toBe(3);

        const second = fieldsOf(steps()[1])[0];
        second.latex('');
        expect(key(wrapOf(steps()[1]), 'Delete')).toBe(false);
        expect(lines()).toEqual([['a'], ['c']]);
        expect(active()).toBe(1);
        expect(ta.value).toBe('a\nc');

        fieldsOf(steps()[1])[0].latex('');
        expect(key(wrapOf(steps()[1]), 'Backspace')).toBe(false);
        expect(active()).toBe(0);
        fieldsOf(steps()[0])[0].latex('');
        key(wrapOf(steps()[0]), 'Backspace');
        key(wrapOf(steps()[0]), 'Delete');
        expect(steps().length).toBe(1);
        steps()[0].querySelector('.sme-equiv-del').click();
        expect(steps().length).toBe(1);
        expect(said.mock.calls.flat().join('\n')).toContain('removed step 1, 2 left');
        said.mockRestore();
    });

    test('the buttons of a line: a copy below it, the line removed, the focus next to it', async() => {
        const ta = await open('a\nb');
        // "+" of the second line while the cursor is in the first one.
        fieldsOf(steps()[0])[0].focus();
        steps()[1].querySelector('.sme-equiv-subadd').click();
        expect(lines()).toEqual([['a'], ['b'], ['b']]);
        expect(active()).toBe(2);
        // "+" of the line the cursor is in.
        steps()[2].querySelector('.sme-equiv-subadd').click();
        expect(steps().length).toBe(4);
        expect(steps().map((row) => row.querySelector('.sme-equiv-num').textContent)).toEqual(['1', '2', '3', '4']);
        steps()[3].querySelector('.sme-equiv-del').click();
        steps()[0].querySelector('.sme-equiv-del').click();
        expect(lines()).toEqual([['b'], ['b']]);
        expect(active()).toBe(0);
        await settle();
        expect(ta.value).toBe('b\nb');
    });

    test('a click and the focus make a line the active one; the toolbar writes into it', async() => {
        const ta = await open('a\nb');
        wrapOf(steps()[1]).click();
        expect(active()).toBe(1);
        fieldsOf(steps()[1])[0].moveToRightEnd();
        document.querySelector('.sme-tb-btn[title="plus"]').click();
        wrapOf(steps()[1]).dispatchEvent(new Event('keyup', {bubbles: true}));
        fieldsOf(steps()[1])[0].typedText('c');
        await settle();
        expect(ta.value).toBe('a\nb+c');
        // A sync that is still due is not lost on Check, and nothing is written twice.
        fieldsOf(steps()[1])[0].typedText('d');
        Bridge.flushAll();
        expect(ta.value).toMatch(/^a\nb\+c\*?d$/);
        await settle();
    });

    test('an equation system of a step: its rows, and what removes one', async() => {
        const ta = await open('x=1 nounand y=2\nz=3', 'equiv');
        expect(lines()).toEqual([['x=1', 'y=2'], ['z=3']]);
        const first = () => steps()[0];
        expect(first().querySelector('.sme-equiv-system-brace')).not.toBeNull();
        // "+" while the cursor is in another step: after the last row, as a copy of it.
        fieldsOf(steps()[1])[0].focus();
        first().querySelector('.sme-equiv-subadd').click();
        expect(lines()[0]).toEqual(['x=1', 'y=2', 'y=2']);
        // "+" in the first row: right after it.
        fieldsOf(first())[0].focus();
        first().querySelector('.sme-equiv-subadd').click();
        expect(lines()[0]).toEqual(['x=1', 'x=1', 'y=2', 'y=2']);
        // Backspace: a row with content stays, an empty one goes; Delete removes no row of a system.
        key(wrapOf(first(), 1), 'Backspace');
        fieldsOf(first())[1].latex('');
        key(wrapOf(first(), 1), 'Delete');
        expect(lines()[0].length).toBe(4);
        expect(key(wrapOf(first(), 1), 'Backspace')).toBe(false);
        first().querySelectorAll('.sme-equiv-subdel')[2].click();
        expect(lines()[0]).toEqual(['x=1', 'y=2']);
        first().querySelectorAll('.sme-equiv-subdel')[1].click();
        // One row left: no brace, and its button removes nothing.
        expect(lines()[0]).toEqual(['x=1']);
        expect(first().querySelector('.sme-equiv-system-brace')).toBeNull();
        first().querySelector('.sme-equiv-subdel').click();
        expect(lines()[0]).toEqual(['x=1']);
        await settle();
        expect(ta.value).toBe('x=1\nz=3');
    });

    test('a value a script writes: read into the rows, with the focus only where it was', async() => {
        const ta = await open('a\nb');
        const write = (value) => {
            ta.value = value;
            ta.dispatchEvent(new Event('change'));
        };
        document.activeElement.blur();
        write('x\ny\nz');
        expect(lines()).toEqual([['x'], ['y'], ['z']]);
        expect(document.querySelector('.sme-equiv-wrap').contains(document.activeElement)).toBe(false);
        fieldsOf(steps()[2])[0].focus();
        // Something of the student is still waiting: the new value wins.
        fieldsOf(steps()[2])[0].typedText('1');
        write('u');
        expect(lines()).toEqual([['u']]);
        expect(document.querySelector('.sme-equiv-wrap').contains(document.activeElement)).toBe(true);
        await settle();
        expect(ta.value).toBe('u');
        write('');
        expect(lines()).toEqual([['']]);
    });

    test('a textarea that is locked while the editor is on comes back as it is', async() => {
        const ta = await open('a\nb');
        fieldsOf(steps()[0])[0].typedText('1');
        ta.setAttribute('data-other', 'x');
        ta.readOnly = true;
        await settle();
        expect(ta.classList.contains(HIDDEN)).toBe(false);
        expect(document.querySelector('.sme-equiv-wrap')).toBeNull();
        expect(ta.value).toBe('a\nb');
        ta.value = 'from the script';
        ta.dispatchEvent(new Event('change'));
        Bridge.flushAll();
        expect(ta.value).toBe('from the script');
        // Unlocked and locked again: nothing of the editor is left to react.
        ta.readOnly = false;
        ta.disabled = true;
        await settle(20);
        expect(ta.value).toBe('from the script');
    });

    test('which textarea gets an editor, and whether it can be switched off', async() => {
        const kinds = [
            multi(1, 'a'), multi(2, 'b'), multi(3, 'c'), multi(4, 'd').replace('<textarea', '<textarea readonly'),
            multi(5, 'e').replace('<textarea', '<textarea disabled'), multi(6, 'f', 'freetext'),
        ];
        const inputs = page(kinds);
        const ctx = context({slotEnabled: {1: true, 2: false}, defaultEnabled: false, slotInputMethods: {1: {allowed: ['softkeyboard'], start: 'softkeyboard'}}});
        modules.textarea.attach(ctx);
        await settle();
        expect(inputs.map((el) => el.classList.contains(HIDDEN))).toEqual([true, false, false, false, false, false]);
        expect(document.querySelectorAll('.sme-toggle-input').length).toBe(0);
        // A second pass changes nothing; one with another default takes the rest.
        modules.textarea.attach(ctx);
        expect(document.querySelectorAll('.sme-equiv-wrap').length).toBe(1);
        modules.textarea.attach(context({slotEnabled: {}, defaultInputMethods: {allowed: ['softkeyboard'], start: 'softkeyboard'}}));
        await settle();
        expect(inputs.map((el) => el.classList.contains(HIDDEN))).toEqual([true, true, true, false, false, false]);
        expect(document.querySelectorAll('.sme-toggle-input').length).toBe(0);
    });

    test.each([
        ['nothing but empty rows', '()nounand()', [['']]],
        ['an empty row beside an equation', '(x=1)nounand()', [['x=1']]],
        ['brackets around brackets', '((x=1))nounand(y=2)', [['x=1', 'y=2']]],
        ['brackets that belong to the equation', '(a)=(b)nounand(y=2)', [['(a)=(b)', 'y=2']]],
        ['the word inside a name', 'xnounand=1', 1],
        ['the word at the start of a name', 'nounandy=1', 1],
        ['the word in brackets', 'f(a nounand b)=c', 1],
    ])('the rows of a stored system: %s', async(name, value, rows) => {
        const ta = await open(value, 'equiv');
        if (typeof rows === 'number') {
            expect(lines().map((row) => row.length)).toEqual([rows]);
        } else {
            expect(lines()).toEqual(rows);
        }
        // Read, not rewritten.
        expect(ta.value).toBe(value);
    });

    test.each([
        ['(x=1) and (y=2)', ['x=1', 'y=2']],
        ['(x=1)nounand(y=2)', ['x=1', 'y=2']],
        ['(x=)nounand(y=2)', ['x=', 'y=2']],
        ['(x=) and (y=2)', null],
        ['(x=1] and (y=2)', null],
        ['(x=1) and (y=2', null],
        ['x=1', null],
        ['', null],
        [undefined, null],
    ])('a line as a state of an equation system: %j', (line, parts) => {
        expect(modules.textarea.systemParts(line)).toEqual(parts);
    });

    test('the size of the choosers: the slot\'s own, else the site\'s', async() => {
        const seen = [];
        const real = loadAmd('editor_session', {'jquery': $});
        const session = Object.assign({}, real, {
            create: (spec) => {
                seen.push(spec.maxdimension);
                return real.create(spec);
            },
        });
        const textarea = loadAmd('textarea_fields', {
            'jquery': $, 'core/str': strStub, 'local_stackmatheditor/stack_bridge': Bridge,
            'local_stackmatheditor/editor_session': session,
        });
        page([multi(1, 'a'), multi(2, 'b')]);
        textarea.attach(context({slotMaxDimension: {1: 3}, maxDimension: 5}));
        await settle();
        page([multi(1, 'a')]);
        textarea.attach(context({slotMaxDimension: undefined, maxDimension: undefined}));
        await settle();
        expect(seen).toEqual([3, 5, 0]);
    });

    test('locked and submitted in one go: the editor writes nothing over the answer', async() => {
        const ta = await open('a\nb');
        fieldsOf(steps()[0])[0].typedText('1');
        ta.readOnly = true;
        // The page submits before the browser has reported the change of the attribute.
        Bridge.flushAll();
        expect(ta.value).toBe('a\nb');
        await settle();
        expect([ta.value, ta.classList.contains(HIDDEN)]).toEqual(['a\nb', false]);
        expect(document.querySelector('.sme-equiv-wrap')).toBeNull();
    });

    test('the toolbar after the active row of a system is gone', async() => {
        const ta = await open('x=1 nounand y=2 nounand z=3', 'equiv');
        const step = steps()[0];
        fieldsOf(step)[2].focus();
        document.activeElement.blur();
        step.querySelectorAll('.sme-equiv-subdel')[2].click();
        expect(lines()).toEqual([['x=1', 'y=2']]);
        document.querySelector('.sme-tb-btn[title="plus"]').click();
        await settle();
        expect(lines()[0].filter((row) => row.indexOf('+') !== -1).length).toBe(1);
        expect(ta.value).toMatch(/^\(.*\)nounand\(.*\)$/);
    });

    test('a question that replaces another one gets its editor', async() => {
        await open('a');
        document.getElementById('que1').innerHTML = multi(1, 'p\nq');
        document.getElementById('que1').append('text only');
        await settle(400);
        expect(lines()).toEqual([['p'], ['q']]);
        await settle(100);
        expect(document.querySelectorAll('.sme-equiv-wrap').length).toBe(1);
    });

    test.each([
        [{c: 1, s: 0}, 'index', 'x1 is an index'],
        [{c: 1, s: 5}, 'line', 'x1 is x times 1'],
        [{c: 0, s: 0}, null, ''],
    ])('the index rule %j is explained to the student', async(rule, state, text) => {
        await open('x1', 'textarea', {slotSubscripts: {1: {ans1: rule}}, subscriptsUsage: 1});
        const hint = document.querySelector('.sme-subscripts-hint');
        expect(hint ? hint.textContent : '').toBe(text);
        expect(document.querySelector('.sme-equiv-wrap').getAttribute('data-sme-subscripts')).toBe(state);
    });
});

describe('a relation system in a one-line answer', () => {
    const rows = () => Array.from(document.querySelectorAll('.sme-system-row'));
    const row = () => rows().findIndex((el) => el.classList.contains('sme-system-row-active'));

    /** An editor on "x=1 and y=2". */
    async function open(value = '(x=1) nounand (y=2)', more = {}) {
        const [input] = page([single(1, value)]);
        modules.input.init(context(more));
        await settle();
        expect(input.classList.contains(HIDDEN)).toBe(true);
        return input;
    }

    test('rows are clicked, added and removed; one stays', async() => {
        const input = await open();
        expect(rows().length).toBe(2);
        expect(row()).toBe(0);
        rows()[1].querySelector('.sme-system-mqwrap').click();
        expect(row()).toBe(1);
        fieldsOf(rows()[1])[0].moveToRightEnd();
        document.querySelector('.sme-tb-btn[title="plus"]').click();
        fieldsOf(rows()[1])[0].typedText('3');
        await settle();
        expect(input.value).toBe('(x=1)nounand(y=2+3)');

        document.querySelector('.sme-system-add').click();
        expect(rows().length).toBe(3);
        fieldsOf(rows()[2])[0].typedText('z=4');
        await settle();
        expect(input.value).toBe('(x=1)nounand(y=2+3)nounand(z=4)');
        // Removing the last row, then the first: the focus goes to the row that is there.
        rows()[2].querySelector('.sme-system-del').click();
        expect(document.activeElement.closest('.sme-system-row')).toBe(rows()[1]);
        rows()[0].querySelector('.sme-system-del').click();
        expect(rows().length).toBe(1);
        expect(document.activeElement.closest('.sme-system-row')).toBe(rows()[0]);
        rows()[0].querySelector('.sme-system-del').click();
        expect(rows().length).toBe(1);
        await settle();
        expect(input.value).toBe('(y=2+3)');
    });

    test('Enter in a row stays a signal and changes nothing', async() => {
        const input = await open();
        const signals = [];
        input.addEventListener('stackmatheditor:enter', (e) => signals.push(e.detail.inputType));
        key(rows()[0].querySelector('.sme-system-mqwrap'), 'Enter');
        expect(rows().length).toBe(2);
        expect(input.value).toBe('(x=1) nounand (y=2)');
        expect(signals.length).toBeLessThanOrEqual(1);
    });

    test.each([
        ['(x<=1) nounand (y>=2)', 2],
        ['x#1 nounand y>2', 2],
        ['x#=1 nounand y~=2 nounand z<0', 3],
        ['(a=1) nounand (b)', 0],
        ['xnounandy=2', 0],
        ['f(x=1 nounand y=2)', 0],
        ['(a=1) nounandb (c=2)', 0],
        ['nounand x=1 nounand y=2', 2],
        ['x=1 nounand', 0],
        ['(a=1)+(b=2) nounand c=3', 0],
        ['(a=1)+(b) nounand c=3', 0],
    ])('%s: %i rows', async(value, count) => {
        page([single(1, value.replace(/</g, '&lt;'))]);
        modules.input.init(context());
        await settle();
        expect(rows().length).toBe(count);
    });
});

describe('a one-line answer', () => {
    test('what is no answer field gets no editor', async() => {
        document.body.innerHTML = '<form id="responseform"><div class="que stack">'
            + '<div class="sme-input-wrap"><input type="text" name="q1:1_ans1" class="algebraic" id="a"></div>'
            + '<input type="checkbox" name="q1:2_ans1" class="algebraic" id="b">'
            + '<input type="text" name="q1:3_ans1" class="algebraic" id="c" readonly>'
            + '<input type="text" name="q1:4_ans1" class="algebraic" id="d" disabled>'
            + '<input type="text" name="q1:5_ans1" class="other" id="e">'
            + '<input type="text" name="q1:6_ans1" data-stack-input-type="singlechar" id="f">'
            + '<input name="q1:7_ans1" class="algebraic" id="q1:7_ans1">'
            + '</div></form>';
        modules.input.init(context());
        await settle();
        const hidden = Array.from(document.querySelectorAll('.' + HIDDEN)).map((el) => el.id);
        expect(hidden).toEqual(['q1:7_ans1']);
        expect(log.join('\n')).toContain('Skipping read-only input: q1:3_ans1');
        expect(log.join('\n')).toContain('Leaving foreign input alone: q1:6_ans1 (type=singlechar');
    });

    test('a page without a STACK input', () => {
        document.body.innerHTML = '<p>nothing</p>';
        modules.input.attach(context());
        expect(log).toEqual(['No supported input fields found']);
    });

    test('per slot: on or off, the size of the choosers, the switch', async() => {
        const inputs = page([single(1, 'a'), single(2, 'b'), single(3, 'c')]);
        modules.input.attach(context({
            slotEnabled: {1: true, 2: false}, defaultEnabled: true, slotMaxDimension: {1: 3},
            slotInputMethods: {1: {allowed: ['softkeyboard'], start: 'softkeyboard'}},
        }));
        await settle();
        expect(inputs.map((el) => el.classList.contains(HIDDEN))).toEqual([true, false, true]);
        expect(document.querySelectorAll('.sme-toggle-input').length).toBe(1);
        expect(document.querySelector('#que3 .sme-toggle-input')).not.toBeNull();
    });

    test('a click beside the formula focuses it', async() => {
        page([single(1, 'a')]);
        modules.input.attach(context());
        await settle();
        document.querySelector('.sme-mq-container').click();
        expect(document.querySelector('.sme-mq-container').contains(document.activeElement)).toBe(true);
    });

    test.each([
        [{c: 1, s: 0}, 'x1 is an index'],
        [{c: 1, s: 5}, 'x1 is x times 1'],
    ])('the index rule %j is explained after a description the field already has', async(rule, text) => {
        page([single(1, 'x1')]);
        modules.input.attach(context({slotSubscripts: {1: {ans1: rule}}, subscriptsUsage: 1}));
        await settle();
        const box = document.querySelector('.sme-mq-container');
        expect(box.getAttribute('title')).toBe(text);
        expect(document.getElementById(box.getAttribute('aria-describedby').split(' ').pop()).textContent).toBe(text);
    });

    test('a calculation to complete says so; one of another usage does not', async() => {
        const mode = {slotInputModes: {1: {ans1: {mode: 'chain', template: 'a+b ='}}}};
        page([single(1, '')]);
        modules.input.attach(context(Object.assign({subscriptsUsage: 1}, mode)));
        await settle();
        expect(document.querySelector('.sme-chain-hint').textContent).toBe('complete the calculation');
        loadModules();
        page([single(1, '')]);
        modules.input.attach(context(Object.assign({subscriptsUsage: 2}, mode)));
        await settle();
        expect(document.querySelector('.sme-chain-hint')).toBeNull();
    });
});
