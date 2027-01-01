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
 * Formula regions in STACK free-text answers (#107, contract docs/FREETEXT-FORMULAS.md).
 *
 * STACK's free-text input stays what it is: a visible textarea whose text STACK stores, previews
 * ([[ascii]]), extracts from and grades. This adapter only adds a small bar above it. "Insert
 * formula" opens the formula editor and writes the result as one delimited region at the cursor;
 * "Edit formula" opens the region the cursor is in. Prose is never parsed for formulas and
 * never rewritten: only the one region the student edited is replaced, through the browser's own
 * text editing (so Undo/Redo of the textarea include it), with one input event. The formula
 * editor (MathQuill) exists only while a formula is open: typing prose never reaches it.
 *
 * Activation is positive: only a textarea STACK marks as free text (data-stack-input-type=
 * "freetext") in an enabled slot, editable, in a question - never a field by its name.
 *
 * Lifecycle: one RegionEditor per textarea (registry), one dispose path. A textarea that leaves
 * the document or becomes read-only/disabled loses its editor at once - an open formula is
 * cancelled without writing, the formatted editor hands back without writing - and a textarea
 * that becomes editable again gets a new one. Every write checks, right before it happens, that
 * the answer is still connected, editable and unchanged since the formula was opened.
 *
 * Where the slot asks for the formatted editor and Moodle's TinyMCE is available (#108), the
 * answer is edited in Moodle's text editor instead (freetext_tiny), with a switch back to the
 * plain textarea. The textarea is the answer in both modes.
 *
 * @module     local_stackmatheditor/freetext_fields
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'jquery',
    'local_stackmatheditor/freetext_regions',
    'local_stackmatheditor/freetext_tiny',
    'local_stackmatheditor/formula_dialog',
    'local_stackmatheditor/formula_contract',
    'local_stackmatheditor/toolbar',
    'local_stackmatheditor/a11y',
    'local_stackmatheditor/stack_bridge',
    'local_stackmatheditor/hold_dialog',
    'local_stackmatheditor/text_commit',
    'local_stackmatheditor/safe_mount',
    'local_stackmatheditor/input_methods'
], function(
    $, Regions, Tiny, FormulaDialog, Contract, toolbar, A11y, Bridge, HoldDialog, TextCommit, SafeMount, InputMethods
) {
    'use strict';

    /** @var {string} Marker of a textarea that has its bar. */
    var INIT_ATTR = 'data-sme-freetext';

    /** @var {Object} Strings delivered with the page. */
    var strings = {};

    /** @var {Array<RegionEditor>} The editors of this page. */
    var registry = [];

    /**
     * A language string, with {$a} filled in.
     *
     * @param {string} key String key.
     * @param {string} [a] Value for {$a}.
     * @returns {string} Text.
     */
    function str(key, a) {
        var text = strings[key] || key;
        return typeof a === 'undefined' ? text : text.split('{$a}').join(a);
    }

    /**
     * The question an answer belongs to, as the student reads it ("Question 2").
     *
     * @param {HTMLElement} ta The answer.
     * @returns {string} Text.
     */
    function questionLabel(ta) {
        var que = ta.closest ? ta.closest('.que') : null;
        var qno = que ? que.querySelector('.qno') : null;
        var number = qno ? String(qno.textContent || '').trim() : '';
        return number ? str('hold_dialog_question', number) : str('hold_dialog_question_unnamed');
    }

    /**
     * The dialog texts of a held action.
     *
     * @param {string} continueKey String key of the continue button.
     * @returns {Object} Texts.
     */
    function dialogTexts(continueKey) {
        return {title: str('hold_dialog_title'), intro: str('hold_dialog_intro'), saved: str('hold_dialog_saved'),
            nocopy: str('hold_dialog_nocopy'), back: str('hold_dialog_back'), 'continue': str(continueKey)};
    }

    /**
     * The held answers as the dialog lists them (text only).
     *
     * @param {Object[]} results Hold results of the editors ({describe}).
     * @returns {Object[]} Items.
     */
    function dialogItems(results) {
        return results.map(function(r) {
            var d = typeof r.describe === 'function' ? r.describe() : {};
            return {question: d.ta ? questionLabel(d.ta) : str('hold_dialog_question_unnamed'),
                reason: str('freetext_reason_' + (d.reason || 'notstorable')),
                saved: d.saved ? d.saved : str('hold_dialog_empty'), kept: !!d.kept};
        });
    }

    /** @var {boolean} Whether the bridge has this page's decider. */
    var deciderSet = false;

    /**
     * Give the bridge the decider for held submits (contract 4.3, V2): one dialog for all held
     * answers; only its "continue" resumes the action.
     */
    function setDecider() {
        if (deciderSet) {
            return;
        }
        deciderSet = true;
        Bridge.setDecider(function(results, resume, back) {
            HoldDialog.decide(dialogItems(results), dialogTexts('hold_dialog_continue')).then(function(go) {
                if (go) {
                    resume();
                } else {
                    back();
                }
                return go;
            }).catch(back);
        });
    }

    /**
     * The textareas this adapter may work on: STACK free-text inputs.
     *
     * @returns {string} Selector.
     */
    function selector() {
        return 'textarea[data-stack-input-type="freetext"]';
    }

    /**
     * Is the textarea read-only or disabled (review, teacher view)? Then it gets nothing.
     *
     * @param {HTMLTextAreaElement} ta Textarea.
     * @returns {boolean} True when locked.
     */
    function isLocked(ta) {
        return !!(ta.readOnly || ta.disabled || ta.hasAttribute('readonly') || ta.hasAttribute('disabled'));
    }

    /**
     * Is this a STACK input of a question on this page? Its name is q<usage>:<slot>_<input>.
     *
     * @param {HTMLTextAreaElement} ta Textarea.
     * @returns {boolean} True for a question input.
     */
    function isQuestionInput(ta) {
        return /^q\d+:\d+_[A-Za-z][A-Za-z0-9_]*$/.test(ta.getAttribute('name') || '');
    }

    /**
     * The editor of a textarea, if it has one.
     *
     * @param {HTMLTextAreaElement} ta Textarea.
     * @returns {RegionEditor|null}
     */
    function editorOf(ta) {
        for (var i = 0; i < registry.length; i++) {
            if (registry[i].ta === ta) {
                return registry[i];
            }
        }
        return null;
    }

    /**
     * The formula editor for one free-text textarea.
     *
     * @param {HTMLTextAreaElement} ta Textarea.
     * @param {Object} ctx Shared context of mathquill_init.
     */
    function RegionEditor(ta, ctx) {
        this.ta = ta;
        this.ctx = ctx;
        this.slot = String(ctx.extractSlot(ta.getAttribute('name') || '') || '');
        this.config = Contract.slotConfig(ctx, this.slot);
        this.session = null;
        this.mq = null;
        this.modes = null;
        this.gen = 1;
        this.disposed = false;
        this.ns = '.smeFt' + registry.length + '_' + Date.now().toString(36);
        try {
            this.build();
        } catch (e) {
            // No half bar above the answer (#154); the mount in attach() tells the student.
            this.dispose();
            throw e;
        }
        ta.setAttribute(INIT_ATTR, '1');
        registry.push(this);
    }

    /**
     * The chooser limit for this slot, as for the other inputs (formula_contract).
     *
     * @returns {number} Limit.
     */
    RegionEditor.prototype.maxDimension = function() {
        return Contract.maxDimension(this.ctx, this.slot);
    };

    /**
     * Build the bar and the (closed) editor panel above the textarea. The MathQuill field is
     * made when the first formula is opened.
     */
    RegionEditor.prototype.build = function() {
        var self = this;
        var id = (this.ta.id || 'sme-ft') + '-sme';

        this.$bar = $('<div>').addClass('sme-ft-bar').attr({role: 'toolbar', 'aria-controls': this.ta.id || null});
        this.$bar.attr('aria-label', str('freetext_toolbar'));
        this.$insert = this.button('freetext_insert', 'fa-plus', function() {
            self.open('am-inline');
        });
        this.$block = this.button('freetext_insert_block', 'fa-align-left', function() {
            self.open('am-block');
        });
        this.$edit = this.button('freetext_edit', 'fa-pencil', function() {
            self.open('edit');
        });
        this.$status = $('<span>').addClass('sme-ft-status').attr({role: 'status', 'aria-live': 'polite', id: id + '-status'});
        this.$bar.append(this.$insert, this.$block, this.$edit, this.$status);

        this.$panel = $('<div>').addClass('sme-ft-panel').attr({role: 'group', id: id + '-panel'}).prop('hidden', true);
        this.$panel.attr('aria-label', str('freetext_panel'));
        this.$tb = toolbar.build(function() {
            return self.mq;
        }, this.config, this.ctx.defs, this.maxDimension());
        this.$field = $('<span>').addClass('sme-ft-field');
        this.$notice = $('<div>').addClass('sme-ft-notice').attr({id: id + '-notice', role: 'alert'}).prop('hidden', true);
        this.$aslatex = $('<button>').attr('type', 'button').addClass('btn btn-sm btn-outline-secondary sme-ft-aslatex')
            .text(str('freetext_aslatex')).prop('hidden', true).on('click', function(e) {
                e.preventDefault();
                self.commit(true);
            });
        var $apply = $('<button>').attr('type', 'button').addClass('btn btn-sm btn-primary sme-ft-apply')
            .text(str('freetext_apply')).on('click', function(e) {
                e.preventDefault();
                self.commit(false);
            });
        var $cancel = $('<button>').attr('type', 'button').addClass('btn btn-sm btn-secondary sme-ft-cancel')
            .text(str('freetext_cancel')).on('click', function(e) {
                e.preventDefault();
                self.close(true);
            });
        var $actions = $('<div>').addClass('sme-ft-actions').append($apply, $cancel, this.$aslatex);
        this.$panel.append(this.$tb, this.$field, this.$notice, $actions);
        this.$panel.on('keydown', function(e) {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                self.close(true);
            }
        });

        this.ta.parentNode.insertBefore(this.$bar[0], this.ta);
        this.ta.parentNode.insertBefore(this.$panel[0], this.ta);

        $(this.ta).on('keyup' + this.ns + ' click' + this.ns + ' select' + this.ns + ' focus' + this.ns + ' input' + this.ns,
            function() {
                self.updateEdit();
            });
        this.updateEdit();
    };

    /**
     * The MathQuill field of the formula editor, made on first use.
     *
     * @returns {Object} MathQuill field.
     */
    RegionEditor.prototype.field = function() {
        var self = this;
        if (!this.mq) {
            this.mq = this.ctx.MQ.MathField(this.$field[0], Contract.fieldOptions(function() {
                self.commit(false);
            }));
            A11y.labelEditor(this.mq);
            TextCommit.attach(this.mq);
            toolbar.bindTypedStructures(this.mq, this.$tb);
        }
        return this.mq;
    };

    /**
     * A bar button with icon and visible text.
     *
     * @param {string} key String key of its text.
     * @param {string} icon Font Awesome class.
     * @param {Function} action Click action.
     * @returns {jQuery} Button.
     */
    RegionEditor.prototype.button = function(key, icon, action) {
        return $('<button>').attr('type', 'button').addClass('btn btn-sm btn-outline-secondary sme-ft-btn')
            .append($('<i>').addClass('fa ' + icon).attr('aria-hidden', 'true'), ' ', $('<span>').text(str(key)))
            .on('click', function(e) {
                e.preventDefault();
                action();
            });
    };

    /**
     * Show or hide the bar (the formatted editor replaces it while it is shown).
     *
     * @param {boolean} shown Shown.
     */
    RegionEditor.prototype.setShown = function(shown) {
        if (!shown && this.session) {
            this.close(true);
        }
        this.$bar.prop('hidden', !shown);
        if (!shown) {
            this.$panel.prop('hidden', true);
        }
    };

    /**
     * Enable "Edit formula" only where the cursor is in a formula.
     */
    RegionEditor.prototype.updateEdit = function() {
        if (this.session || this.disposed) {
            return;
        }
        var r = Regions.regionAt(Regions.parse(this.ta.value), this.ta.selectionStart, this.ta.selectionEnd);
        this.$edit.prop('disabled', !r).attr('aria-disabled', r ? 'false' : 'true');
    };

    /**
     * Say something in the bar (polite) and, for a problem, in the panel.
     *
     * @param {string} text Message.
     */
    RegionEditor.prototype.say = function(text) {
        this.$status.text(text);
    };

    /**
     * Can the answer be written now: still in the document and editable?
     *
     * @returns {boolean}
     */
    RegionEditor.prototype.writable = function() {
        return !this.disposed && this.ta.isConnected !== false && !isLocked(this.ta);
    };

    /**
     * Open the formula editor: for a new formula, or for the region at the cursor.
     *
     * @param {string} mode am-inline, am-block or edit.
     */
    RegionEditor.prototype.open = function(mode) {
        var ta = this.ta;
        var from = ta.selectionStart;
        var to = ta.selectionEnd;
        var regions = Regions.parse(ta.value);
        var session;

        if (this.session || !this.writable()) {
            return;
        }
        this.$notice.prop('hidden', true).text('');
        this.$aslatex.prop('hidden', true);
        var mq;
        try {
            mq = this.field();
        } catch (e) {
            // No formula editor here (#154): the answer is untouched and stays the plain text it is.
            this.mq = null;
            this.$field.empty();
            this.say(str('mount_failed'));
            this.ctx.dbg('Formula editor not available: ' + e.message);
            return;
        }
        if (mode === 'edit') {
            var r = Regions.regionAt(regions, from, to);
            if (!r) {
                this.say(str('freetext_notregion'));
                return;
            }
            var loaded = Contract.load(mq, r.kind, r.kind.indexOf('tex') === 0 ? r.source.trim() : r.source);
            if (!loaded.ok) {
                // Shown, not "fixed": the region stays exactly as written.
                this.say(str('freetext_cannotopen', loaded.detail || loaded.reason));
                return;
            }
            session = {mode: 'edit', kind: r.kind, from: r.start, to: r.end, source: r.source, loaded: loaded.loaded};
        } else {
            if (Regions.cutsRegion(regions, from, to)) {
                this.say(str('freetext_cutsregion'));
                return;
            }
            var selected = ta.value.slice(from, to);
            // A selection that is a formula of the subset is taken over; anything else is not.
            var pre = selected ? Contract.load(mq, 'am-inline', selected) : null;
            if (!pre || !pre.ok) {
                mq.latex('');
            }
            session = {mode: 'insert', kind: mode, from: from, to: to, source: '', loaded: null};
        }
        // The answer as it was when the formula was opened: nothing is written over a change.
        session.snapshot = ta.value;
        session.gen = this.gen;
        this.session = session;
        toolbar.opened(this.$tb);
        this.$panel.prop('hidden', false);
        this.$bar.find('button').prop('disabled', true);
        this.say('');
        mq.focus();
    };

    /**
     * Close the editor; back to the textarea, at the region.
     *
     * @param {boolean} cancelled True for Cancel/Escape (nothing changes).
     * @param {number} [caret] Caret position to set.
     */
    RegionEditor.prototype.close = function(cancelled, caret) {
        var s = this.session;
        if (!s) {
            return;
        }
        this.session = null;
        this.$panel.prop('hidden', true);
        this.$bar.find('button').prop('disabled', false);
        if (this.mq) {
            this.mq.latex('');
        }
        if (!this.writable()) {
            return;
        }
        this.ta.focus();
        if (cancelled) {
            this.ta.setSelectionRange(s.from, s.to);
        } else if (typeof caret === 'number') {
            this.ta.setSelectionRange(caret, caret);
        }
        this.updateEdit();
    };

    /**
     * Show why the formula cannot be written as it is.
     *
     * @param {string} text Message.
     * @param {boolean} offerLatex Offer "Insert as LaTeX".
     */
    RegionEditor.prototype.problem = function(text, offerLatex) {
        this.$notice.text(text).prop('hidden', false);
        this.$aslatex.prop('hidden', !offerLatex);
        if (this.mq) {
            this.mq.focus();
        }
    };

    /**
     * The text that replaces the session's range, or null when nothing is to be written.
     *
     * @param {Object} s Session.
     * @param {string} latex The formula editor's LaTeX.
     * @param {boolean} asLatex Write LaTeX (the student chose it).
     * @returns {string|null} Replacement, or null (the reason is shown, or there is nothing).
     */
    RegionEditor.prototype.replacementFor = function(s, latex, asLatex) {
        var ta = this.ta;
        var r = Contract.result(s, latex, asLatex, s.kind !== 'am-line');
        if (!r.ok) {
            this.problem(str('freetext_unsupported', r.detail), r.offerLatex);
            return null;
        }
        if (r.unchanged) {
            return s.original;
        }
        if (r.source === '') {
            if (s.mode === 'insert') {
                this.close(true);
                return null;
            }
            return '';
        }
        if (r.kind === 'tex-inline' || r.kind === 'tex-display') {
            return r.kind === 'tex-display' ? '\\[' + r.source + '\\]' : '\\(' + r.source + '\\)';
        }
        if (s.kind === 'am-line') {
            return r.source;
        }
        if (s.kind === 'am-inline' && s.mode === 'edit') {
            return '`' + r.source + '`';
        }
        return Regions.wrap(s.kind, r.source, ta.value.charAt(s.from - 1), ta.value.charAt(s.to)).text;
    };

    /**
     * Write the formula back: only the region, through the browser's text editing.
     *
     * @param {boolean} asLatex Write the formula as \( LaTeX \) (after the student chose it).
     */
    RegionEditor.prototype.commit = function(asLatex) {
        var s = this.session;
        var ta = this.ta;

        if (!s || !this.mq) {
            return;
        }
        if (s.gen !== this.gen || !this.writable()) {
            // Disposed, removed or locked meanwhile: nothing is written.
            this.close(true);
            return;
        }
        if (ta.value !== s.snapshot) {
            // Another script changed the answer meanwhile: never write over it.
            this.close(true);
            this.say(str('freetext_changed'));
            return;
        }
        var latex = this.mq.latex();
        if (s.mode === 'edit' && latex === s.loaded) {
            // Nothing changed: the region keeps its bytes, however it was spelt.
            this.close(false, s.to);
            return;
        }
        s.original = ta.value.slice(s.from, s.to);
        var replacement = this.replacementFor(s, latex, asLatex);
        if (replacement === null) {
            return;
        }
        if (s.mode === 'insert' && replacement === '') {
            this.close(true);
            return;
        }
        var next = ta.value.slice(0, s.from) + replacement + ta.value.slice(s.to);
        if (ta.maxLength > 0 && next.length > ta.maxLength) {
            // The answer's own limit holds for the formula editor as for typing.
            this.problem(str('freetext_toolong'), false);
            return;
        }
        this.replace(s.from, s.to, replacement);
        this.close(false, s.from + replacement.length);
        var said = 'freetext_inserted';
        if (replacement === '') {
            said = 'freetext_removed';
        } else if (s.mode === 'edit') {
            said = 'freetext_updated';
        }
        this.say(str(said));
    };

    /**
     * Replace [from, to) of the textarea by text, as typing would.
     *
     * The browser's insertText command keeps the change in the textarea's own undo history and
     * fires one native input event. Where it is not available the value is spliced and one input
     * event is dispatched instead - never both.
     *
     * @param {number} from Start.
     * @param {number} to End.
     * @param {string} text Replacement.
     */
    RegionEditor.prototype.replace = function(from, to, text) {
        var ta = this.ta;
        var expected = ta.value.slice(0, from) + text + ta.value.slice(to);
        var done = false;
        ta.focus();
        ta.setSelectionRange(from, to);
        try {
            if (typeof document.execCommand === 'function') {
                done = text === '' ? document.execCommand('delete', false) : document.execCommand('insertText', false, text);
            }
        } catch (e) {
            done = false;
        }
        if (!done || ta.value !== expected) {
            ta.value = expected;
            ta.dispatchEvent(new Event('input', {bubbles: true}));
        }
        ta.dispatchEvent(new Event('change', {bubbles: true}));
    };

    /**
     * Show an edit of the formatted editor that could not be applied (conflict), for copying.
     *
     * @param {string} text Markdown of the edit.
     */
    RegionEditor.prototype.showUnsaved = function(text) {
        if (this.$unsaved) {
            this.$unsaved.remove();
        }
        var $box = $('<textarea>').addClass('form-control sme-ft-unsaved-text').prop('readOnly', true)
            .attr({rows: 3, 'aria-label': str('freetext_unsaved')}).val(text);
        this.$unsaved = $('<div>').addClass('sme-ft-unsaved').append($('<div>').text(str('freetext_unsaved')), $box);
        this.ta.parentNode.insertBefore(this.$unsaved[0], this.ta.nextSibling);
    };

    /**
     * Remove this editor: cancel an open formula without writing, hand the formatted editor
     * back without writing, remove the bar, the panel and every listener of this editor.
     */
    RegionEditor.prototype.dispose = function() {
        if (this.disposed) {
            return;
        }
        this.gen++;
        if (this.session) {
            this.close(true);
        }
        this.disposed = true;
        if (this.modes) {
            this.modes.dispose();
            this.modes = null;
        }
        $(this.ta).off(this.ns);
        if (this.mq && typeof this.mq.revert === 'function') {
            try {
                this.mq.revert();
            } catch (e) {
                // Already gone with the panel.
            }
        }
        this.mq = null;
        [this.$bar, this.$panel, this.$unsaved].forEach(function($part) {
            if ($part) {
                $part.remove();
            }
        });
        this.ta.removeAttribute(INIT_ATTR);
        var self = this;
        registry = registry.filter(function(r) {
            return r !== self;
        });
    };

    /**
     * The editor a slot asks for: 'formatted' or 'text' (#108).
     *
     * @param {Object} ctx Shared context.
     * @param {string} slot Slot.
     * @returns {string} Mode.
     */
    function wantedMode(ctx, slot) {
        var perslot = ctx.slotFreetextEditor || {};
        if (slot && Object.prototype.hasOwnProperty.call(perslot, slot)) {
            return perslot[slot];
        }
        return ctx.freetextEditor || 'text';
    }

    /**
     * The switch between the formatted editor and the plain textarea of one answer (#108).
     *
     * @param {RegionEditor} region The textarea's formula bar.
     * @param {Object} ctx Shared context (ctx.freetextTiny: the editor options from the server).
     */
    function ModeSwitch(region, ctx) {
        var self = this;
        var id = (region.ta.id || 'sme-ft') + '-sme';
        this.region = region;
        this.ctx = ctx;
        this.fe = null;
        this.starting = null;
        // Token of the edit that held the last switch to plain text (#108).
        this.asking = false;

        this.$toFormatted = region.button('freetext_mode_formatted', 'fa-font', function() {
            self.formatted(false);
        }).addClass('sme-ft-mode');
        region.$bar.append(this.$toFormatted);

        this.$fbar = $('<div>').addClass('sme-ft-bar sme-ft-fbar')
            .attr({role: 'toolbar', 'aria-label': str('freetext_formatted_toolbar')}).prop('hidden', true);
        this.$toText = region.button('freetext_mode_text', 'fa-code', function() {
            self.text();
        }).addClass('sme-ft-mode');
        this.$fstatus = $('<span>').addClass('sme-ft-status').attr({role: 'status', 'aria-live': 'polite', id: id + '-fstatus'});
        this.$fbar.append(this.$toText, this.$fstatus);
        region.$panel[0].parentNode.insertBefore(this.$fbar[0], region.$panel[0].nextSibling);
    }

    /**
     * Switch to the formatted editor, if the answer allows it.
     *
     * @param {boolean} auto Started by the page, not by the student (no focus change).
     * @returns {Promise<string>} The editor's start result.
     */
    ModeSwitch.prototype.formatted = function(auto) {
        var self = this;
        var region = this.region;
        if (this.fe || this.starting || region.session || !region.writable()) {
            return Promise.resolve('busy');
        }
        this.$toFormatted.prop('disabled', true);
        var fe = new Tiny.FormattedEditor(region.ta, this.ctx.freetextTiny, {
            slot: region.slot,
            onStop: function(reason, info) {
                self.fellBack(fe, reason, info);
            },
            onNotice: function(key) {
                self.$fstatus.text(key ? str(key) : '');
            },
            onUnsaved: function(md) {
                region.showUnsaved(md);
            }
        });
        this.starting = fe;
        return fe.start().then(function(result) {
            if (self.starting !== fe) {
                // Disposed or switched meanwhile: this editor is not ours any more.
                fe.dispose();
                return 'stale';
            }
            self.starting = null;
            self.$toFormatted.prop('disabled', false);
            if (result !== 'ok') {
                if (['stale', 'locked', 'busy'].indexOf(result) < 0) {
                    region.say(str('freetext_kept_' + result));
                }
                return result;
            }
            self.fe = fe;
            region.setShown(false);
            self.$fbar.prop('hidden', false);
            // A notice of the start itself (an unwritten edit put back, #108) stays.
            self.$fstatus.text(fe.notice ? str(fe.notice) : '');
            if (!auto) {
                fe.focus();
            }
            return result;
        });
    };

    /**
     * Back to the plain textarea, on request (pending edits are written first).
     */
    ModeSwitch.prototype.text = function() {
        if (!this.fe || this.asking) {
            return;
        }
        var self = this;
        var fe = this.fe;
        var result = fe.release(false);
        if (result.held) {
            // An edit that cannot be written (#108, contract 4.3): the student decides, in the
            // same dialog as for a submit. Back keeps the editor; continue switches, and the edit
            // is shown below the answer for copying. Pressing the switch again is no decision.
            var hold = fe.hold();
            this.$fstatus.text(str('freetext_switch_held_' + result.held.reason));
            this.asking = true;
            HoldDialog.decide(dialogItems(hold ? [hold] : []), dialogTexts('hold_dialog_switch')).then(function(go) {
                self.asking = false;
                if (go && self.fe === fe) {
                    self.finishText(fe, fe.release(true));
                } else if (self.fe === fe) {
                    fe.focus();
                }
                return go;
            }).catch(function() {
                self.asking = false;
            });
            return;
        }
        this.finishText(fe, result);
    };

    /**
     * Back to the plain textarea once the editor handed the answer back.
     *
     * @param {Object} fe The formatted editor.
     * @param {Object} result Its release() result.
     */
    ModeSwitch.prototype.finishText = function(fe, result) {
        if (this.fe !== fe) {
            // The commit handed back by itself (locked, removed, conflict): fellBack() did it.
            return;
        }
        this.fe = null;
        this.$fbar.prop('hidden', true);
        this.region.setShown(true);
        this.region.say('');
        if (result.unsaved) {
            this.region.showUnsaved(result.unsaved);
        }
        if (this.region.writable()) {
            this.region.ta.focus();
        }
    };

    /**
     * The editor handed the answer back by itself.
     *
     * @param {FormattedEditor} fe The editor.
     * @param {string} reason Reason.
     * @param {Object} info Details.
     */
    ModeSwitch.prototype.fellBack = function(fe, reason, info) {
        if (this.fe !== fe) {
            return;
        }
        this.fe = null;
        this.$fbar.prop('hidden', true);
        if (reason === 'locked' || reason === 'detached') {
            // The answer is gone or locked: the whole editor goes (the observer may not have run yet).
            // An edit that could not be written stays visible next to a locked answer.
            var ta = this.region.ta;
            this.region.dispose();
            if (info && info.unsaved) {
                showKept(ta, info.unsaved);
            }
            return;
        }
        this.region.setShown(true);
        this.region.say(str('freetext_kept_' + reason));
        if (reason === 'conflict' && info && info.unsaved) {
            this.region.showUnsaved(info.unsaved);
        }
    };

    /**
     * Remove the switch; the formatted editor hands back without writing.
     */
    ModeSwitch.prototype.dispose = function() {
        var fe = this.fe || this.starting;
        var ta = this.region.ta;
        this.fe = null;
        this.starting = null;
        var unsaved = fe ? fe.dispose() : '';
        this.$fbar.remove();
        if (unsaved) {
            // Disposed with an edit it could not write (the answer was locked): shown, not dropped.
            showKept(ta, unsaved);
        }
    };

    /**
     * Show an edit that could not be written next to an answer whose editor is gone (#108).
     *
     * @param {HTMLTextAreaElement} ta The answer.
     * @param {string} text Markdown of the edit.
     */
    function showKept(ta, text) {
        if (!text || ta.isConnected === false || !ta.parentNode) {
            return;
        }
        Array.prototype.slice.call(ta.parentNode.children).forEach(function(el) {
            if (el.classList.contains('sme-ft-unsaved-kept')) {
                el.parentNode.removeChild(el);
            }
        });
        var $box = $('<textarea>').addClass('form-control sme-ft-unsaved-text').prop('readOnly', true)
            .attr({rows: 3, 'aria-label': str('freetext_unsaved')}).val(text);
        var $kept = $('<div>').addClass('sme-ft-unsaved sme-ft-unsaved-kept')
            .append($('<div>').text(str('freetext_unsaved')), $box);
        ta.parentNode.insertBefore($kept[0], ta.nextSibling);
    }

    /**
     * Remove the editors of textareas that left the document or were locked.
     */
    function sweep() {
        registry.slice().forEach(function(region) {
            if (region.ta.isConnected === false || isLocked(region.ta)) {
                region.dispose();
            }
        });
    }

    /**
     * Give every free-text input of an enabled slot its bar (idempotent).
     *
     * @param {Object} ctx Shared context.
     */
    function attach(ctx) {
        sweep();
        $(selector()).each(function() {
            var ta = this;
            if (isLocked(ta) && isQuestionInput(ta)) {
                // Read-only (review, finished attempt): no kept edit is shown there, it is dropped.
                Tiny.forgetKept(ta);
            }
            if (editorOf(ta) || SafeMount.gaveUp(ta, INIT_ATTR) || isLocked(ta) || !isQuestionInput(ta)) {
                return;
            }
            var slot = ctx.extractSlot(ta.getAttribute('name') || '');
            var known = ctx.slotEnabled && Object.prototype.hasOwnProperty.call(ctx.slotEnabled, slot);
            if (known ? !ctx.slotEnabled[slot] : ctx.defaultEnabled === false) {
                return;
            }
            // Formulas in free text are written with the toolbar (1.5). Where it is not allowed, or could
            // not be loaded, the answer stays a plain text field.
            if (InputMethods.allowed(ctx, slot, 'freetext').indexOf(InputMethods.SOFTKEYBOARD) === -1
                    || !InputMethods.get(InputMethods.SOFTKEYBOARD)) {
                return;
            }
            // The answer stays shown in any case; what fails is only the bar above it (#154).
            SafeMount.mount(ta, ctx, function(mount) {
                var region = new RegionEditor(ta, ctx);
                mount.undo(region.dispose.bind(region));
                if (ctx.freetextTiny && wantedMode(ctx, String(slot || '')) === 'formatted') {
                    region.modes = new ModeSwitch(region, ctx);
                    region.modes.formatted(true);
                }
            }, INIT_ATTR);
        });
    }

    /** @var {MutationObserver|null} The page's observer (one per page). */
    var observer = null;

    /**
     * Questions rendered later (StackMathGame, CAPQuiz, ...) get their bar; removed or locked
     * answers lose it.
     *
     * @param {Object} ctx Shared context.
     */
    function observe(ctx) {
        var pending = null;
        if (observer || typeof window.MutationObserver !== 'function' || !document.body) {
            return;
        }
        var relevant = function(m) {
            if (m.type === 'attributes') {
                return m.target.matches && m.target.matches(selector());
            }
            return (m.addedNodes && m.addedNodes.length) || (m.removedNodes && m.removedNodes.length);
        };
        observer = new window.MutationObserver(function(mutations) {
            if (!mutations.some(relevant)) {
                return;
            }
            // A lock or a removal takes effect at once: nothing may write into it meanwhile.
            sweep();
            if (pending) {
                return;
            }
            pending = window.setTimeout(function() {
                pending = null;
                attach(ctx);
            }, 50);
        });
        observer.observe(document.body, {childList: true, subtree: true, attributes: true,
            attributeFilter: ['readonly', 'disabled']});
    }

    return {
        init: function(ctx) {
            strings = (ctx.defs && ctx.defs.strings) || {};
            A11y.useStrings(strings);
            // The formula editor as a dialog, for the text editor's formula objects (#108).
            FormulaDialog.register(ctx);
            setDecider();
            attach(ctx);
            observe(ctx);
        },
        attach: attach,
        sweep: sweep,
        editorOf: editorOf,
        RegionEditor: RegionEditor,
        ModeSwitch: ModeSwitch,
        wantedMode: wantedMode
    };
});
