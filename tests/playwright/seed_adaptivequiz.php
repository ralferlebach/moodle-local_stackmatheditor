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
 * CLI seed of the AdaptiveQuiz browser case (#111, disposable test sites only).
 *
 * Needs the course and users of seed.php. Creates - idempotently - a question category of the
 * course with one STACK question tagged for mod_adaptivequiz's starting level, and an adaptive
 * quiz "SME AdaptiveQuiz" that draws from that category. Prints SME_ADAPTIVE_CMID as a shell
 * "export" line; prints nothing and exits 0 where mod_adaptivequiz is not installed, so the spec
 * skips with that reason there. --json=FILE also writes {"SME_ADAPTIVE_CMID": id} to FILE (CI-03,
 * validated by seed-env.php; nothing of the output is sourced); without the module the file is
 * written as {}. The course comes from SME_COURSE_ID or --course=ID.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../../config.php');
require_once($CFG->libdir . '/testing/generator/lib.php');
require_once($CFG->dirroot . '/question/format/xml/format.php');
require_once($CFG->libdir . '/questionlib.php');

$seedjson = null;
$seedcourse = 0;
foreach (array_slice($argv ?? [], 1) as $seedarg) {
    if (strpos($seedarg, '--json=') === 0) {
        $seedjson = substr($seedarg, strlen('--json='));
    } else if (strpos($seedarg, '--course=') === 0) {
        $seedcourse = (int) substr($seedarg, strlen('--course='));
    }
}

/**
 * Hand over the adaptive quiz to the tests and stop: an export line for a shell, and the JSON file.
 *
 * @param array $exports Key => value.
 * @param string|null $file The --json file.
 * @return void
 */
function local_stackmatheditor_seed_adaptive_done(array $exports, ?string $file): void {
    foreach ($exports as $key => $value) {
        echo "export {$key}='{$value}'\n";
    }
    if ($file !== null) {
        file_put_contents($file . '.tmp', json_encode((object) $exports) . "\n");
        rename($file . '.tmp', $file);
    }
    exit(0);
}

if (core_plugin_manager::instance()->get_plugin_info('mod_adaptivequiz') === null) {
    fwrite(STDERR, "mod_adaptivequiz is not installed on this site - no AdaptiveQuiz case.\n");
    local_stackmatheditor_seed_adaptive_done([], $seedjson);
}
require_once($CFG->dirroot . '/mod/adaptivequiz/locallib.php');

/**
 * Import one question from a Moodle XML fixture into a category (as seed.php does).
 *
 * @param string $file Fixture file name in tests/fixtures.
 * @param stdClass $category Question category.
 * @param stdClass $course Course.
 * @param string $name Question name.
 * @return int Question id.
 */
function local_stackmatheditor_seed_adaptive_import(string $file, stdClass $category, stdClass $course, string $name): int {
    global $DB;
    $xml = file_get_contents(__DIR__ . '/../fixtures/' . $file);
    $xml = preg_replace('~<name>\s*<text>[^<]*</text>~', '<name><text>' . $name . '</text>', $xml, 1);
    $tmp = make_request_directory() . '/' . basename($file);
    file_put_contents($tmp, $xml);
    $format = new qformat_xml();
    $format->setCategory($category);
    $format->setContexts([context::instance_by_id($category->contextid)]);
    $format->setCourse($course);
    $format->setFilename($tmp);
    $format->setMatchgrades('nearest');
    $format->setStoponerror(true);
    ob_start();
    $ok = $format->importpreprocess() && $format->importprocess() && $format->importpostprocess();
    ob_end_clean();
    if (!$ok || empty($format->questionids)) {
        throw new moodle_exception('Import of ' . $file . ' failed.');
    }
    $questionid = (int) reset($format->questionids);
    if ($DB->get_field('qtype_stack_options', 'isbroken', ['questionid' => $questionid])) {
        throw new moodle_exception('STACK marked the imported question from ' . $file . ' as broken.');
    }
    return $questionid;
}

$CFG->noemailever = true;
$courseid = $seedcourse ?: (int) getenv('SME_COURSE_ID');
$course = $DB->get_record('course', ['id' => $courseid], '*', MUST_EXIST);
$context = context_course::instance($course->id);
$gen = new testing_data_generator();

// A student of its own: an adaptive attempt changes what the next visit shows.
$username = 'sme_adaptive_student';
$student = $DB->get_record('user', ['username' => $username]);
if (!$student) {
    $student = $gen->create_user(['username' => $username, 'password' => 'Test!2345',
        'firstname' => 'Adaptive', 'lastname' => 'Student', 'email' => $username . '@example.invalid']);
}
$gen->enrol_user($student->id, $course->id, 'student');
// Issue #126: a second student for the change of question, so the first one's attempt stays at
// its first question.
$switcher = $DB->get_record('user', ['username' => 'sme_adaptive_switch']);
if (!$switcher) {
    $switcher = $gen->create_user(['username' => 'sme_adaptive_switch', 'password' => 'Test!2345',
        'firstname' => 'Adaptive', 'lastname' => 'Switch', 'email' => 'sme_adaptive_switch@example.invalid']);
}
$gen->enrol_user($switcher->id, $course->id, 'student');

$name = 'SME AdaptiveQuiz';
$existing = $DB->get_record('adaptivequiz', ['course' => $course->id, 'name' => $name]);
if ($existing) {
    $cm = get_coursemodule_from_instance('adaptivequiz', $existing->id, $course->id, false, MUST_EXIST);
    local_stackmatheditor_seed_adaptive_done(['SME_ADAPTIVE_CMID' => (int) $cm->id], $seedjson);
}

// The question: one STACK question in a category of its own, tagged for the starting level.
// mod_adaptivequiz 2.6 (Moodle 5.x) draws from whole question banks ({adaptivequiz_qbank}): the
// category then lives in a question bank module of the course, which the quiz is linked to.
// Up to 2.5 the quiz names the category itself ("questionpool", {adaptivequiz_question}).
$itembank = $DB->get_manager()->table_exists('adaptivequiz_qbank');
$categoryname = 'SME AdaptiveQuiz pool';
$category = $DB->get_record('question_categories', ['name' => $categoryname]);
if (!$category) {
    $qgen = $gen->get_plugin_generator('core_question');
    if ($itembank) {
        $qbank = $gen->create_module('qbank', ['course' => $course->id, 'name' => 'SME AdaptiveQuiz bank']);
        $parent = question_get_default_category(context_module::instance($qbank->cmid)->id, true);
    } else {
        $parent = question_get_default_category($context->id, true);
    }
    $category = $qgen->create_question_category([
        'name' => $categoryname,
        'contextid' => $parent->contextid,
        'parent' => $parent->id,
    ]);
}
$questionid = local_stackmatheditor_seed_adaptive_import('stack_algebraic.xml', $category, $course, 'SME Adaptive Q1');
$startinglevel = 11;
core_tag_tag::set_item_tags(
    'core_question',
    'question',
    $questionid,
    context::instance_by_id($category->contextid),
    [ADAPTIVEQUIZ_QUESTION_TAG . $startinglevel]
);

// Issue #126: a second question with the opposite index rule (consolidatesubscripts on), tagged for the
// levels above the start only. A correct answer to the first question raises the level, the
// adaptive quiz draws this one, and the page is rebuilt for it: a real change of question within
// one usage. It cannot come first (no tag for the starting level).
$secondid = local_stackmatheditor_seed_adaptive_import(
    'stack_adaptive_subscripts_126.xml',
    $category,
    $course,
    'SME Adaptive Q2'
);
$secondtags = [];
for ($level = $startinglevel + 1; $level <= $startinglevel + 10; $level++) {
    $secondtags[] = ADAPTIVEQUIZ_QUESTION_TAG . $level;
}
core_tag_tag::set_item_tags(
    'core_question',
    'question',
    $secondid,
    context::instance_by_id($category->contextid),
    $secondtags
);

$adaptive = $gen->create_module('adaptivequiz', [
    'course' => $course->id,
    'name' => $name,
    'questionpool' => [$category->id],
    'startinglevel' => $startinglevel,
    'lowestlevel' => 1,
    'highestlevel' => 111,
    'minimumquestions' => 1,
    'maximumquestions' => 5,
]);
if ($itembank) {
    $gen->get_plugin_generator('mod_adaptivequiz')->create_link_with_question_bank([
        'adaptivequizid' => $adaptive->id,
        'qbankcontextid' => $category->contextid,
    ]);
}
local_stackmatheditor_seed_adaptive_done(['SME_ADAPTIVE_CMID' => (int) $adaptive->cmid], $seedjson);
