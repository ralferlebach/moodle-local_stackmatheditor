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
 * Common names of the TinyMCE component of the StackMathEditor (#108).
 *
 * The component is part of local_stackmatheditor: no Moodle plugin of the type tiny. Moodle's
 * editor_tiny/editor::setupForTarget() imports every plugin key that contains a slash as an AMD
 * module, so the key of this component is the id of its AMD module.
 *
 * @module     local_stackmatheditor/tiny_common
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const component = 'local_stackmatheditor';
export const pluginName = 'local_stackmatheditor/tiny_plugin';
export const formulaButton = 'local_stackmatheditor/tiny_formula';
export const blockButton = 'local_stackmatheditor/tiny_formulablock';
export const formulaIcon = 'local_stackmatheditor_formula';
export const blockIcon = 'local_stackmatheditor_formulablock';

/** Class of formula objects (local_stackmatheditor/markdown_codec FORMULA). */
export const formulaClass = 'sme-formula';

export default {
    component,
    pluginName,
    formulaButton,
    blockButton,
    formulaIcon,
    blockIcon,
    formulaClass,
};
