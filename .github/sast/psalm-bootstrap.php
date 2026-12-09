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
 * Psalm autoloader for local_stackmatheditor (#121): Moodle core and STACK as type references.
 *
 * The same bootstrap PHPStan uses (micaherne/phpstan-moodle's CoreComponentBridge): Moodle's
 * component class loader, the standard libraries and the class aliases, without a database. Psalm
 * then resolves Moodle's classes and functions from the code that is really there - 4.5 and the
 * 5.x public layout alike - instead of from a hand-written imitation. MOODLE_DIR names the Moodle
 * root. CI-only; not part of the release archive (.github is export-ignore).
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// phpcs:disable moodle.Files.MoodleInternal.MoodleInternalGlobalState
require_once(__DIR__ . '/vendor/autoload.php');

$root = getenv('MOODLE_DIR');
if (!$root || !is_dir($root)) {
    fwrite(STDERR, "psalm-bootstrap: MOODLE_DIR does not name a Moodle root\n");
    exit(2);
}
\PhpstanMoodle\Moodle\CoreComponentBridge::loadCoreComponent($root);
\PhpstanMoodle\Moodle\CoreComponentBridge::registerClassloader();
\PhpstanMoodle\Moodle\CoreComponentBridge::loadStandardLibraries();
\PhpstanMoodle\Moodle\CoreComponentBridge::fixClassloader();
\PhpstanMoodle\Moodle\CoreComponentBridge::addMissingClassAliasDeclarations();
\PhpstanMoodle\Moodle\CoreComponentBridge::addCommonIncludes();
