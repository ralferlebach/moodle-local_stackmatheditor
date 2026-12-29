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

/**
 * #178: the converters on what binds what, and on formulas that are not finished.
 *
 * Quotients and roots next to a power, a factorial or a division sign: what STACK computes has to
 * be what the formula shows, in both directions. Unfinished and malformed input: it stays as it is
 * or is reported, and never becomes another formula.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {loadAmd, loadDefinitions} = require('./amd_loader');

const tex2max = loadAmd('tex2max');
const max2tex = loadAmd('max2tex');
const Ascii = loadAmd('asciimath_codec');
const defs = loadDefinitions();
const toMaxima = (latex, more) => tex2max.convert(latex, Object.assign({defs}, more));
const toLatex = (maxima, more) => max2tex.convert(maxima, Object.assign({defs}, more));

/**
 * The value of a Maxima term of numbers, x = 5, + - * / ^ and brackets, by Maxima's rules
 * (^ binds strongest and to the right, / to the left).
 *
 * @param {string} s Term.
 * @returns {number} Value.
 */
function valueOf(s) {
    // eslint-disable-next-line no-new-func
    return new Function('x', 'return ' + s.replace(/\s/g, '').replace(/\^/g, '**'))(5);
}

describe('a quotient or a root is one operand', () => {
    test.each([
        ['\\frac{2}{x}^{3}', '((2)/(x))^3', 8 / 125],
        ['\\frac{\\frac{2}{x}^{2}}{3}^{2}', '((((2)/(x))^2)/(3))^2', Math.pow(4 / 25 / 3, 2)],
        ['6\\div\\frac{2}{3}', '6/((2)/(3))', 9],
        ['6\\div \\frac{2}{3}', '6/((2)/(3))', 9],
        ['6\\div2\\frac{1}{2}', '6/(2+1/2)', 2.4],
        ['x^\\frac{1}{2}', 'x^((1)/(2))', Math.sqrt(5)],
        ['\\sqrt[3]{x}^{2}', '((x)^(1/(3)))^2', Math.pow(5, 2 / 3)],
        ['6\\div\\sqrt[3]{x}', '6/(x)^(1/(3))', 6 / Math.cbrt(5)],
        ['a\\cdot\\frac{2}{x}', 'a*(2)/(x)', null],
    ])('%s is sent as %s', (latex, maxima, value) => {
        expect(toMaxima(latex)).toBe(maxima);
        if (value !== null) {
            expect(valueOf(maxima)).toBeCloseTo(value, 10);
        }
    });

    test('a factorial belongs to the whole quotient as well', () => {
        expect(toMaxima('\\frac{1}{2}!')).toBe('((1)/(2))!');
    });

    test.each([
        ['(2)/(x)^3', '\\frac{2}{(x)^3}'],
        ['(x+1)/(x-1)^2', '\\frac{x+1}{(x-1)^2}'],
        ['(1)/(2)^x^2', '\\frac{1}{(2)^{x^{2}}}'],
        ['((2)/(x))^3', '(\\frac{2}{x})^3'],
        ['6/(2)/(3)', '6/(2)/(3)'],
        ['(6)/(2)/(3)', '\\frac{6}{2}/(3)'],
        ['((6)/(2))/((3)/(x))', '\\frac{\\frac{6}{2}}{\\frac{3}{x}}'],
        ['x^(2)/(3)', 'x^{2}/(3)'],
        ['(x)^(1/(3))^2', '(x)^{(1/(3))^{2}}'],
        ['((x)^(1/(3)))^2', '(\\sqrt[3]{x})^2'],
    ])('the stored %s is shown as %s, and means the same when it is sent again', (stored, latex) => {
        expect(toLatex(stored)).toBe(latex);
        expect(valueOf(toMaxima(latex))).toBeCloseTo(valueOf(stored), 10);
    });

    test.each([
        ['sin(x)/(2)', '\\sin\\left(x\\right)/(2)', 'sin(x)/(2)'],
        ['log(x)/(log(2))', '\\ln\\left(x\\right)/(\\ln\\left(2\\right))', 'log(x)/(log(2))'],
        ['(2)/(x)!', '\\frac{2}{(x)!}', '(2)/((x)!)'],
    ])('a function in front of the division keeps its brackets: %s', (stored, latex, again) => {
        expect(toLatex(stored)).toBe(latex);
        expect(toMaxima(latex)).toBe(again);
    });

    test('AsciiMath of the free text: the power of a fraction', () => {
        expect(Ascii.texToAscii('\\frac{2}{x}^3').text).toBe('(2/x)^3');
        expect(Ascii.texToAscii('\\frac{2}{x}').text).toBe('2/x');
        expect(Ascii.openable('(2/x)^3').ok).toBe(true);
    });
});

describe('unfinished and malformed values are shown as they are', () => {
    test.each([
        'a+1)/(b', '(a+1)/(b', '((a)/(b', 'sqrt(x', 'asqrt(x)', 'x^(2', 'x^f(2', 'x^2^', 'integrate(x', 'integrate(x,y,z)',
        'matrix()', 'matrix([1,2],3)', 'matrix([1,2],[3])', 'matrix([1,2]', 'diff(x,2)', 'diff(x,y,0)', 'diff(x,y,a,z,1)',
        '\'diff(x,y', 'binomial(n', 'binomial(n)', 'xbinomial(n,k)', 'abs(y', 'xabs(y)', 'subsetp(A)', 'elementp(x)',
    ])('%s', (stored) => {
        expect(toLatex(stored)).toBe(stored);
    });

    test('sets: brackets where the reader needs them', () => {
        expect(toLatex('union(A,(B),f(C),a+b)').replace(/\s+/g, ' ')).toBe('A \\cup (B) \\cup f(C) \\cup (a+b)');
        expect(toLatex('union(A,(B)+(C),f(B)+f(C))').replace(/\s+/g, ' ')).toBe('A \\cup ((B)+(C)) \\cup (f(B)+f(C))');
        expect(toLatex('setdifference(union(A,B),C)').replace(/\s+/g, ' ')).toBe('(A \\cup B) \\setminus C');
        expect(toLatex('subsetp(A,B) and A#B').replace(/\s+/g, ' ')).toBe('A \\subset B');
    });

    test('lists as vectors and as points: only whole lists of components', () => {
        const list = {defs: Object.assign({}, defs, {vectorFormat: 'list'})};
        const point = {defs: Object.assign({}, defs, {pointNotation: true})};
        expect(toLatex('[1,2]', list)).toBe('\\begin{pmatrix}1&2\\end{pmatrix}');
        ['[1,2', '[1,,2]', '[1,[2,3]]', 'a[1]', '[]'].forEach((s) => expect(toLatex(s, list)).toBe(s));
        expect(toLatex('[1,2]', point)).toBe('\\left(1|2\\right)');
        ['[1,2', '[1,]', '[1]', 'a[1,2]'].forEach((s) => expect(toLatex(s, point)).toBe(s));
    });

    test('a higher mixed derivative', () => {
        expect(toLatex('diff(f,x,1,y,2)')).toBe('\\frac{\\partial^{3}}{\\partial x\\partial y^{2}}\\left(f\\right)');
    });

    test('without definitions the constants and comparisons still have their signs', () => {
        expect(max2tex.convert('%pi+%e+%i+minf<=inf').replace(/\s+/g, '')).toBe('\\pi+\\mathrm{e}+\\mathrm{i}+-\\infty\\leq\\infty');
        const own = {constants: ['pi', 'e', 'i', 'phi', null, {name: '%e'}, {maxima: '%i'}, {}], greek: ['alpha', ''],
            // eslint-disable-next-line camelcase
            comparison: [null, 'x', {}, {maxima: '#', latex_write: '\\neq '}, {maxima: '='}],
            // eslint-disable-next-line camelcase
            functions: [null, {}, {maxima_name: 'bar', latex_cmd: '\\overline', type: 'brace'}]};
        expect(max2tex.convert('%pi+%e+%i+alpha#bar(x)', {defs: own}).replace(/\s+/g, ''))
            .toBe('\\pi+\\mathrm{e}+\\mathrm{i}+\\alpha\\neq\\overline{x}');
    });
});

describe('unfinished formulas are reported or sent as they are', () => {
    test.each([
        ['\\frac{1', 'nested_structure_unparsed'], ['\\sqrt[3', 'nested_structure_unparsed'],
        ['\\sqrt[3]', 'nested_structure_unparsed'], ['\\sqrt{', 'nested_structure_unparsed'],
        ['\\int_', 'integral_variable_missing'], ['\\int xdx', 'integral_variable_missing'],
        ['\\int x\\mathrm{d}', 'integral_variable_missing'], ['\\int(x\\mathrm{d}x', 'integral_variable_missing'],
        ['\\int x)\\mathrm{d}x', 'integral_variable_missing'], ['\\int_0^{1', 'integral_variable_missing'],
        ['\\int \\int x\\mathrm{d}\\mathrm{d}y', 'integral_variable_missing'],
        ['\\int_{0}^{1}x\\mathrm{d}\\left(x\\right)', 'integral_variable_composite'],
        ['\\frac{\\mathrm{d}}{\\mathrm{d}x}', 'derivative_operand_missing'],
        ['\\frac{\\mathrm{d}}{\\mathrm{d}x}(x', 'derivative_operand_missing'],
        ['\\frac{\\mathrm{d}}{\\mathrm{d}f(x)}\\left(y\\right)', 'derivative_variable_composite'],
        ['\\frac{\\mathrm{d}}{1', 'nested_structure_unparsed'],
    ])('%s: %s', (latex, problem) => {
        const r = tex2max.analyse(latex, {defs});
        expect(r.maxima).toBe('');
        expect(r.problems).toContain(problem);
    });

    test('decimal commas: between digits outside a list', () => {
        const comma = {commaDecimal: true};
        expect(toMaxima('1,5+[1,2]+a,b', comma)).toBe('1.5+[1,2]+a,b');
        expect(toMaxima('[1,2]],5', comma)).toBe('[1,2]],5');
        expect(toMaxima('5,', comma)).toBe('5,');
        expect(toLatex('1.5+x', comma)).toBe('1,5+x');
    });

    test('the old names of the variable modes, and an unknown one', () => {
        const sent = (variableMode) => toMaxima('2ab(c)(d)', {variableMode});
        expect(sent('single')).toBe('2*a*b*(c)*(d)');
        expect(sent('multi')).toBe('2*ab*(c)*(d)');
        expect(sent('nonsense')).toBe('2ab(c)(d)');
        expect(tex2max.convert(null)).toBe('');
        expect(tex2max.convert('ab')).toBe('ab');
    });

    test('a system with empty rows keeps its relations', () => {
        expect(toMaxima('\\begin{cases}a&=1\\\\ \\\\ & \\\\b&=2\\end{cases}')).toBe('(a=1)nounand(b=2)');
    });
});

describe('AsciiMath: what the subset does not hold is refused with its reason', () => {
    test.each([
        ['x\\', 'syntax'], ['x^', 'syntax'], ['\\frac{1', 'syntax'], ['\\left(x', 'syntax'], ['^2', 'syntax'], ['+^2', 'syntax'],
        ['1.x', 'character'], ['x_{ab}', 'subscript'], ['\\sin\\left(x\\right]', 'construct'], ['(x)', 'construct'],
        ['\\sin x', 'function-without-brackets'], ['\\%', 'construct'],
    ])('LaTeX %s: %s', (latex, reason) => {
        const r = Ascii.texToAscii(latex);
        expect([r.ok, r.reason]).toEqual([false, reason]);
    });

    test.each([['x^', 'syntax'], ['x_(ab)', 'subscript'], ['x)', 'syntax'], ['(x', 'syntax'], ['1/2/3', 'syntax']])(
        'AsciiMath %s: %s', (text, reason) => {
            const r = Ascii.openable(text);
            expect([r.ok, r.reason]).toEqual([false, reason]);
        });

    test.each([
        ['[x]/2', '\\frac{\\left[x\\right]}{2}'], ['abs(x)/sqrt(y)', '\\frac{\\left|x\\right|}{\\sqrt{y}}'],
        ['x^sqrt(2)', 'x^{\\sqrt{2}}'], ['pi r', '\\pi r'], ['', ''],
    ])('%s opens as %s', (text, latex) => {
        expect(Ascii.openable(text)).toEqual({ok: true, latex});
    });

    test('groups: only one whole bracket is one operand', () => {
        expect(Ascii.texToAscii('\\frac{\\left(a\\right)\\left(b\\right)}{\\left(\\left(x\\right)+1\\right)}').text)
            .toBe('((a)(b))/((x)+1)');
        expect(Ascii.texToAscii('.5').text).toBe('.5');
        expect(Ascii.texToAscii(null).text).toBe('');
        expect(Ascii.asciiToTex(null).latex).toBe('');
    });
});

describe('the structured model', () => {
    const Model = loadAmd('structured_input');

    test('sizes and shapes that are none are refused', () => {
        expect(() => Model.dimensions(null)).toThrow('not a structured model');
        expect(() => Model.dimensions('matrix')).toThrow('not a structured model');
        expect(() => Model.dimensions({type: 'other'})).toThrow('unknown model type');
        [null, 'x', {type: 'other'}, {type: 'matrix'}, {type: 'matrix', rows: []}, {type: 'matrix', rows: [[]]},
            {type: 'matrix', rows: ['']}, {type: 'matrix', rows: [['1'], ['1', '2']]}, {type: 'vector'},
            {type: 'vector', elements: []}, {type: 'vector', elements: ['1', '2'], orientation: 'diagonal'}]
            .forEach((model) => expect(Model.isValid(model)).toBe(false));
        expect(Model.isValid(Model.createVector(3, 'column'))).toBe(true);
    });

    test('a contract without a usable default starts at its minimum; no cell size counts pixels', () => {
        const before = Model.getLimits();
        expect(Model.setLimits({min: 2, max: 6, 'default': 9})).toBe(true);
        expect(Model.getLimits().fallback).toBe(2);
        expect(Model.dimensionFromDistance(3, 0, 6)).toBe(4);
        Model.setLimits({min: before.min, max: before.max, 'default': before.fallback});
    });
});
