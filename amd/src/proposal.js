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
 * A formula an input method proposes (1.5; for handwriting and photo in 1.6).
 *
 * An input method that recognises a whole formula does not write it. It calls host.propose(latex, sure);
 * the student sees the formula, can change it, and decides. Only then it goes into the answer, as one step
 * of the history. Nothing is sent anywhere.
 *
 * @module     local_stackmatheditor/proposal
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /** Counter for the ids. */
    var count = 0;

    /**
     * A language string of the editor; "[[key]]" is what Moodle shows for a missing one.
     *
     * @param {Object} strings Strings.
     * @param {string} key Identifier.
     * @returns {string} Text.
     */
    function text(strings, key) {
        return (strings && strings[key]) || '[[' + key + ']]';
    }

    /**
     * A button.
     *
     * @param {string} label Text.
     * @param {string} classes Classes.
     * @param {Function} action Called on a click.
     * @returns {HTMLElement}
     */
    function button(label, classes, action) {
        var element = document.createElement('button');
        element.type = 'button';
        element.className = 'btn btn-sm ' + classes;
        element.textContent = label;
        element.addEventListener('click', function(event) {
            event.preventDefault();
            action();
        });
        return element;
    }

    /**
     * Show a proposed formula in the editor and ask.
     *
     * @param {Object} spec Proposal.
     * @param {Object} spec.MQ MathQuill interface.
     * @param {HTMLElement} spec.place Element of the editor it is shown in.
     * @param {string} spec.latex Formula as LaTeX.
     * @param {boolean} spec.sure The method is certain; otherwise the student is asked to look closely.
     * @param {Object} spec.strings Language strings.
     * @param {Function} spec.name Gives the field its accessible name (a11y.js).
     * @param {Function} spec.accept Gets the LaTeX the student confirmed.
     * @param {Function} spec.close Called when the panel is gone, whatever was decided.
     * @returns {{element: HTMLElement, close: Function}} The panel.
     */
    function show(spec) {
        var panel = document.createElement('div');
        var title = document.createElement('div');
        var place = document.createElement('span');
        var note = document.createElement('div');
        var row = document.createElement('div');
        var field;

        /**
         * Remove the panel.
         */
        function close() {
            if (panel.parentNode) {
                panel.parentNode.removeChild(panel);
                spec.close();
            }
        }

        count++;
        panel.className = 'sme-proposal';
        panel.setAttribute('role', 'group');
        title.className = 'sme-proposal-title';
        title.id = 'sme-proposal-' + count;
        title.textContent = text(spec.strings, 'proposal_title');
        panel.setAttribute('aria-labelledby', title.id);
        place.className = 'sme-ft-field sme-proposal-field';
        note.className = 'sme-proposal-note';
        note.setAttribute('role', 'status');
        row.className = 'sme-proposal-actions';
        [title, place, note, row].forEach(function(part) {
            panel.appendChild(part);
        });
        spec.place.appendChild(panel);
        field = spec.MQ.MathField(place, {spaceBehavesLikeTab: false, autoOperatorNamesOnlyWholeWord: true});
        spec.name(field);
        field.latex(String(spec.latex || ''));
        note.textContent = spec.sure ? '' : text(spec.strings, 'proposal_unsure');
        row.appendChild(button(text(spec.strings, 'proposal_apply'), 'btn-primary sme-proposal-apply', function() {
            var latex = field.latex();
            if (!latex.trim()) {
                note.textContent = text(spec.strings, 'proposal_empty');
                return;
            }
            close();
            spec.accept(latex);
        }));
        row.appendChild(button(text(spec.strings, 'proposal_discard'), 'btn-secondary sme-proposal-discard', close));
        panel.addEventListener('keydown', function(event) {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close();
            }
        });
        field.focus();
        return {element: panel, close: close};
    }

    return /** @alias module:local_stackmatheditor/proposal */ {
        show: show
    };
});
