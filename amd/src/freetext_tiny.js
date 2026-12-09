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
 * Formatted editing of a STACK free-text answer in Moodle's text editor (#108).
 *
 * STACK renders its free-text input as a plain textarea and has no hook for a text editor
 * (docs/FREETEXT-FORMULAS.md, "Integration"). So SME hosts Moodle's own TinyMCE itself, on a
 * projection:
 *
 *  - STACK's textarea stays the answer. It keeps its name, its value and its place in the form;
 *    it is only hidden while the formatted editor is shown, and only once the editor is ready.
 *  - A second textarea without a name - never submitted - receives the HTML projection of the
 *    Markdown answer (markdown_codec) and becomes the TinyMCE instance, set up through Moodle's
 *    editor_tiny/editor::setupForTarget() with the options the server builds
 *    (output\freetext_tiny): a restricted toolbar, a content filter and this plugin's AMD module
 *    local_stackmatheditor/tiny_plugin.
 *
 * Ownership (one writer, no stale write):
 *
 *  - lastSynced is the answer as the editor last read or wrote it. A write happens only when the
 *    student changed the editor (dirty) and the answer is still lastSynced. An answer changed by
 *    someone else - with or without an event - is never overwritten: without an edit of the
 *    student it is shown; with one, the answer wins, the formatted editor hands over to the
 *    plain textarea, and the student's unsaved edit is shown to them (conflict), never dropped
 *    silently.
 *  - Before every write the Markdown is checked to project back to what the editor shows
 *    (markdown_codec.storable): content the format cannot hold is not written, and the student
 *    is told. The answer's maxlength is respected.
 *  - Writes are synchronous, one input event each, and one change event after a run of edits.
 *    The page's submit controls flush through stack_bridge before STACK's Check, Moodle's
 *    navigation and autosave read the form.
 *  - Every asynchronous step checks a generation token: an editor that was stopped, whose answer
 *    was removed or locked meanwhile, never shows up and never writes.
 *
 * @module     local_stackmatheditor/freetext_tiny
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'jquery',
    'local_stackmatheditor/markdown_codec',
    'local_stackmatheditor/stack_bridge'
], function($, Markdown, Bridge) {
    'use strict';

    /** @var {string} Suffix of the projection's id. */
    var SUFFIX = '-sme-tiny';

    /** @var {number} Counter for unique event namespaces. */
    var seq = 0;

    /**
     * Line breaks as a textarea's value has them.
     *
     * @param {string} s Text.
     * @returns {string} Text with LF line breaks.
     */
    function lf(s) {
        return String(s || '').replace(/\r\n?/g, '\n');
    }

    /**
     * Is the textarea read-only or disabled?
     *
     * @param {HTMLTextAreaElement} ta Textarea.
     * @returns {boolean}
     */
    function isLocked(ta) {
        return !!(ta.readOnly || ta.disabled || ta.hasAttribute('readonly') || ta.hasAttribute('disabled'));
    }

    /**
     * The formatted editor of one free-text textarea.
     *
     * @param {HTMLTextAreaElement} ta STACK's textarea (the answer).
     * @param {Object} options Options for editor_tiny/editor::setupForTarget().
     * @param {Object} hooks {slot, onStop(reason, info), onNotice(key)}: onStop is called when the
     *     editor gives the answer back to the textarea by itself; onNotice for a message ('' clears).
     */
    function FormattedEditor(ta, options, hooks) {
        this.ta = ta;
        this.options = options;
        this.hooks = hooks || {};
        this.editor = null;
        this.proj = null;
        this.label = null;
        this.state = 'idle';
        this.gen = 0;
        this.lastSynced = null;
        this.dirty = false;
        this.changed = false;
        this.writing = false;
        this.applying = false;
        this.notice = '';
        this.hidTa = false;
        this.handlers = null;
        this.form = null;
        this.ns = '.smeFreetext' + (++seq);
        this.unregister = null;
    }

    /**
     * Can this answer be shown in the editor without changing a character?
     *
     * @param {string} value Answer.
     * @returns {boolean} True when lossless.
     */
    FormattedEditor.lossless = function(value) {
        return Markdown.lossless(lf(value));
    };

    /**
     * Is the answer still there and editable?
     *
     * @returns {boolean}
     */
    FormattedEditor.prototype.usable = function() {
        return this.ta.isConnected !== false && !isLocked(this.ta);
    };

    /**
     * Is the editor of this generation still the current one?
     *
     * @param {number} gen Generation.
     * @returns {boolean}
     */
    FormattedEditor.prototype.current = function(gen) {
        return gen === this.gen && this.state === 'starting';
    };

    /**
     * Start the editor.
     *
     * @param {Function} [loader] Loads editor_tiny/editor (for tests); require() by default.
     * @returns {Promise<string>} 'ok', or why it did not start: 'lossy' (the answer has content
     *     the editor cannot hold), 'changed' (TinyMCE would change it), 'locked' (read-only,
     *     disabled or removed), 'stale' (stopped meanwhile), 'busy', 'failed'. Never rejects.
     */
    FormattedEditor.prototype.start = function(loader) {
        var self = this;
        var ta = this.ta;

        if (this.state !== 'idle') {
            return Promise.resolve('busy');
        }
        if (!this.usable()) {
            return Promise.resolve('locked');
        }
        var snapshot = lf(ta.value);
        if (!FormattedEditor.lossless(snapshot)) {
            return Promise.resolve('lossy');
        }
        var gen = ++this.gen;
        this.state = 'starting';

        this.proj = document.createElement('textarea');
        this.proj.id = (ta.id || ('sme-ft-' + Date.now())) + SUFFIX;
        this.proj.className = 'sme-ft-tiny';
        this.proj.rows = Math.max(ta.rows || 0, 6);
        this.proj.cols = ta.cols || 50;
        // Not shown before the editor is ready - never two visible inputs for one answer. Off the
        // screen, not display:none: TinyMCE gives its editor the display of its target.
        this.proj.style.position = 'absolute';
        this.proj.style.left = '-10000px';
        this.proj.setAttribute('aria-hidden', 'true');
        this.proj.tabIndex = -1;
        this.width = ta.offsetWidth;
        this.proj.setAttribute('data-sme-slot', String(this.hooks.slot || ''));
        this.proj.value = Markdown.toHtml(snapshot);
        this.label = this.makeLabel();
        ta.parentNode.insertBefore(this.proj, ta.nextSibling);
        if (this.label) {
            ta.parentNode.insertBefore(this.label, this.proj);
        }

        var load = loader || function() {
            return new Promise(function(resolve, reject) {
                // A fixed AMD module id: Moodle's TinyMCE loader (#122).
                // nosemgrep: detect-non-literal-require
                require(['editor_tiny/editor'], resolve, reject);
            });
        };

        return Promise.resolve().then(load).then(function(Editor) {
            if (!self.current(gen)) {
                return null;
            }
            return Editor.setupForTarget(self.proj, self.options);
        }).then(function(editor) {
            if (!self.current(gen)) {
                // Stopped while TinyMCE loaded: this editor never shows up.
                self.removeEditor(editor);
                return 'stale';
            }
            self.editor = editor;
            return self.ready(gen, snapshot);
        }).catch(function() {
            if (self.current(gen)) {
                self.teardown();
                self.state = 'idle';
            }
            return 'failed';
        });
    };

    /**
     * Second half of start(): check the loaded editor and hand the answer to it.
     *
     * @param {number} gen Generation.
     * @param {string} snapshot The answer when start() began.
     * @returns {string} Start result.
     */
    FormattedEditor.prototype.ready = function(gen, snapshot) {
        var editor = this.editor;
        var ta = this.ta;
        var fail = function(self, result) {
            self.teardown();
            self.state = 'idle';
            return result;
        };
        if (!this.usable()) {
            return fail(this, 'locked');
        }
        var now = lf(ta.value);
        if (now !== snapshot) {
            // The answer changed while TinyMCE loaded: show the answer as it is now.
            if (!FormattedEditor.lossless(now)) {
                return fail(this, 'lossy');
            }
            this.applying = true;
            editor.setContent(Markdown.toHtml(now));
            editor.undoManager.clear();
            this.applying = false;
        }
        // TinyMCE has its own ideas about HTML. The projection is used only when it loaded
        // without a change: opening an answer never rewrites it.
        if (Markdown.toMarkdown(editor.getBody()) !== now) {
            return fail(this, 'changed');
        }
        this.lastSynced = now;
        this.dirty = false;
        this.cleanEditor();
        this.bind();
        this.state = 'ready';
        // The editor takes the answer's place at the answer's width (STACK lays the answer
        // out next to its preview; without a width the editor would shrink to its toolbar).
        var box = editor.getContainer && editor.getContainer();
        if (box && this.width) {
            box.style.width = this.width + 'px';
            box.style.maxWidth = '100%';
        }
        // Only now, after a complete setup, is the plain textarea hidden.
        ta.hidden = true;
        this.hidTa = true;
        ta.setAttribute('data-sme-freetext-mode', 'formatted');
        return gen === this.gen ? 'ok' : 'stale';
    };

    /**
     * Remove an editor that is not (or no longer) this one's.
     *
     * @param {Object} editor TinyMCE editor or null.
     */
    FormattedEditor.prototype.removeEditor = function(editor) {
        if (editor && !editor.removed) {
            try {
                editor.remove();
            } catch (e) {
                // Already gone.
            }
        }
    };

    /**
     * A label for the projection, so that the editor has the field's name.
     *
     * @returns {HTMLLabelElement|null} Label, or null when the textarea has none.
     */
    FormattedEditor.prototype.makeLabel = function() {
        var text = '';
        var ta = this.ta;
        if (ta.id) {
            var own = document.querySelector('label[for="' + (window.CSS && CSS.escape ? CSS.escape(ta.id) : ta.id) + '"]');
            text = own ? own.textContent.trim() : '';
        }
        text = text || ta.getAttribute('aria-label') || ta.getAttribute('title') || '';
        if (!text) {
            return null;
        }
        var label = document.createElement('label');
        label.className = 'sr-only visually-hidden';
        label.setAttribute('for', this.proj.id);
        label.textContent = text;
        return label;
    };

    /**
     * Wire the editor to the answer.
     */
    FormattedEditor.prototype.bind = function() {
        var self = this;
        var editor = this.editor;
        var edited = function() {
            if (self.applying) {
                return;
            }
            self.dirty = true;
            self.commit();
        };
        var settle = function() {
            self.commit();
            self.settle();
        };
        var focus = function() {
            // An answer changed without an event meanwhile is shown before the student types.
            self.reconcileIfChanged();
        };
        var external = function() {
            self.external();
        };

        // Edits of the student. NodeChange and SetContent are no edits: they never set dirty.
        editor.on('input keyup paste cut Undo Redo ExecCommand change', edited);
        editor.on('blur', settle);
        editor.on('focus', focus);
        this.ta.addEventListener('input', external);
        this.ta.addEventListener('change', external);
        // The page's submit controls (Check, navigation, finish) flush before the form is read.
        this.unregister = Bridge.register(function() {
            settle();
        }, this.ta);
        // A submit triggered through jQuery does not raise the native event the bridge listens
        // to: listen there, too, with a namespace of this editor only.
        this.form = this.ta.form || null;
        if (this.form) {
            $(this.form).on('submit' + this.ns, settle);
        }
        this.handlers = {edited: edited, settle: settle, focus: focus, external: external};
    };

    /**
     * Write the student's edit to the answer, if there is one and it can be written.
     *
     * @returns {string} 'written', 'none' (nothing to write), 'idle' (not ready), 'locked',
     *     'detached', 'external' (the answer changed: reconciled), 'unstorable', 'toolong'.
     */
    FormattedEditor.prototype.commit = function() {
        if (this.state !== 'ready' || !this.editor) {
            return 'idle';
        }
        if (this.ta.isConnected === false) {
            this.stop('detached');
            return 'detached';
        }
        if (isLocked(this.ta)) {
            // STACK (or the page) locked the answer: no write, the native field is shown again.
            this.stop('locked');
            return 'locked';
        }
        var nativeValue = lf(this.ta.value);
        if (nativeValue !== this.lastSynced) {
            this.reconcile(nativeValue);
            return 'external';
        }
        var proposed = Markdown.toMarkdown(this.editor.getBody());
        if (proposed === this.lastSynced) {
            this.dirty = false;
            this.cleanEditor();
            this.setNotice('');
            return 'none';
        }
        if (!this.dirty && !this.editorDirty()) {
            // Content that differs without an edit of the student (NodeChange, SetContent) is
            // no edit: nothing is written.
            return 'none';
        }
        if (!Markdown.storable(this.editor.getBody(), proposed)) {
            this.setNotice('freetext_notstorable');
            return 'unstorable';
        }
        if (this.ta.maxLength > 0 && proposed.length > this.ta.maxLength) {
            this.setNotice('freetext_toolong');
            return 'toolong';
        }
        this.writing = true;
        try {
            this.ta.value = proposed;
            this.ta.dispatchEvent(new Event('input', {bubbles: true}));
        } finally {
            this.writing = false;
        }
        this.lastSynced = proposed;
        this.dirty = false;
        this.cleanEditor();
        this.changed = true;
        this.setNotice('');
        return 'written';
    };

    /**
     * Has TinyMCE seen an edit (an undo level) that has not been written yet?
     *
     * TinyMCE's own dirty state covers an edit whose events did not reach this editor (yet);
     * it is reset whenever the answer and the editor are in step.
     *
     * @returns {boolean}
     */
    FormattedEditor.prototype.editorDirty = function() {
        return !!(this.editor && typeof this.editor.isDirty === 'function' && this.editor.isDirty());
    };

    /**
     * The answer and the editor are in step: TinyMCE's dirty state is reset.
     */
    FormattedEditor.prototype.cleanEditor = function() {
        if (this.editor && typeof this.editor.setDirty === 'function') {
            this.editor.setDirty(false);
        }
    };

    /**
     * Show or clear a notice.
     *
     * @param {string} key String key, '' to clear.
     */
    FormattedEditor.prototype.setNotice = function(key) {
        if (this.notice === key) {
            return;
        }
        this.notice = key;
        if (typeof this.hooks.onNotice === 'function') {
            this.hooks.onNotice(key);
        }
    };

    /**
     * One change event after a run of edits (leaving the editor, submitting).
     */
    FormattedEditor.prototype.settle = function() {
        if (!this.changed || this.state !== 'ready') {
            return;
        }
        this.changed = false;
        this.writing = true;
        try {
            this.ta.dispatchEvent(new Event('change', {bubbles: true}));
        } finally {
            this.writing = false;
        }
    };

    /**
     * The answer is no longer what the editor last synchronised: show it, or hand over.
     *
     * @param {string} nativeValue The answer now.
     */
    FormattedEditor.prototype.reconcile = function(nativeValue) {
        var proposed = Markdown.toMarkdown(this.editor.getBody());
        if ((this.dirty || this.editorDirty()) && proposed !== this.lastSynced) {
            // Both changed: the answer wins, the student's edit is shown to them, not dropped.
            this.stop('conflict', {unsaved: proposed});
            return;
        }
        this.refresh(nativeValue);
    };

    /**
     * Reconcile when the answer changed without an event (checked on focus and before writing).
     */
    FormattedEditor.prototype.reconcileIfChanged = function() {
        if (this.state === 'ready' && !this.writing && lf(this.ta.value) !== this.lastSynced) {
            this.reconcile(lf(this.ta.value));
        }
    };

    /**
     * Show the answer as it is now.
     *
     * @param {string} value Answer.
     */
    FormattedEditor.prototype.refresh = function(value) {
        if (!FormattedEditor.lossless(value)) {
            this.stop('external');
            return;
        }
        this.applying = true;
        try {
            this.editor.setContent(Markdown.toHtml(value));
            this.editor.undoManager.clear();
        } finally {
            this.applying = false;
        }
        if (Markdown.toMarkdown(this.editor.getBody()) !== value) {
            this.stop('external');
            return;
        }
        this.lastSynced = value;
        this.dirty = false;
        this.cleanEditor();
    };

    /**
     * Someone else changed the answer (an event on the textarea).
     */
    FormattedEditor.prototype.external = function() {
        if (this.writing || this.state !== 'ready') {
            return;
        }
        var value = lf(this.ta.value);
        if (value === this.lastSynced) {
            return;
        }
        this.reconcile(value);
    };

    /**
     * Remove the editor, the projection and every listener of this editor; the textarea is the
     * answer again. Other editors and forms are untouched.
     */
    FormattedEditor.prototype.teardown = function() {
        var h = this.handlers;
        if (h) {
            this.ta.removeEventListener('input', h.external);
            this.ta.removeEventListener('change', h.external);
            this.handlers = null;
        }
        if (this.form) {
            $(this.form).off('submit' + this.ns);
            this.form = null;
        }
        if (this.unregister) {
            this.unregister();
            this.unregister = null;
        }
        if (this.editor) {
            this.removeEditor(this.editor);
            this.editor = null;
        }
        if (this.proj && this.proj.parentNode) {
            this.proj.parentNode.removeChild(this.proj);
        }
        if (this.label && this.label.parentNode) {
            this.label.parentNode.removeChild(this.label);
        }
        this.proj = null;
        this.label = null;
        if (this.hidTa) {
            this.ta.hidden = false;
            this.hidTa = false;
        }
        this.ta.removeAttribute('data-sme-freetext-mode');
    };

    /**
     * Stop: write what is pending (when asked by the caller), then hand the answer back.
     *
     * @param {string} [reason] Why, for the caller (absent when the caller asked).
     * @param {Object} [info] Details for the caller (conflict: {unsaved}).
     */
    FormattedEditor.prototype.stop = function(reason, info) {
        if (this.state === 'stopped') {
            return;
        }
        if (this.state === 'ready' && !reason) {
            this.commit();
            this.settle();
        }
        this.gen++;
        this.state = 'stopped';
        this.teardown();
        if (reason && typeof this.hooks.onStop === 'function') {
            this.hooks.onStop(reason, info || {});
        }
    };

    /**
     * Give the answer back without writing anything (the answer was locked, removed or the
     * caller is disposed).
     */
    FormattedEditor.prototype.dispose = function() {
        if (this.state === 'stopped') {
            return;
        }
        this.gen++;
        this.state = 'stopped';
        this.teardown();
    };

    /**
     * Focus the editor.
     */
    FormattedEditor.prototype.focus = function() {
        if (this.editor && this.state === 'ready') {
            this.editor.focus();
        }
    };

    return {
        FormattedEditor: FormattedEditor,
        SUFFIX: SUFFIX
    };
});
