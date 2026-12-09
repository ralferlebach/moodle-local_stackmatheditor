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
 * The formula contract both free-text modes share (#107, #108; docs/FREETEXT-FORMULAS.md).
 *
 * One formula is edited the same way whether it sits in the plain textarea (freetext_fields) or
 * is a formula object in the formatted editor (formula_dialog):
 *
 *  - load(): the formula editor opens a formula only when it shows exactly that formula. An
 *    AsciiMath region must be in the documented subset and survive the round trip; a LaTeX
 *    region must come back from MathQuill unchanged. Otherwise the formula is not opened and
 *    stays as written.
 *  - result(): what the formula editor's state is written as. An unchanged formula keeps its
 *    bytes, however it was spelt. AsciiMath that cannot hold the formula is refused with the
 *    reason, and LaTeX of the same display kind is offered where the place allows it - never a
 *    silent conversion.
 *  - maxDimension(): the slot's own chooser limit, the same in both modes.
 *
 * @module     local_stackmatheditor/formula_contract
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['local_stackmatheditor/asciimath_codec'], function(Codec) {
    'use strict';

    /** @var {string[]} The kinds of formula there are. */
    var KINDS = ['am-inline', 'am-block', 'am-line', 'tex-inline', 'tex-display'];

    /**
     * Is this a kind of formula the contract knows?
     *
     * @param {string} kind Kind.
     * @returns {boolean}
     */
    function isKind(kind) {
        return KINDS.indexOf(kind) >= 0;
    }

    /**
     * Is the kind AsciiMath?
     *
     * @param {string} kind Kind.
     * @returns {boolean}
     */
    function isAscii(kind) {
        return kind.indexOf('am-') === 0;
    }

    /**
     * LaTeX without what is only spelling: blanks, braces around one character.
     *
     * @param {string} latex LaTeX.
     * @returns {string}
     */
    function bare(latex) {
        return String(latex || '').replace(/\s+/g, '').replace(/([\^_])\{([^{}\\])\}/g, '$1$2');
    }

    /**
     * Can a source of this kind be opened at all (before any editor exists)?
     *
     * AsciiMath is checked completely here; LaTeX only by load(), which needs MathQuill.
     *
     * @param {string} kind Kind.
     * @param {string} source Source.
     * @returns {Object} {ok: true} or {ok: false, reason, detail}.
     */
    function precheck(kind, source) {
        if (!isKind(kind)) {
            return {ok: false, reason: 'kind', detail: String(kind)};
        }
        if (source === '' || !isAscii(kind)) {
            return {ok: true};
        }
        var o = Codec.openable(source);
        return o.ok ? {ok: true} : {ok: false, reason: o.reason, detail: o.detail};
    }

    /**
     * Put a formula into the formula editor, if the editor can show exactly that formula.
     *
     * @param {Object} mq MathQuill field.
     * @param {string} kind Kind of the formula.
     * @param {string} source Source between the delimiters ('' for a new formula).
     * @returns {Object} {ok: true, loaded} (the editor's LaTeX as loaded) or {ok: false, reason, detail}.
     */
    function load(mq, kind, source) {
        var latex = '';
        if (!isKind(kind)) {
            return {ok: false, reason: 'kind', detail: String(kind)};
        }
        if (source !== '') {
            if (isAscii(kind)) {
                var o = Codec.openable(source);
                if (!o.ok) {
                    return {ok: false, reason: o.reason, detail: o.detail};
                }
                latex = o.latex;
            } else {
                latex = source.trim();
            }
        }
        mq.latex(latex);
        if (!isAscii(kind) && bare(mq.latex()) !== bare(latex)) {
            mq.latex('');
            return {ok: false, reason: 'latex', detail: 'LaTeX'};
        }
        return {ok: true, loaded: mq.latex()};
    }

    /**
     * What the formula editor's state is to be written as.
     *
     * @param {Object} spec {kind, source, loaded}: the formula as opened (source '' for a new one).
     * @param {string} latex The formula editor's LaTeX now.
     * @param {boolean} asLatex The student chose to write LaTeX.
     * @param {boolean} latexAllowed The place can hold LaTeX (not inside an AsciiMath line).
     * @returns {Object} {ok: true, unchanged: true} | {ok: true, kind, source} ('' removes) |
     *     {ok: false, reason, detail, offerLatex}.
     */
    function result(spec, latex, asLatex, latexAllowed) {
        if (spec.source !== '' && latex === spec.loaded) {
            return {ok: true, unchanged: true};
        }
        if (!isAscii(spec.kind) || asLatex) {
            if (!latexAllowed && isAscii(spec.kind)) {
                return {ok: false, reason: 'latex-not-here', detail: '', offerLatex: false};
            }
            var display = spec.kind === 'tex-display' || spec.kind === 'am-block';
            return {ok: true, kind: display ? 'tex-display' : 'tex-inline', source: bare(latex) === '' ? '' : latex};
        }
        var conv = Codec.texToAscii(latex);
        if (!conv.ok) {
            return {ok: false, reason: conv.reason, detail: conv.detail || conv.reason, offerLatex: latexAllowed};
        }
        return {ok: true, kind: spec.kind, source: conv.text};
    }

    /**
     * The chooser limit of a slot (matrix/vector size), as for the other inputs.
     *
     * @param {Object} ctx SME runtime context.
     * @param {string} slot Slot.
     * @returns {number} Limit.
     */
    function maxDimension(ctx, slot) {
        var perslot = (ctx && ctx.slotMaxDimension) || {};
        if (slot && Object.prototype.hasOwnProperty.call(perslot, slot)) {
            return perslot[slot];
        }
        return (ctx && ctx.maxDimension) || 0;
    }

    /**
     * The toolbar configuration of a slot.
     *
     * @param {Object} ctx SME runtime context.
     * @param {string} slot Slot.
     * @returns {Object} Configuration.
     */
    function slotConfig(ctx, slot) {
        return (ctx.slotConfigs && ctx.slotConfigs[slot]) || ctx.instanceDefaults || {};
    }

    /**
     * Options of the MathQuill field of the formula editor (both modes).
     *
     * @param {Function} onEnter Enter in the field.
     * @returns {Object} Options.
     */
    function fieldOptions(onEnter) {
        return {
            spaceBehavesLikeTab: false,
            disableAutoSubstitutionInSubscripts: true,
            autoOperatorNamesOnlyWholeWord: true,
            handlers: {
                enter: onEnter
            }
        };
    }

    return {
        KINDS: KINDS,
        isKind: isKind,
        isAscii: isAscii,
        precheck: precheck,
        bare: bare,
        load: load,
        result: result,
        maxDimension: maxDimension,
        slotConfig: slotConfig,
        fieldOptions: fieldOptions
    };
});
