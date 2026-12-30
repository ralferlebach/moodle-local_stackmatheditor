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
 * #132 AK03: the bootstrap of the editor (mathquill_init.js) - what the page gives it, what it
 * hands the field modules, and how it fails.
 *
 * The server writes the runtime configuration and the button definitions as JSON into the page
 * (Moodle's js_amd_inline may encode them twice); init() loads MathQuill once, boot() builds the
 * one context every field module works with. A wrong context is a wrong editor on every field of
 * the page, so each value of it is checked against the page it came from, and each failure path
 * has to leave the plain STACK inputs alone with a state Behat can read.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const $ = require('jquery');
const {loadAmd} = require('./amd_loader');

const PARAMS = {mathquillJsUrl: '/local/stackmatheditor/thirdparty/mathquill/mathquill.min.js?v=1',
    mathquillCssUrl: '/local/stackmatheditor/thirdparty/mathquill/mathquill.css?v=1', cmid: 7};

/** The field modules boot() asks AMD's require() for, in order. */
const FIELD_MODULES = ['local_stackmatheditor/input_fields', 'local_stackmatheditor/freetext_fields',
    'local_stackmatheditor/textarea_fields'];

let ajaxCalls;
let ajaxAnswer;
let compatInits;
let requests;

/**
 * Fresh module with stand-ins for AJAX and the MathJax layer; the subscripts module is the real one.
 *
 * @param {Object} [compat] Stand-in for mathjax_compat.
 * @returns {Object} The module.
 */
function load(compat) {
    return loadAmd('mathquill_init', {
        'jquery': $,
        'core/ajax': {call: (calls) => {
            ajaxCalls.push(calls);
            return [Promise.resolve(ajaxAnswer)];
        }},
        'local_stackmatheditor/mathjax_compat': compat === undefined ? {init: () => {
            compatInits++;
            return true;
        }} : compat,
    });
}

/**
 * Put the server's JSON into the page as Moodle does.
 *
 * @param {string} id Element id.
 * @param {Object} value Data.
 * @param {boolean} [twice] Encoded twice, as js_amd_inline may deliver it.
 */
function json(id, value, twice) {
    const el = document.createElement('script');
    el.type = 'application/json';
    el.id = id;
    el.textContent = twice ? JSON.stringify(JSON.stringify(value)) : JSON.stringify(value);
    document.body.appendChild(el);
}

/**
 * Let MathQuill "load": the script element fires its load event; jQuery settles asynchronously.
 *
 * @param {Object} [mq] What window.MathQuill becomes before the load event (null: nothing).
 */
async function loadMathQuill(mq) {
    if (mq !== null) {
        window.MathQuill = mq || {getInterface: (v) => ({version: v})};
    }
    document.querySelector('script[src*="mathquill"]').dispatchEvent(new Event('load'));
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
}

beforeEach(() => {
    ajaxCalls = [];
    ajaxAnswer = [];
    compatInits = 0;
    requests = [];
    delete window.MathQuill;
    delete window.jQuery;
    delete window.M;
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('lang');
    // AMD's require() as Moodle provides it: modules by id, success and error callbacks.
    window.require = (ids, ok, fail) => requests.push({ids, ok, fail});
});

afterEach(() => {
    delete window.require;
});

describe('init(): loading MathQuill', () => {
    test('state, stylesheet and script come from the parameters; boot follows the load', async() => {
        const Init = load();
        Init.init(PARAMS);
        expect(document.body.getAttribute('data-sme-init')).toBe('init-called');
        expect(document.querySelector('link').getAttribute('href')).toBe(PARAMS.mathquillCssUrl);
        expect(document.querySelector('script').getAttribute('src')).toBe(PARAMS.mathquillJsUrl);
        expect(requests).toHaveLength(0);
        await loadMathQuill();
        expect(document.body.getAttribute('data-sme-init')).toBe('boot');
        expect(requests.map((r) => r.ids[0])).toEqual(FIELD_MODULES);
        expect(compatInits).toBe(1);
    });

    test('a stylesheet the page already has is not added again', () => {
        const link = document.createElement('link');
        link.setAttribute('href', PARAMS.mathquillCssUrl);
        document.head.appendChild(link);
        load().init(PARAMS);
        expect(document.querySelectorAll('link')).toHaveLength(1);
    });

    test('MathQuill loaded but without its global: state no-mathquill, no field module', async() => {
        load().init(PARAMS);
        await loadMathQuill(null);
        expect(document.body.getAttribute('data-sme-init')).toBe('no-mathquill');
        expect(requests).toHaveLength(0);
    });

    test('a failed load ends in mathquill-failed; the reason goes to the console only in debug mode', async() => {
        const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
        window.M = {cfg: {developerdebug: true}};
        load().init(PARAMS);
        document.querySelector('script').dispatchEvent(new Event('error'));
        await new Promise((r) => setTimeout(r, 0));
        expect(document.body.getAttribute('data-sme-init')).toBe('mathquill-failed');
        expect(log.mock.calls.map((c) => c[0]).join('\n'))
            .toContain('[SME] Failed to load MathQuill: Script load failed: ' + PARAMS.mathquillJsUrl);
        log.mockRestore();
    });

    test('without developer debugging nothing is written to the console', async() => {
        const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
        window.M = {cfg: {developerdebug: false}};
        load().init(PARAMS);
        await loadMathQuill();
        expect(log).not.toHaveBeenCalled();
        log.mockRestore();
    });

    test('a MathJax layer without init() is no error', async() => {
        load({}).init(PARAMS);
        await loadMathQuill();
        expect(document.body.getAttribute('data-sme-init')).toBe('boot');
        // MathQuill is there now: no second script, boot follows without a load event.
        load(null).init(PARAMS);
        await new Promise((r) => setTimeout(r, 0));
        expect(document.body.getAttribute('data-sme-init')).toBe('boot');
        expect(document.querySelectorAll('script[src*="mathquill"]')).toHaveLength(1);
    });

    test('a field module that cannot be loaded is reported in debug mode and stops nothing else', async() => {
        const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
        window.M = {cfg: {developerdebug: true}};
        load().init(PARAMS);
        await loadMathQuill();
        requests.forEach((r) => r.fail('missing'));
        const said = log.mock.calls.map((c) => c[0]).join('\n');
        expect(said).toContain('input_fields load error: missing');
        expect(said).toContain('freetext_fields load error: missing');
        expect(said).toContain('textarea_fields load error: missing');
        log.mockRestore();
    });
});

describe('boot(): the context every field module gets', () => {
    /**
     * Boot with a page and return the context the three field modules received.
     *
     * @param {Object} [params] init() parameters on top of PARAMS.
     * @returns {Promise<Object>} The context.
     */
    async function context(params) {
        load().init(Object.assign({}, PARAMS, params || {}));
        await loadMathQuill();
        // The input methods come first; the field modules wait for them (1.5).
        requests.filter((r) => /^smeinput_/.test(r.ids[0])).forEach((r) => r.ok({create: () => ({})}));
        const received = [];
        requests.filter((r) => !/^smeinput_/.test(r.ids[0])).forEach((r) => r.ok({init: (ctx) => received.push(ctx)}));
        expect(received).toHaveLength(3);
        // One object for all three: what one module learns, the others see.
        expect(received[1]).toBe(received[0]);
        expect(received[2]).toBe(received[0]);
        return received[0];
    }

    test('the runtime configuration of the page, also when it was encoded twice', async() => {
        json('sme-definitions', {groups: {basic: {}}, functions: ['sin'], unitSymbols: ['m']});
        json('sme-runtime', {
            slotConfigs: {3: {basic: true}}, slotVarModes: {3: 'multi'}, slotEnabled: {3: false},
            defaultEnabled: false, slotInputMethods: {3: {allowed: ['none', 'flick'], start: 'flick'}}, slotMaxDimension: {3: 5}, maxDimension: 8,
            slotFreetextEditor: {3: 'tiny'}, freetextEditor: 'mathquill', freetextTiny: {plugin: 1},
            slotSubscripts: {3: {ans1: {c: 1, s: 0}}}, subscriptsUsage: 12, defaultInputMethods: {allowed: ['none'], start: 'none'},
            inputMethods: {flick: {module: 'smeinput_flick/method', kinds: ['line']}},
            instanceDefaults: {basic: false},
        }, true);
        document.body.insertAdjacentHTML('beforeend', '<input name="q12:3_ans1" data-stack-input-type="algebraic">');
        const ctx = await context({variableMode: 'multi'});
        expect(ctx.MQ).toEqual({version: 2});
        expect(ctx.defs).toEqual({groups: {basic: {}}, functions: ['sin'], unitSymbols: ['m']});
        expect(ctx.slotConfigs).toEqual({3: {basic: true}});
        expect(ctx.slotVarModes).toEqual({3: 'multi'});
        expect(ctx.slotEnabled).toEqual({3: false});
        expect(ctx.defaultEnabled).toBe(false);
        expect(ctx.slotInputMethods).toEqual({3: {allowed: ['none', 'flick'], start: 'flick'}});
        expect(ctx.slotMaxDimension).toEqual({3: 5});
        expect(ctx.maxDimension).toBe(8);
        expect(ctx.slotFreetextEditor).toEqual({3: 'tiny'});
        expect(ctx.freetextEditor).toBe('mathquill');
        expect(ctx.freetextTiny).toEqual({plugin: 1});
        expect(ctx.slotSubscripts).toEqual({3: {ans1: {c: 1, s: 0}}});
        expect(ctx.subscriptsUsage).toBe(12);
        expect(ctx.defaultInputMethods).toEqual({allowed: ['none'], start: 'none'});
        expect(ctx.instanceDefaults).toEqual({basic: false});
        expect(ctx.instanceVarMode).toBe('multi');
        // The STACK inputs the page was built with (Subscripts.initialFields).
        expect(ctx.initialFields.has(document.querySelector('input'))).toBe(true);
    });

    test('a page without runtime JSON boots with the documented defaults', async() => {
        const ctx = await context();
        expect(ctx.defs).toEqual({});
        expect(ctx.slotConfigs).toEqual({});
        expect(ctx.defaultEnabled).toBe(true);
        expect(ctx.defaultInputMethods).toBeNull();
        expect(ctx.maxDimension).toBe(0);
        expect(ctx.freetextEditor).toBe('text');
        expect(ctx.freetextTiny).toBeNull();
        expect(ctx.subscriptsUsage).toBeNull();
        expect(ctx.instanceVarMode).toBe('single');
        expect(ctx.localeComma).toBe(false);
    });

    test('broken JSON is treated as missing, and said so in debug mode', async() => {
        const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
        window.M = {cfg: {developerdebug: true}};
        const el = document.createElement('script');
        el.type = 'application/json';
        el.id = 'sme-runtime';
        el.textContent = '{"slotConfigs": ';
        document.body.appendChild(el);
        const ctx = await context();
        expect(ctx.slotConfigs).toEqual({});
        const said = log.mock.calls.map((c) => c[0]).join('\n');
        expect(said).toContain('readJson: parse error for #sme-runtime');
        expect(said).toContain('readJson: #sme-definitions not found');
        log.mockRestore();
    });

    test.each([
        ['de', true], ['de-DE', true], ['fr', true], ['sv', true], ['tr', true],
        ['en', false], ['en-GB', false], ['ja', false],
    ])('page language %s: comma decimal by default %s', async(lang, comma) => {
        document.documentElement.setAttribute('lang', lang);
        const ctx = await context();
        expect(ctx.localeComma).toBe(comma);
    });

    test('extractSlot reads the slot of a STACK field name, 0 for anything else', async() => {
        const ctx = await context();
        expect(ctx.extractSlot('q12:3_ans1')).toBe(3);
        expect(ctx.extractSlot('q12:17_ans2')).toBe(17);
        expect(ctx.extractSlot('q12:ans1')).toBe(0);
        expect(ctx.extractSlot('')).toBe(0);
        expect(ctx.extractSlot(undefined)).toBe(0);
    });

    test('isCommaDecimal: STACK\'s separator attribute wins over the page language', async() => {
        const ctx = await context();
        const field = (sep) => $('<input>').attr('data-stack-input-decimal-separator', sep);
        expect(ctx.isCommaDecimal(field(','), false)).toBe(true);
        expect(ctx.isCommaDecimal(field('.'), true)).toBe(false);
        expect(ctx.isCommaDecimal($('<input>'), true)).toBe(true);
        expect(ctx.isCommaDecimal($('<input>'), false)).toBe(false);
    });

    test('readSize: inline width first, then size, then cols; rows give the height', async() => {
        const ctx = await context();
        const styled = $('<input size="10">');
        styled[0].style.width = '12em';
        expect(ctx.readSize(styled)).toEqual({width: '12em', minHeight: null});
        expect(ctx.readSize($('<input size="10">'))).toEqual({width: '8.2em', minHeight: null});
        expect(ctx.readSize($('<textarea cols="20" rows="3">'))).toEqual({width: '16.4em', minHeight: '105px'});
        expect(ctx.readSize($('<textarea size="5" cols="20">')).width).toBe('4.1em');
        expect(ctx.readSize($('<input>'))).toEqual({width: null, minHeight: null});
    });

    test('fetchSubscripts asks the service for the slots and keeps only consolidating inputs', async() => {
        const ctx = await context();
        ajaxAnswer = [
            {slot: 2, inputs: [{name: 'ans1', consolidate: true, insertstars: 0},
                {name: 'ans2', consolidate: false, insertstars: 1}]},
            {slot: 5, inputs: []},
            {slot: 6},
        ];
        const bySlot = await ctx.fetchSubscripts(44, [2, 5, 6]);
        expect(ajaxCalls).toEqual([[{methodname: 'local_stackmatheditor_get_subscripts',
            args: {usageid: 44, slots: [2, 5, 6]}}]]);
        expect(bySlot).toEqual({2: {ans1: {c: 1, s: 0}}, 5: {}, 6: {}});
    });

    test('fetchSubscripts with an empty answer gives no slots', async() => {
        const ctx = await context();
        ajaxAnswer = null;
        expect(await ctx.fetchSubscripts(44, [1])).toEqual({});
    });
});
