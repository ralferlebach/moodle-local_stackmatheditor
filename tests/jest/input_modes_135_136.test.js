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
 * #135 (F8) and #136 (F9): the author's input modes, with the real modules in jsdom.
 *
 * Real input_fields, textarea_fields, chain_template, stack_bridge, editor_toggle, the bundled
 * MathQuill and the real converters; only Moodle's string loader is a stub.
 *
 * #136 "chain" (algebraic input, template = STACK's syntax hint sent by the server):
 * - the template's own rules; every counter-example of the re-audit stays as typed;
 * - the template shown, nothing written at load, the unchanged template submitted as no answer;
 * - a result after the template goes to STACK as "first = result"; a stored "first = result" is
 *   shown as the whole calculation again, and an untouched reload writes nothing;
 * - a changed start, a further "=", a wrong relation: written as the editor has it;
 * - without the mode, and with the editor switched off, the input behaves as before (#100/#101).
 *
 * #135 "systems" (textarea input):
 * - which lines are states (the re-audit's counter-examples are not);
 * - states shown with their rows, nothing written at mount; an edit writes one line per state
 *   "(e1)nounand(e2)", for [3] and [3,3] rows, mixed with plain lines; "+" copies the whole state;
 * - an empty row is left out, an unfinished one keeps the state's rows after a reload;
 * - without the mode a line is one row as in #127.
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

describe('#136: chain_template', () => {
    const MATRIX = 'w = matrix([4],[2]) - matrix([2],[1]) =';

    test.each([
        ['s =', 's', 2],
        ['w = a - b =', 'w', 3],
        [MATRIX, 'w', 3],
        ['  f(x) = (x+1)^2 =  ', 'f(x)', 3],
    ])('a start of a calculation: %j', (text, first, members) => {
        expect(Chain.parse(text)).toEqual({text: text.trim(), first: first, members: members});
    });

    test.each([
        ['no "=" at the end', 'w = a - b'],
        ['nothing before "="', '= a ='],
        ['an empty member in between', 'w = = a ='],
        ['"==" ', 'x == y ='],
        ['"<="', 'x <= 3 ='],
        ['">="', 'x >= 3 ='],
        ['":="', 'x := 3 ='],
        ['"#"', 'x # 3 ='],
        ['a string', 'w = "a" ='],
        ['unbalanced brackets', 'w = (a - b ='],
        ['a closing bracket too many', 'w = a) - b ='],
        ['a logical word', 'x = 1 and y ='],
        ['two lines', 'x =\ny ='],
        ['not a string at all', null],
        ['empty', ''],
    ])('no start of a calculation: %s', (label, text) => {
        expect(Chain.parse(text)).toBeNull();
    });

    // The editor's Maxima of the template is what the template looks like after the converter;
    // here written out as tex2max spells it.
    const tpl = Chain.parse('w = a - b =');
    const tplMaxima = 'w=a-b=';

    test.each([
        ['the result after the template', 'w=a-b=c', 'w = c'],
        ['a longer result', 'w=a-b=c^2+1', 'w = c^2+1'],
        ['spaces of the converter do not matter', 'w = a - b = c', 'w = c'],
        ['exactly the template: no answer', 'w=a-b=', ''],
        ['a further "="', 'w=a-b=c=d', 'w=a-b=c=d'],
        ['"==" after the template', 'w=a-b==c', 'w=a-b==c'],
        ['"<=" after the template', 'w=a-b=c<=3', 'w=a-b=c<=3'],
        ['a changed start', 'w=a+b=c', 'w=a+b=c'],
        ['the start partly deleted', 'w=a=c', 'w=a=c'],
        ['a logical word in the result', 'w=a-b=c and d', 'w=a-b=c and d'],
        ['an unbalanced result', 'w=a-b=(c', 'w=a-b=(c'],
        ['a string in the result', 'w=a-b="c"', 'w=a-b="c"'],
        ['nothing at all', '', ''],
    ])('toInput: %s', (label, maxima, expected) => {
        expect(Chain.toInput(maxima, tpl, tplMaxima)).toBe(expected);
    });

    test.each([
        ['x=2=3'], ['x=1==2'], ['x=='], ['x= =3'], ['x<=3'], ['x=1 and y=2'], ['w=a-b=c'],
    ])('toInput without a template leaves %j as it is (no global chain collapse)', (maxima) => {
        expect(Chain.toInput(maxima, null, null)).toBe(maxima);
        expect(Chain.toInput(maxima, tpl, '')).toBe(maxima);
    });

    test.each([
        ['x=2=3', 'x=2=3'], ['x=1==2', 'x=1==2'], ['x==', 'x=='], ['x= =3', 'x= =3'], ['x=3', 'x = 3'], ['x=', ''],
    ])('toInput with the template "x =": %j -> %j', (maxima, expected) => {
        expect(Chain.toInput(maxima, Chain.parse('x ='), 'x=')).toBe(expected);
    });

    test.each([
        ['w = c', 'w = a - b = c'],
        ['w=matrix([2],[1])', 'w = a - b = matrix([2],[1])'],
        ['w = a - b =', 'w = a - b ='],
        ['v = c', 'v = c'],
        ['w = c = d', 'w = c = d'],
        ['w = c and d', 'w = c and d'],
        ['w', 'w'],
        ['', ''],
    ])('toEditor: %j is shown as %j', (value, shown) => {
        expect(Chain.toEditor(value, tpl)).toBe(shown);
    });

    test('toEditor of "s =": "s = 5" is already the whole calculation', () => {
        expect(Chain.toEditor('s = 5', Chain.parse('s ='))).toBe('s = 5');
    });

    test('isTemplate: the template itself, also spaced differently; nothing else', () => {
        expect(Chain.isTemplate('w = a - b =', tpl)).toBe(true);
        expect(Chain.isTemplate('w=a-b=', tpl)).toBe(true);
        expect(Chain.isTemplate('w = a - b = c', tpl)).toBe(false);
        expect(Chain.isTemplate('', tpl)).toBe(false);
        expect(Chain.isTemplate('w = a - b =', null)).toBe(false);
    });
});

describe('#136: an algebraic input with the mode "chain"', () => {
    const TEMPLATE = 'w = a - b =';
    const CHAIN = {'1': {ans1: {mode: 'chain', template: TEMPLATE}}};

    /**
     * One algebraic input whose value STACK rendered, with or without the mode.
     *
     * @param {string} value The input's value.
     * @param {Object} [modes] slotInputModes.
     * @returns {Promise<Object>} {que, input}.
     */
    async function oneInput(value, modes) {
        const que = question('<input type="text" name="q1:1_ans1" id="q1:1_ans1" data-stack-input-type="algebraic" '
            + `value="${value}">`);
        InputFields.attach(context(modes === undefined ? CHAIN : modes));
        await settle();
        return {que, input: que.querySelector('input[name="q1:1_ans1"]')};
    }

    test('a fresh attempt: the template is shown, nothing is written; submitted unchanged it is no answer', async() => {
        const {que, input} = await oneInput(TEMPLATE);
        expect(fieldOf(que).latex()).toBe('w=a-b=');
        expect(input.value).toBe(TEMPLATE);
        expect(que.querySelector('.sme-chain-hint').textContent).toContain('last "="');
        expect(que.querySelector('[data-sme-chain="1"]').getAttribute('aria-describedby'))
            .toContain(que.querySelector('.sme-chain-hint').id);
        submit();
        expect(input.value).toBe('');
    });

    test('a result typed after the template: STACK gets "first = result"', async() => {
        const {que, input} = await oneInput(TEMPLATE);
        fieldOf(que).latex('w=a-b=c^2');
        expect(input.value).toBe('w = c^2');
        submit();
        expect(input.value).toBe('w = c^2');
    });

    test('a stored answer is shown as the whole calculation again; untouched, nothing is written', async() => {
        const {que, input} = await oneInput('w = c^2');
        expect(fieldOf(que).latex()).toBe('w=a-b=c^{2}');
        expect(input.value).toBe('w = c^2');
        submit();
        expect(input.value).toBe('w = c^2');
    });

    test('the stored answer edited again keeps the contract', async() => {
        const {que, input} = await oneInput('w = c^2');
        fieldOf(que).latex('w=a-b=c^3');
        submit();
        expect(input.value).toBe('w = c^3');
    });

    test.each([
        ['a further "="', 'w=a-b=c=d', 'w=a-b=c=d'],
        ['a changed start', 'w=a+b=c', 'w=a+b=c'],
        ['"<=" after the template', 'w=a-b=c\\le 3', 'w=a-b=c<=3'],
    ])('%s goes to STACK as the editor has it', async(label, latex, expected) => {
        const {que, input} = await oneInput(TEMPLATE);
        fieldOf(que).latex(latex);
        submit();
        expect(input.value).toBe(expected);
    });

    test('a student who deletes everything sends an empty answer, as without the mode', async() => {
        const {que, input} = await oneInput(TEMPLATE);
        fieldOf(que).latex('');
        submit();
        expect(input.value).toBe('');
    });

    test('a matrix calculation (GEO-03 kind): the result after the given start', async() => {
        const matrix = 'w = matrix([4],[2]) - matrix([2],[1]) =';
        const {que, input} = await oneInput(matrix, {'1': {ans1: {mode: 'chain', template: matrix}}});
        const start = fieldOf(que).latex();
        expect(start).toContain('pmatrix');
        submit();
        expect(input.value).toBe('');
    });

    test('without the mode the template is the stored answer: untouched, it is sent as it is (#101)', async() => {
        const {input} = await oneInput(TEMPLATE, {});
        submit();
        expect(input.value).toBe(TEMPLATE);
    });

    test('a question of another usage keeps the normal behaviour (#126 usage rule)', async() => {
        const que = question('<input type="text" name="q7:1_ans1" id="q7:1_ans1" data-stack-input-type="algebraic" '
            + `value="${TEMPLATE}">`);
        InputFields.attach(Object.assign(context(CHAIN), {subscriptsUsage: 1}));
        await settle();
        expect(que.querySelector('[data-sme-chain]')).toBeNull();
        submit();
        expect(que.querySelector('input[name="q7:1_ans1"]').value).toBe(TEMPLATE);
    });

    test('a template the page cannot read leaves the input alone', async() => {
        const {que, input} = await oneInput('w = a', {'1': {ans1: {mode: 'chain', template: 'w = a'}}});
        expect(que.querySelector('[data-sme-chain]')).toBeNull();
        submit();
        expect(input.value).toBe('w = a');
    });

    test('with the editor switched off the input is STACK\'s own: the template stays (#100)', async() => {
        const {que, input} = await oneInput(TEMPLATE);
        que.querySelector('.sme-toggle-input').click();
        submit();
        expect(input.value).toBe(TEMPLATE);
    });
});

describe('#135: textarea_fields.systemParts', () => {
    test.each([
        ['(x+y=3) and (x-y=1)', ['x+y=3', 'x-y=1']],
        ['(x+y=3)nounand(x-y=1)nounand(z=2)', ['x+y=3', 'x-y=1', 'z=2']],
        ['(x+y=3) and (x-y=1) and (3*x=6)', ['x+y=3', 'x-y=1', '3*x=6']],
        ['(x=1) nounand (y=(2))', ['x=1', 'y=(2)']],
        ['(x=)nounand(y=2)', ['x=', 'y=2']],
    ])('a state: %j', (line, parts) => {
        expect(TextareaFields.systemParts(line)).toEqual(parts);
    });

    test.each([
        ['x>0 and x<3'],
        ['(x>0) and (x<3)'],
        ['x= and y=2'],
        ['(x=) and (y=2)'],
        ['(x==1) and (y=2)'],
        ['x=1 or y=2'],
        ['(x=1) or (y=2)'],
        ['(x=1) and y=2'],
        ['(x=1) and (y=2) or (z=3)'],
        ['(f(a and b)=1) and (y=2)'],
        ['("a"=1) and (y=2)'],
        ['[x=1 and y=2]'],
        ['(x=1)+(y=2) and (z=3)'],
        ['(x=1 and y=2)nounand(z=3)'],
        ['()nounand(y=2)'],
        ['x=1'],
        [''],
    ])('not a state: %j', (line) => {
        expect(TextareaFields.systemParts(line)).toBeNull();
    });
});

describe('#135: a textarea input with the mode "systems"', () => {
    const SYSTEMS = {'1': {ans1: {mode: 'systems'}}};

    /**
     * One textarea input with a value, with or without the mode.
     *
     * @param {string} value The textarea's value.
     * @param {Object} [modes] slotInputModes.
     * @returns {Promise<Object>} {que, ta, rows}.
     */
    async function oneTextarea(value, modes) {
        const que = question('<textarea name="q1:1_ans1" id="q1:1_ans1" data-stack-input-type="textarea"></textarea>');
        const ta = que.querySelector('textarea');
        ta.value = value;
        TextareaFields.attach(context(modes === undefined ? SYSTEMS : modes));
        await settle();
        return {que, ta, rows: () => Array.from(que.querySelectorAll('.sme-equiv-row'))};
    }

    /**
     * Replace a field's content like a student: select all, delete, type, release the key.
     *
     * @param {Object} field MathQuill field.
     * @param {string} text Text MathQuill types ('' only deletes).
     */
    function retype(field, text) {
        field.focus();
        field.select();
        field.keystroke('Backspace');
        if (text) {
            field.typedText(text);
        }
        field.el().dispatchEvent(new KeyboardEvent('keyup', {bubbles: true}));
    }

    /**
     * The MathQuill fields of a row.
     *
     * @param {HTMLElement} row Row.
     * @returns {Object[]} Fields.
     */
    function fieldsOf(row) {
        return Array.from(row.querySelectorAll('.mq-editable-field')).map((el) => window.MathQuill.getInterface(2)(el));
    }

    test('a state of three equations is one row with a brace and three sub-rows; nothing is written', async() => {
        const value = '(x+y+z=6) and (x-y=0) and (2*z=6)';
        const {que, ta, rows} = await oneTextarea(value);
        expect(rows()).toHaveLength(1);
        expect(fieldsOf(rows()[0])).toHaveLength(3);
        expect(rows()[0].querySelector('.sme-equiv-system-brace')).not.toBeNull();
        expect(que.querySelector('[data-sme-lines]').textContent).toContain('one state of an equation system');
        submit();
        expect(ta.value).toBe(value);
    });

    test('[3, 3]: two states; an edit writes one line per state, "(e1)nounand(e2)nounand(e3)"', async() => {
        const {ta, rows} = await oneTextarea('(x+y+z=6) and (x-y=0) and (2*z=6)\n(x+y+z=6) and (x-y=0) and (z=3)');
        expect(rows().map((r) => fieldsOf(r).length)).toEqual([3, 3]);
        retype(fieldsOf(rows()[1])[2], 'z=4');
        submit();
        expect(ta.value).toBe('(x+y+z=6)nounand(x-y=0)nounand(2*z=6)\n(x+y+z=6)nounand(x-y=0)nounand(z=4)');
    });

    test('a state, a plain line and a logical "and": only the state gets rows', async() => {
        const {ta, rows} = await oneTextarea('(x+y=3) and (x-y=1)\nx=2\nx>0 and x<3');
        expect(rows().map((r) => fieldsOf(r).length)).toEqual([2, 1, 1]);
        retype(fieldsOf(rows()[1])[0], 'x=3');
        submit();
        expect(ta.value.split('\n')).toEqual(['(x+y=3)nounand(x-y=1)', 'x=3', 'x>0 and x<3']);
    });

    test('"+" of a state copies the whole state as the next line (#130)', async() => {
        const {que, ta, rows} = await oneTextarea('(x+y=3) and (x-y=1)');
        que.querySelector('.sme-equiv-subadd').click();
        await settle();
        expect(rows().map((r) => fieldsOf(r).length)).toEqual([2, 2]);
        submit();
        expect(ta.value).toBe('(x+y=3)nounand(x-y=1)\n(x+y=3)nounand(x-y=1)');
    });

    test('an emptied row is left out; an unfinished one keeps the state\'s rows after a reload', async() => {
        const first = await oneTextarea('(x+y=3) and (x-y=1) and (z=1)');
        retype(fieldsOf(first.rows()[0])[1], '');
        retype(fieldsOf(first.rows()[0])[2], 'z=');
        submit();
        expect(first.ta.value).toBe('(x+y=3)nounand(z=)');

        loadModules();
        const again = await oneTextarea(first.ta.value);
        expect(again.rows().map((r) => fieldsOf(r).length)).toEqual([2]);
        submit();
        expect(again.ta.value).toBe('(x+y=3)nounand(z=)');
    });

    test('without the mode a state line stays one row (#127)', async() => {
        const {ta, rows} = await oneTextarea('(x+y=3) and (x-y=1)', {});
        expect(rows().map((r) => fieldsOf(r).length)).toEqual([1]);
        submit();
        expect(ta.value).toBe('(x+y=3) and (x-y=1)');
    });

    test('a question of another usage keeps the normal behaviour (#126 usage rule)', async() => {
        const que = question('<textarea name="q7:1_ans1" id="q7:1_ans1" data-stack-input-type="textarea"></textarea>');
        que.querySelector('textarea').value = '(x+y=3) and (x-y=1)';
        TextareaFields.attach(Object.assign(context(SYSTEMS), {subscriptsUsage: 1}));
        await settle();
        expect(Array.from(que.querySelectorAll('.sme-equiv-row')).map((r) => r.querySelectorAll('.mq-editable-field').length))
            .toEqual([1]);
    });

    test('the mode of another input or slot does not apply', async() => {
        const {rows} = await oneTextarea('(x+y=3) and (x-y=1)', {'1': {ans2: {mode: 'systems'}}, '2': {ans1: {mode: 'systems'}}});
        expect(rows().map((r) => fieldsOf(r).length)).toEqual([1]);
    });
});

describe('re-audit 2026121506: the cases JS and PHP decide alike (tests/fixtures/input_modes_contracts.json)', () => {
    const cases = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'fixtures', 'input_modes_contracts.json'), 'utf8'));

    test.each(cases.templates.map((c) => [c.text, c.first]))('ChainTemplate.parse(%j).first is %j (F9-2)', (text, first) => {
        const parsed = Chain.parse(text);
        expect(parsed ? parsed.first : null).toBe(first);
    });

    test.each(cases.results.map((c) => [c.maxima, c.value, c.template || 'w = a - b =', c.templateMaxima || 'w=a-b=']))(
        'ChainTemplate.toInput(%j) is %j (F9-2)', (maxima, value, template, templateMaxima) => {
            expect(Chain.toInput(maxima, Chain.parse(template), templateMaxima)).toBe(value);
        });

    test.each(cases.systems.map((c) => [c.line, c.rows]))('systemParts(%j) is %j (F8-2)', (line, rows) => {
        expect(TextareaFields.systemParts(line)).toEqual(rows);
    });

    test('isTemplate keeps names apart: "w = a b =" is not "w=ab=" (F9-2)', () => {
        const tpl = Chain.parse('w = a b =');
        expect(Chain.isTemplate('w=a b=', tpl)).toBe(true);
        expect(Chain.isTemplate('w  =  a   b  =', tpl)).toBe(true);
        expect(Chain.isTemplate('w=ab=', tpl)).toBe(false);
        expect(Chain.toEditor('w = c', tpl)).toBe('w = a b = c');
        expect(Chain.toEditor('w = (1]', tpl)).toBe('w = (1]');
    });

    test('held: the LaTeX as it is, a backslash always there; isHeld only for such values (F9-1)', () => {
        expect(Chain.held('w=a-b=\\int x')).toBe('w=a-b=\\int x');
        expect(Chain.held('w=a-b=x')).toBe('w=a-b=x\\,');
        expect(Chain.isHeld('w=a-b=\\int x')).toBe(true);
        expect(Chain.isHeld('w = c')).toBe(false);
        expect(Chain.isHeld('')).toBe(false);
        expect(Chain.isHeld(null)).toBe(false);
    });
});

// The structures the converter cannot write yet (tex2max problems), each after a valid start.
const UNFINISHED = [
    ['an empty matrix cell (matrix_cell_empty)', '\\begin{pmatrix}1&\\\\2&3\\end{pmatrix}', 'matrix_cell_empty'],
    ['an integral without its variable (integral_variable_missing)', '\\int x', 'integral_variable_missing'],
    ['a derivative without its operand (derivative_operand_missing)', '\\frac{d}{dx}', 'derivative_operand_missing'],
];

describe('re-audit 2026121506 F9-1: a chain the converter cannot write yet is invalid, never empty', () => {
    const TEMPLATE = 'w = a - b =';
    const CHAIN = {'1': {ans1: {mode: 'chain', template: TEMPLATE}}};

    /**
     * One algebraic input with the mode "chain".
     *
     * @param {string} value The input's value.
     * @returns {Promise<Object>} {que, input}.
     */
    async function oneInput(value) {
        const que = question('<input type="text" name="q1:1_ans1" id="q1:1_ans1" data-stack-input-type="algebraic" '
            + `value="${value.replace(/"/g, '&quot;')}">`);
        InputFields.attach(context(CHAIN));
        await settle();
        return {que, input: que.querySelector('input[name="q1:1_ans1"]')};
    }

    test.each(UNFINISHED)('%s: the input holds the LaTeX (STACK: invalid), the editor says what is missing',
        async(label, tail, code) => {
            const tex2max = loadAmd('tex2max');
            const {que, input} = await oneInput(TEMPLATE);
            fieldOf(que).latex('w=a-b=' + tail);
            const shown = fieldOf(que).latex();
            expect(tex2max.analyse(shown, {}).problems).toContain(code);
            expect(input.value).toBe(shown);
            expect(input.value).not.toBe('');
            expect(input.value).toContain('\\');
            submit();
            expect(input.value).toBe(shown);
        });

    test.each(UNFINISHED)('%s: after a valid answer the invalid edit replaces it (no stale value), the correction is written',
        async(label, tail) => {
            const {que, input} = await oneInput(TEMPLATE);
            fieldOf(que).latex('w=a-b=c');
            expect(input.value).toBe('w = c');
            fieldOf(que).latex('w=a-b=' + tail);
            expect(input.value).toBe(fieldOf(que).latex());
            fieldOf(que).latex('w=a-b=c+1');
            submit();
            expect(input.value).toBe('w = c+1');
        });

    test.each(UNFINISHED)('%s: a reload shows the held LaTeX; untouched it is sent again as it was', async(label, tail) => {
        const first = await oneInput(TEMPLATE);
        fieldOf(first.que).latex('w=a-b=' + tail);
        submit();
        const stored = first.input.value;
        expect(stored).toContain('\\');

        loadModules();
        const again = await oneInput(stored);
        expect(fieldOf(again.que).latex()).toBe(stored);
        submit();
        expect(again.input.value).toBe(stored);
        fieldOf(again.que).latex('w=a-b=5');
        submit();
        expect(again.input.value).toBe('w = 5');
    });

    test('back and forth (what an undo and redo produce): every state is written, none is empty', async() => {
        const {que, input} = await oneInput(TEMPLATE);
        const states = ['w=a-b=c', 'w=a-b=\\int x', 'w=a-b=c', 'w=a-b=\\int x', 'w=a-b=\\int x\\ dx'];
        const values = states.map((latex) => {
            fieldOf(que).latex(latex);
            return input.value;
        });
        expect(values[0]).toBe('w = c');
        expect(values[1]).toContain('\\int');
        expect(values[2]).toBe('w = c');
        expect(values[3]).toContain('\\int');
        expect(values[4]).toBe('w = integrate(x,x)');
        expect(values.every((v) => v !== '')).toBe(true);
    });

    test('only the unchanged template and a deliberately emptied editor are no answer', async() => {
        const untouched = await oneInput(TEMPLATE);
        submit();
        expect(untouched.input.value).toBe('');

        loadModules();
        const emptied = await oneInput(TEMPLATE);
        fieldOf(emptied.que).latex('w=a-b=\\int x');
        fieldOf(emptied.que).latex('');
        submit();
        expect(emptied.input.value).toBe('');
    });

    // #137 D01: this case expected the old behaviour without a mode ("w=\\int x" gave an empty
    // value, and the test asserted before the editor wrote anything). Replaced by the integrity
    // regression: without a mode the edit is held as well (the #137 tests below cover the rest).
    test('without the mode as well (#137): an unfinished structure is held as LaTeX, never empty', async() => {
        const que = question('<input type="text" name="q1:1_ans1" id="q1:1_ans1" data-stack-input-type="algebraic" value="">');
        InputFields.attach(context({}));
        await settle();
        fieldOf(que).latex('w=\\int x');
        await settle(50);
        expect(que.querySelector('input[name="q1:1_ans1"]').value).toBe(fieldOf(que).latex());
        expect(que.querySelector('input[name="q1:1_ans1"]').value).toContain('\\int');
    });
});

describe('re-audit 2026121506 F8-1: a row of a system the converter cannot write yet is invalid, never left out', () => {
    const SYSTEMS = {'1': {ans1: {mode: 'systems'}}};

    /**
     * One textarea input with the mode "systems".
     *
     * @param {string} value The textarea's value.
     * @param {Object} [modes] slotInputModes.
     * @returns {Promise<Object>} {que, ta, rows}.
     */
    async function oneTextarea(value, modes) {
        const que = question('<textarea name="q1:1_ans1" id="q1:1_ans1" data-stack-input-type="textarea"></textarea>');
        const ta = que.querySelector('textarea');
        ta.value = value;
        TextareaFields.attach(context(modes === undefined ? SYSTEMS : modes));
        await settle();
        return {que, ta, rows: () => Array.from(que.querySelectorAll('.sme-equiv-row'))};
    }

    /**
     * The MathQuill fields of a row.
     *
     * @param {HTMLElement} row Row.
     * @returns {Object[]} Fields.
     */
    function fieldsOf(row) {
        return Array.from(row.querySelectorAll('.mq-editable-field')).map((el) => window.MathQuill.getInterface(2)(el));
    }

    test.each(UNFINISHED)('%s in the middle row: the row stays in the line as LaTeX (STACK: invalid)', async(label, tail) => {
        const {ta, rows} = await oneTextarea('(x=1)nounand(y=2)nounand(z=2)');
        const middle = fieldsOf(rows()[0])[1];
        middle.latex('y=' + tail);
        submit();
        expect(ta.value).toBe('(x=1)nounand(' + middle.latex() + ')nounand(z=2)');
        expect(ta.value).toContain('\\');
        expect(ta.value).not.toBe('(x=1)nounand(z=2)');
    });

    test.each(UNFINISHED)('%s: a reload keeps the three rows and the held LaTeX; untouched it is sent as it was',
        async(label, tail) => {
            const first = await oneTextarea('(x=1)nounand(y=2)nounand(z=2)');
            fieldsOf(first.rows()[0])[1].latex('y=' + tail);
            submit();
            const stored = first.ta.value;

            loadModules();
            const again = await oneTextarea(stored);
            expect(again.rows().map((r) => fieldsOf(r).length)).toEqual([3]);
            expect(fieldsOf(again.rows()[0])[1].latex()).toBe(fieldsOf(first.rows()[0])[1].latex());
            submit();
            expect(again.ta.value).toBe(stored);
            fieldsOf(again.rows()[0])[1].latex('y=5');
            submit();
            expect(again.ta.value).toBe('(x=1)nounand(y=5)nounand(z=2)');
        });

    test('the issue\'s case: x=1, an incomplete matrix, z=2 is not sent as the system of x=1 and z=2', async() => {
        const {ta, rows} = await oneTextarea('(x=1)nounand(y=2)nounand(z=2)');
        fieldsOf(rows()[0])[1].latex('y=\\begin{pmatrix}1&\\\\2&3\\end{pmatrix}');
        submit();
        expect(ta.value).not.toBe('(x=1)nounand(z=2)');
        expect(ta.value.split('nounand')).toHaveLength(3);
    });

    test('a deliberately emptied row is left out (as specified, #135); an unfinished one is not', async() => {
        const {ta, rows} = await oneTextarea('(x=1)nounand(y=2)nounand(z=2)');
        fieldsOf(rows()[0])[1].latex('');
        submit();
        expect(ta.value).toBe('(x=1)nounand(z=2)');
        fieldsOf(rows()[0])[1].latex('y=\\int x');
        submit();
        expect(ta.value).toContain('\\int');
        expect(ta.value.split('nounand')).toHaveLength(3);
    });

    test('a plain line of the input the converter cannot write yet is held as well', async() => {
        const {ta, rows} = await oneTextarea('x=1');
        fieldsOf(rows()[0])[0].latex('x=\\int x');
        submit();
        expect(ta.value).toContain('\\int');
    });

    // #137 D01: this case expected the old behaviour without a mode ("x=1" and an empty line).
    // Replaced by the integrity regression: the unfinished row stays in the list as its LaTeX.
    test('without the mode as well (#137): an unfinished row stays in the list as LaTeX, never an empty line', async() => {
        const {ta, rows} = await oneTextarea('x=1\ny=2', {});
        fieldsOf(rows()[1])[0].latex('y=\\int x');
        submit();
        expect(ta.value).toBe('x=1\n' + fieldsOf(rows()[1])[0].latex());
        expect(ta.value).toContain('\\int');
    });
});
