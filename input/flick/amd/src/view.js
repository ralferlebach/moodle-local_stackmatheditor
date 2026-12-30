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
 * Draws the Flick keys and the places of the key that is pressed.
 *
 * The keys lie at the lower edge of the window, over the page, as a phone's own keyboard does. There are
 * three arrangements, chosen by the room there is and not by the device: narrow (two pads side by side),
 * flat (a phone on its side: a pad at each thumb) and wide (the digits are a pad of their own).
 *
 * @module     smeinput_flick/view
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'smeinput_flick/gesture'
], function(Gesture) {
    'use strict';

    /** Below this height a window that is wider than high is flat. */
    var FLAT = 520;

    /** From this width on there is room for three pads. */
    var WIDE = 700;

    /** Class of each place's hint on a key. */
    var HINTS = ['', 'l', 'u', 'r', 'd', 'lu', 'ru', 'rd', 'ld'];

    /**
     * An element.
     *
     * @param {string} tag Tag.
     * @param {string} classes Classes.
     * @param {string} [text] Text.
     * @returns {HTMLElement}
     */
    function make(tag, classes, text) {
        var element = document.createElement(tag);
        element.className = classes;
        if (text) {
            element.textContent = text;
        }
        return element;
    }

    /**
     * Which arrangement fits a window.
     *
     * @param {number} width Width.
     * @param {number} height Height.
     * @returns {string} 'narrow', 'flat' or 'wide'.
     */
    function arrangement(width, height) {
        if (width > height && height < FLAT) {
            return 'flat';
        }
        return width < WIDE ? 'narrow' : 'wide';
    }

    /**
     * How large a face can be written: long ones smaller, so that a name like "Kosten" fits its key.
     *
     * @param {string} face Text.
     * @returns {string} '', 'm', 's' or 'xs'.
     */
    function sizeOf(face) {
        var length = Array.from(face).length;
        if (length <= 2) {
            return '';
        }
        if (length <= 4) {
            return 'm';
        }
        return length <= 6 ? 's' : 'xs';
    }

    /**
     * The start of a long text.
     *
     * @param {string} text Text.
     * @param {number} most Longest text.
     * @returns {string}
     */
    function short(text, most) {
        return Array.from(text).length > most ? Array.from(text).slice(0, most - 1).join('') + '…' : text;
    }

    /**
     * Write a place's face into an element: a symbol, a small formula of the definitions, or a variable with
     * its index. A long name is cut on a key; the choice shows it in full.
     *
     * @param {HTMLElement} element Element.
     * @param {Object} entry Place.
     * @param {number} [most] Longest text.
     */
    function face(element, entry, most) {
        if (entry.html) {
            // Only a constant of classes/definitions.php (the fraction glyph), never user or teacher
            // content (#122).
            // nosemgrep: sme-dom-xss-html-sink, insecure-document-method, insecure-innerhtml
            element.innerHTML = entry.html;
            return;
        }
        element.textContent = most ? short(entry.face, most) : entry.face;
        if (entry.index) {
            element.appendChild(make('sub', '', entry.index));
        }
    }

    /**
     * The keys.
     *
     * @param {Object} strings Texts.
     * @param {Object} on Called back: {press(id, event), tab(key), keep(), place(place), leave()}.
     * @returns {Object} View.
     */
    function create(strings, on) {
        var root = make('div', 'sme-flick sme-method-keep');
        var pads = make('div', 'sme-flick-pads');
        var note = make('div', 'sme-flick-note');
        var petals = make('div', 'sme-flick-petals sme-method-keep');
        var keys = {};
        var opened = '';

        /**
         * A text; "[[key]]" is Moodle's marker for a missing one.
         *
         * @param {string} key String identifier.
         * @returns {string}
         */
        function text(key) {
            return strings[key] || '[[' + key + ']]';
        }

        root.setAttribute('role', 'group');
        root.setAttribute('aria-label', text('keys'));
        note.setAttribute('role', 'status');
        petals.setAttribute('role', 'group');
        petals.setAttribute('aria-label', text('choices'));
        petals.hidden = true;
        root.appendChild(note);
        root.appendChild(pads);
        // The formula keeps its focus and its selection, whatever is touched here.
        [root, petals].forEach(function(element) {
            element.addEventListener('mousedown', function(event) {
                event.preventDefault();
            });
            element.addEventListener('contextmenu', function(event) {
                event.preventDefault();
            });
        });

        /**
         * Is there room on a key for what is at a place, or only for a dot?
         *
         * @param {number} at Place.
         * @param {Object} entry What is there.
         * @param {Object} middle What is in the middle.
         * @param {boolean} readable A key that is read like text: one sign at each place.
         * @returns {boolean}
         */
        function roomFor(at, entry, middle, readable) {
            var length = Array.from(entry.face + entry.index).length;
            if (at > 4) {
                return !!readable && length <= 2;
            }
            // Beside the middle there is less room than above and below it.
            if (at === 2 || at === 4) {
                return true;
            }
            return length <= (/^[[{(]/.test(entry.face) ? 3 : 2)
                && (!!middle.html || Array.from(middle.face + middle.index).length <= 3);
        }

        /**
         * One key.
         *
         * @param {string} id Its name: page and number.
         * @param {Array} places Nine places as layout.live() returns them.
         * @param {Object} state State of the editor.
         * @returns {HTMLElement}
         */
        function key(id, places, state) {
            var button = make('button', 'sme-flick-key');
            var middle = places[0];
            var more = places.filter(Boolean).length > 1;
            var large;
            button.type = 'button';
            button.dataset.key = id;
            keys[id] = button;
            if (!middle) {
                button.disabled = true;
                button.classList.add('sme-flick-gap');
                button.setAttribute('aria-hidden', 'true');
                return button;
            }
            large = make('span', 'sme-flick-face');
            face(large, middle, 7);
            if (!middle.html) {
                large.dataset.size = sizeOf(middle.face + middle.index);
            }
            button.appendChild(large);
            places.forEach(function(entry, at) {
                var hint;
                if (!at || !entry) {
                    return;
                }
                // The corners say that there is something; a key read like text says what.
                hint = make('span', 'sme-flick-hint sme-flick-' + HINTS[at]);
                hint.setAttribute('aria-hidden', 'true');
                // Drawn by the style sheet: these signs are no part of the key's label (WCAG 2.5.3).
                if (!roomFor(at, entry, middle, places.readable)) {
                    hint.dataset.sign = '•';
                } else {
                    hint.dataset.sign = entry.html ? '⁄' : short(entry.face, 4);
                    if (entry.index) {
                        hint.dataset.index = short(entry.index, 3);
                    }
                }
                button.appendChild(hint);
            });
            button.setAttribute('aria-label', middle.name);
            button.title = middle.name;
            if (more) {
                button.setAttribute('aria-haspopup', 'true');
                button.setAttribute('aria-expanded', 'false');
            }
            if (['insert', 'text', 'variable', 'sequence', 'matrix'].indexOf(middle.commands[0].type) === -1) {
                button.classList.add('sme-flick-command');
            }
            if (state.selection && middle.wraps) {
                button.classList.add('sme-flick-wraps');
            }
            return button;
        }

        /**
         * A block of keys.
         *
         * @param {string} page Name of the page: 'tab', 'operations', 'numbers' or 'foot'.
         * @param {Array[]} list Keys.
         * @param {Object} state State of the editor.
         * @returns {HTMLElement}
         */
        function block(page, list, state) {
            var element = make('div', 'sme-flick-pad sme-flick-pad-' + page);
            list.forEach(function(places, index) {
                element.appendChild(key(page + index, places, state));
            });
            return element;
        }

        /**
         * The buttons that choose the page on the left.
         *
         * @param {Object[]} tabs Pages.
         * @param {string} current Page that is shown.
         * @returns {HTMLElement}
         */
        function tabRow(tabs, current) {
            var row = make('div', 'sme-flick-tabs');
            row.setAttribute('role', 'group');
            row.setAttribute('aria-label', text('tabs'));
            tabs.forEach(function(tab) {
                var button = make('button', 'sme-flick-tab', tab.face);
                button.type = 'button';
                button.dataset.tab = tab.key;
                button.setAttribute('aria-pressed', tab.key === current ? 'true' : 'false');
                button.setAttribute('aria-label', tab.name);
                button.title = tab.name;
                row.appendChild(button);
            });
            return row;
        }

        /**
         * Draw the keys.
         *
         * @param {Object} what {arrangement, tabs, tab, keys: {tab, operations, foot, numbers}, state, device}.
         */
        function draw(what) {
            var focus = document.activeElement && root.contains(document.activeElement) ? document.activeElement.dataset : null;
            var again;
            var switcher;
            keys = {};
            pads.textContent = '';
            root.dataset.arrangement = what.arrangement;
            root.dataset.pads = what.keys.numbers ? '3' : '2';
            root.classList.toggle('sme-flick-device', !!what.device);
            if (what.device) {
                // The keyboard of the device writes; the signs it hides stay here.
                switcher = make('button', 'sme-flick-tab sme-flick-back', text('flick'));
                switcher.type = 'button';
                switcher.dataset.tab = 'flick';
                switcher.title = text('flick_desc');
                pads.appendChild(switcher);
                pads.appendChild(block('operations', what.keys.operations, what.state));
            } else {
                pads.appendChild(tabRow(what.tabs, what.tab));
                pads.appendChild(block('tab', what.keys.tab, what.state));
                if (what.keys.numbers) {
                    pads.appendChild(block('numbers', what.keys.numbers, what.state));
                }
                pads.appendChild(block('operations', what.keys.operations, what.state));
                pads.appendChild(block('foot', what.keys.foot, what.state));
            }
            if (focus) {
                again = focus.tab ? pads.querySelector('[data-tab="' + focus.tab + '"]') : keys[focus.key];
                if (again && !again.disabled) {
                    again.focus();
                }
            }
        }

        /**
         * What can be seen of the page: with the keyboard of the device open less than the window.
         *
         * @returns {Object} {left, top, right, bottom}.
         */
        function visible() {
            var seen = window.visualViewport;
            var left = seen ? seen.offsetLeft : 0;
            var top = seen ? seen.offsetTop : 0;
            return {
                left: left, top: top, right: left + (seen ? seen.width : window.innerWidth),
                bottom: top + (seen ? seen.height : window.innerHeight)
            };
        }

        /**
         * Show the places of a key around it, all of them in the window.
         *
         * @param {string} id Key.
         * @param {Array} places Nine places.
         * @param {number} chosen Place that is pointed at, -1 for none.
         */
        function open(id, places, chosen) {
            var button = keys[id];
            var bounds = visible();
            var size;
            if (!button) {
                return;
            }
            if (opened === id && !petals.hidden) {
                choose(chosen);
                return;
            }
            close();
            opened = id;
            // Three places side by side always fit.
            size = {width: Math.min(root.dataset.arrangement === 'wide' ? 72 : 64, (bounds.right - bounds.left - 16) / 3 - 4),
                height: root.dataset.arrangement === 'wide' ? 54 : 46, gap: 4};
            Gesture.boxes(button.getBoundingClientRect(), places.map(Boolean), size, {
                left: bounds.left + 4, top: bounds.top + 4, right: bounds.right - 4, bottom: bounds.bottom - 4
            }).forEach(function(box, at) {
                var petal;
                if (!box) {
                    return;
                }
                petal = make('button', 'sme-flick-petal');
                petal.type = 'button';
                petal.dataset.place = String(at);
                petal.setAttribute('aria-label', places[at].name);
                face(petal, places[at]);
                petal.dataset.size = places[at].html ? '' : sizeOf(places[at].face + places[at].index);
                petal.style.left = box.left + 'px';
                petal.style.top = box.top + 'px';
                petal.style.width = size.width + 'px';
                petal.style.height = size.height + 'px';
                petals.appendChild(petal);
            });
            petals.hidden = false;
            button.classList.add('sme-flick-held');
            if (button.hasAttribute('aria-haspopup')) {
                button.setAttribute('aria-expanded', 'true');
            }
            choose(chosen);
        }

        /**
         * Mark the place that is pointed at.
         *
         * @param {number} chosen Place, -1 for none.
         */
        function choose(chosen) {
            Array.prototype.forEach.call(petals.children, function(petal) {
                petal.classList.toggle('sme-flick-chosen', petal.dataset.place === String(chosen));
            });
        }

        /**
         * Put the places away.
         */
        function close() {
            var button = keys[opened];
            petals.hidden = true;
            petals.textContent = '';
            opened = '';
            if (button) {
                button.classList.remove('sme-flick-held');
                if (button.hasAttribute('aria-haspopup')) {
                    button.setAttribute('aria-expanded', 'false');
                }
            }
        }

        root.addEventListener('pointerdown', function(event) {
            var button = event.target.closest('.sme-flick-key');
            if (button && !button.disabled) {
                event.preventDefault();
                on.press(button.dataset.key, event);
            } else {
                on.leave();
            }
        });
        // A key has done its work when the finger leaves it. The click the browser sends after that would hit
        // what lies there by then: "Flick" after "ABC", a button of the page after "done".
        root.addEventListener('touchstart', function(event) {
            if (event.cancelable && event.target.closest('.sme-flick-key')) {
                event.preventDefault();
            }
        }, {passive: false});
        root.addEventListener('click', function(event) {
            var tab = event.target.closest('[data-tab]');
            var button = event.target.closest('.sme-flick-key');
            event.preventDefault();
            if (tab) {
                on.tab(tab.dataset.tab);
            } else if (button && !button.disabled && event.detail === 0) {
                // Keyboard and screen reader: there was no pointer.
                on.keyboard(button.dataset.key);
            }
        });
        petals.addEventListener('click', function(event) {
            var petal = event.target.closest('.sme-flick-petal');
            event.preventDefault();
            if (petal) {
                on.place(parseInt(petal.dataset.place, 10), event.detail === 0);
            }
        });
        petals.addEventListener('keydown', function(event) {
            var list = Array.prototype.slice.call(petals.children);
            var at = list.indexOf(document.activeElement);
            var step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[event.key];
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                on.leave(true);
            } else if (step) {
                event.preventDefault();
                list[(at + step + list.length) % list.length].focus();
            }
        });
        root.addEventListener('keydown', function(event) {
            if (event.key === 'Escape') {
                event.preventDefault();
                on.escape();
            }
        });

        return {
            root: root,
            petals: petals,
            draw: draw,
            open: open,
            choose: choose,
            close: close,
            visible: visible,
            /**
             * The key whose places are shown, or ''.
             *
             * @returns {string}
             */
            opened: function() {
                return opened;
            },
            /**
             * Mark a key for the controller.
             *
             * @param {string} id Key, '' for none.
             */
            mark: function(id) {
                Object.keys(keys).forEach(function(name) {
                    keys[name].classList.toggle('sme-flick-marked', name === id);
                });
            },
            /**
             * Put the focus on a key or on the first place shown.
             *
             * @param {string} [id] Key.
             */
            focus: function(id) {
                var target = id ? keys[id] : petals.children[0];
                if (!id && petals.hidden) {
                    target = pads.querySelector('button:not(:disabled)');
                }
                if (target) {
                    target.focus();
                }
            },
            /**
             * Say something short.
             *
             * @param {string} key String identifier, '' to clear it.
             */
            say: function(key) {
                note.textContent = key ? text(key) : '';
            }
        };
    }

    return /** @alias module:smeinput_flick/view */ {
        arrangement: arrangement,
        sizeOf: sizeOf,
        create: create
    };
});
