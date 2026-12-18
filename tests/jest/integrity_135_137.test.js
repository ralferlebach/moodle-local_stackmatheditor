/**
 * @jest-environment jsdom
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
 * Re-audit 2026121701: #135 AK03 (a state the editor wrote comes back as the same rows) and #137
 * (an edit the converter cannot write yet is held as LaTeX in every normal input), with the real
 * modules in jsdom.
 *
 * - #135 AK03: in the mode "systems" a row that is not one equation yet ("y", "y=2=3", "y<2",
 *   "y=1 or y=2") or that the converter cannot write ("y=\int \text{and}") is held as its LaTeX:
 *   the line keeps its rows through submit, reload, an untouched second submit, a copy (#130) and a
 *   correction; only a row the student emptied is left out. Lines nobody edited are read as before
 *   (the negative cases of tests/fixtures/input_modes_contracts.json stay one row).
 * - #137: without any mode - single-line algebraic, the single-line relation system, plain textarea
 *   and equiv with sub-rows - an empty matrix cell, an integral without its variable and a
 *   derivative without its operand are held as LaTeX (STACK: invalid), valid -> unfinished ->
 *   corrected / emptied, and come back as typed after a reload.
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

const Chain = loadAmd('chain_template');

let InputFields;
let TextareaFields;

/**
 * Fresh modules sharing one bridge, as RequireJS loads them on a page.
 */
function loadModules() {
    const deps = {
        'jquery': $,
        'core/str': strStub,
        'local_stackmatheditor/stack_bridge': loadAmd('stack_bridge'),
        'local_stackmatheditor/editor_toggle': loadAmd('editor_toggle'),
    };
    InputFields = loadAmd('input_fields', deps);
    TextareaFields = loadAmd('textarea_fields', deps);
}

/**
 * The shared context mathquill_init builds.
 *
 * @param {Object} [modes] slotInputModes.
 * @returns {Object} Context.
 */
function context(modes) {
    const defs = loadDefinitions();
    defs.strings = Object.assign({}, defs.strings, {
        // eslint-disable-next-line camelcase
        chain_hint: 'Write the result after the last "=".',
        // eslint-disable-next-line camelcase
        lines_hint_systems: 'A row with a brace is one state of an equation system.',
        // eslint-disable-next-line camelcase
        lines_hint_textarea: 'Each row is one entry of the answer list.',
    });
    return {
        MQ: window.MathQuill.getInterface(2),
        defs: defs,
        slotConfigs: {},
        instanceDefaults: {},
        slotVarModes: {},
        instanceVarMode: 'stack',
        isCommaDecimal: () => false,
        localeComma: false,
        extractSlot: (name) => {
            const m = (name || '').match(/:(\d+)_/);
            return m ? m[1] : '';
        },
        slotEnabled: null,
        defaultEnabled: true,
        allowStudentToggle: true,
        slotStudentToggle: {},
        maxDimension: 5,
        slotMaxDimension: {},
        slotInputModes: modes || {},
        dbg: () => undefined,
    };
}

/**
 * Let the editors' timers (pre-fill, toggle, debounced sync) run.
 *
 * @param {number} [ms] Milliseconds.
 * @returns {Promise<void>}
 */
function settle(ms = 400) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * The page with one question in slot 1.
 *
 * @param {string} html Input markup.
 * @returns {HTMLElement} The question.
 */
function question(html) {
    document.body.innerHTML = '<form id="responseform" action="#" method="post"><div class="que stack">'
        + `<div class="formulation">${html}<button type="submit" name="q1:1_-submit">Check</button></div></div></form>`;
    document.getElementById('responseform').addEventListener('submit', (e) => e.preventDefault());
    return document.querySelector('.que');
}

/** Submit the form natively (the bridge flushes every editor first). */
function submit() {
    document.getElementById('responseform').dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
}

/**
 * The MathQuill field of a single-line editor.
 *
 * @param {HTMLElement} que Question.
 * @returns {Object} MathQuill field.
 */
function fieldOf(que) {
    return window.MathQuill.getInterface(2)(que.querySelector('.mq-editable-field'));
}


beforeEach(() => {
    window.localStorage.clear();
    loadModules();
});

const MQ = () => window.MathQuill.getInterface(2);

/**
 * A textarea of the given STACK type.
 *
 * @param {string} type textarea or equiv.
 * @param {string} value Stored value.
 * @param {Object} modes slotInputModes.
 * @returns {Promise<Object>} {que, ta, rows(), fields(row)}.
 */
async function textarea(type, value, modes) {
    const que = question(`<textarea name="q1:1_ans1" id="q1:1_ans1" data-stack-input-type="${type}"></textarea>`);
    const ta = que.querySelector('textarea');
    ta.value = value;
    TextareaFields.attach(context(modes));
    await settle();
    return {
        que, ta,
        rows: () => Array.from(que.querySelectorAll('.sme-equiv-row')),
        fields: (row) => Array.from(row.querySelectorAll('.sme-equiv-mqwrap .mq-editable-field')).map((el) => MQ()(el)),
    };
}

/**
 * A single-line algebraic input.
 *
 * @param {string} value Stored value.
 * @returns {Promise<Object>} {que, input, field(), rows()}.
 */
async function single(value) {
    const que = question('<input type="text" name="q1:1_ans1" id="q1:1_ans1" data-stack-input-type="algebraic" value="">');
    que.querySelector('input').value = value;
    InputFields.attach(context({}));
    await settle();
    return {
        que,
        input: que.querySelector('input[name="q1:1_ans1"]'),
        field: () => fieldOf(que),
        rows: () => Array.from(que.querySelectorAll('.sme-system-row .mq-editable-field')).map((el) => MQ()(el)),
    };
}

// The structures the converter cannot write yet.
const UNFINISHED = [
    ['an empty matrix cell', '\\begin{pmatrix}1&\\\\2&3\\end{pmatrix}'],
    ['an integral without its variable', '\\int x'],
    ['a derivative without its operand', '\\frac{d}{dx}'],
];

const SYSTEMS = {'1': {ans1: {mode: 'systems'}}};
const STATE = '(x=1)nounand(y=2)nounand(z=2)';

describe('#135 AK03: a state the editor wrote comes back as the same rows', () => {
    // The middle row as the student leaves it: not one equation yet, or not convertible yet.
    const ROWS = [
        ['the equality deleted ("y")', 'y'],
        ['two equalities ("y=2=3")', 'y=2=3'],
        ['another relation ("y<2")', 'y<2'],
        ['a logical "or" ("y=1 or y=2")', 'y=1\\vee y=2'],
        ['held LaTeX with a logical word ("y=\\int \\text{and}")', 'y=\\int\\text{and}'],
        ['an empty matrix cell', 'y=\\begin{pmatrix}1&\\\\2&3\\end{pmatrix}'],
    ];

    test.each(ROWS)('%s: submit, reload, untouched submit, correction - three rows throughout', async(label, latex) => {
        const first = await textarea('textarea', STATE, SYSTEMS);
        first.fields(first.rows()[0])[1].latex(latex);
        const typed = first.fields(first.rows()[0])[1].latex();
        submit();
        const stored = first.ta.value;
        const parts = TextareaFields.systemParts(stored);
        expect(parts).not.toBeNull();
        expect(parts).toHaveLength(3);
        expect(parts[0]).toBe('x=1');
        expect(parts[1]).toContain('\\');
        expect(parts[2]).toBe('z=2');

        loadModules();
        const again = await textarea('textarea', stored, SYSTEMS);
        expect(again.rows()).toHaveLength(1);
        expect(again.fields(again.rows()[0]).map((f) => f.latex())).toEqual(['x=1', typed, 'z=2']);
        submit();
        expect(again.ta.value).toBe(stored);
        again.fields(again.rows()[0])[1].latex('y=5');
        submit();
        expect(again.ta.value).toBe('(x=1)nounand(y=5)nounand(z=2)');
    });

    test('an unfinished but readable row ("y=") is written as it stands, not held', async() => {
        const ed = await textarea('textarea', STATE, SYSTEMS);
        ed.fields(ed.rows()[0])[1].latex('y=');
        submit();
        expect(ed.ta.value).toBe('(x=1)nounand(y=)nounand(z=2)');
    });

    test('a copy of the state (#130 "Add line") keeps the three rows and the held row', async() => {
        const ed = await textarea('textarea', STATE, SYSTEMS);
        ed.fields(ed.rows()[0])[1].latex('y');
        ed.fields(ed.rows()[0])[0].focus();
        ed.que.querySelector('.sme-equiv-rows + button, .btn-outline-secondary.mt-1').click();
        submit();
        const lines = ed.ta.value.split('\n');
        expect(lines).toHaveLength(2);
        expect(lines[1]).toBe(lines[0]);
        expect(TextareaFields.systemParts(lines[1])).toHaveLength(3);
    });

    test('only a row the student emptied is left out; a single remaining row is a plain line', async() => {
        const ed = await textarea('textarea', STATE, SYSTEMS);
        ed.fields(ed.rows()[0])[1].latex('');
        submit();
        expect(ed.ta.value).toBe('(x=1)nounand(z=2)');
        ed.fields(ed.rows()[0])[2].latex('');
        submit();
        expect(ed.ta.value).toBe('x=1');
    });

    test('lines nobody edited are read as before: external conjunctions stay one row (AK04)', async() => {
        const ed = await textarea('textarea', '(x)nounand(y)\nx>0 and x<3\n(x=1)nounand(y==2)', SYSTEMS);
        expect(ed.rows().map((r) => ed.fields(r).length)).toEqual([1, 1, 1]);
        submit();
        expect(ed.ta.value).toBe('(x)nounand(y)\nx>0 and x<3\n(x=1)nounand(y==2)');
    });

    test('without the mode a textarea line is one row as before: no row is held for its form', async() => {
        const ed = await textarea('textarea', 'x=1', {});
        ed.fields(ed.rows()[0])[0].latex('y');
        submit();
        expect(ed.ta.value).toBe('y');
    });
});

describe('#137: an unfinished edit is held as LaTeX in every normal input', () => {
    test.each(UNFINISHED)('single-line algebraic, %s: valid -> held -> corrected; emptied is no answer; reload as typed',
        async(label, tail) => {
            const ed = await single('');
            ed.field().latex('w=1');
            await settle(50);
            expect(ed.input.value).toBe('w=1');
            ed.field().latex('w=' + tail);
            await settle(50);
            const typed = ed.field().latex();
            expect(ed.input.value).toBe(typed);
            expect(ed.input.value).toContain('\\');
            submit();
            const stored = ed.input.value;

            loadModules();
            const again = await single(stored);
            expect(again.field().latex()).toBe(typed);
            submit();
            expect(again.input.value).toBe(stored);
            again.field().latex('w=2');
            await settle(50);
            expect(again.input.value).toBe('w=2');
            again.field().latex('');
            await settle(50);
            submit();
            expect(again.input.value).toBe('');
        });

    test.each(UNFINISHED)('single-line relation system, %s in the second row: the row is held, the rows come back',
        async(label, tail) => {
            const ed = await single('(x+y=3)nounand(x-y=1)');
            expect(ed.rows()).toHaveLength(2);
            ed.rows()[1].latex('x-y=' + tail);
            const typed = ed.rows()[1].latex();
            await settle(600);
            submit();
            expect(ed.input.value).toBe('(x+y=3)nounand(' + typed + ')');

            loadModules();
            const again = await single(ed.input.value);
            expect(again.rows().map((r) => r.latex())).toEqual(['x+y=3', typed]);
            again.rows()[1].latex('x-y=1');
            await settle(600);
            submit();
            expect(again.input.value).toBe('(x+y=3)nounand(x-y=1)');
        });

    test.each(UNFINISHED)('plain textarea, %s: the line stays in the list as LaTeX; reload; corrected',
        async(label, tail) => {
            const ed = await textarea('textarea', 'x=1\ny=2', {});
            ed.fields(ed.rows()[1])[0].latex('y=' + tail);
            const typed = ed.fields(ed.rows()[1])[0].latex();
            submit();
            expect(ed.ta.value).toBe('x=1\n' + typed);

            loadModules();
            const again = await textarea('textarea', ed.ta.value, {});
            expect(again.fields(again.rows()[1])[0].latex()).toBe(typed);
            submit();
            expect(again.ta.value).toBe('x=1\n' + typed);
            again.fields(again.rows()[1])[0].latex('y=3');
            submit();
            expect(again.ta.value).toBe('x=1\ny=3');
        });

    test.each(UNFINISHED)('equiv sub-row, %s: the step keeps both sub-rows; reload; corrected', async(label, tail) => {
        const ed = await textarea('equiv', '(x=1)nounand(y=2)\nx=1', {});
        expect(ed.fields(ed.rows()[0])).toHaveLength(2);
        ed.fields(ed.rows()[0])[1].latex('y=' + tail);
        const typed = ed.fields(ed.rows()[0])[1].latex();
        submit();
        expect(ed.ta.value).toBe('(x=1)nounand(' + typed + ')\nx=1');

        loadModules();
        const again = await textarea('equiv', ed.ta.value, {});
        expect(again.fields(again.rows()[0]).map((f) => f.latex())).toEqual(['x=1', typed]);
        again.fields(again.rows()[0])[1].latex('y=2');
        submit();
        expect(again.ta.value).toBe('(x=1)nounand(y=2)\nx=1');
    });

    test('equiv: an emptied sub-row is left out as before', async() => {
        const ed = await textarea('equiv', '(x=1)nounand(y=2)\nx=1', {});
        ed.fields(ed.rows()[0])[1].latex('');
        submit();
        expect(ed.ta.value).toBe('x=1\nx=1');
    });

    test('the editor switched off and on: the native input shows the held value, the editor the LaTeX', async() => {
        const ed = await single('');
        ed.field().latex('w=\\int x');
        await settle(50);
        const typed = ed.field().latex();
        ed.que.querySelector('.sme-toggle-input').click();
        await settle();
        expect(ed.input.value).toBe(typed);
        ed.que.querySelector('.sme-toggle-input').click();
        await settle();
        expect(ed.field().latex()).toBe(typed);
        submit();
        expect(ed.input.value).toBe(typed);
    });
});

describe('held_latex: the value of an edit the editor cannot write as CAS text', () => {
    const Held = loadAmd('held_latex');

    test.each([
        ['w=\\int x', 'w=\\int x'],
        ['y', 'y\\,'],
        ['y=2=3', 'y=2=3\\,'],
    ])('held(%j) is %j - always a backslash', (latex, value) => {
        expect(Held.held(latex)).toBe(value);
        expect(Held.isHeld(Held.held(latex))).toBe(true);
    });

    test.each([
        ['y\\,', 'y'],
        ['w=\\int x', 'w=\\int x'],
        ['a\\\\,', 'a\\\\,'],
        ['\\,', '\\,'],
    ])('shown(%j) is %j - only the mark held() added is taken away', (value, latex) => {
        expect(Held.shown(value)).toBe(latex);
    });

    test.each([
        ['x=1', 'x=1'],
        ['y=\\left[0,1\\right)', 'y=' + ' '.repeat(6) + '0,1' + ' '.repeat(7)],
        ['y=\\left\\{1\\right\\}', 'y=       1        '],
        ['y=\\left\\langle 1\\right\\rangle', 'y=' + ' '.repeat(13) + '1' + ' '.repeat(13)],
        ['y=\\text{and}', 'y=          '],
        ['y=\\text{a{b}c}', 'y=            '],
        ['y="a"\\,', 'y= a   '],
        ['1&\\\\2', '1&  2'],
    ])('masked(%j): brackets, words and quotes of LaTeX commands blanked, as long as the text', (text, scan) => {
        expect(Held.masked(text)).toBe(scan);
        expect(Held.masked(text)).toHaveLength(text.length);
    });

    test('isHeld only for text with a backslash', () => {
        expect(Held.isHeld('x=1')).toBe(false);
        expect(Held.isHeld(null)).toBe(false);
        expect(Held.isHeld(undefined)).toBe(false);
        expect(Held.isHeld('x\\,')).toBe(true);
    });
});
