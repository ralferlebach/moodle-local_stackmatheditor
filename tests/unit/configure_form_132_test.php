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
 * The configuration form's notes on missing CAS packages and on the adaptive quiz (#132 AK03).
 *
 * A group whose packages the question does not load is listed with each missing package and the
 * instruction to add it - escaped, as the package names come from the question; a package that is
 * there, or one without an instruction, is not listed; an unknown status says so. The adaptive
 * quiz's checkbox has its own label.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\form\configure_form
 */
final class configure_form_132_test extends \advanced_testcase {
    /**
     * Render the form.
     *
     * @param string $mode quiz or question.
     * @param string $modname quiz or adaptivequiz.
     * @param array $dependencies Group status as dependency_resolver gives it.
     * @return string HTML.
     */
    private function render(string $mode, string $modname, array $dependencies = []): string {
        $course = $this->getDataGenerator()->create_course();
        $quiz = $this->getDataGenerator()->create_module('quiz', ['course' => $course->id, 'name' => 'Q']);
        $form = new configure_form('/local/stackmatheditor/configure.php', [
            'mode' => $mode,
            'modname' => $modname,
            'questionrecord' => $mode === 'question' ? (object) ['id' => 1, 'name' => 'S', 'version' => 1] : null,
            'activity' => $quiz,
            'grouplabels' => definitions::get_group_labels_with_examples(),
            'previewhtml' => '',
            'returnurl' => '',
            'instancemode' => 2,
            'dependencies' => $dependencies,
            'stacksemantics' => ['inputs' => [], 'editurl' => null],
        ]);
        ob_start();
        $form->display();
        return ob_get_clean();
    }

    /**
     * Missing packages are named with their instruction; loaded ones and empty instructions not.
     *
     * @return void
     */
    public function test_missing_packages(): void {
        $this->resetAfterTest();
        $html = $this->render('question', 'quiz', [
            'vector_differential' => ['available' => false, 'unknown' => false, 'requirements' => [
                ['package' => 'vect<b>', 'instruction' => 'load("vect")', 'satisfied' => false],
                ['package' => 'there', 'instruction' => 'load("there")', 'satisfied' => true],
                ['package' => 'silent', 'instruction' => '', 'satisfied' => false],
            ]],
            'basic_operators' => ['available' => true, 'unknown' => false, 'requirements' => []],
            'logic' => ['available' => false, 'unknown' => true, 'requirements' => []],
        ]);
        $this->assertStringContainsString('vect&lt;b&gt;', $html);
        $this->assertStringNotContainsString('vect<b>', $html);
        $this->assertStringContainsString('load(&quot;vect&quot;)', $html);
        $this->assertStringNotContainsString('load(&quot;there&quot;)', $html);
        $this->assertStringNotContainsString('silent', $html);
        $this->assertStringContainsString(get_string('dependency_unknown', 'local_stackmatheditor'), $html);
    }

    /**
     * The checkbox label names the activity: the adaptive quiz's, the quiz's, the question's.
     *
     * @return void
     */
    public function test_checkbox_labels(): void {
        global $CFG;
        $this->resetAfterTest();
        // The help of the adaptive quiz comes from the module, which a site need not have.
        if (file_exists($CFG->dirroot . '/mod/adaptivequiz/version.php')) {
            $this->assertStringContainsString(
                get_string('configure_enabled_checkboxlabel_adaptivequiz', 'local_stackmatheditor'),
                $this->render('quiz', 'adaptivequiz')
            );
        }
        $this->assertStringContainsString(
            get_string('configure_enabled_checkboxlabel_quiz', 'local_stackmatheditor'),
            $this->render('quiz', 'quiz')
        );
        $this->assertStringContainsString(
            get_string('configure_enabled_checkboxlabel_question', 'local_stackmatheditor'),
            $this->render('question', 'quiz')
        );
    }
}
