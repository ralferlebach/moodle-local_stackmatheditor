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
 * #106: mathematical characters typed directly - keyboard layout, long press, IME.
 *
 * Every character of the table in amd/src/unicode_map.js is checked twice: typed into the bundled
 * MathQuill (typedText, the path keys and IME commits take) and handed to the converter as it
 * stands. Both must give the same Maxima as the LaTeX the corresponding key or toolbar button
 * writes. Characters without a contract stay unchanged and carry a notice; nothing is guessed.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const {loadAmd, loadDefinitions} = require('./amd_loader');

const tex2max = loadAmd('tex2max');
const UnicodeMap = loadAmd('unicode_map');
const defs = loadDefinitions();
const OPTS = {defs, variableMode: 'stack'};

let MQ;
beforeAll(() => {
    const file = path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js');
    // eslint-disable-next-line no-new-func
    new Function('window', 'document', fs.readFileSync(file, 'utf8')).call(window, window, document);
    MQ = window.MathQuill.getInterface(3);
});

const compact = (s) => String(s).replace(/\s+/g, '');

/**
 * Convert LaTeX.
 *
 * @param {string} latex LaTeX.
 * @param {Object} [extra] More options.
 * @returns {Object} analyse() result.
 */
function convert(latex, extra = {}) {
    return tex2max.analyse(latex, Object.assign({}, OPTS, extra));
}

/**
 * Type characters into a field configured as input_fields.js configures it.
 *
 * @param {string} text Characters, one keystroke (or IME commit) each.
 * @returns {string} The field's LaTeX.
 */
function typed(text) {
    const span = document.createElement('span');
    document.body.appendChild(span);
    const field = MQ.MathField(span, {
        spaceBehavesLikeTab: false,
        disableAutoSubstitutionInSubscripts: true,
        autoOperatorNamesOnlyWholeWord: true
    });
    field.typedText(text);
    const latex = field.latex();
    span.remove();
    return latex;
}

const table = UnicodeMap.table();

/**
 * The context a character is tried in, so that it is a complete expression.
 *
 * @param {string} ch Character.
 * @param {string} latex Its LaTeX.
 * @returns {string[]} [before, after].
 */
function context(ch, latex) {
    if (/^\\(cdot|div|le|ge|ne|in|notin|cup|cap|setminus|subset|supset|subseteq|supseteq|subsetneq|supsetneq|wedge|vee|Rightarrow|Leftarrow|Leftrightarrow) $/.test(latex)) {
        return ['a', 'b'];
    }
    if (/^\\(pm|mp) $/.test(latex)) {
        return ['x', '1'];
    }
    if (latex === '\\neg ') {
        return ['', 'a'];
    }
    if (latex === '-') {
        return ['1', 'x'];
    }
    if (latex === '/') {
        return ['1', '2'];
    }
    return ['', ''];
}

describe('#106: every character with a contract means what its key or button means', () => {
    // The square root and the partial sign start a structure (tested below); the times sign is
    // ambiguous (tested below).
    const rows = Object.entries(table.latex).filter(([ch, latex]) => latex !== '\\sqrt ' && latex !== '\\partial '
        && ch !== '\u00d7');

    test.each(rows)('%s typed into the editor', (ch, latex) => {
        const [a, b] = context(ch, latex);
        // The fraction slash is the slash key: typed, it builds the same fraction.
        const reference = latex === '/' ? convert(typed(a + '/' + b)) : convert(a + latex + b);
        const result = convert(typed(a + ch + b));
        expect(result.problems).toEqual([]);
        expect(result.notices).toEqual([]);
        expect(compact(result.maxima)).toBe(compact(reference.maxima));
        expect(result.maxima).not.toBe('');
    });

    test.each(rows)('%s as a character in the LaTeX', (ch, latex) => {
        const [a, b] = context(ch, latex);
        const result = convert(a + ch + b);
        expect(result.notices).toEqual([]);
        expect(compact(result.maxima)).toBe(compact(convert(a + latex + b).maxima));
    });

    test.each(Object.entries(table.superscript))('superscript %s', (ch, base) => {
        const want = convert('x^{' + base + (/[+\-=(]/.test(base) ? '1' : '') + '}');
        const after = /[+\-=(]/.test(base) ? '¹' : '';
        expect(compact(convert(typed('x' + ch + after)).maxima)).toBe(compact(want.maxima));
        expect(compact(convert('x' + ch + after).maxima)).toBe(compact(want.maxima));
    });

    test.each(Object.entries(table.subscript))('subscript %s', (ch, base) => {
        const want = convert('x_{' + base + (/[+\-=(]/.test(base) ? '1' : '') + '}');
        const after = /[+\-=(]/.test(base) ? '₁' : '';
        expect(compact(convert(typed('x' + ch + after)).maxima)).toBe(compact(want.maxima));
        expect(compact(convert('x' + ch + after).maxima)).toBe(compact(want.maxima));
    });
});

describe('#106: the reported and the named cases', () => {
    test.each([
        ['1+3·x', '1+3*x'],
        ['a⋅b', 'a*b'],
        ['2·(x+1)', '2*(x+1)'],
        ['2 · x', '2*x'],
        ['x²', 'x^2'],
        ['x³', 'x^3'],
        ['x¹²', 'x^12'],
        ['(x+1)²', '(x+1)^2'],
        ['x⁻¹', 'x^(-1)'],
        ['x₁₂', 'x_12'],
        ['1−x', '1-x'],
        ['-x²', '-x^2'],
        ['a÷b+1', 'a/b+1'],
        ['2×3', '2*3'],
        ['½+x', '(1)/(2)+x'],
        ['３＋ｘ', '3+x']
    ])('%s -> %s, typed and as a character', (input, want) => {
        expect(compact(convert(typed(input)).maxima)).toBe(compact(want));
        expect(compact(convert(input).maxima)).toBe(compact(want));
    });

    test('the fraction slash typed builds the fraction the slash key builds; as a character it is the slash', () => {
        expect(typed('1⁄2')).toBe(typed('1/2'));
        expect(convert('1⁄2+x').maxima).toBe(convert('1/2+x').maxima);
    });

    test('the Greek mu is the letter, as the toolbar writes it; the micro sign the unit prefix in a units input', () => {
        expect(convert(typed('μm')).maxima).toBe(convert('\\mu m').maxima);
        expect(convert(typed('µ')).maxima).toBe('mu');
        expect(compact(convert(typed('µx')).maxima)).toBe(compact(convert('\\mu x').maxima));
        expect(compact(convert(typed('µm'), {units: true}).maxima)).toBe('um');
        expect(compact(convert('µm', {units: true}).maxima)).toBe('um');
    });

    test('x² is not x2: no compatibility normalisation', () => {
        expect(compact(convert(typed('x²')).maxima)).not.toBe('x2');
        expect(compact(convert('x²').maxima)).not.toBe('x2');
    });

    test('x₁₂ and x_12 are the same name, and not x12', () => {
        const sub = compact(convert(typed('x₁₂')).maxima);
        expect(sub).toBe(compact(convert('x_{12}').maxima));
        expect(sub).not.toBe('x12');
    });

    test('∛ and ∜ build the root in the editor, the radicand typed after them goes in', () => {
        expect(typed('∛x')).toBe('\\sqrt[3]{x}');
        expect(typed('∜x')).toBe('\\sqrt[4]{x}');
        expect(compact(convert(typed('∛x')).maxima)).toBe(compact(convert('\\sqrt[3]{x}').maxima));
    });

    test('an incomplete superscript stays editable and is no valid wrong formula', () => {
        expect(convert(typed('x⁻')).maxima).not.toBe('x');
        expect(typed('x⁻')).toBe('x^{-}');
    });
});

describe('#106: characters without a contract are not guessed', () => {
    test.each([
        ['x≈2', '≈', 'unicode_approx'],
        ['90°', '°', 'unicode_degree'],
        ['f′', '′', 'unicode_prime'],
        ['f″', '″', 'unicode_prime'],
        ['ℯ^x', 'ℯ', 'unicode_constant'],
        ['ⅈ', 'ⅈ', 'unicode_constant'],
        ['a→b', '→', 'unicode_arrow'],
        ['x★', '★', 'unicode_unsupported']
    ])('%s keeps %s and says so (%s)', (input, ch, code) => {
        for (const latex of [input, typed(input)]) {
            const result = convert(latex);
            expect(result.notices).toContain(code);
            if (code !== 'unicode_degree' && code !== 'unicode_approx') {
                expect(result.maxima).toContain(ch);
            }
        }
    });

    test('typed ≈ and ° become MathQuill commands, which still go to STACK unchanged', () => {
        expect(convert(typed('x≈2')).maxima).toContain('≈');
        expect(convert(typed('90°')).maxima).toContain('°');
        expect(convert('x\\approx 2').maxima).not.toContain('~=');
    });

    test('a typed × next to a number is the product; between letters it is asked about, never guessed', () => {
        expect(typed('2×3')).toBe('2\\timessign3');
        expect(compact(convert(typed('2×3'), {crossProduct: false}).maxima)).toBe('2*3');
        [false, true].forEach((crossProduct) => {
            const plain = convert(typed('a×b'), {crossProduct});
            expect(plain.maxima).toContain('×');
            expect(plain.notices).toEqual(['unicode_times']);
        });
        // The cross product button writes \\times: that is the structured cross product, unchanged.
        expect(compact(convert('a\\times b', {crossProduct: true}).maxima)).toBe('express(a~b)');
        expect(compact(convert('a\\times b').maxima)).toBe('express(a~b)');
    });
});

describe('#106: the normalisation is stable and touches nothing else', () => {
    test.each(['1+3*x', 'x^{2}', '\\frac{1}{2}', 'x_{12}', '\\alpha+\\beta', 'a\\cdot b', '\\sqrt{x}',
        '1+3·x', 'x¹²', '½', '３＋ｘ'])('idempotent: %s', (latex) => {
        const once = UnicodeMap.normaliseLatex(latex);
        expect(UnicodeMap.normaliseLatex(once)).toBe(once);
        expect(convert(once).maxima).toBe(convert(latex).maxima);
    });

    test('ASCII and LaTeX input is returned unchanged', () => {
        ['x^2+3*x', '\\frac{a}{b}', 'f(x)=\\sin\\left(x\\right)', 'x_{1}'].forEach((latex) => {
            expect(UnicodeMap.normaliseLatex(latex)).toBe(latex);
        });
    });

    test('a sequence typed one after another is one exponent and one index', () => {
        expect(typed('x¹²')).toBe('x^{12}');
        expect(typed('x₁₂')).toBe('x_{12}');
        expect(typed('x⁽ⁿ⁺¹⁾')).toBe('x^{(n+1)}');
    });

    test('IME fullwidth digits, letters, operators and brackets are their ASCII characters', () => {
        expect(typed('（ａ＋１）＊２')).toBe(typed('(a+1)*2'));
    });
});
