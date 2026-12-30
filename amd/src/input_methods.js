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
 * The input methods of the page: which one a field may use, starts with, and where its module is.
 *
 * An input method is a subplugin (input/NAME) with the module smeinput_NAME/method. That module exports
 * create(host) and gets nothing but the host: keys, texts and execute() - see editor_session.js. The page
 * says which methods there are; "none" is the STACK input without the editor and has no module.
 *
 * The student's choice is remembered in this browser and is never sent anywhere.
 *
 * @module     local_stackmatheditor/input_methods
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /** The plain STACK input. */
    var NONE = 'none';

    /** The method of the versions before 1.5; it stands in for one that fails, where it is allowed. */
    var SOFTKEYBOARD = 'softkeyboard';

    /** Where the choice is remembered: one for the whole site, not one per question. */
    var STORAGE_KEY = 'local_stackmatheditor_input_method';

    /** The switch of the versions before 1.5: '1' means the editor was switched off. */
    var OLD_KEY = 'local_stackmatheditor_editor_off';

    /** What the server said about each method: name => {module, label, kinds, config, strings}. */
    var known = {};

    /** Loaded modules by method; false for one that could not be loaded. */
    var modules = {};

    /**
     * Take what the page says about the methods.
     *
     * @param {Object} ctx Shared context; gets the methods and variables per slot, and those of a field the
     *     slot map says nothing about.
     * @param {Object} runtime Runtime data of the page.
     */
    function configure(ctx, runtime) {
        known = runtime.inputMethods || {};
        ctx.slotInputMethods = runtime.slotInputMethods || {};
        ctx.defaultInputMethods = runtime.defaultInputMethods || null;
        ctx.slotVariables = runtime.slotVariables || {};
        ctx.defaultVariables = runtime.defaultVariables || null;
    }

    /**
     * Take a module that is there already.
     *
     * @param {string} name Method.
     * @param {Object|boolean} module Its module, or false when it cannot be loaded.
     * @param {Object} [info] What the server would say about it.
     */
    function register(name, module, info) {
        modules[name] = module;
        if (info) {
            known[name] = info;
        }
    }

    /**
     * What is known about a method.
     *
     * @param {string} name Method.
     * @returns {Object} {module, label, kinds, config, strings}; empty for an unknown one.
     */
    function info(name) {
        return Object.prototype.hasOwnProperty.call(known, name) ? known[name] : {};
    }

    /**
     * The module of a method, once it is loaded.
     *
     * @param {string} name Method.
     * @returns {?Object} Module, or null.
     */
    function get(name) {
        var module = Object.prototype.hasOwnProperty.call(modules, name) ? modules[name] : null;
        return module && typeof module.create === 'function' ? module : null;
    }

    /**
     * Load the modules of some methods. One that fails is remembered as failed and does not keep the
     * others or the editor.
     *
     * @param {string[]} names Methods.
     * @param {Function} done Called when each is loaded or has failed; at once when all were asked before.
     */
    function load(names, done) {
        var wanted = names.filter(function(name, index) {
            return name !== NONE && names.indexOf(name) === index && !Object.prototype.hasOwnProperty.call(modules, name);
        });
        var open = wanted.length;
        /**
         * One of them has an answer.
         *
         * @param {string} name Method.
         * @param {Object|boolean} module Module, or false.
         */
        function answered(name, module) {
            modules[name] = module;
            open--;
            if (!open) {
                done();
            }
        }
        if (!open) {
            done();
            return;
        }
        wanted.forEach(function(name) {
            if (!info(name).module || typeof require !== 'function') {
                answered(name, false);
                return;
            }
            // The name of a subplugin's module, from the server (input_methods::export_for_js()).
            // nosemgrep: detect-non-literal-require
            require([info(name).module], function(module) {
                answered(name, module);
            }, function() {
                answered(name, false);
            });
        });
    }

    /**
     * What a slot may use, as the server decided it.
     *
     * @param {Object} ctx Shared context.
     * @param {string} slot Slot number as a string.
     * @returns {{allowed: string[], start: string}} Without any word from the server: what 1.4 offered.
     */
    function ofSlot(ctx, slot) {
        var perslot = ctx.slotInputMethods || {};
        if (Object.prototype.hasOwnProperty.call(perslot, slot)) {
            return perslot[slot];
        }
        return ctx.defaultInputMethods || {allowed: [NONE, SOFTKEYBOARD], start: SOFTKEYBOARD};
    }

    /**
     * The methods of a slot that can be used for a kind of answer.
     *
     * @param {Object} ctx Shared context.
     * @param {string} slot Slot number as a string.
     * @param {string} kind 'line', 'lines' or 'freetext'.
     * @returns {string[]} Names in the order of the choice, "none" among them where it is allowed.
     */
    function allowed(ctx, slot, kind) {
        return ofSlot(ctx, slot).allowed.filter(function(name) {
            var kinds = info(name).kinds;
            return name === NONE || !kinds || kinds.indexOf(kind) !== -1;
        });
    }

    /**
     * Is there a method for this answer at all? Without one the student has the plain STACK input.
     *
     * @param {Object} ctx Shared context.
     * @param {string} slot Slot number as a string.
     * @param {string} kind 'line', 'lines' or 'freetext'.
     * @returns {boolean}
     */
    function any(ctx, slot, kind) {
        return allowed(ctx, slot, kind).some(function(name) {
            return name !== NONE;
        });
    }

    /**
     * The choice remembered in this browser.
     *
     * @returns {string} Method, or '' when nothing was chosen or the storage is blocked.
     */
    function remembered() {
        try {
            return window.localStorage.getItem(STORAGE_KEY)
                || (window.localStorage.getItem(OLD_KEY) === '1' ? NONE : '');
        } catch (e) {
            return '';
        }
    }

    /**
     * Remember a choice for every field from the next page on.
     *
     * @param {string} name Method.
     */
    function remember(name) {
        try {
            window.localStorage.setItem(STORAGE_KEY, name);
            window.localStorage.removeItem(OLD_KEY);
        } catch (e) {
            return;
        }
    }

    /**
     * The method a field starts with: the remembered one where it is allowed, else the author's.
     *
     * @param {Object} ctx Shared context.
     * @param {string} slot Slot number as a string.
     * @param {string} kind 'line', 'lines' or 'freetext'.
     * @returns {string} Method; "none" only when it was chosen or set.
     */
    function start(ctx, slot, kind) {
        var names = allowed(ctx, slot, kind);
        var wish = [remembered(), ofSlot(ctx, slot).start].filter(function(name) {
            return names.indexOf(name) !== -1;
        })[0];
        return wish || names.filter(function(name) {
            return name !== NONE;
        })[0] || NONE;
    }

    /**
     * The method that shows while "none" is on, ready for the student to switch the editor on.
     *
     * @param {Object} ctx Shared context.
     * @param {string} slot Slot number as a string.
     * @param {string} kind 'line', 'lines' or 'freetext'.
     * @returns {string} A method that is not "none", or '' without one.
     */
    function startShown(ctx, slot, kind) {
        var names = allowed(ctx, slot, kind).filter(function(name) {
            return name !== NONE;
        });
        return [start(ctx, slot, kind), ofSlot(ctx, slot).start].filter(function(name) {
            return names.indexOf(name) !== -1;
        })[0] || names[0] || '';
    }

    /**
     * The methods to load before the fields are built: what they start with, and what stands in.
     *
     * @param {Object} ctx Shared context.
     * @returns {string[]} Names.
     */
    function first(ctx) {
        var slots = Object.keys(ctx.slotInputMethods || {}).concat(['']);
        var names = [];
        slots.forEach(function(slot) {
            ['line', 'lines', 'freetext'].forEach(function(kind) {
                var name = startShown(ctx, slot, kind);
                if (name && names.indexOf(name) === -1) {
                    names.push(name);
                }
                if (allowed(ctx, slot, kind).indexOf(SOFTKEYBOARD) !== -1 && names.indexOf(SOFTKEYBOARD) === -1) {
                    names.push(SOFTKEYBOARD);
                }
            });
        });
        return names;
    }

    /**
     * The definitions of one answer: those of the page and the names of its variables, which the
     * converter keeps whole in every variable mode.
     *
     * @param {Object} ctx Shared context.
     * @param {string} slot Slot number as a string.
     * @returns {Object} Definitions.
     */
    function defsFor(ctx, slot) {
        var lists = variables(ctx, slot);
        var names = lists.first.concat(lists.second);
        var defs;
        if (!names.length) {
            return ctx.defs;
        }
        defs = Object.create(ctx.defs || null);
        defs.variables = names;
        return defs;
    }

    /**
     * The variables of a slot.
     *
     * @param {Object} ctx Shared context.
     * @param {string} slot Slot number as a string.
     * @returns {{first: string[], second: string[]}} Names.
     */
    function variables(ctx, slot) {
        var perslot = ctx.slotVariables || {};
        var lists = Object.prototype.hasOwnProperty.call(perslot, slot) ? perslot[slot] : ctx.defaultVariables;
        return {first: (lists && lists.first) || [], second: (lists && lists.second) || []};
    }

    return /** @alias module:local_stackmatheditor/input_methods */ {
        NONE: NONE,
        SOFTKEYBOARD: SOFTKEYBOARD,
        STORAGE_KEY: STORAGE_KEY,
        configure: configure,
        register: register,
        info: info,
        get: get,
        load: load,
        allowed: allowed,
        any: any,
        remembered: remembered,
        remember: remember,
        start: start,
        startShown: startShown,
        first: first,
        variables: variables,
        defsFor: defsFor
    };
});
