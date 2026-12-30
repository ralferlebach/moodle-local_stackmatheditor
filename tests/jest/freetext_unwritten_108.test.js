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
 * #108 (re-audit 09.12.2026): an edit of the formatted editor that cannot be written - not
 * storable or longer than the answer's maxlength - is never dropped.
 *
 *  - commit() reports it, the editor keeps it, the tab's session storage keeps a copy.
 *  - stack_bridge holds a submit control once; the same press again goes on with the last
 *    saved answer. A writable editor never holds anything.
 *  - Started again on the same answer (reload, Check pressed anyway), the edit comes back; on an
 *    answer that changed since, it is shown for copying.
 *  - Switching to plain text asks the same way; only "switch anyway" switches and shows the edit.
 *  - A lock, a removal or a disposed editor show it next to the answer instead of dropping it.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const $ = require('jquery');
const {loadAmd} = require('./amd_loader');

const OPTIONS = {plugins: {'local_stackmatheditor/tiny_plugin': {config: {freetext: true}}}};
// The kept copy belongs to this site and this login (contract 4.3, V5).
window.M = {cfg: {wwwroot: 'http://sme.test', sesskey: 'sess1'}};
const KEY = 'local_stackmatheditor/freetext-unwritten/http://sme.test|sess1|';

/**
 * A stand-in for editor_tiny/editor (the API surface freetext_tiny uses).
 *
 * @returns {Object} Module with the editors it made.
 */
function fakeTiny() {
    const mod = {
        editors: [],
        setupForTarget: (target) => {
            const body = document.createElement('div');
            body.innerHTML = target.value;
            const handlers = {};
            const ed = {
                removed: false,
                getBody: () => body,
                getContent: () => body.innerHTML,
                on: (names, fn) => names.split(' ').forEach((n) => {
                    (handlers[n.toLowerCase()] = handlers[n.toLowerCase()] || []).push(fn);
                }),
                fire: (n) => (handlers[n.toLowerCase()] || []).forEach((f) => f()),
                setContent: (html) => {
                    body.innerHTML = html;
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
                focused: 0,
                focus: () => {
                    ed.focused += 1;
                }
            };
            mod.editors.push(ed);
            return Promise.resolve(ed);
        }
    };
    return mod;
}

/**
 * Type into a fake editor: new content and an input event.
 *
 * @param {Object} ed Fake editor.
 * @param {string} html Content.
 */
function type(ed, html) {
    ed.getBody().innerHTML = html;
    ed.fire('input');
}

describe('freetext_tiny: an edit that cannot be written', () => {
    let Tiny;
    let Bridge;

    beforeAll(() => {
        Bridge = loadAmd('stack_bridge');
        Tiny = loadAmd('freetext_tiny', {'jquery': $, 'local_stackmatheditor/stack_bridge': Bridge});
    });

    beforeEach(() => {
        window.sessionStorage.clear();
    });

    /**
     * A form with free-text answers, a Check and a Next button.
     *
     * @param {...string} values Answers.
     * @returns {HTMLTextAreaElement[]} Textareas.
     */
    function answers(...values) {
        document.body.innerHTML = '<form>' + values.map((v, i) => '<textarea name="q7:' + (i + 1)
            + '_ans1" data-stack-input-type="freetext"></textarea>').join('')
            + '<button type="submit" name="q7:1_-submit">Check</button>'
            + '<button type="submit" name="next">Next page</button></form>';
        const tas = Array.from(document.querySelectorAll('textarea'));
        tas.forEach((ta, i) => {
            ta.value = values[i];
        });
        return tas;
    }

    /**
     * Record what a submit control would send: the answers at its click, unless it was held.
     *
     * @param {string} name Button name.
     * @returns {Object} {sent: [] of answer arrays, press()}.
     */
    function control(name) {
        const button = document.querySelector('button[name="' + name + '"]');
        const rec = {sent: []};
        button.addEventListener('click', (e) => {
            rec.sent.push(Array.from(document.querySelectorAll('textarea[name]')).map((t) => t.value));
            e.preventDefault();
        });
        rec.press = () => {
            button.dispatchEvent(new Event('pointerdown', {bubbles: true}));
            button.click();
        };
        return rec;
    }

    /**
     * Start an editor on a textarea.
     *
     * @param {HTMLTextAreaElement} ta Answer.
     * @param {Object} tiny Fake module.
     * @param {Object} [hooks] Hooks; notices are collected in hooks.notices.
     * @returns {Promise<Object>} The editor.
     */
    async function open(ta, tiny, hooks = {}) {
        hooks.notices = hooks.notices || [];
        hooks.onNotice = (k) => hooks.notices.push(k);
        const fe = new Tiny.FormattedEditor(ta, OPTIONS, hooks);
        await fe.start(() => Promise.resolve(tiny));
        return fe;
    }

    test('commit() reports it; the edit stays in the editor and in the tab\'s session storage', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        const tiny = fakeTiny();
        const hooks = {};
        const fe = await open(ta, tiny, hooks);
        tiny.editors[0].getBody().innerHTML = '<p>abcdefgh</p>';
        fe.dirty = true;
        expect(fe.commit()).toBe('toolong');
        expect(ta.value).toBe('ab');
        expect(tiny.editors[0].getBody().textContent).toBe('abcdefgh');
        expect(fe.unwritten).toEqual({md: 'abcdefgh', text: '', reason: 'toolong', kept: true});
        expect(JSON.parse(window.sessionStorage.getItem(KEY + 'q7:1_ans1'))).toMatchObject(
            {base: 'ab', md: 'abcdefgh', reason: 'toolong'});
        expect(hooks.notices).toEqual(['freetext_toolong']);
        // Shortened: written, the copy is forgotten, the notice goes.
        type(tiny.editors[0], '<p>abcd</p>');
        expect(ta.value).toBe('abcd');
        expect(fe.unwritten).toBeNull();
        expect(window.sessionStorage.getItem(KEY + 'q7:1_ans1')).toBeNull();
        expect(hooks.notices).toEqual(['freetext_toolong', '']);
    });

    /**
     * A decider that records each question and answers with the next of the given choices.
     *
     * @param {boolean[]} choices true = continue, false = back.
     * @returns {Object} {asked: [results arrays]}.
     */
    function decide(...choices) {
        const rec = {asked: []};
        Bridge.setDecider((results, resume, back) => {
            rec.asked.push(results);
            if (choices.shift()) {
                resume();
            } else {
                back();
            }
        });
        return rec;
    }

    afterEach(() => {
        Bridge.setDecider(null);
    });

    const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

    test('Check is held; pressing it again is no decision, it is held again', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        const tiny = fakeTiny();
        const hooks = {};
        await open(ta, tiny, hooks);
        const check = control('q7:1_-submit');
        type(tiny.editors[0], '<p>abcdefgh</p>');
        check.press();
        expect(check.sent).toEqual([]);
        expect(tiny.editors[0].focused).toBe(1);
        expect(hooks.notices.slice(-1)).toEqual(['freetext_held_toolong']);
        check.press();
        check.press();
        expect(check.sent).toEqual([]);
        expect(window.sessionStorage.getItem(KEY + 'q7:1_ans1')).not.toBeNull();
    });

    test('the dialog: back keeps holding; continue sends the last saved answer exactly once', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        const tiny = fakeTiny();
        const hooks = {};
        await open(ta, tiny, hooks);
        const check = control('q7:1_-submit');
        type(tiny.editors[0], '<p>abcdefgh</p>');
        const dialog = decide(false, true, false);
        check.press();
        await tick();
        expect(check.sent).toEqual([]);
        expect(dialog.asked.length).toBe(1);
        const d = dialog.asked[0][0].describe();
        expect(d.ta).toBe(ta);
        expect([d.reason, d.saved, d.kept]).toEqual(['toolong', 'ab', true]);
        check.press();
        await tick();
        expect(check.sent).toEqual([['ab']]);
        expect(hooks.notices.slice(-1)).toEqual(['freetext_proceeded_toolong']);
        // The edit stays in the editor and in the copy; the next press asks again.
        expect(tiny.editors[0].getBody().textContent).toBe('abcdefgh');
        expect(window.sessionStorage.getItem(KEY + 'q7:1_ans1')).not.toBeNull();
        check.press();
        await tick();
        expect(dialog.asked.length).toBe(3);
        expect(check.sent).toEqual([['ab']]);
    });

    test('a continue is for that action only: another control or another edit asks again', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        const tiny = fakeTiny();
        await open(ta, tiny);
        const next = control('next');
        const check = control('q7:1_-submit');
        type(tiny.editors[0], '<p>abcdefgh</p>');
        const dialog = decide(true, false, false);
        next.press();
        await tick();
        expect(next.sent).toEqual([['ab']]);
        check.press();
        await tick();
        expect(check.sent).toEqual([]);
        type(tiny.editors[0], '<p>abcdefghij</p>');
        next.press();
        await tick();
        expect(next.sent).toEqual([['ab']]);
        expect(dialog.asked.length).toBe(3);
        type(tiny.editors[0], '<p>abc</p>');
        next.press();
        await tick();
        expect(next.sent).toEqual([['ab'], ['abc']]);
        expect(dialog.asked.length).toBe(3);
    });

    test('what cannot be cancelled is not asked about: it goes on with the last saved answer', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        const tiny = fakeTiny();
        await open(ta, tiny);
        type(tiny.editors[0], '<p>abcdefgh</p>');
        const dialog = decide(true);
        const form = document.querySelector('form');
        const seen = [];
        form.addEventListener('submit', (e) => {
            seen.push([ta.value, e.defaultPrevented]);
        });
        form.dispatchEvent(new Event('submit', {bubbles: true, cancelable: false}));
        await tick();
        expect(dialog.asked.length).toBe(0);
        expect(seen).toEqual([['ab', false]]);
        expect(tiny.editors[0].getBody().textContent).toBe('abcdefgh');
    });

    test('a lock while the dialog is open is not held up; a late continue sends what is there', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        const tiny = fakeTiny();
        const stops = [];
        await open(ta, tiny, {onStop: (r, info) => stops.push([r, info])});
        const check = control('q7:1_-submit');
        type(tiny.editors[0], '<p>abcdefgh</p>');
        let later = null;
        Bridge.setDecider((results, resume) => {
            later = resume;
        });
        check.press();
        await tick();
        expect(check.sent).toEqual([]);
        // The quiz locks the answer while the student still decides: the lock is not blocked.
        ta.readOnly = true;
        type(tiny.editors[0], '<p>abcdefghi</p>');
        expect(stops).toEqual([['locked', {unsaved: 'abcdefgh'}]]);
        later();
        await tick();
        expect(check.sent).toEqual([['ab']]);
    });

    test('a submit event without a control is held; continue submits it once, natively', async() => {
        const [ta] = answers('a');
        const tiny = fakeTiny();
        await open(ta, tiny);
        type(tiny.editors[0], '<ul><li>a<ul><li>nested</li></ul></li></ul>');
        const form = document.querySelector('form');
        const seen = [];
        form.addEventListener('submit', (e) => {
            seen.push(ta.value);
            e.preventDefault();
        });
        form.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        form.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        expect(seen).toEqual([]);
        decide(true);
        form.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
        await tick();
        expect(seen).toEqual(['a']);
    });

    test('two held answers are asked about in one dialog; a writable one is written', async() => {
        const [a, b, c] = answers('A', 'B', 'C');
        a.maxLength = 3;
        c.maxLength = 3;
        const tiny = fakeTiny();
        await open(a, tiny);
        await open(b, tiny);
        await open(c, tiny);
        const check = control('q7:1_-submit');
        const dialog = decide(true);
        type(tiny.editors[0], '<p>AAAA</p>');
        tiny.editors[1].getBody().innerHTML = '<p>B1</p>';
        tiny.editors[1].dirty = true;
        type(tiny.editors[2], '<p>CCCC</p>');
        check.press();
        await tick();
        expect(b.value).toBe('B1');
        expect(dialog.asked.length).toBe(1);
        expect(dialog.asked[0].map((r) => r.describe().ta)).toEqual([a, c]);
        expect(check.sent).toEqual([['A', 'B1', 'C']]);
    });

    test('this browser keeps no copy: the student is told, and the dialog says so', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        const tiny = fakeTiny();
        const hooks = {};
        const fe = await open(ta, tiny, hooks);
        const spy = jest.spyOn(Object.getPrototypeOf(window.sessionStorage), 'setItem').mockImplementation(() => {
            throw new Error('QuotaExceededError');
        });
        try {
            type(tiny.editors[0], '<p>abcdefgh</p>');
        } finally {
            spy.mockRestore();
        }
        expect(hooks.notices.slice(-1)).toEqual(['freetext_toolong_nocopy']);
        expect(fe.hold().describe().kept).toBe(false);
        expect(ta.value).toBe('ab');
    });

    test('kept copies of another login or site in this tab are dropped when the page starts', async() => {
        window.sessionStorage.setItem('local_stackmatheditor/freetext-unwritten/http://sme.test|old|q7:1_ans1',
            JSON.stringify({base: 'ab', md: 'secret', reason: 'toolong'}));
        window.sessionStorage.setItem('local_stackmatheditor/freetext-unwritten/http://other|sess1|q7:1_ans1',
            JSON.stringify({base: 'ab', md: 'other', reason: 'toolong'}));
        window.sessionStorage.setItem(KEY + 'q7:9_ans1', JSON.stringify({base: '', md: 'mine', reason: 'toolong'}));
        loadAmd('freetext_tiny', {'jquery': $, 'local_stackmatheditor/stack_bridge': Bridge});
        expect(window.sessionStorage.length).toBe(1);
        expect(window.sessionStorage.getItem(KEY + 'q7:9_ans1')).not.toBeNull();
    });

    test('another attempt (another usage in the answer\'s name) never gets the copy', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        window.sessionStorage.setItem(KEY + 'q6:1_ans1', JSON.stringify({base: 'ab', md: 'abcdefgh', reason: 'toolong'}));
        const tiny = fakeTiny();
        const fe = await open(ta, tiny);
        expect(fe.unwritten).toBeNull();
        expect(tiny.editors[0].getBody().textContent).toBe('ab');
    });

    test('started again on the same answer, the edit comes back and says why', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        let tiny = fakeTiny();
        let fe = await open(ta, tiny);
        type(tiny.editors[0], '<p>abcdefgh</p>');
        fe.dispose();
        // The page again (Check was pressed anyway, or a reload): same answer, same field name.
        tiny = fakeTiny();
        const hooks = {};
        fe = await open(ta, tiny, hooks);
        expect(tiny.editors[0].getBody().textContent).toBe('abcdefgh');
        expect(fe.unwritten).toEqual({md: 'abcdefgh', text: '', reason: 'toolong', kept: true});
        expect(ta.value).toBe('ab');
        expect(hooks.notices.slice(-1)).toEqual(['freetext_restored_toolong']);
    });

    test('restored only through the codec: kept HTML is never put back', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        window.sessionStorage.setItem(KEY + 'q7:1_ans1', JSON.stringify(
            {base: 'ab', md: 'abcdefgh', html: '<img src=x onerror="window.__pwned=1">', reason: 'toolong'}));
        const tiny = fakeTiny();
        await open(ta, tiny);
        expect(tiny.editors[0].getBody().querySelector('img')).toBeNull();
        expect(tiny.editors[0].getBody().textContent).toBe('abcdefgh');
        expect(window.__pwned).toBeUndefined();
    });

    test('content Markdown cannot hold comes back as inert text to copy, not as a lossy projection', async() => {
        const [ta] = answers('a');
        let tiny = fakeTiny();
        let fe = await open(ta, tiny);
        type(tiny.editors[0], '<ul><li>a<ul><li>nested</li></ul></li></ul>');
        expect(fe.unwritten.reason).toBe('notstorable');
        expect(fe.unwritten.text).toContain('nested');
        fe.dispose();
        tiny = fakeTiny();
        const shown = [];
        const hooks = {onUnsaved: (t) => shown.push(t)};
        fe = await open(ta, tiny, hooks);
        expect(shown.length).toBe(1);
        expect(shown[0]).toContain('nested');
        expect(tiny.editors[0].getBody().textContent).toBe('a');
        expect(ta.value).toBe('a');
        expect(hooks.notices.slice(-1)).toEqual(['freetext_restored_aid']);
    });

    test('put back and writable now (the question allows more): written, and said so', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        let tiny = fakeTiny();
        let fe = await open(ta, tiny);
        type(tiny.editors[0], '<p>abcdefgh</p>');
        fe.dispose();
        ta.maxLength = 50;
        tiny = fakeTiny();
        const hooks = {};
        fe = await open(ta, tiny, hooks);
        expect(ta.value).toBe('abcdefgh');
        expect(window.sessionStorage.getItem(KEY + 'q7:1_ans1')).toBeNull();
        expect(hooks.notices.slice(-1)).toEqual(['freetext_restored']);
    });

    test('an answer that changed since wins; the kept edit is shown for copying and forgotten', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        let tiny = fakeTiny();
        let fe = await open(ta, tiny);
        type(tiny.editors[0], '<p>abcdefgh</p>');
        fe.dispose();
        ta.value = 'xy';
        tiny = fakeTiny();
        const shown = [];
        fe = await open(ta, tiny, {onUnsaved: (md) => shown.push(md)});
        expect(shown).toEqual(['abcdefgh']);
        expect(tiny.editors[0].getBody().textContent).toBe('xy');
        expect(ta.value).toBe('xy');
        expect(window.sessionStorage.getItem(KEY + 'q7:1_ans1')).toBeNull();
    });

    test('release(): held while unwritten; forced, the edit is handed over and the copy forgotten', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        const tiny = fakeTiny();
        const fe = await open(ta, tiny);
        type(tiny.editors[0], '<p>abcdefgh</p>');
        expect(fe.release()).toEqual({held: {md: 'abcdefgh', text: '', reason: 'toolong', kept: true}});
        expect(fe.state).toBe('ready');
        expect(fe.release(true)).toEqual({unsaved: 'abcdefgh'});
        expect(fe.state).toBe('stopped');
        expect(ta.value).toBe('ab');
        expect(window.sessionStorage.getItem(KEY + 'q7:1_ans1')).toBeNull();
    });

    test('a lock hands the edit to the caller; dispose returns it and keeps the copy', async() => {
        const [ta] = answers('ab');
        ta.maxLength = 5;
        let tiny = fakeTiny();
        const stops = [];
        let fe = await open(ta, tiny, {onStop: (r, info) => stops.push([r, info])});
        type(tiny.editors[0], '<p>abcdefgh</p>');
        ta.readOnly = true;
        type(tiny.editors[0], '<p>abcdefghi</p>');
        expect(stops).toEqual([['locked', {unsaved: 'abcdefgh'}]]);
        ta.readOnly = false;
        tiny = fakeTiny();
        fe = await open(ta, tiny);
        type(tiny.editors[0], '<p>abcdefgh</p>');
        expect(fe.dispose()).toBe('abcdefgh');
        expect(window.sessionStorage.getItem(KEY + 'q7:1_ans1')).not.toBeNull();
    });
});

describe('freetext_fields: the switch to plain text with an edit that cannot be written', () => {
    let FT;
    let MQ;
    let tiny;
    let asked = [];
    let answersToGive = [];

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
            'core/modal_events': {},
            'local_stackmatheditor/hold_dialog': {decide: (items, texts) => {
                asked.push({items, texts});
                return Promise.resolve(answersToGive.shift() === true);
            }}
        });
    });

    beforeEach(() => {
        window.sessionStorage.clear();
        tiny = fakeTiny();
        global.require = (ids, ok) => ok(tiny);
        asked = [];
        answersToGive = [];
    });

    afterEach(() => {
        delete global.require;
    });

    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
    const ta = () => document.querySelector('textarea[data-stack-input-type]');
    const fbar = () => document.querySelector('.sme-ft-fbar');

    /**
     * A page with one formatted free-text answer of at most 5 characters.
     *
     * @param {string} value Answer.
     */
    async function page(value) {
        document.body.innerHTML = '<form><div class="que stack"><textarea name="q7:1_ans1" maxlength="5" '
            + 'data-stack-input-type="freetext"></textarea></div></form>';
        ta().value = value;
        FT.attach({
            MQ: MQ,
            // attach() alone: strings are shown by their keys.
            defs: {strings: {}},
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
        });
        await flush();
    }

    test('the switch asks; back keeps the editor, pressing again is no decision, only "switch anyway" switches', async() => {
        await page('ab');
        type(tiny.editors[0], '<p>abcdefgh</p>');
        answersToGive = [false];
        fbar().querySelector('.sme-ft-mode').click();
        await flush();
        expect(asked.length).toBe(1);
        expect(asked[0].texts.continue).toBe('hold_dialog_switch');
        expect(asked[0].items[0]).toMatchObject({reason: 'freetext_reason_toolong', saved: 'ab', kept: true});
        expect(tiny.editors[0].removed).toBe(false);
        expect(fbar().querySelector('.sme-ft-status').textContent).toBe('freetext_switch_held_toolong');
        expect(document.querySelector('.sme-ft-unsaved')).toBeNull();

        answersToGive = [true];
        fbar().querySelector('.sme-ft-mode').click();
        await flush();
        expect(asked.length).toBe(2);
        expect(tiny.editors[0].removed).toBe(true);
        expect(ta().hidden).toBe(false);
        expect(ta().value).toBe('ab');
        expect(document.querySelector('.sme-ft-unsaved-text').value).toBe('abcdefgh');
    });

    test('a review (read-only answer) drops a kept edit and shows none', async() => {
        window.sessionStorage.setItem(KEY + 'q7:1_ans1', JSON.stringify({base: 'ab', md: 'abcdefgh', reason: 'toolong'}));
        document.body.innerHTML = '<form><div class="que stack"><textarea name="q7:1_ans1" readonly '
            + 'data-stack-input-type="freetext">ab</textarea></div></form>';
        FT.attach({MQ: MQ, defs: {strings: {}}, slotConfigs: {}, instanceDefaults: {}, slotEnabled: {'1': true},
            defaultEnabled: true, slotFreetextEditor: {'1': 'formatted'}, freetextEditor: 'formatted',
            freetextTiny: OPTIONS, extractSlot: () => '1'});
        await flush();
        expect(window.sessionStorage.getItem(KEY + 'q7:1_ans1')).toBeNull();
        expect(document.querySelector('.sme-ft-unsaved')).toBeNull();
    });

    test('a lock while the edit is unwritten: the editor goes, the edit stays visible', async() => {
        await page('ab');
        type(tiny.editors[0], '<p>abcdefgh</p>');
        ta().readOnly = true;
        FT.sweep();
        expect(tiny.editors[0].removed).toBe(true);
        expect(document.querySelector('.sme-ft-unsaved-kept .sme-ft-unsaved-text').value).toBe('abcdefgh');
        expect(ta().value).toBe('ab');
    });
});
