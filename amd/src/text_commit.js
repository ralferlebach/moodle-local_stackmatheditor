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
 * Text that reaches a formula field as one input of several characters (#107 F-107-Q, #106).
 *
 * MathQuill reads what an input left in its hidden textarea on its next tick, and inserts it only
 * when it is exactly one character (saneKeyboardEvents typedText(): `text.length === 1`). Anything
 * longer it selects instead, and the next character replaces it - the text is gone. That happens
 *
 * - when a second input arrives before that tick: commits of an input method or a soft keyboard
 *   on a busy page (seen right after "Redo question": "x", "^", "2" became "2");
 * - when one input carries several characters: a word a soft keyboard commits at once, a
 *   character outside the Basic Multilingual Plane (two UTF-16 units, e.g. U+1D465).
 *
 * Here such an input is inserted character by character, in order, through MathQuill's own
 * typing path, and the textarea is left empty, so MathQuill's tick finds nothing to insert twice.
 * Single characters, compositions (MathQuill's compositionend does the same for them), pastes and
 * deletions stay MathQuill's: nothing is delayed, blocked or filtered.
 *
 * @module     local_stackmatheditor/text_commit
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /**
     * Insert every character of an input that MathQuill would not.
     *
     * Registered in the capture phase on the field's element, so it runs before MathQuill's own
     * input handler on the textarea.
     *
     * @param {Object} field MathQuill field.
     * @param {HTMLTextAreaElement} textarea Its hidden textarea.
     * @param {InputEvent} e Input event.
     */
    function onInput(field, textarea, e) {
        if (e.target !== textarea || e.isComposing || e.inputType !== 'insertText') {
            return;
        }
        if (textarea.selectionStart !== textarea.selectionEnd) {
            return;
        }
        var text = textarea.value;
        if (text.length < 2) {
            return;
        }
        textarea.value = '';
        Array.from(text).forEach(function(character) {
            field.__controller.typedText(character);
        });
    }

    /**
     * Watch a formula field's textarea.
     *
     * @param {Object} field MathQuill field.
     */
    function attach(field) {
        var root = field && typeof field.el === 'function' ? field.el() : null;
        var textarea = root ? root.querySelector('textarea') : null;
        if (!textarea || !field.__controller || textarea.dataset.smeTextCommit) {
            return;
        }
        textarea.dataset.smeTextCommit = '1';
        root.addEventListener('input', function(e) {
            onInput(field, textarea, e);
        }, true);
    }

    return /** @alias module:local_stackmatheditor/text_commit */ {
        attach: attach
    };
});
