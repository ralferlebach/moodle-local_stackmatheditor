<?php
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

namespace local_stackmatheditor\output;

/**
 * Options for the formatted editor of STACK free-text answers (#108).
 *
 * The formatted editor is Moodle's own TinyMCE, set up by the browser through
 * editor_tiny/editor::setupForTarget() on a projection of the answer (amd/src/freetext_tiny.js).
 * Its TinyMCE component is part of this plugin: the AMD module local_stackmatheditor/tiny_plugin,
 * passed as a plugin key with a slash, which Moodle's editor imports as an AMD module. There is no
 * Moodle plugin of the type tiny, and nothing here changes Moodle's editors or their defaults:
 * these options are used for this one editor instance only.
 *
 * The options are those editor_tiny\editor::use_editor() builds for a textarea, with two
 * differences: the plugin list is cut down to what the free-text format can hold - TinyMCE's
 * lists plugin and this plugin's formula objects - and nothing is offered that brings content
 * from elsewhere: no media, files, links, file picker, draft area or autosave of drafts.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class freetext_tiny {
    /** @var string Version of the Markdown contract (amd/src/markdown_codec.js). */
    public const CONTRACT = 'freetext-markdown-1';

    /** @var string Plugin key of the TinyMCE component: the id of its AMD module. */
    public const PLUGIN = 'local_stackmatheditor/tiny_plugin';

    /** @var string[] TinyMCE's own plugins the free-text editor loads. */
    public const TINYMCE_PLUGINS = ['lists'];

    /**
     * Why the formatted editor is not available for the current user here, or null when it is.
     *
     * @return string|null 'notiny' (TinyMCE missing or disabled on the site), 'preference' (the
     *     user's editor is another one, e.g. plain text).
     */
    public static function unavailable_reason(): ?string {
        global $CFG;

        if (!class_exists('\\editor_tiny\\editor') || !class_exists('\\editor_tiny\\manager')) {
            return 'notiny';
        }
        require_once($CFG->libdir . '/editorlib.php');

        if (!array_key_exists('tiny', editors_get_enabled())) {
            return 'notiny';
        }
        // The user's own choice of editor (Preferences > Editor preferences) is respected.
        return self::preferred_tiny() === null ? 'preference' : null;
    }

    /**
     * The editor the user gets for formatted text, when it is TinyMCE.
     *
     * @return \editor_tiny\editor|null
     */
    private static function preferred_tiny(): ?\editor_tiny\editor {
        $editor = editors_get_preferred_editor((int) FORMAT_HTML);
        return $editor instanceof \editor_tiny\editor ? $editor : null;
    }

    /**
     * The configuration of this plugin's TinyMCE component for one editor.
     *
     * @return array<string, mixed> Plugin configuration as editor_tiny\manager returns it for a plugin.
     */
    public static function plugin_configuration(): array {
        return [
            'buttons' => ['local_stackmatheditor/tiny_formula', 'local_stackmatheditor/tiny_formulablock'],
            'menuitems' => [],
            'config' => [
                // The component acts only in an editor that says so (amd/src/tiny_options.js).
                'freetext' => true,
                'contract' => self::CONTRACT,
            ],
        ];
    }

    /**
     * Options for editor_tiny/editor::setupForTarget(), or null when the formatted editor is not
     * available here.
     *
     * @param \context $context Context of the page.
     * @return array<string, mixed>|null Options.
     */
    public static function editor_options(\context $context): ?array {
        global $PAGE;

        if (self::unavailable_reason() !== null) {
            return null;
        }

        // TinyMCE's own plugins as Moodle's editor manager configures them for this context;
        // Moodle's tiny_* plugins are not used here.
        $manager = new \editor_tiny\manager();
        $all = $manager->get_plugin_configuration($context, [], [], self::preferred_tiny());
        $plugins = array_intersect_key($all, array_flip(self::TINYMCE_PLUGINS));
        $plugins[self::PLUGIN] = self::plugin_configuration();

        return [
            'css' => $PAGE->theme->editor_css_url()->out(false),
            'context' => $context->id,
            'filepicker' => new \stdClass(),
            'draftitemid' => 0,
            'currentLanguage' => current_language(),
            // No link off the site from inside a quiz answer.
            'branding' => false,
            // Nothing beyond what the format holds: the component's configure() sets valid_elements.
            'extended_valid_elements' => '',
            'language' => [
                'currentlang' => current_language(),
                'installed' => [],
                'available' => [],
            ],
            'placeholderSelectors' => [],
            'plugins' => $plugins,
        ];
    }
}
