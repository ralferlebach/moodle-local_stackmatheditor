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
 * The answers of a page with an input method (1.5): the list to choose from, the plain input, a method that
 * fails, and lines and equation systems worked by commands and undone again - with the real fields.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const $ = require('jquery');
const {mathquill, definitions} = require('./method_harness');
const {loadAmd} = require('./amd_loader');

const STRINGS = {};
['inputmethod_choice', 'inputmethod_none', 'toggle_editor', 'toggle_editor_on', 'toggle_editor_off', 'inputmethod_failed',
    'lines_hint_equiv', 'lines_hint_textarea', 'lines_hint_systems'].forEach((key) => {
    STRINGS[key] = `${key} {a}`;
});

jest.setTimeout(40000);

const GROUPS = {};
['basic_operators', 'power_root', 'matrix_operators'].forEach((key) => {
    GROUPS[key] = true;
});

let Methods;
let fields;
let host;

beforeEach(() => {
    window.localStorage.clear();
    mathquill();
    const strings = {get_string: () => Promise.resolve(''), // eslint-disable-line camelcase
        get_strings: (list) => Promise.resolve(list.map(() => ''))}; // eslint-disable-line camelcase
    const deps = {jquery: $, 'core/str': strings};
    ['stack_bridge', 'input_methods', 'editor_toggle'].forEach((name) => {
        deps[`local_stackmatheditor/${name}`] = loadAmd(name, deps);
    });
    Methods = deps['local_stackmatheditor/input_methods'];
    fields = [loadAmd('input_fields', deps), loadAmd('textarea_fields', deps)];
    host = null;
});

const settle = (ms = 350) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One STACK question with one input and the method "probe", which hands its host to the test.
 *
 * @param {string} type 'line', 'textarea' or 'equiv'.
 * @param {string} value Stored answer.
 * @param {Object} [spec] {methods, module, modes}.
 * @returns {Promise<Object>} Page.
 */
async function page(type, value, spec = {}) {
    const name = 'q1:1_ans1';
    document.body.innerHTML = '<form id="responseform"><div class="que stack"><div class="formulation">'
        + (type === 'line' ? `<input type="text" name="${name}" id="${name}" data-stack-input-type="algebraic">`
            : `<textarea name="${name}" id="${name}" data-stack-input-type="${type}"></textarea>`)
        + '</div></div></form>';
    const input = document.getElementById(name);
    input.value = value;
    const ctx = {
        MQ: mathquill(), defs: definitions({strings: STRINGS}), slotConfigs: {}, instanceDefaults: GROUPS,
        slotVarModes: {}, instanceVarMode: 'stack', isCommaDecimal: () => false, localeComma: false,
        extractSlot: () => '1', slotEnabled: null, defaultEnabled: true, maxDimension: 5, slotMaxDimension: {},
        slotInputModes: spec.modes || {}, slotSubscripts: spec.subscripts || {}, dbg: () => undefined
    };
    Methods.configure(ctx, {inputMethods: {softkeyboard: {label: 'Soft keyboard'}, probe: {label: 'Probe'}},
        slotInputMethods: {1: spec.methods || {allowed: ['none', 'softkeyboard', 'probe'], start: 'probe'}}});
    Methods.register('probe', spec.module || {create: (given) => {
        host = given;
        return {};
    }});
    fields.forEach((module) => module.attach(ctx));
    await settle();
    const que = document.querySelector('.que');
    return {
        input, que, select: que.querySelector('.sme-method-select'),
        latex: () => Array.from(que.querySelectorAll('.mq-editable-field')).map((el) => mathquill()(el).latex()),
        focus: (index) => mathquill()(que.querySelectorAll('.mq-editable-field')[index]).focus(),
        choose: async(method) => {
            const select = que.querySelector('.sme-method-select');
            select.value = method;
            select.dispatchEvent(new Event('change', {bubbles: true}));
            await settle(30);
        },
        row: async(action) => {
            const result = host.execute({type: 'row', action});
            await settle();
            return result.ok;
        },
        edit: async(action) => {
            host.execute({type: 'edit', action});
            await settle();
        },
        value: () => input.value.replace(/ /g, '')
    };
}

describe('the choice at a field', () => {
    test('a list for two methods; the choice works here at once and is remembered', async() => {
        const it = await page('line', 'x+1');
        expect(Array.from(it.select.options).map((option) => [option.value, option.textContent])).toEqual([
            ['none', 'inputmethod_none {a}'], ['softkeyboard', 'Soft keyboard'], ['probe', 'Probe']]);
        expect(it.que.querySelector(`label[for="${it.select.id}"]`)).not.toBeNull();
        expect(it.select.value).toBe('probe');
        await it.choose('softkeyboard');
        expect(it.que.querySelectorAll('.sme-tb-btn').length).toBeGreaterThan(0);
        expect(Methods.remembered()).toBe('softkeyboard');
        await it.choose('none');
        expect(it.input.classList.contains('sme-original-hidden')).toBe(false);
        expect(it.que.querySelector('.sme-input-wrap').classList.contains('sme-hidden')
            || !!it.que.querySelector('.sme-hidden')).toBe(true);
        it.input.value = 'x+2';
        await it.choose('probe');
        expect(it.latex()).toEqual(['x+2']);
        expect(it.input.classList.contains('sme-original-hidden')).toBe(true);
        expect(it.que.querySelector('.sme-toolbar')).toBeNull();
        expect(it.value()).toBe('x+2');
    });

    test('a switch for one method, nothing where there is nothing to choose', async() => {
        const one = await page('line', 'x', {methods: {allowed: ['none', 'softkeyboard'], start: 'softkeyboard'}});
        expect(one.select).toBeNull();
        expect(one.que.querySelector('[role="switch"]').checked).toBe(true);
        const fixed = await page('line', 'x', {methods: {allowed: ['softkeyboard'], start: 'softkeyboard'}});
        expect(fixed.que.querySelector('[role="switch"], .sme-method-select')).toBeNull();
        expect(fixed.latex()).toEqual(['x']);
    });

    test.each(['line', 'textarea', 'equiv'])('%s: without a method it is the plain STACK input', async(type) => {
        const it = await page(type, 'x', {methods: {allowed: ['none'], start: 'none'}});
        expect(it.latex()).toEqual([]);
        expect(it.input.classList.contains('sme-original-hidden')).toBe(false);
        expect(it.input.value).toBe('x');
    });

    test.each(['line', 'textarea'])('%s: "none" at the start shows the input; the editor comes on demand', async(type) => {
        const it = await page(type, 'x', {methods: {allowed: ['none', 'softkeyboard', 'probe'], start: 'none'}});
        expect(it.select.value).toBe('none');
        expect(it.input.classList.contains('sme-original-hidden')).toBe(false);
        await it.choose('probe');
        expect(it.latex()).toEqual(['x']);
        expect(it.input.value).toBe('x');
    });

    test.each([
        ['line', 'x+1'], ['line', '(x=1) nounand (y=2)'], ['textarea', 'x=1\ny=2'], ['equiv', 'x=1\nx=2']
    ])('%s %j: a method that fails without the toolbar leaves the STACK input and the answer', async(type, value) => {
        const it = await page(type, value, {methods: {allowed: ['probe'], start: 'probe'}, module: {create: () => {
            throw new Error('broken');
        }}});
        expect(it.input.classList.contains('sme-original-hidden')).toBe(false);
        expect(it.input.value).toBe(value);
    });
});

describe('undo and the choice', () => {
    const insert = (id) => ({type: 'insert', id});

    /**
     * A command, and the value STACK has when the field has settled.
     *
     * @param {Object} it Page.
     * @param {Object} command Command.
     * @returns {Promise<string>} Value.
     */
    async function after(it, command) {
        expect(host.execute(command).ok).toBe(true);
        await settle();
        return it.input.value;
    }

    test('back and forth give STACK the same values: sign, fraction, matrix, held states', async() => {
        const it = await page('line', '');
        it.focus(0);
        const values = [it.input.value];
        for (const command of [{type: 'text', text: 'x+'}, insert('basic_operators:\\frac{}{}'), {type: 'text', text: '1'},
            {type: 'move', to: 'down'}, {type: 'text', text: '2'}, {type: 'move', to: 'end'}, {type: 'text', text: '+'},
            {type: 'matrix', rows: 2, columns: 2}, {type: 'text', text: '7'}]) {
            const value = await after(it, command);
            if (value !== values[values.length - 1]) {
                values.push(value);
            }
        }
        // An unfinished fraction and an unfinished matrix are held (#137): not empty, and not a part of the answer.
        expect(values.length).toBeGreaterThan(6);
        const back = [it.input.value];
        while (host.state().undo) {
            const value = await after(it, {type: 'edit', action: 'undo'});
            if (value !== back[0]) {
                back.unshift(value);
            }
        }
        expect(back).toEqual(values);
        const forth = [it.input.value];
        while (host.state().redo) {
            const value = await after(it, {type: 'edit', action: 'redo'});
            if (value !== forth[forth.length - 1]) {
                forth.push(value);
            }
        }
        expect(forth).toEqual(values);
    });

    test.each([
        ['line', 'a*7', ['a*77', 'a*771', 'a*77', 'a*7', 'a*77', 'a*771']], ['line', '12', ['127', '1271', '127', '12', '127', '1271']],
        ['line', 'x-3', ['x-37', 'x-371', 'x-37', 'x-3', 'x-37', 'x-371']],
        ['line', '1.5', ['1.57', '1.571', '1.57', '1.5', '1.57', '1.571']],
        ['textarea', 'x=1', ['x=17', 'x=171', 'x=17', 'x=1', 'x=17', 'x=171']],
        ['equiv', 'x=1', ['x=17', 'x=171', 'x=17', 'x=1', 'x=17', 'x=171']]
    ])('%s "%s": where only the digits at the end change, STACK gets them, too', async(type, start, values) => {
        // MathQuill exchanges such digits without a word to anybody (updateLatexMathEfficiently).
        const it = await page(type, start);
        it.focus(0);
        host.execute({type: 'move', to: 'end'});
        const seen = [];
        for (const digit of ['7', '1']) {
            host.execute({type: 'text', text: digit});
            await settle();
            seen.push(it.value());
        }
        for (const action of ['undo', 'undo', 'redo', 'redo']) {
            await it.edit(action);
            seen.push(it.value());
        }
        expect(seen).toEqual(values);
    });

    test('a proposal that changes only the digits at the end is written, too', async() => {
        const it = await page('line', '12');
        it.focus(0);
        expect(host.propose('17', false).ok).toBe(true);
        const accept = Array.from(it.que.querySelectorAll('.sme-proposal button, .sme-proposal-accept'))[0];
        accept.click();
        await settle();
        expect([it.latex(), it.value()]).toEqual([['17'], '17']);
        await it.edit('undo');
        expect(it.value()).toBe('12');
    });

    test('a digit that became an index is taken back and brought again', async() => {
        const it = await page('line', '', {subscripts: {1: {ans1: {c: 1, s: 1}}}});
        it.focus(0);
        await after(it, {type: 'text', text: 'x'});
        await after(it, {type: 'text', text: '1'});
        expect(it.latex()[0]).toBe('x_{1}');
        const indexed = it.input.value;
        while (host.state().undo) {
            await after(it, {type: 'edit', action: 'undo'});
        }
        expect(it.input.value).toBe('');
        while (host.state().redo) {
            await after(it, {type: 'edit', action: 'redo'});
        }
        expect(it.input.value).toBe(indexed);
    });

    test.each([
        ['line', '', [insert('basic_operators:\\frac{}{}'), {type: 'text', text: '1'}]],
        ['line', '', [{type: 'matrix', rows: 2, columns: 2}, {type: 'text', text: '1'}]],
        ['line', '(x=1) nounand (y=2)', [{type: 'row', action: 'equation'}, {type: 'text', text: '+'}]],
        ['textarea', 'x=1\ny=2', [{type: 'row', action: 'below'}, {type: 'text', text: 'z='}]],
    ])('%s %j: another method keeps an unfinished answer, its value and its history', async(type, value, commands) => {
        const it = await page(type, value);
        it.focus(0);
        for (const command of commands) {
            await after(it, command);
        }
        const latex = it.latex();
        const sent = it.input.value;
        for (const method of ['softkeyboard', 'probe']) {
            await it.choose(method);
            await settle();
            expect([it.latex(), it.input.value]).toEqual([latex, sent]);
        }
        it.focus(0);
        while (host.state().undo) {
            await after(it, {type: 'edit', action: 'undo'});
        }
        expect(it.value()).toBe(value.replace(/ /g, ''));
    });
});

describe('lines', () => {
    test('textarea: new, above, below, delete, and all of it undone', async() => {
        const it = await page('textarea', 'x=1\ny=2');
        it.focus(0);
        expect(host.state()).toMatchObject({lines: true, equations: false, deleteline: true, deleteequation: false});
        expect(await it.row('new')).toBe(true);
        expect(it.value()).toBe('x=1\nx=1\ny=2');
        expect(await it.row('below')).toBe(true);
        host.execute({type: 'text', text: 'z=3'});
        await settle();
        expect(it.value()).toBe('x=1\nx=1\nz=3\ny=2');
        expect(await it.row('delete')).toBe(true);
        expect(it.value()).toBe('x=1\nx=1\ny=2');
        it.focus(0);
        expect(await it.row('above')).toBe(true);
        expect(it.latex()).toHaveLength(4);
        expect(await it.row('equation')).toBe(false);
        expect(await it.row('deleteequation')).toBe(false);
        await it.edit('undo');
        await it.edit('undo');
        expect(it.value()).toBe('x=1\nx=1\nz=3\ny=2');
        for (let i = 0; i < 6; i++) {
            await it.edit('undo');
        }
        expect(it.value()).toBe('x=1\ny=2');
        expect(host.state().undo).toBe(false);
        await it.edit('redo');
        expect(it.value()).toBe('x=1\nx=1\ny=2');
    });

    test('the last line stays', async() => {
        const it = await page('textarea', 'x');
        it.focus(0);
        expect(await it.row('delete')).toBe(false);
        expect(it.latex()).toEqual(['x']);
    });

    test('equiv: equations of a step, and the way through all rows with up and down', async() => {
        const it = await page('equiv', 'x=1\ny=2');
        it.focus(0);
        expect(host.state()).toMatchObject({lines: true, equations: true});
        expect(await it.row('equation')).toBe(true);
        host.execute({type: 'text', text: '0'});
        await settle();
        expect(it.latex()).toEqual(['x=1', 'x=10', 'y=2']);
        expect(it.value()).toMatch(/nounand/);
        const marks = [];
        ['down', 'down', 'up', 'up', 'up'].forEach((to) => {
            host.execute({type: 'move', to});
            host.execute({type: 'text', text: '7'});
            marks.push(it.latex().map((latex) => (latex.match(/7/g) || []).length));
        });
        expect(marks).toEqual([[0, 0, 1], [0, 0, 2], [0, 1, 2], [1, 1, 2], [2, 1, 2]]);
        for (let i = 0; i < 5; i++) {
            await it.edit('undo');
        }
        it.focus(1);
        expect(await it.row('deleteequation')).toBe(true);
        expect(it.latex()).toEqual(['x=1', 'y=2']);
        await it.edit('undo');
        expect(it.latex()).toHaveLength(3);
    });
});

describe('an equation system in one input', () => {
    test('equations are added, deleted, passed through and undone', async() => {
        const it = await page('line', '(x=1) nounand (y=2)');
        expect(it.latex()).toEqual(['x=1', 'y=2']);
        it.focus(0);
        expect(host.state()).toMatchObject({lines: false, equations: true, deleteequation: true});
        expect(await it.row('equation')).toBe(true);
        expect(it.latex()).toEqual(['x=1', 'x=1', 'y=2']);
        host.execute({type: 'text', text: '3'});
        await settle();
        expect(it.latex()[1]).toBe('x=13');
        host.execute({type: 'move', to: 'down'});
        host.execute({type: 'text', text: '4'});
        host.execute({type: 'move', to: 'down'});
        await settle();
        expect(it.latex()).toEqual(['x=1', 'x=13', 'y=24']);
        expect(it.value()).toMatch(/x=13.*y=24/);
        expect(await it.row('deleteequation')).toBe(true);
        expect(it.latex()).toEqual(['x=1', 'x=13']);
        expect(await it.row('new')).toBe(false);
        for (let i = 0; i < 6; i++) {
            await it.edit('undo');
        }
        expect(it.latex()).toEqual(['x=1', 'y=2']);
        expect(it.value()).toMatch(/x=1.*y=2/);
        await it.edit('redo');
        expect(it.latex()).toEqual(['x=1', 'x=1', 'y=2']);
    });
});
