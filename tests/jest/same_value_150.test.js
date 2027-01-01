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
 * The same formula gives STACK the same value, whichever input method the student uses (#117, P13): every
 * symbol through its toolbar button, through its place on the Flick keys, and, where there are keys for it,
 * typed.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {BUTTONS, idOf, modules, editor, definitions, pointer} = require('./method_harness');
const {loadAmd} = require('./amd_loader');

const Layout = loadAmd('smeinput_flick/layout');
const MODES = ['explicit_single', 'explicit_multi', 'space_single', 'space_multi', 'stack'];
const DEFS = definitions();
let mods;

beforeEach(() => {
    document.body.innerHTML = '';
    mods = modules();
});

/**
 * Every place of the Flick keys that inserts one symbol of the catalogue as it is.
 *
 * @returns {Object} Name of the symbol => {page, key, at}.
 */
function places() {
    const it = editor(mods, {defs: DEFS});
    const found = {};
    mods.input_methods.register('look', {create: (host) => {
        const layout = Layout.create(host);
        const add = (page, tab, keys) => keys.forEach((key, index) => key.forEach((entry, at) => {
            const command = entry && entry.commands.length === 1 && entry.commands[0];
            if (command && command.type === 'insert' && !(command.id in found)) {
                found[command.id] = {page, tab, index, at, command};
            }
        }));
        layout.tabs.forEach((tab) => add('tab', tab.key, tab.keys));
        add('operations', '', layout.operations);
        add('foot', '', layout.foot);
        return {};
    }});
    it.session.choose('look');
    return found;
}

/**
 * Finish what a symbol started so that it can be converted: a 2 in every empty place.
 *
 * @param {Object} it Editor.
 */
function complete(it) {
    const Tree = mods.formula_tree;
    const root = it.field.__controller.root;
    it.run({type: 'text', text: '2'});
    for (let i = 0; i < 12; i++) {
        const empty = root.ends[-1] && Tree.firstEmpty(root.ends[-1], root.ends[1]);
        if (!empty) {
            break;
        }
        Tree.cursorOf(it.field).insAtRightEnd(empty);
        it.field.typedText('2');
    }
}

const values = (it) => MODES.map((variableMode) => it.value({variableMode}));
// Letters and digits have no button on the toolbar: there they are typed.
const TYPED = BUTTONS.filter((button) => ['numbers', 'letters'].indexOf(button.group) !== -1);
const DRAWN = BUTTONS.filter((button) => TYPED.indexOf(button) === -1 && button.kind !== 'popup');

test('every symbol a question can offer is on the Flick keys', () => {
    const found = places();
    const missing = BUTTONS.map(idOf).filter((id) => !(id in found));
    expect(missing).toEqual([]);
});

test('button and flick give the same value in every variable mode', () => {
    const found = places();
    expect(DRAWN.length).toBeGreaterThan(90);
    DRAWN.forEach((button) => {
        const id = idOf(button);
        document.body.innerHTML = '';
        const toolbar = editor(mods, {defs: DEFS, latex: '3'});
        const group = toolbar.wrap.querySelector(`[data-group="${button.group}"]`);
        const index = BUTTONS.filter((other) => other.group === button.group).indexOf(button);
        group.querySelectorAll('.sme-tb-btn')[index].click();
        const place = found[id];
        const flick = editor(mods, {defs: DEFS, latex: '3', session: {methods: ['flick']}});
        flick.field.focus();
        if (place.page === 'tab') {
            document.querySelector(`.sme-flick-tab[data-tab="${place.tab}"]`).click();
        }
        const key = document.querySelector(`.sme-flick-key[data-key="${place.page}${place.index}"]`);
        const move = [[0, 0], [-40, 0], [0, -40], [40, 0], [0, 40], [-40, -40], [40, -40], [40, 40], [-40, 40]][place.at];
        // An integral on the keys is one for the question's variable: x, as the button's.
        pointer(key, 'pointerdown', 200, 200, {time: 0});
        pointer(document, 'pointermove', 200 + move[0], 200 + move[1]);
        pointer(document, 'pointerup', 200 + move[0], 200 + move[1], {time: 50});
        expect([id, flick.latex()]).toEqual([id, toolbar.latex()]);
        complete(toolbar);
        complete(flick);
        expect([id, ...values(flick)]).toEqual([id, ...values(toolbar)]);
        flick.session.close(true);
    });
});

test('digits and letters on the keys are what the keyboard types', () => {
    const typed = editor(mods, {defs: DEFS});
    const sent = editor(mods, {defs: DEFS});
    TYPED.forEach((button) => {
        typed.field.latex('');
        sent.field.latex('');
        typed.field.typedText(button.template);
        sent.run({type: 'insert', id: `${button.group}:${button.display}`});
        expect([button.display, sent.latex()]).toEqual([button.display, typed.latex()]);
    });
});
