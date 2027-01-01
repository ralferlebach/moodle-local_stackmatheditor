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

namespace local_stackmatheditor\tests;

/**
 * STACK's CAS for tests that start, answer or show a question (#179).
 *
 * The installation of a PHPUnit site stores the command of a Maxima image in the site's data directory,
 * and the first reset of that directory deletes the image. A test that does not set up the CAS then
 * starts a command that is not there. STACK writes into the pipe of that process: mostly before the process
 * has ended - the question has no CAS and nobody notices -, now and then after it, and the test
 * ends with "could not write to the CAS process" (run 52963439026, and the same test here).
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
trait real_cas {
    /**
     * Use the CAS that config.php names for tests (QTYPE_STACK_TEST_CONFIG_*), from the first call on.
     *
     * Where none is named, STACK gets a command that takes everything and answers nothing: no CAS, and
     * the same in every run. With SME_REQUIRE_CAS=1, as in CI, that is a failure.
     *
     * @return bool Whether there is a CAS.
     */
    protected function use_real_cas(): bool {
        global $CFG;
        require_once($CFG->dirroot . '/question/type/stack/tests/fixtures/test_maxima_configuration.php');
        require_once($CFG->dirroot . '/question/type/stack/stack/cas/connectorhelper.class.php');
        $configured = defined('QTYPE_STACK_TEST_CONFIG_PLATFORM') && QTYPE_STACK_TEST_CONFIG_PLATFORM !== 'none'
            && \qtype_stack_test_config::is_test_config_available();
        if ($configured) {
            \qtype_stack_test_config::setup_test_maxima_connection();
        } else if (getenv('SME_REQUIRE_CAS') === '1') {
            $this->fail('SME_REQUIRE_CAS=1, but no STACK CAS is configured for PHPUnit.');
        } else {
            set_config('platform', 'linux', 'qtype_stack');
            set_config('maximacommand', 'cat > /dev/null', 'qtype_stack');
        }
        set_config('casresultscache', 'db', 'qtype_stack');
        // STACK keeps the settings of the first CAS call for the whole process.
        \stack_utils::clear_config_cache();
        (new \ReflectionProperty('stack_connection_helper', 'config'))->setValue(null, null);
        return $configured;
    }
}
