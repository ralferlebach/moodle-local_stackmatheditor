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
 * Work the Flick keys with a game controller (1.5).
 *
 * The left stick points at one of the nine keys, the right stick at one of the nine places of that key;
 * letting go of it writes. The other buttons do what the most used keys below do. A controller is asked
 * only while the field has the focus and the page is visible, and only when the browser knows its buttons
 * (mapping "standard"): another one is reported, not guessed at.
 *
 * @module     smeinput_flick/gamepad
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'smeinput_flick/gesture'
], function(Gesture) {
    'use strict';

    /** A stick closer to its middle than this is not used. */
    var DEAD = 0.35;

    /** A stick farther out than this points at something. */
    var OUT = 0.6;

    /** Buttons of the standard mapping. */
    var BUTTONS = {
        tap: 0, erase: 1, row: 2, variable: 3, previous: 4, next: 5, operations: 6, foot: 7, undo: 8, done: 9,
        up: 12, down: 13, left: 14, right: 15
    };

    /**
     * -1, 0 or 1 for a stick's axis.
     *
     * @param {number} value Axis.
     * @returns {number}
     */
    function side(value) {
        if (Math.abs(value) < OUT - 0.1) {
            return 0;
        }
        return value > 0 ? 1 : -1;
    }

    /**
     * Is a button held down? Browsers call an analogue trigger pressed from an eighth of its way on; a finger that
     * only rests on it does not mean it. Half of the way counts, and a button without a way as the browser says.
     *
     * @param {?GamepadButton} button Button.
     * @returns {boolean}
     */
    function held(button) {
        return !!button && (button.value ? button.value > 0.5 : !!button.pressed);
    }

    /**
     * A reader for controllers.
     *
     * @param {Object} surface What the keys can do:
     *     point(pad, key) mark a key ("tab", "operations" or "foot", and its number);
     *     show(place) show the places of the marked key with one of them chosen, -1 for none;
     *     write(place) write a place of the marked key;
     *     hide() put the places away;
     *     press(name) one of the buttons, with "select" in front of a direction while "foot" is held;
     *     say(name) 'controller_connected' or 'controller_unsupported'.
     * @param {Object} [env] Browser, for tests: {pads(), frame(callback), cancel(id), hidden()}.
     * @returns {{start: Function, stop: Function, read: Function}}
     */
    function create(surface, env) {
        var browser = env || {
            pads: function() {
                return navigator.getGamepads ? navigator.getGamepads() : [];
            },
            frame: function(callback) {
                return window.requestAnimationFrame(callback);
            },
            cancel: function(id) {
                window.cancelAnimationFrame(id);
            },
            hidden: function() {
                return document.hidden;
            }
        };
        var running = false;
        var request = 0;
        // The controller that was used last, and what it did in the frame before.
        var current = -1;
        var before = {};
        var marked = '';
        var flick = -1;
        // A place was taken back: the stick has to come to its middle before it points again.
        var resting = false;
        var told = {};

        /**
         * Is a button down?
         *
         * @param {Gamepad} pad Controller.
         * @param {string} name Name in BUTTONS.
         * @returns {boolean}
         */
        function down(pad, name) {
            return held(pad.buttons[BUTTONS[name]]);
        }

        /**
         * Is a controller in use just now?
         *
         * @param {Gamepad} pad Controller.
         * @returns {boolean}
         */
        function busy(pad) {
            return pad.axes.slice(0, 4).some(function(value) {
                return Math.abs(value) > OUT;
            }) || pad.buttons.some(function(button) {
                return held(button);
            });
        }

        /**
         * Start with a controller: what is held at this moment was not meant for the formula. A button counts
         * when it is pressed anew, the right stick when it has been in its middle.
         *
         * @param {Gamepad} pad Controller.
         */
        function takeOver(pad) {
            release();
            before = {};
            Object.keys(BUTTONS).forEach(function(name) {
                before[name] = down(pad, name);
            });
            current = pad.index;
            resting = true;
        }

        /**
         * No controller speaks for the formula now: the field has lost the focus, the page is hidden, or the
         * controller is gone. The next one, the same one included, starts with takeOver().
         */
        function release() {
            if (flick !== -1) {
                surface.hide();
            }
            current = -1;
            marked = '';
            flick = -1;
        }

        /**
         * The controller to read: the one used last, or the one that is being used now.
         *
         * @returns {?Gamepad}
         */
        function choose() {
            var pads;
            var found;
            try {
                pads = Array.prototype.filter.call(browser.pads() || [], Boolean);
            } catch (ex) {
                // A page inside another site may not be allowed to ask.
                return null;
            }
            pads.forEach(function(pad) {
                var name = pad.mapping === 'standard' ? 'controller_connected' : 'controller_unsupported';
                if (told[pad.index] !== name) {
                    told[pad.index] = name;
                    surface.say(name);
                }
            });
            pads = pads.filter(function(pad) {
                return pad.mapping === 'standard' && pad.axes.length >= 4;
            });
            found = pads.filter(busy)[0] || pads.filter(function(pad) {
                return pad.index === current;
            })[0] || pads[0] || null;
            if (found && found.index !== current) {
                takeOver(found);
            }
            return found;
        }

        /**
         * The left stick marks a key.
         *
         * @param {Gamepad} pad Controller.
         */
        function point(pad) {
            var page = 'tab';
            var key;
            if (down(pad, 'foot')) {
                page = 'foot';
                key = Math.max(0, Math.min(6, Math.round((pad.axes[0] + 1) * 3)));
            } else {
                page = down(pad, 'operations') ? 'operations' : 'tab';
                key = 4 + side(pad.axes[0]) + 3 * side(pad.axes[1]);
            }
            if (page + key !== marked) {
                marked = page + key;
                surface.point(page, key);
            }
        }

        /**
         * The right stick chooses a place; letting go writes it.
         *
         * @param {Gamepad} pad Controller.
         */
        function choosePlace(pad) {
            var x = pad.axes[2];
            var y = pad.axes[3];
            var distance = Math.sqrt(x * x + y * y);
            var place;
            if (distance < DEAD) {
                resting = false;
            }
            if (distance > OUT && !resting) {
                place = Gesture.place(x * 60, y * 60);
                if (place !== flick) {
                    flick = place;
                    surface.show(place);
                }
            } else if (distance < DEAD && flick !== -1) {
                place = flick;
                flick = -1;
                surface.write(place);
            }
        }

        /**
         * The buttons, each once per press.
         *
         * @param {Gamepad} pad Controller.
         */
        function press(pad) {
            Object.keys(BUTTONS).forEach(function(name) {
                var now = down(pad, name);
                var was = before[name];
                before[name] = now;
                if (!now || was || name === 'operations' || name === 'foot') {
                    return;
                }
                if (name === 'erase' && flick !== -1) {
                    // Changed one's mind while pointing at a place.
                    flick = -1;
                    resting = true;
                    surface.hide();
                    return;
                }
                if (name === 'tap') {
                    surface.write(0);
                    return;
                }
                surface.press(down(pad, 'foot') && ['up', 'down', 'left', 'right'].indexOf(name) !== -1 ? 'select' + name : name);
            });
        }

        /**
         * Read the controller once.
         *
         * @returns {boolean} False without a controller.
         */
        function read() {
            var pad = browser.hidden() ? null : choose();
            if (!pad) {
                if (marked) {
                    surface.point('', -1);
                }
                release();
                return false;
            }
            if (flick === -1) {
                // The key stays while one of its places is pointed at: both sticks may be let go at once.
                point(pad);
            }
            choosePlace(pad);
            press(pad);
            return true;
        }

        /**
         * Read again with the next frame.
         */
        function tick() {
            request = 0;
            if (running) {
                read();
                request = browser.frame(tick);
            }
        }

        return {
            read: read,
            start: function() {
                if (!running) {
                    running = true;
                    release();
                    tick();
                }
            },
            stop: function() {
                running = false;
                release();
                if (request) {
                    browser.cancel(request);
                    request = 0;
                }
            }
        };
    }

    return /** @alias module:smeinput_flick/gamepad */ {
        create: create
    };
});
