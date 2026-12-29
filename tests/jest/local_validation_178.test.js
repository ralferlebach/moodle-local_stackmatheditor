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
 * #178: the message below an editor whose content is not finished, also when its texts cannot be
 * fetched or arrive late; and the operator table asked for something it does not have.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {loadAmd} = require('./amd_loader');

/** Let promises settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const box = () => document.querySelector('.sme-local-validation');

/**
 * The module with the given answer of core/str, and an editor to show messages for.
 *
 * @param {Function} strings Str.get_strings().
 * @returns {{show: Function, anchor: HTMLElement}} show(problems).
 */
function open(strings) {
    document.body.innerHTML = '<div><span id="editor"></span></div>';
    const anchor = document.getElementById('editor');
    const module = loadAmd('local_validation', {'core/str': {['get_strings']: strings}});
    return {show: (problems) => module.show(anchor, problems), anchor};
}

test('each problem is said once, and the message goes when there is none', async() => {
    const {show} = open((list) => Promise.resolve(list.map((item) => `[${item.key}]`)));
    show(['one', 'two', 'one']);
    await settle();
    expect(box().textContent).toBe('[one] [two]');
    expect([box().hidden, box().getAttribute('role'), box().getAttribute('aria-live')]).toEqual([false, 'status', 'polite']);
    show([]);
    expect([box().hidden, box().textContent]).toEqual([true, '']);
    show(undefined);
    expect(box().hidden).toBe(true);
    expect(document.querySelectorAll('.sme-local-validation').length).toBe(1);
});

test('texts that cannot be fetched: the student sees the codes, not an empty box', async() => {
    const {show} = open(() => Promise.reject(new Error('offline')));
    show(['one', 'two']);
    await settle();
    expect([box().hidden, box().textContent]).toEqual([false, 'one, two']);
});

test('an answer that comes late does not bring an old message back', async() => {
    const answers = [];
    const {show} = open(() => new Promise((resolve) => answers.push(resolve)));
    show(['one']);
    show(['two']);
    answers[1](['second']);
    await settle();
    answers[0](['first']);
    await settle();
    expect(box().textContent).toBe('second');
});

test('the operator table: an entry by its name, nothing for a name it does not have', () => {
    const map = loadAmd('operator_map');
    expect(map.byName('cup').maxima).toBe('union');
    expect(map.byName('and').maxima).toBe('and');
    expect(map.byName('nand')).toBeNull();
});
