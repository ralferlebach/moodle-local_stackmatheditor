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
 * The informed decision about answers that could not be saved (#107/#108, contract 4.3, V2).
 *
 * A Check, Next, Finish or mode switch that a student starts while one or more free-text answers
 * hold an edit that could not be written opens this dialog once. It lists every such answer -
 * which question, why, and which value would be sent instead - as text. "Back to editing" is
 * the default; only "Continue with the last saved answers" continues, exactly once. Pressing the
 * button again is no decision.
 *
 * The dialog is Moodle's own save/cancel modal (focus kept inside, Escape = back). Where it
 * cannot be created, the browser's confirm() asks the same question in plain text, so the
 * student is never locked in.
 *
 * @module     local_stackmatheditor/hold_dialog
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['jquery', 'core/modal_save_cancel', 'core/modal_events'], function($, ModalSaveCancel, ModalEvents) {
    'use strict';

    /** @var {?Object} The dialog open now: one at a time. */
    var open = null;

    /**
     * The list of answers, as DOM nodes with text only.
     *
     * @param {Object[]} items [{question, reason, saved, kept}] (plain text).
     * @param {Object} texts {intro, saved, nocopy}.
     * @returns {jQuery} Body content.
     */
    function body(items, texts) {
        var $list = $('<ul>').addClass('sme-hold-list');
        items.forEach(function(item) {
            var $li = $('<li>').addClass('sme-hold-item');
            // Elements and a text node, built with text(): no string reaches append (#122).
            // nosemgrep: jquery-insecure-method
            $li.append($('<strong>').text(item.question), document.createTextNode(': ' + item.reason));
            $li.append($('<div>').addClass('sme-hold-saved').text(texts.saved),
                $('<pre>').addClass('sme-hold-saved-value').text(item.saved));
            if (!item.kept) {
                $li.append($('<div>').addClass('sme-hold-nocopy').text(texts.nocopy));
            }
            $list.append($li);
        });
        // Elements built with text(): no string reaches append (#122).
        // nosemgrep: jquery-insecure-method
        return $('<div>').append($('<p>').text(texts.intro), $list);
    }

    /**
     * The same question as plain text, for confirm().
     *
     * @param {Object[]} items Answers.
     * @param {Object} texts Texts.
     * @returns {string} Message.
     */
    function plain(items, texts) {
        return [texts.title, '', texts.intro].concat(items.map(function(item) {
            return '- ' + item.question + ': ' + item.reason + '\n  ' + texts.saved + ' ' + item.saved
                + (item.kept ? '' : '\n  ' + texts.nocopy);
        }), ['', texts.continue + '?']).join('\n');
    }

    /**
     * Ask whether to continue with the last saved answers.
     *
     * @param {Object[]} items [{question, reason, saved, kept}] (plain text).
     * @param {Object} texts {title, intro, saved, nocopy, back, continue}.
     * @returns {Promise<boolean>} True only for an explicit "continue".
     */
    function decide(items, texts) {
        if (open) {
            // A second request while one is open (a double click) is no decision.
            return Promise.resolve(false);
        }
        var Modal = ModalSaveCancel && ModalSaveCancel.default ? ModalSaveCancel.default : ModalSaveCancel;
        open = {};
        return new Promise(function(resolve) {
            var decided = false;
            var finish = function(answer) {
                if (!decided) {
                    decided = true;
                    open = null;
                    resolve(answer);
                }
            };
            var fallback = function() {
                // eslint-disable-next-line no-alert
                finish(window.confirm(plain(items, texts)));
            };
            if (!Modal || typeof Modal.create !== 'function') {
                fallback();
                return;
            }
            Modal.create({
                title: texts.title,
                body: '',
                buttons: {save: texts.continue, cancel: texts.back},
                removeOnClose: true
            }).then(function(modal) {
                modal.getBody().empty().append(body(items, texts));
                var root = modal.getRoot();
                root.addClass('sme-hold-dialog');
                root.on(ModalEvents.save, function() {
                    finish(true);
                });
                root.on(ModalEvents.cancel, function() {
                    finish(false);
                });
                root.on(ModalEvents.hidden, function() {
                    finish(false);
                });
                root.on(ModalEvents.shown, function() {
                    // The safe choice has the focus.
                    modal.getFooter().find('[data-action="cancel"]').trigger('focus');
                });
                modal.show();
                return modal;
            }).catch(fallback);
        });
    }

    return {decide: decide, _body: body, _plain: plain};
});
