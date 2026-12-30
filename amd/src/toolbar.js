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
 * The toolbar of a formula inside free text and of the formula dialog.
 *
 * These two editors have the toolbar and no choice of the input method (1.5): build() opens a session
 * with the toolbar for one field. The answer fields open their own (editor_session.js), with every method
 * the question allows.
 *
 * @module     local_stackmatheditor/toolbar
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'jquery',
    'local_stackmatheditor/editor_session',
    'local_stackmatheditor/structure_commands'
], function($, Session, Structures) {
    'use strict';

    /** Where the session of a toolbar is kept. */
    var SESSION = 'smeSession';

    /**
     * Resolve the target MQ field.
     *
     * @param {Object|Function} target MQ field or getter.
     * @returns {Object|null} MathQuill field.
     */
    function resolve(target) {
        return (typeof target === 'function' ? target() : target) || null;
    }

    /**
     * Build a toolbar.
     *
     * @param {Object|Function} target MQ field or getter.
     * @param {Object} config Enabled group flags.
     * @param {Object} defs Definitions.
     * @param {number} [maxdimension] Chooser limit for this slot, resolved on the server.
     * @returns {jQuery} Toolbar element.
     */
    function build(target, config, defs, maxdimension) {
        var session = Session.create({
            adapter: {
                field: function() {
                    return resolve(target);
                }
            },
            config: config,
            defs: defs,
            maxdimension: maxdimension
        });
        return session.$el.children().first().data(SESSION, session);
    }

    /**
     * Connect a field with its toolbar: a typed integral sign starts the integral where the question
     * offers it (#106), and what is typed can be undone.
     *
     * @param {Object} field MathQuill field.
     * @param {jQuery} $bar Its toolbar.
     */
    function bindTypedStructures(field, $bar) {
        var session = $bar && $bar.length ? $bar.data(SESSION) : null;
        if (!session || !field || typeof field.el !== 'function') {
            return;
        }
        session.add(field);
        session.watch(field.el());
        session.opened();
    }

    /**
     * The history of a field starts from its content now: the formula was just opened.
     *
     * @param {jQuery} $bar Toolbar of the field.
     */
    function opened($bar) {
        var session = $bar && $bar.length ? $bar.data(SESSION) : null;
        if (session) {
            session.opened();
        }
    }

    var structureAtCursor = Structures.structureAtCursor;

    return /** @alias module:local_stackmatheditor/toolbar */ {
        bindTypedStructures: bindTypedStructures,
        build: build,
        opened: opened,
        structureAtCursor: structureAtCursor
    };
});
