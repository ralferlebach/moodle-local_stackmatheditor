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
 * #178: the free-text editor where something is in its way - answers that are locked, removed or
 * changed while a formula is open, the switch between the two editors with an edit that cannot be
 * written, the dialog of a held submit, the formula dialog and the Markdown codec on content that
 * did not come from this editor.
 *
 * The formatted editor and the dialogs are stand-ins here whose outcome the test decides; the real
 * ones run in freetext_tiny_108, freetext_unwritten_108 and the Playwright suite.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const {loadAmd} = require('./amd_loader');

const $ = require('jquery');
window.jQuery = $;
window.M = {cfg: {wwwroot: 'http://sme.test', sesskey: 'sess1'}};
// eslint-disable-next-line no-new-func
new Function('window', 'document', 'jQuery',
    fs.readFileSync(path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js'), 'utf8')
).call(window, window, document, $);
const MQ = window.MathQuill.getInterface(2);
const A11Y = {useStrings: () => undefined, label: () => undefined, labelEditor: () => undefined};
const TOOLBAR = {build: () => $('<div class="sme-toolbar"></div>'), opened: () => undefined, bindTypedStructures: () => undefined};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const observers = [];
const RealObserver = window.MutationObserver;
window.MutationObserver = class extends RealObserver {
    /** @param {Function} callback Callback. */
    constructor(callback) {
        super(callback);
        observers.push(this);
    }
};

let FT;
let started;
let asked;
let bridged;

/** A formatted editor whose results the test sets. */
class Formatted {
    /**
     * @param {Element} ta Answer.
     * @param {Object} options Options.
     * @param {Object} hooks Hooks.
     */
    constructor(ta, options, hooks) {
        Object.assign(this, {ta, hooks, notice: '', focused: 0, disposed: 0, results: [], held: null, left: ''});
        started.push(this);
    }
    /** @returns {Promise<string>} Start result. */
    start() {
        return new Promise((resolve) => {
            this.ready = resolve;
        });
    }
    /** @returns {Object} The next release result. */
    release() {
        return this.results.shift() || {};
    }
    /** @returns {?Object} The held edit. */
    hold() {
        return this.held;
    }
    /** @returns {string} An edit that is left. */
    dispose() {
        this.disposed++;
        return this.left;
    }
    /** The editor takes the focus. */
    focus() {
        this.focused++;
    }
}

const loadFields = () => loadAmd('freetext_fields', {
    'jquery': $,
    'local_stackmatheditor/toolbar': TOOLBAR,
    'local_stackmatheditor/a11y': A11Y,
    'local_stackmatheditor/freetext_tiny': {FormattedEditor: Formatted, forgetKept: () => undefined},
    'local_stackmatheditor/stack_bridge': {setDecider: (fn) => {
        bridged.push(fn);
    }, register: () => () => undefined},
    'local_stackmatheditor/hold_dialog': {decide: (items, texts) => new Promise((resolve, reject) => {
        asked.push({items, texts, resolve, reject});
    })},
    'core/modal_save_cancel': {}, 'core/modal_events': {},
});

const context = (over) => Object.assign({
    MQ: MQ, defs: {strings: {'hold_dialog_question': 'Question {$a}'}}, slotConfigs: {}, instanceDefaults: {},
    slotEnabled: {'1': true}, defaultEnabled: true, dbg: () => undefined,
    extractSlot: (name) => (/^q\d+:(\d+)_/.exec(name) || [])[1] || '',
}, over);
const FREE = '<textarea name="q5:1_ans1" id="q5:1_ans1" data-stack-input-type="freetext"></textarea>';

/**
 * A page with one answer.
 *
 * @param {string} value Answer.
 * @param {Object} [over] Context overrides.
 * @returns {Object} The answer's editor.
 */
function page(value, over) {
    document.body.innerHTML = '<div class="que stack"><h3 class="no">Q <span class="qno">4</span></h3><div class="formulation">'
        + FREE + '</div></div>';
    ta().value = value;
    FT.attach(context(over));
    return FT.editorOf(ta());
}
const ta = () => document.querySelector('textarea[data-stack-input-type]');
const status = () => document.querySelector('.sme-ft-bar:not(.sme-ft-fbar) .sme-ft-status').textContent;
const notice = () => document.querySelector('.sme-ft-panel .sme-ft-notice');
const field = () => MQ(document.querySelector('.sme-ft-field'));
// MathQuill hears Enter as the line break the browser puts into its textarea.
const enter = (mq) => mq.typedText('\n');
const press = (cls) => document.querySelector(cls).click();
const FORMATTED = {freetextTiny: {}, slotFreetextEditor: {'1': 'formatted'}, freetextEditor: 'formatted'};

beforeEach(() => {
    observers.splice(0).forEach((observer) => observer.disconnect());
    started = [];
    asked = [];
    bridged = [];
    FT = loadFields();
});

describe('the formula editor on the plain answer', () => {
    test('with the cursor outside a formula, and with a formula it cannot open', () => {
        const region = page('a `x@y` b');
        ta().setSelectionRange(0, 0);
        region.open('edit');
        expect(status()).toBe('freetext_notregion');
        ta().setSelectionRange(4, 4);
        region.open('edit');
        expect(status()).toContain('freetext_cannotopen');
        expect(region.session).toBeFalsy();
        // A selection that cuts a formula in two.
        ta().setSelectionRange(0, 4);
        region.open('am-inline');
        expect(status()).toBe('freetext_cutsregion');
        expect(ta().value).toBe('a `x@y` b');
    });

    test('Enter in the field applies, Escape and other keys', () => {
        const region = page('');
        region.open('am-inline');
        region.open('am-inline');
        field().latex('x^2');
        const panel = document.querySelector('.sme-ft-panel');
        const key = (name) => {
            const e = new KeyboardEvent('keydown', {key: name, bubbles: true, cancelable: true});
            panel.dispatchEvent(e);
            return e.defaultPrevented;
        };
        expect(key('a')).toBe(false);
        expect(region.session).toBeTruthy();
        enter(field());
        expect(ta().value).toBe('`x^2`');
        region.open('am-inline');
        expect(key('Escape')).toBe(true);
        expect(region.session).toBeNull();
        region.close(true);
        region.commit(false);
        expect(ta().value).toBe('`x^2`');
    });

    test('an empty new formula writes nothing; LaTeX keeps its delimiters', () => {
        const region = page('t');
        ta().setSelectionRange(1, 1);
        region.open('am-inline');
        press('.sme-ft-apply');
        expect(ta().value).toBe('t');
        ta().setSelectionRange(1, 1);
        region.open('am-inline');
        field().latex('\\overline{z}');
        press('.sme-ft-apply');
        expect(notice().hidden).toBe(false);
        press('.sme-ft-aslatex');
        expect(ta().value).toBe('t\\(\\overline{z}\\)');
    });

    test('locked, removed or disposed while the formula was open: nothing is written', () => {
        let region = page('t');
        region.open('am-inline');
        field().latex('x');
        ta().readOnly = true;
        press('.sme-ft-apply');
        expect(ta().value).toBe('t');
        region.open('am-inline');
        expect(region.session).toBeNull();

        region = page('t');
        region.open('am-inline');
        field().latex('x');
        const answer = ta();
        region.dispose();
        region.dispose();
        expect(answer.value).toBe('t');
        expect(document.querySelector('.sme-ft-bar')).toBeNull();
        region.updateEdit();
        expect(region.writable()).toBe(false);
    });

    test('the limit of the answer holds for the formula editor', () => {
        const region = page('t');
        ta().maxLength = 4;
        region.open('am-inline');
        field().latex('x+y+z');
        press('.sme-ft-apply');
        expect(notice().textContent).toBe('freetext_toolong');
        expect(ta().value).toBe('t');
    });

    test.each([['works', (t, text) => {
        t.setRangeText(text || '', t.selectionStart, t.selectionEnd, 'end');
        t.dispatchEvent(new Event('input', {bubbles: true}));
        return true;
    }], ['fails', () => {
        throw new Error('not here');
    }], ['does something else', () => true]])('the browser\'s own text editing %s: one input event', (_, exec) => {
        const region = page('a `x` b');
        const commands = [];
        document.execCommand = (name, ui, text) => {
            commands.push(name);
            return exec(ta(), text);
        };
        let inputs = 0;
        ta().addEventListener('input', () => inputs++);
        ta().setSelectionRange(3, 3);
        region.open('edit');
        field().latex('y');
        press('.sme-ft-apply');
        expect(ta().value).toBe('a `y` b');
        expect(inputs).toBe(1);
        ta().setSelectionRange(3, 3);
        region.open('edit');
        field().latex('');
        press('.sme-ft-apply');
        expect(ta().value).toBe('a  b');
        expect(commands).toEqual(['insertText', 'delete']);
        delete document.execCommand;
    });
});

describe('the switch to the formatted editor', () => {
    const fbar = () => document.querySelector('.sme-ft-fbar');
    const fstatus = () => fbar().querySelector('.sme-ft-status').textContent;
    const toText = () => fbar().querySelector('.sme-ft-mode').click();
    const toFormatted = () => document.querySelector('.sme-ft-bar:not(.sme-ft-fbar) .sme-ft-mode').click();
    const open = async() => {
        const region = page('t', FORMATTED);
        started[0].ready('ok');
        await settle();
        return region;
    };

    test('while it starts nothing else starts; a second click, a notice, the focus', async() => {
        const region = page('t', FORMATTED);
        expect(started.length).toBe(1);
        await expect(region.modes.formatted(false)).resolves.toBe('busy');
        region.modes.text();
        started[0].notice = 'freetext_restored';
        started[0].ready('ok');
        await settle();
        expect(fstatus()).toBe('freetext_restored');
        expect(started[0].focused).toBe(0);
        started[0].hooks.onNotice('');
        expect(fstatus()).toBe('');
        started[0].hooks.onNotice('freetext_other');
        expect(fstatus()).toBe('freetext_other');
        toText();
        expect(document.activeElement).toBe(ta());
        toFormatted();
        started[1].ready('ok');
        await settle();
        expect(started[1].focused).toBe(1);
    });

    test('it does not start: the reason, or silence where the page moved on', async() => {
        const region = page('t', FORMATTED);
        started[0].ready('mangled');
        await settle();
        expect(status()).toBe('freetext_kept_mangled');
        region.say('');
        toFormatted();
        started[1].ready('locked');
        await settle();
        expect(status()).toBe('');
        toFormatted();
        region.dispose();
        started[2].ready('ok');
        await settle();
        expect(started[2].disposed).toBe(2);
    });

    test('an edit that cannot be written: asked once; back keeps the editor, continue shows the edit', async() => {
        const region = await open();
        const fe = started[0];
        fe.results = [{held: {reason: 'conflict'}}];
        fe.held = {describe: () => ({ta: ta(), reason: 'conflict', saved: 't', kept: true})};
        toText();
        toText();
        expect(asked.length).toBe(1);
        expect(asked[0].items).toEqual([{question: 'hold_dialog_question', reason: 'freetext_reason_conflict', saved: 't', kept: true}]);
        expect(asked[0].texts.continue).toBe('hold_dialog_switch');
        expect(fstatus()).toBe('freetext_switch_held_conflict');
        asked[0].resolve(false);
        await settle();
        expect(fe.focused).toBe(1);

        fe.results = [{held: {reason: 'conflict'}}, {unsaved: 'my edit'}];
        fe.held = null;
        toText();
        expect(asked[1].items).toEqual([]);
        asked[1].resolve(true);
        await settle();
        expect(document.querySelector('.sme-ft-unsaved-text').value).toBe('my edit');
        expect(region.modes.fe).toBeNull();
        // The dialog itself failed: the switch can be pressed again.
        toFormatted();
        started[1].ready('ok');
        await settle();
        started[1].results = [{held: {reason: 'conflict'}}, {}];
        toText();
        asked[2].reject(new Error('no dialog'));
        await settle();
        toText();
        expect(region.modes.fe).toBeNull();
        // Shown again it replaces the box, it does not add one.
        region.showUnsaved('newer');
        expect(document.querySelectorAll('.sme-ft-unsaved').length).toBe(1);
    });

    test('the editor is gone when the answer of the dialog comes', async() => {
        const region = await open();
        started[0].results = [{held: {reason: 'conflict'}}];
        toText();
        started[0].hooks.onStop('conflict', {unsaved: 'mine'});
        expect(status()).toBe('freetext_kept_conflict');
        expect(document.querySelector('.sme-ft-unsaved-text').value).toBe('mine');
        asked[0].resolve(true);
        await settle();
        expect(started[0].focused).toBe(0);
        // A late report of an editor that is not the page's any more.
        started[0].hooks.onStop('conflict', {unsaved: 'late'});
        expect(document.querySelector('.sme-ft-unsaved-text').value).toBe('mine');
        region.modes.finishText(started[0], {unsaved: 'late'});
        expect(document.querySelector('.sme-ft-unsaved-text').value).toBe('mine');
        started[0].hooks.onUnsaved('said');
        expect(document.querySelector('.sme-ft-unsaved-text').value).toBe('said');
    });

    test('handed back without an edit, and to an answer that is locked', async() => {
        const region = await open();
        started[0].hooks.onStop('external', undefined);
        expect(status()).toBe('freetext_kept_external');
        expect(document.querySelector('.sme-ft-unsaved')).toBeNull();
        toFormatted();
        started[1].ready('ok');
        await settle();
        ta().readOnly = true;
        const other = document.createElement('input');
        document.body.appendChild(other);
        other.focus();
        region.modes.text();
        expect(document.activeElement).toBe(other);
    });

    test('locked or removed: the editor goes, an edit that was not written stays readable next to the answer', async() => {
        await open();
        started[0].hooks.onStop('locked', {unsaved: 'kept'});
        expect(document.querySelector('.sme-ft-bar')).toBeNull();
        expect(document.querySelector('.sme-ft-unsaved-kept textarea').value).toBe('kept');
        // The same for an editor the page removes itself; the newer edit replaces the older one.
        FT.attach(context(FORMATTED));
        started[1].ready('ok');
        await settle();
        started[1].left = 'newer';
        FT.editorOf(ta()).dispose();
        expect(document.querySelectorAll('.sme-ft-unsaved-kept').length).toBe(1);
        expect(document.querySelector('.sme-ft-unsaved-kept textarea').value).toBe('newer');

        await open();
        started[2].hooks.onStop('detached');
        expect(document.querySelector('.sme-ft-unsaved-kept')).toBeNull();
        await open();
        const answer = ta();
        const region = FT.editorOf(answer);
        started[3].left = 'lost';
        answer.remove();
        region.dispose();
        expect(document.querySelector('.sme-ft-unsaved-kept')).toBeNull();
    });
});

describe('the page', () => {
    test('one dialog for all held answers of a submit; only its yes goes on', async() => {
        document.body.innerHTML = FREE + '<div class="que"><textarea id="b"></textarea></div>'
            + '<div class="que"><span class="qno"> 4 </span><textarea id="c"></textarea></div>';
        FT.init(context());
        FT.init(context({defs: undefined}));
        expect(bridged.length).toBe(1);
        const log = [];
        const run = () => bridged[0]([{describe: () => ({ta: ta(), saved: ''})}, {}, {describe: () => ({ta: document.getElementById('b')})}],
            () => log.push('resume'), () => log.push('back'));
        run();
        expect(asked[0].items).toEqual([1, 2, 3].map(() => ({question: 'hold_dialog_question_unnamed',
            reason: 'freetext_reason_notstorable', saved: 'hold_dialog_empty', kept: false})));
        asked[0].resolve(true);
        await settle();
        FT.init(context());
        run();
        asked[1].resolve(false);
        await settle();
        bridged[0]([{describe: () => ({ta: document.getElementById('c')})}], null, () => log.push('back'));
        expect(asked[2].items[0].question).toBe('Question 4');
        asked[2].reject(new Error('x'));
        await settle();
        expect(log).toEqual(['resume', 'back', 'back']);
    });

    test('answers that come, are locked and go while the page is open', async() => {
        document.body.innerHTML = '<div id="host"></div>';
        FT.init(context());
        const host = document.getElementById('host');
        host.innerHTML = FREE;
        host.appendChild(document.createElement('p'));
        await wait(80);
        expect(document.querySelectorAll('.sme-ft-bar').length).toBe(1);
        ta().setAttribute('readonly', '');
        await settle();
        expect(document.querySelector('.sme-ft-bar')).toBeNull();
        // An attribute of something else is nobody's business.
        const other = document.createElement('input');
        host.appendChild(other);
        await wait(80);
        other.setAttribute('disabled', '');
        await wait(80);
        expect(document.querySelector('.sme-ft-bar')).toBeNull();
    });

    test('names without a slot, slots without a setting, another component\'s textarea', () => {
        document.body.innerHTML = '<textarea data-stack-input-type="freetext"></textarea>'
            + '<textarea name="q5:7_ans1" data-stack-input-type="freetext"></textarea>';
        FT.attach(context({slotEnabled: null, defaultEnabled: false}));
        expect(document.querySelector('.sme-ft-bar')).toBeNull();
        FT.attach(context({slotEnabled: null, slotMaxDimension: {7: 3}}));
        expect(document.querySelectorAll('.sme-ft-bar').length).toBe(1);
    });
});

describe('the formula dialog', () => {
    const EVENTS = {shown: 'sme:shown', save: 'sme:save', hidden: 'sme:hidden'};
    let modals;
    let Dialog;
    let create;

    beforeEach(() => {
        document.body.innerHTML = '';
        modals = [];
        create = (cfg) => {
            const $root = $('<div>').append(cfg.body);
            const modal = {
                getRoot: () => $root,
                show: () => {
                    $(document.body).append($root);
                },
                hide: () => {
                    modal.hidden = (modal.hidden || 0) + 1;
                    $root.trigger(EVENTS.hidden);
                },
                fire: (name) => {
                    const e = $.Event(EVENTS[name]);
                    $root.trigger(e);
                    return e;
                },
            };
            modals.push(modal);
            return Promise.resolve(modal);
        };
        Dialog = loadAmd('formula_dialog', {
            'jquery': $, 'core/modal_save_cancel': {create: (cfg) => create(cfg)}, 'core/modal_events': EVENTS,
            'local_stackmatheditor/toolbar': TOOLBAR, 'local_stackmatheditor/a11y': A11Y,
        });
        Dialog.register({MQ: MQ});
    });
    const dialogField = () => MQ(document.querySelector('.sme-formula-dialog .sme-ft-field'));

    test('one at a time; saved before it is shown is not saved; Enter in the field finishes', async() => {
        const result = Dialog.open({});
        expect(Dialog.isOpen()).toBe(true);
        await expect(Dialog.open({})).rejects.toEqual({reason: 'busy', detail: ''});
        await settle();
        expect(modals[0].fire('save').isDefaultPrevented()).toBe(true);
        modals[0].fire('shown');
        dialogField().latex('\\overline{z}');
        enter(dialogField());
        expect(modals[0].hidden).toBeUndefined();
        dialogField().latex('x');
        enter(dialogField());
        expect(modals[0].hidden).toBe(1);
        await expect(result).resolves.toEqual({kind: 'am-inline', source: 'x'});
        expect(Dialog.isOpen()).toBe(false);
    });

    test('a formula the field does not show as written is refused; so is an unknown kind', async() => {
        const result = Dialog.open({kind: 'tex-inline', source: '\\foo{x}', slot: 2});
        const refused = expect(result).rejects.toMatchObject({reason: 'latex'});
        await settle();
        modals[0].fire('shown');
        await refused;
        expect(modals[0].hidden).toBe(1);
        await expect(Dialog.open({kind: 'html', source: 'x'})).rejects.toEqual({reason: 'kind', detail: 'html'});
    });

    test('LaTeX that is emptied, and "as LaTeX" that still cannot be written', async() => {
        const result = Dialog.open({kind: 'tex-display', source: 'x', slot: 2});
        await settle();
        modals[0].fire('shown');
        dialogField().latex('');
        expect(modals[0].fire('save').isDefaultPrevented()).toBe(false);
        await expect(result).resolves.toEqual({kind: 'tex-display', source: ''});
        // The button before the field is there.
        Dialog.open({}).catch(() => undefined);
        await settle();
        document.querySelectorAll('.sme-formula-dialog button')[1].click();
        expect(modals[1].hidden).toBeUndefined();
        modals[1].hide();
    });

    test.each([[new Error('no modal'), 'no modal'], ['plain', 'plain'], [undefined, '']])(
        'the dialog cannot be made (%s): it says so and is free again', async(error, detail) => {
            create = () => Promise.reject(error);
            await expect(Dialog.open({})).rejects.toMatchObject({reason: 'failed', detail});
            expect(Dialog.isOpen()).toBe(false);
        });

    test('the contract: what may not be LaTeX, and the limits without a page', () => {
        const Contract = loadAmd('formula_contract');
        expect(Contract.result({kind: 'am-line', source: 'x', loaded: 'x'}, 'y', true, false))
            .toEqual({ok: false, reason: 'latex-not-here', detail: '', offerLatex: false});
        expect(Contract.load(MQ.MathField(document.createElement('span')), 'html', 'x').reason).toBe('kind');
        expect(Contract.load(MQ.MathField(document.createElement('span')), 'am-inline', 'x^').reason).toBe('syntax');
        expect([Contract.maxDimension(null, ''), Contract.maxDimension({maxDimension: 4}, '1'),
            Contract.maxDimension({slotMaxDimension: {1: 3}}, '1')]).toEqual([0, 4, 3]);
        expect(Contract.slotConfig({}, '1')).toEqual({});
    });
});

describe('Markdown of content that did not come from this editor', () => {
    const Markdown = loadAmd('markdown_codec');
    const root = (html) => Markdown.fragment(html);

    test('text beside paragraphs is one paragraph, other elements give their text', () => {
        expect(Markdown.toMarkdown(root('a <b>b</b> <u>c</u><p>d</p><!-- no --><i>e</i> f'))).toBe('a **b** c\n\nd\n\n*e* f');
        expect(Markdown.toMarkdown(root('<p>a<!-- no -->b<span data-mce-bogus="all">x</span></p>'))).toBe('ab');
        expect(Markdown.toMarkdown(root('<ul> <li>a</li><!-- x --></ul><ol></ol>'))).toBe('- a');
        expect(Markdown.toMarkdown(root('<p>\ufeff</p>'))).toBe('');
        expect(Markdown.toMarkdown(root('<p><span class="sme-formula" data-sme-kind="tex-inline"></span></p>'))).toBe('\\(\\)');
    });

    test('its structure: runs of the same emphasis are one, blocks inside a paragraph are none', () => {
        const s = (html) => Markdown.structure(root(html));
        expect(s('<p><strong>a</strong><b>b</b><b><strong>c</strong></b></p>')).toBe(s('<p><b>abc</b></p>'));
        expect(s('<p><em>a<i>b</i></em>\ufeff<!-- x --><span data-mce-bogus="all">x</span></p>')).toBe(s('<p><i>ab</i></p>'));
        expect(s('a<b>b</b>')).toBe(s('<p>a<b>b</b></p>'));
        expect(s('<!-- x --><span data-mce-bogus="all">x</span><p>a</p>')).toBe(s('<p>a</p>'));
        expect(s('<ul><li>a</li><!-- x --> </ul>')).toBe(s('<ul><li>a</li></ul>'));
        expect(s('<ul></ul><p>a</p>')).toBe(s('<p>a</p>'));
        expect(s('<p><span class="sme-formula" data-sme-kind="am-inline"></span></p>')).toContain('F:am-inline:');
        for (const html of ['<p>a<table></table></p>'.replace(/table/g, 'ul'), '<ul>text</ul>', '<ul><p>a</p></ul>',
            '<ul><li>a<ul><li>b</li></ul></li></ul>', '<h2>a</h2>', '<span><ul><li>x</li></ul></span>']) {
            expect([html, s(html) === null || typeof s(html) === 'string']).toEqual([html, true]);
        }
        expect(s('<ul>text</ul>')).toBeNull();
        expect(s('<ul><li>a<ul><li>b</li></ul></li></ul>')).toBeNull();
        expect(s('<span><ul><li>x</li></ul></span>')).toBeNull();
        expect(Markdown.storable(root('<ul>text</ul>'), 'text')).toBe(false);
    });
});
