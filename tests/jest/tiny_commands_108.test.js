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
 * #108 (re-audit 08.12.2026): the formula dialog of the formatted editor applies its result only
 * to the document it was opened for. Tested on the built module (amd/build/tiny_commands.min.js),
 * as Moodle loads it; the editor is a stand-in with the TinyMCE API the commands use, the real one
 * runs in tests/playwright/freetext_lifecycle.spec.js.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {loadAmd, loadBuilt} = require('./amd_loader');

const Markdown = loadAmd('markdown_codec');

/**
 * A dialog stand-in whose result the test decides.
 *
 * @returns {Object} {module, specs, resolve(value), reject(error)}.
 */
function dialog() {
    const d = {specs: [], pending: null};
    d.module = {
        open: (spec) => {
            d.specs.push(spec);
            return new Promise((resolve, reject) => {
                d.pending = {resolve, reject};
            });
        },
    };
    d.resolve = (value) => d.pending.resolve(value);
    d.reject = (error) => d.pending.reject(error);
    return d;
}

/**
 * An editor stand-in over a body element.
 *
 * @param {string} md Markdown of the content.
 * @returns {Object} Editor.
 */
function editor(md) {
    const target = document.createElement('textarea');
    target.setAttribute('data-sme-slot', '3');
    document.body.appendChild(target);
    const body = document.createElement('div');
    body.innerHTML = Markdown.toHtml(md);
    document.body.appendChild(body);
    let selected = null;
    const ed = {
        removed: false,
        notices: [],
        focused: 0,
        getBody: () => body,
        getDoc: () => document,
        getElement: () => target,
        dom: {
            getParent: (node, selector, root) => {
                for (let n = node; n && n !== root; n = n.parentNode) {
                    if (n.nodeType === 1 && n.matches(selector)) {
                        return n;
                    }
                }
                return null;
            },
            remove: (node) => node.remove(),
            createRng: () => document.createRange(),
            create: (tag, attrs, html) => {
                const el = document.createElement(tag);
                el.innerHTML = html;
                return el;
            },
        },
        selection: {
            getNode: () => selected || (ed.range ? ed.range.startContainer : body),
            select: (node) => {
                selected = node;
                ed.range = null;
            },
            setRng: (rng) => {
                selected = null;
                ed.range = rng;
            },
            collapse: () => undefined,
            getBookmark: () => ({at: 'end'}),
            moveToBookmark: () => undefined,
        },
        undoManager: {transact: (fn) => fn()},
        insertContent: (html) => {
            const last = body.lastElementChild || body;
            last.insertAdjacentHTML('beforeend', html);
        },
        nodeChanged: () => undefined,
        focus: () => {
            ed.focused += 1;
        },
        notificationManager: {
            open: (n) => ed.notices.push(n.text),
        },
    };
    return ed;
}

const strings = {cannotopen: 'cannot {$a}', unavailable: 'unavailable', changed: 'changed'};

// The same contract on the built module Moodle loads and on its ES-module source (which the
// coverage report counts, #132): a difference between the two is a stale build.
describe.each([
    ['built module', loadBuilt],
    ['source', loadAmd],
])('tiny_commands (%s): a dialog result goes to the document it was opened for', (kind, load) => {
    let d;
    let Commands;

    beforeEach(() => {
        document.body.innerHTML = '';
        d = dialog();
        Commands = load('tiny_commands', {
            'core/str': {getStrings: () => Promise.resolve([])},
            'editor_tiny/options': {getPluginOptionName: (p, o) => p + ':' + o},
            'local_stackmatheditor/formula_dialog': d.module,
        });
    });

    test('an existing object is replaced in place, keeping its identity', async() => {
        const ed = editor('a `x^2` b');
        const obj = ed.getBody().querySelector('.sme-formula');
        const id = obj.getAttribute('data-sme-id');
        ed.selection.select(obj);
        const done = Commands.openFormula(ed, 'am-inline', strings);
        expect(d.specs).toEqual([{kind: 'am-inline', source: 'x^2', slot: '3'}]);
        d.resolve({kind: 'am-inline', source: 'x^3'});
        await done;
        const now = ed.getBody().querySelector('.sme-formula');
        expect(now.getAttribute('data-sme-id')).toBe(id);
        expect(Markdown.toMarkdown(ed.getBody())).toBe('a `x^3` b');
        expect(ed.notices).toEqual([]);
    });

    test('the object was removed while the dialog was open: nothing is inserted anew', async() => {
        const ed = editor('a `x^2` b');
        const obj = ed.getBody().querySelector('.sme-formula');
        ed.selection.select(obj);
        const done = Commands.openFormula(ed, 'am-inline', strings);
        obj.remove();
        d.resolve({kind: 'am-inline', source: 'x^3'});
        await done;
        expect(ed.getBody().querySelectorAll('.sme-formula').length).toBe(0);
        expect(ed.notices).toEqual(['changed']);
    });

    test('the object was replaced by an external change (new identity): the result is dropped', async() => {
        const ed = editor('a `x^2` b');
        const obj = ed.getBody().querySelector('.sme-formula');
        ed.selection.select(obj);
        const done = Commands.openFormula(ed, 'am-inline', strings);
        // The answer was refreshed from outside: same text, new objects.
        ed.getBody().innerHTML = Markdown.toHtml('a `x^2` b');
        d.resolve({kind: 'am-inline', source: 'x^3'});
        await done;
        expect(Markdown.toMarkdown(ed.getBody())).toBe('a `x^2` b');
        expect(ed.notices).toEqual(['changed']);
    });

    test('other content changed while the dialog was open: a new formula is not inserted', async() => {
        const ed = editor('a');
        const done = Commands.openFormula(ed, 'am-inline', strings);
        ed.getBody().innerHTML = Markdown.toHtml('something else');
        d.resolve({kind: 'am-inline', source: 'y'});
        await done;
        expect(Markdown.toMarkdown(ed.getBody())).toBe('something else');
        expect(ed.notices).toEqual(['changed']);
    });

    test('the editor went away while the dialog was open: nothing happens, no focus', async() => {
        const ed = editor('a');
        const done = Commands.openFormula(ed, 'am-inline', strings);
        ed.removed = true;
        d.resolve({kind: 'am-inline', source: 'y'});
        await done;
        expect(ed.focused).toBe(0);
        expect(ed.notices).toEqual([]);
        expect(Markdown.toMarkdown(ed.getBody())).toBe('a');
    });

    test('a new formula is inserted when nothing changed; a busy dialog is no error', async() => {
        const ed = editor('a');
        let done = Commands.openFormula(ed, 'am-inline', strings);
        d.resolve({kind: 'am-inline', source: 'y'});
        await done;
        expect(Markdown.toMarkdown(ed.getBody())).toBe('a`y`');

        done = Commands.openFormula(ed, 'am-inline', strings);
        const err = new Error('busy');
        err.reason = 'busy';
        d.reject(err);
        await done;
        expect(ed.notices).toEqual([]);
    });

    test('after a new formula the caret is behind it: typing and the next button make something new', async() => {
        const ed = editor('a');
        let done = Commands.openFormula(ed, 'am-block', strings);
        d.resolve({kind: 'am-block', source: 'y=2x+1'});
        await done;
        // A display formula: the caret is at the start of an (empty) paragraph after it.
        const block = ed.getBody().querySelector('div.sme-formula');
        expect(ed.range.collapsed).toBe(true);
        expect(ed.range.startContainer).toBe(block.nextSibling);
        expect(block.nextSibling.tagName).toBe('P');
        // The next button opens a new formula, not the one just written.
        done = Commands.openFormula(ed, 'am-block', strings);
        expect(d.specs[d.specs.length - 1].source).toBe('');
        d.resolve(null);
        await done;

        // An inline formula: the caret right after it, in its paragraph.
        const ed2 = editor('b');
        done = Commands.openFormula(ed2, 'am-inline', strings);
        d.resolve({kind: 'am-inline', source: 'x^2'});
        await done;
        const span = ed2.getBody().querySelector('span.sme-formula');
        expect(ed2.range.startContainer).toBe(span.parentNode);
        expect(ed2.range.startOffset).toBe(Array.prototype.indexOf.call(span.parentNode.childNodes, span) + 1);
        done = Commands.openFormula(ed2, 'am-inline', strings);
        expect(d.specs[d.specs.length - 1].source).toBe('');
        d.resolve(null);
        await done;
    });

    test('a formula that cannot be opened stays, with the reason', async() => {
        const ed = editor('a `x^2` b');
        ed.selection.select(ed.getBody().querySelector('.sme-formula'));
        const done = Commands.openFormula(ed, 'am-inline', strings);
        d.reject({reason: 'roundtrip', detail: 'x^2'});
        await done;
        expect(ed.notices).toEqual(['cannot x^2']);
        expect(Markdown.toMarkdown(ed.getBody())).toBe('a `x^2` b');
    });

    // #178: what else can happen while a formula is written.
    test('an emptied formula goes, a display formula stays one, an empty new one inserts nothing', async() => {
        const ed = editor('a `x^2` b');
        ed.selection.select(ed.getBody().querySelector('.sme-formula'));
        let done = Commands.openFormula(ed, 'am-inline', strings);
        d.resolve({kind: 'am-inline', source: ''});
        await done;
        expect(ed.getBody().querySelector('.sme-formula')).toBeNull();
        expect(ed.getBody().textContent.replace(/\s+/g, ' ')).toBe('a b');
        done = Commands.openFormula(ed, 'am-inline', strings);
        d.resolve({kind: 'am-inline', source: ''});
        await done;
        expect(ed.getBody().querySelector('.sme-formula')).toBeNull();

        const ed2 = editor('a\n\n`\ny=1\n`\n\nb');
        ed2.selection.select(ed2.getBody().querySelector('div.sme-formula'));
        done = Commands.openFormula(ed2, 'am-inline', strings);
        d.resolve({kind: 'tex-display', source: 'y=2'});
        await done;
        expect(ed2.getBody().querySelector('div.sme-formula').getAttribute('data-sme-kind')).toBe('tex-display');
    });

    test('a display formula in front of a paragraph: the caret goes there, past the editor\'s own helpers', async() => {
        const ed = editor('a\n\nb');
        const second = ed.getBody().lastElementChild;
        ed.insertContent = (html) => {
            second.insertAdjacentHTML('beforebegin', html + '<div data-mce-bogus="all"></div>');
        };
        const done = Commands.openFormula(ed, 'am-block', strings);
        d.resolve({kind: 'am-block', source: 'y=1'});
        await done;
        expect(ed.range.startContainer).toBe(second);
        // Not inserted at all (another plugin refused the content): no caret to place.
        const ed2 = editor('a');
        ed2.insertContent = () => undefined;
        const refused = Commands.openFormula(ed2, 'am-inline', strings);
        d.resolve({kind: 'am-inline', source: 'y'});
        await refused;
        expect(ed2.range).toBeUndefined();
        expect(ed2.notices).toEqual([]);
        // Something else than a paragraph behind it: a new paragraph for the caret.
        const ed3 = editor('a');
        ed3.insertContent = (html) => {
            ed3.getBody().insertAdjacentHTML('beforeend', html + '<ul><li>x</li></ul>');
        };
        const list = Commands.openFormula(ed3, 'am-block', strings);
        d.resolve({kind: 'am-block', source: 'y=1'});
        await list;
        expect(ed3.range.startContainer.tagName).toBe('P');
        expect(ed3.range.startContainer.nextSibling.tagName).toBe('UL');
    });

    test('a read-only editor opens nothing; an object without its data opens as an empty formula', async() => {
        const ed = editor('a `x` b');
        ed.mode = {isReadOnly: () => true};
        await Commands.openFormula(ed, 'am-inline', strings);
        expect(d.specs).toEqual([]);
        ed.mode = {isReadOnly: () => false};
        ed.getElement().removeAttribute('data-sme-slot');
        const obj = ed.getBody().querySelector('.sme-formula');
        obj.removeAttribute('data-sme-id');
        obj.removeAttribute('data-sme-source');
        ed.selection.select(obj);
        const done = Commands.openFormula(ed, 'am-inline', strings);
        expect(d.specs[0]).toEqual({kind: 'am-inline', source: '', slot: ''});
        d.resolve(null);
        await done;
        expect(ed.focused).toBe(1);
        expect(ed.getBody().contains(obj)).toBe(true);
    });

    test('the dialog fails: the reason, without one an empty place, and nothing for an editor that is gone', async() => {
        const ed = editor('a');
        const fail = async(error) => {
            const done = Commands.openFormula(ed, 'am-inline', strings);
            d.reject(error);
            await done;
        };
        await fail({reason: 'unavailable'});
        await fail({reason: 'kind'});
        await fail(undefined);
        expect(ed.notices).toEqual(['unavailable', 'cannot kind', 'cannot ']);
        const done = Commands.openFormula(ed, 'am-inline', strings);
        ed.removed = true;
        d.reject({reason: 'unavailable'});
        await done;
        expect(ed.notices.length).toBe(3);
    });

    test('the setup: buttons, menu items, double click and Enter on a formula, only in a free-text answer', async() => {
        const texts = ['Formula', 'Display formula', 'cannot {$a}', 'unavailable', 'changed'];
        Commands = load('tiny_commands', {
            'core/str': {getStrings: () => Promise.resolve(texts)},
            'editor_tiny/options': {getPluginOptionName: (p, o) => p + ':' + o},
            'local_stackmatheditor/formula_dialog': d.module,
        });
        const setup = await Commands.getSetup();
        const ed = editor('a `x` b');
        const buttons = {};
        const items = {};
        const icons = [];
        const handlers = {};
        let freetext = false;
        ed.options = {get: () => freetext};
        ed.ui = {registry: {
            addIcon: (name) => icons.push(name),
            addToggleButton: (name, spec) => {
                buttons[name] = spec;
            },
            addMenuItem: (name, spec) => {
                items[name] = spec;
            },
        }};
        ed.on = (name, fn) => {
            handlers[name] = (handlers[name] || []).concat(fn);
        };
        ed.off = (name, fn) => {
            handlers[name] = handlers[name].filter((f) => f !== fn);
        };
        setup(ed);
        expect(icons).toEqual([]);
        freetext = true;
        setup(ed);
        expect(icons.length).toBe(2);
        const [inline, block] = Object.values(buttons);
        expect([inline.text, block.text]).toEqual(['Formula', 'Display formula']);

        // The button is pressed in where the cursor is in a formula of its kind.
        const active = [];
        const off = inline.onSetup({setActive: (on) => active.push(on)});
        block.onSetup({setActive: (on) => active.push(on)});
        const change = () => handlers.NodeChange.forEach((fn) => fn());
        change();
        const obj = ed.getBody().querySelector('.sme-formula');
        ed.selection.select(obj);
        change();
        expect(active).toEqual([false, false, true, false]);
        off();
        expect(handlers.NodeChange.length).toBe(1);

        const finish = async() => {
            d.resolve(null);
            await Promise.resolve();
        };
        inline.onAction();
        await finish();
        block.onAction();
        await finish();
        Object.values(items).forEach((item) => item.onAction());
        await finish();
        expect(d.specs.length).toBe(4);

        const event = (more) => Object.assign({prevented: 0, preventDefault() {
            this.prevented++;
        }}, more);
        let e = event({target: obj});
        handlers.dblclick[0](e);
        expect([e.prevented, d.specs.length]).toEqual([1, 5]);
        await finish();
        // The body is reported as the target, the object is selected.
        e = event({target: ed.getBody()});
        handlers.dblclick[0](e);
        expect([e.prevented, d.specs.length]).toEqual([1, 6]);
        await finish();
        for (const more of [{key: 'a'}, {key: 'Enter', shiftKey: true}, {key: 'Enter', altKey: true},
            {key: 'Enter', ctrlKey: true}, {key: 'Enter', metaKey: true}]) {
            e = event(more);
            handlers.keydown[0](e);
            expect(e.prevented).toBe(0);
        }
        e = event({key: 'Enter'});
        handlers.keydown[0](e);
        expect([e.prevented, d.specs.length]).toEqual([1, 7]);
        await finish();
        // In prose neither opens anything.
        ed.selection.select(ed.getBody().firstElementChild);
        e = event({target: ed.getBody().firstElementChild, key: 'Enter'});
        handlers.dblclick[0](e);
        handlers.keydown[0](e);
        ed.selection.getNode = () => null;
        handlers.keydown[0](e);
        expect([e.prevented, d.specs.length]).toEqual([0, 7]);
    });
});
