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

/**
 * Coverage scope for local_stackmatheditor.
 *
 * Every executable runtime file of the plugin (#132 AK01): the classes, the entry points
 * (configure.php, settings.php, lib.php, the CLI scripts), the upgrade steps and backup/restore.
 * A file no test runs counts with nothing covered. Left out, each for its own reason:
 * version.php, db/access.php, db/events.php, db/hooks.php and db/services.php are declarations
 * (one array or a few constants, no branch); lang/ holds strings; tests/, tools/ and .github/
 * are development code; thirdparty/ is the vendored MathQuill build (its own changes are
 * inventoried in docs/TEST-ARCHITECTURE.md). The inventory is checked by
 * tests/security/coverage_scope_test.sh against the files on disk.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

// Deliberately the global class name: on Moodle 4.5 that IS the class, and on 5.x it is a
// maintained alias for \core\test\phpunit\coverage_info. The namespaced name does not exist on
// 4.5, so using it breaks PHPUnit initialisation on a supported version.

/**
 * Coverage scope definition for local_stackmatheditor.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
return new class extends \phpunit_coverage_info {
    /** @var array Directories whose files are included in coverage. */
    protected $includelistfolders = [
        'backup',
        'classes',
        'cli',
        'input/flick/classes',
        'input/softkeyboard/classes',
    ];

    /** @var array Individual files included in coverage. */
    protected $includelistfiles = [
        'configure.php',
        'db/upgrade.php',
        'lib.php',
        'settings.php',
    ];
};
