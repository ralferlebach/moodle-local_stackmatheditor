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
 * #181: what stands next to a fraction, a root, a power, a mixed number or a percentage applies to
 * all of it - whatever spacing is in between, and also after the answer was stored and drawn again.
 *
 * Three parts: the cases by name; generated formulas whose value is known while they are built,
 * compared with the value of what is sent to STACK and of what is sent after a reload; and stored
 * Maxima text, drawn and sent again. The value is computed with Maxima's own precedence, so a
 * plausible but different term fails. The same cases run through STACK and Maxima in
 * tests/unit/cas_contract_test.php (tests/fixtures/math_contracts.json).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {loadAmd, loadBuilt, loadDefinitions} = require('./amd_loader');

const defs = loadDefinitions();
const Ascii = loadAmd('asciimath_codec');
const VARIABLES = {x: 1.7, y: 0.6, alpha: 1.3, 'x_1': 2.1, pi: Math.PI, '%pi': Math.PI, '%e': Math.E};

/**
 * Factorial of a small whole number, otherwise not a number.
 *
 * @param {number} x Value.
 * @returns {number} Factorial.
 */
function factorial(x) {
    if (!(x >= 0) || Math.abs(x - Math.round(x)) > 1e-9 || x > 8) {
        return NaN;
    }
    let product = 1;
    for (let i = 2; i <= Math.round(x); i++) {
        product *= i;
    }
    return product;
}

/**
 * The value of a Maxima term by Maxima's precedence: ! before ^ (to the right) before * and / (to
 * the left) before + and -. Two operands without an operator are an error here.
 *
 * @param {string} s Term.
 * @returns {number} Value.
 */
function valueOf(s) {
    let i = 0;
    const next = () => {
        while (s[i] === ' ') {
            i++;
        }
        return s[i];
    };
    const take = (pattern) => {
        next();
        const m = pattern.exec(s.slice(i));
        i += m ? m[0].length : 0;
        return m;
    };
    const sum = () => {
        let value = product();
        for (let op = take(/^[+-]/); op; op = take(/^[+-]/)) {
            const right = product();
            value += op[0] === '+' ? right : -right;
        }
        return value;
    };
    const product = () => {
        let value = signed();
        for (let op = take(/^[*/]/); op; op = take(/^[*/]/)) {
            const right = signed();
            value = op[0] === '*' ? value * right : value / right;
        }
        return value;
    };
    const signed = () => (take(/^-/) ? -signed() : power());
    const power = () => {
        let base = atom();
        while (take(/^!/)) {
            base = factorial(base);
        }
        return take(/^\^/) ? Math.pow(base, signed()) : base;
    };
    const atom = () => {
        const number = take(/^\d+(\.\d+)?/);
        if (number) {
            return Number(number[0]);
        }
        const bracket = take(/^(sqrt|sin|abs)?\(/);
        if (bracket) {
            const value = sum();
            if (!take(/^\)/)) {
                throw new Error('bracket expected at ' + i + ' in ' + s);
            }
            return bracket[1] ? Math[bracket[1]](value) : value;
        }
        const name = take(/^(alpha|x_1|%pi|%e|pi|x|y)(?![A-Za-z0-9_])/);
        if (!name) {
            throw new Error('operand expected at ' + i + ' in ' + s);
        }
        return VARIABLES[name[1]];
    };
    const value = sum();
    if (next() !== undefined) {
        throw new Error('not read to the end: ' + s);
    }
    return value;
}

/**
 * Repeatable random numbers.
 *
 * @param {number} seed Start value.
 * @returns {Function} Generator of numbers from 0 to 1.
 */
function randomFrom(seed) {
    let state = seed;
    return () => {
        state = (state + 0x6D2B79F5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * A formula as MathQuill writes it, with its value.
 *
 * @param {Function} random Generator.
 * @param {string[]} gaps What may stand between two parts.
 * @param {number} depth Nesting still allowed.
 * @returns {{latex: string, value: number}} Formula.
 */
function formula(random, gaps, depth) {
    const pick = (list) => list[Math.floor(random() * list.length)];
    const gap = () => pick(gaps);
    const operator = (command, latex) => command + (/^[A-Za-z]/.test(latex) ? ' ' : gap()) + latex;
    const atom = (d) => {
        const kind = d <= 0 ? pick([0, 0, 1, 2]) : Math.floor(random() * 11);
        if (kind === 0) {
            const n = 1 + Math.floor(random() * 4);
            return {latex: String(n), value: n};
        }
        if (kind === 1) {
            const name = pick(['x', 'y', '\\alpha', 'x_{1}', '\\pi']);
            return {latex: name, value: VARIABLES[name.replace(/[\\{}]/g, '')]};
        }
        if (kind === 2) {
            const [n, p, q] = [1 + Math.floor(random() * 4), 1 + Math.floor(random() * 3), 2 + Math.floor(random() * 4)];
            return {latex: `${n}\\frac{${p}}{${q}}`, value: n + p / q};
        }
        const a = sum(d - 1);
        switch (kind) {
            case 3: {
                const b = sum(d - 1);
                return {latex: `\\frac{${gap()}${a.latex}${gap()}}{${gap()}${b.latex}${gap()}}`, value: a.value / b.value};
            }
            case 4: return {latex: `\\sqrt[3]{${a.latex}}`, value: Math.pow(a.value, 1 / 3)};
            case 5: return {latex: `\\sin\\left(${a.latex}\\right)`, value: Math.sin(a.value)};
            case 6: return {latex: `\\left|${a.latex}\\right|`, value: Math.abs(a.value)};
            case 7: return {latex: `\\overline{${a.latex}}`, value: a.value};
            case 8: return {latex: `\\sqrt{${a.latex}}`, value: Math.sqrt(a.value)};
            default: return {latex: `\\left(${gap()}${a.latex}${gap()}\\right)`, value: a.value};
        }
    };
    const operand = (d) => {
        let a = atom(d);
        let raised = false;
        for (let k = 0; k < 2; k++) {
            const r = random();
            if (r < 0.22 && !raised && d > 0) {
                const e = sum(d - 2);
                a = {latex: `${a.latex}${gap()}^{${e.latex}}`, value: Math.pow(a.value, e.value)};
                raised = true;
            } else if (r < 0.32) {
                a = {latex: a.latex + gap() + '!', value: factorial(a.value)};
                raised = false;
            } else if (r < 0.38) {
                a = {latex: a.latex + gap() + '\\%', value: a.value / 100};
                raised = false;
            }
        }
        return a;
    };
    const product = (d) => {
        let a = operand(d);
        for (let k = Math.floor(random() * 3); k > 0; k--) {
            const b = operand(d);
            a = random() < 0.5
                ? {latex: a.latex + gap() + operator('\\div', b.latex), value: a.value / b.value}
                : {latex: a.latex + gap() + operator('\\cdot', b.latex), value: a.value * b.value};
        }
        return a;
    };
    const sum = (d) => {
        const a = product(d);
        if (random() < 0.3) {
            const b = product(d);
            return random() < 0.5
                ? {latex: a.latex + gap() + '+' + gap() + b.latex, value: a.value + b.value}
                : {latex: a.latex + gap() + '-' + gap() + b.latex, value: a.value - b.value};
        }
        return a;
    };
    return sum(depth);
}

describe.each([['source', loadAmd], ['build', loadBuilt]])('#181 in the %s', (what, load) => {
    const tex2max = load('tex2max');
    const max2tex = load('max2tex');
    const send = (latex, mode) => tex2max.analyse(latex, {defs, variableMode: mode || 'explicit_multi'});
    const draw = (maxima) => max2tex.convert(maxima, {defs});

    describe('by name: the value STACK gets', () => {
        const cases = [
            ['division by a fraction', '6\\div@\\frac{2}{3}', 9],
            ['power of a fraction', '\\frac{2}{3}@^{2}', 4 / 9],
            ['factorial of a fraction', '\\frac{4}{2}@!', 2],
            ['power of a cube root', '\\sqrt[3]{8}@^{2}', 4],
            ['factorial of a square root as n-th root', '\\sqrt[2]{9}@!', 6],
            ['power of a nested fraction', '\\frac{@\\frac{4}{2}@^{2}}{8}@^{2}', 0.25],
            ['a chain of divisions', '12\\div@\\frac{6}{3}\\div@\\frac{3}{2}', 4],
            ['power of a mixed number', '1\\frac{1}{2}@^{2}', 2.25],
            ['division by a mixed number', '6\\div@1\\frac{1}{2}', 4],
            ['factorial of a power', '2^{3}@!', 40320],
            ['division by a percentage', '6\\div@50@\\%', 12],
            ['power of a percentage', '50\\%@^{2}', 0.25],
            ['division by an absolute value', '6\\div@\\left|-3\\right|', 2],
            ['power of a bar over a sum', '\\overline{1+2}@^{2}', 9]
        ];
        const gaps = [['no space', ''], ['a typed space', '\\ '], ['a thin space', '\\,'], ['a negative space', '\\!'],
            ['two typed spaces', '\\ \\ '], ['a plain space', ' ']];

        test.each(cases.flatMap(([name, latex, value]) => gaps.map(([gap, tex]) => [name, gap, latex.replace(/@/g, tex), value])))(
            '%s, %s: %s', (name, gap, latex, value) => {
                ['explicit_multi', 'stack'].forEach((mode) => {
                    const result = send(latex, mode);
                    expect(result.problems).toEqual([]);
                    expect(valueOf(result.maxima)).toBeCloseTo(value, 9);
                    // Stored, drawn and sent again: still the same value.
                    expect(valueOf(send(draw(result.maxima), mode).maxima)).toBeCloseTo(value, 9);
                });
            });

        test('a typed space stays a boundary between two operands', () => {
            expect(send('a\\ b', 'stack').maxima).toBe('a b');
            expect(send('2\\ x', 'stack').maxima).toBe('2 x');
            // Four, times a half: the space says that this is no mixed number.
            expect(valueOf(send('4\\ \\frac{1}{2}').maxima)).toBe(2);
            expect(valueOf(send('4\\frac{1}{2}').maxima)).toBe(4.5);
            expect(valueOf(send('4\\,\\frac{1}{2}').maxima)).toBe(4.5);
        });

        test('the digits of an exponent are no whole part: nine, times a half', () => {
            expect(send('3^2\\frac{1}{2}').maxima).toBe('3^2*(1)/(2)');
            expect(valueOf(send('3^{2}\\frac{1}{2}').maxima)).toBe(4.5);
        });

        test('a typographic space does not join two names, and a row separator is none', () => {
            expect(send('\\alpha\\,b', 'stack').maxima).toBe('alpha b');
            expect(send('\\pi\\,r^{2}').maxima).toBe('pi*r^2');
            expect(send('\\begin{matrix}1\\\\;2\\end{matrix}').maxima).toContain(';2');
        });

        test('brackets only where something binds: ordinary terms stay as they were', () => {
            expect(send('\\frac{a}{b}+c').maxima).toBe('(a)/(b)+c');
            expect(send('2\\cdot\\frac{a}{b}').maxima).toBe('2*(a)/(b)');
            expect(send('x^{2}+1').maxima).toBe('x^2+1');
            expect(send('50\\%+1').maxima).toBe('50/100+1');
            expect(send('\\overline{x}^{2}').maxima).toBe('x^2');
            expect(send('\\overline{a+b}').maxima).toBe('a+b');
        });

        test('a factorial behind a power: products stay products, functions stay functions', () => {
            expect(send('x\\cdot2^{3}!').maxima).toBe('x*(2^(3))!');
            expect(send('\\sin\\left(x\\right)^{2}!').maxima).toBe('(sin(x)^(2))!');
            expect(send('x\\left(a+b\\right)^{2}!').maxima).toBe('x*((a+b)^(2))!');
            expect(send('x_{1}^{2}!').maxima).toBe('(x_1^(2))!');
            expect(send('^{2}!').maxima).toBe('^2!');
        });
    });

    test('generated formulas have the value they show, sent and sent again after a reload', () => {
        const random = randomFrom(181);
        let compared = 0;
        for (let i = 0; i < 24000; i++) {
            const {latex, value} = formula(random, i % 2 ? [''] : ['', '', '\\ ', '\\,', '\\!', ' '], 2);
            if (!Number.isFinite(value) || Math.abs(value) > 1e12 || latex.length > 140) {
                continue;
            }
            const sent = send(latex).maxima;
            const again = send(draw(sent)).maxima;
            [sent, again].forEach((maxima) => {
                const difference = Math.abs(valueOf(maxima) - value) / Math.max(1, Math.abs(value));
                if (!(difference < 1e-6)) {
                    throw new Error(`${latex} is ${value}, but ${maxima} is ${valueOf(maxima)}`);
                }
            });
            compared++;
        }
        expect(compared).toBeGreaterThan(1000);
    });

    describe('stored answers are drawn as what STACK reads', () => {
        test('a space in front of a factorial changes nothing: 3^2 ! is 3^(2!)', () => {
            expect(draw('3^2 !')).toBe(draw('3^2!'));
            expect(valueOf(send(draw('3^2 !')).maxima)).toBe(9);
        });

        test.each([
            ['4*(1)/(2)', '4\\cdot \\frac{1}{2}'],
            ['4(1)/(2)', '4(1)/(2)'],
            ['2(1+1/2)', '2(1+1/2)'],
            ['x^(1+1/2)', 'x^{1+1/2}'],
            ['sqrt(1+1/2)', '\\sqrt{1+1/2}'],
            ['(1+1/2)^2', '(1+1/2)^2'],
            ['(2)/(3) ^2', '\\frac{2}{(3)^2}'],
            ['6/ (2)/(3)', '6/(2)/(3)'],
            ['(8)^(1/(3)) ^2', '(8)^{(1/(3))^{2}}'],
            ['x^2!', 'x^{2!}'],
            ['(1+1/2)', '1\\frac{1}{2}'],
            ['6/(1+1/2)', '6/1\\frac{1}{2}']
        ])('%s', (maxima, latex) => {
            expect(draw(maxima)).toBe(latex);
            const again = send(latex, 'stack').maxima;
            if (!/\d\(/.test(maxima)) {
                expect(valueOf(again)).toBeCloseTo(valueOf(maxima), 9);
            }
        });
    });
});

describe('#181 in free text', () => {
    test.each([
        ['6/\\frac{2}{3}', '6/(2/3)'],
        ['6\\div\\ \\frac{2}{3}', '6/(2/3)'],
        ['\\frac{1}{2}/3', '(1/2)/3'],
        ['\\frac{2}{3}\\ ^{2}', '(2/3)^2'],
        ['\\frac{4}{2}!', '(4/2)!'],
        ['x^{2}!', '(x^2)!'],
        ['4\\cdot\\frac{1}{2}', '4*1/2'],
        ['\\frac{a}{b}+c', 'a/b+c']
    ])('%s is written as %s and opens again as the same formula', (latex, text) => {
        expect(Ascii.texToAscii(latex)).toEqual({ok: true, text});
        expect(Ascii.openable(text).ok).toBe(true);
    });

    test('text two readers would read differently is not opened', () => {
        // AsciiMath shows the factorial of the fraction, STACK reads the one of the denominator.
        expect(Ascii.openable('2/3!')).toMatchObject({ok: false, reason: 'roundtrip'});
    });
});
