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
 * The MathJax v2 compatibility layer, under the name mathquill_init has always used.
 *
 * Until #116 this was a second implementation with a poll of its own, which replaced the early
 * Hub of mathjax_shim by another one. There is one contract now, in mathjax_shim: one Hub, one
 * poll, native Hubs left alone. This module only forwards to it.
 *
 * @module     local_stackmatheditor/mathjax_compat
 * @package
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['local_stackmatheditor/mathjax_shim'], function(Shim) {
    'use strict';

    return /** @alias module:local_stackmatheditor/mathjax_compat */ {
        /**
         * Install the compatibility layer (see mathjax_shim.install()).
         *
         * @returns {boolean} True when it is in place on return.
         */
        install: function() {
            return Shim.install();
        },

        /**
         * Alias for install() used by mathquill_init.js.
         *
         * @returns {boolean} True when it is in place on return.
         */
        init: function() {
            return Shim.install();
        }
    };
});
