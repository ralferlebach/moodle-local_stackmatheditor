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
 * The Flick keys: an input method with keys of its own (1.5, #117).
 *
 * A tap on a key writes the symbol in its middle, a flick one of the eight around it. Holding a key keeps
 * the symbols open, to be tapped one by one: everything can be done without a flick, with the keyboard and
 * with a screen reader too. A controller works the same keys (gamepad.js).
 *
 * This module joins the parts: layout.js says what is on the keys, view.js draws them, gesture.js reads the
 * finger. What a key does to the formula is a command to the editor (host.execute).
 *
 * @module     smeinput_flick/method
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'smeinput_flick/gesture',
    'smeinput_flick/layout',
    'smeinput_flick/view',
    'smeinput_flick/gamepad'
], function(Gesture, Layout, View, Gamepad) {
    'use strict';

    /** Class of the page while the keys are shown: it gets room to scroll the field above them. */
    var PAGE_CLASS = 'sme-flick-shown';

    /** What ends the pressing of a button of the mouse: let go, taken by the system, or a drag that began with it. */
    var SETTLES = ['mouseup', 'pointercancel', 'dragend'];

    /** Commands of the controller's buttons. */
    var PRESSES = {
        erase: {type: 'edit', action: 'delete'}, undo: {type: 'edit', action: 'undo'}, done: {type: 'done'},
        up: {type: 'move', to: 'up'}, down: {type: 'move', to: 'down'}, left: {type: 'move', to: 'left'},
        right: {type: 'move', to: 'right'}, selectup: {type: 'select', to: 'more'}, selectdown: {type: 'select', to: 'none'},
        selectleft: {type: 'select', to: 'left'}, selectright: {type: 'select', to: 'right'}
    };

    /**
     * Start the Flick keys for one answer.
     *
     * @param {Object} host What the editor offers (local_stackmatheditor/editor_session).
     * @returns {{attach: Function, update: Function, detach: Function, destroy: Function}}
     */
    function create(host) {
        var strings = host.strings;
        var layout = Layout.create(host);
        var state = host.state();
        var tab = layout.tabs.length ? layout.tabs[0].key : '';
        var shift = false;
        // The keyboard of the device is in use.
        var device = false;
        var attached = false;
        // The finger on a key: {id, pointer, x, y, time}.
        var finger = null;
        var pages = {};
        // Drawn again when the finger is up: some browsers lose the finger when its key changes.
        var late = false;
        var marked = '';
        // A button of the mouse is down; the page gets its form back when it is up.
        var pressed = false;
        var settling = 0;
        var opener = document.createElement('button');
        var view;
        var pad;

        /**
         * The pages on the left that this arrangement has.
         *
         * @param {string} arrangement Arrangement.
         * @returns {Object[]}
         */
        function tabsFor(arrangement) {
            return layout.tabs.filter(function(page) {
                // The digits are a pad of their own there.
                return arrangement !== 'wide' || page.key !== 'num' || layout.tabs.length === 1;
            });
        }

        /**
         * Draw the keys for the state of the editor and the size of the window.
         */
        function draw() {
            var seen = view.visible();
            var arrangement = View.arrangement(seen.right - seen.left, window.innerHeight);
            var tabs = tabsFor(arrangement);
            var page;
            if (finger) {
                late = true;
                return;
            }
            late = false;
            page = tabs.filter(function(entry) {
                return entry.key === tab;
            })[0] || tabs[0] || {key: '', keys: []};
            pages = {
                tab: page.keys.map(function(places) {
                    return Layout.live(shift ? Layout.shifted(places) : places, state);
                }),
                operations: layout.operations.map(live),
                foot: layout.foot.map(live),
                numbers: arrangement === 'wide' && tabs.length !== layout.tabs.length ? layout.numbers.map(live) : null
            };
            view.draw({arrangement: arrangement, tabs: tabs, tab: page.key, keys: pages, state: state, device: device});
            view.mark(marked);
            place();
        }

        /**
         * What can be used now.
         *
         * @param {Array} places Nine places.
         * @returns {Array}
         */
        function live(places) {
            return Layout.live(places, state);
        }

        /**
         * The nine places of a drawn key.
         *
         * @param {string} id Key: page and number.
         * @returns {Array}
         */
        function placesOf(id) {
            var parts = /^([a-z]+)(\d+)$/.exec(id) || [];
            return (pages[parts[1]] || [])[parseInt(parts[2], 10)] || [];
        }

        /**
         * Put the keys at the lower edge of what can be seen, and the field above them.
         */
        function place() {
            var seen = view.visible();
            var root = view.root;
            var box;
            var height;
            root.style.bottom = Math.max(0, window.innerHeight - seen.bottom) + 'px';
            height = root.getBoundingClientRect().height;
            document.documentElement.style.setProperty('--sme-flick-height', Math.ceil(height) + 'px');
            box = host.box();
            if (box && box.bottom > seen.bottom - height - 12) {
                scrollBy(box.bottom - (seen.bottom - height - 12));
            } else if (box && box.top < seen.top + 8) {
                scrollBy(box.top - seen.top - 60);
            }
        }

        /**
         * Scroll the field into sight, in whatever part of the page scrolls.
         *
         * @param {number} distance Pixels, down is positive.
         */
        function scrollBy(distance) {
            var element = host.place;
            var style;
            for (element = element.parentElement; element && element !== document.body; element = element.parentElement) {
                style = window.getComputedStyle(element);
                if (/auto|scroll/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1) {
                    element.scrollTop += distance;
                    return;
                }
            }
            window.scrollBy(0, distance);
        }

        /**
         * Carry out what a place stands for.
         *
         * @param {?Object} entry Place.
         */
        function perform(entry) {
            var first = entry && entry.commands[0];
            var result;
            if (!entry) {
                return;
            }
            view.say('');
            if (first.type === 'surface') {
                if (first.action === 'shift') {
                    shift = !shift;
                    draw();
                } else {
                    switchDevice(true);
                }
                return;
            }
            if (entry.opens) {
                // At the field, above the keys: a key is drawn again while the chooser is open.
                result = host.execute({type: 'insert', id: first.id, anchor: opener});
            } else {
                result = host.execute(entry.commands.length > 1 ? {type: 'sequence', commands: entry.commands} : first);
            }
            if (!result.ok && result.reason !== 'locked') {
                view.say('refused');
            }
        }

        /**
         * Use the keyboard of the device, or the keys again.
         *
         * @param {boolean} on True for the keyboard.
         */
        function switchDevice(on) {
            device = on;
            host.keyboard(on);
            draw();
        }

        /**
         * A finger or the mouse is on a key.
         *
         * @param {string} id Key.
         * @param {PointerEvent} event Event.
         */
        function press(id, event) {
            // The same one again: it was let go outside the window, where nobody said so.
            if (finger && finger.pointer !== event.pointerId) {
                // A second finger: the first one is not writing.
                cancel();
                return;
            }
            view.close();
            finger = {id: id, pointer: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp};
            view.open(id, placesOf(id), 0);
        }

        /**
         * The finger moves.
         *
         * @param {PointerEvent} event Event.
         */
        function move(event) {
            if (finger && event.pointerId === finger.pointer) {
                view.choose(Gesture.place(event.clientX - finger.x, event.clientY - finger.y));
            }
        }

        /**
         * The finger is up.
         *
         * @param {PointerEvent} event Event.
         */
        function release(event) {
            var done = finger;
            var at;
            var places;
            if (!done || event.pointerId !== done.pointer) {
                return;
            }
            at = Gesture.place(event.clientX - done.x, event.clientY - done.y);
            places = placesOf(done.id);
            finger = null;
            if (at === 0 && event.timeStamp - done.time >= Gesture.HOLD && places.filter(Boolean).length > 1) {
                // Held: the places stay, to be tapped.
                view.choose(-1);
                return;
            }
            view.close();
            if (at >= 0) {
                perform(places[at]);
            }
            if (late) {
                draw();
            }
        }

        /**
         * Nothing is written: a second finger, or the system took the finger away.
         */
        function cancel() {
            finger = null;
            view.close();
            if (late) {
                draw();
            }
        }

        /**
         * A finger that goes down beside the open places puts them away.
         *
         * @param {PointerEvent} event Event.
         */
        function outside(event) {
            if (!finger && view.opened() && !view.petals.contains(event.target) && !view.root.contains(event.target)) {
                view.close();
            }
        }

        /**
         * The next or previous page.
         *
         * @param {number} step 1 or -1.
         */
        function turn(step) {
            var tabs = tabsFor(view.root.dataset.arrangement);
            var at = tabs.map(function(page) {
                return page.key;
            }).indexOf(tab);
            tab = (tabs[(at + step + tabs.length) % tabs.length] || {key: ''}).key;
            shift = false;
            draw();
        }

        view = View.create(strings, {
            press: press,
            tab: function(key) {
                view.close();
                if (key === 'flick') {
                    switchDevice(false);
                    return;
                }
                tab = key;
                shift = false;
                draw();
            },
            keyboard: function(id) {
                var places = placesOf(id);
                if (places.filter(Boolean).length > 1) {
                    view.open(id, places, -1);
                    view.focus();
                    return;
                }
                perform(places[0]);
                view.focus(id);
            },
            place: function(at, keyboard) {
                var id = view.opened();
                var places = placesOf(id);
                view.close();
                perform(places[at]);
                if (keyboard && !(places[at] && places[at].opens)) {
                    view.focus(id);
                }
            },
            leave: function(back) {
                var id = view.opened();
                view.close();
                if (back) {
                    view.focus(id);
                }
            },
            escape: function() {
                host.focus();
            }
        });
        pad = Gamepad.create({
            point: function(page, key) {
                var id = page ? page + key : '';
                marked = id;
                view.close();
                view.mark(id);
            },
            show: function(at) {
                if (marked) {
                    view.open(marked, placesOf(marked), at);
                }
            },
            write: function(at) {
                view.close();
                if (device) {
                    // The key pointed at cannot be seen: this press brings the keys back.
                    switchDevice(false);
                    return;
                }
                perform(placesOf(marked)[at]);
            },
            hide: function() {
                view.close();
            },
            press: function(name) {
                var command = PRESSES[name];
                view.close();
                if (name === 'previous' || name === 'next') {
                    turn(name === 'next' ? 1 : -1);
                } else if (name === 'variable') {
                    perform(layout.foot[3][0]);
                } else if (name === 'row') {
                    // A new line where there are lines, an equation where there are only equations.
                    if (state.lines || state.equations) {
                        perform(live(layout.foot[6])[0]);
                    }
                } else {
                    host.execute(command);
                }
            },
            say: view.say
        });

        // In the editor itself there is only a button: it brings the keys back, and it is the way to them
        // with the keyboard.
        opener.type = 'button';
        opener.className = 'btn btn-sm btn-outline-secondary sme-flick-open';
        opener.textContent = strings.open || '[[open]]';
        opener.addEventListener('mousedown', function(event) {
            event.preventDefault();
        });
        opener.addEventListener('click', function(event) {
            event.preventDefault();
            host.focus();
            if (device) {
                switchDevice(false);
            }
            if (event.detail === 0) {
                view.focus();
            }
        });
        host.place.appendChild(opener);
        // Before the focus comes: a phone would open its keyboard with it.
        host.keyboard(false);

        /**
         * Note that a button of the mouse is down. A touch sends the same events when the finger has left.
         *
         * @param {MouseEvent} event Event.
         */
        function pressing(event) {
            pressed = event.type === 'mousedown';
        }

        /**
         * The page without the keys: its lower edge comes back, and the button beside the choice shows again.
         */
        function settle() {
            SETTLES.forEach(function(name) {
                window.removeEventListener(name, later, true);
            });
            window.clearTimeout(settling);
            pressed = false;
            if (!attached) {
                opener.classList.remove('sme-flick-quiet');
                if (!document.querySelector('.sme-flick')) {
                    document.documentElement.classList.remove(PAGE_CLASS);
                }
            }
        }

        /**
         * The button of the mouse is up; the click comes before anything else does.
         */
        function later() {
            settling = window.setTimeout(settle, 0);
        }

        return {
            attach: function() {
                if (attached) {
                    return;
                }
                settle();
                attached = true;
                window.addEventListener('mousedown', pressing, true);
                window.addEventListener('mouseup', pressing, true);
                state = host.state();
                document.body.appendChild(view.root);
                document.body.appendChild(view.petals);
                document.documentElement.classList.add(PAGE_CLASS);
                // The keys are there; for the keyboard the button stays the way to them.
                opener.classList.add('sme-flick-quiet');
                document.addEventListener('pointermove', move);
                document.addEventListener('pointerup', release);
                document.addEventListener('pointercancel', cancel);
                document.addEventListener('pointerdown', outside, true);
                window.addEventListener('resize', draw);
                if (window.visualViewport) {
                    window.visualViewport.addEventListener('resize', draw);
                }
                draw();
                pad.start();
            },
            update: function(now) {
                var changed = JSON.stringify(now) !== JSON.stringify(state);
                state = now;
                if (!attached) {
                    return;
                }
                view.say(now.selection ? 'wraps_hint' : '');
                if (changed) {
                    draw();
                } else if (!finger) {
                    place();
                }
            },
            detach: function() {
                if (!attached) {
                    return;
                }
                attached = false;
                finger = null;
                pad.stop();
                view.close();
                view.root.remove();
                view.petals.remove();
                window.removeEventListener('mousedown', pressing, true);
                window.removeEventListener('mouseup', pressing, true);
                if (pressed) {
                    // The focus went because something of the page is being pressed, "Check" say. It must not move
                    // away before the button of the mouse is up, or the click is lost.
                    SETTLES.forEach(function(name) {
                        window.addEventListener(name, later, true);
                    });
                } else {
                    settle();
                }
                document.removeEventListener('pointermove', move);
                document.removeEventListener('pointerup', release);
                document.removeEventListener('pointercancel', cancel);
                document.removeEventListener('pointerdown', outside, true);
                window.removeEventListener('resize', draw);
                if (window.visualViewport) {
                    window.visualViewport.removeEventListener('resize', draw);
                }
            },
            destroy: function() {
                settle();
                opener.remove();
            }
        };
    }

    return /** @alias module:smeinput_flick/method */ {
        create: create
    };
});
