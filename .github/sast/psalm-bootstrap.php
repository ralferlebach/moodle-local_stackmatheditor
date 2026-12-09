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

// Moodle's own composer autoloader (vendor/autoload.php, read by the standard libraries above)
// registers itself in front of every loader that is already there. Moodle's vendor holds
// nikic/php-parser 5 (a PHPUnit dependency); Psalm 5 is built on php-parser 4 from this lock file.
// With Moodle's loader in front, Psalm got Moodle's PhpParser classes and crashed in CI
// ("Emulative::__construct(): Argument #1 must be of type ?PhpParser\PhpVersion, array given",
// dev CI run 48266155421). The tools' loader goes back in front, so every class the tools need comes
// from .github/sast/vendor; Moodle's classes are not in that vendor and still come from Moodle.
// psalm-loaders.php prints the order and the file each loader gives for the parser class.
local_stackmatheditor_sast_tools_first();

/**
 * Put the composer class loader of .github/sast/vendor in front of all other autoloaders.
 *
 * @return void
 */
function local_stackmatheditor_sast_tools_first(): void {
    $vendor = realpath(__DIR__ . '/vendor');
    if ($vendor === false || !is_file($vendor . '/composer/autoload_real.php')) {
        // Not a composer vendor: the tools are phars that carry their own, prefixed dependencies.
        return;
    }
    $loaders = \Composer\Autoload\ClassLoader::getRegisteredLoaders();
    if (!isset($loaders[$vendor])) {
        fwrite(STDERR, "psalm-bootstrap: no composer loader for $vendor\n");
        exit(2);
    }
    $loaders[$vendor]->unregister();
    $loaders[$vendor]->register(true);
}
