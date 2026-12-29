/**
 * @jest-environment ./jsdom_environment.js
 */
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
/**
 * #132 AK04: the contracts of the two TinyMCE modules that only Moodle's build ran so far -
 * tiny_configuration (what the free-text editor offers and admits) and tiny_plugin (how the
 * component registers with TinyMCE and what it hands Moodle's editor) - loaded from amd/src, so
 * that they are instrumented like every other source.
 *
 * Moodle's editor_tiny modules are stand-ins that record what the component asks of them; the
 * browser runs the real ones (tests/playwright/freetext-tiny-108.spec.js).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {loadAmd} = require('./amd_loader');

const Common = loadAmd('tiny_common');

describe('tiny_configuration: the free-text editor offers what the Markdown format holds', () => {
    const Configuration = loadAmd('tiny_configuration');

    test('the content admits paragraphs, breaks, bold, italic, lists and formula objects - nothing else', () => {
        const valid = Configuration.VALID_ELEMENTS.split(',');
        expect(valid).toEqual(['p', 'br', 'strong/b', 'em/i', 'ul', 'ol', 'li',
            'span[class|contenteditable|data-sme-id|data-sme-kind|data-sme-source]',
            'div[class|contenteditable|data-sme-id|data-sme-kind|data-sme-source]']);
        const invalid = Configuration.INVALID_ELEMENTS.split(',');
        for (const tag of ['script', 'style', 'iframe', 'object', 'embed', 'img', 'a', 'form', 'input', 'table', 'svg',
            'math', 'link', 'meta', 'base']) {
            expect(invalid).toContain(tag);
        }
        // Nothing admitted is refused at the same time.
        for (const entry of valid) {
            expect(invalid).not.toContain(entry.replace(/[[/].*$/, ''));
        }
    });

    test('the toolbar: history, two styles, two lists, the two formula kinds of this component', () => {
        expect(Configuration.TOOLBAR).toEqual([
            {name: 'history', items: ['undo', 'redo']},
            {name: 'formatting', items: ['bold', 'italic']},
            {name: 'lists', items: ['bullist', 'numlist']},
            {name: 'formula', items: [Common.formulaButton, Common.blockButton]},
        ]);
        expect(Common.formulaButton).toBe('local_stackmatheditor/tiny_formula');
        expect(Common.blockButton).toBe('local_stackmatheditor/tiny_formulablock');
    });

    test('configure(): no menu, no quick toolbars, no context menu; pasted content as text, no images, no nesting', () => {
        const config = Configuration.configure({});
        expect(config).toMatchObject({
            menubar: false,
            toolbar: Configuration.TOOLBAR,
            /* eslint-disable camelcase */
            toolbar_mode: 'wrap',
            contextmenu: false,
            quickbars_selection_toolbar: false,
            quickbars_insert_toolbar: false,
            quickbars_image_toolbar: false,
            valid_elements: Configuration.VALID_ELEMENTS,
            extended_valid_elements: '',
            invalid_elements: Configuration.INVALID_ELEMENTS,
            paste_as_text: true,
            lists_indent_on_tab: false,
            paste_data_images: false,
            paste_block_drop: true,
            block_formats: 'Paragraph=p',
            forced_root_block: 'p',
            elementpath: false,
            min_height: 260,
            /* eslint-enable camelcase */
        });
    });

    test('the content style keeps the instance\'s own and adds the look of formula objects', () => {
        const own = 'body { color: red; }';
        const style = Configuration.configure({content_style: own}).content_style; // eslint-disable-line camelcase
        expect(style.startsWith(own + '\n')).toBe(true);
        expect(style).toContain('.' + Common.formulaClass + ' {');
        expect(style).toContain('div.' + Common.formulaClass + ' { display: block;');
        expect(style).toContain('[data-mce-selected]');
        // Without an instance style the component's style stands alone (after an empty line).
        const alone = Configuration.configure({}).content_style; // eslint-disable-line camelcase
        expect(alone.startsWith('\n.' + Common.formulaClass)).toBe(true);
    });
});

describe('tiny_plugin: registered once per TinyMCE, handed to Moodle as [name, configuration]', () => {
    /**
     * Moodle's editor_tiny stand-ins and a TinyMCE whose plugin manager records registrations.
     *
     * @param {Object} [fail] Which promise rejects: {tinymce, setup, metadata}.
     * @returns {Object} {deps, tinyMCE, calls}.
     */
    function stage(fail = {}) {
        const calls = {setup: [], registered: [], options: []};
        const plugins = {};
        const tinyMCE = {
            PluginManager: {
                get: (name) => plugins[name],
                add: (name, fn) => {
                    plugins[name] = fn;
                    calls.registered.push(name);
                },
            },
        };
        const setupCommands = (editor) => calls.setup.push(editor);
        const reject = (what) => Promise.reject(new Error(what + ' failed'));
        const deps = {
            'editor_tiny/loader': {getTinyMCE: () => (fail.tinymce ? reject('TinyMCE') : Promise.resolve(tinyMCE))},
            'editor_tiny/utils': {
                getPluginMetadata: (component, name, url) => (fail.metadata ? reject('metadata')
                    : Promise.resolve({component, name, url})),
            },
            'editor_tiny/options': {getPluginOptionName: (plugin, option) => plugin + ':' + option},
            'local_stackmatheditor/tiny_commands': {
                getSetup: () => (fail.setup ? reject('strings') : Promise.resolve(setupCommands)),
            },
        };
        return {deps, tinyMCE, calls, plugins};
    }

    test('resolves to [plugin name, configuration module]; the plugin registers the options and the commands', async() => {
        const {deps, calls, plugins} = stage();
        const result = await loadAmd('tiny_plugin', deps).default;
        expect(result[0]).toBe(Common.pluginName);
        expect(result[0]).toBe('local_stackmatheditor/tiny_plugin');
        expect(typeof result[1].configure).toBe('function');
        expect(result[1].TOOLBAR).toBeDefined();
        expect(calls.registered).toEqual([Common.pluginName]);

        // TinyMCE calls the plugin for an editor: options registered, commands set up, metadata returned.
        const registered = [];
        const editor = {options: {register: (name, spec) => registered.push([name, spec])}};
        const metadata = plugins[Common.pluginName](editor);
        expect(metadata).toEqual({component: 'local_stackmatheditor', name: Common.pluginName, url: ''});
        expect(registered.map(([name]) => name)).toEqual([Common.pluginName + ':freetext', Common.pluginName + ':contract']);
        expect(registered[0][1]).toEqual({processor: 'boolean', 'default': false});
        expect(calls.setup).toEqual([editor]);
    });

    test('a TinyMCE that has the plugin already is not given it again', async() => {
        const {deps, calls, tinyMCE} = stage();
        tinyMCE.PluginManager.add(Common.pluginName, () => 'earlier');
        calls.registered.length = 0;
        const result = await loadAmd('tiny_plugin', deps).default;
        expect(result[0]).toBe(Common.pluginName);
        expect(calls.registered).toEqual([]);
        expect(tinyMCE.PluginManager.get(Common.pluginName)()).toBe('earlier');
    });

    test.each([['tinymce', 'TinyMCE failed'], ['setup', 'strings failed'], ['metadata', 'metadata failed']])(
        'when %s cannot be loaded the promise rejects - it never stays pending, nothing is registered',
        async(what, message) => {
            const {deps, calls} = stage({[what]: true});
            await expect(loadAmd('tiny_plugin', deps).default).rejects.toThrow(message);
            expect(calls.registered).toEqual([]);
        }
    );
});
