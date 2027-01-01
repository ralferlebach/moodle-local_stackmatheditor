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

use local_stackmatheditor\form\configure_form;

/**
 * The configuration page as a whole (#132 AK03): access, modes, what it shows, what it stores.
 *
 * configure.php only reads the request; configure_controller::handle() is the page. These tests
 * call it as the page would be called - logged in or not, with or without the module's
 * capability, for a quiz, an adaptive quiz or one question - and look at the page it prints, the
 * records it stores and where it redirects (PHPUnit turns Moodle's redirect into an exception).
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\configure_controller
 */
final class configure_controller_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var \stdClass Quiz. */
    private \stdClass $quiz;

    /** @var int Course module of the quiz. */
    private int $cmid;

    /** @var array Name => [question id, qbeid]. */
    private array $questions = [];

    /** @var \stdClass Editing teacher. */
    private \stdClass $teacher;

    /**
     * A course with a quiz holding a STACK question, a question of another course, a teacher.
     *
     * @return void
     */
    protected function setUp(): void {
        global $CFG;
        parent::setUp();
        $this->resetAfterTest();
        $this->use_real_cas();
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');

        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $questions = $generator->get_plugin_generator('core_question');
        $this->course = $generator->create_course(['fullname' => 'Algebra & Co']);
        $other = $generator->create_course();
        $this->quiz = $generator->create_module('quiz', ['course' => $this->course->id, 'name' => 'Quiz & one']);
        $this->cmid = (int) $this->quiz->cmid;
        $foreignquiz = $generator->create_module('quiz', ['course' => $other->id]);

        $own = $questions->create_question_category(['contextid' => \context_course::instance($this->course->id)->id]);
        $far = $questions->create_question_category(['contextid' => \context_course::instance($other->id)->id]);
        foreach (['own' => [$own, $this->quiz], 'foreign' => [$far, $foreignquiz]] as $name => [$category, $quiz]) {
            $question = $questions->create_question('stack', 'test3', ['category' => $category->id, 'name' => "Q $name"]);
            quiz_add_quiz_question($question->id, $quiz, 0, 1);
            $this->questions[$name] = [(int) $question->id, (int) config_manager::resolve_qbeid((int) $question->id)];
        }

        $this->teacher = $generator->create_user();
        $generator->enrol_user($this->teacher->id, $this->course->id, 'editingteacher');
        $this->setUser($this->teacher);
    }

    /**
     * Serve the page and return what it printed.
     *
     * @param int $cmid Course module.
     * @param int $questionid Question id.
     * @param int $qbeid Question bank entry.
     * @param string $returnurl Return URL.
     * @return string HTML.
     */
    private function page(int $cmid, int $questionid = 0, int $qbeid = 0, string $returnurl = ''): string {
        global $PAGE;
        // A fresh page per request, as in a real request.
        $PAGE = new \moodle_page();
        ob_start();
        try {
            configure_controller::handle($cmid, $questionid, $qbeid, $returnurl);
        } finally {
            $html = ob_get_clean();
        }
        return $html;
    }

    /**
     * Submit the form (Moodle's own mock) and serve the page; the redirect after saving ends it.
     *
     * @param array $data Submitted values.
     * @param int $qbeid Question bank entry (question mode) or 0.
     * @param string $returnurl Return URL.
     * @return string The redirect's message.
     */
    private function submit(array $data, int $qbeid = 0, string $returnurl = ''): string {
        configure_form::mock_submit($data);
        try {
            $this->page($this->cmid, 0, $qbeid, $returnurl);
        } catch (\moodle_exception $e) {
            $this->assertStringContainsString('Unsupported redirect detected', $e->getMessage());
            return $e->getMessage();
        } finally {
            $_POST = [];
        }
        $this->fail('a saved or cancelled form redirects');
    }

    /**
     * Not logged in: the login gate, before anything about questions is looked at.
     *
     * @return void
     */
    public function test_requires_login(): void {
        $this->setUser(0);
        // Moodle sends an anonymous request to the login page (PHPUnit: the redirect exception).
        $this->expectException(\moodle_exception::class);
        $this->expectExceptionMessage('Unsupported redirect detected');
        $this->page($this->cmid, 0, $this->questions['foreign'][1]);
    }

    /**
     * The page of an activity is the same whatever question the request names as well (#169).
     *
     * An adaptive quiz has no page for one question: an own, a foreign and a missing reference, by
     * question id, by bank entry and both, change neither what is shown nor what is looked up.
     *
     * @return void
     */
    public function test_an_activity_page_ignores_question_references(): void {
        global $CFG, $DB;
        if (!file_exists($CFG->dirroot . '/mod/adaptivequiz/version.php')) {
            if (getenv('SME_REQUIRE_ADAPTIVEQUIZ') === '1') {
                $this->fail('SME_REQUIRE_ADAPTIVEQUIZ=1, but mod_adaptivequiz is not installed');
            }
            $this->markTestSkipped('mod_adaptivequiz is not installed on this site');
        }
        $category = $DB->get_field('question_bank_entries', 'questioncategoryid', ['id' => $this->questions['own'][1]]);
        $adaptive = $this->getDataGenerator()->create_module(
            'adaptivequiz',
            ['course' => $this->course->id, 'questionpool' => [(int) $category]]
        );
        $cmid = (int) $adaptive->cmid;
        // The two questions differ in what a page about them would say.
        $DB->set_field('qtype_stack_options', 'questionvariables', 'load("vect");', [
            'questionid' => $this->questions['foreign'][0],
        ]);
        // What differs between two requests for the same page: generated ids and the session key.
        $clean = fn(string $html): string => preg_replace(
            ['/\bmform\d+_\w+/', '/\byui_\w+/', '/_[A-Za-z0-9]{15}\b/', '/[0-9a-f]{20,}/'],
            'x',
            $html
        );
        $plain = $clean($this->page($cmid));
        $this->assertStringContainsString('mform', $plain);
        $missing = 99999999;
        $references = [0, $missing, -1];
        foreach ($this->questions as $name => [$questionid, $qbeid]) {
            $byid[$name] = $questionid;
            $byentry[$name] = $qbeid;
        }
        foreach (array_merge($references, array_values($byid)) as $questionid) {
            foreach (array_merge($references, array_values($byentry)) as $qbeid) {
                $this->assertSame($plain, $clean($this->page($cmid, $questionid, $qbeid)), "{$questionid}/{$qbeid}");
            }
        }
        $this->assertDebuggingNotCalled();

        // Saving with a reference in the request saves the activity's settings, and only those.
        configure_form::mock_submit(['enabled' => 1, 'submitbutton' => 'Save changes']);
        try {
            $this->page($cmid, $byid['foreign'], $byentry['foreign']);
            $this->fail('a saved form redirects');
        } catch (\moodle_exception $e) {
            $this->assertStringContainsString('Unsupported redirect detected', $e->getMessage());
        } finally {
            $_POST = [];
        }
        $this->assertNotNull(config_manager::get_own_config($cmid));
        $this->assertNull(config_manager::get_own_config($cmid, $byentry['foreign']));
        $this->assertNull(config_manager::get_own_config($cmid, $byentry['own']));
    }

    /**
     * A student of the course lacks the module's write capability.
     *
     * @return void
     */
    public function test_requires_the_module_capability(): void {
        $student = $this->getDataGenerator()->create_user();
        $this->getDataGenerator()->enrol_user($student->id, $this->course->id, 'student');
        $this->setUser($student);
        $this->expectException(\required_capability_exception::class);
        $this->page($this->cmid);
    }

    /**
     * Only quizzes and adaptive quizzes have this page.
     *
     * @return void
     */
    public function test_refuses_other_modules(): void {
        $forum = $this->getDataGenerator()->create_module('forum', ['course' => $this->course->id]);
        $this->expectException(\moodle_exception::class);
        $this->expectExceptionMessage(get_string('invalidcoursemodule', 'error'));
        $this->page((int) $forum->cmid);
    }

    /**
     * A question of another course is refused although the teacher manages this quiz (#84).
     *
     * @return void
     */
    public function test_refuses_a_question_outside_the_quiz(): void {
        $this->expectException(\moodle_exception::class);
        $this->page($this->cmid, 0, $this->questions['foreign'][1]);
    }

    /**
     * Quiz mode: the page shows the quiz-level form, the quiz name formatted once.
     *
     * @return void
     */
    public function test_quiz_mode_shows_the_quiz_form(): void {
        global $PAGE;
        // Mode 2: the activation is the author's choice, so the form has its checkbox.
        set_config('enabled', 2, 'local_stackmatheditor');
        $html = $this->page($this->cmid);
        // Formatted once for its context: one escape, never two (#109).
        $this->assertStringContainsString('Quiz &amp; one', $html);
        $this->assertStringNotContainsString('Quiz &amp;amp; one', $html);
        $this->assertStringContainsString('name="enabled"', $html);
        $this->assertStringContainsString('name="groups[]"', $html);
        $this->assertStringContainsString('name="freetexteditor"', $html);
        $this->assertStringNotContainsString(get_string('questionpreview', 'local_stackmatheditor'), $html);
        $this->assertStringEndsWith('/local/stackmatheditor/configure.php', $PAGE->url->out_omit_querystring());
        $this->assertSame((string) $this->cmid, (string) $PAGE->url->get_param('cmid'));
        $this->assertNull($PAGE->url->get_param('qbeid'));
        $this->assertStringStartsWith(get_string('configure_quiz', 'local_stackmatheditor'), $PAGE->title);
    }

    /**
     * Question mode, by entry or by question id: the question's preview and its name; the page
     * URL names the entry, the return URL travels with it.
     *
     * @return void
     */
    public function test_question_mode_shows_the_question_and_its_preview(): void {
        global $PAGE;
        [$id, $qbeid] = $this->questions['own'];
        $html = $this->page($this->cmid, 0, $qbeid, '/mod/quiz/edit.php?cmid=' . $this->cmid);
        $this->assertStringContainsString(get_string('questionpreview', 'local_stackmatheditor'), $html);
        $this->assertStringContainsString('Q own', $html);
        $this->assertSame((string) $qbeid, (string) $PAGE->url->get_param('qbeid'));
        $this->assertStringEndsWith('/mod/quiz/edit.php?cmid=' . $this->cmid, $PAGE->url->get_param('returnurl'));
        $this->assertStringStartsWith(get_string('configure', 'local_stackmatheditor'), $PAGE->title);

        $byid = $this->page($this->cmid, $id);
        $this->assertStringContainsString('Q own', $byid);
        $this->assertSame((string) $qbeid, (string) $PAGE->url->get_param('qbeid'));
    }

    /**
     * The activation checkbox starts as the instance mode and the stored levels say.
     *
     * @return void
     */
    public function test_initial_activation_follows_the_instance_mode_and_the_levels(): void {
        [, $qbeid] = $this->questions['own'];
        $checked = function (string $html): bool {
            $this->assertMatchesRegularExpression('/<input[^>]*name="enabled"[^>]*>/', $html);
            preg_match(
                '/<input[^>]*type="checkbox"[^>]*name="enabled"[^>]*>|<input[^>]*name="enabled"[^>]*type="checkbox"[^>]*>/',
                $html,
                $m
            );
            return strpos($m[0], 'checked') !== false;
        };
        // Mode 2: off unless a level switches it on; a question inherits the quiz's choice.
        set_config('enabled', 2, 'local_stackmatheditor');
        $this->assertFalse($checked($this->page($this->cmid)));
        $this->assertFalse($checked($this->page($this->cmid, 0, $qbeid)));
        config_manager::save_quiz_default($this->cmid, ['_enabled' => true]);
        $this->assertTrue($checked($this->page($this->cmid)));
        $this->assertTrue($checked($this->page($this->cmid, 0, $qbeid)));
        // Mode 3: on unless switched off.
        set_config('enabled', 3, 'local_stackmatheditor');
        config_manager::save_quiz_default($this->cmid, ['_enabled' => false]);
        $this->assertFalse($checked($this->page($this->cmid)));
        $this->assertFalse($checked($this->page($this->cmid, 0, $qbeid)));
        config_manager::save_config($this->cmid, $qbeid, ['_enabled' => true]);
        $this->assertTrue($checked($this->page($this->cmid, 0, $qbeid)));
        // Modes 0 and 1 lock the switch; the page says so.
        set_config('enabled', 0, 'local_stackmatheditor');
        $this->assertStringContainsString(
            get_string('configure_enabled_locked_off', 'local_stackmatheditor'),
            $this->page($this->cmid)
        );
        set_config('enabled', 1, 'local_stackmatheditor');
        $this->assertStringContainsString(
            get_string('configure_enabled_locked_on', 'local_stackmatheditor'),
            $this->page($this->cmid)
        );
    }

    /**
     * Saving the quiz form stores the quiz default and redirects with a message; the activation
     * is stored only where it differs from what is inherited.
     *
     * @return void
     */
    public function test_saving_the_quiz_form_stores_the_quiz_default(): void {
        set_config('enabled', 2, 'local_stackmatheditor');
        $this->submit(['enabled' => 1, 'groups' => ['basic_operators', 'trigonometry'],
            'inputmethod_none' => 0, 'inputmethod_softkeyboard' => 1, 'variablesfirst' => 't, φ', 'variablessecond' => 'Kosten',
            'maxdimension' => '4', 'freetexteditor' => definitions::FREETEXT_EDITOR_TEXT]);
        $own = config_manager::get_own_config($this->cmid);
        $this->assertTrue($own['_enabled']);
        $this->assertTrue($own['basic_operators']);
        $this->assertTrue($own['trigonometry']);
        $this->assertFalse($own['greek_lower']);
        $this->assertSame(4, (int) $own['_maxStructuredDimension']);
        $this->assertSame(definitions::FREETEXT_EDITOR_TEXT, $own['_freetextEditor']);
        // The site allows to work without the editor; this quiz does not: stored, as it differs.
        $this->assertSame(['softkeyboard'], $own['_inputMethods']);
        $this->assertSame(['first' => ['t', 'phi'], 'second' => ['Kosten']], $own['_variables']);
        $this->assertSame(definitions::IMPLICIT_STACK, $own['_variableMode']);

        // Switched off again: the quiz has its own value now, so it stays explicit; an empty size
        // and an empty free-text editor inherit.
        $this->submit(['enabled' => 0, 'groups' => ['basic_operators'], 'maxdimension' => '', 'freetexteditor' => '',
            'variablesfirst' => '', 'variablessecond' => '']);
        $own = config_manager::get_own_config($this->cmid);
        $this->assertFalse($own['_enabled']);
        $this->assertArrayNotHasKey('_maxStructuredDimension', $own);
        $this->assertArrayNotHasKey('_freetextEditor', $own);
        $this->assertFalse($own['trigonometry']);
        // The editor is off now, and the methods' boxes were not submitted: the stored choice stays.
        $this->assertSame(['softkeyboard'], $own['_inputMethods']);
        // The variables were submitted empty: the quiz follows the site again.
        $this->assertArrayNotHasKey('_variables', $own);
    }

    /**
     * A pre-filled activation that equals what the quiz inherits is not stored (no override by
     * saving unrelated settings).
     *
     * @return void
     */
    public function test_an_untouched_inherited_activation_is_not_stored(): void {
        set_config('enabled', 3, 'local_stackmatheditor');
        $this->submit(['enabled' => 1, 'groups' => ['basic_operators']]);
        $own = config_manager::get_own_config($this->cmid);
        $this->assertArrayNotHasKey('_enabled', $own);
        $this->assertTrue($own['basic_operators']);
    }

    /**
     * Saving the question form stores the question's own level, not the quiz default.
     *
     * @return void
     */
    public function test_saving_the_question_form_stores_the_question_level(): void {
        [, $qbeid] = $this->questions['own'];
        set_config('enabled', 3, 'local_stackmatheditor');
        $this->submit(['enabled' => 0, 'groups' => ['basic_operators']], $qbeid);
        $own = config_manager::get_own_config($this->cmid, $qbeid);
        $this->assertFalse($own['_enabled']);
        $this->assertTrue($own['basic_operators']);
        $this->assertNull(config_manager::get_own_config($this->cmid));
    }

    /**
     * Somebody else holds the lock of the scope (#178 AK04): the author reads that nothing was
     * saved and keeps the entries, no row of any level changes, and saving again works.
     *
     * Runs with the database lock factory, as config_scope_integrity_test does: a lock of this
     * process blocks this process.
     *
     * @dataProvider levels
     * @param bool $question Save a question's settings; otherwise those of the quiz.
     * @param bool $stored The level has settings of its own already.
     * @return void
     */
    public function test_a_conflict_while_saving_is_shown_and_changes_nothing(bool $question, bool $stored): void {
        global $CFG, $DB;
        $CFG->lock_factory = '\\core\\lock\\db_record_lock_factory';
        set_config('enabled', 3, 'local_stackmatheditor');
        set_config('locktimeout', 1, 'local_stackmatheditor');
        $qbeid = $question ? $this->questions['own'][1] : 0;
        // The other level has settings, which must survive in every case.
        $before = ['_enabled' => true, 'trigonometry' => true];
        if ($question || $stored) {
            config_manager::save_quiz_default($this->cmid, $before);
        }
        if (!$question || $stored) {
            config_manager::save_config($this->cmid, $this->questions['own'][1], $before);
        }
        $rows = $DB->get_records(config_manager::TABLE, null, 'id');
        $data = ['enabled' => 0, 'groups' => ['basic_operators'], 'maxdimension' => '4', 'variablesfirst' => 't, Kosten',
            'variablessecond' => ''];

        $lock = \core\lock\lock_config::get_lock_factory('local_stackmatheditor')
            ->get_lock(config_manager::scope_lock_key($this->cmid, $qbeid ?: null), 0);
        $this->assertNotFalse($lock);
        try {
            configure_form::mock_submit($data);
            $html = $this->page($this->cmid, 0, $qbeid);
        } finally {
            $_POST = [];
            $lock->release();
        }
        $this->assertSame(1, substr_count($html, get_string('config_busy', 'local_stackmatheditor')));
        $this->assertStringNotContainsString(get_string('config_saved', 'local_stackmatheditor'), $html);
        $this->assertSame([], \core\notification::fetch());
        // The form shows what was entered, not what is stored.
        $this->assertMatchesRegularExpression('/name="variablesfirst"[^>]*value="t, Kosten"/s', $html);
        $this->assertMatchesRegularExpression('/name="maxdimension"[^>]*value="4"/s', $html);
        $this->assertEquals($rows, $DB->get_records(config_manager::TABLE, null, 'id'));

        // The lock is free: the same entries are saved, the other level is left alone.
        $message = $this->submit($data, $qbeid);
        $this->assertStringContainsString('Unsupported redirect detected', $message);
        $own = config_manager::get_own_config($this->cmid, $qbeid);
        $this->assertFalse($own['_enabled']);
        $this->assertSame(4, (int) $own['_maxStructuredDimension']);
        $this->assertSame(['t', 'Kosten'], $own['_variables']['first']);
        $this->assertCount(2, $DB->get_records(config_manager::TABLE));
        $this->assertSame($before, config_manager::get_own_config($this->cmid, $question ? 0 : $this->questions['own'][1]));
    }

    /**
     * The two levels the page saves, with and without settings of their own.
     *
     * @return array<string, array{0: bool, 1: bool}>
     */
    public static function levels(): array {
        return [
            'quiz, first save' => [false, false],
            'quiz, changed settings' => [false, true],
            'question, first save' => [true, false],
            'question, changed settings' => [true, true],
        ];
    }

    /**
     * Any other failure of the writer is not taken for a conflict.
     *
     * @return void
     */
    public function test_other_failures_are_not_hidden(): void {
        $save = new \ReflectionMethod(configure_controller::class, 'save');
        $save->setAccessible(true);
        try {
            $save->invoke(null, $this->cmid, null, ['nosuchsetting' => 1]);
            $this->fail('an invalid configuration is refused');
        } catch (\moodle_exception $e) {
            $this->assertSame('error_invalidconfiguration', $e->errorcode);
        }
    }

    /**
     * A size the plugin cannot honour is refused by the form: nothing is stored, the page shows
     * the form again.
     *
     * @return void
     */
    public function test_an_invalid_size_is_not_stored(): void {
        configure_form::mock_submit(['enabled' => 1, 'groups' => ['basic_operators'], 'maxdimension' => '999']);
        $html = $this->page($this->cmid);
        $_POST = [];
        $this->assertStringContainsString('name="maxdimension"', $html);
        $this->assertNull(config_manager::get_own_config($this->cmid));
    }

    /**
     * Without any input method, or with a name that is none, nothing is stored; the form says at the
     * field what is wrong and keeps what was entered.
     *
     * @return void
     */
    public function test_methods_and_variables_are_checked(): void {
        set_config('enabled', 3, 'local_stackmatheditor');
        $boxes = [];
        foreach (input_methods::site_allowed() as $name) {
            $boxes['inputmethod_' . $name] = 0;
        }
        $many = implode(', ', array_map(static fn(int $i): string => 'v' . $i, range(1, 1 + variables::LISTS['first'])));
        $cases = [
            'no method' => [$boxes, get_string('error_noinputmethod', 'local_stackmatheditor')],
            'no name' => [
                ['variablesfirst' => 't, 2x<b>'],
                get_string('error_variablename', 'local_stackmatheditor', '2x&lt;b&gt;'),
            ],
            'too many' => [
                ['variablesfirst' => $many],
                get_string('error_variablecount', 'local_stackmatheditor', variables::LISTS['first']),
            ],
        ];
        foreach ($cases as $case => [$data, $message]) {
            configure_form::mock_submit($data + ['enabled' => 1, 'groups' => ['basic_operators'], 'variablesfirst' => 'Kosten']);
            $html = $this->page($this->cmid);
            $_POST = [];
            $this->assertStringContainsString($message, $html, $case);
            $entered = s($data['variablesfirst'] ?? 'Kosten');
            $this->assertMatchesRegularExpression('/name="variablesfirst"[^>]*value="' . preg_quote($entered, '/') . '"/s', $html);
            $this->assertNull(config_manager::get_own_config($this->cmid), $case);
        }
    }

    /**
     * A request without the fields of the size and the free-text editor - a level where the page does
     * not offer them - leaves what is stored there.
     *
     * @return void
     */
    public function test_fields_that_were_not_sent_keep_their_value(): void {
        config_manager::save_quiz_default($this->cmid, [
            '_maxStructuredDimension' => 5, '_freetextEditor' => definitions::FREETEXT_EDITOR_TEXT, 'trigonometry' => true,
        ]);
        $this->submit(['enabled' => 1, 'groups' => ['basic_operators']]);
        $own = config_manager::get_own_config($this->cmid);
        $this->assertSame(5, (int) $own['_maxStructuredDimension']);
        $this->assertSame(definitions::FREETEXT_EDITOR_TEXT, $own['_freetextEditor']);
        $this->assertFalse($own['trigonometry']);
    }

    /**
     * Cancel goes back to the calling page without storing anything.
     *
     * @return void
     */
    public function test_cancel_returns_without_storing(): void {
        $this->submit(
            ['cancel' => 'Back', 'enabled' => 1, 'groups' => ['basic_operators']],
            0,
            '/mod/quiz/edit.php?cmid=' . $this->cmid
        );
        $this->assertNull(config_manager::get_own_config($this->cmid));
    }

    /**
     * The adaptive quiz: quiz mode only - a question in the request does not switch the page to
     * question mode - with the adaptive quiz's own title.
     *
     * @return void
     */
    public function test_adaptive_quiz_is_quiz_mode_only(): void {
        global $CFG, $PAGE;
        if (!file_exists($CFG->dirroot . '/mod/adaptivequiz/version.php')) {
            if (getenv('SME_REQUIRE_ADAPTIVEQUIZ') === '1') {
                $this->fail('SME_REQUIRE_ADAPTIVEQUIZ=1, but mod_adaptivequiz is not installed');
            }
            $this->markTestSkipped('mod_adaptivequiz is not installed on this site');
        }
        $this->setAdminUser();
        $questions = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questions->create_question_category(
            ['contextid' => \context_course::instance($this->course->id)->id]
        );
        $adaptive = $this->getDataGenerator()->create_module(
            'adaptivequiz',
            ['course' => $this->course->id, 'questionpool' => [(int) $category->id], 'name' => 'Adaptive']
        );
        $this->setUser($this->teacher);
        $html = $this->page((int) $adaptive->cmid, 0, $this->questions['own'][1]);
        $this->assertStringContainsString('Adaptive', $html);
        $this->assertNull($PAGE->url->get_param('qbeid'));
        $this->assertStringStartsWith(get_string('configure_adaptivequiz', 'local_stackmatheditor'), $PAGE->title);
        $this->assertStringNotContainsString(get_string('questionpreview', 'local_stackmatheditor'), $html);
    }

    /**
     * Request configure.php itself, as the web server would run it, with these query parameters.
     *
     * @param array $get Query parameters.
     * @return string HTML.
     */
    private function entry(array $get): string {
        global $CFG, $PAGE;
        // A fresh page per request, as in a real request; the script reads $_GET through
        // required_param()/optional_param().
        $PAGE = new \moodle_page();
        $saved = $_GET;
        $_GET = $get;
        ob_start();
        try {
            include($CFG->dirroot . '/local/stackmatheditor/configure.php');
        } finally {
            $html = ob_get_clean();
            $_GET = $saved;
        }
        return $html;
    }

    /**
     * configure.php itself (re-audit 2026121800): the quiz page through the entry, its
     * parameters typed - a cmid with trailing text is read as its number.
     *
     * @return void
     */
    public function test_configure_php_serves_the_quiz_page(): void {
        global $PAGE;
        $html = $this->entry(['cmid' => $this->cmid . 'x']);
        $this->assertStringContainsString('name="groups[]"', $html);
        $this->assertSame((string) $this->cmid, (string) $PAGE->url->get_param('cmid'));
        $this->assertNull($PAGE->url->get_param('qbeid'));
        $this->assertStringStartsWith(get_string('configure_quiz', 'local_stackmatheditor'), $PAGE->title);
    }

    /**
     * configure.php itself: question mode by entry; a return URL of another site is dropped by
     * the entry's PARAM_LOCALURL, so the page goes back to the quiz instead.
     *
     * @return void
     */
    public function test_configure_php_question_mode_drops_a_foreign_returnurl(): void {
        global $PAGE;
        $qbeid = $this->questions['own'][1];
        $html = $this->entry(['cmid' => $this->cmid, 'qbeid' => $qbeid, 'returnurl' => 'https://attacker.example/steal']);
        $this->assertStringContainsString(get_string('questionpreview', 'local_stackmatheditor'), $html);
        $this->assertSame((string) $qbeid, (string) $PAGE->url->get_param('qbeid'));
        $this->assertStringNotContainsString('attacker.example', (string) $PAGE->url->get_param('returnurl'));
        $this->assertStringNotContainsString('attacker.example', $html);
        // The link to the question editor returns here with a path, as question.php requires
        // (#149: an absolute URL made it throw).
        $this->assertSame(1, preg_match('~href="([^"]*/question/bank/editquestion/question\\.php\\?[^"]*)"~', $html, $m));
        $link = new \moodle_url(html_entity_decode($m[1], ENT_QUOTES));
        $this->assertStringStartsWith('/local/stackmatheditor/configure.php?', (string) $link->get_param('returnurl'));
    }

    /**
     * configure.php itself: without a cmid nothing is served.
     *
     * @return void
     */
    public function test_configure_php_requires_the_cmid(): void {
        $this->expectException(\moodle_exception::class);
        $this->expectExceptionMessage(get_string('missingparam', 'error', 'cmid'));
        $this->entry([]);
    }

    /**
     * configure.php itself: a student is refused by the controller's capability check.
     *
     * @return void
     */
    public function test_configure_php_refuses_a_student(): void {
        $student = $this->getDataGenerator()->create_user();
        $this->getDataGenerator()->enrol_user($student->id, $this->course->id, 'student');
        $this->setUser($student);
        $this->expectException(\required_capability_exception::class);
        $this->entry(['cmid' => $this->cmid]);
    }

    /**
     * configure.php itself: a question of another course is refused although passed to the entry.
     *
     * @return void
     */
    public function test_configure_php_refuses_a_foreign_question(): void {
        $this->expectException(\moodle_exception::class);
        $this->entry(['cmid' => $this->cmid, 'qbeid' => $this->questions['foreign'][1]]);
    }

    /**
     * configure.php is the entry only: it reads the four parameters with their types and hands
     * them to the controller - the access checks cannot be bypassed by the script.
     *
     * @return void
     */
    public function test_configure_php_only_reads_the_request(): void {
        global $CFG;
        $code = '';
        foreach (token_get_all(file_get_contents($CFG->dirroot . '/local/stackmatheditor/configure.php')) as $token) {
            if (is_array($token) && in_array($token[0], [T_COMMENT, T_DOC_COMMENT, T_OPEN_TAG], true)) {
                continue;
            }
            $code .= is_array($token) ? ($token[0] === T_WHITESPACE ? ' ' : $token[1]) : $token;
        }
        $this->assertSame(
            "require_once(__DIR__ . '/../../config.php'); "
            . "\$cmid = required_param('cmid', PARAM_INT); "
            . "\$questionid = optional_param('questionid', 0, PARAM_INT); "
            . "\$qbeid = optional_param('qbeid', 0, PARAM_INT); "
            . "\$returnurl = optional_param('returnurl', '', PARAM_LOCALURL); "
            . "\\local_stackmatheditor\\configure_controller::handle(\$cmid, \$questionid, \$qbeid, \$returnurl);",
            trim(preg_replace('/\s+/', ' ', $code))
        );
    }
}
