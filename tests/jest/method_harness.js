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
 * An editor with an input method for the tests of 1.5: the real session, commands and history, the vendored
 * MathQuill and the symbols of classes/definitions.php (fixtures/buttons.json). Nothing is replaced.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const $ = require('jquery');
const {loadAmd, loadDefinitions} = require('./amd_loader');

const BUTTONS = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'buttons.json'), 'utf8'));

/**
 * The name of a symbol as symbol_catalogue.js makes it.
 *
 * @param {Object} button Entry of the fixture.
 * @returns {string} Name.
 */
const idOf = (button) => `${button.group}:${button.semantic || button.display || button.template}`;

/** Modules that share one instance, in the order they need each other. */
const SHARED = [
    'structured_input', 'structured_popup', 'button_name', 'formula_tree', 'symbol_catalogue', 'structure_commands',
    'editor_history', 'editor_commands', 'touch_select', 'proposal', 'input_methods', 'editor_session', 'tex2max',
];

/**
 * MathQuill in this window; once per test file.
 *
 * @returns {Object} MathQuill interface.
 */
function mathquill() {
    if (!window.MathQuill) {
        window.jQuery = $;
        // eslint-disable-next-line no-new-func
        new Function('window', 'document', 'jQuery',
            fs.readFileSync(path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js'), 'utf8')
        ).call(window, window, document, $);
    }
    return window.MathQuill.getInterface(2);
}

/**
 * The modules of the editor, each once, as RequireJS keeps them on a page.
 *
 * @returns {Object} Module by name.
 */
function modules() {
    // jsdom has no layout and no scrolling.
    window.scrollBy = jest.fn();
    const deps = {jquery: $};
    const made = {};
    SHARED.forEach((name) => {
        made[name] = loadAmd(name, deps);
        deps[`local_stackmatheditor/${name}`] = made[name];
    });
    made.input_methods.register('flick', loadAmd('smeinput_flick/method', deps), {label: 'Flick', strings: {}});
    made.structured_input.setLimits({min: 2, max: 20, 'default': 5});
    return made;
}

/**
 * The definitions of the server with every group.
 *
 * @param {Object} [extra] More keys.
 * @returns {Object} Definitions.
 */
function definitions(extra = {}) {
    const defs = loadDefinitions();
    defs.groups = {};
    BUTTONS.forEach((button) => {
        defs.groups[button.group] = defs.groups[button.group] || {
            label: button.group, keyboard: ['numbers', 'letters'].indexOf(button.group) !== -1, elements: []
        };
        defs.groups[button.group].elements.push({
            display: button.display, tooltip: `T ${button.display}`, [button.kind]: button.template,
            semantic: button.semantic, left: button.left
        });
    });
    return Object.assign(defs, {strings: {}}, extra);
}

/**
 * An editor with one line.
 *
 * @param {Object} mods Result of modules().
 * @param {Object} [spec] Overrides of the session's specification; adapter and groups (list of keys) among them.
 * @returns {Object} {session, field, input, wrap, defs, value(), latex()}.
 */
function editor(mods, spec = {}) {
    const MQ = mathquill();
    const wrap = document.createElement('div');
    const input = document.createElement('input');
    const span = document.createElement('span');
    const defs = spec.defs || definitions();
    const config = {};
    input.name = 'q1:1_ans1';
    wrap.className = 'sme-input-wrap';
    document.body.appendChild(input);
    document.body.appendChild(wrap);
    (spec.groups || Object.keys(defs.groups)).forEach((key) => {
        config[key] = true;
    });
    const it = {input, wrap, defs, field: null, lockedNow: false};
    it.session = mods.editor_session.create(Object.assign({
        adapter: Object.assign({field: () => it.field, locked: () => it.lockedNow}, spec.adapter),
        config, defs, MQ, input, maxdimension: 5, methods: ['softkeyboard'], giveUp: () => {
            it.gaveUp = true;
        },
    }, spec.session));
    wrap.appendChild(it.session.$el[0]);
    wrap.appendChild(span);
    it.field = MQ.MathField(span, {
        spaceBehavesLikeTab: false, autoOperatorNamesOnlyWholeWord: true, handlers: {edit: () => it.field && it.session.changed()}
    });
    it.session.add(it.field);
    it.session.watch(wrap);
    if (spec.latex) {
        it.field.latex(spec.latex);
    }
    it.session.opened();
    it.latex = () => it.field.latex();
    it.value = (options) => mods.tex2max.convert(it.field.latex(), Object.assign({defs, variableMode: 'stack'}, options));
    it.run = (...commands) => commands.map((command) => it.session.execute(command));
    return it;
}

/**
 * A pointer event; jsdom has no layout, so the coordinates are what the test says.
 *
 * @param {EventTarget} target Element.
 * @param {string} type Type.
 * @param {number} x Horizontal.
 * @param {number} y Vertical.
 * @param {Object} [more] pointerId, pointerType, time.
 * @returns {Event} The event.
 */
function pointer(target, type, x, y, more = {}) {
    const event = new window.MouseEvent(type, {bubbles: true, cancelable: true, clientX: x, clientY: y});
    Object.defineProperty(event, 'pointerId', {value: more.pointerId || 1});
    Object.defineProperty(event, 'pointerType', {value: more.pointerType || 'touch'});
    if (more.time !== undefined) {
        Object.defineProperty(event, 'timeStamp', {value: more.time});
    }
    target.dispatchEvent(event);
    return event;
}

module.exports = {BUTTONS, idOf, mathquill, modules, definitions, editor, pointer};
