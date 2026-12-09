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
 * Formula regions in a STACK free-text answer (#107, contract docs/FREETEXT-FORMULAS.md).
 *
 * Finds the regions STACK's markdown-math filter treats as mathematics - and only those, by their
 * delimiters, never by what the text looks like:
 *
 * - `x^2` single backticks on one line: inline AsciiMath (STACK: code_inline);
 * - a line holding only a backtick opens an AsciiMath block, the next such line closes it; each
 *   non-empty line in between is one formula (STACK: asciimath_block, lastexpr reads lines);
 * - \( ... \) inline LaTeX and \[ ... \] display LaTeX (STACK: math_inline, math_block).
 *
 * Fenced code (``` or ~~~), code spans of two or more backticks and escaped characters are text.
 * The functions here only read; the text is changed by the caller, one region at a time.
 *
 * @module     local_stackmatheditor/freetext_regions
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /**
     * End of the line that starts at or contains index i (the index of its "\n", or the length).
     *
     * @param {string} text Text.
     * @param {number} i Index.
     * @returns {number} End index (exclusive of the line break).
     */
    function eol(text, i) {
        var k = text.indexOf('\n', i);
        return k < 0 ? text.length : k;
    }

    /**
     * Start of the next line after the line containing i.
     *
     * @param {string} text Text.
     * @param {number} i Index.
     * @returns {number} Index of the next line, or the length.
     */
    function nextLine(text, i) {
        var e = eol(text, i);
        return e < text.length ? e + 1 : text.length;
    }

    /**
     * A line's content without its "\r" and surrounding blanks.
     *
     * @param {string} text Text.
     * @param {number} start Line start.
     * @returns {string} Trimmed line.
     */
    function lineTrim(text, start) {
        return text.slice(start, eol(text, start)).replace(/\r$/, '').trim();
    }

    /**
     * Length of the backtick run at i.
     *
     * @param {string} text Text.
     * @param {number} i Index of a backtick.
     * @returns {number} Run length.
     */
    function runLength(text, i) {
        var n = 0;
        while (text.charAt(i + n) === '`') {
            n++;
        }
        return n;
    }

    /**
     * Fenced code from a line start: everything up to the closing fence is text.
     *
     * @param {string} text Text.
     * @param {number} i Line start.
     * @param {string} fence The fence (``` or ~~~).
     * @returns {number} Index after the closing fence's line (or the end).
     */
    function skipFence(text, i, fence) {
        var n = text.length;
        var j = nextLine(text, i);
        while (j < n && lineTrim(text, j).indexOf(fence) !== 0) {
            j = nextLine(text, j);
        }
        return j < n ? nextLine(text, j) : n;
    }

    /**
     * The formula of one line of an AsciiMath block, or null for an empty line.
     *
     * @param {string} text Text.
     * @param {number} k Line start.
     * @returns {Object|null} Region.
     */
    function blockLine(text, k) {
        var raw = text.slice(k, eol(text, k)).replace(/\r$/, '');
        var lead = raw.length - raw.replace(/^\s+/, '').length;
        var body = raw.trim();
        if (body === '') {
            return null;
        }
        return {
            kind: 'am-line',
            start: k + lead,
            end: k + lead + body.length,
            innerStart: k + lead,
            innerEnd: k + lead + body.length,
            source: body
        };
    }

    /**
     * An AsciiMath block from a line holding only a backtick, if it is closed.
     *
     * @param {string} text Text.
     * @param {number} i Line start of the opening backtick.
     * @param {Array<Object>} regions Regions found so far (the block's lines are added).
     * @returns {number} Index after the closing line, or -1 when the block is not closed.
     */
    function readBlock(text, i, regions) {
        var n = text.length;
        var k = nextLine(text, i);
        var lines = [];
        while (k < n && lineTrim(text, k) !== '`') {
            var line = blockLine(text, k);
            if (line) {
                lines.push(line);
            }
            k = nextLine(text, k);
        }
        if (k >= n) {
            return -1;
        }
        Array.prototype.push.apply(regions, lines);
        return nextLine(text, k);
    }

    /**
     * At a line start: fenced code or an AsciiMath block.
     *
     * @param {string} text Text.
     * @param {number} i Line start.
     * @param {Array<Object>} regions Regions found so far.
     * @returns {number} Index after what was read, or -1 when neither starts here.
     */
    function readLineStart(text, i, regions) {
        var t = lineTrim(text, i);
        var fence = /^(```|~~~)/.exec(t);
        if (fence) {
            return skipFence(text, i, fence[1]);
        }
        if (t === '`') {
            // Not closed: a lone backtick is text.
            return readBlock(text, i, regions);
        }
        return -1;
    }

    /**
     * A backslash: \( ... \) or \[ ... \], or an escape (the next character is text).
     *
     * @param {string} text Text.
     * @param {number} i Index of the backslash.
     * @param {Array<Object>} regions Regions found so far.
     * @returns {number} Index after it.
     */
    function readBackslash(text, i, regions) {
        var next = text.charAt(i + 1);
        if (next === '(' || next === '[') {
            var close = next === '(' ? '\\)' : '\\]';
            var c = text.indexOf(close, i + 2);
            if (c >= 0 && (next === '[' || text.slice(i + 2, c).indexOf('\n') < 0)) {
                regions.push({
                    kind: next === '(' ? 'tex-inline' : 'tex-display',
                    start: i,
                    end: c + 2,
                    innerStart: i + 2,
                    innerEnd: c,
                    source: text.slice(i + 2, c)
                });
                return c + 2;
            }
        }
        return i + 2;
    }

    /**
     * The closing run of the same number of backticks on the same line.
     *
     * @param {string} text Text.
     * @param {number} i Index of the opening run.
     * @param {number} len Its length.
     * @returns {number} Index of the closing run, or -1.
     */
    function closingRun(text, i, len) {
        var e = eol(text, i);
        var p = i + len;
        while (p < e) {
            if (text.charAt(p) !== '`') {
                p++;
                continue;
            }
            var r = runLength(text, p);
            if (r === len) {
                return p;
            }
            p += r;
        }
        return -1;
    }

    /**
     * Backticks: an inline AsciiMath formula (one backtick each side) or a code span (text).
     *
     * @param {string} text Text.
     * @param {number} i Index of the first backtick.
     * @param {Array<Object>} regions Regions found so far.
     * @returns {number} Index after it.
     */
    function readBackticks(text, i, regions) {
        var len = runLength(text, i);
        var found = closingRun(text, i, len);
        if (found < 0) {
            return i + len;
        }
        if (len !== 1) {
            // A code span of two or more backticks: text.
            return found + len;
        }
        regions.push({
            kind: 'am-inline',
            start: i,
            end: found + 1,
            innerStart: i + 1,
            innerEnd: found,
            source: text.slice(i + 1, found)
        });
        return found + 1;
    }

    /**
     * All formula regions, in document order.
     *
     * @param {string} text The answer text.
     * @returns {Array<Object>} Regions {kind, start, end, innerStart, innerEnd, source};
     *     kind is am-inline, am-line, tex-inline or tex-display; [start, end) includes the
     *     delimiters (for am-line it is the line's formula only).
     */
    function parse(text) {
        var regions = [];
        var i = 0;
        text = String(text || '');
        var n = text.length;
        while (i < n) {
            if (i === 0 || text.charAt(i - 1) === '\n') {
                var after = readLineStart(text, i, regions);
                if (after >= 0) {
                    i = after;
                    continue;
                }
            }
            var ch = text.charAt(i);
            if (ch === '\\') {
                i = readBackslash(text, i, regions);
            } else if (ch === '`') {
                i = readBackticks(text, i, regions);
            } else {
                i++;
            }
        }
        return regions;
    }

    /**
     * The region around a caret or selection, if any.
     *
     * @param {Array<Object>} regions From parse().
     * @param {number} from Selection start.
     * @param {number} to Selection end.
     * @returns {Object|null} Region containing the whole selection (delimiters included).
     */
    function regionAt(regions, from, to) {
        for (var i = 0; i < regions.length; i++) {
            var r = regions[i];
            if (from >= r.start && to <= r.end) {
                return r;
            }
        }
        return null;
    }

    /**
     * Does a selection overlap a region partly? Then a new formula must not go there.
     *
     * @param {Array<Object>} regions From parse().
     * @param {number} from Selection start.
     * @param {number} to Selection end.
     * @returns {boolean} True when the selection cuts into a region.
     */
    function cutsRegion(regions, from, to) {
        for (var i = 0; i < regions.length; i++) {
            var r = regions[i];
            var overlaps = from < r.end && to > r.start;
            var inside = from > r.start && to < r.end;
            var around = from <= r.start && to >= r.end;
            if ((overlaps && !around) || (inside && from === to)) {
                return true;
            }
        }
        return false;
    }

    /**
     * The text a new formula is inserted as, with what must surround it so it is a region.
     *
     * @param {string} kind am-inline or am-block.
     * @param {string} formula Formula text (AsciiMath) or LaTeX for tex-inline.
     * @param {string} before Character before the insertion point ('' at the start).
     * @param {string} after Character after the insertion point ('' at the end).
     * @returns {Object} {text, innerOffset, innerLength}.
     */
    function wrap(kind, formula, before, after) {
        var head;
        var tail;
        if (kind === 'am-block') {
            head = (before === '' || before === '\n' ? '' : '\n') + '`\n';
            tail = '\n`' + (after === '' || after === '\n' ? '' : '\n');
        } else if (kind === 'tex-inline') {
            head = '\\(';
            tail = '\\)';
        } else {
            head = '`';
            tail = '`';
        }
        return {text: head + formula + tail, innerOffset: head.length, innerLength: formula.length};
    }

    return {
        parse: parse,
        regionAt: regionAt,
        cutsRegion: cutsRegion,
        wrap: wrap
    };
});
