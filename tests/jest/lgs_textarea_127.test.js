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
 * #127: equation systems in STACK's multi-line inputs, per input type.
 *
 * STACK's textarea turns every line into one list element (textarea.class.php, v4.15.0
 * l. 132-185); an LGS answer such as LGS-01 a) is a list of equations, which lgs_tomat() reads.
 * Up to build 2026121400 the editor joined the rows of a textarea "system" into one line
 * "(e1) nounand (e2)" - one list element holding a conjunction, which lgs_tomat() refuses. The
 * native probe (Nachweis 127/lgs_probe_m45.json) shows STACK reads that line as valid; the error
 * is the structure, not the spelling.
 *
 * The contract tested here, with the real modules and the real MathQuill:
 * - textarea: every row is one native line; "+" and Enter open the next line; a conjunction is
 *   what the student writes inside one row ("and"); a stored line is one row, also a stored
 *   nounand of an older build (no silent split into entries); nothing is written at mount.
 * - equiv: every row is a step; the braced sub-rows of a step are one conjunction
 *   "(e1)nounand(e2)" - without spaces, which STACK refuses with insertstars 1 when a later part
 *   has an implied product - read back into sub-rows in both spellings, also when a part is
 *   incomplete; empty sub-rows are not written; a nounand inside brackets or strings belongs to
 *   its part.
 * - incomplete and empty rows stay rows; nothing invents "=0"; the matrix alternative stays one
 *   line.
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

describe('#127 textarea: STACK list, one row per entry', () => {
    test('two equations typed in two rows are two native lines, i.e. two list elements', async() => {
        const ed = await mount('textarea', '');
        typeInto(ed.fields()[0], 'x');
        ed.fields()[0].cmd('_');
        ed.fields()[0].typedText('1');
        ed.fields()[0].keystroke('Right');
        ed.fields()[0].typedText('+2x');
        ed.fields()[0].cmd('_');
        ed.fields()[0].typedText('2');
        ed.fields()[0].keystroke('Right');
        typeInto(ed.fields()[0], '=1');
        enter(ed.fields()[0]);
        // The new line starts as a copy of the line Enter was pressed in (#130, revising the
        // empty textarea line of #23); the student empties it and types the next equation.
        ed.check();
        expect(ed.ta.value).toBe('x_1+2x_2=1\nx_1+2x_2=1');
        clearField(ed.fields()[1]);
        typeInto(ed.fields()[1], 'x');
        ed.fields()[1].cmd('_');
        ed.fields()[1].typedText('2');
        ed.fields()[1].keystroke('Right');
        typeInto(ed.fields()[1], '=3');
        ed.check();
        expect(ed.ta.value).toBe('x_1+2x_2=1\nx_2=3');
        expect(ed.ta.value).not.toMatch(/nounand/);
        expect(ed.braces()).toBe(0);
    });

    test('"+" next to a row opens the next line (an entry), never an equation system', async() => {
        const ed = await mount('textarea', 'x_1+x_2=1');
        const plus = ed.rows()[0].querySelector('.sme-equiv-subadd');
        expect(plus.getAttribute('aria-label') || plus.getAttribute('title') || '').not.toMatch(/system/i);
        plus.click();
        expect(ed.rows().length).toBe(2);
        expect(ed.fields(ed.rows()[0]).length).toBe(1);
        // A copy of the row, as a line of its own (#130 AK03).
        expect(ed.fields(ed.rows()[1]).length).toBe(1);
        expect(ed.fields(ed.rows()[1])[0].latex()).toBe(ed.fields(ed.rows()[0])[0].latex());
        clearField(ed.fields(ed.rows()[1])[0]);
        typeInto(ed.fields(ed.rows()[1])[0], 'x');
        ed.fields(ed.rows()[1])[0].cmd('_');
        ed.fields(ed.rows()[1])[0].typedText('2');
        ed.fields(ed.rows()[1])[0].keystroke('Right');
        typeInto(ed.fields(ed.rows()[1])[0], '=3');
        // A third line in the middle: inserted after the row whose "+" was pressed.
        ed.rows()[0].querySelector('.sme-equiv-subadd').click();
        clearField(ed.fields(ed.rows()[1])[0]);
        typeInto(ed.fields(ed.rows()[1])[0], 'x');
        ed.check();
        expect(ed.ta.value).toBe('x_1+x_2=1\nx\nx_2=3');
        expect(ed.braces()).toBe(0);
    });

    test('a conjunction the student writes is one entry: "and" inside a row', async() => {
        const ed = await mount('textarea', '');
        ed.fields()[0].latex('x_1=1\\land x_2=2');
        ed.check();
        expect(ed.ta.value).toBe('x_1=1 and x_2=2');
        expect(ed.ta.value.split('\n').length).toBe(1);
    });

    test('a stored nounand line of an older build stays one row and is not rewritten at mount', async() => {
        const legacy = '(x_1+x_2=1) nounand (x_2=3)';
        const ed = await mount('textarea', legacy + '\nx_3=0');
        expect(ed.rows().length).toBe(2);
        expect(ed.fields(ed.rows()[0]).length).toBe(1);
        expect(ed.ta.value).toBe(legacy + '\nx_3=0');
        // Drawn as the conjunction it is, in one row (MathQuill has no system structure).
        expect(ed.fields(ed.rows()[0])[0].latex()).toMatch(/\\(land|wedge)/);
        // Check without a change: untouched.
        ed.check();
        expect(ed.ta.value).toBe(legacy + '\nx_3=0');
        // Editing another row rewrites that row only; the stored conjunction keeps its meaning.
        ed.fields(ed.rows()[1])[0].latex('x_3=5');
        ed.check();
        expect(ed.ta.value).toBe(legacy + '\nx_3=5');
        // Editing the conjunction itself writes it with "and", which STACK reads as the same
        // nounand (Nachweis 127/lgs_probe_m45.json) - still one entry, never two.
        const first = ed.fields(ed.rows()[0])[0];
        first.latex(first.latex().replace('3', '4'));
        ed.check();
        expect(ed.ta.value).toBe('(x_1+x_2=1) and (x_2=4)\nx_3=5');
    });

    test('incomplete, empty and invalid rows stay rows; nothing invents an equation', async() => {
        const value = 'x_1+2*x_2=1\n\n3*x_2+';
        const ed = await mount('textarea', value);
        expect(ed.rows().length).toBe(3);
        ed.check();
        expect(ed.ta.value).toBe(value);
        ed.fields(ed.rows()[2])[0].latex('3x_2+x_4');
        ed.check();
        expect(ed.ta.value).toBe('x_1+2*x_2=1\n\n3x_2+x_4');
        expect(ed.ta.value).not.toMatch(/=\s*0\b/);
    });

    test('the matrix alternative is one line', async() => {
        const ed = await mount('textarea', '');
        ed.fields()[0].latex('\\begin{pmatrix}1&2&-1&1\\\\0&3&1&2\\end{pmatrix}');
        ed.check();
        expect(ed.ta.value).toBe('matrix([1,2,-1,1],[0,3,1,2])');
    });

    test('a stored list is rebuilt row by row after Check and reload, with and without index consolidation', async() => {
        for (const subs of [{}, {1: {ans1: {c: 1, s: 1}}}]) {
            const value = 'x_1+2*x_2-x_3=1\n3*x_2+x_4=2\nx_3=4';
            const ed = await mount('textarea', value, {slotSubscripts: subs});
            expect(ed.rows().length).toBe(3);
            expect(ed.fields().length).toBe(3);
            ed.check();
            expect(ed.ta.value).toBe(value);
        }
    });

    test('x1 typed where STACK consolidates subscripts becomes x_1 in its own line', async() => {
        const ed = await mount('textarea', '', {slotSubscripts: {1: {ans1: {c: 1, s: 1}}}});
        const field = ed.fields()[0];
        field.focus();
        for (const key of ['x', '1', '+', 'x', '2', '=', '1']) {
            const ev = new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true});
            field.el().dispatchEvent(ev);
            if (!ev.defaultPrevented) {
                field.typedText(key);
            }
        }
        field.el().dispatchEvent(new KeyboardEvent('keyup', {bubbles: true}));
        ed.check();
        expect(ed.ta.value).toBe('x_1+x_2=1');
    });

    test('the editor says what a row is (list entry), for screen readers', async() => {
        const ed = await mount('textarea', 'a');
        const wrap = ed.que.querySelector('.sme-equiv-wrap');
        expect(wrap.getAttribute('data-sme-lines')).toBe('list');
        const hint = wrap.querySelector('.sme-lines-hint');
        expect(hint.textContent).toMatch(/entry of the answer list/);
        expect((wrap.getAttribute('aria-describedby') || '').split(' ')).toContain(hint.id);
    });
});

describe('#127 equiv: steps, and one equation system per step', () => {
    test('two steps with an LGS each: braced sub-rows are one conjunction per step', async() => {
        const ed = await mount('equiv', '');
        ed.fields()[0].latex('x_1+x_2=3');
        ed.rows()[0].querySelector('.sme-equiv-subadd').click();
        ed.fields(ed.rows()[0])[1].latex('x_1-x_2=1');
        expect(ed.braces()).toBe(1);
        enter(ed.fields(ed.rows()[0])[1]);
        // Enter copies the step; the student changes it.
        expect(ed.fields(ed.rows()[1]).length).toBe(2);
        ed.fields(ed.rows()[1])[0].latex('2x_1=4');
        ed.check();
        expect(ed.ta.value).toBe('(x_1+x_2=3)nounand(x_1-x_2=1)\n(2x_1=4)nounand(x_1-x_2=1)');
    });

    test('a system written by an older build (spaced join) is read back and left as it was', async() => {
        const value = '(x_1+x_2=3) nounand (3x_1-x_2=1)';
        const ed = await mount('equiv', value);
        expect(ed.fields().length).toBe(2);
        ed.check();
        expect(ed.ta.value).toBe(value);
        // Changed by the student: written in the current spelling.
        ed.fields()[1].latex('3x_1-x_2=2');
        ed.check();
        expect(ed.ta.value).toBe('(x_1+x_2=3)nounand(3x_1-x_2=2)');
    });

    test('three sub-rows with implied products: one join without spaces', async() => {
        const ed = await mount('equiv', '');
        ed.fields()[0].latex('x_1+2x_2=1');
        ed.rows()[0].querySelector('.sme-equiv-subadd').click();
        ed.fields()[1].latex('3x_2=3');
        ed.rows()[0].querySelector('.sme-equiv-subadd').click();
        ed.fields()[2].latex('x_3=0');
        ed.check();
        expect(ed.ta.value).toBe('(x_1+2x_2=1)nounand(3x_2=3)nounand(x_3=0)');
        expect(ed.ta.value).not.toMatch(/ nounand |nounand /);
    });

    test('an unfinished system keeps its sub-rows after Check and reload', async() => {
        const value = '(x_1+x_2=3) nounand (x_1-x_2)\n(x=1) nounand (y+)';
        const ed = await mount('equiv', value);
        expect(ed.rows().map((row) => ed.fields(row).length)).toEqual([2, 2]);
        ed.check();
        expect(ed.ta.value).toBe(value);
    });

    test('an empty sub-row is not written (no "()" STACK would refuse), and an older "()" is dropped', async() => {
        const ed = await mount('equiv', '');
        ed.fields()[0].latex('x=1');
        // "+" copies the sub-row it was pressed in; the student empties the copy.
        ed.rows()[0].querySelector('.sme-equiv-subadd').click();
        expect(ed.fields().length).toBe(2);
        ed.fields()[1].latex('');
        ed.check();
        expect(ed.ta.value).toBe('x=1');
        const old = await mount('equiv', '(x=1) nounand ()');
        expect(old.fields().length).toBe(1);
        expect(old.ta.value).toBe('(x=1) nounand ()');
    });

    test('a nounand inside brackets or a string is not a system join', async() => {
        const value = '[(a=1) nounand (b=2)]\nf("p nounand q")=1';
        const ed = await mount('equiv', value);
        expect(ed.rows().map((row) => ed.fields(row).length)).toEqual([1, 1]);
        expect(ed.ta.value).toBe(value);
    });

    test('a logical "and" typed in an equiv step stays "and" in one field', async() => {
        const ed = await mount('equiv', '');
        ed.fields()[0].latex('x>0\\land x<1');
        ed.check();
        expect(ed.ta.value).toBe('x>0 and x<1');
        expect(ed.fields().length).toBe(1);
    });

    test('the editor says what a row is (step) for screen readers', async() => {
        const ed = await mount('equiv', 'a');
        expect(ed.que.querySelector('.sme-equiv-wrap').getAttribute('data-sme-lines')).toBe('steps');
    });
});
