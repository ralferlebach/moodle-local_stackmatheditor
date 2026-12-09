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
 * Options of the TinyMCE component of the StackMathEditor (#108).
 *
 * @module     local_stackmatheditor/tiny_options
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {getPluginOptionName} from 'editor_tiny/options';
import {pluginName} from 'local_stackmatheditor/tiny_common';

const freetextName = getPluginOptionName(pluginName, 'freetext');
const contractName = getPluginOptionName(pluginName, 'contract');

/**
 * Register the options.
 *
 * @param {TinyMCE} editor Editor.
 */
export const register = (editor) => {
    editor.options.register(freetextName, {
        processor: 'boolean',
        "default": false,
    });
    editor.options.register(contractName, {
        processor: 'string',
        "default": '',
    });
};

/**
 * Is this the editor of a STACK free-text answer?
 *
 * @param {TinyMCE} editor Editor.
 * @returns {boolean}
 */
export const isFreetext = (editor) => editor.options.get(freetextName);
