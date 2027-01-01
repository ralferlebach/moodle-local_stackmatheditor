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
 * Select a part of a formula with a finger (1.5).
 *
 * MathQuill selects by dragging the mouse; a finger only sets its cursor. Here a double tap selects the
 * number, name or structure under it, each further tap on the selection selects more - the term, the
 * line, the structure around it -, and dragging sideways selects like the mouse. Up and down still
 * scrolls the page. A double click with the mouse does what the double tap does.
 *
 * @module     local_stackmatheditor/touch_select
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'local_stackmatheditor/formula_tree'
], function(Tree) {
    'use strict';

    /** Longest time between the two taps, in milliseconds. */
    var DOUBLE = 350;

    /** How far a finger may move and still tap, in pixels. */
    var STILL = 10;

    /**
     * How often the page has been pressed, wherever. Two taps are a double tap only when nothing else was pressed
     * between them: a cell, a button of the toolbar and the next cell are three taps, however fast they are.
     */
    var presses = 0;

    document.addEventListener('pointerdown', function() {
        presses++;
    }, true);

    /**
     * Is a point on the selection?
     *
     * @param {Object} field MathQuill field.
     * @param {number} x Horizontal, in the window.
     * @param {number} y Vertical, in the window.
     * @returns {boolean}
     */
    function onSelection(field, x, y) {
        var mark = Tree.hasSelection(field) ? field.el().querySelector('.mq-selection') : null;
        var box = mark && mark.getBoundingClientRect();
        return !!box && x >= box.left - 4 && x <= box.right + 4 && y >= box.top - 4 && y <= box.bottom + 4;
    }

    /**
     * Watch a field.
     *
     * @param {Object} field MathQuill field.
     * @param {Function} [selected] Called after the selection changed.
     * @returns {boolean} False for something that is no editable field.
     */
    function attach(field, selected) {
        var root = field && typeof field.el === 'function' ? field.el() : null;
        var controller = field && field.__controller;
        var tell = selected || function() {
            return;
        };
        // The finger that is down: {id, x, y, target, dragging, onselection}.
        var finger = null;
        var lastTap = {time: 0, x: 0, y: 0, press: -1};
        if (!root || !controller || !controller.cursor || typeof controller.seek !== 'function' || root.dataset.smeTouchSelect) {
            return false;
        }
        root.dataset.smeTouchSelect = '1';
        root.style.touchAction = 'pan-y';

        /**
         * Is a tap the second one of a double tap: the very next press, soon and near enough?
         *
         * @param {Event} event Pointer event.
         * @param {number} press The press it began with.
         * @returns {boolean}
         */
        function isSecond(event, press) {
            return press === lastTap.press + 1 && event.timeStamp - lastTap.time < DOUBLE
                && Math.abs(event.clientX - lastTap.x) < 3 * STILL && Math.abs(event.clientY - lastTap.y) < 3 * STILL;
        }

        root.addEventListener('pointerdown', function(event) {
            if (event.pointerType !== 'touch') {
                return;
            }
            finger = {
                id: event.pointerId, x: event.clientX, y: event.clientY, target: event.target, dragging: false,
                press: presses, onselection: onSelection(field, event.clientX, event.clientY)
            };
        });
        root.addEventListener('pointermove', function(event) {
            if (!finger || event.pointerId !== finger.id) {
                return;
            }
            if (!finger.dragging) {
                if (Math.abs(event.clientX - finger.x) <= STILL) {
                    return;
                }
                finger.dragging = true;
                controller.seek(finger.target, finger.x, finger.y);
                controller.cursor.startSelection();
            }
            controller.seek(document.elementFromPoint(event.clientX, event.clientY) || root, event.clientX, event.clientY);
            controller.cursor.select();
        });
        root.addEventListener('pointercancel', function() {
            finger = null;
        });
        root.addEventListener('pointerup', function(event) {
            var done = finger;
            finger = null;
            if (!done || event.pointerId !== done.id) {
                return;
            }
            if (done.dragging) {
                keep = event.timeStamp;
                field.focus();
                tell();
                return;
            }
            if (done.onselection || isSecond(event, done.press)) {
                if (!done.onselection) {
                    controller.seek(done.target, event.clientX, event.clientY);
                }
                Tree.expand(field);
                keep = event.timeStamp;
                lastTap = {time: 0, x: 0, y: 0, press: -1};
                field.focus();
                tell();
                return;
            }
            lastTap = {time: event.timeStamp, x: event.clientX, y: event.clientY, press: done.press};
        });

        // The browser sends mouse events after a touch. MathQuill would set its cursor and drop the
        // selection the finger just made.
        var keep = -Infinity;
        ['mousedown', 'mouseup', 'click'].forEach(function(name) {
            root.addEventListener(name, function(event) {
                if (event.timeStamp - keep < 2 * DOUBLE) {
                    event.preventDefault();
                    event.stopPropagation();
                }
            }, true);
        });
        root.addEventListener('dblclick', function(event) {
            if (event.timeStamp - keep < 2 * DOUBLE || Tree.hasSelection(field)) {
                return;
            }
            Tree.expand(field);
            tell();
        });
        return true;
    }

    return /** @alias module:local_stackmatheditor/touch_select */ {
        attach: attach
    };
});
