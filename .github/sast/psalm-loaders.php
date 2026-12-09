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
 * Which autoloader serves the SAST tools after psalm-bootstrap.php (#121): prints every composer
 * loader in autoload order with its php-parser version and the file it gives for the parser class
 * Psalm crashed on, then which file PHP really loads. Exit 1 when that file is not the one of the
 * tools' vendor (the CI crash of run 48266155421), 0 otherwise.
 *
 *   MOODLE_DIR=<moodle root> php psalm-loaders.php
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit(1);
}
$class = 'PhpParser\\Lexer\\Emulative';
require(__DIR__ . '/psalm-bootstrap.php');
$tools = realpath(__DIR__ . '/vendor');
echo "SAST vendor: $tools\n";
$order = 0;
foreach (spl_autoload_functions() as $fn) {
    $order++;
    if (is_array($fn) && $fn[0] instanceof \Composer\Autoload\ClassLoader) {
        $dir = null;
        foreach (\Composer\Autoload\ClassLoader::getRegisteredLoaders() as $vendordir => $loader) {
            if ($loader === $fn[0]) {
                $dir = $vendordir;
            }
        }
        $installed = $dir ? @include($dir . '/composer/installed.php') : null;
        $version = $installed['versions']['nikic/php-parser']['pretty_version'] ?? '-';
        $file = $fn[0]->findFile($class);
        printf("%2d composer %s (php-parser %s): %s\n", $order, $dir, $version, $file ?: '-');
    } else {
        printf("%2d other loader\n", $order);
    }
}
if (!is_dir($tools . '/nikic/php-parser')) {
    echo "The tools' vendor has no php-parser: the tools are phars with their own, prefixed copy.\n";
    exit(0);
}
$file = (new \ReflectionClass($class))->getFileName();
echo "$class loaded from: $file\n";
exit(strpos((string) $file, $tools . '/') === 0 ? 0 : 1);
