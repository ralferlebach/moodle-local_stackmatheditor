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
 * TinyMCE component of the StackMathEditor: formula objects in STACK free-text answers (#108).
 *
 * Part of local_stackmatheditor, not a Moodle plugin of the type tiny. freetext_tiny passes this
 * module's id as a plugin key to editor_tiny/editor::setupForTarget(); Moodle imports such keys as
 * AMD modules and expects [name, configuration] from them. The TinyMCE plugin is registered with
 * TinyMCE's PluginManager once per loaded TinyMCE, and it acts only in an editor whose options
 * mark it as a free-text editor (tiny_options) - which only freetext_tiny sets. No other editor
 * of the page is configured with it, and Moodle's own editors never see it.
 *
 * Loading may fail (strings, TinyMCE): then this promise rejects, setupForTarget() rejects, and
 * freetext_tiny keeps the plain textarea. It never stays pending. The default export is the only
 * export: Moodle's build then makes the promise the module itself, as editor_tiny expects.
 *
 * @module     local_stackmatheditor/tiny_plugin
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {getTinyMCE} from 'editor_tiny/loader';
import {getPluginMetadata} from 'editor_tiny/utils';
import {component, pluginName} from 'local_stackmatheditor/tiny_common';
import * as Commands from 'local_stackmatheditor/tiny_commands';
import * as Configuration from 'local_stackmatheditor/tiny_configuration';
import * as Options from 'local_stackmatheditor/tiny_options';

/**
 * Register the TinyMCE plugin (once per TinyMCE) and return what Moodle's editor expects.
 *
 * @param {Object} tinyMCE TinyMCE.
 * @param {Function} setupCommands Command setup for one editor.
 * @param {Object} pluginMetadata Metadata for TinyMCE's help.
 * @returns {Array} [plugin name, configuration module].
 */
const registerPlugin = (tinyMCE, setupCommands, pluginMetadata) => {
    if (!tinyMCE.PluginManager.get(pluginName)) {
        tinyMCE.PluginManager.add(pluginName, (editor) => {
            Options.register(editor);
            setupCommands(editor);
            return pluginMetadata;
        });
    }
    return [pluginName, Configuration];
};

export default Promise.all([
    getTinyMCE(),
    Commands.getSetup(),
    // No documentation link: the help entry names the component only.
    getPluginMetadata(component, pluginName, ''),
]).then(([tinyMCE, setupCommands, pluginMetadata]) => registerPlugin(tinyMCE, setupCommands, pluginMetadata));
