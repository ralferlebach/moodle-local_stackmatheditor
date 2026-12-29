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
 * #106, the points left open by the re-audit of 8 December 2026.
 *
 * - The normalisation joins superscripts and subscripts only where Unicode characters stand; LaTeX
 *   exponents and indices that were there already are never merged ("x^{2}^{3}+π").
 * - A typed "×" is a product next to a number and otherwise left for the student to decide; a
 *   vector group being offered is no evidence of a cross product. The cross product button
 *   (\times) is unchanged.
 * - The micro sign is a unit prefix only in a units input and only as a whole unit token.
 * - The fraction slash, incomplete superscripts, the integral sign and the remaining toolbar
 *   glyphs, each as the contract in docs/UNICODE.md says.
 * - ASCII and LaTeX input is unchanged, the normalisation is idempotent.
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

const tex2max = loadAmd('tex2max');
const UnicodeMap = loadAmd('unicode_map');
const defs = loadDefinitions();
const MQ = window.MathQuill.getInterface(2);

const compact = (s) => String(s).replace(/\s+/g, '');

/**
 * Convert LaTeX as the editor does.
 *
 * @param {string} latex LaTeX.
 * @param {Object} [extra] More options.
 * @returns {Object} analyse() result.
 */
function convert(latex, extra = {}) {
    return tex2max.analyse(latex, Object.assign({defs, variableMode: 'stack'}, extra));
}

/**
 * Type characters into a field configured like the editor's.
 *
 * @param {string} text Characters.
 * @returns {string} LaTeX.
 */
function typed(text) {
    const span = document.createElement('span');
    document.body.appendChild(span);
    const field = MQ.MathField(span, {spaceBehavesLikeTab: false, autoOperatorNamesOnlyWholeWord: true});
    field.typedText(text);
    const latex = field.latex();
    span.remove();
    return latex;
}

describe('#106: superscripts and subscripts are joined only where they are typed as characters', () => {
    test.each([
        ['x^{2}^{3}+π', 'x^{2}^{3}+\\pi '],
        ['x_{1}_{2}+π', 'x_{1}_{2}+\\pi '],
        ['a^{n}^{m}·b', 'a^{n}^{m}\\cdot b'],
        ['x^{2}+y^{3}+π', 'x^{2}+y^{3}+\\pi '],
    ])('existing LaTeX exponents stay as they are: %j', (input, want) => {
        expect(UnicodeMap.normaliseLatex(input)).toBe(want);
    });

    test.each([
        ['x²³', 'x^{23}'],
        ['x⁻^{1}', 'x^{-1}'],
        ['x₁^{2}', 'x_{1}^{2}'],
        ['x²+y^{3}^{4}', 'x^{2}+y^{3}^{4}'],
        ['x₁₂+a_{b}_{c}', 'x_{12}+a_{b}_{c}'],
    ])('characters are joined at the place they stand: %j', (input, want) => {
        expect(UnicodeMap.normaliseLatex(input)).toBe(want);
    });

    test('the converter result for a mixed expression keeps both exponents', () => {
        const mixed = convert('x^{2}^{3}+π');
        expect(compact(mixed.maxima)).toBe(compact(convert('x^{2}^{3}+\\pi').maxima));
        expect(compact(mixed.maxima)).not.toContain('x^23');
    });

    test.each(['x^2+3*x', '\\frac{a}{b}', 'x^{2}^{3}', 'a_{1}_{2}', '\\sqrt{x}+\\left(1\\right)', ''])(
        'ASCII and LaTeX come back unchanged: %j', (latex) => {
            expect(UnicodeMap.normaliseLatex(latex)).toBe(latex);
        });

    test.each(['x^{2}^{3}+π', 'x⁻^{1}', 'x²³', 'a×b', '1+3·x', '½', 'µm', '∠ABC'])('idempotent: %j', (latex) => {
        const once = UnicodeMap.normaliseLatex(latex);
        expect(UnicodeMap.normaliseLatex(once)).toBe(once);
    });
});

describe('#106: × typed - a product only next to a number, never guessed between letters', () => {
    test.each([
        ['2×3', '2*3'],
        ['2×a', '2*a'],
        ['a×2', 'a*2'],
        ['(a+b)×3', '(a+b)*3'],
        ['1.5×x', '1.5*x'],
    ])('%s with a number on one side is the product', (input, want) => {
        [false, true].forEach((crossProduct) => {
            const r = convert(typed(input), {crossProduct});
            expect(compact(r.maxima)).toBe(want);
            expect(r.notices).toEqual([]);
        });
    });

    test.each(['a×b', 'u×v', '(a+b)×c', 'f(x)×g(x)'])('%s: the sign stays and the student is asked', (input) => {
        // Also where the question offers the cross product: offering it is no evidence that the
        // student meant it.
        [false, true].forEach((crossProduct) => {
            const r = convert(typed(input), {crossProduct});
            expect(r.maxima).toContain('×');
            expect(r.maxima).not.toContain('express');
            expect(r.notices).toEqual(['unicode_times']);
        });
    });

    test('× as a character in the LaTeX follows the same rule', () => {
        expect(compact(convert('2×3').maxima)).toBe('2*3');
        expect(convert('a×b', {crossProduct: true}).notices).toEqual(['unicode_times']);
    });

    test('a × without an operand on one side is left as typed', () => {
        const r = convert(typed('a×'));
        expect(r.maxima).toContain('×');
    });

    test('the cross product button (\\times) is the structured cross product, unchanged', () => {
        expect(compact(convert('a\\times b', {crossProduct: true}).maxima)).toBe('express(a~b)');
        expect(compact(convert('2\\times 3', {crossProduct: true}).maxima)).toBe('2*3');
        const vectors = '\\begin{pmatrix}1\\\\2\\\\3\\end{pmatrix}\\times\\begin{pmatrix}4\\\\5\\\\6\\end{pmatrix}';
        expect(convert(vectors, {crossProduct: true}).maxima).toContain('express(');
    });
});

describe('#106: µ is the micro prefix only in a units input and only as a whole unit token', () => {
    test.each([
        ['µm', 'um'],
        ['µm/s', 'um/s'],
        ['3*µm', '3*um'],
        ['µs', 'us'],
    ])('units input: %s -> %s', (input, want) => {
        expect(compact(convert(input, {units: true}).maxima)).toBe(compact(want));
    });

    test.each(['µms', 'µx', 'µ', 'µmax'])('units input, %s is no unit token: the letter mu', (input) => {
        const r = convert(input, {units: true});
        expect(compact(r.maxima)).toBe(compact(convert(input.replace('µ', '\\mu ')).maxima));
        expect(compact(r.maxima)).not.toMatch(/^u/);
    });

    test.each(['µm', 'µs', 'µx'])('algebraic input: %s keeps the letter mu, nothing is a unit there', (input) => {
        expect(compact(convert(input).maxima)).toBe(compact(convert(input.replace('µ', '\\mu ')).maxima));
    });

    test('the Greek mu (U+03BC) is always the letter, also in a units input', () => {
        expect(compact(convert('μm', {units: true}).maxima)).toBe(compact(convert('\\mu m').maxima));
    });
});

describe('#106: fraction slash, incomplete superscripts, integral and the other toolbar glyphs', () => {
    test('⁄ typed is the slash key: the numerator is the operand before it, nothing further left', () => {
        expect(typed('a+1⁄2')).toBe(typed('a+1/2'));
        expect(compact(convert(typed('a+1⁄2')).maxima)).toBe('a+(1)/(2)');
        // A chain is what the slash key gives as well.
        expect(typed('1⁄2⁄3')).toBe(typed('1/2/3'));
    });

    test('⁄ as a character is the slash with Maxima\'s precedence', () => {
        expect(compact(convert('a+1⁄2').maxima)).toBe('a+1/2');
        expect(compact(convert('a⁄b·c').maxima)).toBe(compact(convert('a/b\\cdot c').maxima));
    });

    test.each([['x⁻', 'x^{-}'], ['x⁽', 'x^{(}'], ['x⁽ⁿ', 'x^{(n}']])(
        'incomplete superscript %s stays editable and is not a valid formula', (input, latex) => {
            expect(typed(input)).toBe(latex);
            const maxima = convert(typed(input)).maxima;
            // Unbalanced or operand-less: STACK's validation rejects it, nothing is completed.
            expect(maxima).toMatch(/\^\((-|\(|\(n)\)$/);
        });

    test('∠ typed and as a character is the angle the geometry button writes', () => {
        expect(typed('∠ABC')).toBe('\\angle ABC');
        expect(compact(convert('∠ABC').maxima)).toBe(compact(convert('\\angle ABC').maxima));
    });

    test('∂ is the partial sign; the derivative is the fraction it starts, nothing is rebuilt', () => {
        expect(compact(convert(typed('∂f/∂x')).maxima)).toBe('diff(f,x)');
        expect(convert('∂').notices).toEqual([]);
    });

    test.each(['Aᵀ', '‖v‖', 'v⃗', 'AB̅'])('%s: no contract for the typed character, sent unchanged with a notice', (input) => {
        const r = convert(input);
        expect(r.notices).toEqual(['unicode_unsupported']);
    });
});

describe('#106: the typed integral sign starts the integral template where the toolbar offers it', () => {
    const toolbarDeps = () => ({'jquery': $, 'core/str': {
        // eslint-disable-next-line camelcase
        get_string: () => Promise.resolve(''),
        // eslint-disable-next-line camelcase
        get_strings: (l) => Promise.resolve(l.map(() => '')),
    }});

    /**
     * A field with a toolbar of the given groups.
     *
     * @param {Object} config Enabled groups.
     * @returns {Object} {field, textarea, toolbar}.
     */
    function setup(config) {
        const toolbar = loadAmd('toolbar', toolbarDeps());
        const span = document.createElement('span');
        document.body.appendChild(span);
        const field = MQ.MathField(span, {});
        const fullDefs = Object.assign({}, defs, {
            groups: {
                // eslint-disable-next-line camelcase
                integral_operators: {label: 'Integral', elements: [
                    {display: '∫', write: '\\int_{}^{}\\left(\\right)\\mathrm{d}x', left: 5, tooltip: 'Integral'},
                ]},
                // eslint-disable-next-line camelcase
                constants_math: {label: 'Constants', elements: [
                    {display: 'e', write: '\\mathrm{e}', tooltip: 'e'},
                    {display: 'i', write: '\\mathrm{i}', tooltip: 'i'},
                ]},
            },
        });
        const $tb = toolbar.build(field, config, fullDefs, 5);
        document.body.appendChild($tb[0]);
        toolbar.bindTypedStructures(field, $tb);
        return {field, textarea: span.querySelector('textarea'), $tb};
    }

    /**
     * Send the browser's beforeinput for a typed character; MathQuill gets it if not cancelled.
     *
     * @param {Object} s Setup.
     * @param {string} ch Character.
     */
    function typeChar(s, ch) {
        const e = new window.InputEvent('beforeinput', {data: ch, inputType: 'insertText', cancelable: true, bubbles: true});
        s.textarea.dispatchEvent(e);
        if (!e.defaultPrevented) {
            s.field.typedText(ch);
        }
    }

    test('letters stay letters: "i" and "e" are not the buttons that show them', () => {
        const s = setup({'constants_math': true});
        expect(s.$tb.find('button').length).toBeGreaterThanOrEqual(2);
        expect(s.$tb.find('button[data-sme-glyph="i"]').length).toBe(0);
        for (const ch of 'sin(x)+e*i') {
            typeChar(s, ch);
        }
        expect(s.field.latex()).not.toMatch(/mathrm/);
        expect(compact(convert(s.field.latex()).maxima)).toBe('sin(x)+e*i');
    });

    test('with the integral button: the template, cursor in the integrand', () => {
        const s = setup({'integral_operators': true});
        expect(s.$tb.find('button[data-sme-glyph="∫"]').length).toBe(1);
        typeChar(s, '∫');
        s.field.typedText('x');
        expect(s.field.latex()).toBe('\\int_{ }^{ }\\left(x\\right)\\mathrm{d}x');
        expect(compact(convert(s.field.latex()).maxima)).toBe('integrate(x,x)');
    });

    test('without the button the character goes to MathQuill and nothing is built for it', () => {
        const s = setup({});
        typeChar(s, '∫');
        expect(s.field.latex()).toMatch(/^\\int/);
        expect(s.field.latex()).not.toContain('\\mathrm{d}x');
    });

    test('an IME commit (not cancellable) is left to MathQuill', () => {
        const s = setup({'integral_operators': true});
        const e = new window.InputEvent('beforeinput', {data: '∫', inputType: 'insertCompositionText', cancelable: false});
        s.textarea.dispatchEvent(e);
        expect(e.defaultPrevented).toBe(false);
    });
});
