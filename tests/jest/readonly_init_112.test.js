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
 * #112: read-only inputs stay native; no initialisation path writes an answer nobody changed.
 *
 * - readonly and disabled equiv/textarea get no editor, no focus and no handler; the native
 *   textarea is what is shown.
 * - A textarea that becomes read-only or disabled while its editor is on: the editor steps back,
 *   a pending sync is cancelled, Check/Submit write nothing, and no event is raised.
 * - A question replaced in the page (fragment) with a read-only textarea gets no editor either.
 * - Initialisation keeps the raw value exactly - single-line, relation system, equiv, textarea -
 *   also when value and default differ, for empty and non-canonical values, and when a script
 *   writes into the input late (before the pre-fill ran), with and without an event.
 * - No input/change event and no STACK validation request without a real change.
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

describe('#112 AK01: read-only and disabled textareas stay native', () => {
    test.each([
        ['equiv', 'readonly'], ['equiv', 'disabled'], ['textarea', 'readonly'], ['textarea', 'disabled'],
        ['equiv', 'readonly="readonly"'], ['textarea', 'disabled="disabled" readonly'],
    ])('%s with %s: no editor, no focus, no handler', async(type, attr) => {
        const que = question(1, `<textarea name="q1:1_ans1" data-stack-input-type="${type}" ${attr}>a\nb</textarea>`);
        const ta = que.querySelector('textarea');
        const counts = spy(ta);
        const before = Bridge.registeredCount();
        TextareaFields.init(context());
        await settle();

        expect(que.querySelector('.sme-equiv-wrap')).toBeNull();
        expect(que.querySelector('.mq-editable-field')).toBeNull();
        expect(ta.hasAttribute('data-sme-init')).toBe(false);
        expect(ta.classList.contains(Toggle.HIDDEN_INPUT_CLASS)).toBe(false);
        expect(document.activeElement).not.toBe(ta);
        expect(que.contains(document.activeElement)).toBe(false);
        expect(Bridge.registeredCount()).toBe(before);
        submit();
        expect(ta.value).toBe('a\nb');
        expect(counts).toEqual({input: 0, change: 0});
    });

    test('a replaced question fragment with a read-only textarea gets no editor', async() => {
        const first = question(1, `<textarea name="q1:1_ans1" data-stack-input-type="equiv">x=1</textarea>`);
        TextareaFields.init(context());
        await settle();
        expect(first.querySelector('.sme-equiv-wrap')).not.toBeNull();

        // The question is re-rendered as its review: same slot, read-only.
        first.remove();
        const review = question(1, `<textarea name="q1:1_ans1" data-stack-input-type="equiv" readonly>x=1\nx=2</textarea>`);
        await settle(200);
        expect(review.querySelector('.sme-equiv-wrap')).toBeNull();
        expect(review.querySelector('textarea').value).toBe('x=1\nx=2');
    });
});

describe('#112 AK02: a textarea locked while its editor is on', () => {
    test.each(['readonly', 'disabled'])('becomes %s with a pending sync: nothing is written, the native field is back',
        async(attr) => {
            const que = question(1, `<textarea name="q1:1_ans1" data-stack-input-type="textarea">a\nb</textarea>`);
            const ta = que.querySelector('textarea');
            TextareaFields.init(context());
            await settle();
            const counts = spy(ta);

            // The student edits; the debounced sync is pending when the field is locked.
            window.MathQuill.getInterface(2)(que.querySelectorAll('.mq-editable-field')[1]).latex('c');
            ta.setAttribute(attr, attr);
            await settle();
            expect(que.querySelector('.sme-equiv-wrap')).toBeNull();
            expect(ta.classList.contains(Toggle.HIDDEN_INPUT_CLASS)).toBe(false);
            submit();
            expect(ta.value).toBe('a\nb');
            expect(counts).toEqual({input: 0, change: 0});

            // A script writing the locked field is not taken into a retired editor.
            ta.value = 'z';
            ta.dispatchEvent(new Event('input'));
            await settle(50);
            expect(que.querySelector('.sme-equiv-wrap')).toBeNull();
            expect(ta.value).toBe('z');
        });

    test('locked by a property only (no attribute): the flush still writes nothing', async() => {
        const que = question(1, `<textarea name="q1:1_ans1" data-stack-input-type="equiv">x=1</textarea>`);
        const ta = que.querySelector('textarea');
        TextareaFields.init(context());
        await settle();
        window.MathQuill.getInterface(2)(que.querySelector('.mq-editable-field')).latex('x=5');
        ta.readOnly = true;
        submit();
        expect(ta.value).toBe('x=1');
    });
});

describe('#112 AK04: initialisation keeps the raw value', () => {
    test.each([
        ['equiv', 'x^2 =  1\nx = 1 or x=-1'],
        ['equiv', ''],
        ['textarea', '  a\n\nb  '],
        ['textarea', '2*x+  3 ; 4'],
        ['equiv', '(x+y=3) nounand (x-y=1)\nx=2 nounand y=1'],
    ])('%s %j: unchanged after init, toggle round trip and submit, no event', async(type, value) => {
        const que = question(1, `<textarea name="q1:1_ans1" data-stack-input-type="${type}"></textarea>`);
        const ta = que.querySelector('textarea');
        ta.value = value;
        const counts = spy(ta);
        TextareaFields.init(context());
        await settle();
        expect(ta.value).toBe(value);
        // Off and on again without a change.
        que.querySelector('.sme-toggle-input').click();
        que.querySelector('.sme-toggle-input').click();
        await settle();
        submit();
        expect(ta.value).toBe(value);
        expect(counts).toEqual({input: 0, change: 0});
    });

    test('a textarea whose current value differs from its default starts from the value', async() => {
        const que = question(1, `<textarea name="q1:1_ans1" data-stack-input-type="equiv">default=1</textarea>`);
        const ta = que.querySelector('textarea');
        ta.value = 'current=2';
        TextareaFields.init(context());
        await settle();
        submit();
        expect(ta.value).toBe('current=2');
        expect(ta.defaultValue).toBe('default=1');
    });

    test.each([
        ['(x+y=3) nounand (x-y=1)'],
        ['(x+y=3)  nounand  (x - y = 1)'],
        ['x+y=3 nounand x-y=1'],
        ['(2*x=4) nounand (y = 1) nounand (z>0)'],
    ])('relation system %j: no write, no validation request at start', async(value) => {
        const que = question(1, `<input type="text" name="q1:1_ans1" data-stack-input-type="algebraic" value="">`);
        const input = que.querySelector('input');
        input.value = value;
        const counts = spy(input);
        InputFields.attach(context());
        await settle();
        expect(que.querySelectorAll('.sme-system-row').length).toBeGreaterThan(1);
        expect(input.value).toBe(value);
        expect(counts).toEqual({input: 0, change: 0});
        submit();
        expect(input.value).toBe(value);
        // STACK's validation is asked for through input/change events: none were raised.
        expect(counts).toEqual({input: 0, change: 0});
    });

    test.each([
        ['x^2', 'x^3'],
        ['2 * x', ''],
        ['sin(x)', 'cos( x )'],
    ])('single-line %j, a late script write of %j without an event wins over the start value', async(start, late) => {
        const que = question(1, `<input type="text" name="q1:1_ans1" data-stack-input-type="algebraic" value="${start}">`);
        const input = que.querySelector('input');
        const counts = spy(input);
        InputFields.attach(context());
        // Before the pre-fill tick: a script writes the field, without telling anybody.
        input.value = late;
        await settle();
        expect(input.value).toBe(late);
        submit();
        expect(input.value).toBe(late);
        expect(counts).toEqual({input: 0, change: 0});
    });

    test('single-line non-canonical value: unchanged at start and on an untouched submit', async() => {
        const que = question(1, `<input type="text" name="q1:1_ans1" data-stack-input-type="algebraic" value="2 *x+ 3">`);
        const input = que.querySelector('input');
        const counts = spy(input);
        InputFields.attach(context());
        await settle();
        submit();
        expect(input.value).toBe('2 *x+ 3');
        expect(counts).toEqual({input: 0, change: 0});
    });

    test('a real change still reaches STACK: a step edited, submit writes it', async() => {
        const que = question(1, `<textarea name="q1:1_ans1" data-stack-input-type="textarea">a\nb</textarea>`);
        const ta = que.querySelector('textarea');
        TextareaFields.init(context());
        await settle();
        window.MathQuill.getInterface(2)(que.querySelectorAll('.mq-editable-field')[1]).latex('c');
        submit();
        expect(ta.value).toBe('a\nc');
    });
});
