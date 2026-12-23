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
 * An editor takes the place of a STACK input completely, or not at all (#154).
 *
 * Building an editor is a transaction. The original input is hidden only when the editor stands;
 * if any step throws - MathQuill, the toolbar, drawing the stored answer a tick later, or the check
 * that MathQuill drew anything of it -, everything done so far is undone and the original input is
 * what it was: visible, usable, with its value.
 * The student answers in plain text, STACK validates and grades as without the plugin, and the
 * other inputs of the page get their editors.
 *
 * Each step that leaves something behind registers how to undo it (own(), listen(), undo()).
 * Whatever runs later on behalf of the editor goes through later() or guard(): after a failure it
 * does nothing, and if it throws itself, the editor steps back then.
 *
 * An input whose editor failed is marked and not tried again: a second try would fail for the same
 * reason, on every change of the page. A question rendered anew has a new input and gets a new try.
 *
 * @module     local_stackmatheditor/safe_mount
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['local_stackmatheditor/editor_toggle'], function(Toggle) {
    'use strict';

    /** @type {string} Attribute that marks an input: "1" has an editor, "failed" keeps its own field. */
    var MARKER = 'data-sme-init';

    /** @type {number} Counter for the ids of the notices. */
    var noticeCount = 0;

    /**
     * One editor being built, and later the running one.
     *
     * @param {HTMLElement} input Original STACK input or textarea.
     * @param {Object} ctx Shared context.
     * @param {string} marker Attribute that marks the input.
     */
    function Mount(input, ctx, marker) {
        this.input = input;
        this.ctx = ctx;
        this.marker = marker;
        this.valueBefore = input.value;
        this.steps = [];
        this.elements = [];
        this.standing = false;
        this.failed = false;
    }

    /**
     * Is the editor still in charge (being built, or running)?
     *
     * @returns {boolean} False after a failure.
     */
    Mount.prototype.alive = function() {
        return !this.failed;
    };

    /**
     * Register how to undo a step. Steps are undone in reverse order.
     *
     * @param {Function} step Undoes it.
     */
    Mount.prototype.undo = function(step) {
        this.steps.push(step);
    };

    /**
     * An element of the editor that goes with it.
     *
     * @param {HTMLElement} element Element.
     */
    Mount.prototype.own = function(element) {
        this.elements.push(element);
        this.undo(function() {
            if (element.parentNode) {
                element.parentNode.removeChild(element);
            }
        });
    };

    /**
     * Listen on the original input for as long as the editor is in charge. A listener that throws
     * ends the editor: what it was told is in the input, and there the student sees it.
     *
     * @param {string[]} types Event types.
     * @param {Function} listener Listener.
     */
    Mount.prototype.listen = function(types, listener) {
        var input = this.input;
        var guarded = this.guard(listener);
        types.forEach(function(type) {
            input.addEventListener(type, guarded);
        });
        this.undo(function() {
            types.forEach(function(type) {
                input.removeEventListener(type, guarded);
            });
        });
    };

    /**
     * A function that runs only while the editor is in charge, and ends it when it throws.
     *
     * @param {Function} fn Function.
     * @returns {Function} Returns what fn returns; false when it did not run or threw.
     */
    Mount.prototype.guard = function(fn) {
        var self = this;
        return function() {
            if (self.failed) {
                return false;
            }
            try {
                return fn.apply(this, arguments);
            } catch (e) {
                self.fail(e);
                return false;
            }
        };
    };

    /**
     * Run a function of the editor in the next tick.
     *
     * @param {Function} fn Function.
     */
    Mount.prototype.later = function(fn) {
        setTimeout(this.guard(fn), 0);
    };

    /**
     * Give the place back to the original input.
     *
     * @param {Error} error What went wrong; only for the developer log.
     */
    Mount.prototype.fail = function(error) {
        var input = this.input;
        var focused;

        if (this.failed) {
            return;
        }
        this.failed = true;
        focused = this.elements.some(function(element) {
            return element.contains(document.activeElement);
        });
        this.steps.reverse().forEach(function(step) {
            try {
                step();
            } catch (e) {
                // One step that cannot be undone does not keep the others.
                return;
            }
        });
        // Nothing may have been written while the editor was built. Later the input holds the
        // answer - the student's or a script's - and stays as it is.
        if (!this.standing && input.value !== this.valueBefore) {
            input.value = this.valueBefore;
        }
        Toggle.showOriginal(input);
        input.setAttribute(this.marker, 'failed');
        this.notice();
        if (focused) {
            input.focus();
        }
        this.ctx.dbg('Editor of ' + (input.getAttribute('name') || '') + ' not available, the original input stays: '
            + (error && error.message));
    };

    /**
     * Tell the student that this field takes plain text. No answer data, no technical detail.
     */
    Mount.prototype.notice = function() {
        var input = this.input;
        var strings = (this.ctx.defs && this.ctx.defs.strings) || {};
        var notice = document.createElement('div');

        if (!input.parentNode) {
            return;
        }
        notice.id = 'sme-mount-notice-' + (++noticeCount);
        notice.className = 'sme-mount-notice';
        notice.setAttribute('role', 'status');
        notice.textContent = Toggle.text(strings, 'mount_failed');
        input.parentNode.insertBefore(notice, input);
        input.setAttribute('aria-describedby',
            ((input.getAttribute('aria-describedby') || '') + ' ' + notice.id).trim());
    };

    return /** @alias module:local_stackmatheditor/safe_mount */ {
        MARKER: MARKER,

        /**
         * Was this input dealt with already - with an editor, or without because it failed?
         *
         * @param {HTMLElement} input Original STACK input.
         * @returns {boolean}
         */
        seen: function(input) {
            return input.getAttribute(MARKER) === '1' || this.gaveUp(input);
        },

        /**
         * Did the editor of this input fail? Then it is not tried again.
         *
         * @param {HTMLElement} input Original STACK input.
         * @param {string} [marker] Marker attribute, as for mount().
         * @returns {boolean}
         */
        gaveUp: function(input, marker) {
            return input.getAttribute(marker || MARKER) === 'failed';
        },

        /**
         * Build an editor for an input.
         *
         * @param {HTMLElement} input Original STACK input or textarea.
         * @param {Object} ctx Shared context.
         * @param {Function} build Builds the editor; gets the Mount.
         * @param {string} [marker] For an editor beside the input instead of in its place (free text):
         *     its own marker attribute. The original input stays shown then.
         * @returns {boolean} True when the editor stands.
         */
        mount: function(input, ctx, build, marker) {
            var mount = new Mount(input, ctx, marker || MARKER);
            mount.guard(function() {
                build(mount);
                if (!marker) {
                    Toggle.hideOriginal(input);
                }
                input.setAttribute(mount.marker, '1');
                mount.standing = true;
            })();
            return mount.alive();
        }
    };
});
