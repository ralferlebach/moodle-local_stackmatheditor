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
 * AsciiMath codec for formula regions in STACK free text (#107, contract docs/FREETEXT-FORMULAS.md).
 *
 * Converts between the LaTeX of the formula editor (MathQuill) and the AsciiMath a student writes
 * between backticks in a STACK free-text answer. Only a documented subset is converted: the part
 * of AsciiMath that STACK's [[ascii]] block renders as intended AND that STACK's extractors can
 * hand to an algebraic input (Maxima) with the same meaning. Everything else is refused with a
 * reason - never "normalised" - so the caller can keep the text as it is or offer LaTeX.
 *
 * This is not tex2max: tex2max writes Maxima for STACK's algebraic inputs (explicit stars,
 * %pi, Maxima function names). AsciiMath is what the student sees in the free text, so it keeps
 * juxtaposition (2x), the AsciiMath names (pi, sqrt, abs) and AsciiMath fractions (a/b).
 *
 * @module     local_stackmatheditor/asciimath_codec
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /** @var {string} Version of the codec contract (docs/FREETEXT-FORMULAS.md). */
    var CONTRACT = 'freetext-asciimath-1';

    /** Greek letters in both AsciiMath and STACK (lambda is a Maxima keyword: not in the subset). */
    var GREEK = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota',
        'kappa', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi',
        'omega', 'Gamma', 'Delta', 'Theta', 'Xi', 'Pi', 'Sigma', 'Phi', 'Psi', 'Omega'];

    /** Functions written name(argument) in both AsciiMath and STACK. */
    var FUNCS = ['arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'sin', 'cos', 'tan', 'cot',
        'sec', 'csc', 'exp', 'ln', 'log'];

    /** LaTeX relation and operator commands of the subset, and their AsciiMath. */
    var TEX_OPS = {
        'cdot': '*',
        'div': '/',
        'pm': '+-',
        'le': '<=',
        'leq': '<=',
        'ge': '>=',
        'geq': '>=',
        'lt': '<',
        'gt': '>'
    };

    /** AsciiMath operators of the subset, and the LaTeX MathQuill writes for them. */
    var AM_OPS = {
        '+': '+',
        '-': '-',
        '*': '\\cdot ',
        '=': '=',
        '<': '<',
        '>': '>',
        '<=': '\\le ',
        '>=': '\\ge ',
        '+-': '\\pm ',
        ',': ',',
        '!': '!'
    };

    /**
     * A refusal: the input is outside the subset.
     *
     * @param {string} reason Machine-readable reason (docs/FREETEXT-FORMULAS.md).
     * @param {string} detail The construct concerned.
     * @returns {Error} Error carrying reason and detail.
     */
    function unsupported(reason, detail) {
        var e = new Error(reason + (detail ? ': ' + detail : ''));
        e.reason = reason;
        e.detail = detail || '';
        return e;
    }

    // ---------------------------------------------------------------- LaTeX -> AsciiMath.

    /**
     * Split MathQuill LaTeX into tokens: commands, braces, characters.
     *
     * @param {string} s LaTeX.
     * @returns {Array<string>} Tokens.
     */
    function texTokens(s) {
        var out = [];
        var i = 0;
        var m;
        while (i < s.length) {
            var ch = s.charAt(i);
            if (ch === '\\') {
                m = /^\\([A-Za-z]+|.)/.exec(s.slice(i));
                if (!m) {
                    throw unsupported('syntax', '\\');
                }
                out.push(m[0]);
                i += m[0].length;
            } else if (/\s/.test(ch)) {
                i++;
            } else {
                out.push(ch);
                i++;
            }
        }
        return out;
    }

    /**
     * Read one brace group (the tokens between { and the matching }).
     *
     * @param {Array<string>} t Tokens.
     * @param {number} i Index of "{".
     * @returns {Object} {tokens, next}.
     */
    function readGroup(t, i) {
        var depth = 0;
        var j;
        if (t[i] !== '{') {
            // A single token argument (x^2).
            if (i >= t.length) {
                throw unsupported('syntax', 'missing argument');
            }
            return {tokens: [t[i]], next: i + 1};
        }
        for (j = i; j < t.length; j++) {
            if (t[j] === '{') {
                depth++;
            } else if (t[j] === '}') {
                depth--;
                if (depth === 0) {
                    return {tokens: t.slice(i + 1, j), next: j + 1};
                }
            }
        }
        throw unsupported('syntax', 'unbalanced braces');
    }

    /**
     * Read a \left( ... \right) pair from the tokens after \left.
     *
     * @param {Array<string>} t Tokens.
     * @param {number} i Index of the opening delimiter (after \left).
     * @returns {Object} {open, close, tokens, next}.
     */
    function readLeftRight(t, i) {
        var open = t[i];
        var depth = 1;
        var j;
        for (j = i + 1; j < t.length; j++) {
            if (t[j] === '\\left') {
                depth++;
            } else if (t[j] === '\\right') {
                depth--;
                if (depth === 0) {
                    return {open: open, close: t[j + 1], tokens: t.slice(i + 1, j), next: j + 2};
                }
            }
        }
        throw unsupported('syntax', 'unbalanced \\left');
    }

    /**
     * Is a converted piece one AsciiMath "simple" symbol (no parentheses needed around it)?
     *
     * @param {string} s AsciiMath.
     * @returns {boolean} True for a number, a letter, a Greek name or a whole bracket group.
     */
    function isSimple(s) {
        if (/^(\d+(\.\d+)?|[A-Za-z])$/.test(s) || GREEK.indexOf(s) >= 0) {
            return true;
        }
        if (/^\(.*\)$/.test(s)) {
            // A single group: the first "(" closes at the end.
            var depth = 0;
            for (var k = 0; k < s.length; k++) {
                if (s.charAt(k) === '(') {
                    depth++;
                } else if (s.charAt(k) === ')') {
                    depth--;
                }
                if (depth === 0 && k < s.length - 1) {
                    return false;
                }
            }
            return true;
        }
        return false;
    }

    /**
     * Wrap in parentheses unless simple.
     *
     * @param {string} s AsciiMath.
     * @returns {string} Grouped AsciiMath.
     */
    function group(s) {
        return isSimple(s) ? s : '(' + s + ')';
    }

    /**
     * Does a number start at token i (a digit, or a point before a digit)?
     *
     * @param {Array<string>} t Tokens.
     * @param {number} i Index.
     * @returns {boolean}
     */
    function numberAt(t, i) {
        return /^\d$/.test(t[i]) || (t[i] === '.' && i + 1 < t.length && /^\d$/.test(t[i + 1]));
    }

    /**
     * A number: digits with at most one decimal point.
     *
     * @param {Array<string>} t Tokens.
     * @param {number} i Index of its first token.
     * @param {Array<Object>} out Pieces.
     * @returns {number} Index after it.
     */
    function numberPiece(t, i, out) {
        var num = '';
        while (i < t.length && (/^\d$/.test(t[i]) || (t[i] === '.' && num.indexOf('.') < 0
                && i + 1 < t.length && /^\d$/.test(t[i + 1])))) {
            num += t[i];
            i++;
        }
        out.push({text: num, kind: 'num'});
        return i;
    }

    /**
     * A superscript or subscript on the previous piece.
     *
     * @param {Array<string>} t Tokens.
     * @param {number} i Index of ^ or _.
     * @param {Array<Object>} out Pieces.
     * @returns {number} Index after it.
     */
    function scriptPiece(t, i, out) {
        var tok = t[i];
        var last = out[out.length - 1];
        if (!last || last.kind === 'op') {
            throw unsupported('syntax', tok + ' without a base');
        }
        var g = readGroup(t, i + 1);
        var inner = texToAm(g.tokens);
        if (tok === '_') {
            // A subscript is part of a name in STACK (x_1, a_n): digits or one letter.
            if (!/^(\d+|[A-Za-z])$/.test(inner) || last.kind !== 'letter') {
                throw unsupported('subscript', inner);
            }
            last.text += '_' + inner;
        } else {
            if (last.kind === 'frac') {
                // The power of the whole fraction: 1/x^2 would be 1/(x^2).
                last.text = '(' + last.text + ')';
            }
            last.text += '^' + group(inner);
            last.power = true;
            last.kind = last.kind === 'func' ? 'func' : 'post';
        }
        return g.next;
    }

    /**
     * \frac{a}{b}.
     *
     * @param {Array<string>} t Tokens.
     * @param {number} i Index of \frac.
     * @param {Array<Object>} out Pieces.
     * @returns {number} Index after it.
     */
    function fracPiece(t, i, out) {
        var g = readGroup(t, i + 1);
        var g2 = readGroup(t, g.next);
        out.push({text: group(texToAm(g.tokens)) + '/' + group(texToAm(g2.tokens)), kind: 'frac'});
        return g2.next;
    }

    /**
     * \sqrt{a} (no n-th root in the subset).
     *
     * @param {Array<string>} t Tokens.
     * @param {number} i Index of \sqrt.
     * @param {Array<Object>} out Pieces.
     * @returns {number} Index after it.
     */
    function sqrtPiece(t, i, out) {
        if (t[i + 1] === '[') {
            throw unsupported('construct', '\\sqrt[n]');
        }
        var g = readGroup(t, i + 1);
        out.push({text: 'sqrt(' + texToAm(g.tokens) + ')', kind: 'func'});
        return g.next;
    }

    /**
     * \left( ... \right), \left[ ... \right], \left| ... \right|.
     *
     * @param {Array<string>} t Tokens.
     * @param {number} i Index of \left.
     * @param {Array<Object>} out Pieces.
     * @returns {number} Index after it.
     */
    function leftPiece(t, i, out) {
        var lr = readLeftRight(t, i + 1);
        var content = texToAm(lr.tokens);
        var pair = lr.open + lr.close;
        if (pair === '()' || pair === '[]') {
            out.push({text: lr.open + content + lr.close, kind: 'group'});
        } else if (pair === '||') {
            out.push({text: 'abs(' + content + ')', kind: 'func'});
        } else {
            throw unsupported('construct', '\\left' + lr.open);
        }
        return lr.next;
    }

    /**
     * Another command: an operator, a Greek letter, a function with its bracketed argument, or
     * one of MathQuill's spaces.
     *
     * @param {Array<string>} t Tokens.
     * @param {number} i Index of the command.
     * @param {Array<Object>} out Pieces.
     * @returns {number} Index after it.
     */
    function commandPiece(t, i, out) {
        var name = t[i].slice(1);
        if (name === 'times') {
            // The cross product button (#106): AsciiMath of the subset has no cross product an
            // algebraic input reads as one. Never made a scalar product.
            throw unsupported('cross-product', '\u00d7');
        }
        if (name === 'timessign') {
            // A typed x sign (#106): a product only with a number on one side (2x3, 2xa, (a+b)x3);
            // otherwise it is not decided, and nothing is converted.
            var prev = out[out.length - 1];
            if ((prev && prev.kind === 'num') || numberAt(t, i + 1)) {
                out.push({text: '*', kind: 'op'});
                return i + 1;
            }
            throw unsupported('ambiguous-times', '\u00d7');
        }
        if (Object.prototype.hasOwnProperty.call(TEX_OPS, name)) {
            out.push({text: TEX_OPS[name], kind: 'op'});
            return i + 1;
        }
        if (GREEK.indexOf(name) >= 0) {
            out.push({text: name, kind: 'name'});
            return i + 1;
        }
        if (FUNCS.indexOf(name) >= 0) {
            // A function needs its argument in brackets: "sin x" means something else to an
            // algebraic input than to the reader.
            if (t[i + 1] !== '\\left' || t[i + 2] !== '(') {
                throw unsupported('function-without-brackets', name);
            }
            var lr = readLeftRight(t, i + 2);
            if (lr.close !== ')') {
                throw unsupported('construct', name);
            }
            out.push({text: name + '(' + texToAm(lr.tokens) + ')', kind: 'func'});
            return lr.next;
        }
        if (name === ' ' || name === ',' || name === ';' || name === ':') {
            // MathQuill's spaces: not part of the meaning.
            return i + 1;
        }
        throw unsupported('construct', t[i]);
    }


    /**
     * The piece at token i.
     *
     * @param {Array<string>} t Tokens.
     * @param {number} i Index.
     * @param {Array<Object>} out Pieces.
     * @returns {number} Index after it.
     */
    function piece(t, i, out) {
        var tok = t[i];
        if (numberAt(t, i)) {
            return numberPiece(t, i, out);
        }
        if (/^[A-Za-z]$/.test(tok)) {
            out.push({text: tok, kind: 'letter'});
            return i + 1;
        }
        if (tok === '^' || tok === '_') {
            return scriptPiece(t, i, out);
        }
        if (tok === '\\frac') {
            return fracPiece(t, i, out);
        }
        if (tok === '\\sqrt') {
            return sqrtPiece(t, i, out);
        }
        if (tok === '\\left') {
            return leftPiece(t, i, out);
        }
        if (/^[()[\]]$/.test(tok)) {
            // MathQuill writes brackets with \left/\right; a bare one is unbalanced text.
            throw unsupported('construct', tok);
        }
        if (tok.charAt(0) === '\\') {
            return commandPiece(t, i, out);
        }
        if (Object.prototype.hasOwnProperty.call(AM_OPS, tok) || tok === '*' || tok === '/') {
            out.push({text: tok, kind: 'op'});
            return i + 1;
        }
        throw unsupported('character', tok);
    }

    /**
     * Convert a token list to a list of AsciiMath pieces with their kind, for spacing.
     *
     * @param {Array<string>} t Tokens.
     * @returns {Array<Object>} Pieces {text, kind}; kind is num|letter|name|func|op|group|frac|post.
     */
    function texPieces(t) {
        var out = [];
        var i = 0;
        while (i < t.length) {
            i = piece(t, i, out);
        }
        return out;
    }

    /**
     * Join pieces with the spacing that keeps AsciiMath and STACK reading the same thing.
     *
     * A number before a letter, name, function or group stays joined (2x, 2pi, 2sqrt(x),
     * 2(x+1)), and so do two bracket groups ((x-2)(x+2)): juxtaposition is a product in
     * AsciiMath and for an input that inserts stars.
     * Anything else that meets without an operator is separated by one space, so that "p i"
     * does not become "pi", "x y" does not become the variable "xy" and "x (y+1)" is no call.
     *
     * @param {Array<Object>} pieces Pieces from texPieces().
     * @returns {string} AsciiMath.
     */
    function joinPieces(pieces) {
        var s = '';
        for (var i = 0; i < pieces.length; i++) {
            var p = pieces[i];
            var prev = pieces[i - 1];
            if (prev && prev.kind === 'op' && p.kind === 'op'
                    && /^(!=|\+-|-\+|->|=>|<-|\*\*|\/\/|-:|<=|>=|=<|>-|-<|<<|>>)$/.test(
                        prev.text.slice(-1) + p.text.charAt(0))) {
                // Two operators that would read as one AsciiMath symbol: x! = 1, not x != 1.
                s += ' ';
            } else if (prev && prev.kind !== 'op' && p.kind !== 'op'
                    && (prev.kind !== 'num' || /^[\d.]/.test(p.text))
                    && !(prev.kind === 'group' && p.kind === 'group')) {
                // A number before a number-like piece is also separated: 2 1/2, not 21/2.
                s += ' ';
            }
            s += p.text;
        }
        return s;
    }

    /**
     * Brackets where a neighbour would otherwise bind only a part of a fraction or power (#181): a
     * fraction that is divided, divides or has a factorial, a power with a factorial. 6/2/3 is not
     * 6/(2/3), and in x^2! the factorial belongs to the 2.
     *
     * @param {Array<Object>} pieces Pieces from texPieces().
     * @returns {Array<Object>} The same pieces.
     */
    function bindPieces(pieces) {
        pieces.forEach(function(p, i) {
            var before = i > 0 ? pieces[i - 1].text : '';
            var after = i + 1 < pieces.length ? pieces[i + 1].text : '';
            if ((p.kind === 'frac' && (before === '/' || after === '/' || after === '!')) || (p.power && after === '!')) {
                p.text = '(' + p.text + ')';
                p.kind = 'group';
            }
        });
        return pieces;
    }

    /**
     * Tokens to AsciiMath.
     *
     * @param {Array<string>} t Tokens.
     * @returns {string} AsciiMath.
     */
    function texToAm(t) {
        return joinPieces(bindPieces(texPieces(t)));
    }

    /**
     * MathQuill LaTeX to AsciiMath of the subset.
     *
     * @param {string} latex LaTeX from the formula editor.
     * @returns {Object} {ok: true, text} or {ok: false, reason, detail}.
     */
    function texToAscii(latex) {
        try {
            var text = texToAm(texTokens(String(latex || '')));
            if (/^\s*$/.test(text)) {
                return {ok: true, text: ''};
            }
            return {ok: true, text: text};
        } catch (e) {
            if (e.reason) {
                return {ok: false, reason: e.reason, detail: e.detail};
            }
            throw e;
        }
    }

    // ---------------------------------------------------------------- AsciiMath -> LaTeX.

    /** Two-character AsciiMath symbols that two operators written together would form. */
    var DIGRAPH = /^(!=|-\+|->|=>|<-|\*\*|\/\/|-:|=<|>-|-<|<<|>>|:=|~=)/;

    var NAMES = FUNCS.concat(GREEK, ['sqrt', 'abs']).sort(function(a, b) {
        return b.length - a.length;
    });

    /**
     * Split AsciiMath of the subset into tokens.
     *
     * @param {string} s AsciiMath.
     * @returns {Array<Object>} Tokens {t: type, v: value, sp: preceded by a space}.
     */
    function amTokens(s) {
        var out = [];
        var i = 0;
        var space = false;
        var m;
        while (i < s.length) {
            var rest = s.slice(i);
            var ch = s.charAt(i);
            if (/\s/.test(ch)) {
                space = true;
                i++;
                continue;
            }
            if ((m = /^\d+(\.\d+)?/.exec(rest))) {
                out.push({t: 'num', v: m[0], sp: space});
            } else if ((m = /^(<=|>=|\+-)/.exec(rest))) {
                out.push({t: 'op', v: m[0], sp: space});
            } else if ((m = DIGRAPH.exec(rest))) {
                // AsciiMath symbols outside the subset (!= is not STACK's #, -> is an arrow, ...).
                throw unsupported('construct', m[0]);
            } else if (/^[A-Za-z]/.test(rest)) {
                var name = null;
                for (var k = 0; k < NAMES.length; k++) {
                    if (rest.indexOf(NAMES[k]) === 0) {
                        name = NAMES[k];
                        break;
                    }
                }
                m = [name || ch];
                var type = 'letter';
                if (name) {
                    type = GREEK.indexOf(name) >= 0 ? 'greek' : 'func';
                }
                out.push({t: type, v: m[0], sp: space});
            } else if ('+-*=<>,!'.indexOf(ch) >= 0) {
                m = [ch];
                out.push({t: 'op', v: ch, sp: space});
            } else if ('()[]/^_'.indexOf(ch) >= 0) {
                m = [ch];
                out.push({t: ch, v: ch, sp: space});
            } else {
                throw unsupported('character', ch);
            }
            i += m[0].length;
            space = false;
        }
        return out;
    }

    /**
     * Recursive-descent parser over AsciiMath tokens, writing MathQuill-style LaTeX.
     *
     * @param {Array<Object>} toks Tokens.
     * @returns {Object} Parser with expr().
     */
    function amParser(toks) {
        var pos = 0;

        /**
         * Peek at the current token.
         *
         * @returns {Object|undefined} Token.
         */
        function peek() {
            return toks[pos];
        }

        /**
         * Consume a bracket group, returning its inner LaTeX.
         *
         * @param {string} open Opening bracket.
         * @returns {string} Inner LaTeX.
         */
        function bracket(open) {
            var close = open === '(' ? ')' : ']';
            if (!peek() || peek().t !== open) {
                throw unsupported('syntax', 'expected ' + open);
            }
            pos++;
            var inner = expr(close);
            if (!peek() || peek().t !== close) {
                throw unsupported('syntax', 'missing ' + close);
            }
            pos++;
            return inner;
        }

        /**
         * A simple expression: number, letter, name, function call or bracket group.
         *
         * @returns {Object} {latex, bare}: bare is the inside of a bracket group (for ^, _ and /).
         */
        function simple() {
            var tok = peek();
            var inner;
            if (!tok) {
                throw unsupported('syntax', 'missing operand');
            }
            if (tok.t === 'num' || tok.t === 'letter') {
                pos++;
                return {latex: tok.v, bare: tok.v};
            }
            if (tok.t === 'greek') {
                pos++;
                return {latex: '\\' + tok.v, bare: '\\' + tok.v};
            }
            if (tok.t === 'func') {
                pos++;
                inner = bracket('(');
                if (tok.v === 'sqrt') {
                    return {latex: '\\sqrt{' + inner + '}', bare: null};
                }
                if (tok.v === 'abs') {
                    return {latex: '\\left|' + inner + '\\right|', bare: null};
                }
                return {latex: '\\' + tok.v + '\\left(' + inner + '\\right)', bare: null};
            }
            if (tok.t === '(' || tok.t === '[') {
                inner = bracket(tok.t);
                return tok.t === '('
                    ? {latex: '\\left(' + inner + '\\right)', bare: inner}
                    : {latex: '\\left[' + inner + '\\right]', bare: null};
            }
            throw unsupported('syntax', tok.v);
        }

        /**
         * A script argument as MathQuill writes it: x^2, but x^{10}.
         *
         * @param {Object} s Simple expression.
         * @returns {string} LaTeX after ^ or _.
         */
        function script(s) {
            var body = s.bare !== null ? s.bare : s.latex;
            return body.length === 1 ? body : '{' + body + '}';
        }

        /**
         * A simple expression with its scripts.
         *
         * @returns {Object} {latex, bare}.
         */
        function postfixed() {
            var s = simple();
            var bare = s.bare;
            var latex = s.latex;
            while (peek() && (peek().t === '^' || peek().t === '_') && !peek().sp) {
                var op = peek().t;
                pos++;
                var arg = simple();
                if (op === '_' && !/^(\d+|[A-Za-z])$/.test(arg.latex)) {
                    throw unsupported('subscript', arg.latex);
                }
                latex = latex + op + script(arg);
                bare = null;
            }
            return {latex: latex, bare: bare};
        }

        /**
         * A product factor, with AsciiMath's fraction: a/b binds the simple expressions around it.
         *
         * @returns {string} LaTeX.
         */
        function factor() {
            var a = postfixed();
            if (peek() && peek().t === '/') {
                pos++;
                var b = postfixed();
                return '\\frac{' + (a.bare !== null ? a.bare : a.latex) + '}{'
                    + (b.bare !== null ? b.bare : b.latex) + '}';
            }
            return a.latex;
        }

        /**
         * A sequence of factors and operators until the closing bracket.
         *
         * @param {string} until Closing bracket or undefined for the end.
         * @returns {string} LaTeX.
         */
        function expr(until) {
            var out = '';
            while (peek() && peek().t !== until) {
                var tok = peek();
                if (tok.t === ')' || tok.t === ']') {
                    throw unsupported('syntax', 'unbalanced ' + tok.v);
                }
                if (tok.t === 'op') {
                    pos++;
                    out += AM_OPS[tok.v];
                    continue;
                }
                var f = factor();
                // A command followed by a letter needs a space in LaTeX (\pi r).
                if (/\\[A-Za-z]+$/.test(out) && /^[A-Za-z]/.test(f)) {
                    out += ' ';
                }
                out += f;
            }
            return out.replace(/ +$/, '');
        }

        return {
            expr: expr,
            done: function() {
                return pos >= toks.length;
            }
        };
    }

    /**
     * AsciiMath of the subset to the LaTeX the formula editor loads.
     *
     * @param {string} text AsciiMath (inside the backticks).
     * @returns {Object} {ok: true, latex} or {ok: false, reason, detail}.
     */
    function asciiToTex(text) {
        try {
            var p = amParser(amTokens(String(text || '')));
            var latex = p.expr(undefined);
            if (!p.done()) {
                throw unsupported('syntax', 'trailing input');
            }
            return {ok: true, latex: latex.replace(/\s+$/, '')};
        } catch (e) {
            if (e.reason) {
                return {ok: false, reason: e.reason, detail: e.detail};
            }
            throw e;
        }
    }

    /**
     * Can a region be opened in the formula editor without changing its meaning?
     *
     * Yes when the text parses into the subset and the editor's form of it converts back to the
     * same formula: asciiToTex(texToAscii(asciiToTex(text))) gives the same LaTeX. The text itself
     * may be spelt differently (spaces, x^(2) for x^2); it is only rewritten if the student
     * changes the formula.
     *
     * @param {string} text AsciiMath.
     * @returns {Object} {ok, latex} or {ok: false, reason, detail}.
     */
    function openable(text) {
        var first = asciiToTex(text);
        if (!first.ok) {
            return first;
        }
        var back = texToAscii(first.latex);
        if (!back.ok) {
            return back;
        }
        var again = asciiToTex(back.text);
        if (!again.ok || again.latex !== first.latex) {
            return {ok: false, reason: 'roundtrip', detail: text};
        }
        return {ok: true, latex: first.latex};
    }

    return {
        CONTRACT: CONTRACT,
        GREEK: GREEK,
        FUNCS: FUNCS,
        texToAscii: texToAscii,
        asciiToTex: asciiToTex,
        openable: openable
    };
});
