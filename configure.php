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
 * STACK MathQuill toolbar configuration page.
 *
 * Handles quiz-level configuration for both mod_quiz and mod_adaptivequiz,
 * as well as question-level configuration for mod_quiz.
 *
 * Operating modes
 * ---------------
 * Quiz-mode    : neither qbeid nor questionid supplied (or both 0).
 *                Supported by both mod_quiz and mod_adaptivequiz.
 * Question-mode: at least one of qbeid / questionid is set.
 *                Supported by mod_quiz only; mod_adaptivequiz always uses quiz-mode.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// The login and capability checks are the first thing configure_controller::handle() does, with
// the course module this request names (#132: the page's code is in that class).
// phpcs:disable moodle.Files.RequireLogin.Missing
require_once(__DIR__ . '/../../config.php');

// The page itself is local_stackmatheditor\configure_controller (#132).
// Parameters.
$cmid       = required_param('cmid', PARAM_INT);
$questionid = optional_param('questionid', 0, PARAM_INT);
$qbeid      = optional_param('qbeid', 0, PARAM_INT);
$returnurl  = optional_param('returnurl', '', PARAM_LOCALURL);

\local_stackmatheditor\configure_controller::handle($cmid, $questionid, $qbeid, $returnurl);
