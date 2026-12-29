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


/**
 * #178: the formatted editor, the MathJax shim, the submit bridge and the small modules on the
 * paths nothing else runs - no session storage, an editor stopped while it starts, answers that
 * change without an event, events of older browsers and of other plugins.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const {loadAmd, loadDefinitions} = require('./amd_loader');

const $ = require('jquery');
window.jQuery = $;
// eslint-disable-next-line no-new-func
new Function('window', 'document', 'jQuery',
    fs.readFileSync(path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js'), 'utf8')
).call(window, window, document, $);
const MQ = window.MathQuill.getInterface(2);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the formatted editor', () => {
    const Markdown = loadAmd('markdown_codec');
    const KEEP = 'local_stackmatheditor/freetext-unwritten/http://sme.test|sess1|q5:1_ans1';
    let Tiny;
    let tiny;
    let log;

    /** A TinyMCE stand-in; opt.bare leaves out what older versions do not have. */
    function fake(opt = {}) {
        const mod = {editors: [], setupForTarget: (target) => {
            const body = document.createElement('div');
            body.innerHTML = target.value;
            const handlers = {};
            const ed = Object.assign({
                getBody: () => body,
                on: (names, fn) => names.toLowerCase().split(' ').forEach((n) => {
                    (handlers[n] = handlers[n] || []).push(fn);
                }),
                fire: (n) => (handlers[n] || []).forEach((f) => f()),
                setContent: (html) => {
                    body.innerHTML = opt.mangle ? opt.mangle(html) : html;
                    ed.fire('change');
                },
                undoManager: {clear: () => undefined},
                remove: () => {
                    ed.removed = true;
                    if (opt.stubborn) {
                        throw new Error('already gone');
                    }
                },
                focus: () => log.push('focus'),
                getContainer: () => ed.box,
                box: document.createElement('div'),
            }, opt.bare ? {} : {dirty: false, isDirty: () => ed.dirty, setDirty: (v) => {
                ed.dirty = v;
            }});
            mod.editors.push(ed);
            return Promise.resolve(ed);
        }};
        return mod;
    }

    /**
     * An answer and its editor, started.
     *
     * @param {string} value Answer.
     * @param {Object} [opt] Options of fake(), and html for the answer's page.
     * @returns {Promise<Object>} {ta, fe, ed, result}.
     */
    async function open(value, opt = {}) {
        document.body.innerHTML = opt.html || '<form><textarea name="q5:1_ans1" id="q5:1_ans1"></textarea></form>';
        const ta = document.querySelector('textarea');
        ta.value = value;
        tiny = fake(opt);
        const fe = new Tiny.FormattedEditor(ta, {}, 'hooks' in opt ? opt.hooks : {
            onStop: (reason, info) => log.push(['stop', reason, info]), onNotice: (key) => log.push(['notice', key]),
            onUnsaved: (md) => log.push(['unsaved', md]),
        });
        const result = await fe.start(() => Promise.resolve(tiny));
        return {ta, fe, ed: tiny.editors[0], result};
    }

    /** The student makes the answer something else. */
    function edit(o, html) {
        o.ed.getBody().innerHTML = html;
        o.ed.fire('input');
    }

    beforeEach(() => {
        window.M = {cfg: {wwwroot: 'http://sme.test', sesskey: 'sess1'}};
        window.sessionStorage.clear();
        log = [];
        Tiny = loadAmd('freetext_tiny', {jquery: $});
    });

    test('started twice, on a locked answer, and stopped while it starts', async() => {
        const o = await open('a');
        expect(o.result).toBe('ok');
        await expect(o.fe.start()).resolves.toBe('busy');
        o.ta.disabled = true;
        await expect(new Tiny.FormattedEditor(o.ta, {}, null).start()).resolves.toBe('locked');
        o.ta.disabled = false;
        o.fe.dispose();
        expect(o.fe.dispose()).toBe('');
        expect(o.fe.release()).toEqual({unsaved: ''});
        o.fe.stop('locked');
        expect(log).toEqual([]);

        // Stopped before the loader, and before the editor, is there; the removal may fail.
        tiny = fake({stubborn: true});
        const early = new Tiny.FormattedEditor(o.ta, {});
        let result = early.start(() => Promise.resolve(tiny));
        early.dispose();
        await expect(result).resolves.toBe('stale');
        expect(tiny.editors.length).toBe(0);
        const late = new Tiny.FormattedEditor(o.ta, {});
        const setup = tiny.setupForTarget;
        tiny.setupForTarget = (target) => {
            late.dispose();
            return setup(target);
        };
        await expect(late.start(() => Promise.resolve(tiny))).resolves.toBe('stale');
        expect(tiny.editors[0].removed).toBe(true);
        const failing = new Tiny.FormattedEditor(o.ta, {});
        result = failing.start(() => {
            failing.dispose();
            return Promise.reject(new Error('no'));
        });
        await expect(result).resolves.toBe('failed');
        expect(document.querySelectorAll('.sme-ft-tiny').length).toBe(0);
    });

    test('the answer became one it cannot hold while it loaded', async() => {
        document.body.innerHTML = '<textarea name="q5:1_ans1"></textarea>';
        const ta = document.querySelector('textarea');
        ta.value = 'a';
        tiny = fake();
        const result = new Tiny.FormattedEditor(ta, {}).start(() => {
            ta.value = 'a\n\n\n\nb';
            return Promise.resolve(tiny);
        });
        await expect(result).resolves.toBe('lossy');
        expect(ta.hidden).toBe(false);
    });

    test('it has the answer\'s width, its name for screen readers, and works outside a form', async() => {
        Object.defineProperty(window.HTMLElement.prototype, 'offsetWidth', {value: 320, configurable: true});
        const o = await open('a', {html: '<div><textarea name="q5:1_ans1" title="My answer"></textarea></div>', bare: true, hooks: null});
        expect(o.ed.box.style.width).toBe('320px');
        expect(document.querySelector('label').textContent).toBe('My answer');
        delete window.HTMLElement.prototype.offsetWidth;
        // No isDirty(): the events alone say that something was edited; no hooks: nobody is told.
        edit(o, '<p>b</p>');
        expect(o.ta.value).toBe('b');
        o.ta.maxLength = 2;
        edit(o, '<p>too long</p>');
        expect(o.fe.notice).toBe('freetext_toolong');
        o.fe.focus();
        expect(log).toEqual(['focus']);
        o.fe.stop('conflict', {});
        o.fe.focus();
        expect(log).toEqual(['focus']);
        expect(o.fe.commit()).toBe('idle');
        expect(o.fe.hold()).toBeNull();
    });

    test('content that differs without an edit is not written; the editor\'s own dirty state is an edit', async() => {
        const o = await open('a');
        o.ed.getBody().innerHTML = '<p>b</p>';
        expect(o.fe.commit()).toBe('none');
        expect(o.ta.value).toBe('a');
        o.ed.dirty = true;
        expect(o.fe.commit()).toBe('written');
        expect(o.ta.value).toBe('b');
    });

    test('the answer changed without an event: seen on focus; unchanged it stays', async() => {
        const o = await open('a');
        o.ed.fire('focus');
        o.ta.dispatchEvent(new Event('input'));
        expect(o.ed.getBody().textContent).toBe('a');
        o.ta.value = 'c';
        o.ed.fire('focus');
        expect(o.ed.getBody().textContent).toBe('c');
        expect(log).toEqual([]);
        // Changed to something it cannot show: the plain answer is back.
        o.ta.value = 'c\n\n\n\nd';
        o.ed.fire('focus');
        expect(log).toEqual([['stop', 'external', {}]]);
        const changed = await open('a', {mangle: (html) => html + '<p>x</p>'});
        changed.ta.value = 'c';
        changed.ta.dispatchEvent(new Event('change'));
        expect(log[1]).toEqual(['stop', 'external', {}]);
    });

    test('removed or locked while an edit waits: handed back, nothing written', async() => {
        let o = await open('a');
        o.ta.remove();
        expect(o.fe.commit()).toBe('detached');
        o = await open('a');
        o.ta.maxLength = 2;
        edit(o, '<p>long text</p>');
        o.ta.readOnly = true;
        expect(o.fe.release()).toEqual({unsaved: ''});
        expect(log.filter((l) => l[0] === 'stop')).toEqual([['stop', 'detached', {}], ['stop', 'locked', {unsaved: 'long text'}]]);
        // Asked to stop without a reason it writes what can be written.
        o = await open('a');
        o.ed.getBody().innerHTML = '<p>b</p>';
        o.ed.dirty = true;
        o.fe.stop();
        expect(o.ta.value).toBe('b');
    });

    test('without a session or a storage nothing is kept, and the student is told so', async() => {
        const refused = Object.getOwnPropertyDescriptor(window, 'sessionStorage');
        const attempt = async() => {
            const o = await open('a');
            o.ta.maxLength = 2;
            edit(o, '<p>long text</p>');
            expect(o.fe.notice).toBe('freetext_toolong_nocopy');
            expect(o.fe.release(true)).toEqual({unsaved: 'long text'});
        };
        window.M = undefined;
        await attempt();
        window.M = {cfg: {wwwroot: 'http://sme.test', sesskey: 'sess1'}};
        for (const get of [() => null, () => {
            throw new Error('refused');
        }, () => ({length: 1, key: () => {
            throw new Error('refused');
        }, getItem: () => '{', setItem: () => {
            throw new Error('full');
        }})]) {
            Object.defineProperty(window, 'sessionStorage', {get, configurable: true});
            Tiny = loadAmd('freetext_tiny', {jquery: $});
            await attempt();
        }
        Object.defineProperty(window, 'sessionStorage', refused);
    });

    test('a kept edit: put back, shown for copying, or dropped when it is not one', async() => {
        const keep = (entry) => window.sessionStorage.setItem(KEEP, typeof entry === 'string' ? entry : JSON.stringify(entry));
        keep({base: 'a', md: 'a b', text: '', reason: 'toolong'});
        let o = await open('a');
        expect(o.ta.value).toBe('a b');
        expect(o.fe.notice).toBe('freetext_restored');
        keep({base: 'other', md: 'md', reason: 'toolong'});
        await open('a');
        expect(log).toContainEqual(['unsaved', 'md']);
        keep({base: 'a', md: 'md', text: 'as text', reason: 'notstorable'});
        await open('a');
        expect(log).toContainEqual(['unsaved', 'as text']);
        expect(log).toContainEqual(['notice', 'freetext_restored_aid']);
        // Without hooks there is nobody to show it to.
        for (const base of ['a', 'other']) {
            keep({base, md: 'md', reason: 'notstorable'});
            expect((await open('a', {hooks: {}})).result).toBe('ok');
        }
        // Not an entry at all, and one whose edit is the answer by now.
        for (const broken of ['{', '1', '{"md":1}', '{"md":"x"}']) {
            keep(broken);
            expect((await open('a')).ta.value).toBe('a');
        }
        keep({base: 'a', md: 'a', reason: 'toolong'});
        o = await open('a');
        expect(o.fe.notice).toBe('');
        keep({base: 'a', md: 'still too long', reason: 'toolong'});
        o = await open('a', {html: '<form><textarea name="q5:1_ans1" maxlength="3"></textarea></form>'});
        expect(o.fe.notice).toBe('freetext_restored_toolong');
        expect(Markdown.toMarkdown(o.ed.getBody())).toBe('still too long');
    });

    test('an edit Markdown cannot hold is kept as its text', async() => {
        const o = await open('a');
        edit(o, '<ul>one\r\n\n\n\ntwo</ul>');
        expect(o.fe.notice).toBe('freetext_notstorable');
        const hold = o.fe.hold();
        expect(hold.describe()).toMatchObject({reason: 'notstorable', saved: 'a', kept: true});
        hold.show();
        hold.proceed();
        expect(o.fe.notice).toBe('freetext_proceeded_notstorable');
        expect(o.fe.release(true).unsaved).toBe('one\n\ntwo');
        const seen = await open('a');
        Object.defineProperty(seen.ed.getBody(), 'innerText', {value: 'as the browser shows it'});
        edit(seen, '<ul>x</ul>');
        expect(seen.fe.dispose()).toBe('as the browser shows it');
        Tiny.forgetKept(seen.ta);
        expect(window.sessionStorage.length).toBe(0);
    });
});

describe('the MathJax shim', () => {
    afterEach(() => {
        delete window.MathJax;
    });
    const install = (mj) => {
        window.MathJax = mj;
        expect(loadAmd('mathjax_shim').install()).toBe(true);
        return window.MathJax;
    };

    test('typesetting with the synchronous API, the whole page, and one that fails', async() => {
        const calls = [];
        let mj = install({version: '3.0', typeset: (list) => {
            calls.push(list.length);
            throw new Error('broken formula');
        }});
        document.body.innerHTML = '<p id="p"></p>';
        mj.Hub.Queue(['Typeset', mj.Hub, 'p'], ['Typeset', mj.Hub], ['Typeset', mj.Hub, 'not there']);
        await settle();
        mj.Hub.Typeset('p');
        await settle();
        expect(calls).toEqual([1, 0, 0, 1]);
        delete window.MathJax;
        mj = install({typesetPromise: () => {
            throw new Error('broken');
        }});
        let done = false;
        mj.Hub.Typeset('p', () => {
            done = true;
        });
        await settle();
        expect(done).toBe(true);
        // MathJax went away meanwhile.
        const hub = mj.Hub;
        window.MathJax = undefined;
        hub.Queue(['Typeset', hub, 'p']);
        await settle();
    });

    test('the queue takes functions and methods with their arguments, and ignores anything else', () => {
        const mj = install({typesetPromise: () => Promise.resolve()});
        const seen = [];
        const object = {name: 'o', add(a, b) {
            seen.push([this.name, a, b]);
        }};
        mj.Hub.Queue([object.add, object, 1, 2], ['add', object, 3, 4], ['missing', object], ['add'], [5], 'text', null,
            [function(a) {
                seen.push(a);
            }, null, 6]);
        mj.Callback.Queue([object.add, object, 7, 8]).Push(() => seen.push('later'));
        expect(seen).toEqual([['o', 1, 2], ['o', 3, 4], 6, ['o', 7, 8], 'later']);
        expect(mj.Callback.Signal('x').Interest()).toBeUndefined();
        let required = false;
        mj.Ajax.Require('file.js', () => {
            required = true;
        });
        expect(required).toBe(true);
    });

    test('what a caller of version 2 asks for: no jax elements, options copied into its object', () => {
        const {Hub} = install({typesetPromise: () => Promise.resolve()});
        expect(Hub.getAllJax()).toEqual([]);
        expect(Hub.getJaxFor()).toBeNull();
        const into = {a: 1};
        expect(Hub.Insert(into, {b: 2})).toBe(into);
        expect(into).toEqual({a: 1, b: 2});
        expect(Hub.Insert(into, null)).toBe(into);
        expect(Hub.Insert(null, {c: 3})).toBeNull();
    });
});

describe('the submit bridge', () => {
    const Bridge = loadAmd('stack_bridge');
    let release;

    beforeEach(() => {
        document.body.innerHTML = '<form><input name="q1:1_ans1" value=" a "><button name="q1:1_-submit">Check</button>'
            + '<button type="button" id="plain">x</button><input type="image" id="image"></form><button id="lone">y</button>';
    });
    afterEach(() => {
        release();
        Bridge.setDecider(null);
    });
    const submit = (more = {}) => {
        const e = Object.assign(new Event('submit', {bubbles: true, cancelable: true}), more);
        document.querySelector('form').dispatchEvent(e);
        return e.defaultPrevented;
    };
    const held = (more) => () => Object.assign({hold: 'k', show: () => undefined}, more);

    test('a submit without a control: continue submits the form again, once; an editor that cannot be told is no obstacle', async() => {
        const form = document.querySelector('form');
        const seen = [];
        release = Bridge.register(held({proceed: () => {
            throw new Error('x');
        }}));
        let resume;
        Bridge.setDecider((results, go) => {
            resume = go;
        });
        expect(submit()).toBe(true);
        form.requestSubmit = () => seen.push(submit());
        resume();
        await settle();
        expect(seen).toEqual([false]);
        // An editor that does not want to be told, and a form that is gone.
        release();
        release = Bridge.register(held());
        expect(submit()).toBe(true);
        resume();
        await settle();
        expect(seen).toEqual([false, false]);
        expect(submit()).toBe(true);
        form.remove();
        resume();
        await settle();
        expect(seen.length).toBe(2);
    });

    test('the dialog fails, or there is none: the editor says it; without a decider nothing goes on', () => {
        const shown = [];
        release = Bridge.register(held({show: () => {
            shown.push(1);
            throw new Error('x');
        }}));
        Bridge.setDecider(() => {
            throw new Error('no dialog');
        });
        expect(submit()).toBe(true);
        Bridge.setDecider('nothing');
        expect(submit()).toBe(true);
        expect(shown.length).toBe(2);
    });

    test('only controls that submit write the answers first', () => {
        let flushed = 0;
        release = Bridge.register(() => {
            flushed++;
        });
        const down = (el) => el.dispatchEvent(new Event('pointerdown', {bubbles: true}));
        ['#plain', '#lone', '[name="q1:1_ans1"]'].forEach((s) => down(document.querySelector(s)));
        down(document);
        expect(flushed).toBe(0);
        down(document.querySelector('#image'));
        down(document.querySelector('form button'));
        expect(flushed).toBe(2);
        document.querySelector('#image').dispatchEvent(new KeyboardEvent('keydown', {key: ' ', bubbles: true}));
        document.querySelector('#image').dispatchEvent(new KeyboardEvent('keydown', {key: 'a', bubbles: true}));
        expect(flushed).toBe(3);
        let checks = 0;
        document.addEventListener('stackmatheditor:beforecheck', () => checks++);
        document.querySelector('form').addEventListener('submit', (e) => e.preventDefault());
        document.querySelector('#image').click();
        document.querySelector('#plain').click();
        expect(checks).toBe(0);
    });

    test('events without details, and an Enter without a description', () => {
        release = Bridge.register(() => undefined);
        const el = document.querySelector('input');
        const stop = Bridge.guardStaleValidation(el);
        let inputs = 0;
        el.addEventListener('input', () => inputs++);
        el.dispatchEvent(new Event('stack-validation'));
        expect(inputs).toBe(0);
        el.value = '';
        el.dispatchEvent(new CustomEvent('stack-validation', {detail: {completed: true, valid: false}}));
        expect(inputs).toBe(1);
        stop();
        let enter;
        el.addEventListener('stackmatheditor:enter', (e) => {
            enter = e.detail;
        });
        Bridge.signalEnter(el);
        expect(enter).toEqual({source: 'local_stackmatheditor', name: 'q1:1_ans1', trigger: 'key'});
    });
});

describe('indices', () => {
    const Subscripts = loadAmd('subscripts');
    const rule = (entry) => Subscripts.ruleFor({slotSubscripts: {1: {ans1: entry}}}, 1, 'q1:1_ans1');

    test('a rule without insertstars, names that are none, a page that is none', () => {
        expect(rule({c: 1})).toMatchObject({consolidate: true, insertstars: -1, active: false});
        expect(Subscripts.ruleFor({subscriptsUsage: 3}, 1, null).unknown).toBe(false);
        expect(Subscripts.inputName(null)).toBe('');
        expect(Subscripts.initialFields(null)).toBeNull();
        document.body.innerHTML = '<input name="q1:1_ans1"><input name="">';
        expect(Subscripts.initialFields(document).has(document.querySelector('input'))).toBe(true);
        expect(Subscripts.expandAtoms(null)).toBe('');
        expect(Subscripts.exclusions({units: ['m', {name: 'kg'}, {symbol: 's'}, {}, null, 'm/s', 3]}, true)).toEqual({m: true, kg: true, s: true});
        expect(Subscripts.rebind({fetchSubscripts: () => Promise.resolve({})}, 1, null, document.body, () => undefined)).toBeNull();
    });

    describe('typed into a field', () => {
        let field;
        let textarea;
        let handle;
        beforeEach(() => {
            document.body.innerHTML = '<span id="f"></span>';
            field = MQ.MathField(document.getElementById('f'));
            const tex2max = loadAmd('tex2max');
            const defs = loadDefinitions();
            handle = Subscripts.attach(field, {convert: (latex) => tex2max.convert(latex, {defs, variableMode: 'explicit_multi'})});
            field.focus();
            textarea = field.el().querySelector('textarea');
        });
        const key = (name, more) => {
            const e = new KeyboardEvent('keydown', Object.assign({key: name, bubbles: true, cancelable: true}, more));
            textarea.dispatchEvent(e);
            return e.defaultPrevented;
        };

        test('a click ends the index that was just opened: undo does nothing any more', () => {
            field.typedText('x');
            expect(key('1')).toBe(true);
            expect(field.latex()).toMatch(/x_/);
            field.el().dispatchEvent(new Event('mousedown', {bubbles: true}));
            expect(key('z', {ctrlKey: true})).toBe(false);
            // A cursor that something else put behind the index is not in it.
            field.moveToRightEnd();
            expect(key('+')).toBe(false);
        });

        test('text of an input method in front of a letter or digit is no index; composing text waits', async() => {
            const commit = async(data, more = {}) => {
                field.typedText(data);
                textarea.dispatchEvent(Object.assign(new Event('input', {bubbles: true}), {data, inputType: 'insertCompositionText'}, more));
                textarea.dispatchEvent(Object.assign(new Event('compositionend', {bubbles: true}), {data}));
                await settle();
            };
            field.latex('xy');
            field.moveToLeftEnd();
            field.keystroke('Right');
            await commit('1');
            expect(field.latex()).toBe('x1y');
            field.latex('x7');
            field.moveToLeftEnd();
            field.keystroke('Right');
            await commit('1', {isComposing: true});
            expect(field.latex()).toBe('x17');
            handle.detach();
            field.latex('');
            field.typedText('x');
            expect(key('1')).toBe(false);
        });
    });
});

describe('names, switches, dialogs', () => {
    test('a name comes with the page, or later from the server; none is no error', async() => {
        const asked = [];
        const A11y = loadAmd('a11y', {'core/str': {'get_string': (key) => {
            asked.push(key);
            return key === 'missing' ? Promise.reject(new Error('x')) : Promise.resolve('text of ' + key);
        }}});
        document.body.innerHTML = '<b></b><i></i><u></u>';
        const [one, two, three] = document.body.children;
        A11y.useStrings({known: 'Known'});
        A11y.label(null, 'known');
        A11y.label(one, 'known', true);
        expect([one.getAttribute('aria-label'), one.title]).toEqual(['Known', 'Known']);
        A11y.label(two, 'known');
        expect([two.getAttribute('aria-label'), two.title]).toEqual(['Known', '']);
        A11y.label(two, 'other', true);
        A11y.label(three, 'missing');
        await settle();
        expect([two.getAttribute('aria-label'), two.title]).toEqual(['text of other', 'text of other']);
        expect(three.hasAttribute('aria-label')).toBe(false);
        expect(asked).toEqual(['other', 'missing']);
    });

    test('the switch without strings and with a part that is not there', () => {
        const Toggle = loadAmd('editor_toggle');
        document.body.innerHTML = '<input id="i"><p id="e"></p>';
        const part = document.getElementById('e');
        const calls = [];
        const toggle = Toggle.create({input: document.getElementById('i'), editor: [null, part],
            toInput: () => calls.push('in'), toEditor: () => calls.push('out')});
        toggle.apply(false);
        toggle.apply(true);
        expect(calls).toEqual(['in', 'out']);
        const bare = Toggle.create({input: document.getElementById('i'), toInput: () => undefined, toEditor: () => true});
        bare.apply(false, true);
        expect(document.getElementById('i').value).toBe('');
    });

    test('the decision dialog of a module with a default export; hidden after the answer changes nothing', async() => {
        const Modal = {create: () => {
            const $root = $('<div>');
            return Promise.resolve({getBody: () => $('<div>'), getRoot: () => $root, getFooter: () => $('<div>'), show: () => {
                $root.trigger('save');
                $root.trigger('hidden');
            }});
        }};
        const Dialog = loadAmd('hold_dialog', {'jquery': $, 'core/modal_save_cancel': {'default': Modal},
            'core/modal_events': {save: 'save', cancel: 'cancel', hidden: 'hidden', shown: 'shown'}});
        await expect(Dialog.decide([], {})).resolves.toBe(true);
    });

    test('committed text: with a selection MathQuill replaces it itself; nothing to watch is no error', () => {
        const Commit = loadAmd('text_commit');
        Commit.attach(null);
        Commit.attach({el: () => document.createElement('span')});
        document.body.innerHTML = '<span id="f"></span>';
        const field = MQ.MathField(document.getElementById('f'));
        Commit.attach(field);
        const textarea = field.el().querySelector('textarea');
        const typed = [];
        field.__controller.typedText = (c) => typed.push(c);
        textarea.value = 'abc';
        textarea.setSelectionRange(0, 2);
        textarea.dispatchEvent(Object.assign(new Event('input', {bubbles: true}), {inputType: 'insertText'}));
        expect(typed).toEqual([]);
        textarea.setSelectionRange(3, 3);
        textarea.dispatchEvent(Object.assign(new Event('input', {bubbles: true}), {inputType: 'insertText'}));
        expect(typed).toEqual(['a', 'b', 'c']);
    });
});
