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
 * What an input method gets of the symbols (1.5), and the toolbar as an input method.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {BUTTONS, modules, definitions, editor} = require('./method_harness');

let mods;

beforeEach(() => {
    document.body.innerHTML = '';
    mods = modules();
});

test('every symbol has a name of its own', () => {
    const defs = definitions();
    const config = {};
    Object.keys(defs.groups).forEach((key) => {
        config[key] = true;
    });
    const catalogue = mods.symbol_catalogue.create(config, defs);
    const ids = [].concat(...catalogue.groups.map((group) => group.elements.map((symbol) => symbol.id)));
    expect(ids).toHaveLength(BUTTONS.length);
    expect(new Set(ids).size).toBe(BUTTONS.length);
    ids.forEach((id) => expect(catalogue.find(id)).not.toBeNull());
    expect(catalogue.groups.filter((group) => group.keyboard).map((group) => group.key).sort()).toEqual(['letters', 'numbers']);
});

test('only groups that are on and that exist; an element that does nothing is left out', () => {
    const create = mods.symbol_catalogue.create;
    const defs = {groups: {a: {elements: [{display: 'x', write: 'x'}, {display: '?'}]}, b: {elements: [{write: '\\pi'}]},
        c: {elements: [{display: 'nothing'}]}, d: {}}};
    const catalogue = create({a: true, b: false, c: true, d: true, constructor: true, no: true}, defs);
    expect(catalogue.groups.map((group) => group.key)).toEqual(['a']);
    expect(catalogue.groups[0].elements.map((symbol) => symbol.id)).toEqual(['a:x']);
    expect(catalogue.groups[0].elements[0]).toMatchObject({label: 'x', text: 'x', wraps: false});
    expect(catalogue.find('b:\\pi')).toBeNull();
    expect(catalogue.find('constructor')).toBeNull();
    expect(create('a', defs).groups).toEqual([]);
    expect(create({a: true}, null).groups).toEqual([]);
});

test('a small formula is named by what can be read of it, not by its LaTeX (WCAG 2.5.3)', () => {
    const defs = {groups: {a: {elements: [
        {'display_html': '<sup>a</sup>&#x2044;<sub>b</sub>', write: '\\frac{}{}', tooltip: 'Fraction'}
    ]}}};
    const symbol = mods.symbol_catalogue.create({a: true}, defs).groups[0].elements[0];
    expect(symbol).toMatchObject({id: 'a:\\frac{}{}', face: 'a⁄b', label: 'Fraction, a⁄b'});
});

test('the toolbar: digits and letters are on the keyboard, everything else has a button that works', () => {
    const it = editor(mods);
    const bar = it.wrap.querySelector('.sme-toolbar');
    const groups = Array.from(bar.querySelectorAll('.sme-tb-group')).map((group) => group.dataset.group);
    expect(groups).not.toEqual(expect.arrayContaining(['numbers']));
    expect(groups).not.toEqual(expect.arrayContaining(['letters']));
    expect(bar.querySelectorAll('.sme-tb-btn')).toHaveLength(BUTTONS
        .filter((button) => ['numbers', 'letters'].indexOf(button.group) === -1).length);
    const factorial = bar.querySelector('[data-group="combinatorics"] .sme-tb-btn');
    const down = new window.MouseEvent('mousedown', {bubbles: true, cancelable: true});
    factorial.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    it.field.latex('5');
    factorial.click();
    expect(it.value()).toBe('5!');
});

test('a question without symbols has an empty toolbar and a working field', () => {
    const it = editor(mods, {groups: []});
    expect(it.wrap.querySelectorAll('.sme-tb-btn')).toHaveLength(0);
    it.run({type: 'text', text: '7'});
    expect(it.latex()).toBe('7');
});
