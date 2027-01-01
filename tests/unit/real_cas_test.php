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
 * Tests: every test that lets STACK work has a CAS that is there (#179).
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @coversNothing
 */
final class real_cas_test extends \advanced_testcase {
    use \local_stackmatheditor\tests\real_cas;

    /**
     * The command STACK starts is there, and STACK computes with it; without a configured CAS it is one that reads
     * everything and says nothing, so that STACK never writes to a process that has ended.
     *
     * @return void
     */
    public function test_the_command_is_there(): void {
        $this->resetAfterTest();
        $real = $this->use_real_cas();
        $settings = get_config('qtype_stack');
        if (!$real) {
            $this->assertSame(['linux', 'cat > /dev/null'], [$settings->platform, $settings->maximacommand]);
            return;
        }
        if ($settings->platform === 'linux-optimised') {
            $image = strtok($settings->maximacommandopt, ' ');
            $this->assertTrue(is_executable($image), $image);
            $this->assertStringNotContainsString($GLOBALS['CFG']->dataroot, $image, 'Moodle empties this directory');
        }
        $sum = \stack_ast_container::make_from_teacher_source('2+3', 'real cas');
        $session = new \stack_cas_session2([$sum], new \stack_options());
        $session->instantiate();
        $this->assertTrue($sum->is_correctly_evaluated(), $session->get_errors());
        $this->assertSame('5', $sum->get_value());
    }

    /**
     * A test class that starts attempts or serves a page with a question says which CAS it uses.
     *
     * @return void
     */
    public function test_no_test_relies_on_the_image_of_the_installation(): void {
        $without = [];
        foreach (glob(__DIR__ . '/*_test.php') as $file) {
            $code = file_get_contents($file);
            if (
                $file !== __FILE__
                && preg_match('/create_attempt\(|start_all_questions\(|start_question\(|configure_controller::handle\(/', $code)
                && !preg_match('/->use_real_cas\(\)|::setup_test_maxima_connection\(\)/', $code)
            ) {
                $without[] = basename($file);
            }
        }
        $this->assertSame([], $without);
    }
}
