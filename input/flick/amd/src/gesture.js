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
 * Which of the nine places of a key a finger or a stick points at. Pure arithmetic.
 *
 * The places: 0 is the key itself, 1 left, 2 up, 3 right, 4 down, 5 up left, 6 up right, 7 down right,
 * 8 down left. The four main directions are a little wider than the corners, because a thumb moves in a
 * curve.
 *
 * @module     smeinput_flick/gesture
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /** A finger that moved less has tapped, in pixels. */
    var TAP = 18;

    /** A finger that is farther away has changed its mind, in pixels. */
    var FAR = 150;

    /** Half the angle of a main direction, in degrees; the corners have the rest. */
    var HALF_MAIN = 25;

    /** Held longer, the choice stays open for a tap, in milliseconds. */
    var HOLD = 450;

    /** Places by angle, in steps of 45 degrees from the right, clockwise. */
    var BY_ANGLE = [3, 7, 4, 8, 1, 5, 2, 6];

    /** Where each place is, in steps from the key. */
    var OFFSETS = [[0, 0], [-1, 0], [0, -1], [1, 0], [0, 1], [-1, -1], [1, -1], [1, 1], [-1, 1]];

    /**
     * The place a movement points at.
     *
     * @param {number} dx To the right, in pixels.
     * @param {number} dy Down, in pixels.
     * @returns {number} 0 to 8, or -1 when it is too far away.
     */
    function place(dx, dy) {
        var distance = Math.sqrt(dx * dx + dy * dy);
        var angle;
        var eighth;
        var off;
        if (distance > FAR) {
            return -1;
        }
        if (distance <= TAP) {
            return 0;
        }
        angle = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
        eighth = Math.round(angle / 45);
        off = angle - eighth * 45;
        if (eighth % 2 && Math.abs(off) > 45 - HALF_MAIN) {
            // Near a corner, but in the wider share of the main direction next to it.
            eighth += off > 0 ? 1 : -1;
        }
        return BY_ANGLE[eighth % 8];
    }

    /**
     * Where the nine places of a key are drawn: around the key, and moved as far as needed to stay in the
     * window.
     *
     * @param {Object} key Box of the key in the window: {left, top, width, height}.
     * @param {boolean[]} used Which places have a symbol.
     * @param {Object} size {width, height, gap} of a place.
     * @param {Object} bounds {left, top, right, bottom} of what can be seen.
     * @returns {Array} For each place {left, top}, or null for one without a symbol.
     */
    function boxes(key, used, size, bounds) {
        var step = [size.width + size.gap, size.height + size.gap];
        var centre = [key.left + key.width / 2, key.top + key.height / 2];
        var half = [size.width / 2, size.height / 2];
        var low = [bounds.left, bounds.top];
        var high = [bounds.right, bounds.bottom];
        [0, 1].forEach(function(axis) {
            var steps = OFFSETS.filter(function(offset, index) {
                return used[index];
            }).map(function(offset) {
                return offset[axis];
            }).concat([0]);
            var least = low[axis] + half[axis] - Math.min.apply(null, steps) * step[axis];
            var most = high[axis] - half[axis] - Math.max.apply(null, steps) * step[axis];
            centre[axis] = Math.max(least, Math.min(most, centre[axis]));
        });
        return OFFSETS.map(function(offset, index) {
            return used[index] ? {
                left: centre[0] + offset[0] * step[0] - half[0],
                top: centre[1] + offset[1] * step[1] - half[1]
            } : null;
        });
    }

    return /** @alias module:smeinput_flick/gesture */ {
        TAP: TAP,
        FAR: FAR,
        HOLD: HOLD,
        place: place,
        boxes: boxes
    };
});
