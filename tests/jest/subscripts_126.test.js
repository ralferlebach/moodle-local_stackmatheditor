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
 * #126: numeric variable indices and STACK's consolidatesubscripts option.
 *
 * D01: both modes, atom boundaries and the cases of the issue's table; numeric and letter indices,
 * typing with the real MathQuill (cursor, further digits, leaving the index, Backspace, Ctrl+Z,
 * an opening bracket), IME, and the existing round trips (#59) unchanged.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const $ = require('jquery');
const {loadAmd, loadDefinitions} = require('./amd_loader');

window.jQuery = $;
// eslint-disable-next-line no-new-func
new Function('window', 'document', 'jQuery',
    fs.readFileSync(path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js'), 'utf8')
).call(window, window, document, $);

const Subscripts = loadAmd('subscripts');
const tex2max = loadAmd('tex2max');
const max2tex = loadAmd('max2tex');
const defs = loadDefinitions();

const MODES = ['explicit_single', 'explicit_multi', 'space_single', 'space_multi', 'stack'];

describe('#126 the rule per field', () => {
    const ctx = {slotSubscripts: {3: {ans1: {c: 1, s: 1}, ans2: {c: 1, s: 2}, ans3: {c: 1, s: 5}, ans4: {c: 1, s: 4}}}};

    test('active only where STACK consolidates and reads x1 like x_1', () => {
        expect(Subscripts.ruleFor(ctx, 3, 'q7:3_ans1')).toEqual({consolidate: true, insertstars: 1, active: true, unknown: false});
        expect(Subscripts.ruleFor(ctx, 3, 'q7:3_ans4').active).toBe(true);
        // Single-character variables: STACK reads x1 as x*1.
        expect(Subscripts.ruleFor(ctx, 3, 'q7:3_ans2')).toEqual({consolidate: true, insertstars: 2, active: false, unknown: false});
        expect(Subscripts.ruleFor(ctx, 3, 'q7:3_ans3').active).toBe(false);
    });

    test('missing option, other slot, unknown name, no slot data: off', () => {
        expect(Subscripts.ruleFor(ctx, 3, 'q7:3_ans9')).toEqual({consolidate: false, insertstars: -1, active: false, unknown: false});
        expect(Subscripts.ruleFor(ctx, 4, 'q7:4_ans1').active).toBe(false);
        expect(Subscripts.ruleFor(ctx, 3, 'something').active).toBe(false);
        expect(Subscripts.ruleFor({}, 3, 'q7:3_ans1').active).toBe(false);
        expect(Subscripts.ruleFor(undefined, 3, 'q7:3_ans1').active).toBe(false);
    });

    test('bound to the rendered usage and the fields of the page: anything else is unknown and off', () => {
        document.body.innerHTML = '<input name="q7:3_ans1"><textarea name="q7:3_ans3"></textarea><input name="other">';
        const known = document.querySelector('[name="q7:3_ans1"]');
        const bound = Object.assign({}, ctx, {subscriptsUsage: 7, initialFields: Subscripts.initialFields(document)});
        expect(Subscripts.ruleFor(bound, 3, 'q7:3_ans1', known)).toEqual({consolidate: true, insertstars: 1, active: true, unknown: false});
        // Another usage (a fragment of another attempt or preview) is not described by the map.
        expect(Subscripts.ruleFor(bound, 3, 'q8:3_ans1')).toEqual({consolidate: false, insertstars: -1, active: false, unknown: true});
        // The same name in a fragment swapped in later: another question could stand there.
        const swapped = document.createElement('input');
        swapped.name = 'q7:3_ans1';
        document.body.appendChild(swapped);
        expect(Subscripts.ruleFor(bound, 3, 'q7:3_ans1', swapped)).toEqual({consolidate: false, insertstars: -1, active: false, unknown: true});
        // A page without usage (preview) still guards by element.
        const preview = Object.assign({}, ctx, {initialFields: Subscripts.initialFields(document)});
        expect(Subscripts.ruleFor(preview, 3, 'q7:3_ans1', known).active).toBe(true);
    });

    test('the safe insertstars values are the server\'s', () => {
        const php = fs.readFileSync(path.resolve(__dirname, '..', '..', 'classes', 'stack_inputs.php'), 'utf8');
        const m = /SUBSCRIPT_SAFE_INSERTSTARS = \[([^\]]*)\]/.exec(php);
        expect(m[1].split(',').map((v) => parseInt(v, 10))).toEqual(Subscripts.SAFE_INSERTSTARS);
    });
});

describe('#126 drawing a stored answer (reconstruction)', () => {
    const table = [
        // The issue's table, option on: x1 and x_1 are both drawn as an index.
        ['x1', 'x_1'], ['x_1', 'x_1'], ['x12', 'x_12'], ['x_12', 'x_12'], ['x01', 'x_01'], ['x_01', 'x_01'],
        // Letter indices unchanged.
        ['x_y', 'x_y'], ['U_max', 'U_max'],
        // Only whole atoms: functions, numbers, double indices, mixed tokens, constants.
        ['f1(x)', 'f1(x)'], ['f1 (x)', 'f1 (x)'], ['1e3', '1e3'], ['2*x', '2*x'], ['x_1_2', 'x_1_2'], ['x_y1', 'x_y1'],
        ['x1y', 'x1y'], ['%e1', '%e1'], ['3.x1', '3.x1'],
        // Inside expressions.
        ['2*x1+y12', '2*x_1+y_12'], ['a1*b2', 'a_1*b_2'], ['sin(x1)', 'sin(x_1)'], ['x1^2', 'x_1^2'], ['omega2', 'omega_2'],
        // A STACK string is text.
        ['"x1"+x1', '"x1"+x_1'],
    ];
    test.each(table)('%s -> %s', (stored, drawn) => {
        expect(Subscripts.expandAtoms(stored)).toBe(drawn);
    });

    test('strings stay text, also with escaped quotes; only whole numeric atoms are drawn as indices', () => {
        expect(Subscripts.expandAtoms('"a\\"x1"+x1')).toBe('"a\\"x1"+x_1');
        expect(Subscripts.expandAtoms('"x1\\\\"+x1')).toBe('"x1\\\\"+x_1');
        expect(Subscripts.expandAtoms('"open x1')).toBe('"open x1');
        expect(Subscripts.expandAtoms('x1y+a1b2+x12+f1(x)+1e3+x1.5')).toBe('x1y+a1b2+x_12+f1(x)+1e3+x1.5');
    });

    test('units of a units input never get an index; case matters', () => {
        const exclude = Subscripts.exclusions(defs, true);
        expect(Subscripts.expandAtoms('m2+x1', {exclude})).toBe('m2+x_1');
        expect(Subscripts.expandAtoms('M2', {exclude})).toBe('M_2');
        expect(Subscripts.exclusions(defs, false)).toEqual({});
    });

    test('max2tex: option on draws x_{1} for x1 and x_1; option off keeps x1 on the line', () => {
        MODES.forEach((variableMode) => {
            const on = {defs, variableMode, consolidateSubscripts: true};
            const off = {defs, variableMode};
            expect(max2tex.convert('x1', on)).toBe('x_{1}');
            expect(max2tex.convert('x_1', on)).toBe('x_{1}');
            expect(max2tex.convert('x01', on)).toBe('x_{01}');
            expect(max2tex.convert('x1', off)).toBe('x1');
            expect(max2tex.convert('x_1', off)).toBe('x_{1}');
            expect(max2tex.convert('U_max', on)).toBe('U_{max}');
            expect(max2tex.convert('f1(x)', on)).toBe(max2tex.convert('f1(x)', off));
        });
    });

    test('the index is sent as x_1 (STACK consolidates), leading zeros and letter indices kept', () => {
        MODES.forEach((variableMode) => {
            const opts = {defs, variableMode};
            expect(tex2max.convert('x_{1}', opts)).toBe('x_1');
            expect(tex2max.convert('x_{12}', opts)).toBe('x_12');
            expect(tex2max.convert('x_{01}', opts)).toBe('x_01');
            expect(tex2max.convert('U_{max}', opts)).toBe('U_max');
            // #59: U_{m}ax is never U_max.
            expect(tex2max.convert('U_{m}ax', opts)).not.toBe('U_max');
        });
    });

    test('round trip on: stored x1 -> drawn x_{1} -> sent x_1, which STACK consolidates to x1', () => {
        MODES.forEach((variableMode) => {
            const latex = max2tex.convert('x1+2*y12', {defs, variableMode, consolidateSubscripts: true});
            expect(tex2max.convert(latex, {defs, variableMode}).replace(/\s+/g, '')).toMatch(/^x_1\+2\*?y_12$/);
        });
    });
});

describe('#126 typing with the real MathQuill', () => {
    /**
     * A MathQuill field with the index behaviour of an input where STACK consolidates subscripts.
     *
     * @param {string} [variableMode] The slot's variable mode.
     * @param {Object} [extra] More conversion options.
     * @returns {Object} {field, textarea}.
     */
    function makeField(variableMode = 'explicit_multi', extra = {}) {
        const span = document.createElement('span');
        document.body.appendChild(span);
        const field = window.MathQuill.getInterface(2).MathField(span, {
            spaceBehavesLikeTab: false,
            disableAutoSubstitutionInSubscripts: true,
            autoOperatorNamesOnlyWholeWord: true,
        });
        const convOpts = Object.assign({defs, variableMode}, extra);
        const handle = Subscripts.attach(field, {
            exclude: extra.exclude,
            convert: (latex) => tex2max.convert(latex, convOpts),
        });
        expect(handle).not.toBeNull();
        field.focus();
        return {field, textarea: field.el().querySelector('textarea')};
    }

    /**
     * Type like a keyboard: keydown first; what nobody prevented is typed by MathQuill.
     *
     * @param {Object} f Result of makeField().
     * @param {string} text Characters to type.
     * @param {Object} [init] Extra KeyboardEvent properties.
     */
    function type(f, text, init = {}) {
        for (const ch of text) {
            const event = new window.KeyboardEvent('keydown', Object.assign({key: ch, bubbles: true, cancelable: true}, init));
            f.textarea.dispatchEvent(event);
            if (!event.defaultPrevented) {
                f.field.typedText(ch);
            }
        }
    }

    /**
     * Press a key without a character (Backspace) or a shortcut (Ctrl+Z).
     *
     * @param {Object} f Result of makeField().
     * @param {string} key Key.
     * @param {Object} [init] Extra KeyboardEvent properties.
     */
    function press(f, key, init = {}) {
        const event = new window.KeyboardEvent('keydown', Object.assign({key, bubbles: true, cancelable: true}, init));
        f.textarea.dispatchEvent(event);
        if (!event.defaultPrevented && key.length > 1) {
            f.field.keystroke(key);
        }
    }

    test('a digit after a variable opens an index with the cursor in it; more digits extend it', () => {
        const f = makeField();
        type(f, 'x1');
        expect(f.field.latex()).toBe('x_{1}');
        type(f, '2');
        expect(f.field.latex()).toBe('x_{12}');
    });

    test('leading zeros stay, and anything else continues after the index', () => {
        const f = makeField();
        type(f, 'x01+y2');
        expect(f.field.latex()).toBe('x_{01}+y_{2}');
        expect(tex2max.convert(f.field.latex(), {defs, variableMode: 'explicit_multi'})).toBe('x_01+y_2');
    });

    test('several letters, a number in front, a Greek letter', () => {
        let f = makeField();
        type(f, 'ab1');
        expect(f.field.latex()).toBe('ab_{1}');
        f = makeField();
        type(f, '2x1');
        expect(f.field.latex()).toBe('2x_{1}');
        f = makeField();
        f.field.cmd('\\omega');
        type(f, '2');
        expect(f.field.latex()).toBe('\\omega_{2}');
    });

    test('single-character variable mode: an index only where the field sends the same atom', () => {
        let f = makeField('explicit_single');
        type(f, 'x1');
        expect(f.field.latex()).toBe('x_{1}');
        // The field reads xy_{1} as the identifier xy_1, but xy1 as x*y1: no silent reinterpretation.
        expect(tex2max.convert('xy_{1}', {defs, variableMode: 'explicit_single'})).toBe('xy_1');
        expect(tex2max.convert('xy1', {defs, variableMode: 'explicit_single'})).toBe('x*y1');
        f = makeField('explicit_single');
        type(f, 'xy1');
        expect(f.field.latex()).toBe('xy1');
    });

    test('f1(x): an opening bracket puts the digits back on the line (a function name)', () => {
        const f = makeField();
        type(f, 'f12(');
        expect(f.field.latex().startsWith('f12\\left(')).toBe(true);
    });

    test('Ctrl+Z right after the index was opened puts the digit back; later it does nothing special', () => {
        let f = makeField();
        type(f, 'x1');
        press(f, 'z', {ctrlKey: true});
        expect(f.field.latex()).toBe('x1');
        f = makeField();
        type(f, 'x1');
        // A real keyboard sends the modifier's own keydown first.
        press(f, 'Meta', {metaKey: true});
        press(f, 'z', {metaKey: true});
        expect(f.field.latex()).toBe('x1');
        f = makeField();
        type(f, 'x1');
        press(f, 'Control', {ctrlKey: true});
        press(f, 'z', {ctrlKey: true});
        expect(f.field.latex()).toBe('x1');
        f = makeField();
        type(f, 'x12');
        // Not directly after opening any more: Ctrl+Z is left to the browser.
        press(f, 'z', {ctrlKey: true});
        expect(f.field.latex()).toBe('x_{12}');
    });

    test('Backspace removes digits of the index and then the index', () => {
        const f = makeField();
        type(f, 'x12');
        press(f, 'Backspace');
        expect(f.field.latex()).toBe('x_{1}');
        type(f, '3');
        expect(f.field.latex()).toBe('x_{13}');
        press(f, 'Backspace');
        press(f, 'Backspace');
        press(f, 'Backspace');
        expect(f.field.latex()).toBe('x');
    });

    test('no index inside an index or exponent, in the middle of a name, after a function name, or with a selection', () => {
        let f = makeField();
        f.field.latex('x_{y}');
        f.field.keystroke('Left');
        type(f, '1');
        expect(f.field.latex()).toBe('x_{y1}');
        f = makeField();
        f.field.latex('x^{a}');
        f.field.keystroke('Left');
        type(f, '2');
        expect(f.field.latex()).toBe('x^{a2}');
        f = makeField();
        type(f, 'xy');
        f.field.keystroke('Left');
        type(f, '1');
        expect(f.field.latex()).toBe('x1y');
        f = makeField();
        type(f, 'sin');
        type(f, '2');
        expect(f.field.latex()).toBe('\\sin2');
        f = makeField();
        type(f, 'x');
        f.field.keystroke('Shift-Left');
        type(f, '1');
        expect(f.field.latex()).toBe('1');
    });

    test('an identifier with digits inside (a1b): no index for the next digit', () => {
        const f = makeField();
        f.field.latex('a1b');
        type(f, '2');
        expect(f.field.latex()).toBe('a1b2');
    });

    test('typed key by key, a letter after the digits puts them back: x1y and a1b2 are what was typed', () => {
        // STACK reads x1y as x1*y (insertstars 1, 4, 6), refuses it with 0 and 3; "x_1 y", which
        // the stack variable mode would send for x_{1}y, is refused with 1 and accepted with 3
        // (Nachweis 126/seq_probe_m45.json). So the index must not survive the next letter.
        for (const variableMode of MODES) {
            for (const [keys, plain] of [['x1y', 'x1y'], ['a1b2', 'a1b2'], ['x12y', 'x12y'], ['x1y2', 'x1y2']]) {
                const f = makeField(variableMode);
                type(f, keys);
                expect([variableMode, keys, f.field.latex()]).toEqual([variableMode, keys, plain]);
                const sent = tex2max.convert(f.field.latex(), {defs, variableMode});
                expect([variableMode, keys, sent]).toEqual([variableMode, keys, tex2max.convert(plain, {defs, variableMode})]);
            }
        }
    });

    test('what ends a name keeps the index: operators, space, closing bracket, comma, equals', () => {
        for (const [keys, latex] of [['x1+y', 'x_{1}+y'], ['x1*y', 'x_{1}\\cdot y'], ['x1=2', 'x_{1}=2'],
            ['x1,y', 'x_{1},y'], ['x1-2', 'x_{1}-2']]) {
            const f = makeField();
            type(f, keys);
            expect([keys, f.field.latex()]).toEqual([keys, latex]);
        }
    });

    test('a command, a decimal point or a prime after the digits puts them back', () => {
        for (const [keys, latex] of [['x1.5', 'x1.5'], ["x1'", "x1'"], ['x1_2', 'x1_{2}']]) {
            const f = makeField();
            type(f, keys);
            expect([keys, f.field.latex()]).toEqual([keys, latex]);
        }
    });

    test('a unit of a units input keeps its digits', () => {
        const exclude = Subscripts.exclusions(defs, true);
        const f = makeField('explicit_multi', {units: true, exclude});
        type(f, 'm2');
        expect(f.field.latex()).toBe('m2');
    });

    /**
     * Commit text the way an input method does: a keydown MathQuill marks as composing (229),
     * the text in MathQuill's textarea, then the input event. A simulation of the browser's IME
     * path - the device acceptance is #106's.
     *
     * @param {Object} f Result of makeField().
     * @param {string} text Committed text.
     * @param {string} [inputType] InputEvent type.
     * @returns {Promise<void>}
     */
    async function commit(f, text, inputType = 'insertCompositionText') {
        f.textarea.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Process', keyCode: 229, bubbles: true, cancelable: true}));
        f.textarea.value = text;
        f.textarea.dispatchEvent(new window.InputEvent('input', {inputType, data: text, bubbles: true}));
        await new Promise((resolve) => setTimeout(resolve, 30));
    }

    test('IME composition: the keydown is left to MathQuill; the committed digit becomes the index once', async() => {
        const f = makeField();
        type(f, 'x');
        const event = new window.KeyboardEvent('keydown', {key: '1', keyCode: 229, bubbles: true, cancelable: true});
        f.textarea.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
        f.textarea.value = '1';
        f.textarea.dispatchEvent(new window.InputEvent('input', {inputType: 'insertCompositionText', data: '1', bubbles: true}));
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(f.field.latex()).toBe('x_{1}');
        // A second committed digit extends the index; Ctrl+Z right after opening puts it back.
        await commit(f, '2');
        expect(f.field.latex()).toBe('x_{12}');
        const g = makeField();
        type(g, 'x');
        await commit(g, '1');
        press(g, 'z', {ctrlKey: true});
        expect(g.field.latex()).toBe('x1');
    });

    test('IME: a soft keyboard committing key by key (Android: 229 for each), and the same rules', async() => {
        const f = makeField();
        await commit(f, 'x', 'insertText');
        await commit(f, '1', 'insertText');
        expect(f.field.latex()).toBe('x_{1}');
        await commit(f, '+', 'insertText');
        expect(f.field.latex()).toBe('x_{1}+');
        const r = makeField();
        await commit(r, 'x');
        await commit(r, '1');
        await commit(r, 'y');
        expect(r.field.latex()).toBe('x1y');
        const h = makeField();
        await commit(h, 'f');
        await commit(h, '1');
        await commit(h, '(');
        expect(h.field.latex()).toMatch(/^f1\\left\(/);
        const g = makeField();
        g.field.latex('a1b');
        await commit(g, '2');
        expect(g.field.latex()).toBe('a1b2');
        const u = makeField('explicit_multi', {units: true, exclude: Subscripts.exclusions(defs, true)});
        await commit(u, 'm');
        await commit(u, '2');
        expect(u.field.latex()).toBe('m2');
    });

    test('paste and drop are not touched; a modifier alone or Ctrl+1 changes nothing', async() => {
        const f = makeField();
        type(f, 'x');
        f.textarea.value = '1';
        f.textarea.dispatchEvent(new window.InputEvent('input', {inputType: 'insertFromPaste', data: '1', bubbles: true}));
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(f.field.latex()).not.toBe('x_{1}');
        const g = makeField();
        type(g, 'x');
        type(g, '1', {isComposing: true});
        expect(g.field.latex()).toBe('x1');
    });

    test('a hardware digit is handled once: no second index from its input event', async() => {
        const f = makeField();
        type(f, 'x1');
        f.textarea.dispatchEvent(new window.InputEvent('input', {inputType: 'insertText', data: '1', bubbles: true}));
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(f.field.latex()).toBe('x_{1}');
    });

    test('a field without the option is unchanged: x1 stays on the line', () => {
        const span = document.createElement('span');
        document.body.appendChild(span);
        const field = window.MathQuill.getInterface(2).MathField(span);
        field.focus();
        const textarea = field.el().querySelector('textarea');
        for (const ch of 'x1') {
            const event = new window.KeyboardEvent('keydown', {key: ch, bubbles: true, cancelable: true});
            textarea.dispatchEvent(event);
            field.typedText(ch);
        }
        expect(field.latex()).toBe('x1');
    });

    test('attach refuses what it cannot watch', () => {
        expect(Subscripts.attach(null, {convert: () => ''})).toBeNull();
        expect(Subscripts.attach({}, {convert: () => ''})).toBeNull();
    });
});

describe('#126 the toolbar group', () => {
    test('variable_decorations: its own group with one index button; power_root unchanged (catalogue)', () => {
        // The catalogue exported from definitions.php (export_buttons.php); "off by default" is
        // checked in PHPUnit (subscripts_126_test.php).
        const buttons = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'buttons.json'), 'utf8'));
        const decorations = buttons.filter((b) => b.group === 'variable_decorations');
        expect(decorations).toEqual([expect.objectContaining({kind: 'write', template: '_{}', left: 1})]);
        expect(buttons.filter((b) => b.group === 'power_root').map((b) => b.template))
            .toEqual(['^{}', '\\sqrt{}', '\\nthroot{}{}']);
    });

    test('the index button writes an index with the cursor in it', () => {
        const span = document.createElement('span');
        document.body.appendChild(span);
        const field = window.MathQuill.getInterface(2).MathField(span, {
            disableAutoSubstitutionInSubscripts: true,
            autoOperatorNamesOnlyWholeWord: true,
        });
        field.typedText('U');
        // As the toolbar does with write + left.
        field.write('_{}');
        field.keystroke('Left');
        field.typedText('ab');
        expect(field.latex()).toBe('U_{ab}');
        expect(tex2max.convert(field.latex(), {defs, variableMode: 'explicit_multi'})).toBe('U_ab');
    });
});
