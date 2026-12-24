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
 * Building an editor is a transaction. It takes a few ticks, because MathQuill draws the stored
 * answer after the field is made. All that time the original input is shown and usable, and what is
 * built is laid out but invisible. stand() ends the transaction: the editor has shown what it took
 * over, and in one step the input is hidden and the editor appears. If any step throws - MathQuill,
 * the toolbar, drawing the stored answer a tick later, or the check that MathQuill drew anything of
 * it -, everything done so far is undone and the original input is what it was: visible, usable, with
 * its value.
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

    /**
     * Attribute that marks an input: "building" gets an editor, "1" has one, "failed" keeps its own field.
     *
     * @type {string}
     */
    var MARKER = 'data-sme-init';

    /** @type {string} Class of the editor's elements until it stands: laid out, but not shown. */
    var BUILDING_CLASS = 'sme-mounting';

    /** @type {number} Counter for the ids of the notices. */
    var noticeCount = 0;

    /**
     * One editor being built, and later the running one.
     *
     * @param {HTMLElement} input Original STACK input or textarea.
     * @param {Object} ctx Shared context.
     * @param {string} [marker] Attribute that marks the input, for an editor beside it.
     */
    function Mount(input, ctx, marker) {
        this.input = input;
        this.ctx = ctx;
        this.marker = marker || MARKER;
        // Beside the input there is nothing to hide and nothing to wait for.
        this.beside = !!marker;
        this.valueBefore = input.value;
        this.steps = [];
        this.elements = [];
        // True once the builder has returned. Later the input can hold somebody else's value.
        this.built = false;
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
     * An element of the editor that goes with it, and is not shown before it stands.
     *
     * @param {HTMLElement} element Element.
     */
    Mount.prototype.own = function(element) {
        this.elements.push(element);
        if (!this.beside && !this.standing) {
            element.classList.add(BUILDING_CLASS);
        }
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
     * The editor is complete and shows what it took over: from now on it has the input's place.
     *
     * The builder calls this last, after its own check that the answer is visible. Until then the
     * student has the original input.
     *
     * @param {boolean} [off] True when the student's switch is off: the input stays shown.
     */
    Mount.prototype.stand = function(off) {
        if (this.failed || this.standing) {
            return;
        }
        if (!this.beside && !off) {
            Toggle.hideOriginal(this.input);
        }
        this.elements.forEach(function(element) {
            element.classList.remove(BUILDING_CLASS);
        });
        this.input.setAttribute(this.marker, '1');
        this.standing = true;
    };

    /**
     * End the editor because the input left the page or was locked while it was being built (#112).
     * Nothing failed, so nothing is said: the input is what STACK rendered.
     */
    Mount.prototype.withdraw = function() {
        if (!this.failed) {
            this.takeBack();
            this.input.removeAttribute(this.marker);
        }
    };

    /**
     * Give the place back to the original input, and say so.
     *
     * @param {Error} error What went wrong; only for the developer log.
     */
    Mount.prototype.fail = function(error) {
        var input = this.input;

        if (this.failed) {
            return;
        }
        this.takeBack();
        input.setAttribute(this.marker, 'failed');
        this.notice();
        this.ctx.dbg('Editor of ' + (input.getAttribute('name') || '') + ' not available, the original input stays: '
            + (error && error.message));
    };

    /**
     * Undo everything: the original input is what it was, shown and with its value.
     */
    Mount.prototype.takeBack = function() {
        var input = this.input;
        var focused;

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
        // The builder itself writes nothing into the input. Once it has returned, the input holds
        // the answer - the student's or a script's - and stays as it is.
        if (!this.built && input.value !== this.valueBefore) {
            input.value = this.valueBefore;
        }
        Toggle.showOriginal(input);
        if (focused) {
            input.focus();
        }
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
         * Was this input dealt with already - with an editor, one being built, or without because it failed?
         *
         * @param {HTMLElement} input Original STACK input.
         * @returns {boolean}
         */
        seen: function(input) {
            return ['building', '1', 'failed'].indexOf(input.getAttribute(MARKER)) !== -1;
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
         * @param {Function} build Builds the editor; gets the Mount. It - or what it does later() -
         *     calls stand() when the answer is shown.
         * @param {string} [marker] For an editor beside the input instead of in its place (free text):
         *     its own marker attribute. The original input stays shown then, and the editor stands as
         *     soon as it is built.
         * @returns {boolean} False when it failed already.
         */
        mount: function(input, ctx, build, marker) {
            var mount = new Mount(input, ctx, marker);
            mount.guard(function() {
                if (!mount.beside) {
                    input.setAttribute(mount.marker, 'building');
                }
                build(mount);
                mount.built = true;
                if (mount.beside) {
                    mount.stand();
                }
            })();
            return mount.alive();
        }
    };
});
