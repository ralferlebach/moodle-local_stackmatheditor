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
 * Configuration of the editor of a STACK free-text answer (#108).
 *
 * The answer STACK stores is Markdown (local_stackmatheditor/markdown_codec, contract
 * freetext-markdown-1). The editor offers exactly what that format holds: paragraphs, line breaks,
 * bold, italic, bulleted and numbered lists, and formula objects. Everything else Moodle's editor
 * offers is not there - no menu bar, no headings, links, media, files, tables, colours, HTML source
 * or quick toolbars - and the content filter admits nothing else, pasted content included.
 *
 * @module     local_stackmatheditor/tiny_configuration
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {formulaButton, blockButton, formulaClass} from 'local_stackmatheditor/tiny_common';

/** Attributes of a formula object. */
const FORMULA_ATTRS = 'class|contenteditable|data-sme-id|data-sme-kind|data-sme-source';

/** What the content may contain. */
export const VALID_ELEMENTS = [
    'p',
    'br',
    'strong/b',
    'em/i',
    'ul',
    'ol',
    'li',
    'span[' + FORMULA_ATTRS + ']',
    'div[' + FORMULA_ATTRS + ']',
].join(',');

/** Never, whatever arrives. */
export const INVALID_ELEMENTS = 'script,style,iframe,frame,object,embed,img,picture,video,audio,source,track,'
    + 'a,form,input,button,select,textarea,table,svg,math,link,meta,base';

/** Toolbar: history, the two text styles, the two lists, the two formula kinds. */
export const TOOLBAR = [
    {name: 'history', items: ['undo', 'redo']},
    {name: 'formatting', items: ['bold', 'italic']},
    {name: 'lists', items: ['bullist', 'numlist']},
    {name: 'formula', items: [formulaButton, blockButton]},
];

/** Formula objects in the content: the source, recognisably a unit. */
const CONTENT_STYLE = [
    '.' + formulaClass + ' { font-family: SFMono-Regular, Menlo, Consolas, monospace; font-size: .95em;',
    '  background: #eef3fb; color: #1d2125; border: 1px solid #8fa9d3; border-radius: 3px;',
    '  padding: 0 .3em; cursor: pointer; white-space: pre-wrap; }',
    'div.' + formulaClass + ' { display: block; margin: .5em 0; padding: .3em .6em; }',
    '.' + formulaClass + '[data-mce-selected] { outline: 2px solid #0f6cbf; outline-offset: 1px; }',
].join('\n');

/**
 * Change the editor's configuration.
 *
 * @param {Object} instanceConfig Configuration so far.
 * @returns {Object} Overrides.
 */
export const configure = (instanceConfig) => ({
    menubar: false,
    toolbar: TOOLBAR,
    // eslint-disable-next-line camelcase
    toolbar_mode: 'wrap',
    contextmenu: false,
    // eslint-disable-next-line camelcase
    quickbars_selection_toolbar: false,
    // eslint-disable-next-line camelcase
    quickbars_insert_toolbar: false,
    // eslint-disable-next-line camelcase
    quickbars_image_toolbar: false,
    // eslint-disable-next-line camelcase
    valid_elements: VALID_ELEMENTS,
    // eslint-disable-next-line camelcase
    extended_valid_elements: '',
    // eslint-disable-next-line camelcase
    invalid_elements: INVALID_ELEMENTS,
    // eslint-disable-next-line camelcase
    paste_as_text: true,
    // A list item never becomes a nested list: the format has no nesting (Tab leaves the editor).
    // eslint-disable-next-line camelcase
    lists_indent_on_tab: false,
    // eslint-disable-next-line camelcase
    paste_data_images: false,
    // eslint-disable-next-line camelcase
    paste_block_drop: true,
    // eslint-disable-next-line camelcase
    block_formats: 'Paragraph=p',
    // eslint-disable-next-line camelcase
    forced_root_block: 'p',
    // eslint-disable-next-line camelcase
    content_style: [instanceConfig.content_style || '', CONTENT_STYLE].join('\n'),
    elementpath: false,
    // Room to write below a toolbar that wraps on a narrow screen.
    // eslint-disable-next-line camelcase
    min_height: 260,
});
