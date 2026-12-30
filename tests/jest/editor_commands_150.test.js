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
 * The commands of the editor (1.5): what is selected goes into a symbol, variables stay whole, matrices of a
 * size, and one step of the history per command.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {BUTTONS, idOf, modules, editor, definitions} = require('./method_harness');
const {loadAmd} = require('./amd_loader');

let mods;

beforeEach(() => {
    document.body.innerHTML = '';
    mods = modules();
});

const insert = (id, more) => Object.assign({type: 'insert', id}, more);
const text = (written) => ({type: 'text', text: written});
const ALL = {type: 'select', to: 'all'};

describe('something selected', () => {
    // What the button does to a selected x+1, as LaTeX.
    test.each([
        ['basic_operators:\\frac{}{}', '\\frac{x+1}{ }'],
        ['brackets:( )', '\\left(x+1\\right)'],
        ['brackets:[ ]', '\\left[x+1\\right]'],
        ['brackets:{ }', '\\left\\{x+1\\right\\}'],
        ['absolute:|x|', '\\left|x+1\\right|'],
        ['power_root:√', '\\sqrt{x+1}'],
        ['power_root:ⁿ√', '\\sqrt[ ]{x+1}'],
        ['power_root:xⁿ', '\\left(x+1\\right)^{ }'],
        ['trigonometry:sin', '\\sin\\left(x+1\\right)'],
        ['combinatorics:n!', '\\left(x+1\\right)!'],
        ['combinatorics:(n k)', '\\binom{x+1}{ }'],
    ])('%s takes it in', (id, latex) => {
        const it = editor(mods, {latex: 'x+1'});
        const normal = (s) => s.replace(/\s+/g, '').replace('\\nthroot{}', '\\sqrt[]');
        expect(it.run(ALL, insert(id))).toEqual([{ok: true, reason: ''}, {ok: true, reason: ''}]);
        expect(normal(it.latex())).toBe(normal(latex));
        it.run({type: 'edit', action: 'undo'});
        expect(it.latex()).toBe('x+1');
    });

    test('nothing the student selected is lost, whatever template takes it', () => {
        const defs = definitions();
        const templates = BUTTONS.filter((button) => button.kind === 'write' && /\{\}|\\left.*\\right|^!$/.test(button.template)
            && button.template.charAt(0) !== '_');
        expect(templates.length).toBeGreaterThan(20);
        templates.forEach((button) => {
            document.body.innerHTML = '';
            const it = editor(mods, {defs, latex: 'x+17'});
            it.run(ALL, insert(idOf(button)));
            expect([button.display, it.latex().replace(/\s/g, '')]).toEqual([button.display, expect.stringContaining('x+17')]);
        });
    });

    test('the cursor goes to the place that is still empty', () => {
        const it = editor(mods, {latex: 'x+1'});
        it.run(ALL, insert('basic_operators:\\frac{}{}'), text('2'));
        expect(it.latex()).toBe('\\frac{x+1}{2}');
        expect(it.value()).toBe('(x+1)/(2)');
    });

    test('a single sign needs no brackets for an exponent; an index follows the selection', () => {
        let it = editor(mods, {latex: 'x'});
        it.run(ALL, insert('power_root:xⁿ'), text('2'));
        expect(it.latex()).toBe('x^{2}');
        it = editor(mods, {latex: 'x'});
        it.run(ALL, insert('variable_decorations:xₙ'), text('2'));
        expect(it.latex()).toBe('x_{2}');
    });

    test('a digit replaces it, as typing does', () => {
        const it = editor(mods, {latex: 'x+1'});
        it.run(ALL, insert('numbers:7'));
        expect(it.latex()).toBe('7');
    });

    test('filled() has no place for a sign', () => {
        expect(mods.editor_commands.filled('\\cdot', 'x')).toBeNull();
        expect(mods.editor_commands.filled('!', '\\left(a\\right)+\\left(b\\right)'))
            .toBe('\\left(\\left(a\\right)+\\left(b\\right)\\right)!');
        // "$&" is a pattern for replace(); a formula is no pattern.
        expect(mods.editor_commands.filled('\\sqrt{}', '$&')).toBe('\\sqrt{$&}');
    });
});

describe('variables', () => {
    const names = {variables: ['Kosten', 'F_res', 'phi', 't', 's']};

    /**
     * Send variables and texts and return the value.
     *
     * @param {Array} parts Names, or commands.
     * @param {string} mode Variable mode.
     * @returns {string} Value for STACK.
     */
    function valueOf(parts, mode) {
        const it = editor(mods, {defs: definitions(names)});
        it.run(...parts.map((part) => (typeof part === 'string' ? {type: 'variable', name: part} : part)));
        return it.value({variableMode: mode}).replace(/ /g, '');
    }

    test.each(['explicit_single', 'explicit_multi', 'space_single', 'space_multi', 'stack'])('stay whole with %s', (mode) => {
        expect(valueOf(['Kosten'], mode)).toBe('Kosten');
        expect(valueOf(['F_res'], mode)).toBe('F_res');
        expect(valueOf(['phi'], mode)).toBe('phi');
    });

    test.each([
        ['F_res', 'F_{res}'], ['phi_0', '\\phi_{0}'], ['Phi_a_1', '\\Phi_{a_{1}}'], ['v_x_y_2', 'v_{x_{y_{2}}}'], ['A1_b', 'A1_{b}']
    ])('%s: the same value after inserting, undo and redo, and when the answer is shown again', (name, latex) => {
        const defs = definitions({variables: [name]});
        const it = editor(mods, {defs});
        const plain = (text) => text.replace(/\\(phi|Phi) /, '\\$1');
        it.run({type: 'variable', name});
        expect(plain(it.latex())).toBe(latex);
        expect(it.value()).toBe(name);
        it.run({type: 'edit', action: 'undo'});
        expect(it.value()).toBe('');
        it.run({type: 'edit', action: 'redo'});
        expect(it.value()).toBe(name);
        // The next sign is behind the variable, not in its index.
        it.run(text('+1'));
        expect(it.value().replace(/ /g, '')).toBe(`${name}+1`);
        it.run({type: 'move', to: 'start'}, text('2'), {type: 'move', to: 'end'}, {type: 'variable', name});
        expect(it.value().replace(/ /g, '')).toMatch(/^2\*?/);
        // In front of an integrand the cursor has to come back over the whole name.
        const integral = editor(mods, {defs});
        integral.run(insert('integral_operators:∫', {variables: [name]}), text('7'));
        expect(integral.value().replace(/ /g, '')).toBe(`integrate(7,${name})`);
        // From STACK's value back to the formula and to the value again.
        const shown = editor(mods, {defs, latex: loadAmd('max2tex', {}).convert(name, defs)});
        expect(shown.value()).toBe(name);
    });

    test('the names the server lets through are the names the editor inserts', () => {
        // classes/variables.php, clean_name(): /^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/
        const server = /^[A-Za-z][A-Za-z0-9]*(_[A-Za-z0-9]+)*$/;
        const php = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'classes', 'variables.php'), 'utf8');
        expect(php).toContain(server.source);
        ['x', 'x1', 'F_res', 'a_b_c', 'phi_0', '1a', '_a', 'a_', 'a__b', 'a-b', 'a b', 'a\\b', '\\phi', 'a_{b}', 'ä', 'a$', "a'", 'a\n']
            .forEach((name) => {
                const it = editor(mods);
                expect([name, it.run({type: 'variable', name})[0].ok]).toEqual([name, server.test(name)]);
            });
    });

    test('a long name keeps apart from its neighbours', () => {
        expect(valueOf(['t', 'Kosten'], 'stack')).toBe('t*Kosten');
        expect(valueOf(['Kosten', 't'], 'stack')).toBe('Kosten*t');
        expect(valueOf([text('3'), 'Kosten'], 'stack')).toMatch(/^3\*?Kosten$/);
        expect(valueOf(['t', {type: 'move', to: 'start'}, 'Kosten'], 'stack')).toBe('Kosten*t');
    });

    test('replaces what is selected', () => {
        const it = editor(mods, {latex: 'x+1'});
        it.run(ALL, {type: 'variable', name: 't'});
        expect(it.latex()).toBe('t');
    });

    test.each(['1a', 'a b', '\\frac', '', null, 'a_'])('%p is no variable', (name) => {
        const it = editor(mods, {latex: 'x'});
        expect(it.run({type: 'variable', name})).toEqual([{ok: false, reason: 'unknown'}]);
        expect(it.latex()).toBe('x');
    });

    test('an integral and a derivative for the variable of the question', () => {
        const plain = editor(mods);
        plain.run(insert('integral_operators:∫'), text('t'));
        const it = editor(mods);
        it.run(insert('integral_operators:∫', {variables: ['t']}), text('t'));
        expect(it.value()).toBe(plain.value().replace('x', 't'));
        const long = editor(mods, {defs: definitions(names)});
        long.run(insert('integral_operators:∫', {variables: ['F_res']}), text('2'));
        expect(long.value()).toBe(plain.value().replace(/^(\w+\()t,x/, '$12,F_res'));
        const derivative = editor(mods);
        derivative.run(insert('differential_operators:∂/∂x', {variables: ['phi']}));
        expect(derivative.latex()).toContain('\\partial\\phi');
        const bad = editor(mods);
        bad.run(insert('differential_operators:∂/∂x', {variables: ['\\x']}));
        expect(bad.latex()).toContain('\\partial x');
    });
});

describe('matrices of a size', () => {
    test('are inserted where the question offers them, up to its limit', () => {
        const it = editor(mods);
        expect(it.run({type: 'matrix', rows: 2, columns: 2})[0].ok).toBe(true);
        // The cursor is in the first entry.
        it.run(text('1'));
        expect(it.latex()).toMatch(/^\\begin\{[bp]matrix\}1&\\\\&\\end\{[bp]matrix\}$/);
        expect(it.run({type: 'matrix', rows: 6, columns: 1})[0]).toEqual({ok: false, reason: 'unknown'});
        expect(it.run({type: 'matrix', rows: 1.5, columns: 1})[0]).toEqual({ok: false, reason: 'unknown'});
        const without = editor(mods, {groups: ['basic_operators']});
        expect(without.run({type: 'matrix', rows: 2, columns: 2})[0]).toEqual({ok: false, reason: 'unknown'});
    });

    test('follow a selection instead of replacing it', () => {
        const it = editor(mods, {latex: 'x'});
        it.run(ALL, {type: 'matrix', rows: 3, columns: 1});
        expect(it.latex()).toMatch(/^x\\begin/);
    });
});

describe('the other commands', () => {
    test('move, copy, paste, delete, undo, redo', () => {
        const it = editor(mods, {latex: 'x'});
        expect(it.run({type: 'edit', action: 'paste'}, {type: 'edit', action: 'copy'}).map((r) => r.reason)).toEqual(['nothing', 'nothing']);
        it.run(ALL, {type: 'edit', action: 'copy'}, {type: 'move', to: 'end'}, text('+'), {type: 'edit', action: 'paste'});
        expect(it.latex()).toBe('x+x');
        it.run({type: 'edit', action: 'delete'});
        expect(it.latex()).toBe('x+');
        it.run({type: 'edit', action: 'undo'}, {type: 'edit', action: 'undo'});
        expect(it.latex()).toBe('x+');
        it.run({type: 'edit', action: 'redo'});
        expect(it.latex()).toBe('x+x');
        it.run({type: 'move', to: 'start'}, text('2'));
        expect(it.latex()).toBe('2x+x');
        ['left', 'right', 'up', 'down'].forEach((to) => expect(it.run({type: 'move', to})[0].ok).toBe(true));
    });

    test('several commands are one step of the history', () => {
        const it = editor(mods, {latex: 'x'});
        it.run({type: 'sequence', commands: [text('+'), insert('basic_operators:\\frac{}{}'), text('1')]});
        expect(it.latex()).toMatch(/^x\+\\frac\{1\}/);
        it.run({type: 'edit', action: 'undo'});
        expect(it.latex()).toBe('x');
        expect(it.run({type: 'sequence'})[0].ok).toBe(true);
        expect(it.run({type: 'sequence', commands: [text('1'), {type: 'nonsense'}]})[0].reason).toBe('unknown');
    });

    test('select', () => {
        const it = editor(mods, {latex: 'a+b'});
        const select = (to) => it.run({type: 'select', to})[0].reason;
        it.run({type: 'move', to: 'end'});
        expect(select('left')).toBe('');
        expect(it.session.state().selection).toBe(true);
        expect(select('none')).toBe('');
        expect(it.session.state().selection).toBe(false);
        it.run({type: 'move', to: 'start'});
        expect(select('right')).toBe('');
        expect(select('more')).toBe('');
        expect(select('more')).toBe('nothing');
        expect(select('sideways')).toBe('unknown');
    });

    test('what does not exist does nothing', () => {
        const it = editor(mods, {latex: 'x'});
        [insert('no:such'), {type: 'move', to: 'constructor'}, {type: 'edit', action: 'cut'}, {type: 'row', action: 'x'},
            {type: 'x'}, {type: 'text'}].forEach((command) => it.run(command));
        expect(it.latex()).toBe('x');
        expect(it.run({type: 'row', action: 'new'})[0].reason).toBe('nothing');
    });

    test('nothing works in a locked answer, and a failure is reported', () => {
        const it = editor(mods, {latex: 'x'});
        it.lockedNow = true;
        expect(it.run(text('1'))[0]).toEqual({ok: false, reason: 'locked'});
        expect(it.session.state().locked).toBe(true);
        it.lockedNow = false;
        window.M = {cfg: {developerdebug: true}};
        const log = jest.spyOn(window.console, 'log').mockImplementation(() => undefined);
        it.field.typedText = () => {
            throw new Error('broken');
        };
        expect(it.run(text('1'))[0]).toEqual({ok: false, reason: 'failed'});
        expect(log).toHaveBeenCalledWith(expect.stringContaining('broken'));
        log.mockRestore();
        delete window.M;
    });

    test('rows: up and down leave the formula only where nothing is above or below', () => {
        const moved = [];
        const rows = {state: () => ({lines: true}), run: (action) => action === 'new', move: (step) => moved.push(step)};
        const it = editor(mods, {adapter: {rows}, latex: '\\frac{1}{2}'});
        it.run({type: 'move', to: 'end'}, {type: 'move', to: 'left'}, {type: 'move', to: 'up'});
        expect(moved).toEqual([]);
        it.field.latex('x');
        it.run({type: 'move', to: 'up'}, {type: 'move', to: 'down'});
        expect(moved).toEqual([-1, 1]);
        expect(it.run({type: 'row', action: 'new'}, {type: 'row', action: 'delete'}).map((r) => r.reason)).toEqual(['', 'nothing']);
        expect(it.session.state()).toMatchObject({lines: true, equations: false});
    });

    test('done leaves the field', () => {
        const it = editor(mods, {latex: 'x'});
        it.field.focus();
        it.run({type: 'done'});
        expect(it.field.el().contains(document.activeElement)).toBe(false);
    });

    test('a chooser gets the place it opens at and writes when it is confirmed', () => {
        const it = editor(mods);
        it.run(insert('matrix_operators:[⋮] ▾', {anchor: it.wrap}));
        const popup = document.querySelector('.sme-structured-popup');
        expect(popup).not.toBeNull();
        expect(it.latex()).toBe('');
    });
});

describe('a name with more than one index (build 2026123000)', () => {
    const MODES = ['stack', 'explicit_single', 'explicit_multi', 'space_single', 'space_multi'];
    const Max2tex = loadAmd('max2tex', {});

    test.each([
        ['a_b_c', 'a_{b_{c}}'], ['v_x_y_2', 'v_{x_{y_{2}}}'], ['x_1_2+1', 'x_{1_{2}}+1'], ['a_b_c^2', null], ['d*a_b_c', null],
        ['F_res', 'F_{res}'], ['sin(a_b_c)', null]
    ])('%s is shown and read as the same name', (value, latex) => {
        const shown = Max2tex.convert(value, definitions());
        if (latex) {
            expect(shown.replace(/ /g, '')).toBe(latex);
        }
        MODES.forEach((variableMode) => {
            const it = editor(mods, {latex: shown});
            expect([variableMode, it.value({variableMode}).replace(/[ ]/g, '')])
                .toEqual([variableMode, value]);
        });
    });

    test('what stands behind the index does not become a part of the name', () => {
        const convert = (latex) => loadAmd('tex2max', {}).convert(latex, {variableMode: 'explicit_single', defs: definitions()});
        expect(convert('a_{b}d')).toBe('a_b*d');
        expect(convert('a_{b_{c}}d')).toBe('a_b_c*d');
    });

    test.each([
        ['Kosten', '\\int 7\\mathrm{d}Kosten', 'integrate(7,Kosten)'],
        ['A1', '\\int 7dA1', 'integrate(7,A1)'],
        ['Kosten_fix', '\\int_{0}^{1}7\\mathrm{d}Kosten_{fix}', 'integrate(7,Kosten_fix,0,1)'],
        ['Kosten', '\\frac{\\partial^{3}}{\\partial Kosten^{2}\\partial x}\\left(7\\right)', 'diff(7,Kosten,2,x,1)'],
        ['a_b_c', '\\frac{\\partial}{\\partial a_{b_{c}}}\\left(7\\right)', 'diff(7,a_b_c)'],
        // Letters that are no name of the question stay a variable and what stands behind it.
        ['Zeit', '\\int 7\\mathrm{d}x\\cdot y', 'integrate(7,x)*y']
    ])('the question knows %s: %s', (name, latex, value) => {
        const defs = definitions();
        defs.variables = [name];
        expect(loadAmd('tex2max', {}).convert(latex, {defs}).replace(/ /g, '')).toBe(value);
    });
});
