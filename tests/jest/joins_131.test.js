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
 * #131 (F-127-A): the editor's own nounand/nounor joins in an algebraic answer have no spaces.
 *
 * STACK's algebraic input refuses "(x=1) nounand (2y=3)" and "(2x=4) nounor (2x=-4)" with
 * insertstars 1 or 2 ("Illegal spaces") and accepts the same answers without the two spaces;
 * both spellings parse to the same expression and AlgEquiv grades them alike (native probe,
 * docs/INTEROP.md). What changes, and what does not:
 *
 * - a cases system (tex2max) and the rows of the algebraic system editor (input_fields) are
 *   joined by "nounand" without spaces; ± and ∓ give exactly two alternatives joined by
 *   "nounor" without spaces; nested groups keep their brackets;
 * - a student's own "and" and "or" (the ∧ and ∨ buttons) keep their spaces, nothing else of the
 *   answer is tightened;
 * - a stored answer with the spaces of earlier builds reads as before and is not rewritten when
 *   the editor starts (#112); it is written in the new spelling only when the student changes it.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

'use strict';

const fs = require('fs');
const path = require('path');
const $ = require('jquery');
const {loadAmd, loadDefinitions} = require('./amd_loader');

window.jQuery = $;
// eslint-disable-next-line no-new-func
new Function('window', 'document', 'jQuery',
    fs.readFileSync(path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js'), 'utf8')
).call(window, window, document, $);

const tex2max = loadAmd('tex2max');
const max2tex = loadAmd('max2tex');
const defs = loadDefinitions();
const MODES = ['stack', 'explicit_single', 'explicit_multi', 'space_single', 'space_multi'];
const opts = (mode) => ({defs, variableMode: mode});

describe.each(MODES)('#131 tex2max (%s): the editor\'s joins have no spaces', (mode) => {
    test.each([
        ['a cases system', '\\begin{cases}x+y=3\\\\x-y=1\\end{cases}', '(x+y=3)nounand(x-y=1)'],
        ['three rows', '\\begin{cases}x=1\\\\y=2\\\\z=3\\end{cases}', '(x=1)nounand(y=2)nounand(z=3)'],
        ['± gives two alternatives', 'x=\\pm 2', '(x=2)nounor(x=-2)'],
        ['coupled ± and ∓: exactly two alternatives', 'x=a\\pm b\\mp c', '(x=a+b-c)nounor(x=a-b+c)'],
        ['± in a system: the system is the group of each alternative',
            '\\begin{cases}x=\\pm 1\\\\y=\\pm 2\\end{cases}', '((x=1)nounand(y=2))nounor((x=-1)nounand(y=-2))'],
    ])('%s', (name, latex, maxima) => {
        const out = tex2max.convert(latex, opts(mode));
        expect(out).toBe(maxima);
        expect((out.match(/nounor/g) || []).length).toBeLessThanOrEqual(1);
        expect(out).not.toMatch(/ noun(and|or) /);
    });

    test('the round trip is stable in the new spelling', () => {
        ['(x+y=3)nounand(x-y=1)', '(x=2)nounor(x=-2)', '((x=1)nounand(y=2))nounor((x=-1)nounand(y=-2))'].forEach((maxima) => {
            expect(tex2max.convert(max2tex.convert(maxima, opts(mode)), opts(mode))).toBe(maxima);
        });
    });

    test('a student\'s own "and" and "or" keep their spaces; nothing else is tightened', () => {
        expect(tex2max.convert('\\left(x>0\\right)\\land\\left(x<5\\right)', opts(mode))).toBe('(x>0) and (x<5)');
        expect(tex2max.convert('\\left(x=1\\right)\\lor\\left(x=2\\right)', opts(mode))).toBe('(x=1) or (x=2)');
        expect(tex2max.convert('x=\\pm\\sqrt{2}\\land y=3', opts(mode))).toBe('(x=sqrt(2) and y=3)nounor(x=-sqrt(2) and y=3)');
    });
});

describe('#131 max2tex: both spellings read alike', () => {
    test.each([
        ['(x+y=3) nounand (x-y=1)', '(x+y=3)nounand(x-y=1)'],
        ['(x=2) nounor (x=-2)', '(x=2)nounor(x=-2)'],
        ['(x=a+b-c) nounor (x=a-b+c)', '(x=a+b-c)nounor(x=a-b+c)'],
        ['((x=1) nounand (y=2)) nounor ((x=-1) nounand (y=-2))', '((x=1)nounand(y=2))nounor((x=-1)nounand(y=-2))'],
    ])('%s', (spaced, tight) => {
        expect(max2tex.convert(tight, opts('stack'))).toBe(max2tex.convert(spaced, opts('stack')));
    });

    test('a name that ends or starts with the keyword is not a join', () => {
        expect(max2tex.convert('(a)xnounor(b)', opts('stack'))).not.toMatch(/\\pm|\\lor/);
        expect(max2tex.convert('(x=1)nounandy', opts('stack'))).not.toMatch(/cases/);
    });
});

describe('#131 the algebraic system editor (input_fields)', () => {
    let InputFields;

    beforeEach(() => {
        jest.resetModules();
        const Bridge = loadAmd('stack_bridge');
        const deps = {
            'jquery': $,
            'core/str': {
                // eslint-disable-next-line camelcase
                get_string: () => Promise.resolve(''),
                // eslint-disable-next-line camelcase
                get_strings: (list) => Promise.resolve(list.map(() => '')),
            },
            'local_stackmatheditor/stack_bridge': Bridge,
            'local_stackmatheditor/editor_toggle': loadAmd('editor_toggle'),
        };
        InputFields = loadAmd('input_fields', deps);
        document.body.innerHTML = '<form id="responseform" action="#" method="post"></form>';
        document.getElementById('responseform').addEventListener('submit', (e) => e.preventDefault());
    });

    /**
     * One algebraic input holding a stored system; the editor built and settled.
     *
     * @param {string} value Stored answer.
     * @returns {Promise<Object>} {que, input, rows()}.
     */
    async function mount(value) {
        const que = document.createElement('div');
        que.className = 'que stack';
        que.innerHTML = `<div class="formulation"><input type="text" name="q1:1_ans1" data-stack-input-type="algebraic"
            value="${value}"><button type="submit" name="q1:1_-submit">Check</button></div>`;
        document.getElementById('responseform').appendChild(que);
        InputFields.attach({
            MQ: window.MathQuill.getInterface(2), defs, slotConfigs: {}, instanceDefaults: {}, slotVarModes: {},
            instanceVarMode: 'stack', isCommaDecimal: () => false, localeComma: false,
            extractSlot: (name) => Number(((name || '').match(/:(\d+)_/) || [0, 0])[1]),
            slotEnabled: null, defaultEnabled: true, allowStudentToggle: true, slotStudentToggle: {},
            maxDimension: 5, slotMaxDimension: {}, dbg: () => undefined,
        });
        await new Promise((resolve) => setTimeout(resolve, 400));
        const MQ = window.MathQuill.getInterface(2);
        return {
            que,
            input: que.querySelector('input[name="q1:1_ans1"]'),
            rows: () => [...que.querySelectorAll('.sme-system-row .mq-editable-field')].map((el) => MQ(el)),
        };
    }

    test('a stored system with the old spaces is read as two rows and not rewritten (#112)', async() => {
        const ed = await mount('(x+y=3) nounand (x-y=1)');
        expect(ed.rows()).toHaveLength(2);
        expect(ed.input.value).toBe('(x+y=3) nounand (x-y=1)');
    });

    test('a row the student changes: the system is written without spaces around the join', async() => {
        const ed = await mount('(x+y=3) nounand (x-y=1)');
        const second = ed.rows()[1];
        second.focus();
        second.select();
        second.keystroke('Backspace');
        second.typedText('x-3y=1');
        second.el().dispatchEvent(new KeyboardEvent('keyup', {bubbles: true}));
        await new Promise((resolve) => setTimeout(resolve, 600));
        // An implied product in the second row: the spelling STACK accepts with insertstars 1 and 2.
        expect(ed.input.value).toBe('(x+y=3)nounand(x-3y=1)');
    });

    test('a stored system in the new spelling is read as two rows as well', async() => {
        const ed = await mount('(x+y=3)nounand(x-y=1)');
        expect(ed.rows()).toHaveLength(2);
        expect(ed.input.value).toBe('(x+y=3)nounand(x-y=1)');
    });
});
