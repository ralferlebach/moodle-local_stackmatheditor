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
 * Undo and redo for one answer (1.5).
 *
 * MathQuill keeps no history. This one belongs to the answer, not to a field: a step is the content of
 * every row with the place of the cursor, so a deleted row comes back as well. What is typed without a
 * pause is one step; a command of an input method is one step of its own.
 *
 * The history survives a change of the input method. It is gone with the page.
 *
 * @module     local_stackmatheditor/editor_history
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /** Steps that are kept. */
    var LIMIT = 100;

    /** Typing within this time belongs to the same step, in milliseconds. */
    var PAUSE = 1000;

    /**
     * What a state looks like, without the place of the cursor.
     *
     * @param {Object} state Snapshot with rows.
     * @returns {string} Comparable text.
     */
    function key(state) {
        return JSON.stringify(state.rows);
    }

    /**
     * A history.
     *
     * @param {Function} snapshot Returns the state now: {rows, ...}, only plain data.
     * @param {Function} restore Shows a state again and hands it to STACK like any other change.
     * @param {Function} [now] Clock, for tests.
     * @returns {Object} reset(), changed(), boundary(), takeBack(), undo(), redo(), canUndo(), canRedo().
     */
    function create(snapshot, restore, now) {
        var clock = now || Date.now;
        var states = [];
        var at = -1;
        var last = 0;
        // True when the next change starts a new step whatever the clock says.
        var apart = true;
        var restoring = false;

        /**
         * Forget everything and start from the state now.
         */
        function reset() {
            states = [snapshot()];
            at = 0;
            apart = true;
        }

        /**
         * The next change is a step of its own.
         */
        function boundary() {
            apart = true;
        }

        /**
         * The content may have changed: take the new state into the history.
         *
         * @returns {boolean} True when it was a change.
         */
        function changed() {
            var state;
            var time = clock();
            if (restoring || at < 0) {
                return false;
            }
            state = snapshot();
            if (key(state) === key(states[at])) {
                // Only the cursor moved: undo comes back to where it is.
                states[at] = state;
                return false;
            }
            if (!apart && time - last < PAUSE && at > 0) {
                states[at] = state;
                states.length = at + 1;
            } else {
                states = states.slice(0, at + 1);
                states.push(state);
                if (states.length > LIMIT + 1) {
                    states.shift();
                }
                at = states.length - 1;
            }
            apart = false;
            last = time;
            return true;
        }

        /**
         * Take back a part of the last step: the automatic index of a digit (subscripts.js). It is an
         * undo; redo brings that part back.
         *
         * @param {Function} action Changes the content.
         */
        function takeBack(action) {
            var gone;
            if (restoring || at < 1) {
                action();
                return;
            }
            changed();
            gone = states[at];
            restoring = true;
            try {
                action();
            } finally {
                restoring = false;
            }
            states = states.slice(0, at);
            states.push(snapshot(), gone);
            apart = true;
        }

        /**
         * Go to another state.
         *
         * @param {number} step -1 or 1.
         * @returns {boolean} False when there is none.
         */
        function go(step) {
            var state = states[at + step];
            if (!state) {
                return false;
            }
            restoring = true;
            try {
                restore(state);
            } finally {
                restoring = false;
            }
            at += step;
            apart = true;
            return true;
        }

        return {
            reset: reset,
            boundary: boundary,
            changed: changed,
            takeBack: takeBack,
            undo: function() {
                changed();
                return go(-1);
            },
            redo: function() {
                return go(1);
            },
            canUndo: function() {
                return at > 0;
            },
            canRedo: function() {
                return at >= 0 && at < states.length - 1;
            }
        };
    }

    return /** @alias module:local_stackmatheditor/editor_history */ {
        create: create
    };
});
