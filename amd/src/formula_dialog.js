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
 * The formula editor as a dialog: the reusable SME API for other editors (#108).
 *
 * The formatted free-text editor (tiny_commands) calls open() to create or edit one formula
 * object. The dialog is a Moodle modal with the SME toolbar and a MathQuill field; it returns the
 * formula's source in the object's own syntax (AsciiMath of the documented subset, or LaTeX), or
 * null when cancelled. It never touches the caller's document: the caller replaces its object.
 * Loading and saving follow formula_contract, exactly as the formula bar of the plain textarea.
 *
 * One dialog at a time: while one is open, open() rejects with the reason "busy".
 *
 * The MathQuill interface, the definitions and the slot configuration come from the page's SME
 * runtime (registered by freetext_fields): where SME is not running, open() rejects, and the
 * caller offers nothing.
 *
 * @module     local_stackmatheditor/formula_dialog
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'jquery',
    'core/modal_save_cancel',
    'core/modal_events',
    'local_stackmatheditor/formula_contract',
    'local_stackmatheditor/toolbar',
    'local_stackmatheditor/a11y',
    'local_stackmatheditor/text_commit'
], function($, ModalSaveCancel, ModalEvents, Contract, toolbar, A11y, TextCommit) {
    'use strict';

    /** @var {Object|null} The SME runtime context of this page. */
    var runtime = null;

    /** @var {boolean} A dialog is open. */
    var busy = false;

    /**
     * A language string of the page, with {$a}.
     *
     * @param {string} key Key.
     * @param {string} [a] Value.
     * @returns {string} Text.
     */
    function str(key, a) {
        var strings = (runtime && runtime.defs && runtime.defs.strings) || {};
        var text = strings[key] || key;
        return typeof a === 'undefined' ? text : text.split('{$a}').join(a);
    }

    /**
     * Register the page's SME runtime (mathquill_init's context).
     *
     * @param {Object} ctx Context.
     */
    function register(ctx) {
        runtime = ctx;
    }

    /**
     * Is the formula editor available on this page?
     *
     * @returns {boolean} True when SME runs here.
     */
    function available() {
        return !!(runtime && runtime.MQ);
    }

    /**
     * Is a dialog open?
     *
     * @returns {boolean}
     */
    function isOpen() {
        return busy;
    }

    /**
     * Open the formula editor for one formula.
     *
     * @param {Object} spec {kind: am-inline|am-block|tex-inline|tex-display, source, slot}.
     * @returns {Promise<Object|null>} {kind, source} or null when cancelled; rejects with
     *     {reason, detail} when the dialog cannot open or the source cannot be opened unchanged.
     */
    function open(spec) {
        var kind = spec.kind || 'am-inline';
        var source = spec.source || '';
        var slot = String(spec.slot || '');

        if (!available()) {
            return Promise.reject({reason: 'unavailable', detail: ''});
        }
        var pre = Contract.precheck(kind, source);
        if (!pre.ok) {
            return Promise.reject({reason: pre.reason, detail: pre.detail});
        }
        if (busy) {
            return Promise.reject({reason: 'busy', detail: ''});
        }
        busy = true;

        var $body = $('<div>').addClass('sme-formula-dialog');
        var $tbHost = $('<div>');
        var $field = $('<span>').addClass('sme-ft-field');
        var $notice = $('<div>').addClass('sme-ft-notice').attr('role', 'alert').prop('hidden', true);
        var $aslatex = $('<button>').attr('type', 'button').addClass('btn btn-sm btn-outline-secondary')
            .text(str('freetext_aslatex')).prop('hidden', true);
        $body.append($tbHost, $field, $notice, $aslatex);

        return ModalSaveCancel.create({
            title: str('freetext_panel'),
            body: $body,
            show: false,
            removeOnClose: true
        }).then(function(modal) {
            return new Promise(function(resolve, reject) {
                var mq = null;
                var settled = false;
                var opened = null;

                /**
                 * Finish once: resolve with a value, or reject with a reason.
                 *
                 * @param {Object|null} value Result.
                 * @param {Object} [error] Rejection.
                 */
                function settle(value, error) {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    busy = false;
                    if (error) {
                        reject(error);
                    } else {
                        resolve(value);
                    }
                }

                /**
                 * Finish with the formula; keep the dialog open with the reason when the formula
                 * cannot be written in its syntax.
                 *
                 * @param {boolean} asLatex Write LaTeX of the same display kind.
                 * @returns {boolean} True when finished.
                 */
                function save(asLatex) {
                    if (!opened) {
                        return false;
                    }
                    var r = Contract.result({kind: kind, source: source, loaded: opened.loaded}, mq.latex(), asLatex, true);
                    if (!r.ok) {
                        $notice.text(str('freetext_unsupported', r.detail)).prop('hidden', false);
                        $aslatex.prop('hidden', !r.offerLatex);
                        return false;
                    }
                    settle(r.unchanged ? {kind: kind, source: source} : {kind: r.kind, source: r.source});
                    return true;
                }

                modal.getRoot().on(ModalEvents.shown, function() {
                    mq = runtime.MQ.MathField($field[0], Contract.fieldOptions(function() {
                        if (save(false)) {
                            modal.hide();
                        }
                    }));
                    A11y.labelEditor(mq);
                    TextCommit.attach(mq);
                    var $tb = toolbar.build(function() {
                        return mq;
                    }, Contract.slotConfig(runtime, slot), runtime.defs, Contract.maxDimension(runtime, slot));
                    $tbHost[0].appendChild($tb[0]);
                    toolbar.bindTypedStructures(mq, $tb);
                    toolbar.typeset($tb);
                    var loaded = Contract.load(mq, kind, source);
                    if (!loaded.ok) {
                        settle(null, {reason: loaded.reason, detail: loaded.detail});
                        modal.hide();
                        return;
                    }
                    opened = loaded;
                    mq.focus();
                });
                modal.getRoot().on(ModalEvents.save, function(e) {
                    if (!save(false)) {
                        e.preventDefault();
                    }
                });
                $aslatex.on('click', function() {
                    if (save(true)) {
                        modal.hide();
                    }
                });
                modal.getRoot().on(ModalEvents.hidden, function() {
                    settle(null);
                });
                modal.show();
            });
        }, function(error) {
            busy = false;
            var failure = new Error('failed');
            failure.reason = 'failed';
            failure.detail = String((error && error.message) || error || '');
            throw failure;
        });
    }

    return {
        register: register,
        available: available,
        isOpen: isOpen,
        open: open
    };
});
