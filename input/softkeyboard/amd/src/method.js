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
 * The toolbar: one button per symbol, in the groups the question offers.
 *
 * The input method of every version before 1.5. It only draws: what a button does to the formula is the
 * business of the editor (local_stackmatheditor/editor_commands).
 *
 * @module     smeinput_softkeyboard/method
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'smeinput_softkeyboard/layout'
], function(Layout) {
    'use strict';

    /**
     * An element with a class.
     *
     * @param {string} tag Tag.
     * @param {string} classes Classes.
     * @returns {HTMLElement}
     */
    function make(tag, classes) {
        var element = document.createElement(tag);
        element.className = classes;
        return element;
    }

    /**
     * Give a group the structure its break rule needs.
     *
     * Up to five buttons: nothing to do, the group stays whole. Beyond that, the first three and
     * the last three move into a cluster each, and the buttons in between stay direct children
     * of the group so that flexbox can break between them.
     *
     * The middle buttons are deliberately not wrapped in an element of their own, not even in
     * one with display:contents: that has a history of dropping elements from the accessibility tree.
     * The order of the buttons is untouched, so the DOM order, the visual order and the tab order
     * stay the same.
     *
     * @param {HTMLElement} group Group element with its buttons.
     */
    function clusterGroup(group) {
        var buttons = Array.prototype.slice.call(group.children);
        var layout = Layout.plan(buttons.length);
        var start;
        var end;
        if (layout.atomic) {
            return;
        }
        start = make('span', 'sme-tb-cluster sme-tb-cluster-start');
        end = make('span', 'sme-tb-cluster sme-tb-cluster-end');
        buttons.slice(0, layout.start).forEach(function(button) {
            start.appendChild(button);
        });
        buttons.slice(buttons.length - layout.end).forEach(function(button) {
            end.appendChild(button);
        });
        group.classList.add('sme-tb-group-wrap');
        group.insertBefore(start, group.firstChild);
        group.appendChild(end);
    }

    /**
     * One button.
     *
     * @param {Object} symbol Symbol of the catalogue.
     * @param {Object} host Host.
     * @returns {HTMLElement}
     */
    function makeButton(symbol, host) {
        var button = make('button', 'btn btn-sm btn-outline-secondary sme-tb-btn');
        var face;
        button.type = 'button';
        button.title = symbol.tooltip || symbol.face;
        if (symbol.html) {
            face = make('span', 'sme-tb-lbl sme-tb-lbl-html');
            // Only a constant of classes/definitions.php (the fraction glyph
            // <sup>a</sup>&#x2044;<sub>b</sub>), never user or teacher content (#122).
            // nosemgrep: sme-dom-xss-html-sink, insecure-document-method, insecure-innerhtml
            face.innerHTML = symbol.html;
            button.appendChild(face);
        } else {
            button.textContent = symbol.face;
        }
        if (symbol.tooltip) {
            button.setAttribute('aria-label', symbol.label);
        }
        if (symbol.glyph) {
            button.setAttribute('data-sme-glyph', symbol.glyph);
        }
        if (symbol.opens) {
            button.setAttribute('aria-haspopup', 'dialog');
            button.setAttribute('aria-expanded', 'false');
            // Which chooser this button opens, so a browser test can find it without relying on
            // a translated label.
            button.setAttribute('data-command', symbol.opens);
        }
        // The formula keeps the focus.
        button.addEventListener('mousedown', function(event) {
            event.preventDefault();
            event.stopPropagation();
        });
        button.addEventListener('click', function(event) {
            event.preventDefault();
            event.stopPropagation();
            host.execute({type: 'insert', id: symbol.id, anchor: button});
        });
        return button;
    }

    /**
     * Draw the toolbar into the editor.
     *
     * @param {Object} host What the editor offers.
     * @returns {Object} The surface; it is always there and does not care about the focus.
     */
    function create(host) {
        var bar = make('div', 'sme-toolbar');
        host.groups.forEach(function(group) {
            var element;
            if (group.keyboard) {
                // Digits and letters are on the keyboard.
                return;
            }
            element = make('span', 'sme-tb-group');
            element.setAttribute('data-group', group.key);
            group.elements.forEach(function(symbol) {
                element.appendChild(makeButton(symbol, host));
            });
            clusterGroup(element);
            bar.appendChild(element);
        });
        host.place.appendChild(bar);
        return {
            destroy: function() {
                bar.remove();
            }
        };
    }

    return /** @alias module:smeinput_softkeyboard/method */ {
        create: create
    };
});
