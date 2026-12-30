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
/**
 * #154: an editor takes the place of a STACK input completely, or not at all.
 * #153 AK03: a toolbar built from a defective configuration.
 *
 * The real modules with the real bundled MathQuill and jQuery in jsdom, as in
 * visible_value_100_101.test.js; one step of the mount is made to throw. Asserted is what the
 * student and STACK have: the original input shown, enabled, with its value; nothing of the editor
 * left - no wrapper, no flush callback, no listener that writes -; and the next input of the page
 * with a working editor of its own.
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

const strStub = {
    // eslint-disable-next-line camelcase
    get_string: () => Promise.resolve(''),
    // eslint-disable-next-line camelcase
    get_strings: (list) => Promise.resolve(list.map(() => '')),
};
// The text as the server delivers it (definitions::get_js_strings()).
const NOTICE = /\$string\['mount_failed'\] = '([^']+)';/.exec(
    fs.readFileSync(path.resolve(__dirname, '..', '..', 'lang', 'en', 'local_stackmatheditor.php'), 'utf8'))[1];
const HIDDEN = 'sme-original-hidden';

let Bridge;
let Toggle;
let SafeMount;
let modules;
let log;

/**
 * Fresh modules sharing one bridge, as RequireJS gives a page.
 *
 * @param {Object} [replace] Module name => replacement, for a step that fails.
 */
function loadModules(replace = {}) {
    Bridge = loadAmd('stack_bridge');
    Toggle = loadAmd('editor_toggle');
    SafeMount = loadAmd('safe_mount', {'local_stackmatheditor/editor_toggle': Toggle});
    const deps = Object.assign({
        'jquery': $,
        'core/str': strStub,
        // Opened only on request; not under test here.
        'local_stackmatheditor/formula_dialog': {register: () => undefined},
        'local_stackmatheditor/hold_dialog': {decide: () => Promise.resolve(false)},
        'local_stackmatheditor/stack_bridge': Bridge,
        'local_stackmatheditor/editor_toggle': Toggle,
        'local_stackmatheditor/safe_mount': SafeMount,
    }, replace);
    modules = {
        input: loadAmd('input_fields', deps),
        textarea: loadAmd('textarea_fields', deps),
        freetext: loadAmd('freetext_fields', deps),
        toolbar: loadAmd('toolbar', deps),
    };
}

/**
 * A MathQuill interface whose fields fail at a chosen moment.
 *
 * @param {Object} when {construct: n} throws while making the n-th field (1-based); {latex: n} throws
 *     when the n-th field is given content; {latexAfter: () => boolean} while that is true.
 * @returns {Object} Interface 2 look-alike.
 */
function failingMathQuill(when) {
    const real = window.MathQuill.getInterface(2);
    let made = 0;
    const MQ = Object.create(real);
    MQ.MathField = (el, options) => {
        made++;
        const nth = made;
        if (when.construct === nth) {
            // As far as a real field may get: something is in the page already.
            el.className = 'mq-editable-field half-built';
            throw new Error('MathField failed');
        }
        const field = real.MathField(el, options);
        const latex = field.latex.bind(field);
        field.latex = (...args) => {
            if (args.length && (when.latex === nth || (when.latexAfter && when.latexAfter()))) {
                throw new Error('latex() failed');
            }
            return latex(...args);
        };
        return field;
    };
    return MQ;
}

/** Toolbar groups as the server delivers them, two buttons each. */
const GROUPS = ['basic_operators', 'power_root', 'brackets', 'logic', 'vector_products'];

/**
 * The definitions of the page: the exported fixture, with toolbar groups and the notice.
 *
 * @returns {Object} Definitions.
 */
function definitions() {
    const elementGroups = {};
    GROUPS.forEach((key) => {
        elementGroups[key] = {label: key, elements: [{display: '+', write: '+'}, {display: '-', write: '-'}]};
    });
    // eslint-disable-next-line camelcase
    return Object.assign(loadDefinitions(), {elementGroups, strings: {mount_failed: NOTICE}});
}

/**
 * The shared context mathquill_init builds.
 *
 * @param {Object} [more] Overrides.
 * @returns {Object} Context.
 */
function context(more = {}) {
    return Object.assign({
        MQ: window.MathQuill.getInterface(2),
        defs: definitions(),
        slotConfigs: {},
        // eslint-disable-next-line camelcase
        instanceDefaults: {basic_operators: true},
        slotVarModes: {},
        instanceVarMode: 'stack',
        isCommaDecimal: () => false,
        localeComma: false,
        extractSlot: (name) => {
            const m = (name || '').match(/:(\d+)_/);
            return m ? parseInt(m[1], 10) : 0;
        },
        slotEnabled: null,
        defaultEnabled: true,
        maxDimension: 5,
        slotMaxDimension: {},
        dbg: (msg) => log.push(msg),
    }, more);
}

const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Every moment at which an input was hidden, and what its editor showed then.
 *
 * @param {HTMLElement} input Original input.
 * @returns {Object[]} Filled as it happens: {marker, building, latex: string[]}.
 */
function watchHiding(input) {
    const moments = [];
    const add = input.classList.add.bind(input.classList);
    input.classList.add = (...names) => {
        add(...names);
        if (names.includes(HIDDEN)) {
            const que = input.closest('.que');
            moments.push({
                marker: input.getAttribute('data-sme-init'),
                building: que.querySelectorAll('.sme-mounting').length,
                latex: Array.from(que.querySelectorAll('.mq-editable-field'))
                    .map((el) => window.MathQuill.getInterface(2)(el).latex()),
            });
        }
    };
    return moments;
}

/** Turn the editor switch of a question, as a click does. */
const turn = (input, on) => {
    const box = input.closest('.que').querySelector('.sme-toggle-input');
    expect(box.checked).toBe(!on);
    box.checked = on;
    box.dispatchEvent(new Event('change'));
};

/**
 * The page: one response form with STACK inputs, one question each.
 *
 * @param {string[]} inputs Markup of the inputs.
 * @returns {HTMLElement[]} The inputs.
 */
function page(inputs) {
    document.body.innerHTML = '<form id="responseform">' + inputs.map((html, i) =>
        `<div class="que stack" id="que${i + 1}"><p id="label${i + 1}">Question</p>${html}`
        + `<button type="submit" name="q1:${i + 1}_-submit">Check</button></div>`).join('') + '</form>';
    document.getElementById('responseform').addEventListener('submit', (e) => e.preventDefault());
    return Array.from(document.querySelectorAll('[name*="_ans1"]'));
}

const algebraic = (slot, value) =>
    `<input type="text" name="q1:${slot}_ans1" id="q1:${slot}_ans1" value="${value}" data-stack-input-type="algebraic"`
    + ` aria-describedby="label${slot}">`;
const textarea = (slot, value) =>
    `<textarea name="q1:${slot}_ans1" id="q1:${slot}_ans1" data-stack-input-type="textarea" aria-describedby="label${slot}">`
    + `${value}</textarea>`;

/**
 * Attach the modules to the page; multi-line answers first, so that the first field made is always
 * that of the first question.
 *
 * @param {Object} ctx Context.
 */
function attachAll(ctx) {
    modules.textarea.attach(ctx);
    modules.input.attach(ctx);
}

/**
 * The original input is the student's field again, and nothing of the editor is left.
 *
 * @param {HTMLElement} input Original input.
 * @param {string} value Expected value.
 */
function expectNative(input, value) {
    const que = input.closest('.que');
    expect(input.classList.contains(HIDDEN)).toBe(false);
    expect(input.disabled || input.readOnly || input.hidden).toBe(false);
    expect(input.value).toBe(value);
    expect(input.getAttribute('data-sme-init')).toBe('failed');
    expect(que.querySelectorAll('.sme-input-wrap, .sme-equiv-wrap, .sme-toolbar, .mq-editable-field, .sme-toggle').length).toBe(0);
    // Told once, in the student's language, connected to the field, without the answer.
    const notices = que.querySelectorAll('.sme-mount-notice');
    expect(notices.length).toBe(1);
    expect(notices[0].textContent).toBe(NOTICE);
    expect(notices[0].getAttribute('role')).toBe('status');
    expect(input.getAttribute('aria-describedby').split(' ')).toEqual([input.closest('.que').querySelector('p').id, notices[0].id]);
}

/**
 * The input has a running editor that writes into it.
 *
 * @param {HTMLElement} input Original input.
 * @param {string} latex Typed content.
 * @param {string} expected Resulting value.
 */
async function expectEditorWorks(input, latex, expected) {
    expect(input.classList.contains(HIDDEN)).toBe(true);
    expect(input.getAttribute('data-sme-init')).toBe('1');
    const root = input.closest('.que').querySelector('.mq-editable-field');
    const field = window.MathQuill.getInterface(2)(root);
    field.latex(latex);
    await settle();
    expect(input.value).toBe(expected);
    expect(input.closest('.que').querySelectorAll('.sme-mount-notice').length).toBe(0);
}

/**
 * The student goes on in the original input: what is typed is what Check submits.
 *
 * @param {HTMLElement} input Original input.
 * @param {string} typed New answer.
 */
async function typeAndCheck(input, typed) {
    input.value = typed;
    input.dispatchEvent(new Event('input', {bubbles: true}));
    input.dispatchEvent(new Event('change', {bubbles: true}));
    await settle(50);
    const button = input.closest('.que').querySelector('button[name$="_-submit"]');
    button.dispatchEvent(new Event('pointerdown', {bubbles: true}));
    button.click();
    await settle(50);
    expect(input.value).toBe(typed);
}

beforeEach(() => {
    window.localStorage.clear();
    log = [];
    loadModules();
});

describe('#154 AK01/AK02: a step of the mount fails', () => {
    // The failing field is the first one made; the other question's editor comes after it.
    const single = {
        'one-line input, empty': [algebraic, '', {construct: 1}],
        'one-line input with an answer': [algebraic, 'x^2/2', {construct: 1}],
        'one-line input, the answer cannot be drawn': [algebraic, 'x^2/2', {latex: 1}],
        'relation system, first row': [algebraic, '(x=1) nounand (y=2)', {construct: 1}],
        'relation system, second row': [algebraic, '(x=1) nounand (y=2)', {construct: 2}],
        'relation system, a row cannot be drawn': [algebraic, '(x=1) nounand (y=2)', {latex: 2}],
        'textarea, empty': [textarea, '', {construct: 1}],
        'textarea, second line': [textarea, 'x=1\nx=2\nx=3', {construct: 2}],
        'textarea, a line cannot be drawn': [textarea, 'x=1\nx=2', {latex: 2}],
    };
    test.each(Object.entries(single))('%s', async(name, [markup, value, when]) => {
        const [input, other] = page([markup(1, value), algebraic(2, '')]);
        const events = [];
        ['input', 'change', 'stackmatheditor:input'].forEach((type) => input.addEventListener(type, () => events.push(type)));

        attachAll(context({MQ: failingMathQuill(when)}));
        await settle();

        expectNative(input, value);
        // Nothing was written and STACK was not asked to validate.
        expect(events).toEqual([]);
        // One editor on the page, one flush callback: the other question's.
        expect(Bridge.registeredCount()).toBe(1);
        await expectEditorWorks(other, 'a+b', 'a+b');
        await typeAndCheck(input, 'sin(x)');
        expect(events).toEqual(['input', 'change']);
        expect(log.join('\n')).toContain('Editor of q1:1_ans1 not available');
    });

    // Later steps than MathQuill: each module call the mount makes after the field stands.
    const steps = [
        ['touch_select', 'attach', algebraic], ['touch_select', 'attach', textarea],
        ['text_commit', 'attach', algebraic], ['editor_session', 'create', algebraic],
        ['editor_session', 'create', textarea], ['text_commit', 'attach', textarea],
    ];
    test.each(steps)('%s.%s() throws (%#)', async(module, method, markup) => {
        const [input] = page([markup(1, 'x+1')]);
        const own = {'jquery': $, 'core/str': strStub};
        const broken = Object.assign({}, loadAmd(module, own), {
            [method]: () => {
                throw new Error('broken step');
            },
        });
        loadModules({['local_stackmatheditor/' + module]: broken});
        attachAll(context());
        await settle();
        expectNative(input, 'x+1');
        expect(Bridge.registeredCount()).toBe(0);
        await typeAndCheck(input, 'x+2');
    });

    test('the switch cannot be made: native field, for one line and for a system', async() => {
        const [one, system] = page([algebraic(1, 'x'), algebraic(2, '(x=1) nounand (y=2)')]);
        const real = loadAmd('editor_toggle');
        const broken = Object.assign({}, real, {
            create: () => {
                throw new Error('no switch');
            },
        });
        loadModules({'local_stackmatheditor/editor_toggle': broken});
        attachAll(context());
        await settle();
        expectNative(one, 'x');
        expectNative(system, '(x=1) nounand (y=2)');
        expect(Bridge.registeredCount()).toBe(0);
    });

    test('a value written while the editor was built is taken back, one written later is not', async() => {
        const [input] = page([algebraic(1, 'x+1')]);
        const ctx = context();
        const standing = SafeMount.mount(input, ctx, () => {
            input.value = 'half converted';
            throw new Error('late step');
        });
        expect(standing).toBe(false);
        expectNative(input, 'x+1');

        const [second] = page([algebraic(1, 'x+1')]);
        let mount;
        expect(SafeMount.mount(second, ctx, (m) => {
            mount = m;
        })).toBe(true);
        second.value = 'typed by the student';
        mount.fail(new Error('later'));
        expect(second.value).toBe('typed by the student');
        // Failing twice changes nothing more.
        mount.fail(new Error('again'));
        expect(document.querySelectorAll('.sme-mount-notice').length).toBe(1);
        expect(mount.guard(() => 'ran')()).toBe(false);
    });

    test('an undo step that throws does not keep the others', () => {
        const [input] = page([algebraic(1, '')]);
        const done = [];
        SafeMount.mount(input, context(), (mount) => {
            mount.undo(() => done.push('first'));
            mount.undo(() => {
                throw new Error('cannot undo');
            });
            mount.undo(() => done.push('last'));
            throw new Error('fail');
        });
        expect(done).toEqual(['last', 'first']);
        expect(input.classList.contains(HIDDEN)).toBe(false);
    });
});

describe('#154 AK02: after a failure', () => {
    test('the page changes: no second try, no second notice; a question rendered anew gets its editor', async() => {
        const [input] = page([algebraic(1, 'x')]);
        const ctx = context({MQ: failingMathQuill({construct: 1})});
        modules.input.init(ctx);
        await settle();
        expectNative(input, 'x');
        document.body.appendChild(document.createElement('div'));
        await settle();
        modules.input.attach(ctx);
        expectNative(input, 'x');

        const que = document.createElement('div');
        que.className = 'que stack';
        que.innerHTML = algebraic(3, '');
        document.getElementById('responseform').appendChild(que);
        await settle();
        await expectEditorWorks(que.querySelector('[name="q1:3_ans1"]'), 'c', 'c');
    });

    test('a running editor that cannot show a script\'s value gives the field back, with that value', async() => {
        let broken = false;
        for (const [markup, before, after] of [[algebraic, 'x', 'y^2'], [textarea, 'x=1', 'x=2\nx=3']]) {
            broken = false;
            const [input] = page([markup(1, before)]);
            attachAll(context({MQ: failingMathQuill({latexAfter: () => broken})}));
            await settle();
            expect(input.classList.contains(HIDDEN)).toBe(true);
            broken = true;
            input.value = after;
            input.dispatchEvent(new Event('change'));
            await settle();
            expectNative(input, after);
            expect(Bridge.registeredCount()).toBe(0);
        }
    });

    test('switching the editor back on fails: the field stays, with what was typed there', async() => {
        let broken = false;
        for (const [markup, before] of [[algebraic, 'x'], [algebraic, '(x=1) nounand (y=2)'], [textarea, 'x=1']]) {
            broken = false;
            const [input] = page([markup(1, before)]);
            attachAll(context({MQ: failingMathQuill({latexAfter: () => broken})}));
            await settle();
            const box = document.querySelector('.sme-toggle-input');
            box.checked = false;
            box.dispatchEvent(new Event('change'));
            expect(input.classList.contains(HIDDEN)).toBe(false);
            input.value = markup === textarea ? 'x=5' : '(x=5) nounand (y=6)';
            const typed = input.value;
            broken = true;
            box.checked = true;
            box.dispatchEvent(new Event('change'));
            await settle();
            expectNative(input, typed);
        }
    });

    test('the focus goes from the failed editor to the field', async() => {
        const [input] = page([algebraic(1, 'x')]);
        let mount;
        const inside = document.createElement('button');
        const wrap = document.createElement('div');
        wrap.appendChild(inside);
        SafeMount.mount(input, context(), (m) => {
            mount = m;
            input.before(wrap);
            m.own(wrap);
        });
        inside.focus();
        mount.fail(new Error('x'));
        expect(document.activeElement).toBe(input);
        expect(wrap.isConnected).toBe(false);
    });

    test('an input that left the page is not told anything', () => {
        const input = document.createElement('input');
        SafeMount.mount(input, context({defs: null}), () => {
            throw new Error('x');
        });
        expect(input.getAttribute('data-sme-init')).toBe('failed');
        expect(input.hasAttribute('aria-describedby')).toBe(false);
    });
});

describe('#154 AK01/AK02: MathQuill draws nothing of the answer and does not say so', () => {
    /**
     * A MathQuill interface that ignores content without an error, as it does with LaTeX it cannot parse.
     *
     * @param {Function} ignores (n-th field, n-th content of that field) => boolean.
     * @returns {Object} Interface 2 look-alike.
     */
    function silentMathQuill(ignores) {
        const real = window.MathQuill.getInterface(2);
        let made = 0;
        return Object.assign(Object.create(real), {
            MathField: (el, options) => {
                const nth = ++made;
                const field = real.MathField(el, options);
                const latex = field.latex.bind(field);
                let given = 0;
                field.latex = (...args) => latex(...(args.length && args[0] && ignores(nth, ++given) ? [''] : args));
                return field;
            },
        });
    }

    // Stored answers a student can have: typed without JavaScript, or into a field without an editor.
    // MathQuill's parser refuses what they convert to.
    const answers = {
        'one line, an exponent is missing': [algebraic, 'x^'],
        'one line, a backslash': [algebraic, 'a\\b'],
        'one line, an open set': [algebraic, '1+{2'],
        'relation system, second row': [algebraic, '(x=1) nounand (y=2^)'],
        'textarea, second line': [textarea, 'x=1\nx=2^\nx=3'],
    };
    test.each(Object.entries(answers).flatMap(([name, [markup, value]]) => [
        [name, 'no switch', false, markup, value], [name, 'with the switch', true, markup, value],
    ]))('%s, %s', async(name, how, maySwitch, markup, value) => {
        const [input, other] = page([markup(1, value), algebraic(2, 'c')]);
        const events = [];
        ['input', 'change', 'stackmatheditor:input'].forEach((type) => input.addEventListener(type, () => events.push(type)));
        const hidden = watchHiding(input);

        attachAll(context(maySwitch ? {} : {defaultInputMethods: {allowed: ['softkeyboard'], start: 'softkeyboard'}}));
        await settle();

        expectNative(input, value);
        // Not for a moment either.
        expect(hidden).toEqual([]);
        expect(events).toEqual([]);
        // No flush callback is left: Check sends what the student sees.
        expect(Bridge.registeredCount()).toBe(1);
        await expectEditorWorks(other, 'a+b', 'a+b');
        await typeAndCheck(input, 'x^2');
        expect(log.join('\n')).toContain('Editor of q1:1_ans1 not available');
        // The reason in the log is no answer.
        expect(log.filter((line) => line.includes('not available')).join()).not.toContain(value);
    });

    test.each([
        ['one line', algebraic, 'x^2/2', 1], ['system', algebraic, '(x=1) nounand (y=2)', 2], ['lines', textarea, 'x=1\nx=2', 2],
    ])('%s: the setter ignores a drawable answer too', async(name, markup, value, nth) => {
        const [input] = page([markup(1, value)]);
        attachAll(context({defaultInputMethods: {allowed: ['softkeyboard'], start: 'softkeyboard'}, MQ: silentMathQuill((field) => field === nth)}));
        await settle();
        expectNative(input, value);
    });

    test('one line: the second try shows the answer, and the editor stays', async() => {
        const [input] = page([algebraic(1, 'x^2')]);
        attachAll(context({MQ: silentMathQuill((field, given) => field === 1 && given === 1)}));
        await settle();
        expect(log.join('\n')).toContain('Pre-fill retry');
        expect(input.classList.contains(HIDDEN)).toBe(true);
        expect(input.value).toBe('x^2');
        expect(window.MathQuill.getInterface(2)(document.querySelector('.mq-editable-field')).latex()).toBe('x^{2}');
        await expectEditorWorks(input, 'x^3', 'x^3');
    });

    // The stored value as it is, and one the student typed before switching on: the first is not
    // read again, and has to be asked about all the same.
    test.each(Object.entries(answers).flatMap(([name, [markup, value]]) => [
        [name, 'unchanged', markup, value, value], [name, 'changed', markup, value, value + ' '],
    ]))('%s, started switched off, switched on %s: the field stays', async(name, how, markup, value, now) => {
        window.localStorage.setItem('local_stackmatheditor_editor_off', '1');
        const [input, other] = page([markup(1, value), algebraic(2, 'c')]);
        const events = [];
        ['input', 'change', 'stackmatheditor:input'].forEach((type) => input.addEventListener(type, () => events.push(type)));
        const hidden = watchHiding(input);
        attachAll(context());
        await settle();
        // Switched off, nothing is hidden: no notice, and the switch is there.
        expect(input.classList.contains(HIDDEN)).toBe(false);
        expect(input.getAttribute('data-sme-init')).toBe('1');
        expect(document.querySelectorAll('.sme-mount-notice, .sme-mounting').length).toBe(0);
        expect(Bridge.registeredCount()).toBe(2);

        input.value = now;
        turn(input, true);
        // At once, not after a moment behind an empty editor.
        expectNative(input, now);
        await settle();
        expectNative(input, now);
        expect(hidden).toEqual([]);
        expect(events).toEqual([]);
        expect(Bridge.registeredCount()).toBe(1);
        Bridge.flushAll();
        expect(input.value).toBe(now);

        turn(other, true);
        await settle();
        await expectEditorWorks(other, 'a+b', 'a+b');
        await typeAndCheck(input, 'x^2');
    });

    test.each([
        ['one line', algebraic, 'x+1', 'x+13'],
        ['system', algebraic, '(x=1) nounand (y=2)', '(x=13)nounand(y=2)'],
        ['lines', textarea, 'x=1\nx=2', 'x=13\nx=2'],
    ])('%s, started switched off, switched on unchanged: a drawable answer has its editor', async(
        name, markup, value, expected
    ) => {
        window.localStorage.setItem('local_stackmatheditor_editor_off', '1');
        const [input] = page([markup(1, value)]);
        attachAll(context());
        await settle();
        const before = Array.from(document.querySelectorAll('.mq-editable-field'));
        turn(input, true);
        await settle();
        // The fields that were built, not new ones.
        expect(Array.from(document.querySelectorAll('.mq-editable-field'))).toEqual(before);
        expect(input.value).toBe(value);
        expect(document.querySelectorAll('.sme-mount-notice').length).toBe(0);
        window.MathQuill.getInterface(2)(before[0]).typedText('3');
        await settle();
        expect(input.value).toBe(expected);
        // Off and on again, still without a change in between.
        turn(input, false);
        turn(input, true);
        await settle();
        expect(input.value).toBe(expected);
        expect(input.getAttribute('data-sme-init')).toBe('1');
    });

    test.each([
        ['system', algebraic, '(x=1) nounand (y=2)'], ['lines', textarea, 'x=1\nx=2'],
    ])('%s: a row the student emptied is no failure when the switch goes off and on', async(name, markup, value) => {
        const [input] = page([markup(1, value)]);
        attachAll(context());
        await settle();
        const last = Array.from(document.querySelectorAll('.mq-editable-field')).pop();
        window.MathQuill.getInterface(2)(last).latex('');
        await settle();
        turn(input, false);
        const now = input.value;
        expect(now).not.toBe(value);
        turn(input, true);
        await settle();
        expect(input.getAttribute('data-sme-init')).toBe('1');
        expect(input.classList.contains(HIDDEN)).toBe(true);
        expect(input.value).toBe(now);
        expect(document.querySelectorAll('.sme-mount-notice').length).toBe(0);
    });

    test('a script writes such a value later: kept, never overwritten by the empty editor', async() => {
        const [input] = page([algebraic(1, 'x')]);
        attachAll(context());
        await settle();
        input.value = 'x^';
        input.dispatchEvent(new Event('change'));
        await settle();
        Bridge.flushAll();
        expect(input.value).toBe('x^');
        expect(input.getAttribute('data-sme-init')).toBe('1');
    });
});

describe('#154: a normal mount is what it was', () => {
    test.each([['one line', algebraic, 'x^2'], ['system', algebraic, '(x=1) nounand (y=2)'], ['lines', textarea, 'x=1\nx=2']])(
        '%s: hidden original, its value untouched, no notice', async(name, markup, value) => {
            const [input] = page([markup(1, value)]);
            const hidden = watchHiding(input);
            attachAll(context());
            // The student has the input until the editor shows the answer; what is built is not shown.
            expect(input.classList.contains(HIDDEN)).toBe(false);
            expect(input.getAttribute('data-sme-init')).toBe('building');
            expect(document.querySelector('.sme-input-wrap, .sme-equiv-wrap').classList.contains('sme-mounting')).toBe(true);
            // A second pass while it is being built does not build a second one.
            attachAll(context());
            await settle();
            expect(document.querySelectorAll('.sme-input-wrap, .sme-equiv-wrap').length).toBe(1);
            // Hidden once, when every field showed its part of the answer.
            expect(hidden.length).toBe(1);
            expect(hidden[0].latex.length).toBe(name === 'one line' ? 1 : 2);
            expect(hidden[0].latex.every((latex) => latex.trim() !== '')).toBe(true);
            expect(input.classList.contains(HIDDEN)).toBe(true);
            expect(document.querySelectorAll('.sme-mounting').length).toBe(0);
            expect(input.value).toBe(value);
            expect(input.getAttribute('data-sme-init')).toBe('1');
            expect(document.querySelectorAll('.sme-mount-notice').length).toBe(0);
            expect(Bridge.registeredCount()).toBe(1);
        });

    test.each([['one line', algebraic], ['lines', textarea]])('%s: an empty answer has its editor', async(name, markup) => {
        const [input] = page([markup(1, '')]);
        attachAll(context());
        expect(input.classList.contains(HIDDEN)).toBe(false);
        await settle();
        expect(document.querySelectorAll('.sme-mounting, .sme-mount-notice').length).toBe(0);
        await expectEditorWorks(input, 'x+1', 'x+1');
    });

    test.each([
        ['one line', algebraic, 'x^2'], ['one line, empty', algebraic, ''], ['system', algebraic, '(x=1) nounand (y=2)'],
        ['lines', textarea, 'x=1\nx=2'], ['lines, empty', textarea, ''],
    ])('%s: locked while the editor is being built - the locked input stays, nothing is said', async(name, markup, value) => {
        const [input] = page([markup(1, value)]);
        attachAll(context());
        input.readOnly = true;
        await settle();
        expect(input.classList.contains(HIDDEN)).toBe(false);
        expect(input.value).toBe(value);
        expect(input.hasAttribute('data-sme-init')).toBe(false);
        expect(document.querySelectorAll('.sme-input-wrap, .sme-equiv-wrap, .sme-mount-notice').length).toBe(0);
        expect(Bridge.registeredCount()).toBe(0);
    });

    test('a value written while the editor is being built survives its failure', async() => {
        const [input] = page([algebraic(1, 'x')]);
        attachAll(context());
        input.value = 'y^';
        await settle();
        expectNative(input, 'y^');
    });
});

describe('#154 AK01/AK02: the input changes while its editor is being built', () => {
    const fields = (input) => Array.from(input.closest('.que').querySelectorAll('.mq-editable-field'))
        .map((el) => window.MathQuill.getInterface(2)(el));
    const shown = (input) => fields(input).map((field) => field.latex().replace(/\s/g, ''));
    const write = (input, value, event) => {
        input.value = value;
        if (event) {
            input.dispatchEvent(new Event('input'));
            input.dispatchEvent(new Event('change'));
        }
    };
    // [stored, written meanwhile, what the editor shows then, after typing 5 into the first field]
    const changes = {
        'system': [algebraic, '(x=1) nounand (y=2)', '(x=3) nounand (y=4)', ['x=3', 'y=4'], '(x=35)nounand(y=4)'],
        'system, a row more': [algebraic, '(x=1) nounand (y=2)', '(x=3) nounand (y=4) nounand (z=6)', ['x=3', 'y=4', 'z=6'],
            '(x=35)nounand(y=4)nounand(z=6)'],
        'system, now empty': [algebraic, '(x=1) nounand (y=2)', '', [''], '(5)'],
        'one line': [algebraic, 'x', 'y+2', ['y+2'], 'y+25'],
        'one line, now empty': [algebraic, 'x', '', [''], '5'],
        'one line, empty before': [algebraic, '', 'y+2', ['y+2'], 'y+25'],
        'lines': [textarea, 'x=1\nx=2', 'x=3\nx=4', ['x=3', 'x=4'], 'x=35\nx=4'],
        'lines, empty before': [textarea, '', 'x=3\nx=4', ['x=3', 'x=4'], 'x=35\nx=4'],
    };
    const ways = [['on', false], ['on', true], ['off', false], ['off', true]];

    test.each(Object.entries(changes).flatMap(([name, row]) => ways.map(([start, event]) => [
        name, event ? 'with events' : 'without an event', start, event, ...row,
    ])))('%s, %s, started switched %s: the editor stands for the new answer', async(
        name, how, start, event, markup, stored, now, rows, edited
    ) => {
        if (start === 'off') {
            window.localStorage.setItem('local_stackmatheditor_editor_off', '1');
        }
        const [input, other] = page([markup(1, stored), algebraic(2, 'c')]);
        attachAll(context());
        expect(input.getAttribute('data-sme-init')).toBe('building');
        const events = [];
        write(input, now, event);
        ['input', 'change', 'stackmatheditor:input'].forEach((type) => input.addEventListener(type, () => events.push(type)));
        const hidden = watchHiding(input);
        await settle();
        if (start === 'off') {
            expect(hidden).toEqual([]);
            expect(input.value).toBe(now);
            // Unchanged since the editor stands.
            turn(input, true);
            turn(other, true);
            await settle();
        }
        // It showed the new answer when it took the input's place, and wrote nothing.
        expect(hidden.length).toBe(1);
        expect(hidden[0].latex.map((latex) => latex.replace(/\s/g, ''))).toEqual(rows);
        expect(shown(input)).toEqual(rows);
        expect(input.value).toBe(now);
        Bridge.flushAll();
        expect(input.value).toBe(now);
        expect(events).toEqual([]);
        expect(document.querySelectorAll('.sme-mount-notice, .sme-mounting').length).toBe(0);
        expect(document.querySelectorAll('.sme-input-wrap, .sme-equiv-wrap').length).toBe(2);
        expect(Bridge.registeredCount()).toBe(2);

        // The first row edited, the others are the new ones.
        fields(input)[0].typedText('5');
        Bridge.flushAll();
        expect(input.value).toBe(edited);
        await settle();
        expect(input.value).toBe(edited);
        await expectEditorWorks(other, 'a+b', 'a+b');
    });

    const undrawable = {
        'system': [algebraic, '(x=1) nounand (y=2)', '(x=3) nounand (y=4^)'],
        'one line': [algebraic, 'x', 'y^'],
        'one line, empty before': [algebraic, '', 'y^'],
        'lines': [textarea, 'x=1\nx=2', 'x=3\nx=4^'],
        'lines, empty before': [textarea, '', 'x=3\nx=4^'],
    };
    test.each(Object.entries(undrawable).flatMap(([name, row]) => ways.map(([start, event]) => [
        name, event ? 'with events' : 'without an event', start, event, ...row,
    ])))('%s, %s, started switched %s: a new answer that cannot be shown keeps the field', async(
        name, how, start, event, markup, stored, now
    ) => {
        if (start === 'off') {
            window.localStorage.setItem('local_stackmatheditor_editor_off', '1');
        }
        const [input, other] = page([markup(1, stored), algebraic(2, 'c')]);
        const hidden = watchHiding(input);
        attachAll(context());
        write(input, now, event);
        await settle();
        if (start === 'off') {
            expect(input.getAttribute('data-sme-init')).toBe('1');
            turn(input, true);
            turn(other, true);
            await settle();
        }
        expectNative(input, now);
        expect(hidden).toEqual([]);
        expect(Bridge.registeredCount()).toBe(1);
        Bridge.flushAll();
        expect(input.value).toBe(now);
        await expectEditorWorks(other, 'a+b', 'a+b');
        await typeAndCheck(input, 'x^2');
    });

    test('one line: written with an event and set back without one - the editor follows', async() => {
        const [input] = page([algebraic(1, 'x')]);
        attachAll(context());
        // Between the first and the last tick of the pre-fill.
        setTimeout(() => {
            write(input, 'y', true);
            input.value = 'x';
        }, 0);
        await settle();
        expect(shown(input)).toEqual(['x']);
        expect(input.value).toBe('x');
    });

    test.each([
        ['system', algebraic, '(x=1) nounand (y=2)', '(x=3) nounand (y=4)', ['x=3', 'y=4'], '(x=35)nounand(y=4)'],
        ['lines', textarea, 'x=1\nx=2', 'x=3\nx=4', ['x=3', 'x=4'], 'x=35\nx=4'],
    ])('%s: written without an event while the editor is on, then switched off and on - no old row comes back', async(
        name, markup, stored, now, rows, edited
    ) => {
        const [input] = page([markup(1, stored)]);
        attachAll(context());
        await settle();
        input.value = now;
        turn(input, false);
        expect(input.value).toBe(now);
        turn(input, true);
        await settle();
        expect(shown(input)).toEqual(rows);
        fields(input)[0].typedText('5');
        await settle();
        expect(input.value).toBe(edited);
        // Edited rows are what the input holds: they are not read again.
        const before = Array.from(document.querySelectorAll('.mq-editable-field'));
        turn(input, false);
        turn(input, true);
        await settle();
        expect(Array.from(document.querySelectorAll('.mq-editable-field'))).toEqual(before);
        expect(input.value).toBe(edited);
    });
});

describe('#77: a script writes into the input of a running editor', () => {
    const SYSTEM = '(x=1) nounand (y=2)';
    const elements = () => Array.from(document.querySelectorAll('.sme-system-row .mq-editable-field'));
    const mq = (el) => window.MathQuill.getInterface(2)(el);
    const shown = () => elements().map((el) => mq(el).latex().replace(/\s/g, ''));
    /** As an external library does it: the event does not bubble. */
    const write = (input, value, type) => {
        input.value = value;
        if (type) {
            input.dispatchEvent(new Event(type));
        }
    };
    /** Count what the editor raises on the input from now on. */
    const count = (input) => {
        const seen = {'input': 0, 'change': 0, 'stackmatheditor:input': 0};
        Object.keys(seen).forEach((type) => input.addEventListener(type, () => {
            seen[type]++;
        }));
        return seen;
    };
    /** A running relation system the student has edited, and a second input. */
    const running = async(stored = SYSTEM) => {
        const [input, other] = page([algebraic(1, stored), algebraic(2, 'c')]);
        attachAll(context());
        await settle();
        mq(elements()[0]).typedText('5');
        await settle();
        expect(input.value).toBe('(x=15)nounand(y=2)');
        return [input, other];
    };

    test.each(['input', 'change'])('%s: the rows follow at once, and Check sends what the script wrote', async(type) => {
        const [input, other] = await running();
        const seen = count(input);
        write(input, '(x=7) nounand (y=8)', type);
        expect(shown()).toEqual(['x=7', 'y=8']);
        // Check in the same moment, and later: the script's value, character by character.
        Bridge.flushAll();
        expect(input.value).toBe('(x=7) nounand (y=8)');
        await settle();
        Bridge.flushAll();
        expect(input.value).toBe('(x=7) nounand (y=8)');
        // Nothing but the script's own event: no echo, no second validation.
        expect(seen).toEqual({'input': 0, 'change': 0, 'stackmatheditor:input': 0, [type]: 1});
        expect(input.classList.contains('sme-original-hidden')).toBe(true);
        expect(document.querySelectorAll('.sme-mount-notice').length).toBe(0);

        // The student edits one row: the other new row stays, one validation.
        mq(elements()[0]).typedText('1');
        expect(input.value).toBe('(x=71)nounand(y=8)');
        Bridge.flushAll();
        expect(input.value).toBe('(x=71)nounand(y=8)');
        await settle();
        expect(seen).toEqual({'input': 1, 'change': 1, 'stackmatheditor:input': 1, [type]: 2});
        expect(other.value).toBe('c');
        await expectEditorWorks(other, 'a+b', 'a+b');
        expect(input.value).toBe('(x=71)nounand(y=8)');
    });

    test.each([
        ['a row more', '(x=15)nounand(y=2)nounand(z=3)', ['x=15', 'y=2', 'z=3'], '(x=15)nounand(y=2)nounand(z=31)'],
        ['a row less', '(x=15)', ['x=15'], '(x=151)'],
        ['another row', '(x=15)nounand(y=9)', ['x=15', 'y=9'], '(x=15)nounand(y=91)'],
        ['no system', 'x+4', ['x+4'], '(x+41)'],
        ['nothing', '', [''], '(1)'],
    ])('%s: only what changed is drawn again, and the last row can be edited', async(name, value, rows, edited) => {
        const [input] = await running();
        const before = elements();
        const content = (el) => el.querySelector('.mq-root-block').firstChild;
        const drawing = before.map(content);
        write(input, value, 'change');
        expect(shown()).toEqual(rows);
        // The same fields; a row whose part is the same has not even been drawn again.
        elements().slice(0, 2).forEach((el, index) => {
            expect(el).toBe(before[index]);
            expect(content(el) === drawing[index]).toBe(rows[index] === ['x=15', 'y=2'][index]);
        });
        expect(input.value).toBe(value);
        expect(document.querySelectorAll('.sme-system-row-active').length).toBe(1);
        await settle();
        mq(elements()[rows.length - 1]).typedText('1');
        expect(input.value).toBe(edited);
    });

    test('the student keeps the place: in the same row, or in the last one when the row is gone', async() => {
        const [input] = await running();
        mq(elements()[1]).focus();
        const place = document.activeElement;
        expect(elements()[1].contains(place)).toBe(true);
        write(input, '(x=7)nounand(y=8)', 'change');
        expect(document.activeElement).toBe(place);
        await settle();
        write(input, '(x=7)', 'change');
        expect(elements()[0].contains(document.activeElement)).toBe(true);
        // An input the student is not in does not take the focus.
        document.activeElement.blur();
        write(input, '(x=8)nounand(y=1)', 'change');
        expect(document.activeElement).toBe(document.body);
    });

    test('a fast drag ends on its last value', async() => {
        const [input] = await running();
        for (let i = 1; i <= 20; i++) {
            write(input, `(x=${i})nounand(y=${20 - i})`, i % 2 ? 'input' : 'change');
        }
        expect(shown()).toEqual(['x=20', 'y=0']);
        await settle();
        mq(elements()[1]).typedText('3');
        expect(input.value).toBe('(x=20)nounand(y=03)');
    });

    test('ten changes in turn do not drift and raise one validation each', async() => {
        const [input] = await running();
        const seen = count(input);
        for (let i = 1; i <= 5; i++) {
            write(input, `(x=${i})nounand(y=2)`, 'change');
            await settle();
            expect(shown()).toEqual([`x=${i}`, 'y=2']);
            mq(elements()[0]).typedText('0');
            await settle();
            expect(input.value).toBe(`(x=${i}0)nounand(y=2)`);
        }
        expect(seen).toEqual({'input': 5, 'change': 10, 'stackmatheditor:input': 5});
    });

    test('a script that answers the edit from inside its event is heard, without a loop', async() => {
        const [input] = await running();
        const seen = count(input);
        input.addEventListener('change', () => {
            if (input.value !== '(x=3)nounand(y=4)') {
                write(input, '(x=3)nounand(y=4)', 'change');
            }
        });
        mq(elements()[0]).typedText('1');
        Bridge.flushAll();
        expect(input.value).toBe('(x=3)nounand(y=4)');
        await settle();
        expect(shown()).toEqual(['x=3', 'y=4']);
        expect(input.value).toBe('(x=3)nounand(y=4)');
        expect(seen).toEqual({'input': 1, 'change': 2, 'stackmatheditor:input': 1});
    });

    test.each([
        ['system', algebraic, SYSTEM, '(x=7) nounand (y=8)'],
        ['one line', algebraic, 'x', 'y+2'],
        ['one line, cleared by the script', algebraic, 'x', ''],
        ['lines', textarea, 'x=1\nx=2', 'x=3\nx=4'],
    ])('%s: written without an event after an edit - neither Check nor the switch writes the older answer over it', async(
        name, markup, stored, now
    ) => {
        const [input] = page([markup(1, stored)]);
        attachAll(context());
        await settle();
        mq(document.querySelector('.mq-editable-field')).typedText('5');
        await settle();
        expect(input.value).not.toBe(stored);
        write(input, now);
        Bridge.flushAll();
        expect(input.value).toBe(now);
        turn(input, false);
        expect(input.value).toBe(now);
        turn(input, true);
        await settle();
        Bridge.flushAll();
        expect(input.value).toBe(now);
        expect(Array.from(document.querySelectorAll('.mq-editable-field')).map((el) => mq(el).latex()).join('\n')
            .replace(/[^\S\n]/g, '')).toBe(name === 'system' ? 'x=7\ny=8' : now);
    });

    test('switched off, the script writes into the input the student sees; switched on, the rows follow', async() => {
        const [input] = await running();
        turn(input, false);
        write(input, '(x=7) nounand (y=8)', 'change');
        Bridge.flushAll();
        expect(input.value).toBe('(x=7) nounand (y=8)');
        turn(input, true);
        expect(shown()).toEqual(['x=7', 'y=8']);
        expect(input.value).toBe('(x=7) nounand (y=8)');
    });

    test('a value the rows cannot show: the student gets the input, and the editor is gone', async() => {
        const [input, other] = await running();
        write(input, '(x=7)nounand(y=8^)', 'change');
        await settle();
        expectNative(input, '(x=7)nounand(y=8^)');
        expect(Bridge.registeredCount()).toBe(1);
        // Its listeners are gone with it.
        const seen = count(input);
        write(input, '(x=1)nounand(y=1)', 'change');
        Bridge.flushAll();
        expect(input.value).toBe('(x=1)nounand(y=1)');
        expect(seen).toEqual({'input': 0, 'change': 1, 'stackmatheditor:input': 0});
        expect(document.querySelectorAll('.sme-system-row').length).toBe(0);
        await expectEditorWorks(other, 'a+b', 'a+b');
    });

    test('a question that has left the page is not written to', async() => {
        const [input] = await running();
        input.closest('.que').remove();
        write(input, '(x=7)nounand(y=8)');
        Bridge.flushAll();
        write(input, input.value, 'change');
        Bridge.flushAll();
        expect(input.value).toBe('(x=7)nounand(y=8)');
    });
});

describe('#154 AK03: free-text answers', () => {
    const freetext = (slot, value) =>
        `<textarea name="q1:${slot}_ans1" id="q1:${slot}_ans1" data-stack-input-type="freetext">${value}</textarea>`;
    const free = () => ({slotFreetextEditor: {}, freetextEditor: 'text', freetextTiny: null});

    test('the bar cannot be built: the answer stays as it is, the next one gets its bar', () => {
        const [first, second] = page([freetext(1, 'My `x^2`'), freetext(2, 'b')]);
        let calls = 0;
        const real = loadAmd('toolbar', {'jquery': $, 'core/str': strStub});
        loadModules({'local_stackmatheditor/toolbar': Object.assign({}, real, {
            build: (...args) => {
                calls++;
                if (calls === 1) {
                    throw new Error('no toolbar');
                }
                return real.build(...args);
            },
        })});
        const ctx = context(free());
        modules.freetext.attach(ctx);
        expect(first.value).toBe('My `x^2`');
        expect(first.classList.contains(HIDDEN) || first.hidden).toBe(false);
        expect(document.querySelectorAll('#que1 .sme-ft-bar, #que1 .sme-ft-panel').length).toBe(0);
        expect(document.querySelector('#que1 .sme-mount-notice').textContent).toBe(NOTICE);
        expect(modules.freetext.editorOf(first)).toBeNull();
        expect(modules.freetext.editorOf(second)).not.toBeNull();
        modules.freetext.attach(ctx);
        expect(document.querySelectorAll('.sme-mount-notice').length).toBe(1);
        expect(document.querySelectorAll('.sme-ft-bar').length).toBe(1);
        // No listener of the failed bar is left on the answer.
        first.dispatchEvent(new Event('input', {bubbles: true}));
        expect(first.value).toBe('My `x^2`');
    });

    test('the formula editor cannot be made: said in the bar, answer untouched, tried again on request', () => {
        const [ta] = page([freetext(1, 'text')]);
        const ctx = context(Object.assign(free(), {MQ: failingMathQuill({construct: 1})}));
        modules.freetext.init(ctx);
        const insert = document.querySelector('.sme-ft-btn');
        insert.click();
        expect(document.querySelector('.sme-ft-status').textContent).toBe(NOTICE);
        expect(document.querySelector('.sme-ft-panel').hidden).toBe(true);
        expect(insert.disabled).toBe(false);
        expect(ta.value).toBe('text');
        insert.click();
        expect(document.querySelector('.sme-ft-panel').hidden).toBe(false);
        expect(document.querySelector('.sme-ft-status').textContent).toBe('');
    });
});

describe('#153 AK03: the toolbar and a defective configuration', () => {
    /** Groups of a toolbar built from a configuration. */
    const groups = (config) => modules.toolbar.build(() => null, config, definitions(), 5)
        .find('.sme-tb-group').map((i, el) => el.getAttribute('data-group')).get();

    test('keys spelt like members of Object, unknown keys and settings make no group and no error', () => {
        const config = JSON.parse('{"hasOwnProperty":true,"constructor":true,"__proto__":{"logic":true},"toString":1,'
            + '"valueOf":{},"<img src=x onerror=alert(1)>":true,"unknown":true,"_enabled":true,"brackets":true,'
            + '"power_root":false,"basic_operators":true}');
        expect(groups(config)).toEqual(['brackets', 'basic_operators']);
    });

    test('something that is no configuration gives an empty toolbar', () => {
        for (const config of [null, undefined, 'brackets', 5, true, ['brackets'], []]) {
            expect(groups(config)).toEqual([]);
        }
    });

    test('an inherited key does not count, a valid configuration is unchanged', () => {
        const inherited = Object.create({logic: true});
        inherited.brackets = true;
        expect(groups(inherited)).toEqual(['brackets']);
        const config = {logic: true, brackets: true, 'power_root': false, 'basic_operators': 1};
        expect(groups(config)).toEqual(['logic', 'brackets', 'basic_operators']);
    });

    test('an attempt page with such a configuration has its editor', async() => {
        const [input] = page([algebraic(1, 'x')]);
        const bad = JSON.parse('{"hasOwnProperty":true,"brackets":true}');
        attachAll(context({slotConfigs: {1: bad}}));
        await settle();
        await expectEditorWorks(input, 'x+1', 'x+1');
        expect(document.querySelectorAll('.sme-tb-group').length).toBe(1);
    });
});
