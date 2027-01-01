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
 * #107: formula regions in STACK free text, and the adapter on the free-text textarea.
 *
 * Regions: only delimited regions STACK's markdown-math filter treats as mathematics; fenced code,
 * longer code spans, escapes and unclosed blocks are text.
 *
 * Adapter (jsdom, the bundled MathQuill): positive activation only; inserting and editing change
 * the one region and nothing else - every other byte (Markdown, Unicode, escapes, currency, CRLF,
 * unfinished formulas, STACK's {@...@}) is unchanged; Cancel/Escape change nothing; an unchanged
 * formula keeps its spelling; a formula outside the subset is not written as AsciiMath (LaTeX
 * only on request); exactly one input event per change; a change by another script meanwhile is
 * never overwritten.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const $ = require('jquery');
const {loadAmd} = require('./amd_loader');

const Regions = loadAmd('freetext_regions');

describe('regions are found by their delimiters only', () => {
    const kinds = (text) => Regions.parse(text).map((r) => [r.kind, r.source]);

    test.each([
        ['prose x^2 and 2*3 only', []],
        ['so `x^2+1` holds', [['am-inline', 'x^2+1']]],
        ['`a` and `b`', [['am-inline', 'a'], ['am-inline', 'b']]],
        ['first\n`\nx^2=4\n\nx=2\n`\nlast', [['am-line', 'x^2=4'], ['am-line', 'x=2']]],
        ['  `  \n  y = 1  \n`', [['am-line', 'y = 1']]],
        ['open\n`\nx=1\nnever closed', []],
        ['a \\(x^2\\) b \\[\\frac{1}{2}\\] c', [['tex-inline', 'x^2'], ['tex-display', '\\frac{1}{2}']]],
        ['\\[\na=1\n\\]', [['tex-display', '\na=1\n']]],
        ['\\(no\nclose on one line\\)', []],
        ['```\n`x`\n```\nafter `y`', [['am-inline', 'y']]],
        ['~~~\n\\(x\\)\n~~~', []],
        ['``code `x` span`` then `z`', [['am-inline', 'z']]],
        ['escaped \\`x\\` text', []],
        ['price $5 and $x$', []],
        ['line\r\n`x`\r\n', [['am-inline', 'x']]],
        ['`x\ny`', []],
        ['{@x^2@} and `x`', [['am-inline', 'x']]]
    ])('%j', (text, expected) => {
        expect(kinds(text)).toEqual(expected);
    });

    test('positions include the delimiters', () => {
        const [r] = Regions.parse('ab `x+1` cd');
        expect([r.start, r.end, r.innerStart, r.innerEnd]).toEqual([3, 8, 4, 7]);
    });

    test('regionAt and cutsRegion', () => {
        const rs = Regions.parse('ab `x+1` cd');
        expect(Regions.regionAt(rs, 5, 5).source).toBe('x+1');
        expect(Regions.regionAt(rs, 3, 8).source).toBe('x+1');
        expect(Regions.regionAt(rs, 1, 1)).toBeNull();
        expect(Regions.cutsRegion(rs, 5, 5)).toBe(true);
        expect(Regions.cutsRegion(rs, 1, 5)).toBe(true);
        expect(Regions.cutsRegion(rs, 0, 11)).toBe(false);
        expect(Regions.cutsRegion(rs, 9, 9)).toBe(false);
    });

    test('a block is wrapped onto lines of its own', () => {
        expect(Regions.wrap('am-block', 'x=1', 'a', 'b').text).toBe('\n`\nx=1\n`\n');
        expect(Regions.wrap('am-block', 'x=1', '\n', '').text).toBe('`\nx=1\n`');
        expect(Regions.wrap('am-inline', 'x', ' ', ' ').text).toBe('`x`');
    });
});

describe('the adapter on a free-text textarea', () => {
    let FT;
    let MQ;

    beforeAll(() => {
        window.jQuery = $;
        const file = path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js');
        // eslint-disable-next-line no-new-func
        new Function('window', 'document', 'jQuery', fs.readFileSync(file, 'utf8')).call(window, window, document, $);
        MQ = window.MathQuill.getInterface(2);
        const toolbarStub = {
            build: () => $('<div class="sme-toolbar"></div>'),
            typeset: () => undefined,
            opened: () => undefined, bindTypedStructures: () => undefined
        };
        FT = loadAmd('freetext_fields', {
            'jquery': $,
            'local_stackmatheditor/toolbar': toolbarStub,
            'local_stackmatheditor/a11y': {useStrings: () => undefined, label: () => undefined, labelEditor: () => undefined},
            'core/modal_save_cancel': {},
            'core/modal_events': {}
        });
    });

    /**
     * A page with the given inputs and the adapter run over it.
     *
     * @param {string} html Question HTML.
     * @param {Object} [over] Context overrides.
     * @returns {Object} Context.
     */
    function page(html, over) {
        document.body.innerHTML = '<div class="que stack"><div class="formulation">' + html + '</div></div>';
        const ctx = Object.assign({
            MQ: MQ,
            defs: {strings: {}},
            slotConfigs: {},
            instanceDefaults: {},
            slotEnabled: {'1': true},
            defaultEnabled: true,
            extractSlot: (name) => {
                const m = /^q\d+:(\d+)_/.exec(name);
                return m ? m[1] : '';
            }
        }, over || {});
        FT.attach(ctx);
        return ctx;
    }

    // The answer textarea; MathQuill's own input is a textarea too.
    const ta = () => document.querySelector('textarea[data-stack-input-type]');
    const bar = () => document.querySelector('.sme-ft-bar');
    const panel = () => document.querySelector('.sme-ft-panel');
    const fieldApi = () => MQ(document.querySelector('.sme-ft-field'));
    const click = (cls) => document.querySelector(cls).click();
    // The student moves the caret. A browser reports it with a select (or click/keyup) event after
    // the selection has changed, as a task of its own; the adapter's Edit button follows that event.
    // jsdom 20 raised it synchronously inside setSelectionRange, jsdom 26 (Jest 30) queues it like a
    // browser, so the test raises it where the student's action would, before the next click.
    const caret = (from, to) => {
        ta().setSelectionRange(from, to);
        ta().dispatchEvent(new Event('select', {bubbles: true}));
    };
    const freetext = (value, extra) =>
        `<textarea name="q5:1_ans1" id="q5:1_ans1" data-stack-input-type="freetext" ${extra || ''}>${value}</textarea>`;

    test('only a free-text input of an enabled slot gets the bar', () => {
        page(freetext(''));
        expect(bar()).not.toBeNull();
        page('<textarea name="q5:1_ans1" data-stack-input-type="textarea"></textarea>');
        expect(bar()).toBeNull();
        page('<textarea name="ans_freetext" data-stack-input-type="freetext"></textarea>');
        expect(bar()).toBeNull();
        page(freetext('', 'readonly'));
        expect(bar()).toBeNull();
        page(freetext(''), {slotEnabled: {'1': false}});
        expect(bar()).toBeNull();
        // A hidden extractor target is a STACK algebraic input: never this adapter's.
        page('<p style="display:none"><input name="q5:1_scp" data-stack-input-type="algebraic"></p>');
        expect(bar()).toBeNull();
    });

    test('attach is idempotent', () => {
        const ctx = page(freetext(''));
        FT.attach(ctx);
        expect(document.querySelectorAll('.sme-ft-bar').length).toBe(1);
    });

    const PROSE = '# Proof\r\n\r\n*Let* `x^2+1` be given, costs $5, 100 % sure.\\\\ Ünïcödé → ∀.\r\n'
        + 'Unfinished `x^ and {@a+b@} stay.\r\n`\r\ny=2x\r\n`\r\nEnd';

    test('inserting a formula changes nothing but the insertion point', () => {
        page(freetext(''));
        ta().value = PROSE;
        // The textarea's API value has LF line breaks (the browser sends CRLF on submit, with or
        // without the editor); every offset is taken from that value.
        const base = ta().value;
        expect(base).toBe(PROSE.replace(/\r\n/g, '\n'));
        const at = base.indexOf('costs');
        caret(at, at);
        const events = [];
        ta().addEventListener('input', () => events.push('input'));
        click('.sme-ft-bar button:nth-of-type(1)');
        expect(panel().hidden).toBe(false);
        // The formula editor does not lock the answer: a lock is STACK's alone (re-audit).
        expect(ta().readOnly).toBe(false);
        fieldApi().latex('\\frac{1}{2}x');
        click('.sme-ft-apply');
        expect(ta().value).toBe(base.slice(0, at) + '`1/2 x`' + base.slice(at));
        expect(events).toEqual(['input']);
        expect(panel().hidden).toBe(true);
        expect(ta().readOnly).toBe(false);
        expect(ta().selectionStart).toBe(at + '`1/2 x`'.length);
    });

    test('editing a region replaces that region only; the block line likewise', () => {
        page(freetext(''));
        ta().value = PROSE;
        const base = ta().value;
        let at = base.indexOf('x^2+1') + 2;
        caret(at, at);
        click('.sme-ft-bar button:nth-of-type(3)');
        expect(fieldApi().latex()).toMatch(/^x\^\{?2\}?\+1$/);
        fieldApi().latex('x^3+1');
        click('.sme-ft-apply');
        const once = base.replace('`x^2+1`', '`x^3+1`');
        expect(ta().value).toBe(once);

        at = once.indexOf('y=2x') + 1;
        caret(at, at);
        click('.sme-ft-bar button:nth-of-type(3)');
        fieldApi().latex('y=3x');
        click('.sme-ft-apply');
        expect(ta().value).toBe(once.replace('y=2x', 'y=3x'));
    });

    test('Cancel and Escape change nothing; an unchanged formula keeps its spelling', () => {
        page(freetext(''));
        const text = 'a `x^(2) + 1` b';
        ta().value = text;
        caret(4, 4);
        click('.sme-ft-bar button:nth-of-type(3)');
        fieldApi().latex('y');
        click('.sme-ft-cancel');
        expect(ta().value).toBe(text);

        caret(4, 4);
        click('.sme-ft-bar button:nth-of-type(3)');
        fieldApi().latex('y');
        panel().dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        expect(ta().value).toBe(text);
        expect(panel().hidden).toBe(true);

        caret(4, 4);
        click('.sme-ft-bar button:nth-of-type(3)');
        click('.sme-ft-apply');
        expect(ta().value).toBe(text);
    });

    test('a region the codec cannot open stays as written, with the reason', () => {
        page(freetext(''));
        ta().value = 'see `x != 1` here';
        caret(6, 6);
        click('.sme-ft-bar button:nth-of-type(3)');
        expect(panel().hidden).toBe(true);
        expect(document.querySelector('.sme-ft-status').textContent).toMatch(/freetext_cannotopen/);
        expect(ta().value).toBe('see `x != 1` here');
    });

    test('outside the subset: not written as AsciiMath; LaTeX only on request', () => {
        page(freetext(''));
        ta().value = 'Integral: ';
        caret(10, 10);
        click('.sme-ft-bar button:nth-of-type(1)');
        fieldApi().latex('\\int_0^1x\\ dx');
        click('.sme-ft-apply');
        expect(ta().value).toBe('Integral: ');
        expect(document.querySelector('.sme-ft-notice').hidden).toBe(false);
        expect(document.querySelector('.sme-ft-aslatex').hidden).toBe(false);
        click('.sme-ft-aslatex');
        expect(ta().value).toMatch(/^Integral: \\\(\\int_\{?0\}?\^\{?1\}?x\\ dx\\\)$/);
    });

    test('a block goes onto lines of its own; an emptied formula is removed', () => {
        page(freetext(''));
        ta().value = 'before after';
        caret(6, 6);
        click('.sme-ft-bar button:nth-of-type(2)');
        fieldApi().latex('x=1');
        click('.sme-ft-apply');
        expect(ta().value).toBe('before\n`\nx=1\n`\n after');

        ta().value = 'a `x` b';
        caret(3, 3);
        click('.sme-ft-bar button:nth-of-type(3)');
        fieldApi().latex('');
        click('.sme-ft-apply');
        expect(ta().value).toBe('a  b');
    });

    test('a LaTeX region is edited as LaTeX', () => {
        page(freetext(''));
        ta().value = 'so \\(x^2\\) and \\[y\\]';
        caret(5, 5);
        click('.sme-ft-bar button:nth-of-type(3)');
        fieldApi().latex('x^3');
        click('.sme-ft-apply');
        // What MathQuill writes; the rest of the text is untouched.
        expect(ta().value).toBe('so \\(x^{3}\\) and \\[y\\]');
    });

    test('a change by another script while the editor is open is not overwritten', () => {
        page(freetext(''));
        ta().value = 'a `x` b';
        caret(3, 3);
        click('.sme-ft-bar button:nth-of-type(3)');
        fieldApi().latex('y');
        ta().value = 'replaced by a script';
        click('.sme-ft-apply');
        expect(ta().value).toBe('replaced by a script');
        expect(document.querySelector('.sme-ft-status').textContent).toMatch(/freetext_changed/);
    });

    test('a new formula cannot start inside another', () => {
        page(freetext(''));
        ta().value = 'a `x+1` b';
        caret(4, 4);
        click('.sme-ft-bar button:nth-of-type(1)');
        expect(panel().hidden).toBe(true);
        expect(document.querySelector('.sme-ft-status').textContent).toMatch(/freetext_cutsregion/);
    });

    test('Edit is offered only inside a formula', () => {
        page(freetext(''));
        ta().value = 'a `x` b';
        caret(0, 0);
        ta().dispatchEvent(new Event('click'));
        expect(document.querySelector('.sme-ft-bar button:nth-of-type(3)').disabled).toBe(true);
        caret(3, 3);
        ta().dispatchEvent(new Event('click'));
        expect(document.querySelector('.sme-ft-bar button:nth-of-type(3)').disabled).toBe(false);
    });

    test('a selection that is a formula becomes its region', () => {
        page(freetext(''));
        ta().value = 'so x^2 holds';
        caret(3, 6);
        click('.sme-ft-bar button:nth-of-type(1)');
        expect(fieldApi().latex()).toMatch(/^x\^\{?2\}?$/);
        click('.sme-ft-apply');
        expect(ta().value).toBe('so `x^2` holds');
    });

    // Re-audit 08.12.2026: lifecycle, locks, removal, several slots, the answer's own limit.

    test('the formula editor exists only once a formula is opened; prose never reaches it', () => {
        page(freetext('plain prose'));
        expect(document.querySelector('.sme-ft-field.mq-editable-field')).toBeNull();
        ta().dispatchEvent(new KeyboardEvent('keydown', {key: 'x', bubbles: true}));
        ta().value += ' more';
        ta().dispatchEvent(new Event('input', {bubbles: true}));
        expect(document.querySelector('.sme-ft-field.mq-editable-field')).toBeNull();
        click('.sme-ft-bar button:nth-of-type(1)');
        expect(document.querySelector('.sme-ft-field.mq-editable-field')).not.toBeNull();
    });

    test('locked while a formula is open: nothing is written, the editor goes; unlocked, it comes back', () => {
        const ctx = page(freetext('a b'));
        caret(2, 2);
        click('.sme-ft-bar button:nth-of-type(1)');
        fieldApi().latex('x');
        const events = [];
        ta().addEventListener('input', () => events.push('input'));
        // STACK locks the answer (the attempt is being submitted, review).
        ta().readOnly = true;
        click('.sme-ft-apply');
        expect(ta().value).toBe('a b');
        expect(events).toEqual([]);
        // The lock was STACK's, and stays.
        expect(ta().readOnly).toBe(true);
        FT.sweep();
        expect(bar()).toBeNull();
        expect(panel()).toBeNull();
        expect(ta().hasAttribute('data-sme-freetext')).toBe(false);
        ta().readOnly = false;
        FT.attach(ctx);
        expect(bar()).not.toBeNull();
        expect(document.querySelectorAll('.sme-ft-bar').length).toBe(1);
    });

    test('replaced while a formula is open (question fragment): no write into either copy', () => {
        const ctx = page(freetext('a b'));
        caret(2, 2);
        click('.sme-ft-bar button:nth-of-type(1)');
        fieldApi().latex('x');
        const old = ta();
        const apply = document.querySelector('.sme-ft-apply');
        const copy = old.cloneNode(true);
        copy.value = 'a b';
        old.replaceWith(copy);
        apply.click();
        expect(old.value).toBe('a b');
        expect(copy.value).toBe('a b');
        FT.attach(ctx);
        expect(document.querySelectorAll('.sme-ft-bar').length).toBe(1);
        expect(FT.editorOf(copy)).not.toBeNull();
        expect(FT.editorOf(old)).toBeNull();
    });

    test('a lock set by the page is noticed by the observer at once', async() => {
        const ctx = page(freetext('a'));
        FT.init(ctx);
        ta().setAttribute('disabled', 'disabled');
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(bar()).toBeNull();
    });

    test('two free-text answers: each formula goes into its own answer only', () => {
        page(freetext('one') + '<textarea name="q5:2_ans1" id="q5:2_ans1" data-stack-input-type="freetext">two</textarea>',
            {slotEnabled: {'1': true, '2': true}});
        const second = document.getElementById('q5:2_ans1');
        expect(document.querySelectorAll('.sme-ft-bar').length).toBe(2);
        second.setSelectionRange(3, 3);
        document.querySelectorAll('.sme-ft-bar')[1].querySelector('button').click();
        MQ(document.querySelectorAll('.sme-ft-field')[1]).latex('y');
        document.querySelectorAll('.sme-ft-apply')[1].click();
        expect(second.value).toBe('two`y`');
        expect(ta().value).toBe('one');
    });

    test('the answer\'s maxlength holds for the formula editor', () => {
        page(freetext('abc', 'maxlength="5"'));
        caret(3, 3);
        click('.sme-ft-bar button:nth-of-type(1)');
        fieldApi().latex('x+1');
        click('.sme-ft-apply');
        expect(ta().value).toBe('abc');
        expect(document.querySelector('.sme-ft-notice').hidden).toBe(false);
        expect(document.querySelector('.sme-ft-notice').textContent).toBe('freetext_toolong');
    });

    test('a typed x sign between two names is not converted; the cross product is not either', () => {
        page(freetext(''));
        click('.sme-ft-bar button:nth-of-type(1)');
        fieldApi().latex('a\\times b');
        click('.sme-ft-apply');
        expect(ta().value).toBe('');
        expect(document.querySelector('.sme-ft-notice').hidden).toBe(false);
        // LaTeX on request is offered: then it is shown, not read as an answer.
        expect(document.querySelector('.sme-ft-aslatex').hidden).toBe(false);
    });
});
