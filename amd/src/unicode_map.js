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
 * Mathematical characters a student types directly (#106): the central table.
 *
 * Keyboard layouts (AltGr+Komma gives "·" on Linux, AltGr+2 gives "²" on Windows), long presses on
 * a soft keyboard, the character viewer and IME commits put Unicode characters into the editor.
 * Each character of the plugin's mathematical space maps to the LaTeX the corresponding key or
 * toolbar button already writes, so it means exactly what that button means. The bundled
 * MathQuill (0.10.1-sme.9) applies the same table while typing, so the editor shows the structure
 * (an exponent, a fraction, a root) at once; this module is the converter's side and the
 * reference both are tested against (tests/jest/unicode_106.test.js, docs/UNICODE.md).
 *
 * Characters without a contract are not guessed: they reach STACK unchanged, STACK rejects them in
 * its validation, and the editor says why (a notice, see notices()). Nothing is normalised with
 * NFKC, which would turn x² into x2.
 *
 * @module     local_stackmatheditor/unicode_map
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /**
     * Characters with a contract: character -> LaTeX the key or button writes.
     *
     * @type {Object<string, string>}
     */
    var LATEX = {
        // Arithmetic and relations.
        '\u00b7': '\\cdot ', // · MIDDLE DOT (Linux DE AltGr+Komma, Android).
        '\u22c5': '\\cdot ', // ⋅ DOT OPERATOR.
        '\u2212': '-', // − MINUS SIGN.
        '\u00f7': '\\div ', // ÷ (Linux DE AltGr+Shift+Punkt).
        '\u2264': '\\le ', // ≤
        '\u2265': '\\ge ', // ≥
        '\u2260': '\\ne ', // ≠
        '\u00b1': '\\pm ', // ±
        // × (Linux DE AltGr+Shift+Komma) is not the times key: MathQuill writes the typed sign as
        // \timessign, and tex2max decides by the operands - a product where one of them is a
        // number, otherwise left for STACK with a notice. Only the cross product button writes
        // \times, the cross product.
        '\u00d7': '\\timessign ',
        '\u2213': '\\mp ', // ∓
        // Constants.
        '\u03c0': '\\pi ', // Pi π (macOS DE Option+P)
        '\u221e': '\\infty ', // ∞
        // Sets and logic (operator_map.js).
        '\u2208': '\\in ', '\u2209': '\\notin ', '\u222a': '\\cup ', '\u2229': '\\cap ',
        '\u2216': '\\setminus ', '\u2282': '\\subset ', '\u2283': '\\supset ', '\u2286': '\\subseteq ',
        '\u2287': '\\supseteq ', '\u228a': '\\subsetneq ', '\u228b': '\\supsetneq ',
        '\u00ac': '\\neg ', '\u2227': '\\wedge ', '\u2228': '\\vee ', '\u21d2': '\\Rightarrow ',
        '\u21d0': '\\Leftarrow ', '\u21d4': '\\Leftrightarrow ',
        // Geometry: the angle button writes \angle, as MathQuill does for the typed sign.
        '\u2220': '\\angle ', // ∠
        // Structures the toolbar builds: the derivative and the square root.
        '\u2202': '\\partial ', // ∂
        '\u221a': '\\sqrt ', // √ (only meaningful before a group; the editor builds the root)
        // Vulgar fractions.
        '\u00bc': '\\frac{1}{4}', '\u00bd': '\\frac{1}{2}', '\u00be': '\\frac{3}{4}',
        '\u2150': '\\frac{1}{7}', '\u2151': '\\frac{1}{9}', '\u2152': '\\frac{1}{10}',
        '\u2153': '\\frac{1}{3}', '\u2154': '\\frac{2}{3}', '\u2155': '\\frac{1}{5}',
        '\u2156': '\\frac{2}{5}', '\u2157': '\\frac{3}{5}', '\u2158': '\\frac{4}{5}',
        '\u2159': '\\frac{1}{6}', '\u215a': '\\frac{5}{6}', '\u215b': '\\frac{1}{8}',
        '\u215c': '\\frac{3}{8}', '\u215d': '\\frac{5}{8}', '\u215e': '\\frac{7}{8}',
        // Fraction slash: the slash key.
        '\u2044': '/'
    };

    /** Greek letters: the toolbar's contract (classes/definitions.php, greek group). */
    var GREEK = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi o pi rho '
        + 'varsigma sigma tau upsilon phi chi psi omega';
    (function() {
        var names = GREEK.split(' ');
        var lower = 0x03b1;
        names.forEach(function(name, i) {
            // U+03C2 is the final sigma; the toolbar has no own button for it, so it is sigma.
            var ch = String.fromCharCode(lower + i);
            if (name === 'o') {
                LATEX[ch] = 'o';
            } else if (name === 'varsigma') {
                LATEX[ch] = '\\sigma ';
            } else {
                LATEX[ch] = '\\' + name + ' ';
            }
        });
        // Capitals: those that look like Latin letters are the Latin letter (the toolbar writes
        // "A" for Alpha), the others are LaTeX capitals. U+03A2 is unassigned.
        var capitals = ['A', 'B', '\\Gamma ', '\\Delta ', 'E', 'Z', 'H', '\\Theta ', 'I', 'K',
            '\\Lambda ', 'M', 'N', '\\Xi ', 'O', '\\Pi ', 'P', null, '\\Sigma ', 'T', '\\Upsilon ',
            '\\Phi ', 'X', '\\Psi ', '\\Omega '];
        capitals.forEach(function(latex, i) {
            if (latex !== null) {
                LATEX[String.fromCharCode(0x0391 + i)] = latex;
            }
        });
        // Variant forms are their letter (tex2max maps \vartheta to theta).
        LATEX['\u03d1'] = '\\vartheta '; // Theta variant ϑ
        LATEX['\u03d5'] = '\\phi '; // Phi variant ϕ
        LATEX['\u03f5'] = '\\epsilon '; // Lunate epsilon ϵ
        LATEX['\u03f1'] = '\\varrho '; // Rho variant ϱ
        LATEX['\u03d6'] = '\\varpi '; // Pi variant ϖ
        LATEX['\u03f0'] = '\\varkappa '; // Kappa variant ϰ
    })();

    /** Superscript characters and what they stand for inside an exponent. */
    var SUPERSCRIPT = {
        '\u2070': '0', '\u00b9': '1', '\u00b2': '2', '\u00b3': '3', '\u2074': '4', '\u2075': '5',
        '\u2076': '6', '\u2077': '7', '\u2078': '8', '\u2079': '9', '\u207a': '+', '\u207b': '-',
        '\u207c': '=', '\u207d': '(', '\u207e': ')', '\u207f': 'n', '\u2071': 'i'
    };

    /** Subscript characters and what they stand for inside an index. */
    var SUBSCRIPT = {
        '\u208a': '+', '\u208b': '-', '\u208c': '=', '\u208d': '(', '\u208e': ')',
        '\u2090': 'a', '\u2091': 'e', '\u2092': 'o', '\u2093': 'x', '\u2095': 'h', '\u2096': 'k',
        '\u2097': 'l', '\u2098': 'm', '\u2099': 'n', '\u209a': 'p', '\u209b': 's', '\u209c': 't',
        '\u1d62': 'i', '\u2c7c': 'j'
    };
    (function() {
        for (var d = 0; d <= 9; d++) {
            SUBSCRIPT[String.fromCharCode(0x2080 + d)] = String(d);
        }
    })();

    /**
     * Characters that can be typed but have no contract: the notice the editor shows. They are
     * sent unchanged, so STACK's own validation rejects them and nothing is invented.
     *
     * @type {Object<string, string>}
     */
    var NOTICES = {
        '\u2248': 'unicode_approx', // ≈: Maxima has no approximately-equal operator.
        '\u00b0': 'unicode_degree', // °: no degree unit or conversion is implied.
        '\u2032': 'unicode_prime', '\u2033': 'unicode_prime', '\u2034': 'unicode_prime', // ′ ″ ‴
        '\u212f': 'unicode_constant', '\u2147': 'unicode_constant', // ℯ ⅇ
        '\u2139': 'unicode_constant', '\u2148': 'unicode_constant', // ℹ ⅈ
        '\u00d7': 'unicode_times', // A typed × with no number on either side (see tex2max).
        '\u221b': 'unicode_root', '\u221c': 'unicode_root', // ∛ ∜ outside the editor.
        '\u2192': 'unicode_arrow' // → is no implication.
    };

    /**
     * The LaTeX for one character, or null.
     *
     * @param {string} ch Character.
     * @returns {?string} LaTeX.
     */
    function latexFor(ch) {
        if (Object.prototype.hasOwnProperty.call(LATEX, ch)) {
            return LATEX[ch];
        }
        if (Object.prototype.hasOwnProperty.call(SUPERSCRIPT, ch)) {
            return '^{' + SUPERSCRIPT[ch] + '}';
        }
        if (Object.prototype.hasOwnProperty.call(SUBSCRIPT, ch)) {
            return '_{' + SUBSCRIPT[ch] + '}';
        }
        var code = ch.charCodeAt(0);
        if (code >= 0xff01 && code <= 0xff5e) {
            return String.fromCharCode(code - 0xfee0);
        }
        if (ch === '\u3000') {
            return ' ';
        }
        return null;
    }

    /**
     * The plain group "^{...}" (or "_{...}") at position i of chars, or null.
     *
     * Only a group without nested braces: anything structured is left alone.
     *
     * @param {string[]} chars Characters.
     * @param {number} i Position.
     * @param {string} mark "^" or "_".
     * @returns {?Object} {content, end} with end the position after the group.
     */
    function plainGroupAt(chars, i, mark) {
        if (chars[i] !== mark || chars[i + 1] !== '{') {
            return null;
        }
        var content = '';
        for (var j = i + 2; j < chars.length; j++) {
            if (chars[j] === '}') {
                return {content: content, end: j + 1};
            }
            if (chars[j] === '{') {
                return null;
            }
            content += chars[j];
        }
        return null;
    }

    /**
     * Replace the characters with a contract in a LaTeX string.
     *
     * Runs of superscript (subscript) characters become one exponent (index). An exponent written
     * directly after such a run joins it: "x⁻¹" -> "x^{-1}", "x⁻^{1}" -> "x^{-1}", "x₁₂" ->
     * "x_{12}". Joining happens only where a run of these characters stands: exponents and indices
     * that were LaTeX already are never merged with each other, so "x^{2}^{3}+π" keeps both
     * exponents (#106). The micro sign is left to the converter, which knows the unit names.
     * ASCII input comes back unchanged, and the result is a fixed point: normalising it again
     * changes nothing.
     *
     * @param {string} latex LaTeX, possibly with Unicode characters.
     * @returns {string} LaTeX.
     */
    function normaliseLatex(latex) {
        if (!latex || !/[^\t\n\r\x20-\x7e]/.test(latex)) {
            return latex || '';
        }
        var out = '';
        var i = 0;
        var chars = Array.from(latex);
        while (i < chars.length) {
            var ch = chars[i];
            var table = null;
            if (Object.prototype.hasOwnProperty.call(SUPERSCRIPT, ch)) {
                table = SUPERSCRIPT;
            } else if (Object.prototype.hasOwnProperty.call(SUBSCRIPT, ch)) {
                table = SUBSCRIPT;
            }
            if (table) {
                var mark = table === SUPERSCRIPT ? '^' : '_';
                var run = '';
                for (;;) {
                    if (i < chars.length && Object.prototype.hasOwnProperty.call(table, chars[i])) {
                        run += table[chars[i]];
                        i++;
                        continue;
                    }
                    // A plain group directly after the run continues it: MathQuill writes "^{1}"
                    // when the student switches from the character to the key inside one exponent.
                    var group = plainGroupAt(chars, i, mark);
                    if (group) {
                        run += group.content;
                        i = group.end;
                        continue;
                    }
                    break;
                }
                out += mark + '{' + run + '}';
                continue;
            }
            var mapped = latexFor(ch);
            out += mapped === null ? ch : mapped;
            i++;
        }
        return out;
    }

    /**
     * The notices for the characters left in a converted expression.
     *
     * @param {string} maxima Converted expression.
     * @returns {string[]} Notice codes (lang string keys), each once.
     */
    function notices(maxima) {
        var codes = [];
        Array.from(maxima || '').forEach(function(ch) {
            if (ch.charCodeAt(0) < 0x80 || (ch >= '\ue000' && ch <= '\uf8ff')) {
                return;
            }
            var code = Object.prototype.hasOwnProperty.call(NOTICES, ch) ? NOTICES[ch] : 'unicode_unsupported';
            if (codes.indexOf(code) === -1) {
                codes.push(code);
            }
        });
        return codes;
    }

    /**
     * The whole table, for the documentation and the tests.
     *
     * @returns {Object} {latex, superscript, subscript, notices}.
     */
    function table() {
        return {latex: LATEX, superscript: SUPERSCRIPT, subscript: SUBSCRIPT, notices: NOTICES};
    }

    return /** @alias module:local_stackmatheditor/unicode_map */ {
        latexFor: latexFor,
        normaliseLatex: normaliseLatex,
        notices: notices,
        table: table
    };
});
