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
 * Commands of the TinyMCE component: formula objects in the editor of a STACK free-text answer.
 *
 * "Formula" and "Formula block" insert a formula object at the cursor; activating an existing
 * object (the same buttons while it is selected, a double click, or Enter on it) opens it. The
 * formula editor itself is the StackMathEditor's (local_stackmatheditor/formula_dialog): this
 * module never touches MathQuill, and the dialog never touches the editor's document - the object
 * is replaced here, in one undo step. Typing prose never opens anything.
 *
 * The dialog is asynchronous, so its result is applied only to the document it was opened for:
 * the same editor (not removed meanwhile), the same content, and - for an existing object - the
 * same object, found again by its identity. Anything else discards the result with a notice; a
 * removed object is never inserted anew. One dialog per page at a time.
 *
 * @module     local_stackmatheditor/tiny_commands
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {getStrings} from 'core/str';
import Markdown from 'local_stackmatheditor/markdown_codec';
import FormulaDialog from 'local_stackmatheditor/formula_dialog';
import {
    component,
    formulaButton,
    blockButton,
    formulaIcon,
    blockIcon,
    formulaClass,
} from 'local_stackmatheditor/tiny_common';
import {isFreetext} from 'local_stackmatheditor/tiny_options';

const ICONS = {
    [formulaIcon]: '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">'
        + '<path d="M2 13h3.6l2.6 6.2L13 4h9v2h-7.6l-5.2 16h-1.3L4.3 15H2z"/></svg>',
    [blockIcon]: '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">'
        + '<path d="M2 3h20v2H2zM2 19h20v2H2zM5 12h2.4l1.7 4 3.1-9.5H19V8h-5.6l-3.6 10.5h-1L6.4 13.4H5z"/></svg>',
};

/**
 * The formula object at a node, or null.
 *
 * @param {TinyMCE} editor Editor.
 * @param {Node} [node] Node; the selection by default.
 * @returns {Element|null}
 */
export const formulaAt = (editor, node) => {
    const start = node || editor.selection.getNode();
    const found = start ? editor.dom.getParent(start, '.' + formulaClass, editor.getBody()) : null;
    return found && found !== editor.getBody() ? found : null;
};

/**
 * The formula object with this identity, when there is exactly one.
 *
 * @param {TinyMCE} editor Editor.
 * @param {string} id Identity.
 * @returns {Element|null}
 */
export const formulaById = (editor, id) => {
    const all = Array.prototype.filter.call(editor.getBody().querySelectorAll('.' + formulaClass),
        (el) => el.getAttribute('data-sme-id') === id);
    return all.length === 1 ? all[0] : null;
};

/**
 * A formula object element, as markdown_codec.formulaHtml() writes it.
 *
 * @param {TinyMCE} editor Editor.
 * @param {string} kind Kind.
 * @param {string} source Source.
 * @param {string} id Identity.
 * @returns {Element}
 */
const formulaElement = (editor, kind, source, id) => {
    const block = kind === 'am-block' || kind === 'tex-display';
    const el = editor.getDoc().createElement(block ? 'div' : 'span');
    el.className = formulaClass;
    el.setAttribute('contenteditable', 'false');
    el.setAttribute('data-sme-id', id);
    el.setAttribute('data-sme-kind', kind);
    el.setAttribute('data-sme-source', source);
    el.textContent = source;
    return el;
};

/**
 * Replace a formula object (one undo step), keeping its identity.
 *
 * @param {TinyMCE} editor Editor.
 * @param {Element} existing Object.
 * @param {Object} result {kind, source}.
 */
const replaceFormula = (editor, existing, result) => {
    editor.undoManager.transact(() => {
        if (result.source === '') {
            editor.dom.remove(existing);
            return;
        }
        // Built from the DOM API, not from HTML: the source is text and stays text.
        const replacement = formulaElement(editor, result.kind, result.source, existing.getAttribute('data-sme-id'));
        existing.parentNode.replaceChild(replacement, existing);
        editor.selection.select(replacement);
    });
};

/** Counter for the identities of new formula objects. */
let inserted = 0;

/**
 * Put the caret right after a new formula object, as after typed text.
 *
 * TinyMCE leaves an inserted non-editable object selected; typing would then replace it (or be
 * lost) and the next formula button would open that object instead of a new one. After a display
 * formula the caret goes to the start of the next paragraph, an empty one if there is none.
 *
 * @param {TinyMCE} editor Editor.
 * @param {Element|null} node The new object.
 */
const caretAfter = (editor, node) => {
    if (!node || !node.parentNode) {
        return;
    }
    const rng = editor.dom.createRng();
    if (node.tagName.toLowerCase() === 'div') {
        let next = node.nextSibling;
        while (next && next.nodeType === 1 && next.getAttribute('data-mce-bogus')) {
            next = next.nextSibling;
        }
        if (!next || next.nodeType !== 1 || next.tagName.toLowerCase() !== 'p') {
            const p = editor.dom.create('p', {}, '<br data-mce-bogus="1">');
            node.parentNode.insertBefore(p, node.nextSibling);
            next = p;
        }
        rng.setStart(next, 0);
    } else {
        rng.setStartAfter(node);
    }
    rng.collapse(true);
    editor.selection.setRng(rng);
};

/**
 * Is the editor still there to receive a result?
 *
 * @param {TinyMCE} editor Editor.
 * @returns {boolean}
 */
const alive = (editor) => !editor.removed && !!editor.getBody() && editor.getElement().isConnected;

/**
 * The content of the editor, as the answer would read (for "unchanged meanwhile").
 *
 * @param {TinyMCE} editor Editor.
 * @returns {string}
 */
const contentOf = (editor) => Markdown.toMarkdown(editor.getBody());

/**
 * Show a notice in the editor.
 *
 * @param {TinyMCE} editor Editor.
 * @param {string} text Text.
 */
const notify = (editor, text) => {
    editor.notificationManager.open({text: text, type: 'warning', timeout: 8000});
};

/**
 * Apply a dialog result to the document it was opened for.
 *
 * @param {TinyMCE} editor Editor.
 * @param {Object} opened {id, content, bookmark} as captured when the dialog opened.
 * @param {Object} result {kind, source}.
 * @param {Object} strings Language strings.
 */
const apply = (editor, opened, result, strings) => {
    if (contentOf(editor) !== opened.content) {
        // The answer changed while the dialog was open (another script, an external change):
        // the result belongs to a document that no longer exists.
        notify(editor, strings.changed);
        return;
    }
    if (opened.id !== null) {
        const target = formulaById(editor, opened.id);
        if (!target) {
            notify(editor, strings.changed);
            return;
        }
        replaceFormula(editor, target, result);
    } else if (result.source !== '') {
        if (opened.bookmark) {
            editor.selection.moveToBookmark(opened.bookmark);
        }
        const id = 'sme-n' + Date.now().toString(36) + '-' + (++inserted);
        editor.undoManager.transact(() => {
            editor.insertContent(Markdown.formulaHtml(result.kind, result.source, id));
            // Not formulaById(): TinyMCE keeps a copy of a selected object in its off-screen
            // selection container, with the same identity.
            caretAfter(editor, Array.prototype.filter.call(editor.getBody().querySelectorAll('.' + formulaClass),
                (el) => el.getAttribute('data-sme-id') === id && !el.closest('[data-mce-bogus]'))[0] || null);
        });
    }
    editor.nodeChanged();
};

/**
 * Open the formula editor for a new object or an existing one.
 *
 * @param {TinyMCE} editor Editor.
 * @param {string} kind am-inline or am-block for a new object.
 * @param {Object} strings Language strings.
 * @returns {Promise}
 */
export const openFormula = (editor, kind, strings) => {
    const existing = formulaAt(editor);
    const slot = editor.getElement().getAttribute('data-sme-slot') || '';
    if (editor.mode && editor.mode.isReadOnly && editor.mode.isReadOnly()) {
        return Promise.resolve();
    }
    const opened = {id: null, bookmark: null, content: ''};
    let spec;
    if (existing) {
        opened.id = existing.getAttribute('data-sme-id') || '';
        spec = {
            kind: existing.getAttribute('data-sme-kind'),
            source: existing.getAttribute('data-sme-source') || '',
            slot: slot,
        };
    } else {
        // A new object goes after the selection; the selected prose stays.
        editor.selection.collapse(false);
        opened.bookmark = editor.selection.getBookmark(2, true);
        spec = {kind: kind, source: '', slot: slot};
    }
    // After the bookmark: a bookmark of type 2 is no marker in the document.
    opened.content = contentOf(editor);

    return FormulaDialog.open(spec).then((result) => {
        if (!alive(editor)) {
            // The editor went away meanwhile (mode switch, question replaced): nothing to do.
            return;
        }
        editor.focus();
        if (!result) {
            if (opened.bookmark) {
                editor.selection.moveToBookmark(opened.bookmark);
            }
            return;
        }
        apply(editor, opened, result, strings);
        return;
    }).catch((error) => {
        if (!alive(editor)) {
            return;
        }
        editor.focus();
        const reason = error && error.reason;
        if (reason === 'busy') {
            return;
        }
        const text = reason === 'unavailable'
            ? strings.unavailable
            : strings.cannotopen.split('{$a}').join((error && (error.detail || error.reason)) || '');
        notify(editor, text);
    });
};

/**
 * Register the buttons, menu items and the activation of existing objects.
 *
 * @returns {Promise<Function>} Setup function for an editor.
 */
export const getSetup = async() => {
    const [formulaText, blockText, cannotopen, unavailable, changed] = await getStrings([
        {key: 'tiny_formula', component},
        {key: 'tiny_formulablock', component},
        {key: 'tiny_cannotopen', component},
        {key: 'tiny_unavailable', component},
        {key: 'tiny_changed', component},
    ]);
    const strings = {cannotopen, unavailable, changed};

    return (editor) => {
        if (!isFreetext(editor)) {
            return;
        }
        Object.entries(ICONS).forEach(([name, svg]) => editor.ui.registry.addIcon(name, svg));

        const toggle = (name, icon, text, kind) => {
            editor.ui.registry.addToggleButton(name, {
                icon: icon,
                text: text,
                tooltip: text,
                onAction: () => openFormula(editor, kind, strings),
                onSetup: (api) => {
                    const update = () => {
                        const f = formulaAt(editor);
                        api.setActive(!!f && (f.tagName.toLowerCase() === 'div') === (kind === 'am-block'));
                    };
                    editor.on('NodeChange', update);
                    return () => editor.off('NodeChange', update);
                },
            });
            editor.ui.registry.addMenuItem(name, {
                icon: icon,
                text: text,
                onAction: () => openFormula(editor, kind, strings),
            });
        };
        toggle(formulaButton, formulaIcon, formulaText, 'am-inline');
        toggle(blockButton, blockIcon, blockText, 'am-block');

        // An existing object opens on a double click or Enter; prose never does.
        editor.on('dblclick', (e) => {
            // The target, or the object TinyMCE selected on the first click (a non-editable
            // object is selected as a whole; some versions report the body as the target).
            const formula = formulaAt(editor, e.target) || formulaAt(editor);
            if (formula) {
                e.preventDefault();
                editor.selection.select(formula);
                openFormula(editor, 'am-inline', strings);
            }
        });
        editor.on('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && formulaAt(editor)) {
                e.preventDefault();
                openFormula(editor, 'am-inline', strings);
            }
        });
    };
};
