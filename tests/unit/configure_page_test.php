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

use local_stackmatheditor\output\configure_page;

/**
 * Names on the configuration page are formatted for their context (#109).
 *
 * Quiz, adaptive quiz and question mode, each with a name that carries special characters,
 * markup and multi-language spans: the heading shows the text, resolves the language, and
 * contains no element that came from the name. The navigation gets the stored name, because core
 * formats it; the test proves that core does, and that the page does not format it a second time.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\output\configure_page
 */
final class configure_page_test extends \advanced_testcase {
    /** @var string A name with markup that must not become an element. */
    private const HOSTILE = 'R&D <script>alert(1)</script><img src=x onerror=alert(2)> "q" \'s <b>bold</b>';

    /** @var string A name in two languages. */
    private const MULTILANG = '<span lang="en" class="multilang">Quiz EN</span>'
        . '<span lang="de" class="multilang">Quiz DE</span>';

    /**
     * Assert that no element from the name survived.
     *
     * @param string $html Output.
     * @return void
     */
    private function assert_inert(string $html): void {
        $this->assertStringNotContainsString('<script', $html);
        $this->assertStringNotContainsString('<img', $html);
        $this->assertStringNotContainsString('<b>', $html);
        $this->assertDoesNotMatchRegularExpression('/<[a-z]/i', $html, 'no element at all comes from the name');
    }

    /**
     * All three modes: the text is there, escaped, and nothing in it is active.
     *
     * @return void
     */
    public function test_three_modes_escape_the_name(): void {
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);
        $context = \context_module::instance($quiz->cmid);

        // Site default (formatstringstriptags on): markup is removed, the text stays.
        foreach (['quiz', 'adaptivequiz', 'question'] as $mode) {
            $heading = configure_page::heading($mode, self::HOSTILE, $context);
            $this->assert_inert($heading);
            $this->assertStringContainsString('R&amp;D', $heading, $mode);
            $this->assertStringContainsString('alert(1)', $heading, $mode);
            $this->assertStringContainsString('bold', $heading, $mode);
        }
        // Stripping switched off by the administrator: format_string() keeps the markup the site
        // allows and cleans it as core does (clean_text), so formatting of the name is what the
        // site chose - but nothing active survives: no script, no event handler.
        // A different string: format_string() caches what it has formatted.
        set_config('formatstringstriptags', 0);
        foreach (['quiz', 'adaptivequiz', 'question'] as $mode) {
            $heading = configure_page::heading($mode, self::HOSTILE . ' 2', $context);
            $this->assertStringNotContainsString('<script', $heading, $mode);
            $this->assertStringNotContainsString('alert(1)', $heading, $mode);
            $this->assertStringNotContainsStringIgnoringCase('onerror', $heading, $mode);
            $this->assertStringContainsString('R&amp;D', $heading, $mode);
            $this->assertStringContainsString('<b>bold</b>', $heading, $mode);
        }

        $this->assertStringStartsWith(
            'MathQuill default settings for quiz: ',
            configure_page::heading('quiz', 'x', $context)
        );
        $this->assertStringStartsWith(
            'MathQuill default settings for adaptive quiz: ',
            configure_page::heading('adaptivequiz', 'x', $context)
        );
        $this->assertStringStartsWith('MathQuill toolbar for: ', configure_page::heading('question', 'x', $context));
    }

    /**
     * Multi-language names show the current language; filters run with the given context.
     *
     * @return void
     */
    public function test_multilang_is_resolved_in_the_names_context(): void {
        $this->resetAfterTest();
        filter_set_global_state('multilang', TEXTFILTER_ON);
        filter_set_applies_to_strings('multilang', true);
        \filter_manager::reset_caches();

        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id]);
        $context = \context_module::instance($quiz->cmid);
        $heading = configure_page::heading('quiz', self::MULTILANG, $context);

        $this->assertStringContainsString('Quiz EN', $heading);
        $this->assertStringNotContainsString('Quiz DE', $heading);
        $this->assertStringNotContainsString('<span', $heading);

        // Switched off in this context only: the context is the one the name was formatted for.
        filter_set_local_state('multilang', $context->id, TEXTFILTER_OFF);
        \filter_manager::reset_caches();
        // Another string than above: format_string() caches what it has formatted.
        $other = \context_course::instance($course->id);
        $again = self::MULTILANG . ' 2';
        $this->assertStringNotContainsString('Quiz DE', configure_page::heading('quiz', $again, $other));
        $this->assertStringContainsString('Quiz DE', configure_page::heading('quiz', $again, $context));
    }

    /**
     * Question mode formats the name in the question's own bank context.
     *
     * @return void
     */
    public function test_question_name_uses_its_category_context(): void {
        global $CFG, $DB;

        $this->resetAfterTest();
        $this->setAdminUser();
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        if (!function_exists('quiz_add_quiz_question')) {
            $this->markTestSkipped('this Moodle version adds questions to a quiz differently');
        }

        $generator = $this->getDataGenerator();
        $course = $generator->create_course();
        $quiz = $generator->create_module('quiz', ['course' => $course->id]);
        $questions = $generator->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($course->id)->id]);
        $question = $questions->create_question('stack', 'test3', ['category' => $category->id, 'name' => self::HOSTILE]);
        quiz_add_quiz_question($question->id, $quiz, 0, 1);

        $record = quiz_helper::require_configurable_question((int) $quiz->id, 0, (int) $question->id);
        $expected = (int) $DB->get_field_sql(
            'SELECT qc.contextid
               FROM {question_versions} qv
               JOIN {question_bank_entries} qbe ON qbe.id = qv.questionbankentryid
               JOIN {question_categories} qc ON qc.id = qbe.questioncategoryid
              WHERE qv.questionid = :id',
            ['id' => $question->id]
        );
        $this->assertSame($expected, (int) $record->contextid);

        $modulecontext = \context_module::instance($quiz->cmid);
        $this->assertSame($expected, configure_page::question_context($record, $modulecontext)->id);
        $this->assert_inert(configure_page::heading(
            'question',
            $record->name,
            configure_page::question_context($record, $modulecontext)
        ));

        // A record without a context falls back to the page's.
        $this->assertSame(
            $modulecontext->id,
            configure_page::question_context((object) ['contextid' => 0], $modulecontext)->id
        );
    }

    /**
     * The navigation formats what it is given, once: the page hands it the stored name.
     *
     * @return void
     */
    public function test_navigation_formats_the_stored_name_once(): void {
        global $CFG;

        $this->resetAfterTest();
        $node = new \navigation_node(['text' => self::HOSTILE]);
        $content = $node->get_content();
        $this->assert_inert($content);
        $this->assertStringContainsString('R&amp;D', $content);

        $page = new \moodle_page();
        $page->set_context(\context_system::instance());
        $page->set_heading('A & <b>B</b>');
        $this->assertSame('A &amp; B', $page->heading);

        // The configuration page passes the stored name to the navigation and the heading API, and
        // formats it itself only where it builds the heading text.
        $source = file_get_contents($CFG->dirroot . '/local/stackmatheditor/classes/configure_controller.php');
        $this->assertStringNotContainsString("format_string(\$activity->name", $source);
        $this->assertSame(3, preg_match_all('/\$PAGE->navbar->add\(\s*\$activity->name,/', $source));
        $this->assertDoesNotMatchRegularExpression(
            "/get_string\\(\\s*'configure_(quiz_|adaptivequiz_)?heading'/",
            $source,
            'headings are built by configure_page::heading() only'
        );
        $this->assertSame(2, substr_count($source, 'configure_page::heading('));
    }

    /**
     * An unknown mode is a programming error, not an empty heading.
     *
     * @return void
     */
    public function test_unknown_mode(): void {
        $this->expectException(\coding_exception::class);
        configure_page::heading('other', 'x', \context_system::instance());
    }
}
