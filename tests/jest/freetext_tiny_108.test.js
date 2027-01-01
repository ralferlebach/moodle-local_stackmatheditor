/**
 * @jest-environment ./jsdom_environment.js
 */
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
 * #108: lifecycle of the formatted editor on a STACK free-text answer, the mode switch, and the
 * formula dialog.
 *
 * The TinyMCE instance is a stand-in with the API surface freetext_tiny uses (getBody, on,
 * setContent, undoManager, remove, focus); the real editor runs in the Playwright suite
 * (tests/playwright/freetext_tiny.spec.js). What is checked here:
 *  - STACK's textarea stays the answer: the projection has no name; one writer; one input event
 *    per change, none without a change; one change event per run of edits.
 *  - Opening never rewrites: lossy answers and projections TinyMCE would change keep the textarea,
 *    and nothing is written.
 *  - External changes are shown, or hand the answer back; submit flushes first.
 *  - The mode switch: slot mode, adapter absent, fallback messages, switching back and forth.
 *  - The dialog: new, edit unchanged (keeps its spelling), outside the subset (stays open, LaTeX
 *    on request), cancel, unavailable, not openable.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const $ = require('jquery');
const {loadAmd} = require('./amd_loader');
// A Moodle page has a session: the kept copy of an unwritten edit belongs to it (#108, 4.3 V5).
window.M = {cfg: {wwwroot: 'http://sme.test', sesskey: 'sess1'}};

const Markdown = loadAmd('markdown_codec');

/**
 * A stand-in for editor_tiny/editor.
 *
 * @param {Object} [opt] {mangle(body): change what "TinyMCE" loads, fail: reject}.
 * @returns {Object} Module.
 */
function fakeTiny(opt = {}) {
    const mod = {
        editors: [],
        setupForTarget: (target, options) => {
            if (opt.fail) {
                return Promise.reject(new Error('no editor'));
            }
            const body = document.createElement('div');
            body.innerHTML = target.value;
            if (opt.mangle) {
                opt.mangle(body);
            }
            const handlers = {};
            const ed = {
                target: target,
                options: options,
                removed: false,
                getBody: () => body,
                on: (names, fn) => names.split(' ').forEach((n) => {
                    (handlers[n.toLowerCase()] = handlers[n.toLowerCase()] || []).push(fn);
                }),
                fire: (n) => (handlers[n.toLowerCase()] || []).forEach((f) => f()),
                setContent: (html) => {
                    body.innerHTML = html;
                    ed.fire('SetContent');
                },
                undoManager: {clear: () => undefined},
                dirty: false,
                isDirty: () => ed.dirty,
                setDirty: (v) => {
                    ed.dirty = v;
                },
                remove: () => {
                    ed.removed = true;
                },
                focus: () => undefined
            };
            mod.editors.push(ed);
            return Promise.resolve(ed);
        }
    };
    return mod;
}

/**
 * Count events of a type on an element.
 *
 * @param {Element} el Element.
 * @param {string} type Event type.
 * @returns {Object} {n}.
 */
function counter(el, type) {
    const c = {n: 0};
    el.addEventListener(type, () => {
        c.n += 1;
    });
    return c;
}

const OPTIONS = {plugins: {'local_stackmatheditor/tiny_plugin': {config: {freetext: true}}}};

describe('freetext_tiny: the formatted editor on the answer', () => {
    let Tiny;

    beforeAll(() => {
        Tiny = loadAmd('freetext_tiny', {jquery: $});
    });

    /**
     * A form with one free-text answer.
     *
     * @param {string} value Answer.
     * @returns {HTMLTextAreaElement} Textarea.
     */
    function answer(value) {
        document.body.innerHTML = '<form><label for="q5:1_ans1">Answer</label>'
            + '<textarea name="q5:1_ans1" id="q5:1_ans1" data-stack-input-type="freetext"></textarea></form>';
        const ta = document.querySelector('textarea');
        ta.value = value;
        return ta;
    }

    const MD = 'Let **a** be *odd* and `x^2+1` given.\n\n- one `a`\n- two\n\n`\ny=2*x\n`';

    test('a lossless answer opens; the projection is not part of the form', async() => {
        const ta = answer(MD);
        const tiny = fakeTiny();
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {slot: '1'});
        const inputs = counter(ta, 'input');
        await expect(fe.start(() => Promise.resolve(tiny))).resolves.toBe('ok');
        const proj = document.getElementById('q5:1_ans1' + Tiny.SUFFIX);
        expect(proj).not.toBeNull();
        expect(proj.hasAttribute('name')).toBe(false);
        expect(proj.getAttribute('data-sme-slot')).toBe('1');
        expect(tiny.editors[0].options).toBe(OPTIONS);
        expect(ta.hidden).toBe(true);
        expect(ta.value).toBe(MD);
        expect(inputs.n).toBe(0);
        // The editor is labelled with the field's own label.
        expect(document.querySelector('label[for="' + proj.id + '"]').textContent).toBe('Answer');
        // Only STACK's textarea is submitted.
        expect(Array.from(new FormData(document.querySelector('form')).keys())).toEqual(['q5:1_ans1']);
    });

    test('every change is written at once, with one input event; no change, no event', async() => {
        const ta = answer('Start');
        const tiny = fakeTiny();
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
        await fe.start(() => Promise.resolve(tiny));
        const ed = tiny.editors[0];
        const inputs = counter(ta, 'input');
        const changes = counter(ta, 'change');
        ed.getBody().innerHTML = '<p>Start <strong>bold</strong> ' + Markdown.formulaHtml('am-inline', 'x^2') + '</p>';
        ed.fire('input');
        expect(ta.value).toBe('Start **bold** `x^2`');
        expect(inputs.n).toBe(1);
        ed.fire('NodeChange');
        ed.fire('keyup');
        expect(inputs.n).toBe(1);
        expect(changes.n).toBe(0);
        ed.fire('blur');
        expect(changes.n).toBe(1);
        ed.fire('blur');
        expect(changes.n).toBe(1);
    });

    test('opening never rewrites: a lossy answer keeps the textarea', async() => {
        for (const lossy of ['# Heading', '[link](http://x)', 'a\n\n\nb', '  indented', '<b>html</b>', 'tab\there']) {
            const ta = answer(lossy);
            const inputs = counter(ta, 'input');
            const tiny = fakeTiny();
            const fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
            await expect(fe.start(() => Promise.resolve(tiny))).resolves.toBe('lossy');
            expect(tiny.editors.length).toBe(0);
            expect(document.querySelector('.sme-ft-tiny')).toBeNull();
            expect(ta.value).toBe(lossy);
            expect(ta.hidden).toBe(false);
            expect(inputs.n).toBe(0);
        }
    });

    test('opening never rewrites: an answer TinyMCE would change keeps the textarea', async() => {
        const ta = answer('Some *text* here');
        const inputs = counter(ta, 'input');
        const tiny = fakeTiny({mangle: (body) => {
            body.querySelector('em').replaceWith('text');
        }});
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
        await expect(fe.start(() => Promise.resolve(tiny))).resolves.toBe('changed');
        expect(tiny.editors[0].removed).toBe(true);
        expect(document.querySelector('.sme-ft-tiny')).toBeNull();
        expect(ta.value).toBe('Some *text* here');
        expect(ta.hidden).toBe(false);
        expect(inputs.n).toBe(0);
        // A later event of the removed editor writes nothing.
        tiny.editors[0].fire('input');
        expect(ta.value).toBe('Some *text* here');
    });

    test('a failing editor keeps the textarea', async() => {
        const ta = answer('x');
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
        await expect(fe.start(() => Promise.resolve(fakeTiny({fail: true})))).resolves.toBe('failed');
        await expect(new Tiny.FormattedEditor(answer('x'), OPTIONS, {}).start(() => Promise.reject(new Error('404'))))
            .resolves.toBe('failed');
        expect(ta.hidden).toBe(false);
    });

    test('an external change is shown when it can be, and hands the answer back when not', async() => {
        const ta = answer('one');
        const tiny = fakeTiny();
        const stops = [];
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {onStop: (r) => stops.push(r)});
        await fe.start(() => Promise.resolve(tiny));
        const ed = tiny.editors[0];
        ta.value = 'two **2**';
        ta.dispatchEvent(new Event('input'));
        expect(ed.getBody().innerHTML).toBe('<p>two <strong>2</strong></p>');
        expect(ta.value).toBe('two **2**');
        expect(stops).toEqual([]);
        ta.value = '## lossy';
        ta.dispatchEvent(new Event('change'));
        expect(stops).toEqual(['external']);
        expect(ed.removed).toBe(true);
        expect(ta.hidden).toBe(false);
        expect(ta.value).toBe('## lossy');
    });

    test('submitting writes what is pending first', async() => {
        const ta = answer('a');
        const tiny = fakeTiny();
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
        await fe.start(() => Promise.resolve(tiny));
        // An edit TinyMCE has seen (an undo level) whose events have not reached the adapter yet.
        tiny.editors[0].getBody().innerHTML = '<p>a</p><ol><li>b</li><li>c</li></ol>';
        tiny.editors[0].dirty = true;
        let seen = null;
        const form = document.querySelector('form');
        form.addEventListener('submit', (e) => {
            seen = ta.value;
            e.preventDefault();
        });
        form.dispatchEvent(new Event('submit', {cancelable: true}));
        expect(seen).toBe('a\n\n1. b\n2. c');
    });

    test('stopping on request writes what is pending and restores the textarea', async() => {
        const ta = answer('a');
        const tiny = fakeTiny();
        const stops = [];
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {onStop: (r) => stops.push(r)});
        await fe.start(() => Promise.resolve(tiny));
        tiny.editors[0].getBody().innerHTML = '<p>a <em>b</em></p>';
        tiny.editors[0].dirty = true;
        const changes = counter(ta, 'change');
        fe.stop();
        expect(ta.value).toBe('a *b*');
        expect(changes.n).toBe(1);
        expect(tiny.editors[0].removed).toBe(true);
        expect(document.querySelector('.sme-ft-tiny')).toBeNull();
        expect(ta.hidden).toBe(false);
        expect(stops).toEqual([]);
        // Nothing listens any more.
        ta.value = 'z';
        ta.dispatchEvent(new Event('input'));
        expect(tiny.editors[0].getBody().innerHTML).toBe('<p>a <em>b</em></p>');
    });

    test('prose with Markdown characters is escaped, so STACK shows the typed text', async() => {
        const ta = answer('');
        const tiny = fakeTiny();
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
        await fe.start(() => Promise.resolve(tiny));
        const ed = tiny.editors[0];
        ed.getBody().innerHTML = '<p># not a heading, 2*3, a_b, `tick`, &lt;b&gt;, [x](y)</p>';
        ed.fire('input');
        expect(ta.value).toBe('\\# not a heading, 2\\*3, a\\_b, \\`tick\\`, \\<b>, [x]&#40;y)');
        // ... and reads back as the same document.
        expect(Markdown.toMarkdown(Markdown.fragment(Markdown.toHtml(ta.value)))).toBe(ta.value);
    });
});

describe('freetext_tiny: ownership, stale writes and lifecycle (re-audit 08.12.2026)', () => {
    let Tiny;
    let Bridge;

    beforeAll(() => {
        Bridge = loadAmd('stack_bridge');
        Tiny = loadAmd('freetext_tiny', {'jquery': $, 'local_stackmatheditor/stack_bridge': Bridge});
    });

    /**
     * A form with one or two free-text answers.
     *
     * @param {string[]} values Answers.
     * @returns {HTMLTextAreaElement[]} Textareas.
     */
    function answers(...values) {
        document.body.innerHTML = '<form>' + values.map((v, i) => '<textarea name="q5:' + (i + 1)
            + '_ans1" id="q5:' + (i + 1) + '_ans1" data-stack-input-type="freetext"></textarea>').join('')
            + '<button type="submit" name="q5:1_-submit">Check</button></form>';
        const tas = Array.from(document.querySelectorAll('textarea'));
        tas.forEach((ta, i) => {
            ta.value = values[i];
        });
        return tas;
    }

    /**
     * A loader that resolves when the test says so.
     *
     * @param {Object} tiny Fake editor module.
     * @returns {Object} {load, release}.
     */
    function gated(tiny) {
        let release;
        const gate = new Promise((resolve) => {
            release = resolve;
        });
        return {load: () => gate.then(() => tiny), release: () => release()};
    }

    test('stopped while TinyMCE loads: never shows up, never hides the answer, never writes', async() => {
        const [ta] = answers('keep');
        const tiny = fakeTiny();
        const g = gated(tiny);
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
        const started = fe.start(g.load);
        // The projection waits off the screen; the answer stays visible.
        expect(ta.hidden).toBe(false);
        expect(document.querySelector('.sme-ft-tiny').style.left).toBe('-10000px');
        fe.dispose();
        g.release();
        await expect(started).resolves.toBe('stale');
        expect(tiny.editors.length).toBe(0);
        expect(document.querySelector('.sme-ft-tiny')).toBeNull();
        expect(ta.hidden).toBe(false);
        expect(ta.value).toBe('keep');
    });

    test('locked or removed while TinyMCE loads: the editor is removed again', async() => {
        let [ta] = answers('a');
        let tiny = fakeTiny();
        let g = gated(tiny);
        let fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
        let started = fe.start(g.load);
        ta.readOnly = true;
        g.release();
        await expect(started).resolves.toBe('locked');
        expect(tiny.editors[0].removed).toBe(true);
        expect(ta.hidden).toBe(false);

        [ta] = answers('a');
        tiny = fakeTiny();
        g = gated(tiny);
        fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
        started = fe.start(g.load);
        ta.remove();
        g.release();
        await expect(started).resolves.toBe('locked');
        expect(tiny.editors[0].removed).toBe(true);
    });

    test('the answer changed while TinyMCE loaded: the editor shows the answer as it is now', async() => {
        const [ta] = answers('old');
        const tiny = fakeTiny();
        const g = gated(tiny);
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
        const started = fe.start(g.load);
        ta.value = 'new **one**';
        g.release();
        await expect(started).resolves.toBe('ok');
        expect(tiny.editors[0].getBody().innerHTML).toBe('<p>new <strong>one</strong></p>');
        expect(ta.value).toBe('new **one**');
    });

    test('a value set without any event is never overwritten by the projection', async() => {
        const [ta] = answers('one');
        const tiny = fakeTiny();
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
        await fe.start(() => Promise.resolve(tiny));
        const ed = tiny.editors[0];
        // Another script sets the value directly - no event.
        ta.value = 'external';
        // Events of the editor that are no edit change nothing.
        ed.fire('NodeChange');
        ed.fire('blur');
        expect(ta.value).toBe('external');
        // Focus shows the answer as it is.
        ed.fire('focus');
        expect(ed.getBody().innerHTML).toBe('<p>external</p>');
        // Now the student types: that is written on top of the current answer.
        ed.getBody().innerHTML = '<p>external!</p>';
        ed.fire('input');
        expect(ta.value).toBe('external!');
    });

    test('both changed: the answer wins, the edit is handed back visibly (conflict)', async() => {
        const [ta] = answers('one');
        const tiny = fakeTiny();
        const stops = [];
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {onStop: (r, info) => stops.push([r, info])});
        await fe.start(() => Promise.resolve(tiny));
        const ed = tiny.editors[0];
        ta.value = 'external';
        ed.getBody().innerHTML = '<p>one and mine</p>';
        ed.fire('input');
        expect(ta.value).toBe('external');
        expect(stops).toEqual([['conflict', {unsaved: 'one and mine'}]]);
        expect(ed.removed).toBe(true);
        expect(ta.hidden).toBe(false);
    });

    test('locked or removed after the start: no write, the native field is back', async() => {
        let [ta] = answers('a');
        let tiny = fakeTiny();
        const stops = [];
        let fe = new Tiny.FormattedEditor(ta, OPTIONS, {onStop: (r) => stops.push(r)});
        await fe.start(() => Promise.resolve(tiny));
        ta.disabled = true;
        tiny.editors[0].getBody().innerHTML = '<p>b</p>';
        tiny.editors[0].fire('input');
        expect(ta.value).toBe('a');
        expect(stops).toEqual(['locked']);
        expect(ta.hidden).toBe(false);

        [ta] = answers('a');
        tiny = fakeTiny();
        fe = new Tiny.FormattedEditor(ta, OPTIONS, {onStop: (r) => stops.push(r)});
        await fe.start(() => Promise.resolve(tiny));
        ta.remove();
        tiny.editors[0].getBody().innerHTML = '<p>b</p>';
        tiny.editors[0].fire('input');
        expect(ta.value).toBe('a');
        expect(stops).toEqual(['locked', 'detached']);
    });

    test('content the format cannot hold is not written, and the student is told', async() => {
        const [ta] = answers('a');
        const tiny = fakeTiny();
        const notices = [];
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {onNotice: (k) => notices.push(k)});
        await fe.start(() => Promise.resolve(tiny));
        const ed = tiny.editors[0];
        ed.getBody().innerHTML = '<ul><li>a<ul><li>nested</li></ul></li></ul>';
        ed.fire('input');
        expect(ta.value).toBe('a');
        expect(notices).toEqual(['freetext_notstorable']);
        // Undone: written again, the notice goes.
        ed.getBody().innerHTML = '<ul><li>a</li><li>b</li></ul>';
        ed.fire('Undo');
        expect(ta.value).toBe('- a\n- b');
        expect(notices).toEqual(['freetext_notstorable', '']);
    });

    test('the answer\'s maxlength holds for the editor, too', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        const tiny = fakeTiny();
        const notices = [];
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {onNotice: (k) => notices.push(k)});
        await fe.start(() => Promise.resolve(tiny));
        tiny.editors[0].getBody().innerHTML = '<p>abcdef</p>';
        tiny.editors[0].fire('input');
        expect(ta.value).toBe('ab');
        expect(notices).toEqual(['freetext_toolong']);
    });

    test('two answers in one form: each writes only its own; stopping one leaves the other wired', async() => {
        const [a, b] = answers('A', 'B');
        const tiny = fakeTiny();
        const one = new Tiny.FormattedEditor(a, OPTIONS, {});
        const two = new Tiny.FormattedEditor(b, OPTIONS, {});
        await one.start(() => Promise.resolve(tiny));
        await two.start(() => Promise.resolve(tiny));
        const [ea, eb] = tiny.editors;
        ea.getBody().innerHTML = '<p>A1</p>';
        ea.fire('input');
        expect(a.value).toBe('A1');
        expect(b.value).toBe('B');
        one.stop();
        // The other editor's pending edit is still written on submit (bridge and jQuery handler).
        eb.getBody().innerHTML = '<p>B1</p>';
        eb.dirty = true;
        const form = document.querySelector('form');
        let seen = null;
        // What a later jQuery submit handler of the page reads. jQuery's trigger runs the jQuery
        // handlers in the order they were bound and then the form's native submit(), which raises
        // no submit event (jsdom 20 raised one there, jsdom 26 does not, like a browser); so the
        // page's reader is a jQuery handler, bound after the editors, and it stops the real submit.
        $(form).on('submit', (e) => {
            seen = b.value;
            e.preventDefault();
        });
        $(form).trigger('submit');
        expect(seen).toBe('B1');
        expect(a.value).toBe('A1');
    });

    test('Check flushes through stack_bridge before the click is handled', async() => {
        const [ta] = answers('x');
        const tiny = fakeTiny();
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
        await fe.start(() => Promise.resolve(tiny));
        tiny.editors[0].getBody().innerHTML = '<p>x+1</p>';
        tiny.editors[0].dirty = true;
        const button = document.querySelector('button');
        let seen = null;
        button.addEventListener('click', (e) => {
            seen = ta.value;
            e.preventDefault();
        });
        button.dispatchEvent(new Event('pointerdown', {bubbles: true}));
        button.click();
        expect(seen).toBe('x+1');
        // Removed with the editor: the bridge no longer knows it.
        const before = Bridge.registeredCount();
        fe.dispose();
        expect(Bridge.registeredCount()).toBe(before - 1);
    });

    test('dispose writes nothing; stop writes what is pending', async() => {
        const [ta] = answers('a');
        const tiny = fakeTiny();
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, {});
        await fe.start(() => Promise.resolve(tiny));
        tiny.editors[0].getBody().innerHTML = '<p>b</p>';
        tiny.editors[0].dirty = true;
        fe.dispose();
        expect(ta.value).toBe('a');
        expect(tiny.editors[0].removed).toBe(true);
        expect(ta.hidden).toBe(false);
    });
});

describe('freetext_fields: the mode switch', () => {
    let FT;
    let MQ;
    let tiny;

    beforeAll(() => {
        window.jQuery = $;
        const file = path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js');
        // eslint-disable-next-line no-new-func
        new Function('window', 'document', 'jQuery', fs.readFileSync(file, 'utf8')).call(window, window, document, $);
        MQ = window.MathQuill.getInterface(2);
        FT = loadAmd('freetext_fields', {
            'jquery': $,
            'local_stackmatheditor/toolbar': {
                build: () => $('<div class="sme-toolbar"></div>'),
                typeset: () => undefined,
                opened: () => undefined, bindTypedStructures: () => undefined
            },
            'local_stackmatheditor/a11y': {useStrings: () => undefined, label: () => undefined, labelEditor: () => undefined},
            'core/modal_save_cancel': {},
            'core/modal_events': {}
        });
    });

    beforeEach(() => {
        tiny = fakeTiny();
        // The AMD loader of the page: editor_tiny/editor.
        global.require = (ids, ok) => ok(tiny);
    });

    afterEach(() => {
        delete global.require;
    });

    /**
     * A page with one free-text answer.
     *
     * @param {string} value Answer.
     * @param {Object} [over] Context overrides.
     * @returns {Object} Context.
     */
    function page(value, over) {
        document.body.innerHTML = '<form><div class="que stack"><textarea name="q5:1_ans1" id="q5:1_ans1" '
            + 'data-stack-input-type="freetext"></textarea></div></form>';
        document.querySelector('textarea').value = value;
        const ctx = Object.assign({
            MQ: MQ,
            defs: {strings: {'freetext_kept_lossy': 'kept: lossy'}},
            slotConfigs: {},
            instanceDefaults: {},
            slotEnabled: {'1': true},
            defaultEnabled: true,
            slotFreetextEditor: {'1': 'formatted'},
            freetextEditor: 'formatted',
            freetextTiny: OPTIONS,
            extractSlot: (name) => {
                const m = /^q\d+:(\d+)_/.exec(name);
                return m ? m[1] : '';
            }
        }, over || {});
        FT.attach(ctx);
        return ctx;
    }

    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
    const ta = () => document.querySelector('textarea[data-stack-input-type]');
    const regionBar = () => document.querySelector('.sme-ft-bar:not(.sme-ft-fbar)');
    const fbar = () => document.querySelector('.sme-ft-fbar');

    test('a slot asking for the formatted editor gets it, with a switch to plain text', async() => {
        page('Some **bold** text');
        await flush();
        expect(tiny.editors.length).toBe(1);
        expect(regionBar().hidden).toBe(true);
        expect(fbar().hidden).toBe(false);
        expect(ta().hidden).toBe(true);

        fbar().querySelector('.sme-ft-mode').click();
        expect(tiny.editors[0].removed).toBe(true);
        expect(fbar().hidden).toBe(true);
        expect(regionBar().hidden).toBe(false);
        expect(ta().hidden).toBe(false);
        expect(ta().value).toBe('Some **bold** text');

        regionBar().querySelector('.sme-ft-mode').click();
        await flush();
        expect(tiny.editors.length).toBe(2);
        expect(regionBar().hidden).toBe(true);
    });

    test('a lossy answer keeps the textarea and says why', async() => {
        // init() takes the strings of the context; it would also start the page's observer, which is
        // one per page and keeps this test's context for every later test of the file (Dev CI
        // 49796200257: it attached the formatted editor in the "switched off" test once its 50 ms had
        // passed). This test is about the message, so the observer is not started here.
        const observer = window.MutationObserver;
        window.MutationObserver = undefined;
        try {
            FT.init(page('# Heading'));
        } finally {
            window.MutationObserver = observer;
        }
        await flush();
        expect(tiny.editors.length).toBe(0);
        expect(regionBar().hidden).toBe(false);
        expect(regionBar().querySelector('.sme-ft-status').textContent).toBe('kept: lossy');
        expect(ta().value).toBe('# Heading');
    });

    test('plain text where the slot says so, or where the adapter is missing', async() => {
        page('x', {slotFreetextEditor: {'1': 'text'}});
        await flush();
        expect(tiny.editors.length).toBe(0);
        expect(document.querySelector('.sme-ft-mode')).toBeNull();
        expect(fbar()).toBeNull();

        page('x', {freetextTiny: null});
        await flush();
        expect(tiny.editors.length).toBe(0);
        expect(document.querySelector('.sme-ft-mode')).toBeNull();
        expect(regionBar()).not.toBeNull();

        // A slot the map does not know follows the site default.
        page('x', {slotFreetextEditor: {}, freetextEditor: 'text'});
        await flush();
        expect(tiny.editors.length).toBe(0);
        expect(FT.wantedMode({slotFreetextEditor: {}, freetextEditor: 'formatted'}, '7')).toBe('formatted');
    });

    test('SME switched off for the slot: no editor of any kind', async() => {
        page('x', {slotEnabled: {'1': false}});
        // Past the 50 ms after which the page's observer attaches again: switched off stays off then,
        // too, and an observer left by an earlier test with another context shows here every time,
        // not only on a slow runner.
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(tiny.editors.length).toBe(0);
        expect(document.querySelector('.sme-ft-bar')).toBeNull();
        expect(ta().hidden).toBe(false);
    });

    test('a read-only answer (review) gets nothing', async() => {
        document.body.innerHTML = '<textarea name="q5:1_ans1" id="q5:1_ans1" data-stack-input-type="freetext" readonly>'
            + 'x</textarea>';
        FT.attach({MQ: MQ, defs: {strings: {}}, slotConfigs: {}, instanceDefaults: {}, slotEnabled: {'1': true},
            slotFreetextEditor: {'1': 'formatted'}, freetextTiny: OPTIONS, extractSlot: () => '1'});
        await flush();
        expect(tiny.editors.length).toBe(0);
        expect(document.querySelector('.sme-ft-bar')).toBeNull();
    });
});

describe('formula_dialog', () => {
    let Dialog;
    let MQ;
    let modals;

    const EVENTS = {shown: 'sme:shown', save: 'sme:save', hidden: 'sme:hidden'};

    beforeAll(() => {
        window.jQuery = $;
        if (!window.MathQuill) {
            const file = path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js');
            // eslint-disable-next-line no-new-func
            new Function('window', 'document', 'jQuery', fs.readFileSync(file, 'utf8')).call(window, window, document, $);
        }
        MQ = window.MathQuill.getInterface(2);
        const ModalSaveCancel = {
            create: (cfg) => {
                const $root = $('<div class="modal"></div>').append(cfg.body);
                const modal = {
                    cfg: cfg,
                    getRoot: () => $root,
                    show: () => {
                        $(document.body).append($root);
                        $root.trigger(EVENTS.shown);
                    },
                    hide: () => {
                        $root.trigger(EVENTS.hidden);
                        $root.remove();
                    },
                    save: () => {
                        const e = $.Event(EVENTS.save);
                        $root.trigger(e);
                        if (!e.isDefaultPrevented()) {
                            modal.hide();
                        }
                        return !e.isDefaultPrevented();
                    }
                };
                modals.push(modal);
                return Promise.resolve(modal);
            }
        };
        Dialog = loadAmd('formula_dialog', {
            'jquery': $,
            'core/modal_save_cancel': ModalSaveCancel,
            'core/modal_events': EVENTS,
            'local_stackmatheditor/toolbar': {
                build: () => $('<div class="sme-toolbar"></div>'),
                typeset: () => undefined,
                opened: () => undefined, bindTypedStructures: () => undefined
            },
            'local_stackmatheditor/a11y': {useStrings: () => undefined, label: () => undefined, labelEditor: () => undefined}
        });
    });

    beforeEach(() => {
        modals = [];
        document.body.innerHTML = '';
    });

    const field = () => MQ(document.querySelector('.sme-formula-dialog .sme-ft-field'));
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

    test('without SME on the page, it is not available', async() => {
        Dialog.register(null);
        expect(Dialog.available()).toBe(false);
        await expect(Dialog.open({kind: 'am-inline'})).rejects.toEqual({reason: 'unavailable', detail: ''});
    });

    test('a new formula comes back as AsciiMath of the subset', async() => {
        Dialog.register({MQ: MQ, defs: {strings: {}}, slotConfigs: {}, instanceDefaults: {}});
        const result = Dialog.open({kind: 'am-inline', source: '', slot: '1'});
        await tick();
        field().latex('x^{2}+\\frac{1}{2}');
        modals[0].save();
        await expect(result).resolves.toEqual({kind: 'am-inline', source: 'x^2+1/2'});
    });

    test('an unchanged formula keeps its spelling', async() => {
        Dialog.register({MQ: MQ, defs: {strings: {}}, slotConfigs: {}, instanceDefaults: {}});
        const result = Dialog.open({kind: 'am-inline', source: 'x^(2)', slot: '1'});
        await tick();
        modals[0].save();
        await expect(result).resolves.toEqual({kind: 'am-inline', source: 'x^(2)'});
    });

    test('outside the subset the dialog stays open; LaTeX only on request', async() => {
        Dialog.register({MQ: MQ, defs: {strings: {'freetext_unsupported': 'no: {$a}'}}, slotConfigs: {}, instanceDefaults: {}});
        const result = Dialog.open({kind: 'am-block', source: '', slot: '1'});
        await tick();
        field().latex('\\overline{z}');
        expect(modals[0].save()).toBe(false);
        expect(document.querySelector('.sme-formula-dialog .sme-ft-notice').hidden).toBe(false);
        const aslatex = document.querySelector('.sme-formula-dialog button');
        expect(aslatex.hidden).toBe(false);
        aslatex.click();
        await expect(result).resolves.toEqual({kind: 'tex-display', source: '\\overline{z}'});
    });

    test('cancel returns null; a formula it cannot open is refused before the dialog', async() => {
        Dialog.register({MQ: MQ, defs: {strings: {}}, slotConfigs: {}, instanceDefaults: {}});
        const result = Dialog.open({kind: 'am-inline', source: 'x', slot: '1'});
        await tick();
        modals[0].hide();
        await expect(result).resolves.toBeNull();
        await expect(Dialog.open({kind: 'am-inline', source: 'x!=1'})).rejects.toMatchObject({reason: expect.any(String)});
        expect(modals.length).toBe(1);
    });
});
