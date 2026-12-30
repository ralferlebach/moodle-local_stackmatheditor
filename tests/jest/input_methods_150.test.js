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
 * Which input method a field may use and starts with (1.5), and loading the modules.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {loadAmd} = require('./amd_loader');

let Methods;

/**
 * Module and context as the page configures them.
 *
 * @param {Object} runtime Runtime data.
 * @returns {Object} Context.
 */
function configured(runtime) {
    const ctx = {defs: {greek: ['phi']}};
    Methods.configure(ctx, Object.assign({
        inputMethods: {
            softkeyboard: {module: 'smeinput_softkeyboard/method', label: 'Soft keyboard', kinds: ['line', 'lines', 'freetext']},
            flick: {module: 'smeinput_flick/method', label: 'Flick', kinds: ['line', 'lines']}
        }
    }, runtime));
    return ctx;
}

beforeEach(() => {
    Methods = loadAmd('input_methods');
    window.localStorage.clear();
});

afterEach(() => {
    delete globalThis.require;
});

const ALL = {allowed: ['none', 'softkeyboard', 'flick'], start: 'softkeyboard'};

test('without a word from the server it is what 1.4 offered', () => {
    const ctx = configured({inputMethods: undefined});
    expect(Methods.allowed(ctx, '1', 'line')).toEqual(['none', 'softkeyboard']);
    expect(Methods.start(ctx, '1', 'line')).toBe('softkeyboard');
    expect(Methods.info('constructor')).toEqual({});
    expect(Methods.get('constructor')).toBeNull();
});

test('the start: the choice of the student where it is allowed, else the author, else the first', () => {
    const ctx = configured({slotInputMethods: {
        1: ALL, 2: {allowed: ['softkeyboard'], start: 'softkeyboard'}, 3: {allowed: ['none', 'flick'], start: 'softkeyboard'},
        4: {allowed: ['none'], start: 'none'}, 5: {allowed: ['none', 'softkeyboard', 'flick'], start: 'none'}
    }});
    expect(Methods.start(ctx, '1', 'line')).toBe('softkeyboard');
    expect(Methods.start(ctx, '3', 'line')).toBe('flick');
    expect(Methods.start(ctx, '4', 'line')).toBe('none');
    expect(Methods.start(ctx, '5', 'line')).toBe('none');
    expect(Methods.startShown(ctx, '5', 'line')).toBe('softkeyboard');
    expect(Methods.startShown(ctx, '4', 'line')).toBe('');
    Methods.remember('flick');
    expect(Methods.start(ctx, '1', 'line')).toBe('flick');
    expect(Methods.start(ctx, '1', 'freetext')).toBe('softkeyboard');
    expect(Methods.start(ctx, '2', 'line')).toBe('softkeyboard');
    Methods.remember('none');
    expect(Methods.start(ctx, '1', 'line')).toBe('none');
    expect(Methods.start(ctx, '2', 'line')).toBe('softkeyboard');
    expect(Methods.startShown(ctx, '1', 'line')).toBe('softkeyboard');
    expect(Methods.any(ctx, '4', 'line')).toBe(false);
    expect(Methods.any(ctx, '3', 'freetext')).toBe(false);
    expect(Methods.any(ctx, '1', 'freetext')).toBe(true);
});

test('the switch of 1.4 is understood until something else is chosen', () => {
    window.localStorage.setItem('local_stackmatheditor_editor_off', '1');
    expect(Methods.remembered()).toBe('none');
    Methods.remember('softkeyboard');
    expect(Methods.remembered()).toBe('softkeyboard');
    expect(window.localStorage.getItem('local_stackmatheditor_editor_off')).toBeNull();
});

test('a browser without storage forgets, and nothing breaks', () => {
    const spies = ['getItem', 'setItem'].map((name) => jest.spyOn(window.Storage.prototype, name).mockImplementation(() => {
        throw new Error('blocked');
    }));
    expect(Methods.remembered()).toBe('');
    expect(() => Methods.remember('flick')).not.toThrow();
    spies.forEach((spy) => spy.mockRestore());
});

test('modules are loaded once; one that fails does not keep the others', () => {
    const done = jest.fn();
    const asked = [];
    configured({inputMethods: {
        good: {module: 'smeinput_good/method'}, bad: {module: 'smeinput_bad/method'}, odd: {module: 'smeinput_odd/method'}, lost: {}
    }});
    globalThis.require = (ids, ok, failed) => {
        asked.push(ids[0]);
        if (ids[0] === 'smeinput_bad/method') {
            failed(new Error('404'));
        } else {
            ok(ids[0] === 'smeinput_good/method' ? {create: () => ({})} : undefined);
        }
    };
    // The module under test asks for the global one, as RequireJS provides it on a page.
    window.require = globalThis.require;
    Methods.load(['none', 'good', 'good', 'bad', 'odd', 'lost'], done);
    expect(done).toHaveBeenCalledTimes(1);
    expect(asked).toEqual(['smeinput_good/method', 'smeinput_bad/method', 'smeinput_odd/method']);
    expect(Methods.get('good')).not.toBeNull();
    ['bad', 'odd', 'lost'].forEach((name) => expect(Methods.get(name)).toBeNull());
    Methods.load(['good', 'bad'], done);
    expect(done).toHaveBeenCalledTimes(2);
    expect(asked).toHaveLength(3);
});

test('first: what the fields start with, and the toolbar where it may stand in', () => {
    const ctx = configured({
        slotInputMethods: {1: {allowed: ['softkeyboard', 'flick'], start: 'flick'}},
        defaultInputMethods: {allowed: ['none'], start: 'none'}
    });
    expect(Methods.first(ctx).sort()).toEqual(['flick', 'softkeyboard']);
});

test('variables of a slot, and the definitions that know them', () => {
    const ctx = configured({slotVariables: {2: {first: ['t'], second: ['Kosten']}}, defaultVariables: {first: ['z']}});
    expect(Methods.variables(ctx, '2')).toEqual({first: ['t'], second: ['Kosten']});
    expect(Methods.variables(ctx, '9')).toEqual({first: ['z'], second: []});
    expect(Methods.defsFor(ctx, '2').variables).toEqual(['t', 'Kosten']);
    expect(Methods.defsFor(ctx, '2').greek).toEqual(['phi']);
    ctx.defaultVariables = null;
    expect(Methods.defsFor(ctx, '9')).toBe(ctx.defs);
    ctx.defs = undefined;
    expect(Methods.defsFor(ctx, '2').variables).toHaveLength(2);
});
