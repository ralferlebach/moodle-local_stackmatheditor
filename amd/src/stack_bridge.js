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
 * Bridge between the visible MathQuill editors and the original STACK inputs.
 *
 * Guiding invariant: the expression visible in MathQuill is the expression STACK receives.
 *
 * - triggerValidation(): tells STACK (and any other script) that the original input changed.
 *   Exactly one native "input" and one native "change" event. Native events reach jQuery
 *   handlers as well, so additional jQuery triggers would only produce duplicates.
 * - register(flush): every editor registers a function that writes its current state into the
 *   original input without raising events. All of them run in a capture-phase listener before
 *   a form is submitted (and already on pointerdown of a submit button), so "Check" and
 *   "Submit" never send a value that a pending debounced sync has not written yet. The native
 *   event path is not touched, with one exception (#108, contract 4.3): a flush function may
 *   report an edit it could not write ({hold, show, describe, proceed}). Then the click of that
 *   submit control - or the submit event of a form without a control - is cancelled, and the
 *   decider (hold_dialog via freetext_fields) asks the student once about all such answers.
 *   Only the explicit "continue" lets exactly this action go on, exactly once, through its
 *   native path (the same control's click, or requestSubmit); pressing the control again is no
 *   decision, and a different set of unwritten edits asks again. Without a decider the action
 *   stays held and the editor shows why. No editor that writes normally ever holds a control.
 * - guardStaleValidation(): STACK shows an "invalid" AJAX response without checking whether
 *   it still belongs to the current value. A slow response for a transient state such as
 *   "(2)/()" can therefore arrive after the final "(1)/(6)" was validated and overwrite it.
 *   When that can have happened, validation of the current value is requested once more;
 *   STACK answers from its cache if the value was already validated.
 *
 * Integration contract for external scripts - see README.md, "Integration events".
 * All events bubble and carry detail.source = 'local_stackmatheditor':
 * - stackmatheditor:input        on the original input, after the editor changed its value;
 * - stackmatheditor:enter        on the original input, for Enter in the visible editor and
 *                                for the "+" (add row) buttons; plus a non-bubbling keydown /
 *                                keyup Enter mirror on the original input;
 * - stackmatheditor:beforecheck  on a STACK Check button, after all editors were flushed;
 * - stackmatheditor:beforesubmit on the form, after all editors were flushed.
 * Apart from the hold above, the editor never cancels, replaces or isolates the native events.
 *
 * @module     local_stackmatheditor/stack_bridge
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /** @type {number} STACK's typing delay before it sends a validation request (input.js). */
    var STACK_TYPING_DELAY = 1000;

    /**
     * Registered flush functions, each with the original input it writes into.
     *
     * One entry per input: an editor built again for the same input replaces its entry, and an
     * entry whose input has left the document is dropped on the next flush (#100). A question
     * replaced over AJAX therefore neither leaves a callback behind that writes into a detached
     * input nor makes the list grow with every replacement.
     *
     * @type {Array<{fn: Function, el: ?HTMLElement}>}
     */
    var flushers = [];

    /** @type {boolean} Whether the document-level listeners are installed. */
    var installed = false;

    /**
     * Asks the student about held edits: decider(results, resume, back) (contract 4.3, V2).
     *
     * @type {?Function}
     */
    var decider = null;

    /**
     * The one approved continuation: {key, control, form}. It matches only the same action
     * (control and form) with the same set of unwritten edits, and is used once.
     *
     * @type {?Object}
     */
    var approval = null;

    /** @type {WeakMap} Element → {dispatched: timestamp, revalidated: value}. */
    var state = typeof WeakMap === 'function' ? new WeakMap() : null;

    /**
     * Per-element bookkeeping.
     *
     * @param {HTMLElement} el Original STACK input.
     * @returns {Object} State object.
     */
    function stateOf(el) {
        var s;

        if (!state) {
            el.smeBridgeState = el.smeBridgeState || {dispatched: 0, revalidated: null};
            return el.smeBridgeState;
        }
        s = state.get(el);
        if (!s) {
            s = {dispatched: 0, revalidated: null};
            state.set(el, s);
        }
        return s;
    }

    /**
     * Current value as STACK reads it (trimmed).
     *
     * @param {HTMLElement} el Original STACK input.
     * @returns {string} Value.
     */
    function valueOf(el) {
        return String(el.value || '').replace(/^\s+|\s+$/g, '');
    }

    /** @type {string} Prefix of all documented integration events. */
    var EVENT_PREFIX = 'stackmatheditor:';

    /**
     * Dispatch one documented integration event.
     *
     * @param {EventTarget} target Element to dispatch on.
     * @param {string} name Event name without prefix.
     * @param {Object} [detail] Event detail.
     */
    function emit(target, name, detail) {
        var data = {source: 'local_stackmatheditor'};
        Object.keys(detail || {}).forEach(function(key) {
            data[key] = detail[key];
        });
        target.dispatchEvent(new CustomEvent(EVENT_PREFIX + name, {bubbles: true, detail: data}));
    }

    /**
     * Notify STACK and other listeners that the original input changed.
     *
     * @param {HTMLElement} el Original STACK input (input or textarea).
     */
    function triggerValidation(el) {
        stateOf(el).dispatched = Date.now();
        el.dispatchEvent(new Event('input', {bubbles: true, cancelable: true}));
        el.dispatchEvent(new Event('change', {bubbles: true, cancelable: true}));
        emit(el, 'input', {name: el.name, value: el.value});
    }

    /**
     * Signal an Enter of the visible editor to integrations.
     *
     * The documented CustomEvent bubbles. The keyboard mirror does not: listeners on the
     * original field receive an Enter keydown/keyup they would otherwise never see, while
     * document-level delegation keeps receiving only the real key event from the editor -
     * nobody gets Enter twice. Synthetic key events are untrusted and never submit a form.
     *
     * @param {HTMLElement} el Original STACK input.
     * @param {Object} [info] {trigger: 'key'|'button', inputType, slot}.
     */
    function signalEnter(el, info) {
        var detail = {name: el.name, trigger: 'key'};
        Object.keys(info || {}).forEach(function(key) {
            detail[key] = info[key];
        });
        emit(el, 'enter', detail);
        ['keydown', 'keyup'].forEach(function(type) {
            var ev = new KeyboardEvent(type, {key: 'Enter', code: 'Enter', bubbles: false, cancelable: true});
            // Older scripts test keyCode / which, which the constructor cannot set.
            Object.defineProperty(ev, 'keyCode', {value: 13});
            Object.defineProperty(ev, 'which', {value: 13});
            el.dispatchEvent(ev);
        });
    }

    /**
     * True for STACK's per-question Check button (name "<prefix>-submit").
     *
     * @param {HTMLElement} el Submit control.
     * @returns {boolean} Whether it is a Check button.
     */
    function isCheckButton(el) {
        return /-submit$/.test(el.getAttribute('name') || '');
    }

    /**
     * Run every registered flush function. Errors of one editor never stop the others.
     */
    function flushAll() {
        var held = [];
        prune();
        flushers.slice().forEach(function(entry) {
            var result = null;
            try {
                result = entry.fn();
            } catch (e) {
                // A broken editor must not block the submission of the others.
                result = null;
            }
            if (result && typeof result.hold === 'string') {
                held.push({entry: entry, result: result});
            }
        });
        return held;
    }

    /**
     * The identity of a set of held edits: field, reason, base and edit of each, in order.
     *
     * @param {Array} held Results of flushAll().
     * @returns {string} Key.
     */
    function heldKey(held) {
        return held.map(function(h) {
            return h.result.hold;
        }).sort().join('\n');
    }

    /**
     * Hold a user's submit while an editor holds an edit it could not write (#108, 4.3 V2).
     *
     * The event is cancelled and the decider asks. "Continue" approves exactly this action with
     * exactly these held edits once and starts it again through its native path; the held editors
     * are told (proceed). Anything else - back, closing the dialog, pressing the control again -
     * leaves the action cancelled. An approval that no submit used is gone after this turn.
     *
     * @param {Array} held Results of flushAll().
     * @param {Event} e The click or submit event.
     * @param {?HTMLElement} control The submit control, or null (a submit without one).
     * @returns {boolean} True when the event was cancelled.
     */
    function holdOrContinue(held, e, control) {
        // Only an action the student can still take back is asked about (V1): what cannot be
        // cancelled goes on, with the last written answers, and no dialog claims otherwise.
        if (!held.length || e.cancelable === false) {
            return false;
        }
        var form = control ? control.form : e.target;
        var key = heldKey(held);
        if (approval && approval.key === key && approval.form === form
                && (approval.control === control || e.type === 'submit')) {
            if (e.type === 'submit') {
                approval = null;
            }
            held.forEach(function(h) {
                if (typeof h.result.proceed === 'function') {
                    try {
                        h.result.proceed();
                    } catch (err) {
                        // Telling an editor is a courtesy; the student decided.
                    }
                }
            });
            return false;
        }
        approval = null;
        e.preventDefault();
        e.stopImmediatePropagation();
        var back = function() {
            try {
                held[0].result.show();
            } catch (err) {
                // The notice is a courtesy; the hold itself already happened.
            }
        };
        var resume = function() {
            // After the current event: a click started inside the dispatch of the same control's
            // click would be ignored by the browser.
            setTimeout(function() {
                approval = {key: key, control: control, form: form};
                if (control && control.isConnected !== false) {
                    control.click();
                } else if (form && typeof form.requestSubmit === 'function' && form.isConnected !== false) {
                    form.requestSubmit();
                }
                // Used by the submit it started, or by nothing: never kept for a later press.
                approval = null;
            }, 0);
        };
        if (typeof decider === 'function') {
            try {
                decider(held.map(function(h) {
                    return h.result;
                }), resume, back);
                return true;
            } catch (err) {
                // A broken dialog must not stop the student: fall back to the notice.
            }
        }
        back();
        return true;
    }

    /**
     * Set the decider that asks the student about held edits (freetext_fields does).
     *
     * @param {?Function} fn decider(results, resume, back): results have describe(); call
     *     resume() for an explicit continue, back() otherwise.
     */
    function setDecider(fn) {
        decider = typeof fn === 'function' ? fn : null;
    }

    /**
     * Drop the entries whose input is no longer part of the document.
     */
    function prune() {
        flushers = flushers.filter(function(entry) {
            return !entry.el || entry.el.isConnected !== false;
        });
    }

    /**
     * The submit control an event target belongs to.
     *
     * @param {EventTarget} target Event target.
     * @returns {?HTMLElement} Submit control or null.
     */
    function submitControl(target) {
        var el = target && target.closest ? target.closest('button, input') : null;
        var type;

        if (!el || !el.form) {
            return null;
        }
        type = (el.getAttribute('type') || (el.tagName === 'BUTTON' ? 'submit' : '')).toLowerCase();
        return type === 'submit' || type === 'image' ? el : null;
    }

    /**
     * Install the capture-phase listeners once.
     */
    function install() {
        if (installed || typeof document === 'undefined') {
            return;
        }
        installed = true;
        // Pointerdown precedes the click: the value is written silently before a pending
        // debounced sync could make STACK disable the button.
        document.addEventListener('pointerdown', function(e) {
            if (submitControl(e.target)) {
                flushAll();
            }
        }, true);
        document.addEventListener('keydown', function(e) {
            if ((e.key === 'Enter' || e.key === ' ') && submitControl(e.target)) {
                flushAll();
            }
        }, true);
        // Click (mouse or keyboard) on a STACK Check button: announce the check.
        document.addEventListener('click', function(e) {
            var control = submitControl(e.target);
            if (!control) {
                return;
            }
            if (holdOrContinue(flushAll(), e, control)) {
                return;
            }
            if (isCheckButton(control)) {
                emit(control, 'beforecheck', {name: control.getAttribute('name')});
            }
        }, true);
        // The form data set is built after the submit event, so this is the last safe moment.
        document.addEventListener('submit', function(e) {
            if (holdOrContinue(flushAll(), e, e.submitter || null)) {
                return;
            }
            emit(e.target, 'beforesubmit', {
                submitter: e.submitter ? e.submitter.getAttribute('name') : null
            });
        }, true);
    }

    /**
     * Register an editor's flush function.
     *
     * The function decides itself whether there is anything to write: an editor that is
     * switched off must not write at all, because then the original input is what the student
     * sees and edits (#100).
     *
     * @param {Function} fn Writes the editor state into the original input without events. It may
     *     return {hold: string, show: Function, describe: Function, proceed: Function} for an edit it
     *     could not write: the submit is held until the student decides (#108, contract 4.3).
     * @param {HTMLElement} [el] The original input the function writes into. With it, a second
     *     registration for the same input replaces the first, and the entry ends with the input.
     * @returns {Function} Removes this registration.
     */
    function register(fn, el) {
        var entry = {fn: fn, el: el || null};

        install();
        prune();
        if (entry.el) {
            flushers = flushers.filter(function(other) {
                return other.el !== entry.el;
            });
        }
        flushers.push(entry);

        return function() {
            flushers = flushers.filter(function(other) {
                return other !== entry;
            });
        };
    }

    /**
     * Number of registered flush functions (after dropping detached inputs).
     *
     * @returns {number} Count.
     */
    function registeredCount() {
        prune();
        return flushers.length;
    }

    /**
     * Re-request validation when an "invalid" result may belong to an older value.
     *
     * @param {HTMLElement} el Original STACK input.
     * @returns {Function} Stops it.
     */
    function guardStaleValidation(el) {
        var recheck = function(e) {
            var detail = e.detail || {};
            var s = stateOf(el);
            var value;

            if (!detail.completed || detail.valid !== false) {
                return;
            }
            // Before STACK's typing delay has passed since our last change, the request for
            // the current value has not even been sent: its pending timer repairs the display.
            if (Date.now() - s.dispatched < STACK_TYPING_DELAY) {
                return;
            }
            value = valueOf(el);
            // Once per value: a value that really is invalid must not loop.
            if (s.revalidated === value) {
                return;
            }
            s.revalidated = value;
            el.dispatchEvent(new Event('input', {bubbles: true, cancelable: true}));
        };
        el.addEventListener('stack-validation', recheck);
        return function() {
            el.removeEventListener('stack-validation', recheck);
        };
    }

    return /** @alias module:local_stackmatheditor/stack_bridge */ {
        STACK_TYPING_DELAY: STACK_TYPING_DELAY,
        EVENT_PREFIX: EVENT_PREFIX,
        triggerValidation: triggerValidation,
        signalEnter: signalEnter,
        register: register,
        registeredCount: registeredCount,
        flushAll: flushAll,
        setDecider: setDecider,
        guardStaleValidation: guardStaleValidation
    };
});
