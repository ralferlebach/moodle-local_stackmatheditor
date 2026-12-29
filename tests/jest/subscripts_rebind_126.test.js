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
 * #126 AK10/D01: a field swapped into the page later learns its index rule from its question
 * usage (Subscripts.rebind, the web service local_stackmatheditor_get_subscripts), instead of
 * staying "off" when the usage can say what the slot holds now. A usage that cannot be asked
 * about (no access, an error, a slot it does not have) leaves the field "off" and says so.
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

const strStub = {
    // eslint-disable-next-line camelcase
    get_string: () => Promise.resolve(''),
    // eslint-disable-next-line camelcase
    get_strings: (list) => Promise.resolve(list.map(() => '')),
};

let Bridge;
let InputFields;
let TextareaFields;
let Toggle;

/**
 * Fresh modules sharing one bridge, as RequireJS loads them on a page.
 */
function loadModules() {
    Bridge = loadAmd('stack_bridge');
    Toggle = loadAmd('editor_toggle');
    const deps = {
        'jquery': $,
        'core/str': strStub,
        'local_stackmatheditor/stack_bridge': Bridge,
        'local_stackmatheditor/editor_toggle': Toggle,
    };
    InputFields = loadAmd('input_fields', deps);
    TextareaFields = loadAmd('textarea_fields', deps);
}

/**
 * The shared context mathquill_init builds.
 *
 * @returns {Object} Context.
 */
function context() {
    return {
        MQ: window.MathQuill.getInterface(2),
        defs: loadDefinitions(),
        slotConfigs: {},
        instanceDefaults: {},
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
        allowStudentToggle: true,
        slotStudentToggle: {},
        maxDimension: 5,
        slotMaxDimension: {},
        dbg: () => undefined,
    };
}

/**
 * Let the editors' timers run.
 *
 * @param {number} [ms] Milliseconds.
 * @returns {Promise<void>}
 */
function settle(ms = 400) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Add a question to the page.
 *
 * @param {number} slot Slot.
 * @param {string} html Input markup.
 * @returns {HTMLElement} Question.
 */
function question(slot, html) {
    const que = document.createElement('div');
    que.className = 'que stack';
    que.innerHTML = `<div class="formulation">${html}`
        + `<button type="submit" name="q1:${slot}_-submit">Check</button></div>`;
    document.getElementById('responseform').appendChild(que);
    return que;
}

/**
 * Count input/change events and STACK validation requests on an element.
 *
 * @param {HTMLElement} el Input or textarea.
 * @returns {Object} Counters.
 */
function spy(el) {
    const counts = {input: 0, change: 0};
    el.addEventListener('input', () => counts.input++);
    el.addEventListener('change', () => counts.change++);
    return counts;
}

/**
 * Submit the form natively (Bridge flushes on submit).
 */
function submit() {
    document.getElementById('responseform').dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
}

beforeEach(() => {
    window.localStorage.clear();
    document.body.innerHTML = '<form id="responseform" action="#" method="post"></form>';
    document.getElementById('responseform').addEventListener('submit', (e) => e.preventDefault());
    loadModules();
});


const Subscripts = loadAmd('subscripts');

/**
 * The context of a page rendered with usage 7, whose fields are the ones on the page now.
 *
 * @param {Function} fetch fetchSubscripts stub.
 * @returns {Object} Context.
 */
function bound(fetch) {
    const defs = loadDefinitions();
    defs.strings = Object.assign({}, defs.strings, {
        // eslint-disable-next-line camelcase
        subscripts_hint: 'index', subscripts_hint_unknown: 'unknown', subscripts_hint_singlechar: 'line',
        // eslint-disable-next-line camelcase
        lines_hint_textarea: 'one entry per row',
    });
    return Object.assign(context(), {defs, slotSubscripts: {}, subscriptsUsage: 7,
        initialFields: Subscripts.initialFields(document), fetchSubscripts: fetch});
}

describe('#126 Subscripts.rebind', () => {
    beforeEach(() => {
        document.body.innerHTML = '<input name="q7:3_ans1"><input name="q7:4_ans1">';
    });

    test('fields of one moment: one call per usage; each gets the rule of its slot', async() => {
        const fetch = jest.fn(() => Promise.resolve({3: {ans1: {c: 1, s: 1}}, 4: {}}));
        const ctx = {fetchSubscripts: fetch};
        const got = [];
        const a = Subscripts.rebind(ctx, 3, 'q7:3_ans1', document.querySelector('[name="q7:3_ans1"]'), (r) => got.push(['a', r]));
        const b = Subscripts.rebind(ctx, 4, 'q7:4_ans1', document.querySelector('[name="q7:4_ans1"]'), (r) => got.push(['b', r]));
        await Promise.all([a, b]);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch).toHaveBeenCalledWith(7, [3, 4]);
        expect(got).toEqual([
            ['a', {consolidate: true, insertstars: 1, active: true, unknown: false}],
            ['b', {consolidate: false, insertstars: -1, active: false, unknown: false}],
        ]);
    });

    test('no answer for the slot, an error, no service: the field stays as it is', async() => {
        const apply = jest.fn();
        const el = document.querySelector('[name="q7:3_ans1"]');
        await Subscripts.rebind({fetchSubscripts: () => Promise.resolve({})}, 3, 'q7:3_ans1', el, apply);
        await Subscripts.rebind({fetchSubscripts: () => Promise.reject(new Error('denied'))}, 3, 'q7:3_ans1', el, apply);
        expect(Subscripts.rebind({}, 3, 'q7:3_ans1', el, apply)).toBeNull();
        expect(Subscripts.rebind({fetchSubscripts: jest.fn()}, 3, 'not-a-stack-name', el, apply)).toBeNull();
        expect(apply).not.toHaveBeenCalled();
    });

    test('a field replaced or renamed before the answer is left alone', async() => {
        const apply = jest.fn();
        const el = document.querySelector('[name="q7:3_ans1"]');
        let release;
        const pending = Subscripts.rebind({fetchSubscripts: () => new Promise((r) => {
            release = r;
        })}, 3, 'q7:3_ans1', el, apply);
        await new Promise((r) => setTimeout(r, 5));
        el.remove();
        release({3: {ans1: {c: 1, s: 1}}});
        await pending;
        expect(apply).not.toHaveBeenCalled();
    });
});

/**
 * Type like a keyboard: keydown on MathQuill's textarea first; what nobody prevented is typed.
 *
 * @param {Object} mq MathQuill field.
 * @param {string} text Characters.
 */
function type(mq, text) {
    const textarea = mq.el().querySelector('textarea');
    for (const ch of text) {
        const event = new window.KeyboardEvent('keydown', {key: ch, bubbles: true, cancelable: true});
        textarea.dispatchEvent(event);
        if (!event.defaultPrevented) {
            mq.typedText(ch);
        }
    }
}

describe('#126 a field swapped in later, in the editors', () => {
    /**
     * A question added after the page was built (not in initialFields).
     *
     * @param {string} html Input markup.
     * @returns {HTMLElement} Question.
     */
    function swapIn(html) {
        const que = document.createElement('div');
        que.className = 'que stack';
        que.innerHTML = `<div class="formulation">${html}<button type="submit" name="q7:3_-submit">Check</button></div>`;
        document.getElementById('responseform').appendChild(que);
        return que;
    }

    test('algebraic: unknown first, then the usage says "index" - typed digits become indices', async() => {
        const fetch = jest.fn(() => Promise.resolve({3: {ans1: {c: 1, s: 1}}}));
        const ctx = bound(fetch);
        const que = swapIn('<input type="text" name="q7:3_ans1" data-stack-input-type="algebraic" value="x1">');
        InputFields.attach(ctx);
        await settle();
        expect(fetch).toHaveBeenCalledWith(7, [3]);
        const container = que.querySelector('.sme-mq-container');
        expect(container.getAttribute('data-sme-subscripts')).toBe('index');
        expect(container.querySelectorAll('.sme-subscripts-hint')).toHaveLength(1);
        expect(container.getAttribute('aria-describedby').split(' ')).toHaveLength(1);
        const mq = window.MathQuill.getInterface(2)(que.querySelector('.mq-editable-field'));
        // The stored text is not written (drawn as an index or not, depending on whether the
        // answer came before the editor showed it).
        expect(que.querySelector('input[name="q7:3_ans1"]').value).toBe('x1');
        mq.focus();
        mq.keystroke('End');
        type(mq, '+y2');
        expect(mq.latex()).toMatch(/^x(1|_\{1\})\+y_\{2\}$/);
    });

    test('algebraic: the usage does not answer - unknown and off, as before', async() => {
        const ctx = bound(() => Promise.resolve({}));
        const que = swapIn('<input type="text" name="q7:3_ans1" data-stack-input-type="algebraic" value="">');
        InputFields.attach(ctx);
        await settle();
        expect(que.querySelector('.sme-mq-container').getAttribute('data-sme-subscripts')).toBe('unknown');
        const mq = window.MathQuill.getInterface(2)(que.querySelector('.mq-editable-field'));
        mq.focus();
        type(mq, 'y2');
        expect(mq.latex()).toBe('y2');
    });

    test('algebraic: the slot now holds a question without the option - off, no hint', async() => {
        const ctx = bound(() => Promise.resolve({3: {}}));
        const que = swapIn('<input type="text" name="q7:3_ans1" data-stack-input-type="algebraic" value="">');
        InputFields.attach(ctx);
        await settle();
        const container = que.querySelector('.sme-mq-container');
        expect(container.hasAttribute('data-sme-subscripts')).toBe(false);
        expect(container.querySelectorAll('.sme-subscripts-hint')).toHaveLength(0);
    });

    test('textarea: every row, also the ones added later, gets the learnt rule; the lines hint stays', async() => {
        const ctx = bound(() => Promise.resolve({3: {ans1: {c: 1, s: 1}}}));
        const que = swapIn('<textarea name="q7:3_ans1" data-stack-input-type="textarea">a=1</textarea>');
        TextareaFields.init(ctx);
        await settle();
        const wrap = que.querySelector('.sme-equiv-wrap');
        expect(wrap.getAttribute('data-sme-subscripts')).toBe('index');
        expect(wrap.querySelectorAll('.sme-subscripts-hint')).toHaveLength(1);
        const MQ = window.MathQuill.getInterface(2);
        const first = MQ(que.querySelector('.mq-editable-field'));
        first.focus();
        first.keystroke('End');
        type(first, '+x3');
        expect(first.latex()).toBe('a=1+x_{3}');
        // The lines hint is still there next to the index hint.
        expect(wrap.querySelectorAll('.sme-lines-hint')).toHaveLength(1);
        expect(wrap.getAttribute('aria-describedby').split(' ')).toHaveLength(2);
    });
});
