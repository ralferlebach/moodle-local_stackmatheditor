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
 * #130: a new line of a multi-line input starts as a copy of the line it comes from.
 *
 * Revises #23 for the textarea (which opened an empty line): Enter, the general "Add line" button
 * and the "+" next to a row copy what the student sees - the live MathQuill content, a matrix with
 * all its cells, empty ones included, an unfinished fraction, every row of an equation system -
 * not the last converted Maxima value. The copy is independent of its source. An unfinished copy
 * stays unfinished (local validation reports it; nothing is filled in). An empty line is still
 * possible: empty the copy (the two-step delete of #41 then removes it on a further Backspace).
 * The real modules and the real MathQuill; one Enter signal per action (#43).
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
let TextareaFields;

/**
 * Fresh modules sharing one bridge, as RequireJS loads them on a page.
 */
function loadModules() {
    Bridge = loadAmd('stack_bridge');
    const deps = {
        'jquery': $,
        'core/str': strStub,
        'local_stackmatheditor/stack_bridge': Bridge,
        'local_stackmatheditor/editor_toggle': loadAmd('editor_toggle'),
    };
    TextareaFields = loadAmd('textarea_fields', deps);
}

/**
 * The context mathquill_init builds.
 *
 * @param {Object} [extra] Overrides.
 * @returns {Object} Context.
 */
function context(extra = {}) {
    const defs = loadDefinitions();
    defs.strings = Object.assign({}, defs.strings, {
        // eslint-disable-next-line camelcase
        lines_hint_textarea: 'Each row is one entry of the answer list.',
        // eslint-disable-next-line camelcase
        lines_hint_equiv: 'Each row is one step of the reasoning.',
    });
    return Object.assign({
        MQ: window.MathQuill.getInterface(2),
        defs,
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
        slotSubscripts: {},
        dbg: () => undefined,
    }, extra);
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
 * A page with one STACK question holding one multi-line input; editor built and settled.
 *
 * @param {string} type textarea or equiv.
 * @param {string} value Stored answer.
 * @param {Object} [extra] Context overrides.
 * @returns {Promise<Object>} {que, ta, rows(), fields(), check()}.
 */
async function mount(type, value, extra) {
    document.body.innerHTML = '<form id="responseform" action="#" method="post"></form>';
    document.getElementById('responseform').addEventListener('submit', (e) => e.preventDefault());
    const que = document.createElement('div');
    que.className = 'que stack';
    que.innerHTML = '<div class="formulation"><textarea name="q1:1_ans1" data-stack-input-type="' + type + '"></textarea>'
        + '<button type="submit" name="q1:1_-submit">Check</button></div>';
    document.getElementById('responseform').appendChild(que);
    const ta = que.querySelector('textarea');
    ta.value = value;
    TextareaFields.init(context(extra));
    await settle();
    const MQ = window.MathQuill.getInterface(2);
    return {
        que,
        ta,
        rows: () => [...que.querySelectorAll('.sme-equiv-row')],
        fields: (row) => [...(row || que).querySelectorAll('.mq-editable-field')].map((el) => MQ(el)),
        braces: () => que.querySelectorAll('.sme-equiv-row .sme-equiv-system-brace').length,
        check: () => {
            const button = que.querySelector('[type="submit"]');
            button.dispatchEvent(new Event('pointerdown', {bubbles: true}));
            button.dispatchEvent(new MouseEvent('click', {bubbles: true}));
        },
    };
}

/**
 * Type like a student: the field's own typing, then a key release (which schedules the sync).
 *
 * @param {Object} field MathQuill field.
 * @param {string} text Text MathQuill types.
 */
function typeInto(field, text) {
    field.focus();
    field.typedText(text);
    field.el().dispatchEvent(new KeyboardEvent('keyup', {bubbles: true}));
}

/**
 * Press Enter in a field.
 *
 * @param {Object} field MathQuill field.
 */
function enter(field) {
    // MathQuill turns a typed line break into its "enter" handler, as the keyboard's Enter does.
    field.typedText('\n');
}

/**
 * Empty a field the way a student does: select everything, delete it (Ctrl+A, Backspace).
 *
 * @param {Object} field MathQuill field.
 */
function clearField(field) {
    field.focus();
    field.select();
    field.keystroke('Backspace');
    field.el().dispatchEvent(new KeyboardEvent('keyup', {bubbles: true}));
}

beforeEach(() => {
    loadModules();
});



/**
 * Count the Enter signals the editor gives the original input (#43).
 *
 * @param {HTMLElement} ta Original textarea.
 * @returns {{count: number}} Live counter.
 */
function enterSignals(ta) {
    const seen = {count: 0};
    ta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            seen.count++;
        }
    });
    return seen;
}

/**
 * The problem codes local validation shows, if any.
 *
 * @param {HTMLElement} que Question.
 * @returns {string[]} Codes.
 */
function localProblems(que) {
    const box = que.querySelector('.sme-local-validation');
    return box && !box.hidden && box.dataset.problems ? box.dataset.problems.split(',') : [];
}

const M33 = 'matrix([1,2,3],[4,5,6],[7,8,9])';


describe.each(['textarea', 'equiv'])('#130 %s: Enter copies the step it was pressed in', (type) => {
    test('a 3 x 3 matrix with nine different values: all cells, independent of the source', async() => {
        const ed = await mount(type, M33);
        const signals = enterSignals(ed.ta);
        const source = ed.fields()[0];
        const before = source.latex();
        enter(source);
        expect(signals.count).toBe(1);
        expect(ed.rows()).toHaveLength(2);
        const copy = ed.fields(ed.rows()[1])[0];
        expect(copy.latex()).toBe(before);
        expect(copy.matrixAtCursor ? true : false).toBe(true);
        ed.check();
        expect(ed.ta.value).toBe(M33 + '\n' + M33);

        // Change the last cell of the copy only.
        copy.focus();
        copy.keystroke('End');
        copy.keystroke('Left');
        copy.keystroke('Backspace');
        copy.typedText('0');
        ed.check();
        expect(ed.ta.value).toBe(M33 + '\nmatrix([1,2,3],[4,5,6],[7,8,0])');
        expect(source.latex()).toBe(before);
    });

    test.each([
        ['column vector', 'matrix([1],[2],[3])'],
        ['row vector', 'matrix([1,2,3])'],
    ])('a %s keeps its shape', async(name, value) => {
        const ed = await mount(type, value);
        enter(ed.fields()[0]);
        ed.check();
        expect(ed.ta.value).toBe(value + '\n' + value);
    });

    test('an unfinished matrix and an unfinished fraction are copied unfinished, nothing filled in', async() => {
        const ed = await mount(type, '');
        const source = ed.fields()[0];
        source.focus();
        source.write('\\begin{bmatrix}1&\\\\&4\\end{bmatrix}+\\frac{1}{}');
        source.el().dispatchEvent(new KeyboardEvent('keyup', {bubbles: true}));
        const draft = source.latex();
        enter(source);
        const copy = ed.fields(ed.rows()[1])[0];
        expect(copy.latex()).toBe(draft);
        ed.check();
        // Neither line is a value STACK would get as an answer; the local check says why.
        expect(ed.ta.value.split('\n').every((line) => !/matrix\(\[1,\s*\]/.test(line))).toBe(true);
        expect(ed.ta.value).not.toMatch(/\b0\b/);
        expect(localProblems(ed.que)).toContain('matrix_cell_empty');

        // Completing the copy makes the copy - and only the copy - a value.
        clearField(copy);
        copy.write('\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}');
        copy.el().dispatchEvent(new KeyboardEvent('keyup', {bubbles: true}));
        ed.check();
        expect(ed.ta.value.split('\n')[1]).toBe('matrix([1,2],[3,4])');
        expect(source.latex()).toBe(draft);
    });

    test('an empty line copies to an empty line; emptying a copy gives one', async() => {
        const ed = await mount(type, 'x=1');
        enter(ed.fields()[0]);
        clearField(ed.fields(ed.rows()[1])[0]);
        ed.check();
        expect(ed.rows()).toHaveLength(2);
        expect(ed.fields(ed.rows()[1])[0].latex()).toBe('');
        enter(ed.fields(ed.rows()[1])[0]);
        expect(ed.rows()).toHaveLength(3);
        expect(ed.fields(ed.rows()[2])[0].latex()).toBe('');
    });

    test('the step the cursor is in, not the last one, is copied - right below it', async() => {
        const ed = await mount(type, 'a=1\nb=2\nc=3');
        enter(ed.fields()[0]);
        ed.check();
        expect(ed.ta.value).toBe('a=1\na=1\nb=2\nc=3');
    });

    test('mounting writes nothing and copies nothing (#112)', async() => {
        const ed = await mount(type, M33 + '\nx=1');
        expect(ed.rows()).toHaveLength(2);
        expect(ed.ta.value).toBe(M33 + '\nx=1');
    });
});

describe('#130: the "Add line" button copies the active step', () => {
    test.each(['textarea', 'equiv'])('%s: the active step goes to the end, as a copy', async(type) => {
        const ed = await mount(type, 'a=1\nb=2\nc=3');
        const signals = enterSignals(ed.ta);
        ed.fields(ed.rows()[0])[0].focus();
        ed.que.querySelector('.sme-equiv-rows + button, .btn-outline-secondary.mt-1').click();
        expect(signals.count).toBe(1);
        ed.check();
        expect(ed.ta.value).toBe('a=1\nb=2\nc=3\na=1');
    });
});

describe('#130: the "+" next to a row, per input type', () => {
    test('textarea: a new list line right below the row, a full copy of it', async() => {
        const ed = await mount('textarea', M33 + '\nx=1');
        const signals = enterSignals(ed.ta);
        ed.rows()[0].querySelector('.sme-equiv-subadd').click();
        expect(signals.count).toBe(1);
        expect(ed.rows()).toHaveLength(3);
        expect(ed.fields(ed.rows()[0])).toHaveLength(1);
        expect(ed.braces()).toBe(0);
        ed.check();
        expect(ed.ta.value).toBe(M33 + '\n' + M33 + '\nx=1');
    });

    test('equiv: a new row of the same step, a copy of the row it follows', async() => {
        const ed = await mount('equiv', '(x+y=1)nounand(x-y=3)\nx=2');
        const first = ed.fields(ed.rows()[0]);
        expect(first).toHaveLength(2);
        first[0].focus();
        ed.rows()[0].querySelector('.sme-equiv-subadd').click();
        expect(ed.rows()).toHaveLength(2);
        const rows = ed.fields(ed.rows()[0]);
        expect(rows).toHaveLength(3);
        expect(rows[1].latex()).toBe(rows[0].latex());
        ed.check();
        expect(ed.ta.value).toBe('(x+y=1)nounand(x+y=1)nounand(x-y=3)\nx=2');
    });

    test('equiv: Enter copies the whole equation system, every row, independently', async() => {
        const ed = await mount('equiv', '(x+y=1)nounand(x-y=3)');
        enter(ed.fields(ed.rows()[0])[1]);
        expect(ed.rows()).toHaveLength(2);
        const copy = ed.fields(ed.rows()[1]);
        expect(copy).toHaveLength(2);
        expect(ed.braces()).toBe(2);
        clearField(copy[1]);
        copy[1].typedText('y=-1');
        copy[1].el().dispatchEvent(new KeyboardEvent('keyup', {bubbles: true}));
        ed.check();
        expect(ed.ta.value).toBe('(x+y=1)nounand(x-y=3)\n(x+y=1)nounand(y=-1)');
    });
});
