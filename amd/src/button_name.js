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
 * The accessible name of a toolbar button: the word from the language pack, and the text on the
 * button's face (WCAG 2.5.3 "Label in Name", #147).
 *
 * A button shows a symbol or an abbreviation ("sin", "xⁿ", "P(x|y)"); its name is the tooltip
 * from the language pack ("Sine (sin)"). Someone who operates the page by voice says what they
 * see, so the name has to contain the visible text - as words, not inside brackets: brackets in
 * a name are what a reader treats as an aside, and checkers (axe-core's label-content-name-
 * mismatch) drop them. The name keeps the tooltip's word first, so a screen reader still says
 * "Sine" before anything else; only where the face is not already in it:
 *
 *   the tooltip, when its words outside brackets hold the face    "Absolute value |x|"
 *   else the tooltip with its brackets opened                     "Sine, sin", "Power, xⁿ"
 *   else the tooltip followed by the face                         "Fraction, a⁄b"
 *
 * Words are compared as a reader compares them: compatibility forms folded (ⁿ is n, ᵀ is T),
 * everything but letters and digits a separator, case ignored. A face without a letter or digit
 * ("√", "∫") has no words to contain, and a face of one character ("α", "e") is a symbol rather
 * than a label to say: the tooltip stays as it is, with the symbol in its brackets.
 *
 * @module     local_stackmatheditor/button_name
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /**
     * What separates words: anything but a letter or a digit, of any script.
     *
     * @type {RegExp}
     */
    var SEPARATOR = (function() {
        try {
            return new RegExp('[^\\p{L}\\p{N}]+', 'gu');
        } catch (e) {
            // A browser without Unicode property escapes: Latin, Greek and Cyrillic letters.
            return /[^0-9A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]+/g;
        }
    })();

    /**
     * The words of a text outside brackets.
     *
     * @param {string} text Text.
     * @returns {string[]} Words, lower case.
     */
    function words(text) {
        var s = String(text || '');
        if (typeof s.normalize === 'function') {
            s = s.normalize('NFKD');
        }
        var previous;
        do {
            previous = s;
            s = s.replace(/\([^()]*\)/g, ' ');
        } while (s !== previous);
        return s.toLowerCase().replace(SEPARATOR, ' ').split(' ').filter(Boolean);
    }

    /**
     * Whether the words of a name hold the words of a face, in order and next to each other.
     *
     * @param {string} name Accessible name.
     * @param {string} face Visible text.
     * @returns {boolean} True when the name holds the face (or the face has no words).
     */
    function contains(name, face) {
        var needle = words(face);
        if (!needle.length) {
            return true;
        }
        var hay = words(name);
        for (var i = 0; i + needle.length <= hay.length; i++) {
            if (startsAt(hay, needle, i)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Whether a list of words holds another at a position.
     *
     * @param {string[]} hay Words.
     * @param {string[]} needle Words looked for.
     * @param {number} at Position in hay.
     * @returns {boolean} True when hay[at...] starts with needle.
     */
    function startsAt(hay, needle, at) {
        return needle.every(function(word, j) {
            return word === hay[at + j];
        });
    }

    /**
     * The accessible name of a button.
     *
     * @param {string} tooltip Name from the language pack.
     * @param {string} face Text on the button's face.
     * @returns {string} Accessible name.
     */
    function forButton(tooltip, face) {
        var name = String(tooltip || '').trim();
        var shown = String(face || '').replace(/\s+/g, ' ').trim();
        if (!name || Array.from(shown).length < 2 || contains(name, shown)) {
            return name;
        }
        var opened = name.replace(/\s*\(([^()]*)\)/g, ', $1');
        if (contains(opened, shown)) {
            return opened;
        }
        return name + ', ' + shown;
    }

    return /** @alias module:local_stackmatheditor/button_name */ {
        words: words,
        contains: contains,
        forButton: forButton
    };
});
