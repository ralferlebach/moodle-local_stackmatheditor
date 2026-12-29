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
/**
 * #147 (axe-core 4.14.1, WCAG 2.5.3 "Label in Name"): a toolbar button's accessible name holds
 * the text on its face as words, outside brackets, with the tooltip's word first.
 *
 * The faces and tooltips are the default toolbar's (English language pack), as the browser
 * shows them; the rule is checked in the browser by axe itself (tests/playwright/a11y.spec.js)
 * and the names by NVDA (tests/playwright/a11y-nvda.spec.js).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {loadAmd} = require('./amd_loader');

const ButtonName = loadAmd('button_name');

describe('words as a reader compares them', () => {
    test('compatibility forms folded, brackets dropped, separators, case', () => {
        expect(ButtonName.words('Power (xⁿ)')).toEqual(['power']);
        expect(ButtonName.words('xⁿ')).toEqual(['xn']);
        expect(ButtonName.words('Aᵀ')).toEqual(['at']);
        expect(ButtonName.words('a⁄b')).toEqual(['a', 'b']);
        expect(ButtonName.words('P(x|y|z)')).toEqual(['p']);
        expect(ButtonName.words('AB̅')).toEqual(['ab']);
        expect(ButtonName.words('∂²/∂x∂y')).toEqual(['2', 'x', 'y']);
        expect(ButtonName.words('√')).toEqual([]);
        expect(ButtonName.words('f((x))')).toEqual(['f']);
        expect(ButtonName.words('')).toEqual([]);
        expect(ButtonName.words(null)).toEqual([]);
    });

    test('contained means in order and next to each other', () => {
        expect(ButtonName.contains('Absolute value |x|', '|x|')).toBe(true);
        expect(ButtonName.contains('Sine (sin)', 'sin')).toBe(false);
        expect(ButtonName.contains('Sine, sin', 'sin')).toBe(true);
        expect(ButtonName.contains('b then a', 'a⁄b')).toBe(false);
        expect(ButtonName.contains('a x b', 'a⁄b')).toBe(false);
        expect(ButtonName.contains('Square root (√)', '√')).toBe(true);
        expect(ButtonName.contains('', 'sin')).toBe(false);
    });
});

describe('the name of a toolbar button', () => {
    // Face => tooltip => name. The tooltip stays where it already holds the face.
    test.each([
        ['+', 'Plus (+)', 'Plus (+)'],
        ['√', 'Square root (√)', 'Square root (√)'],
        ['α', 'Alpha (α)', 'Alpha (α)'],
        ['e', "Euler's number (e = 2.718…)", "Euler's number (e = 2.718…)"],
        ['|x|', 'Absolute value |x|', 'Absolute value |x|'],
        ['det', 'Determinant det(A)', 'Determinant det(A)'],
        ['∠ABC', 'Angle ABC, with B as the vertex', 'Angle ABC, with B as the vertex'],
        ['|AB|', 'Length of the segment AB', 'Length of the segment AB'],
        ['[⋮] ▾', 'Matrix: choose the number of rows and columns', 'Matrix: choose the number of rows and columns'],
        ['xⁿ', 'Power (xⁿ)', 'Power, xⁿ'],
        ['xₙ', 'Subscript, index (xₙ)', 'Subscript, index, xₙ'],
        ['exp', 'Exponential function (exp)', 'Exponential function, exp'],
        ['ln', 'Natural logarithm (ln)', 'Natural logarithm, ln'],
        ['sin', 'Sine (sin)', 'Sine, sin'],
        ['atan', 'Arctangent (atan)', 'Arctangent, atan'],
        ['v⃗', 'Vector arrow (v⃗)', 'Vector arrow, v⃗'],
        ['‖v‖', 'Norm / magnitude (‖v‖)', 'Norm / magnitude, ‖v‖'],
        ['Aᵀ', 'Transpose (Aᵀ)', 'Transpose, Aᵀ'],
        ['∂/∂x', 'Derivative (∂/∂x of a bracketed expression)', 'Derivative, ∂/∂x of a bracketed expression'],
        ['∂ⁿ/∂xⁿ', 'Higher derivative (∂ⁿ/∂xⁿ; the total order must match the order at x)',
            'Higher derivative, ∂ⁿ/∂xⁿ; the total order must match the order at x'],
        ['∂²/∂x∂y', 'Mixed derivative (∂²/∂x∂y; the total order must equal the sum of the orders)',
            'Mixed derivative, ∂²/∂x∂y; the total order must equal the sum of the orders'],
        ['a⁄b', 'Fraction', 'Fraction, a⁄b'],
        ['P(x|y)', 'Point with two coordinates', 'Point with two coordinates, P(x|y)'],
        ['d(A,B)', 'Distance between two points', 'Distance between two points, d(A,B)'],
        ['AB̅', 'Line segment (overline)', 'Line segment (overline), AB̅'],
        ['ident', 'Identity matrix (𝟙)', 'Identity matrix (𝟙), ident'],
        // German language pack: the same rule.
        ['sin', 'Sinus (sin)', 'Sinus, sin'],
        ['a⁄b', 'Bruch', 'Bruch, a⁄b'],
    ])('%s with "%s" is named "%s"', (face, tooltip, name) => {
        const named = ButtonName.forButton(tooltip, face);
        expect(named).toBe(name);
        // The name holds the face (a face of one character is a symbol, not a label to say), and
        // starts with the tooltip's first word (what NVDA says first).
        expect(ButtonName.contains(named, face) || Array.from(face).length < 2).toBe(true);
        expect(named.split(/[\s,(]/)[0]).toBe(tooltip.split(/[\s,(]/)[0]);
    });

    test('whitespace on the face is the reader\'s whitespace; no tooltip, no name', () => {
        expect(ButtonName.forButton('Fraction', ' a⁄b \n')).toBe('Fraction, a⁄b');
        expect(ButtonName.forButton('', 'sin')).toBe('');
        expect(ButtonName.forButton(undefined, 'sin')).toBe('');
        expect(ButtonName.forButton('Sine (sin)', '')).toBe('Sine (sin)');
        expect(ButtonName.forButton('Imaginary unit (i)', 'i')).toBe('Imaginary unit (i)');
    });
});
