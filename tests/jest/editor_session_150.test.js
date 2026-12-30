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
 * One editor and its input method (1.5): what a surface is told, what happens when it fails, undo with the
 * keyboard, and a formula a method proposes (the way in for handwriting and photo in 1.6).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {modules, editor, definitions} = require('./method_harness');

let mods;

beforeEach(() => {
    document.body.innerHTML = '';
    mods = modules();
});

/**
 * A method that writes down what it is told.
 *
 * @param {Object} [parts] Functions of the surface to replace.
 * @returns {{log: Array, host: ?Object, create: Function}}
 */
function probe(parts = {}) {
    const it = {log: [], host: null};
    it.create = (host) => {
        it.host = host;
        const surface = {};
        ['attach', 'update', 'detach', 'destroy'].forEach((name) => {
            surface[name] = (argument) => it.log.push(argument ? [name, argument] : name);
        });
        return Object.assign(surface, parts);
    };
    return it;
}

/**
 * An editor with the test method "probe".
 *
 * @param {Object} method Module.
 * @param {Object} [spec] Session overrides.
 * @param {Object} [more] Other overrides of editor().
 * @returns {Object} Editor.
 */
function withProbe(method, spec = {}, more = {}) {
    mods.input_methods.register('probe', method, {label: 'Probe', strings: {hello: 'Hello'}, config: {a: 1}});
    return editor(mods, Object.assign({session: Object.assign({methods: ['probe', 'softkeyboard'], start: 'probe'}, spec)}, more));
}

const names = (log) => log.map((entry) => (Array.isArray(entry) ? entry[0] : entry));
const later = () => new Promise((resolve) => setTimeout(resolve, 5));

test('the host is all a surface gets', () => {
    const method = probe();
    withProbe(method, {variables: {first: ['t'], second: []}, comma: true});
    expect(Object.keys(method.host).sort()).toEqual(['box', 'comma', 'config', 'execute', 'focus', 'groups', 'keyboard', 'name',
        'place', 'propose', 'state', 'strings', 'variableLabel', 'variables']);
    expect(method.host).toMatchObject({name: 'probe', strings: {hello: 'Hello'}, config: {a: 1}, comma: true});
    // No LaTeX and nothing of MathQuill in the symbols.
    expect(Object.keys(method.host.groups[0].elements[0]).sort())
        .toEqual(['face', 'glyph', 'html', 'id', 'label', 'opens', 'text', 'tooltip', 'wraps']);
    expect(method.host.variableLabel('phi_res_1')).toEqual({base: 'φ', index: 'res_1'});
    expect(method.host.variableLabel('Kosten')).toEqual({base: 'Kosten', index: ''});
    expect(method.host.box()).toHaveProperty('bottom');
});

test('focus: attached once, one surface on the page, detached when the focus is gone', async () => {
    const method = probe();
    const it = withProbe(method);
    method.log.length = 0;
    it.field.focus();
    expect(names(method.log)).toEqual(expect.arrayContaining(['attach', 'update']));
    expect(names(method.log).filter((name) => name === 'attach')).toHaveLength(1);
    const second = probe();
    const other = withProbe(second);
    other.field.focus();
    expect(names(method.log)).toContain('detach');
    expect(names(second.log)).toContain('attach');
    const keep = document.createElement('button');
    keep.className = 'sme-method-keep';
    document.body.appendChild(keep);
    keep.focus();
    await later();
    expect(names(second.log)).not.toContain('detach');
    other.field.focus();
    other.field.blur();
    await later();
    expect(names(second.log)).toContain('detach');
    method.host.focus();
    expect(it.session.has(document.activeElement)).toBe(true);
    expect(it.session.has(null)).toBe(false);
});

test('an editor that is taken off the page with its question loses its surface, also where no focus event says so', async() => {
    const method = probe();
    const it = withProbe(method);
    it.field.focus();
    // Something else on the page changes: nothing happens.
    document.body.appendChild(document.createElement('p'));
    await later();
    expect(names(method.log)).not.toContain('detach');
    it.wrap.remove();
    await later();
    expect(names(method.log).filter((name) => name === 'detach')).toHaveLength(1);
    // Put back, it is an editor as before.
    document.body.appendChild(it.wrap);
    it.field.blur();
    it.field.focus();
    expect(names(method.log).slice(-2)).toEqual(['attach', 'update']);
});

test('another method: the first one is gone, the page is told, the answer stays', () => {
    const method = probe();
    const it = withProbe(method, {}, {latex: 'x+1'});
    const heard = [];
    document.addEventListener('stackmatheditor:method', (event) => heard.push(event.detail), {once: true});
    it.field.focus();
    const done = jest.fn();
    it.session.choose('softkeyboard', done);
    expect(done).toHaveBeenCalledWith('softkeyboard');
    expect(names(method.log).slice(-2)).toEqual(['detach', 'destroy']);
    expect(it.wrap.querySelectorAll('.sme-toolbar')).toHaveLength(1);
    expect(heard).toEqual([{source: 'local_stackmatheditor', name: 'q1:1_ans1', method: 'softkeyboard', previous: 'probe',
        reason: 'choice'}]);
    expect(it.latex()).toBe('x+1');
    it.session.choose('probe');
    expect(it.session.method()).toBe('probe');
    expect(it.wrap.querySelector('.sme-toolbar')).toBeNull();
});

describe('a method that fails', () => {
    const breaks = () => {
        throw new Error('broken');
    };

    test.each([
        ['when it starts', {create: breaks}],
        ['because its module is no module', {}],
        ['when the focus comes', probe({attach: breaks})],
        ['when it is told something', probe({update: breaks})],
        ['when it goes', probe({detach: breaks, destroy: breaks})],
    ])('%s: the toolbar takes over, the answer stays', (when, method) => {
        const it = withProbe(method, {}, {defs: definitions({strings: {
            // eslint-disable-next-line camelcase
            inputmethod_failed: '{a} does not work.'
        }}), latex: 'x+1'});
        const changed = jest.fn();
        it.session.onchange = changed;
        it.field.focus();
        it.session.changed();
        it.session.leave();
        expect(it.session.method()).toBe('softkeyboard');
        expect(it.wrap.querySelectorAll('.sme-toolbar')).toHaveLength(1);
        expect(it.latex()).toBe('x+1');
        expect(it.gaveUp).toBeUndefined();
        // The other fields of the page do not try it again.
        expect(mods.input_methods.get('probe')).toBeNull();
        it.session.choose('probe');
        expect(it.session.method()).toBe('softkeyboard');
        expect(it.wrap.querySelector('.sme-method-note').textContent).toBe('Probe does not work.');
        expect(it.wrap.querySelectorAll('.sme-method-note')).toHaveLength(1);
        expect(changed).toHaveBeenCalledWith('softkeyboard');
    });

    test('before the editor is on the page: it is said as soon as there is a place', () => {
        const it = withProbe({create: breaks});
        expect(it.wrap.querySelectorAll('.sme-method-note')).toHaveLength(1);
    });

    test('where the toolbar is not allowed the STACK input comes back', () => {
        const method = probe({attach: breaks});
        const it = withProbe(method, {methods: ['probe']});
        const heard = [];
        it.input.addEventListener('stackmatheditor:method', (event) => heard.push(event.detail.method));
        it.field.focus();
        expect(it.gaveUp).toBe(true);
        expect(it.session.method()).toBe('');
        expect(heard).toEqual(['none']);
    });

    test('and the toolbar itself fails', () => {
        mods.input_methods.register('softkeyboard', {create: breaks});
        const it = withProbe(probe({attach: breaks}));
        it.field.focus();
        expect(it.gaveUp).toBe(true);
    });
});

test('undo and redo with the keyboard, in the fields of the editor only', () => {
    const it = editor(mods, {latex: 'x'});
    const textarea = it.field.el().querySelector('textarea');
    const press = (key, more, target = textarea) => {
        const event = new window.KeyboardEvent('keydown', Object.assign({key, bubbles: true, cancelable: true}, more));
        target.dispatchEvent(event);
        return event.defaultPrevented;
    };
    it.run({type: 'text', text: '1'});
    const typed = it.latex();
    expect(press('z', {ctrlKey: true})).toBe(true);
    expect(it.latex()).toBe('x');
    press('y', {ctrlKey: true});
    expect(it.latex()).toBe(typed);
    press('z', {metaKey: true});
    press('Z', {metaKey: true, shiftKey: true});
    expect(it.latex()).toBe(typed);
    press('z', {ctrlKey: true, altKey: true});
    press('z', {ctrlKey: true}, it.wrap);
    expect(it.latex()).toBe(typed);
});

test('the arrow keys leave a line for the next one where nothing is above or below', () => {
    const moved = [];
    const it = editor(mods, {adapter: {rows: {state: () => ({}), run: () => false, move: (step) => moved.push(step)}}, latex: 'x'});
    const textarea = it.field.el().querySelector('textarea');
    ['ArrowUp', 'ArrowDown', 'ArrowLeft'].forEach((key) => {
        textarea.dispatchEvent(new window.KeyboardEvent('keydown', {key, bubbles: true, cancelable: true}));
    });
    expect(moved).toEqual([-1, 1]);
});

test('the keyboard of the device is kept away, in new fields too, and comes back', () => {
    const method = probe();
    const it = withProbe(method);
    const textarea = it.field.el().querySelector('textarea');
    method.host.keyboard(false);
    expect(textarea.getAttribute('inputmode')).toBe('none');
    const span = document.createElement('span');
    it.wrap.appendChild(span);
    const second = window.MathQuill.getInterface(2).MathField(span);
    it.session.add(second);
    expect(second.el().querySelector('textarea').getAttribute('inputmode')).toBe('none');
    it.field.focus();
    method.log.length = 0;
    method.host.keyboard(true);
    expect(textarea.hasAttribute('inputmode')).toBe(false);
    expect(document.activeElement).toBe(textarea);
    expect(names(method.log)).not.toContain('detach');
    method.host.keyboard(false);
    it.session.choose('softkeyboard');
    expect(textarea.hasAttribute('inputmode')).toBe(false);
});

test('a change from outside is a step of its own; a closed editor stays closed', () => {
    const method = probe();
    const it = withProbe(method, {}, {latex: 'x'});
    it.run({type: 'text', text: '+1'});
    it.field.latex('y');
    it.session.adopted();
    it.run({type: 'edit', action: 'undo'});
    expect(it.latex()).toBe('x+1');
    it.session.close(false);
    expect(it.session.method()).toBe('probe');
    it.session.close(true);
    method.log.length = 0;
    it.field.focus();
    it.session.choose('softkeyboard');
    expect(method.log).toEqual([]);
    expect(it.wrap.querySelector('.sme-toolbar')).toBeNull();
});

describe('a proposed formula', () => {
    const strings = {};
    ['title', 'apply', 'discard', 'unsure', 'empty'].forEach((key) => {
        strings[`proposal_${key}`] = key;
    });

    /**
     * An editor whose method proposes something.
     *
     * @returns {Object} {it, host, panel(), click(name)}.
     */
    function proposing() {
        const method = probe();
        const named = jest.fn();
        const it = withProbe(method, {name: named}, {defs: definitions({strings}), latex: 'x+1'});
        const panel = () => it.wrap.querySelector('.sme-proposal');
        return {it, named, host: method.host, panel, click: (name) => panel().querySelector(`.sme-proposal-${name}`).click()};
    }

    test('goes into the answer only when the student confirms it, as one step', () => {
        const {it, host, panel, click, named} = proposing();
        expect(host.propose('\\frac{1}{2}', true)).toEqual({ok: true, reason: ''});
        expect(it.latex()).toBe('x+1');
        expect(named).toHaveBeenCalledTimes(1);
        expect(panel().getAttribute('role')).toBe('group');
        expect(document.getElementById(panel().getAttribute('aria-labelledby')).textContent).toBe('title');
        expect(panel().querySelector('.sme-proposal-note').textContent).toBe('');
        click('apply');
        expect(it.latex()).toBe('\\frac{1}{2}');
        expect(panel()).toBeNull();
        it.run({type: 'edit', action: 'undo'});
        expect(it.latex()).toBe('x+1');
    });

    test('can be discarded, with Escape too; a new one replaces the old one', () => {
        const {it, host, panel, click} = proposing();
        host.propose('a', false);
        expect(panel().querySelector('.sme-proposal-note').textContent).toBe('unsure');
        host.propose('b', false);
        expect(it.wrap.querySelectorAll('.sme-proposal')).toHaveLength(1);
        click('discard');
        expect(panel()).toBeNull();
        host.propose('c', true);
        panel().dispatchEvent(new window.KeyboardEvent('keydown', {key: 'a', bubbles: true}));
        expect(panel()).not.toBeNull();
        panel().dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        expect(panel()).toBeNull();
        host.propose('d', true);
        it.session.close(false);
        expect(panel()).toBeNull();
        expect(it.latex()).toBe('x+1');
    });

    test('nothing is applied when it is empty or the answer was locked meanwhile', () => {
        const {it, host, panel, click} = proposing();
        host.propose('', true);
        click('apply');
        expect(panel().querySelector('.sme-proposal-note').textContent).toBe('empty');
        host.propose('y', true);
        it.lockedNow = true;
        click('apply');
        expect(it.latex()).toBe('x+1');
        expect(host.propose('y', true)).toEqual({ok: false, reason: 'locked'});
    });
});

test('a typed character that is the symbol of a template starts it (#106)', () => {
    const it = editor(mods);
    const textarea = it.field.el().querySelector('textarea');
    const type = (data, inputType = 'insertText') => {
        const event = new window.InputEvent('beforeinput', {data, inputType, bubbles: true, cancelable: true});
        textarea.dispatchEvent(event);
        return event.defaultPrevented;
    };
    expect(type('∫')).toBe(true);
    expect(it.latex()).toContain('\\int');
    expect(type('a')).toBe(false);
    expect(type('∫', 'insertCompositionText')).toBe(false);
});
