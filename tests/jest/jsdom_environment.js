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
 * The browser-like environment of the Jest tests: Jest's own jsdom environment with the jsdom of
 * package.json.
 *
 * The ready-made package jest-environment-jsdom is tied to jsdom 26, whose HTML parser (parse5 7) has a
 * denial of service without a fix in that version (GHSA-wp8c-jm64-5g84). Jest's
 * @jest/environment-jsdom-abstract is the same environment for a jsdom one chooses.
 *
 * Test files ask for it with "@jest-environment ./jsdom_environment.js".
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {default: JSDOMEnvironment} = require('@jest/environment-jsdom-abstract');
const jsdom = require('jsdom');

/**
 * jsdom's errors ("not implemented", exceptions in listeners) reach the console once, as error
 * objects, from Jest. jsdom 27 and later would write each a second time, as text.
 */
class VirtualConsole extends jsdom.VirtualConsole {
    /**
     * Forward everything but jsdom's own errors.
     *
     * @param {Object} target Console.
     * @returns {VirtualConsole} This console.
     */
    forwardTo(target) {
        return super.forwardTo(target, {jsdomErrors: 'none'});
    }
}

module.exports = class extends JSDOMEnvironment {
    /**
     * @param {Object} config Jest's configuration of the environment.
     * @param {Object} context Jest's context of the test file.
     */
    constructor(config, context) {
        super(config, context, Object.assign({}, jsdom, {VirtualConsole}));
    }
};
