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
 * The settings navigation link (lib.php, #132 AK03): each reason not to offer it, and where it
 * goes when it is offered.
 *
 * The callback is called directly with a module node of its own, so every early return is seen:
 * site switched off, no module context, no course module, a module without configuration page, a
 * user without the module's write capability, no module settings node. Offered, the link sits
 * before "Restore" when there is one and at the end otherwise, and carries the page it was opened
 * from - on the configuration page itself, that page's own return target, never nested.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @coversNothing
 */
final class navigation_132_test extends \advanced_testcase {
    /** @var \stdClass Course. */
    private \stdClass $course;

    /** @var \stdClass Course module of a quiz. */
    private \stdClass $cm;

    /**
     * A quiz, the editor on, the admin as user.
     *
     * @return void
     */
    protected function setUp(): void {
        global $CFG;
        parent::setUp();
        $this->resetAfterTest();
        require_once($CFG->dirroot . '/local/stackmatheditor/lib.php');
        $this->setAdminUser();
        $this->course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $this->course->id]);
        $this->cm = get_coursemodule_from_id('quiz', $quiz->cmid);
        set_config('enabled', 3, 'local_stackmatheditor');
    }

    /**
     * Settings navigation with a module node; the callback runs for the given page.
     *
     * @param \stdClass|null $cm Course module of the page, or none.
     * @param \context|null $context Context to pass, the module's by default.
     * @param array $children Keys and URLs of the module node's existing entries.
     * @param string|null $url Page URL.
     * @param bool $withnode Whether the navigation has a module settings node.
     * @return \navigation_node|null The module node after the callback, or null without node.
     */
    private function run_callback(
        ?\stdClass $cm,
        ?\context $context = null,
        array $children = [],
        ?string $url = null,
        bool $withnode = true
    ): ?\navigation_node {
        global $PAGE;
        $PAGE = new \moodle_page();
        $PAGE->set_url($url ?? '/mod/quiz/view.php?id=' . $this->cm->id);
        if ($cm) {
            $PAGE->set_cm($cm, $this->course);
        }
        $context = $context ?? \context_module::instance($this->cm->id);
        // Without a course module the page is the course's; the callback still gets $context.
        $PAGE->set_context($cm ? $context : \context_course::instance($this->course->id));
        $nav = new \settings_navigation($PAGE);
        $node = null;
        if ($withnode) {
            $node = $nav->add('Module', null, \navigation_node::TYPE_SETTING, null, 'modulesettings');
            foreach ($children as $key => $childurl) {
                $node->add($key, $childurl, \navigation_node::TYPE_SETTING, null, $key);
            }
        }
        local_stackmatheditor_extend_settings_navigation($nav, $context);
        return $node;
    }

    /**
     * The keys of a node's children, in order.
     *
     * @param \navigation_node $node Node.
     * @return string[] Keys.
     */
    private function keys(\navigation_node $node): array {
        return array_map('strval', $node->children->get_key_list());
    }

    /**
     * Offered: before "Restore", with the page it was opened from as return URL.
     *
     * @return void
     */
    public function test_link_before_restore(): void {
        $node = $this->run_callback($this->cm, null, [
            'edit' => new \moodle_url('/course/modedit.php', ['update' => $this->cm->id]),
            'plain' => null,
            'restore' => new \moodle_url('/backup/restorefile.php', ['contextid' => 5]),
        ]);
        $this->assertSame(['edit', 'plain', 'stackmatheditor_configure', 'restore'], $this->keys($node));
        $link = $node->get('stackmatheditor_configure');
        $this->assertSame((string) $this->cm->id, (string) $link->action->get_param('cmid'));
        $this->assertStringEndsWith('/mod/quiz/view.php?id=' . $this->cm->id, $link->action->get_param('returnurl'));
    }

    /**
     * Without a restore entry the link goes to the end.
     *
     * @return void
     */
    public function test_link_appended_without_restore(): void {
        $node = $this->run_callback($this->cm, null, ['edit' => new \moodle_url('/course/modedit.php')]);
        $this->assertSame(['edit', 'stackmatheditor_configure'], $this->keys($node));
    }

    /**
     * On the configuration page the link passes that page's own return target on, not itself.
     *
     * @return void
     */
    public function test_on_the_configuration_page_the_return_target_is_kept(): void {
        global $CFG;
        $back = '/mod/quiz/edit.php?cmid=' . $this->cm->id;
        $node = $this->run_callback(
            $this->cm,
            null,
            [],
            '/local/stackmatheditor/configure.php?cmid=' . $this->cm->id . '&returnurl=' . urlencode($back)
        );
        $this->assertSame(
            $CFG->wwwroot . $back,
            $node->get('stackmatheditor_configure')->action->get_param('returnurl')
        );
        // A foreign return target on that page is not passed on: the activity instead.
        $node = $this->run_callback(
            $this->cm,
            null,
            [],
            '/local/stackmatheditor/configure.php?cmid=' . $this->cm->id . '&returnurl=' . urlencode('https://evil.example/')
        );
        $this->assertStringEndsWith(
            '/mod/quiz/view.php?id=' . $this->cm->id,
            $node->get('stackmatheditor_configure')->action->get_param('returnurl')
        );
    }

    /**
     * Each reason for no link.
     *
     * @return void
     */
    public function test_no_link(): void {
        // Site switched off.
        set_config('enabled', 0, 'local_stackmatheditor');
        $this->assertSame([], $this->keys($this->run_callback($this->cm)));
        set_config('enabled', 1, 'local_stackmatheditor');

        // A course page, not a module.
        $this->assertSame([], $this->keys($this->run_callback(null, \context_course::instance($this->course->id))));
        // A module context without a course module on the page.
        $this->assertSame([], $this->keys($this->run_callback(null)));
        // A module without configuration page.
        $forum = $this->getDataGenerator()->create_module('forum', ['course' => $this->course->id]);
        $forumcm = get_coursemodule_from_id('forum', $forum->cmid);
        $this->assertSame([], $this->keys($this->run_callback($forumcm, \context_module::instance($forumcm->id))));
        // A student: no write capability.
        $student = $this->getDataGenerator()->create_user();
        $this->getDataGenerator()->enrol_user($student->id, $this->course->id, 'student');
        $this->setUser($student);
        $this->assertSame([], $this->keys($this->run_callback($this->cm)));
        // No module settings node: nothing to add to, and no error.
        $this->setAdminUser();
        $this->assertNull($this->run_callback($this->cm, null, [], null, false));
    }
}
