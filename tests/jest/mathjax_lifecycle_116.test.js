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
 * #116: one MathJax Hub contract, one poll, one MathQuill load.
 *
 * Fake timers throughout: MathJax 2 present (native Hub, untouched), MathJax 3 present, MathJax 3
 * late, MathJax 3 only as a configuration first, MathJax never, install() called again and again
 * through both module names. The Hub keeps its identity, the poll is one and ends at once on
 * success or after ten seconds, queued callbacks run after the typeset queued before them,
 * MathJax.Callback/Ajax are added only where missing. The loader adds one script, sets no global
 * it does not need, never replaces one, and leaves the inputs alone when the script fails.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const $ = require('jquery');
const {loadAmd} = require('./amd_loader');

let Shim;
let Compat;

/**
 * Fresh modules, as on a new page; the compat module shares the shim instance (RequireJS does).
 */
function load() {
    Shim = loadAmd('mathjax_shim');
    Compat = loadAmd('mathjax_compat', {'local_stackmatheditor/mathjax_shim': Shim});
}

/**
 * A MathJax 3 object whose typesetPromise resolves when the test says so.
 *
 * @returns {Object} {mj, calls, resolveAll}.
 */
function mathjax3() {
    const calls = [];
    const resolvers = [];
    const mj = {
        version: '3.2.2',
        typesetPromise: jest.fn((elements) => {
            calls.push(elements);
            return new Promise((resolve) => resolvers.push(resolve));
        }),
    };
    return {mj, calls, resolveAll: () => resolvers.splice(0).forEach((r) => r())};
}

beforeEach(() => {
    jest.useFakeTimers();
    delete window.MathJax;
    load();
});

afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    delete window.MathJax;
});

describe('#116: who owns the Hub', () => {
    test('MathJax 2: the native Hub is never replaced, no poll', () => {
        const hub = {Queue: jest.fn(), native: true};
        window.MathJax = {Hub: hub, version: '2.7.9'};
        expect(Shim.install()).toBe(true);
        expect(Compat.init()).toBe(true);
        jest.advanceTimersByTime(20000);
        expect(window.MathJax.Hub).toBe(hub);
        expect(Shim._polling()).toBe(false);
        expect(window.MathJax.Callback).toBeUndefined();
    });

    test('MathJax 3 at install: one complete Hub, its identity kept across every later call', () => {
        const {mj} = mathjax3();
        window.MathJax = mj;
        expect(Shim.install()).toBe(true);
        const hub = window.MathJax.Hub;
        expect(hub[Shim.MARKER]).toBe(2);
        ['Queue', 'Typeset', 'Config', 'Configured', 'getAllJax', 'getJaxFor', 'Reprocess', 'Insert']
            .forEach((name) => expect(typeof hub[name]).toBe('function'));
        expect(typeof hub.Register.StartupHook).toBe('function');
        for (let i = 0; i < 5; i++) {
            Shim.install();
            Compat.install();
        }
        jest.advanceTimersByTime(20000);
        expect(window.MathJax.Hub).toBe(hub);
        expect(Shim._polling()).toBe(false);
    });

    test('somebody else\'s Hub on MathJax 3 is left alone', () => {
        const {mj} = mathjax3();
        const foreign = {Queue: () => undefined};
        mj.Hub = foreign;
        window.MathJax = mj;
        Shim.install();
        expect(window.MathJax.Hub).toBe(foreign);
    });

    test('existing MathJax.Callback and MathJax.Ajax are kept; missing ones are added', () => {
        const {mj} = mathjax3();
        const callback = {mine: true};
        mj.Callback = callback;
        window.MathJax = mj;
        Shim.install();
        expect(window.MathJax.Callback).toBe(callback);
        expect(typeof window.MathJax.Ajax.Require).toBe('function');
        const done = jest.fn();
        window.MathJax.Ajax.Require('[MathJax]/x.js', done);
        expect(done).toHaveBeenCalledTimes(1);
    });
});

describe('#116: early bootstrap, late load', () => {
    test('MathJax 3 arrives late: one poll for any number of calls, ended at once by success', () => {
        const intervals = jest.spyOn(global, 'setInterval');
        const clears = jest.spyOn(global, 'clearInterval');
        expect(Shim.install()).toBe(false);
        expect(Compat.install()).toBe(false);
        Shim.install();
        expect(intervals).toHaveBeenCalledTimes(1);
        expect(Shim._polling()).toBe(true);

        jest.advanceTimersByTime(300);
        const {mj} = mathjax3();
        window.MathJax = mj;
        jest.advanceTimersByTime(50);
        expect(window.MathJax.Hub[Shim.MARKER]).toBe(2);
        expect(Shim._polling()).toBe(false);
        expect(clears).toHaveBeenCalledTimes(1);

        const hub = window.MathJax.Hub;
        jest.advanceTimersByTime(20000);
        expect(window.MathJax.Hub).toBe(hub);
        expect(intervals).toHaveBeenCalledTimes(1);
        intervals.mockRestore();
        clears.mockRestore();
    });

    test('a MathJax 3 configuration object is waited for until the API is there', () => {
        window.MathJax = {tex: {inlineMath: [['\\(', '\\)']]}};
        expect(Shim.install()).toBe(false);
        jest.advanceTimersByTime(500);
        expect(window.MathJax.Hub).toBeUndefined();
        expect(Shim._polling()).toBe(true);
        Object.assign(window.MathJax, mathjax3().mj);
        jest.advanceTimersByTime(50);
        expect(window.MathJax.Hub[Shim.MARKER]).toBe(2);
        expect(Shim._polling()).toBe(false);
    });

    test('MathJax 4 (Moodle 5.3): the loader with its version comes before the API - still waited for', () => {
        window.MathJax = {version: '4.1.3', loader: {}, startup: {}, config: {}};
        expect(Shim.install()).toBe(false);
        jest.advanceTimersByTime(1000);
        expect(window.MathJax.Hub).toBeUndefined();
        expect(Shim._polling()).toBe(true);
        window.MathJax.typesetPromise = jest.fn(() => Promise.resolve());
        jest.advanceTimersByTime(50);
        expect(window.MathJax.Hub[Shim.MARKER]).toBe(2);
        expect(Shim._polling()).toBe(false);
    });

    test('MathJax never comes: the poll ends after ten seconds, and nothing else runs', () => {
        Shim.install();
        jest.advanceTimersByTime(9950);
        expect(Shim._polling()).toBe(true);
        jest.advanceTimersByTime(50);
        expect(Shim._polling()).toBe(false);
        expect(jest.getTimerCount()).toBe(0);
        // A later call may start a new wait; there is still only one.
        Shim.install();
        Compat.install();
        expect(jest.getTimerCount()).toBe(1);
    });
});

describe('#116: the Queue keeps v2\'s order', () => {
    test('a callback queued after a typeset runs when the typeset is done', async() => {
        const {mj, calls, resolveAll} = mathjax3();
        window.MathJax = mj;
        Shim.install();
        document.body.innerHTML = '<div id="asciiContainerRow"></div>';
        const order = [];
        // STACK's ASCII preview: typeset by id, then read the result.
        window.MathJax.Hub.Queue(['Typeset', window.MathJax.Hub, 'asciiContainerRow']);
        window.MathJax.Hub.Queue(() => order.push('after typeset'));
        order.push('queued');
        expect(calls).toHaveLength(1);
        expect(calls[0][0]).toBe(document.getElementById('asciiContainerRow'));
        expect(order).toEqual(['queued']);

        resolveAll();
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        expect(order).toEqual(['queued', 'after typeset']);
    });

    test('an idle queue runs functions at once, as v2 does', () => {
        window.MathJax = mathjax3().mj;
        Shim.install();
        const order = [];
        window.MathJax.Hub.Queue(() => order.push(1), [function(x) {
            order.push(this.n + x);
        }, {n: 1}, 1]);
        expect(order).toEqual([1, 2]);
    });

    test('Typeset(el, callback) calls back after the typeset; a failing callback does not stop the queue', async() => {
        const {mj, resolveAll} = mathjax3();
        window.MathJax = mj;
        Shim.install();
        const order = [];
        window.MathJax.Hub.Typeset(document.body, () => order.push('callback'));
        window.MathJax.Hub.Queue(() => {
            throw new Error('somebody else');
        }, () => order.push('next'));
        expect(order).toEqual([]);
        resolveAll();
        for (let i = 0; i < 6; i++) {
            await Promise.resolve();
        }
        expect(order).toEqual(['callback', 'next']);
    });

    test('Config (the JSXGraph block) and StartupHook work', () => {
        window.MathJax = mathjax3().mj;
        Shim.install();
        expect(() => window.MathJax.Hub.Config({messageStyle: 'none'})).not.toThrow();
        const hook = jest.fn();
        window.MathJax.Hub.Register.StartupHook('End', hook);
        expect(hook).toHaveBeenCalledTimes(1);
    });
});

describe('#116: loading MathQuill', () => {
    let Init;

    /**
     * Fresh mathquill_init with a compat stub.
     */
    function loadInit() {
        Init = loadAmd('mathquill_init', {
            'jquery': $,
            'core/ajax': {call: () => [Promise.resolve([])]},
            'local_stackmatheditor/mathjax_compat': {init: () => true},
        });
    }

    beforeEach(() => {
        delete window.jQuery;
        delete window.$;
        delete window.MathQuill;
        document.head.innerHTML = '';
        document.body.innerHTML = '<input type="text" name="q1:1_ans1" data-stack-input-type="algebraic" value="x">';
        loadInit();
    });

    const PARAMS = {mathquillJsUrl: '/local/stackmatheditor/thirdparty/mathquill/mathquill.min.js?v=1',
        mathquillCssUrl: '/local/stackmatheditor/thirdparty/mathquill/mathquill.css?v=1', cmid: 0};

    test('init twice: one script, one stylesheet', () => {
        Init.init(PARAMS);
        Init.init(PARAMS);
        expect(document.querySelectorAll('script[src*="mathquill"]')).toHaveLength(1);
        expect(document.querySelectorAll('link[href*="mathquill.css"]')).toHaveLength(1);
    });

    test('the script fails: the plain input stays, the state says so, a later init may retry', () => {
        Init.init(PARAMS);
        const script = document.querySelector('script[src*="mathquill"]');
        script.dispatchEvent(new Event('error'));
        // jQuery 3 settles its promises asynchronously.
        jest.advanceTimersByTime(10);
        expect(document.body.getAttribute('data-sme-init')).toBe('mathquill-failed');
        const input = document.querySelector('input');
        expect(input.value).toBe('x');
        expect(input.className).toBe('');
        expect(document.querySelectorAll('script[src*="mathquill"]')).toHaveLength(0);
        Init.init(PARAMS);
        expect(document.querySelectorAll('script[src*="mathquill"]')).toHaveLength(1);
    });

    test('globals: window.jQuery only where missing, never replaced; no window.$', () => {
        Init.init(PARAMS);
        expect(window.jQuery).toBe($);
        expect(window.$).toBeUndefined();

        const other = function() {
            return 'site jQuery';
        };
        window.jQuery = other;
        loadInit();
        Init.init(PARAMS);
        expect(window.jQuery).toBe(other);
    });

    test('a page that already has MathQuill does not load it again', () => {
        window.MathQuill = {getInterface: () => () => undefined};
        Init.init(PARAMS);
        expect(document.querySelectorAll('script[src*="mathquill"]')).toHaveLength(0);
    });

    test('only the URL the server gave is loaded', () => {
        Init.init(PARAMS);
        const scripts = Array.from(document.querySelectorAll('script[src]')).map((s) => s.getAttribute('src'));
        expect(scripts).toEqual([PARAMS.mathquillJsUrl]);
    });
});
