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
 * The symbols an input method may offer for one answer.
 *
 * Made from the server's definitions and the groups switched on for the question, with a name for each
 * symbol that a surface can store in a layout: "<group>:<semantic or face>", for example
 * "power_root:√" or "geometry:point2d". What a symbol does to the formula stays here and is not
 * handed to a surface; editor_commands.js looks it up by that name.
 *
 * @module     local_stackmatheditor/symbol_catalogue
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'local_stackmatheditor/button_name'
], function(ButtonName) {
    'use strict';

    /**
     * The name of a symbol.
     *
     * @param {string} group Group key.
     * @param {Object} element Element definition.
     * @returns {string} Name.
     */
    function idOf(group, element) {
        return group + ':' + (element.semantic || element.display || element.write || element.cmd || element.popup);
    }

    /**
     * What a symbol does: 'popup', 'write', 'cmd', or '' for a definition without any.
     *
     * @param {Object} element Element definition.
     * @returns {string} Kind.
     */
    function kindOf(element) {
        return ['popup', 'write', 'cmd'].filter(function(kind) {
            return element[kind];
        })[0] || '';
    }

    /**
     * What can be read of a small formula.
     *
     * @param {string} html Constant of classes/definitions.php.
     * @returns {string} Text, "a⁄b" for the fraction.
     */
    function textOf(html) {
        return new DOMParser().parseFromString(html, 'text/html').body.textContent;
    }

    /**
     * A symbol as a surface sees it.
     *
     * @param {string} group Group key.
     * @param {Object} element Element definition.
     * @returns {Object} {id, face, html, tooltip, label, opens, glyph, wraps, text}.
     */
    function view(group, element) {
        var kind = kindOf(element);
        var face = element.display_html ? textOf(element.display_html) : element.display || element[kind];
        return {
            id: idOf(group, element),
            face: face,
            // A constant of classes/definitions.php (the fraction glyph), never user content (#122).
            html: element.display_html || '',
            tooltip: element.tooltip || '',
            // What is seen and what it means, for screen readers and voice control (WCAG 2.5.3, #147).
            label: element.tooltip ? ButtonName.forButton(element.tooltip, face) : face,
            // The chooser it opens, or ''.
            opens: kind === 'popup' ? element.popup : '',
            // A template whose face is one symbol is what that symbol means when it is typed (#106).
            // Not a letter or digit: "i" and "e" must not turn typed letters into constants.
            glyph: kind === 'write' && typeof element.display === 'string'
                && Array.from(element.display).length === 1 && element.display.charCodeAt(0) >= 128 ? element.display : '',
            // It takes in what is selected (editor_commands.js).
            wraps: kind === 'write' && /\{\}|\\left.*\\right|^!$/.test(element.write) && element.write.charAt(0) !== '_',
            // A letter or a digit, or ''.
            text: kind === 'write' && /^[A-Za-z0-9.,]$/.test(element.write) ? element.write : ''
        };
    }

    /**
     * The catalogue of one answer.
     *
     * @param {Object} config Group key => on, from the slot's configuration.
     * @param {Object} defs Runtime definitions.
     * @returns {{groups: Object[], find: Function}} The groups for the surface ({key, label, keyboard,
     *     elements}), and find(id), which gives the definition of a symbol or null.
     */
    function create(config, defs) {
        var all = (defs && (defs.groups || defs.elementGroups)) || {};
        var known = Object.create(null);
        var groups = [];
        // Only groups the definitions have, asked for by name (#153): a configuration is data, and a
        // key in it may be spelt like one of Object's own members.
        Object.keys(config && typeof config === 'object' ? config : {}).forEach(function(key) {
            if (!config[key] || !Object.prototype.hasOwnProperty.call(all, key)) {
                return;
            }
            var elements = (all[key].elements || []).filter(kindOf).map(function(element) {
                var symbol = view(key, element);
                known[symbol.id] = element;
                return symbol;
            });
            if (elements.length) {
                groups.push({key: key, label: all[key].label || key, keyboard: !!all[key].keyboard, elements: elements});
            }
        });
        return {
            groups: groups,
            find: function(id) {
                return known[id] || null;
            }
        };
    }

    return /** @alias module:local_stackmatheditor/symbol_catalogue */ {
        create: create,
        kindOf: kindOf
    };
});
