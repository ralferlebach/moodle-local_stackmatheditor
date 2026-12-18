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

namespace local_stackmatheditor;

/**
 * Tests for the page and context decisions of #50.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\context_resolver
 */
final class context_resolver_test extends \advanced_testcase {
    /**
     * The question preview gets the editor under the page type Moodle really gives it.
     *
     * @return void
     */
    public function test_the_preview_page_type_moodle_computes_is_supported(): void {
        global $SCRIPT;
        // Issue #111: Moodle derives the page type from the script path; the entries used before never
        // matched preview.php, so the preview had no editor although the README promised one.
        $previous = $SCRIPT;
        try {
            $SCRIPT = '/question/bank/previewquestion/preview.php';
            $page = new \moodle_page();
            $this->assertSame('question-bank-previewquestion-preview', $page->pagetype);
            $this->assertTrue(context_resolver::supports_page($page->pagetype));
            $this->assertContains($page->pagetype, context_resolver::PREVIEW_PAGE_TYPES);
        } finally {
            $SCRIPT = $previous;
        }
    }

    /**
     * The page types that worked before keep working.
     *
     * @return void
     */
    public function test_existing_contexts_are_kept(): void {
        foreach (
            [
            'mod-quiz-attempt',
            'mod-quiz-review',
            'question-preview',
            'question-bank-previewquestion',
            'mod-adaptivequiz-view',
            ] as $pagetype
        ) {
            $this->assertTrue(
                context_resolver::supports_page($pagetype),
                "$pagetype must keep working"
            );
        }
    }

    /**
     * The contexts the issue asks for are supported.
     *
     * @return void
     */
    public function test_new_contexts(): void {
        foreach (
            [
            'mod-capquiz-view',
            'mod-capquiz-attempt',
            'filter-embedquestion-showquestion',
            'mod-studentquiz-view',
            ] as $pagetype
        ) {
            $this->assertTrue(context_resolver::supports_page($pagetype), $pagetype);
        }
    }

    /**
     * An unrelated page does not load the editor.
     *
     * @return void
     */
    public function test_unrelated_pages(): void {
        foreach (['site-index', 'mod-forum-view', 'admin-search', 'mod-lesson-view'] as $pagetype) {
            $this->assertFalse(context_resolver::supports_page($pagetype), $pagetype);
        }
    }

    /**
     * The pages of mod_geogebra never load the editor (#102): the activity keeps its own applet, its
     * own form and its own way of storing an attempt, with the editor on or off for the site.
     *
     * @return void
     */
    public function test_geogebra_activity_pages(): void {
        $this->resetAfterTest();
        foreach (['mod-geogebra-view', 'mod-geogebra-attempt', 'mod-geogebra-report', 'mod-geogebra-index'] as $pagetype) {
            set_config('enabled', 1, 'local_stackmatheditor');
            $this->assertFalse(context_resolver::supports_page($pagetype), $pagetype);
            set_config('enabled', 3, 'local_stackmatheditor');
            $this->assertFalse(context_resolver::supports_page($pagetype), $pagetype);
        }
    }

    /**
     * An administrator can add a module without a code change.
     *
     * @return void
     */
    public function test_extra_page_types(): void {
        $this->resetAfterTest();

        $this->assertFalse(context_resolver::supports_page('mod-myactivity-attempt'));

        set_config(
            'extrapagetypes',
            "mod-myactivity-attempt\n mod-other-view ",
            'local_stackmatheditor'
        );

        $this->assertTrue(context_resolver::supports_page('mod-myactivity-attempt'));
        $this->assertTrue(context_resolver::supports_page('mod-other-view'));
        $this->assertFalse(context_resolver::supports_page('mod-third-view'));
    }

    /**
     * Nonsense in the setting is ignored rather than turned into a page type.
     *
     * @return void
     */
    public function test_extra_page_types_are_validated(): void {
        $this->resetAfterTest();

        set_config('extrapagetypes', "*\n<script>\n../etc/passwd", 'local_stackmatheditor');

        $this->assertSame([], context_resolver::get_extra_page_types());
        $this->assertFalse(context_resolver::supports_page('*'));
    }

    /**
     * Configuration stays with the modules whose context can be resolved.
     *
     * @return void
     */
    public function test_configuration_is_module_specific(): void {
        $this->assertTrue(context_resolver::can_resolve_question_context('quiz'));
        $this->assertTrue(context_resolver::can_resolve_question_context('adaptivequiz'));
        $this->assertFalse(context_resolver::can_resolve_question_context('capquiz'));
        $this->assertFalse(context_resolver::can_resolve_question_context(''));

        // Runtime and configuration are separate decisions: CAPQuiz gets the editor without a
        // configuration page of its own.
        $this->assertTrue(context_resolver::supports_page('mod-capquiz-view'));
        $this->assertFalse(context_resolver::has_configuration_ui('capquiz'));
    }
}
