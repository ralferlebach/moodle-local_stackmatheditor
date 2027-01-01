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
 * Web service definitions for local_stackmatheditor.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

// The capabilities are information for whoever sets up a service; Moodle does not enforce it. Both
// functions check access themselves, which services_test.php compares with what is said here.
$functions = [
    'local_stackmatheditor_get_config' => [
        'classname'     => 'local_stackmatheditor\\external\\get_config',
        'methodname'    => 'execute',
        'description'   => 'Returns MathQuill toolbar config for given question IDs within a quiz.',
        'type'          => 'read',
        'ajax'          => true,
        'loginrequired' => true,
        'capabilities'  => 'mod/quiz:view',
    ],
    'local_stackmatheditor_get_subscripts' => [
        'classname'     => 'local_stackmatheditor\\external\\get_subscripts',
        'methodname'    => 'execute',
        'description'   => 'STACK index semantics (consolidatesubscripts, insertstars) of the questions a quiz '
            . 'or adaptive quiz attempt shows now, for fields swapped into the page later (#126).',
        'type'          => 'read',
        'ajax'          => true,
        'loginrequired' => true,
        // None that holds for every call: the usage belongs to a quiz (mod/quiz:view) or to an
        // adaptive quiz (mod/adaptivequiz:attempt or :viewreport). Named here, the two would read as
        // both required, and the second does not exist on a site without that module.
        'capabilities'  => '',
    ],
];
