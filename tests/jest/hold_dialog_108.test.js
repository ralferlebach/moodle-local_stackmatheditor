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
 * The decision dialog of #108 (contract 4.3, V2): every held answer as text, "back" by default,
 * only an explicit "continue" continues; a dialog that cannot open asks with confirm().
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const $ = require('jquery');
const {loadAmd} = require('./amd_loader');

const TEXTS = {title: 'T', intro: 'I', saved: 'S', nocopy: 'N', back: 'B', continue: 'C'};
const ITEMS = [
    {question: 'Question 1', reason: '<b>r</b>', saved: '<img src=x onerror="window.__x=1">', kept: true},
    {question: 'Question <i>2</i>', reason: 'r2', saved: '', kept: false}
];

/**
 * A stand-in for core/modal_save_cancel.
 *
 * @param {string} press 'save', 'cancel' or 'hidden'.
 * @returns {Object} Module and the last modal.
 */
function fakeModal(press) {
    const events = {save: 'sv', cancel: 'cl', hidden: 'hd', shown: 'sh'};
    const mod = {last: null, events};
    mod.Modal = {create: (config) => {
        const root = $('<div>');
        const bodyEl = $('<div>');
        const footer = $('<div><button data-action="cancel">B</button><button data-action="save">C</button></div>');
        root.append(bodyEl, footer);
        document.body.appendChild(root[0]);
        const modal = {config, getRoot: () => root, getBody: () => bodyEl, getFooter: () => footer,
            show: () => {
                root.trigger(events.shown);
                root.trigger(events[press]);
            }};
        mod.last = modal;
        return Promise.resolve(modal);
    }};
    return mod;
}

beforeEach(() => {
    document.body.innerHTML = '';
});

test('the items are text: nothing of them becomes markup', () => {
    const Dialog = loadAmd('hold_dialog', {jquery: $, 'core/modal_save_cancel': {}, 'core/modal_events': {}});
    const body = Dialog._body(ITEMS, TEXTS)[0];
    document.body.appendChild(body);
    expect(body.querySelectorAll('img, b, i:not(.fa)').length).toBe(0);
    expect(body.textContent).toContain('<img src=x');
    expect(body.querySelectorAll('.sme-hold-item').length).toBe(2);
    expect(body.querySelectorAll('.sme-hold-nocopy').length).toBe(1);
    expect(window.__x).toBeUndefined();
});

test.each([['save', true], ['cancel', false], ['hidden', false]])('%s answers %s', async(press, expected) => {
    const fake = fakeModal(press);
    const Dialog = loadAmd('hold_dialog', {jquery: $, 'core/modal_save_cancel': fake.Modal, 'core/modal_events': fake.events});
    await expect(Dialog.decide(ITEMS, TEXTS)).resolves.toBe(expected);
    expect(fake.last.config.buttons).toEqual({save: 'C', cancel: 'B'});
});

test('the safe choice has the focus when the dialog is shown', async() => {
    const fake = fakeModal('cancel');
    const Dialog = loadAmd('hold_dialog', {jquery: $, 'core/modal_save_cancel': fake.Modal, 'core/modal_events': fake.events});
    let focused = null;
    document.addEventListener('focusin', (e) => {
        focused = focused || e.target;
    });
    await Dialog.decide(ITEMS, TEXTS);
    expect(focused && focused.getAttribute('data-action')).toBe('cancel');
});

test('a second request while one is open is no decision', async() => {
    let resolveCreate;
    const Modal = {create: () => new Promise((r) => {
        resolveCreate = r;
    })};
    const Dialog = loadAmd('hold_dialog', {jquery: $, 'core/modal_save_cancel': Modal, 'core/modal_events': {}});
    const first = Dialog.decide(ITEMS, TEXTS);
    await expect(Dialog.decide(ITEMS, TEXTS)).resolves.toBe(false);
    expect(typeof resolveCreate).toBe('function');
    expect(first).toBeInstanceOf(Promise);
});

test('no modal: confirm() asks in plain text, and only its yes continues', async() => {
    const Dialog = loadAmd('hold_dialog', {jquery: $, 'core/modal_save_cancel': {}, 'core/modal_events': {}});
    const asked = [];
    window.confirm = (text) => {
        asked.push(text);
        return asked.length === 2;
    };
    await expect(Dialog.decide(ITEMS, TEXTS)).resolves.toBe(false);
    await expect(Dialog.decide(ITEMS, TEXTS)).resolves.toBe(true);
    expect(asked[0]).toContain('Question 1: <b>r</b>');
    expect(asked[0]).toContain('N');
});
