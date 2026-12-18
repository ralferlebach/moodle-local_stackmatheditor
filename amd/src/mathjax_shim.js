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
 * The one MathJax v2 Hub compatibility layer for MathJax v3 and v4 (#116).
 *
 * STACK and older scripts call the v2 API: MathJax.Hub.Queue(["Typeset", MathJax.Hub, el]),
 * MathJax.Hub.Queue(fn), MathJax.Hub.Config({...}) (the JSXGraph block), MathJax.Callback and
 * MathJax.Ajax. Moodle 5.x ships MathJax 3, which has none of that; Moodle 4.5 still ships
 * MathJax 2 with a real Hub. This module is the contract for both:
 *
 * - A native v2 Hub, or any Hub this module did not make, is never touched.
 * - On MathJax 3 one Hub is installed, once. It is complete from the start, so there is nothing
 *   to upgrade later and nothing is replaced again: the Hub a script holds stays the Hub.
 * - MathJax.Callback and MathJax.Ajax are added only where missing, never overwritten.
 * - Queue keeps v2's order: an item waits until a typeset queued before it has finished, so a
 *   callback queued after ["Typeset", ...] sees the typeset output (STACK's ASCII preview does
 *   exactly that). An element may be given as an element or as its id.
 * - Early bootstrap and late load: install() may run before MathJax is on the page. Then one
 *   poll - one for the whole page, however often install() is called - waits for it and ends as
 *   soon as the Hub is in place, or after ten seconds without MathJax.
 *
 * It has no dependencies, so the early hook (hook_callbacks::before_top_of_body()) gets it before
 * STACK's own modules run. mathjax_compat is the same contract under its old name.
 *
 * @module     local_stackmatheditor/mathjax_shim
 * @package
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /** Marker of the Hub this module installed; the value is the contract version. */
    var MARKER = '_sme';
    var VERSION = 2;

    /** Poll interval and the number of ticks before giving up (10 s). */
    var POLL_MS = 50;
    var POLL_TICKS = 200;

    /** The one poll of the page, or null. */
    var poll = null;

    var noop = function() {
        // Intentional no-op placeholder.
    };

    /**
     * The MathJax object, if there is one.
     *
     * @returns {?Object} window.MathJax.
     */
    function mathjax() {
        return window.MathJax && typeof window.MathJax === 'object' ? window.MathJax : null;
    }

    /**
     * Is this MathJax 3 (typeset API, no v2 Hub)?
     *
     * @param {Object} mj MathJax.
     * @returns {boolean}
     */
    function isV3(mj) {
        return typeof mj.typesetPromise === 'function' || typeof mj.typeset === 'function';
    }

    /**
     * Typeset with the v3 API. An id string is looked up; null typesets the page.
     *
     * @param {HTMLElement|string|null} el Element, its id, or null.
     * @returns {Promise} Resolves when done (also after an error, which is not the caller's).
     */
    function typeset(el) {
        var mj = mathjax();
        var target = typeof el === 'string' ? document.getElementById(el) : el;
        var list = target ? [target] : [];

        if (mj && typeof mj.typesetPromise === 'function') {
            try {
                return Promise.resolve(mj.typesetPromise(list)).catch(noop);
            } catch (e) {
                return Promise.resolve();
            }
        }
        if (mj && typeof mj.typeset === 'function') {
            try {
                mj.typeset(list);
            } catch (e) {
                // A broken formula is not the caller's problem.
            }
        }
        return Promise.resolve();
    }

    /**
     * Run one Queue item. Returns a promise when the item is asynchronous (a typeset).
     *
     * @param {*} item Function, ["Typeset", hub, el], [fn, context, ...args] or ["method", object, ...args].
     * @returns {?Promise} Promise for an asynchronous item, else null.
     */
    function runItem(item) {
        try {
            if (typeof item === 'function') {
                item();
            } else if (Array.isArray(item)) {
                if (item[0] === 'Typeset') {
                    return typeset(item.length > 2 ? item[2] : null);
                }
                if (typeof item[0] === 'function') {
                    item[0].apply(item[1] || null, item.slice(2));
                } else if (typeof item[0] === 'string' && item[1] && typeof item[1][item[0]] === 'function') {
                    item[1][item[0]].apply(item[1], item.slice(2));
                }
            }
        } catch (e) {
            // A failing callback of somebody else does not stop the queue.
        }
        return null;
    }

    /**
     * Build the Hub. One per page: see install().
     *
     * @returns {Object} Hub.
     */
    function createHub() {
        // The tail of the queue while a typeset is running, else null: items then run at once,
        // as v2 runs them when its queue is idle.
        var pending = null;

        var hub = {
            Queue: function() {
                var items = Array.prototype.slice.call(arguments);
                items.forEach(function(item) {
                    if (pending) {
                        pending = pending.then(function() {
                            return runItem(item);
                        });
                    } else {
                        var result = runItem(item);
                        if (result) {
                            pending = result;
                        }
                    }
                });
                if (pending) {
                    var mine = pending = pending.then(function() {
                        if (pending === mine) {
                            pending = null;
                        }
                        return null;
                    });
                }
                return hub;
            },
            Typeset: function(el, callback) {
                hub.Queue(['Typeset', hub, el], function() {
                    if (typeof callback === 'function') {
                        callback();
                    }
                });
            },
            Config: noop,
            Configured: noop,
            Register: {
                StartupHook: function(name, callback) {
                    // In v3 the startup is over when this Hub exists.
                    runItem(callback);
                },
                MessageHook: noop,
                LoadHook: noop
            },
            processSectionDelay: 0,
            processUpdateDelay: 0,
            processUpdateTime: 250,
            config: {
                showProcessingMessages: false,
                messageStyle: 'none',
                'HTML-CSS': {},
                SVG: {},
                NativeMML: {},
                TeX: {}
            },
            signal: {Interest: noop},
            getAllJax: function() {
                return [];
            },
            getJaxFor: function() {
                return null;
            },
            Reprocess: noop,
            Rerender: noop,
            setRenderer: noop,
            Insert: function(dst, src) {
                if (dst && src) {
                    Object.keys(src).forEach(function(k) {
                        dst[k] = src[k];
                    });
                }
                return dst;
            }
        };
        hub[MARKER] = VERSION;
        return hub;
    }

    /**
     * Put the v2 API onto MathJax 3, if this is the moment.
     *
     * @returns {boolean} True when nothing is left to do: the Hub is there (ours or native), or
     *     MathJax is there without being v3 (then there is nothing to adapt). False while
     *     MathJax has not loaded.
     */
    function ensureHub() {
        var mj = mathjax();
        if (!mj) {
            return false;
        }
        if (mj.Hub) {
            // Native v2, an earlier install of this module, or somebody else's: left alone.
            return true;
        }
        if (!isV3(mj)) {
            // MathJax 3 and 4 assign window.MathJax its configuration object first, then the
            // loader (with its version), and the typesetting API last: keep waiting until the API
            // is there. Only MathJax 2 without its Hub yet ends the wait - its Hub follows itself.
            return /^2\./.test(String(mj.version || ''));
        }

        mj.Hub = createHub();
        if (!mj.Callback) {
            mj.Callback = {
                Queue: function() {
                    var queue = {
                        Push: function() {
                            Array.prototype.forEach.call(arguments, runItem);
                        }
                    };
                    queue.Push.apply(queue, arguments);
                    return queue;
                },
                Signal: function() {
                    return {Interest: noop, Post: noop};
                }
            };
        }
        if (!mj.Ajax) {
            mj.Ajax = {
                Require: function(file, callback) {
                    runItem(callback);
                },
                config: {root: ''},
                STATUS: {OK: 1},
                loaded: {}
            };
        }
        return true;
    }

    /**
     * Install the compatibility layer now, or as soon as MathJax is there.
     *
     * Idempotent: a second call while the poll runs does not start another, a call after the Hub
     * is in place does nothing.
     *
     * @returns {boolean} True when it is in place (or not needed) on return.
     */
    function install() {
        if (ensureHub()) {
            return true;
        }
        if (poll) {
            return false;
        }
        var ticks = 0;
        poll = setInterval(function() {
            ticks++;
            if (ensureHub() || ticks >= POLL_TICKS) {
                clearInterval(poll);
                poll = null;
            }
        }, POLL_MS);
        return false;
    }

    return /** @alias module:local_stackmatheditor/mathjax_shim */ {
        install: install,
        /** @see install */
        init: install,
        /** For tests: is a poll running? */
        _polling: function() {
            return poll !== null;
        },
        MARKER: MARKER
    };
});
