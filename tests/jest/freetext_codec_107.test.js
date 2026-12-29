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
 * #107: the AsciiMath codec of formula regions in STACK free text (docs/FREETEXT-FORMULAS.md).
 *
 * - Every case of the subset fixture (tests/fixtures/freetext_contracts.json) converts both ways:
 *   AsciiMath -> LaTeX -> AsciiMath gives the fixture's text, also after the LaTeX went through
 *   the bundled MathQuill as the editor loads and returns it.
 * - Everything outside the subset is refused with its reason, never rewritten.
 * - Openable: spellings of the same formula open; a formula the codec would change does not.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const {loadAmd} = require('./amd_loader');

const codec = loadAmd('asciimath_codec');
const fixture = JSON.parse(fs.readFileSync(
    path.resolve(__dirname, '..', 'fixtures', 'freetext_contracts.json'), 'utf8'));

let MQ;
beforeAll(() => {
    const file = path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js');
    // eslint-disable-next-line no-new-func
    new Function('window', 'document', fs.readFileSync(file, 'utf8')).call(window, window, document);
    MQ = window.MathQuill.getInterface(3);
});

/**
 * LaTeX through a MathQuill field configured as the region editor configures it.
 *
 * @param {string} latex LaTeX.
 * @returns {string} What the field returns.
 */
function throughField(latex) {
    const span = document.createElement('span');
    document.body.appendChild(span);
    const field = MQ.MathField(span, {
        spaceBehavesLikeTab: false,
        disableAutoSubstitutionInSubscripts: true,
        autoOperatorNamesOnlyWholeWord: true
    });
    field.latex(latex);
    const out = field.latex();
    span.remove();
    return out;
}

describe('the subset converts both ways (fixture)', () => {
    test('the fixture names the codec contract', () => {
        expect(fixture.contract).toBe(codec.CONTRACT);
        expect(fixture.cases.length).toBeGreaterThanOrEqual(30);
    });

    test.each(fixture.cases.map((c) => [c.ascii, c]))('%s', (ascii, c) => {
        const tex = codec.asciiToTex(ascii);
        expect(tex).toEqual({ok: true, latex: c.latex});
        // The editor's own form of the LaTeX converts back to the same AsciiMath.
        const field = throughField(tex.latex);
        expect(codec.texToAscii(field)).toEqual({ok: true, text: ascii});
        expect(codec.openable(ascii)).toEqual({ok: true, latex: c.latex});
    });
});

describe('typed in the editor: LaTeX as MathQuill writes it', () => {
    test.each([
        ['x^2+1', 'x^2+1'],
        ['\\frac{1}{2}x', '1/2 x'],
        ['2\\frac{1}{2}', '2 1/2'],
        ['\\frac{x+1}{x-1}', '(x+1)/(x-1)'],
        ['\\sqrt{x^2+1}', 'sqrt(x^2+1)'],
        ['\\sin\\left(x\\right)^2', 'sin(x)^2'],
        ['2\\pi r', '2pi r'],
        ['pi', 'p i'],
        ['xy', 'x y'],
        ['x\\left(y+1\\right)', 'x (y+1)'],
        ['a\\cdot b', 'a*b'],
        // #106: a typed x sign with a number on one side is the product; never the cross product.
        ['2\\timessign 3', '2*3'],
        ['2\\timessign a', '2*a'],
        ['\\left(a+b\\right)\\timessign 3', '(a+b)*3'],
        ['a\\div b', 'a/b'],
        ['x\\le 3', 'x<=3'],
        ['x\\ge 3', 'x>=3'],
        ['\\pm 2', '+-2'],
        ['e^{2x}', 'e^(2x)'],
        ['x_1+x_{12}', 'x_1+x_12'],
        ['\\left|x-1\\right|', 'abs(x-1)'],
        ['\\left[1,2\\right]', '[1,2]'],
        ['n!', 'n!'],
        ['0.5x', '0.5x'],
        ['\\alpha\\beta', 'alpha beta'],
        ['x\\ y', 'x y'],
        ['x!=1', 'x! =1'],
        ['x+-1', 'x+ -1'],
        ['x-+1', 'x- +1'],
        ['a\\cdot\\cdot b', 'a* *b'],
        ['', '']
    ])('%s -> %s', (latex, ascii) => {
        expect(codec.texToAscii(latex)).toEqual({ok: true, text: ascii});
    });
});

describe('outside the subset: refused with the reason, never rewritten', () => {
    test.each([
        ['\\int_0^1x\\ dx', 'construct'],
        // #106: the cross product button has no AsciiMath of the subset; a typed x sign between
        // two non-numbers is not decided. Neither becomes a scalar product.
        ['a\\times b', 'cross-product'],
        ['\\left(1,2\\right)\\times\\left(3,4\\right)', 'cross-product'],
        ['a\\timessign b', 'ambiguous-times'],
        ['\\sum_{k=1}^nk', 'construct'],
        ['\\sqrt[3]{x}', 'construct'],
        ['\\infty', 'construct'],
        ['x\\ne 1', 'construct'],
        ['\\lambda', 'construct'],
        ['\\sin x', 'function-without-brackets'],
        ['x_{ab}', 'subscript'],
        ['x_{\\alpha}', 'subscript'],
        ['\\begin{matrix}1&2\\end{matrix}', 'construct'],
        ['\\text{so}', 'construct'],
        ['\\left\\{x\\right\\}', 'construct'],
        ['3€', 'character']
    ])('%s', (latex, reason) => {
        const r = codec.texToAscii(latex);
        expect(r.ok).toBe(false);
        expect(r.reason).toBe(reason);
    });

    test.each([
        ['x^-1', 'syntax'],
        ['sin x', 'syntax'],
        ['(x+1', 'syntax'],
        ['x+1)', 'syntax'],
        ['x != 1', 'construct'],
        ['x -> 1', 'construct'],
        ['a**b', 'construct'],
        ['oo', null],
        ['dy/dx', null],
        ['x ≤ 1', 'character'],
        ['$5', 'character'],
        ['a_bc', null]
    ])('AsciiMath %s', (ascii, reason) => {
        const r = codec.openable(ascii);
        if (reason) {
            expect(r.ok).toBe(false);
            expect(r.reason).toBe(reason);
        } else {
            // Parses, but as letters the student did not mean: o o, d y / d x, a_b c. Openable
            // only because it stays the same formula; the editor shows exactly that.
            expect(r.ok).toBe(true);
        }
    });
});

describe('openable: spelling versus meaning', () => {
    test.each([
        ['x^(2)', 'x^2'],
        ['x ^2', null],
        ['  x+1 ', 'x+1'],
        ['(x+1)/(2)', '\\frac{x+1}{2}'],
        ['2 x', '2x'],
        ['sqrt (x)', '\\sqrt{x}']
    ])('%s', (ascii, latex) => {
        const r = codec.openable(ascii);
        if (latex === null) {
            // "x ^2": a space before ^ makes ^ an operand of its own in this subset.
            expect(r.ok).toBe(false);
        } else {
            expect(r).toEqual({ok: true, latex: latex});
        }
    });
});
