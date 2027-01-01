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
 * The choice of the input method at a field; with one method, the on/off switch of the editor.
 *
 * A student can put the editor away - to see more of the question on a phone, or to type STACK
 * syntax directly. Switching off hands the current answer to the original STACK input in Maxima
 * syntax and puts that input back where it belongs; switching on takes whatever is in the input
 * now, including anything typed while the editor was away, back into the editor.
 *
 * The module owns the switch and the two CSS classes, nothing else: what "hand over" means is
 * the caller's business, because only the caller knows whether it is driving one field or a
 * system of equations.
 *
 * Since 1.5 there can be more than one input method. Where the student may choose between two or more,
 * a list takes the place of the switch; "without the editor" is one of its entries where it is
 * allowed. The choice works like the switch always did: at once at this field only, and from the next
 * page on as the start of every field.
 *
 * Plain DOM, so the behaviour can be tested without a browser and without MathQuill.
 *
 * @module     local_stackmatheditor/editor_toggle
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['local_stackmatheditor/input_methods'], function(InputMethods) {
    'use strict';

    /**
     * Class that parks the original input off screen.
     *
     * Never display:none - the field stays focusable, stays in the accessibility tree, and stays
     * where STACK expects it for validation feedback.
     *
     * @type {string}
     */
    var HIDDEN_INPUT_CLASS = 'sme-original-hidden';

    /**
     * Counter for the checkbox ids.
     *
     * The id must not look like a STACK input: the editor looks for "_ans" in name and id, and a
     * switch called sme-toggle-q1:1_ans1 would be picked up as an input and get an editor of its
     * own, and that one another one.
     *
     * @type {number}
     */
    var switchCount = 0;

    /**
     * Class that hides the editor.
     *
     * @type {string}
     */
    var HIDDEN_CLASS = 'sme-hidden';

    /**
     * Park the original input off screen.
     *
     * @param {HTMLElement} input Original STACK input.
     */
    function hideOriginal(input) {
        input.classList.add(HIDDEN_INPUT_CLASS);
    }

    /**
     * Put the original input back in its place.
     *
     * @param {HTMLElement} input Original STACK input.
     */
    function showOriginal(input) {
        input.classList.remove(HIDDEN_INPUT_CLASS);
    }

    /**
     * A language string the caller injected, or Moodle's marker for a missing one.
     *
     * The strings are a contract with the server (definitions::get_js_strings()). An English
     * fallback here would hide a missing string from every language but English; "[[key]]" is
     * what Moodle itself shows for a missing string, and the Jest suite fails on it.
     *
     * @param {Object} strings Injected strings.
     * @param {string} key String identifier.
     * @returns {string} The text.
     */
    function text(strings, key) {
        return (typeof strings[key] === 'string' && strings[key]) ? strings[key] : '[[' + key + ']]';
    }

    /**
     * Build the switch.
     *
     * @param {Object} spec Configuration.
     * @param {HTMLElement} spec.input Original STACK input.
     * @param {Array} spec.editor Elements that make up the editor and are hidden with it.
     * @param {Function} spec.toInput Write the editor's answer into the input, as Maxima.
     * @param {Function} spec.toEditor Read the input's answer back into the editor and check that it
     *     is visible there, before it returns. Returning false means it is not: the input stays
     *     shown (#154).
     * @param {Object} spec.strings Language strings.
     * @param {Object} [spec.methods] The input methods, where there are any to choose from: {names, label(name),
     *     current(), choose(name, done)}. "none" among the names stands for the plain input.
     * @returns {Object} The element, an apply(on, initial) function, and refresh().
     */
    function create(spec) {
        var strings = spec.strings || {};
        var id = 'sme-editor-switch-' + (++switchCount);
        var element = document.createElement('div');
        var methods = spec.methods || {names: [InputMethods.NONE, ''], current: function() {
            return '';
        }};
        var real = methods.names.filter(function(name) {
            return name !== InputMethods.NONE;
        });
        // A list for two methods or more; a switch for one.
        var list = real.length > 1;
        var box = document.createElement(list ? 'select' : 'input');
        var shown = true;
        var label = document.createElement('label');
        var status = document.createElement('span');

        box.id = id;
        label.setAttribute('for', id);
        if (list) {
            element.className = 'sme-method-choice';
            box.className = 'form-select custom-select custom-select-sm form-select-sm sme-method-select';
            methods.names.forEach(function(name) {
                var option = document.createElement('option');
                option.value = name;
                option.textContent = name === InputMethods.NONE ? text(strings, 'inputmethod_none') : methods.label(name);
                box.appendChild(option);
            });
            label.className = 'sme-method-label';
            label.textContent = text(strings, 'inputmethod_choice');
        } else {
            element.className = 'sme-toggle form-check form-switch';
            box.type = 'checkbox';
            box.className = 'form-check-input sme-toggle-input';
            box.setAttribute('role', 'switch');
            box.setAttribute('aria-label', text(strings, 'toggle_editor'));
            label.className = 'form-check-label sme-toggle-label';
            label.textContent = text(strings, 'toggle_editor');
        }

        // The state is also read out, not only shown by the position of the switch.
        status.className = 'sme-toggle-status sr-only visually-hidden';
        status.setAttribute('aria-live', 'polite');

        element.appendChild(list ? label : box);
        element.appendChild(list ? box : label);
        element.appendChild(status);

        /**
         * Show the state that applies now in the control, and say it.
         *
         * @param {boolean} on True for the editor, false for the plain input.
         */
        function refresh(on) {
            if (list) {
                box.value = on ? methods.current() : InputMethods.NONE;
                status.textContent = on ? methods.label(methods.current()) : text(strings, 'toggle_editor_off');
                return;
            }
            box.checked = on;
            status.textContent = on
                ? text(strings, 'toggle_editor_on')
                : text(strings, 'toggle_editor_off');
            element.setAttribute('title', status.textContent);
        }

        /**
         * Show or hide the editor.
         *
         * @param {boolean} on True for the editor, false for the plain input.
         * @param {boolean} initial True while applying the remembered choice.
         * @returns {boolean} False when the editor could not take the answer; the input stays.
         */
        function apply(on, initial) {
            if (on) {
                // On the first application the editor already holds the answer - it was just
                // built from it. Reading it back would rebuild the field for nothing, and in
                // the system editor it would throw away rows that were created a moment ago.
                // The input is hidden by the mount then, once the answer is shown (#154).
                if (!initial) {
                    if (spec.toEditor() === false) {
                        return false;
                    }
                    hideOriginal(spec.input);
                }
            } else {
                spec.toInput();
                showOriginal(spec.input);
            }

            (spec.editor || []).forEach(function(part) {
                if (!part) {
                    return;
                }
                if (on) {
                    part.classList.remove(HIDDEN_CLASS);
                } else {
                    part.classList.add(HIDDEN_CLASS);
                }
            });

            refresh(on);

            if (!initial) {
                InputMethods.remember(on ? methods.current() || real[0] || InputMethods.SOFTKEYBOARD : InputMethods.NONE);
            }
            shown = on;
            return true;
        }

        /**
         * The student chose an entry of the list.
         *
         * @param {string} name Method, or "none".
         */
        function chosen(name) {
            if (name === InputMethods.NONE) {
                apply(false, false);
                return;
            }
            // The answer first: an editor that cannot show it stays away, whatever its keys.
            if (!shown && apply(true, false) === false) {
                refresh(false);
                return;
            }
            InputMethods.remember(name);
            if (name !== methods.current()) {
                methods.choose(name, function() {
                    // Not the one chosen when that one failed.
                    refresh(shown);
                });
            }
        }

        box.addEventListener('change', function() {
            if (list) {
                chosen(box.value);
            } else {
                apply(box.checked, false);
            }
        });

        return {element: element, apply: apply, input: box, refresh: function() {
            refresh(shown);
        }};
    }

    return /** @alias module:local_stackmatheditor/editor_toggle */ {
        HIDDEN_CLASS: HIDDEN_CLASS,
        HIDDEN_INPUT_CLASS: HIDDEN_INPUT_CLASS,
        text: text,
        hideOriginal: hideOriginal,
        showOriginal: showOriginal,
        create: create
    };
});
