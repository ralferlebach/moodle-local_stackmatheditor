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
 * #112 AK04 / D01: the pre-fill retry never puts a stale value back.
 *
 * The single-line editor fills itself in two timer ticks. Tick 1 reads the input and writes it into
 * MathQuill; tick 2 retries when MathQuill stayed empty. Before the fix the retry wrote tick 1's
 * snapshot into the input, so a value written between the ticks - by a script, without an event -
 * was replaced by the old one. These tests drive the ticks one by one with fake timers and make
 * the first pre-fill fail on purpose (MathQuill's latex() setter ignores it, as it does for LaTeX
 * it cannot parse).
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

let InputFields;
let Toggle;

/**
 * MathQuill's interface, with latex(value) ignored for the first `failures` non-empty values on each field.
 *
 * @param {number} failures Calls to ignore.
 * @returns {Object} Interface and a list of created fields.
 */
function failingMQ(failures) {
    const MQ = window.MathQuill.getInterface(2);
    const fields = [];
    const wrapped = Object.create(MQ);
    wrapped.MathField = function(el, config) {
        const field = MQ.MathField(el, config);
        const real = field.latex.bind(field);
        let left = failures;
        field.latex = function(...args) {
            if (args.length && args[0] && left > 0) {
                left--;
                return field;
            }
            return real(...args);
        };
        fields.push(field);
        return field;
    };
    return {MQ: wrapped, fields};
}

/**
 * The shared context mathquill_init builds.
 *
 * @param {Object} MQ MathQuill interface.
 * @returns {Object} Context.
 */
function context(MQ) {
    return {
        MQ,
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
 * Add a single-line STACK input to the page.
 *
 * @param {string} value Its value.
 * @param {string} [extra] Extra attributes.
 * @returns {HTMLInputElement} Input.
 */
function addInput(value, extra = '') {
    const que = document.createElement('div');
    que.className = 'que stack';
    que.innerHTML = '<div class="formulation"><input type="text" name="q1:1_ans1" data-stack-input-type="algebraic" '
        + `value="${value}" ${extra}><button type="submit" name="q1:1_-submit">Check</button></div>`;
    document.getElementById('responseform').appendChild(que);
    return que.querySelector('input');
}

/**
 * Count input/change events on an element.
 *
 * @param {HTMLElement} el Element.
 * @returns {Object} Counters.
 */
function spy(el) {
    const counts = {input: 0, change: 0};
    el.addEventListener('input', () => counts.input++);
    el.addEventListener('change', () => counts.change++);
    return counts;
}

// A hand-driven timer queue. Jest's fake timers run a zero-delay timer scheduled from inside a
// zero-delay timer in the same step, so they cannot stop between the editor's two ticks.
let queue = [];
const realSetTimeout = global.setTimeout;

/**
 * Run the timers scheduled so far - one tick; timers they schedule wait for the next call.
 */
function tick() {
    const due = queue;
    queue = [];
    due.forEach((fn) => fn());
}

/**
 * Run ticks until nothing is scheduled any more.
 */
function settle() {
    for (let i = 0; i < 20 && queue.length; i++) {
        tick();
    }
}

/**
 * Submit the form natively (the bridge flushes on submit).
 */
function submit() {
    document.getElementById('responseform').dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
}

beforeEach(() => {
    queue = [];
    global.setTimeout = window.setTimeout = (fn) => {
        queue.push(fn);
        return queue.length;
    };
    window.localStorage.clear();
    document.body.innerHTML = '<form id="responseform" action="#" method="post"></form>';
    document.getElementById('responseform').addEventListener('submit', (e) => e.preventDefault());
    const Bridge = loadAmd('stack_bridge');
    Toggle = loadAmd('editor_toggle');
    InputFields = loadAmd('input_fields', {
        'jquery': $,
        'core/str': strStub,
        'local_stackmatheditor/stack_bridge': Bridge,
        'local_stackmatheditor/editor_toggle': Toggle,
    });
});

afterEach(() => {
    settle();
    global.setTimeout = window.setTimeout = realSetTimeout;
});

describe('#112 AK04: the pre-fill retry works from the input as it is now', () => {
    test.each([
        ['x^2', 'x^3'],
        ['x^2', ''],
        ['sin(x)', '2 *x+ 3'],
    ])('first pre-fill fails, %j is replaced by %j between the ticks without an event: the retry keeps it',
        (start, late) => {
            const {MQ, fields} = failingMQ(1);
            const input = addInput(start);
            const counts = spy(input);
            InputFields.attach(context(MQ));
            // Tick 1: toggle, then the first pre-fill - which MathQuill ignores.
            tick();
            expect(fields[0].latex()).toBe('');
            expect(input.value).toBe(start);
            // Between the ticks a script writes the field, without telling anybody.
            input.value = late;
            // Tick 2: the retry.
            tick();
            tick();
            expect(input.value).toBe(late);
            // What the editor shows is the new value, not the old one.
            if (late.trim()) {
                expect(fields[0].latex()).not.toBe('');
            } else {
                expect(fields[0].latex()).toBe('');
            }
            settle();
            submit();
            expect(input.value).toBe(late);
            expect(counts).toEqual({input: 0, change: 0});
        });

    test('the same with an event: the adopted value survives the retry', () => {
        const {MQ, fields} = failingMQ(2);
        const input = addInput('x^2');
        InputFields.attach(context(MQ));
        tick();
        input.value = 'x^5';
        input.dispatchEvent(new Event('input'));
        tick();
        tick();
        settle();
        expect(input.value).toBe('x^5');
        submit();
        expect(input.value).toBe('x^5');
        expect(fields[0].latex()).toContain('5');
    });

    test('positive check: without an outside change the retry fills the editor and leaves the value', () => {
        const {MQ, fields} = failingMQ(1);
        const input = addInput('x^2');
        const counts = spy(input);
        InputFields.attach(context(MQ));
        tick();
        expect(fields[0].latex()).toBe('');
        tick();
        tick();
        settle();
        expect(fields[0].latex()).toBe('x^{2}');
        expect(input.value).toBe('x^2');
        submit();
        expect(input.value).toBe('x^2');
        expect(counts).toEqual({input: 0, change: 0});
    });

    test('a value written without an event after a successful pre-fill is shown, not overwritten', () => {
        const {MQ, fields} = failingMQ(0);
        const input = addInput('x^2');
        InputFields.attach(context(MQ));
        tick();
        expect(fields[0].latex()).toBe('x^{2}');
        input.value = 'y';
        tick();
        tick();
        settle();
        expect(input.value).toBe('y');
        expect(fields[0].latex()).toBe('y');
        submit();
        expect(input.value).toBe('y');
    });

    test.each(['readonly', 'disabled'])('the input becomes %s between the ticks: the retry writes nothing', (attr) => {
        const {MQ, fields} = failingMQ(1);
        const input = addInput('x^2');
        const counts = spy(input);
        InputFields.attach(context(MQ));
        tick();
        input.setAttribute(attr, attr);
        input.value = 'locked';
        tick();
        tick();
        settle();
        expect(input.value).toBe('locked');
        expect(fields[0].latex()).toBe('');
        expect(counts).toEqual({input: 0, change: 0});
    });

    test('the input leaves the page (fragment replaced) before the ticks: no late callback touches it', () => {
        const {MQ, fields} = failingMQ(0);
        const input = addInput('x^2');
        InputFields.attach(context(MQ));
        input.closest('.que').remove();
        input.value = 'gone';
        settle();
        settle();
        expect(input.value).toBe('gone');
        expect(fields[0].latex()).toBe('');
    });

    test('editor switched off from the start (remembered choice): the retry leaves the visible input alone', () => {
        const {MQ} = failingMQ(1);
        window.localStorage.setItem(Toggle.STORAGE_KEY, '1');
        const input = addInput('x^2');
        const counts = spy(input);
        InputFields.attach(context(MQ));
        tick();
        input.value = 'typed while off';
        tick();
        tick();
        settle();
        submit();
        expect(input.value).toBe('typed while off');
        expect(counts).toEqual({input: 0, change: 0});
    });
});
