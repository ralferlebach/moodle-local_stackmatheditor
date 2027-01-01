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
 * CLI seed for the local_stackmatheditor browser and load tests (disposable test sites only).
 *
 * Verifies that the plugin and qtype_stack are installed, then creates - idempotently - a course
 * with a teacher, students and quizzes whose STACK questions are imported from the Moodle XML
 * fixtures in tests/fixtures (no PHPUnit generator needed):
 * - "SME Settings Quiz": two algebraic questions on one page (settings matrix);
 * - "SME Load Quiz": eight algebraic and two textarea questions on one page (many editors on one
 *   page);
 * - "SME Load Plan Quiz": the same ten, each with a configuration of its own (k6 and JMeter, #155).
 * Prints the values as shell "export" lines, so the CI runner and the make targets can source them.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../../config.php');
require_once($CFG->libdir . '/testing/generator/lib.php');
require_once($CFG->dirroot . '/mod/quiz/locallib.php');
require_once($CFG->dirroot . '/question/format/xml/format.php');
require_once($CFG->libdir . '/questionlib.php');
require_once($CFG->dirroot . '/question/type/stack/stack/input/factory.class.php');

// The hand-over (CI-03): --json=FILE writes what the tests need as one JSON object to FILE, apart
// from every diagnosis on stdout and stderr (STACK and Moodle print there while questions are
// imported). tests/playwright/seed-env.php validates it; nothing of this script's output is
// sourced. --strict ends the seed with exit 1 when a quiz that this STACK can offer could not be
// built - a quiz needing an input type this STACK does not have is not applicable instead
// (none of the supported versions lacks one today), named in SME_SEED_NA_TYPES, and its id stays 0.
$seedjson = null;
$seedstrict = false;
foreach (array_slice($argv ?? [], 1) as $seedarg) {
    if (strpos($seedarg, '--json=') === 0) {
        $seedjson = substr($seedarg, strlen('--json='));
    } else if ($seedarg === '--strict') {
        $seedstrict = true;
    }
}
$seedavailabletypes = array_keys(stack_input_factory::get_available_types());
$seedna = [];
$seedfailed = [];

$pluginmanager = core_plugin_manager::instance();
foreach (['local_stackmatheditor', 'qtype_stack'] as $component) {
    $info = $pluginmanager->get_plugin_info($component);
    if ($info === null || empty($info->versiondb)) {
        fwrite(STDERR, "{$component} is not installed on this site - run the Moodle upgrade first.\n");
        exit(1);
    }
}

// Enrolment notifications would try to send mail on a site without a mail setup.
$CFG->noemailever = true;

// STACK validates every imported question with the CAS and marks it broken when Maxima cannot be
// reached - students then see "unexpected internal error" and no editor. A freshly installed
// site has no working CAS configuration yet, so set it up and prove the connection first.
require_once($CFG->dirroot . '/question/type/stack/stack/cas/installhelper.class.php');
require_once($CFG->dirroot . '/question/type/stack/stack/cas/connectorhelper.class.php');
if (get_config('qtype_stack', 'platform') !== 'linux' || !get_config('qtype_stack', 'maximacommand')) {
    set_config('platform', 'linux', 'qtype_stack');
    set_config('maximacommand', 'maxima', 'qtype_stack');
    set_config('maximaversion', 'default', 'qtype_stack');
    set_config('casresultscache', 'db', 'qtype_stack');
    set_config('castimeout', '30', 'qtype_stack');
    purge_all_caches();
}
stack_cas_configuration::create_maximalocal();
[$casmessage, $casdebug, $casok] = stack_connection_helper::stackmaxima_genuine_connect();
if (!$casok) {
    fwrite(STDERR, "STACK cannot reach Maxima - the imported questions would be broken.\n{$casmessage}\n{$casdebug}\n");
    exit(1);
}

$students = (int) (getenv('SME_STUDENTS') ?: 30);
$password = 'Test!2345';
$gen = new testing_data_generator();

/**
 * Import one question from a Moodle XML fixture into a category.
 *
 * @param string $file Fixture file name in tests/fixtures.
 * @param stdClass $category Question category.
 * @param stdClass $course Course.
 * @param string $name Question name.
 * @return int Question id.
 */
function local_stackmatheditor_seed_import(string $file, stdClass $category, stdClass $course, string $name): int {
    global $DB;
    $xml = file_get_contents(__DIR__ . '/../fixtures/' . $file);
    $xml = preg_replace('~<name>\s*<text>[^<]*</text>~', '<name><text>' . $name . '</text>', $xml, 1);
    $tmp = make_request_directory() . '/' . basename($file);
    file_put_contents($tmp, $xml);
    $format = new qformat_xml();
    $format->setCategory($category);
    // The context of the category: the course on Moodle 4.5, the question bank module on 5.0+.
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

/**
 * Seed a quiz that only one spec needs, without letting it break the others.
 *
 * @param testing_data_generator $gen Data generator.
 * @param stdClass $course Course.
 * @param stdClass $category Question category.
 * @param string $name Quiz name.
 * @param array $fixtures Question fixtures.
 * @return int Course module id, or 0 when the quiz could not be built.
 */
function local_stackmatheditor_seed_optional_quiz(
    testing_data_generator $gen,
    stdClass $course,
    stdClass $category,
    string $name,
    array $fixtures
): int {
    global $seedavailabletypes, $seedna, $seedfailed;
    // A fixture with an input type this STACK does not offer: not applicable here, not a failure.
    $missing = [];
    foreach ($fixtures as $fixture) {
        $xml = (string) file_get_contents(__DIR__ . '/../fixtures/' . $fixture);
        preg_match_all('~<input>.*?<type>\s*([a-z]+)\s*</type>~s', $xml, $types);
        $missing = array_merge($missing, array_diff($types[1], $seedavailabletypes));
    }
    if ($missing) {
        $missing = array_values(array_unique($missing));
        $seedna = array_values(array_unique(array_merge($seedna, $missing)));
        fwrite(STDERR, "N/A: '{$name}' needs the input type(s) " . implode(', ', $missing)
            . " that this STACK does not offer.\n");
        return 0;
    }
    try {
        return local_stackmatheditor_seed_quiz($gen, $course, $category, $name, $fixtures);
    } catch (Throwable $e) {
        $seedfailed[] = $name;
        fwrite(STDERR, "WARNING: could not seed '{$name}' from " . implode(', ', $fixtures)
            . ': ' . $e->getMessage() . "\n");
        return 0;
    }
}

/**
 * Create a quiz with the given questions on one page, unless it exists already.
 *
 * @param testing_data_generator $gen Generator.
 * @param stdClass $course Course.
 * @param stdClass $category Question category.
 * @param string $name Quiz name.
 * @param string[] $fixtures Fixture per question.
 * @return int Course module id.
 */
function local_stackmatheditor_seed_quiz(
    testing_data_generator $gen,
    stdClass $course,
    stdClass $category,
    string $name,
    array $fixtures
): int {
    global $DB;
    $quiz = $DB->get_record('quiz', ['course' => $course->id, 'name' => $name]);
    if (!$quiz) {
        $created = $gen->create_module('quiz', [
            'course' => $course->id,
            'name' => $name,
            'preferredbehaviour' => 'adaptive',
            'questionsperpage' => 0,
            'grade' => 10,
        ]);
        $quiz = $DB->get_record('quiz', ['id' => $created->id], '*', MUST_EXIST);
        foreach ($fixtures as $i => $fixture) {
            $qid = local_stackmatheditor_seed_import($fixture, $category, $course, $name . ' Q' . ($i + 1));
            quiz_add_quiz_question($qid, $quiz, 1, 1);
        }
    }
    // Every question worth one mark, and the quiz total recomputed - otherwise no attempt can start.
    $DB->set_field('quiz_slots', 'maxmark', 1, ['quizid' => $quiz->id]);
    \mod_quiz\quiz_settings::create($quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
    return (int) get_coursemodule_from_instance('quiz', $quiz->id, $course->id, false, MUST_EXIST)->id;
}

$course = $DB->get_record('course', ['shortname' => 'SMETEST']);
if (!$course) {
    $course = $gen->create_course(['shortname' => 'SMETEST', 'fullname' => 'STACK MathQuill Editor tests']);
}
$context = context_course::instance($course->id);
$bankhelper = '\\core_question\\local\\bank\\question_bank_helper';
if (method_exists($bankhelper, 'get_default_open_instance_system_type')) {
    // Moodle 5.0+: there are no course-level question banks any more; questions live in a
    // question bank module of the course. question_make_default_categories() no longer works.
    $bank = $bankhelper::get_default_open_instance_system_type($course, true);
    $category = question_get_default_category(context_module::instance($bank->id)->id, true);
} else {
    $category = question_make_default_categories([$context]);
}

$users = ['sme_teacher' => 'editingteacher'];
for ($i = 1; $i <= $students; $i++) {
    $users[sprintf('sme_student%02d', $i)] = 'student';
}
// Issue #108: one student with Moodle's text editor, one who chose plain text as their editor.
$users['sme_tiny_student'] = 'student';
$users['sme_tiny_plain'] = 'student';
// Issue #126: own accounts, so that the index cases start from their own attempts.
$users['sme_subscripts_student'] = 'student';
$users['sme_subscripts_toolbar'] = 'student';
$users['sme_lgs_student'] = 'student';
// Issues #135/#136: the author's input modes (systems, chain), editor on and switched off.
$users['sme_modes_student'] = 'student';
$users['sme_modes_off'] = 'student';
// Issue #137: the normal paths without a mode, in their own quiz.
$users['sme_integrity_student'] = 'student';
// Issue #181: calculations whose value depends on what an operator takes.
$users['sme_operands_student'] = 'student';
// Issue #131 (owner, 18.12.2026): joins in textarea lines and algebraic inputs, end to end.
$users['sme_joins_student'] = 'student';
// Issue #150: the start of a calculation with CAS text, filled per variant, mode "chain".
$users['sme_chaincas_student'] = 'student';
// Issues #153/#154: an editor that cannot be started, a configuration with invalid entries.
$users['sme_mount_student'] = 'student';
// Issues #128/#129/#130: vectors and matrices built and changed with the toolbar, copied lines.
$users['sme_struct_student'] = 'student';
$users['sme_struct_touch'] = 'student';
$users['sme_struct_off'] = 'student';
$users['sme_copy_student'] = 'student';
$users['sme_equiv_touch'] = 'student';
// Issues #117/#118: the Flick keys with a finger, the keyboard and a controller.
$users['sme_flick_student'] = 'student';
$users['sme_flick_other'] = 'student';
$users['sme_flick_answer'] = 'student';
// Issues #107/#108: STACK's extractors, Try again, Redo and the input-method simulation.
$users['sme_extract_text'] = 'student';
$users['sme_extract_tiny'] = 'student';
$users['sme_extract_off'] = 'student';
// Issue #103 AK12/AK13: JSXGraph under a CSP that refuses frames, and with keyboard and touch.
$users['sme_jsx_csp'] = 'student';
$users['sme_jsx_keys'] = 'student';
// Issue #103 AK13 with NVDA (a11y-nvda.spec.js): the board and the editor with a screen reader.
$users['sme_jsx_nvda'] = 'student';
// Issue #106: the XKB run (real German layout) with an account no other spec uses, so its attempt
// starts from nothing but the seed (unicode.spec.js had shared sme_student25 with it).
$users['sme_xkb_student'] = 'student';
// Issue #96: the frozen Behat scenarios (their "student1").
$users['sme_frozen_student'] = 'student';
foreach ($users as $username => $role) {
    $user = $DB->get_record('user', ['username' => $username]);
    if (!$user) {
        $user = $gen->create_user(['username' => $username, 'password' => $password,
            'firstname' => $username, 'lastname' => 'SME']);
    }
    $gen->enrol_user($user->id, $course->id, $role);
    // Their own editor preference (Preferences > Editor preferences); only the second one has one.
    if ($username === 'sme_tiny_plain') {
        set_user_preference('htmleditor', 'textarea', $user->id);
    } else if ($username === 'sme_tiny_student') {
        unset_user_preference('htmleditor', $user->id);
    }
}

$settingscm = local_stackmatheditor_seed_quiz(
    $gen,
    $course,
    $category,
    'SME Settings Quiz',
    ['stack_algebraic.xml', 'stack_algebraic.xml']
);
// Option --reset removes every quiz- and question-level configuration of the settings quiz, so each
// browser test starts from the admin settings alone. It needs nothing but the settings quiz, so it
// ends here: settings.spec.js and editor-rendering.spec.js call it before each case, and running the
// rest of the seed - the other quizzes and the CAS warm-up of all their questions - every time cost
// about 37 s per call on a warm Moodle 5.3 and more on a CI runner (#105).
if (in_array('--reset', $argv ?? [], true)) {
    $DB->delete_records('local_stackmatheditor', ['cmid' => $settingscm]);
    echo "reset cmid {$settingscm}\n";
    exit(0);
}
$loadcm = local_stackmatheditor_seed_quiz(
    $gen,
    $course,
    $category,
    'SME Load Quiz',
    array_merge(array_fill(0, 8, 'stack_algebraic.xml'), array_fill(0, 2, 'stack_textarea.xml'))
);
// The load plans' own quiz (#155): each question has a configuration only it has, a chooser limit
// from 12 down to 3. The plans ask for all ten and check that every question gets its own. Not the
// quiz above: the browser tests on it expect the site's and the quiz's values to be inherited.
// Handed over as "question id:limit,...".
$loadplancm = local_stackmatheditor_seed_quiz(
    $gen,
    $course,
    $category,
    'SME Load Plan Quiz',
    array_merge(array_fill(0, 8, 'stack_algebraic.xml'), array_fill(0, 2, 'stack_textarea.xml'))
);
$loadquestions = [];
$loadslots = $DB->get_records_sql(
    "SELECT qs.slot, qr.questionbankentryid
       FROM {quiz_slots} qs
       JOIN {question_references} qr ON qr.itemid = qs.id
            AND qr.component = 'mod_quiz' AND qr.questionarea = 'slot'
      WHERE qs.quizid = :quizid
   ORDER BY qs.slot",
    ['quizid' => get_coursemodule_from_id('quiz', $loadplancm, 0, false, MUST_EXIST)->instance]
);
foreach ($loadslots as $loadslot) {
    $limit = 13 - (int) $loadslot->slot;
    \local_stackmatheditor\config_manager::save_config(
        $loadplancm,
        (int) $loadslot->questionbankentryid,
        ['_maxStructuredDimension' => $limit]
    );
    $loadquestions[] = $DB->get_field_sql(
        "SELECT questionid FROM {question_versions} WHERE questionbankentryid = :qbeid ORDER BY version DESC",
        ['qbeid' => $loadslot->questionbankentryid],
        IGNORE_MULTIPLE
    ) . ':' . $limit;
}

// The question the bidirectional sync was reported with (#77): four algebraic inputs bound to
// four JSXGraph sliders. Its own quiz, because a slider question is slow to instantiate and the
// other suites have no use for it.
// The quizzes below serve one spec each. If one of them cannot be built - a fixture STACK will not
// import, say - that spec has nothing to test, but every other workflow still needs its site:
// the failure is reported on stderr, the id becomes 0, and the spec skips with a reason.
$jsxgraphcm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME JSXGraph Quiz',
    ['stack_jsxgraph.xml']
);

// A units input (#77, item 18) next to an algebraic one, so a test can compare the two on one
// page. Its own quiz: the load quiz has a fixed shape the performance suite depends on.
$unitscm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Units Quiz',
    ['stack_units.xml', 'stack_algebraic.xml']
);

// An equivalence-reasoning input (#23): Enter copies the current step, a system is copied as a
// whole. Its own quiz, for the same reason as the units quiz.
$equivcm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Equiv Quiz',
    ['stack_equiv.xml']
);

// Issue #107: a STACK free-text input with an [[ascii]] block whose lastexpr extractor fills a hidden
// algebraic input; the PRT grades that input. Formula regions are written into the free text.
$freetextcm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Freetext Quiz',
    ['stack_freetext.xml']
);
// The #107 suite tests the plain textarea with formula regions, so its quiz asks for that editor
// (written on every run: a test could have changed it).
if ($freetextcm) {
    \local_stackmatheditor\config_manager::save_quiz_default($freetextcm, ['_freetextEditor' => 'text']);
}

// Issue #108: the same free-text question in Moodle's text editor (the quiz says nothing, so the site
// default "formatted" applies), next to an algebraic input with the ordinary SME field - the widget
// mix of one page.
$freetexttinycm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Freetext Tiny Quiz',
    ['stack_freetext.xml', 'stack_algebraic.xml']
);
if ($freetexttinycm) {
    $DB->delete_records('local_stackmatheditor', ['cmid' => $freetexttinycm]);
}

// Issues #107/#108: two free-text answers and an algebraic input on one page - several slots of the
// same kind, both editor modes, lifecycle (lock, removal, external change) per slot.
$freetextmulticm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Freetext Multi Quiz',
    ['stack_freetext.xml', 'stack_freetext.xml', 'stack_algebraic.xml']
);
if ($freetextmulticm) {
    $DB->delete_records('local_stackmatheditor', ['cmid' => $freetextmulticm]);
}

// Issues #107/#108: four of STACK's extractors (lastexpr, lastregexremainder, lastregexmatch,
// laststringremainderwhitespace) fill hidden algebraic inputs from a Markdown answer with formula
// regions; four PRTs grade them. Two such questions on one page (several slots), interactive
// behaviour with three tries (Try again) and "Redo question" (a new question in the same slot).
// One quiz for each editor mode: plain textarea with the bar, Moodle's text editor.
foreach (['SME Freetext Extract Quiz' => 'text', 'SME Freetext Extract Tiny Quiz' => null] as $extractname => $mode) {
    $extractcm = local_stackmatheditor_seed_optional_quiz(
        $gen,
        $course,
        $category,
        $extractname,
        ['stack_freetext_extract.xml', 'stack_freetext_extract.xml']
    );
    if ($extractcm) {
        $extractquiz = $DB->get_record('course_modules', ['id' => $extractcm], 'instance', MUST_EXIST)->instance;
        $DB->update_record('quiz', (object) ['id' => $extractquiz, 'preferredbehaviour' => 'interactive',
            'canredoquestions' => 1]);
        $DB->delete_records('local_stackmatheditor', ['cmid' => $extractcm]);
        if ($mode) {
            \local_stackmatheditor\config_manager::save_quiz_default($extractcm, ['_freetextEditor' => $mode]);
        }
    }
    if ($mode) {
        $freetextextractcm = $extractcm;
    } else {
        $freetextextracttinycm = $extractcm;
    }
}

// Issues #100 / #101: what the student sees is what is submitted. Two algebraic inputs (several
// inputs stay independent), a STACK equiv input with a prescribed first line (firstline,
// mustverify) for the four-line chain 1+2*3^3, 1+2*27, 1+54, 55, and a textarea input.
$visiblecm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Visible Value Quiz',
    ['stack_algebraic.xml', 'stack_algebraic.xml', 'stack_equiv_chain.xml', 'stack_textarea.xml']
);

// Issue #113: the matrix and vector choosers up to the largest size. Two algebraic questions with
// the matrix group on; the first question allows 15, the second 20 (the quiz default says 11, so
// both question values are the ones inherited over it). Written on every run, so a test that
// changed them starts from the same place.
$dimensioncm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Dimension Quiz',
    ['stack_algebraic.xml', 'stack_algebraic.xml']
);
if ($dimensioncm) {
    $dimensionentries = $DB->get_fieldset_sql(
        "SELECT qr.questionbankentryid
           FROM {quiz_slots} qs
           JOIN {question_references} qr ON qr.itemid = qs.id
                AND qr.component = 'mod_quiz' AND qr.questionarea = 'slot'
          WHERE qs.quizid = :quizid
       ORDER BY qs.slot",
        ['quizid' => get_coursemodule_from_id('quiz', $dimensioncm)->instance]
    );
    \local_stackmatheditor\config_manager::save_quiz_default($dimensioncm, [
        'matrix_operators' => 1,
        '_maxStructuredDimension' => 11,
    ]);
    // The question of the first slot, for the preview cases of #111.
    $dimensionq1 = (int) $DB->get_field_sql(
        "SELECT qv.questionid
           FROM {question_versions} qv
          WHERE qv.questionbankentryid = :qbeid
       ORDER BY qv.version DESC",
        ['qbeid' => (int) $dimensionentries[0]],
        IGNORE_MULTIPLE
    );
    foreach ([15, 20] as $i => $size) {
        \local_stackmatheditor\config_manager::save_config($dimensioncm, (int) $dimensionentries[$i], [
            'matrix_operators' => 1,
            '_maxStructuredDimension' => $size,
        ]);
    }
}

// Issue #126: one question with three inputs - consolidatesubscripts on (algebraic, textarea) and
// off (algebraic). Two quizzes: the toolbar group "variable decorations" off (its default) and on.
// The group decides about the index button only; the semantics come from STACK's option.
$subscriptscm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Subscripts Quiz',
    ['stack_subscripts.xml']
);
// Issue #127: LGS-01 a) (textarea answers are STACK lists; tests/fixtures/stack_lgs_127.xml) in slot 1, an
// equation system per step of an equivalence chain in slot 2. Issue #131: an algebraic input with
// insertstars 1 whose answer is a ± pair with an implied product, in slot 3.
$lgscm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME LGS Quiz',
    ['stack_lgs_127.xml', 'stack_equiv_lgs_127.xml', 'stack_algebraic_joins_131.xml']
);
// Issues #135/#136: the author's input modes. Slot 1: two textarea inputs whose syntax hint holds
// states of an equation system (tests/fixtures/stack_systems_135.xml), mode "systems"; slot 2: two
// algebraic inputs whose syntax hint is the start of a calculation, required and allowempty
// (tests/fixtures/stack_chain_136.xml), mode "chain". Written on every run.
$modescm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Input Modes Quiz',
    ['stack_systems_135.xml', 'stack_chain_136.xml']
);
if ($modescm) {
    $modesentries = $DB->get_fieldset_sql(
        "SELECT qr.questionbankentryid
           FROM {quiz_slots} qs
           JOIN {question_references} qr ON qr.itemid = qs.id
                AND qr.component = 'mod_quiz' AND qr.questionarea = 'slot'
          WHERE qs.quizid = :quizid
       ORDER BY qs.slot",
        ['quizid' => get_coursemodule_from_id('quiz', $modescm)->instance]
    );
    \local_stackmatheditor\config_manager::save_config($modescm, (int) $modesentries[0], [
        '_inputModes' => ['ans1' => 'systems', 'ans2' => 'systems'],
    ]);
    \local_stackmatheditor\config_manager::save_config($modescm, (int) $modesentries[1], [
        '_inputModes' => ['ans1' => 'chain', 'ans2' => 'chain'],
    ]);
}
// Issue #137: the same kinds of input without any input mode - the editor's normal paths. Slot 1: two
// algebraic inputs, required and allowempty (tests/fixtures/stack_chain_136.xml, no mode here); slot 2:
// a plain textarea (tests/fixtures/stack_textarea_137.xml); slot 3: an equivalence chain whose steps
// are equation systems (tests/fixtures/stack_equiv_lgs_127.xml).
$integritycm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Integrity Quiz',
    ['stack_chain_136.xml', 'stack_textarea_137.xml', 'stack_equiv_lgs_127.xml']
);
// Issue #131 (owner, 18.12.2026): and/or/nounand/nounor with and without spaces as syntax hints.
// Slot 1: eight textarea inputs (tests/fixtures/stack_joins_textarea_131.xml), t1-t7 in the mode
// "systems" (t7 with the hint built in castext, [{@gw_hint@}]), t8 without a mode; slot 2: eight
// algebraic inputs (tests/fixtures/stack_joins_algebraic_131.xml). Written on every run.
$joinscm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Joins Quiz',
    ['stack_joins_textarea_131.xml', 'stack_joins_algebraic_131.xml']
);
if ($joinscm) {
    $joinsentries = $DB->get_fieldset_sql(
        "SELECT qr.questionbankentryid
           FROM {quiz_slots} qs
           JOIN {question_references} qr ON qr.itemid = qs.id
                AND qr.component = 'mod_quiz' AND qr.questionarea = 'slot'
          WHERE qs.quizid = :quizid
       ORDER BY qs.slot",
        ['quizid' => get_coursemodule_from_id('quiz', $joinscm)->instance]
    );
    \local_stackmatheditor\config_manager::save_config($joinscm, (int) $joinsentries[0], [
        '_inputModes' => array_fill_keys(['t1', 't2', 't3', 't4', 't5', 't6', 't7'], 'systems'),
    ]);
}
// Issue #148: the joins quiz of #131 once more, with the mode from the quiz default instead of
// the inputs: "systems" for every textarea input, and t8 explicitly "normal". The textarea inputs
// t1-t7 have no setting of their own. Written on every run.
$inheritcm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Inherit Quiz',
    ['stack_joins_textarea_131.xml', 'stack_joins_algebraic_131.xml']
);
if ($inheritcm) {
    $inheritentries = $DB->get_fieldset_sql(
        "SELECT qr.questionbankentryid
           FROM {quiz_slots} qs
           JOIN {question_references} qr ON qr.itemid = qs.id
                AND qr.component = 'mod_quiz' AND qr.questionarea = 'slot'
          WHERE qs.quizid = :quizid
       ORDER BY qs.slot",
        ['quizid' => get_coursemodule_from_id('quiz', $inheritcm)->instance]
    );
    \local_stackmatheditor\config_manager::save_quiz_default($inheritcm, [
        '_inputModeDefaults' => ['systems' => 'systems'],
    ]);
    \local_stackmatheditor\config_manager::save_config($inheritcm, (int) $inheritentries[0], [
        '_inputModes' => ['t8' => 'normal'],
    ]);
}
// Issue #148: the textarea joins of #131 in a quiz nobody configured - the site default reaches it.
$sitedefaultcm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Site Default Quiz',
    ['stack_joins_textarea_131.xml']
);
// Issue #150: two algebraic inputs whose syntax hint is the start of a calculation with CAS text,
// "s = {#a1#}*4 - 2 =" and "w = {#p2#} - {#p1#} =" (tests/fixtures/stack_chain_150.xml), mode "chain".
// STACK renders them as the hints of stack_chain_136.xml. Written on every run.
$chaincascm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Chain CAS Quiz',
    ['stack_chain_150.xml']
);
if ($chaincascm) {
    $chaincasentries = $DB->get_fieldset_sql(
        "SELECT qr.questionbankentryid
           FROM {quiz_slots} qs
           JOIN {question_references} qr ON qr.itemid = qs.id
                AND qr.component = 'mod_quiz' AND qr.questionarea = 'slot'
          WHERE qs.quizid = :quizid
       ORDER BY qs.slot",
        ['quizid' => get_coursemodule_from_id('quiz', $chaincascm)->instance]
    );
    \local_stackmatheditor\config_manager::save_config($chaincascm, (int) $chaincasentries[0], [
        '_inputModes' => ['ans1' => 'chain', 'ans2' => 'chain'],
    ]);
}
// Issues #153/#154 (safe-mount-154.spec.js): an algebraic and a textarea input whose editor the spec
// breaks, an algebraic one beside them, and eight algebraic inputs with joins, the first of them a
// relation system. The third question's row is written past the plugin on every run: entries no
// form can produce, beside a valid one (the logic group, off by default). The fifth question is one
// more algebraic input, whose students may not switch the editor off.
$mountcm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Mount Quiz',
    ['stack_algebraic.xml', 'stack_textarea.xml', 'stack_algebraic.xml', 'stack_joins_algebraic_131.xml',
        'stack_algebraic.xml']
);
if ($mountcm) {
    $DB->delete_records('local_stackmatheditor', ['cmid' => $mountcm]);
    $mountentry = fn(int $slot): int => (int) $DB->get_field_sql(
        "SELECT qr.questionbankentryid
           FROM {quiz_slots} qs
           JOIN {question_references} qr ON qr.itemid = qs.id
                AND qr.component = 'mod_quiz' AND qr.questionarea = 'slot'
          WHERE qs.quizid = :quizid AND qs.slot = :slot",
        ['quizid' => get_coursemodule_from_id('quiz', $mountcm)->instance, 'slot' => $slot]
    );
    \local_stackmatheditor\config_manager::save_config($mountcm, $mountentry(5), ['_inputMethods' => ['softkeyboard']]);
    $DB->insert_record('local_stackmatheditor', (object) [
        'cmid' => $mountcm,
        'questionbankentryid' => $mountentry(3),
        'allowed_elements' => '{"hasOwnProperty":true,"constructor":{"x":1},"trigonometry":"no","logic":true}',
        'usermodified' => get_admin()->id,
        'timecreated' => time(),
        'timemodified' => time(),
    ]);
}
// Issue #181 (conversion-browser.spec.js): eight times "a calculation with the value 4", one per way an
// operator can take the wrong part of what stands beside it.
$operandscm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Operands Quiz',
    array_fill(0, 8, 'stack_operands_181.xml')
);
// Issues #128/#129/#130: a column vector, a row vector, a sum of two vectors, a matrix, a vector as a
// list and two matrices in a textarea (tests/fixtures/structures_128_130/), each graded
// against its teacher answer. The matrix group is on for the quiz.
$structurescm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Structures Quiz',
    array_map(
        fn($n) => 'structures_128_130/' . $n . '.xml',
        ['1_column_vector', '2_row_vector', '3_two_vectors', '4_matrix_resize', '5_vector_list', '6_matrix_lines']
    )
);
if ($structurescm) {
    \local_stackmatheditor\config_manager::save_quiz_default($structurescm, [
        'matrix_operators' => 1,
        '_maxStructuredDimension' => 6,
    ]);
}
$subscriptstoolbarcm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Subscripts Toolbar Quiz',
    ['stack_subscripts.xml']
);
// The index button: on for the toolbar quiz, explicitly off for the other one. Several suites switch
// every group on site-wide (a11y, toolbar layout); the subscripts quiz must not depend on that.
if ($subscriptscm) {
    \local_stackmatheditor\config_manager::save_quiz_default($subscriptscm, ['variable_decorations' => 0]);
}
if ($subscriptstoolbarcm) {
    \local_stackmatheditor\config_manager::save_quiz_default($subscriptstoolbarcm, ['variable_decorations' => 1]);
}

// Issues #102 - #104: STACK's own widgets next to the editor. The fixtures in tests/fixtures/interop
// are STACK's documented sample questions (GPL, from qtype_stack's samplequestions) plus a question
// with one input of every STACK type. Each quiz puts an algebraic editor field on the same page.
$interoptypescm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Interop Types Quiz',
    ['interop/stack_mixed_types.xml']
);
$interopjsxcm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Interop JSXGraph Quiz',
    ['interop/stack_jsxgraph_bindings.xml']
);
$interopggbcm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Interop GeoGebra Quiz',
    ['interop/stack_geogebra_watch.xml', 'interop/stack_geogebra_input.xml', 'stack_algebraic.xml']
);
// Issue #103 AK05: STACK's bind_list_of with a mixed list (point, slider, point) next to an editor.
// AK06 (slot 3): starts_moved, define_group and an untouched point.
$interopjsxlistcm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Interop JSXGraph List Quiz',
    ['interop/stack_jsxgraph_mixed_list.xml', 'stack_algebraic.xml', 'interop/stack_jsxgraph_starts_moved.xml']
);
// Issue #102 AK04/AK06: an angle in radians from a local applet (no geogebra.org material), and a second
// board on the same page, next to an algebraic input with the editor.
$interopggbanglecm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Interop GeoGebra Angle Quiz',
    ['interop/stack_geogebra_angle.xml', 'interop/stack_geogebra_angle.xml', 'stack_algebraic.xml']
);
$interopgoodiescm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Interop Goodies Quiz',
    [
        'interop/stack_parsons_proof.xml',
        'interop/stack_parsons_grid.xml',
        'interop/stack_reveal.xml',
        'interop/stack_adapt.xml',
        'interop/stack_stackjs.xml',
        'stack_algebraic.xml',
        'interop/stack_freetext_ascii.xml',
        'interop/stack_adapt_delay.xml',
    ]
);
// The interop suites test STACK's free-text input as STACK renders it, next to the other widgets
// (#104); the free-text answer in Moodle's text editor has its own suite (#108, freetext_tiny).
// So both interop quizzes ask for the plain textarea (written on every run).
foreach ([$interoptypescm, $interopgoodiescm] as $smeinteropcm) {
    if ($smeinteropcm) {
        \local_stackmatheditor\config_manager::save_quiz_default($smeinteropcm, ['_freetextEditor' => 'text']);
    }
}

// Warm STACK's CAS result cache: instantiate every question once now. Otherwise the first
// attempts of all simulated students start at the same moment, each instantiating ten STACK
// questions with a fresh Maxima process, and the herd runs into the CAS timeout on a small CI
// runner - the load test would then measure the cold CAS, not the page and the plugin.
$started = microtime(true);
$questionids = $DB->get_fieldset_sql(
    "SELECT qv.questionid
       FROM {quiz_slots} qs
       JOIN {quiz} q ON q.id = qs.quizid
       JOIN {question_references} qr ON qr.itemid = qs.id
            AND qr.component = 'mod_quiz' AND qr.questionarea = 'slot'
       JOIN {question_versions} qv ON qv.questionbankentryid = qr.questionbankentryid
      WHERE q.course = :courseid",
    ['courseid' => $course->id]
);
$quba = question_engine::make_questions_usage_by_activity('local_stackmatheditor', $context);
$quba->set_preferred_behaviour('adaptive');
foreach (array_unique($questionids) as $questionid) {
    $quba->add_question(question_bank::load_question($questionid));
}
$quba->start_all_questions();
fwrite(STDERR, sprintf(
    "STACK CAS cache warmed for %d questions in %.1f s.\n",
    count(array_unique($questionids)),
    microtime(true) - $started
));

// Issue #96: the removed Behat features' own browser scenarios, executed from the frozen feature
// files (behat_frozen_96.spec.js). Their "Math Quiz" had one algebraic question; so has this one.
$frozencm = local_stackmatheditor_seed_quiz(
    $gen,
    $course,
    $category,
    'SME Frozen Behat Quiz',
    ['stack_algebraic.xml']
);
$frozenqbe = (int) $DB->get_field_sql(
    "SELECT qr.questionbankentryid
       FROM {quiz_slots} qs
       JOIN {question_references} qr ON qr.itemid = qs.id
            AND qr.component = 'mod_quiz' AND qr.questionarea = 'slot'
      WHERE qs.quizid = :quizid AND qs.slot = 1",
    ['quizid' => get_coursemodule_from_id('quiz', $frozencm, 0, false, MUST_EXIST)->instance]
);
// Each run starts from the site setting alone (a question disabled by an earlier run is not).
$DB->delete_records('local_stackmatheditor', ['cmid' => $frozencm]);

// Issues #117/#118 (flick.spec.js): one line, several lines and equivalence reasoning, the Flick keys as
// the author's start, variables of the question. The site allows the method only while the spec runs.
$flickcm = local_stackmatheditor_seed_optional_quiz(
    $gen,
    $course,
    $category,
    'SME Flick Quiz',
    ['stack_algebraic.xml', 'stack_textarea.xml', 'stack_equiv.xml']
);
if ($flickcm) {
    \local_stackmatheditor\config_manager::save_quiz_default($flickcm, array_merge(
        array_fill_keys(array_keys(\local_stackmatheditor\definitions::get_element_groups()), true),
        ['_defaultMethod' => 'flick', '_variables' => ['first' => ['a', 'b', 'x'], 'second' => ['Kosten']]]
    ));
}

// Question bank entry ids of the settings quiz, in slot order (question-level configuration).
$qbeids = $DB->get_fieldset_sql(
    "SELECT qr.questionbankentryid
       FROM {quiz_slots} qs
       JOIN {question_references} qr ON qr.itemid = qs.id
            AND qr.component = 'mod_quiz' AND qr.questionarea = 'slot'
      WHERE qs.quizid = :quizid
   ORDER BY qs.slot",
    ['quizid' => get_coursemodule_from_id('quiz', $settingscm, 0, false, MUST_EXIST)->instance]
);

// A right-to-left language for rtl.spec.js: a minimal pack of only its langconfig.php, which is
// what makes Moodle render a page right to left (dir="rtl", the flipped theme CSS). Every string
// falls back to English. Created only where no real Hebrew pack is installed.
$rtlpack = $CFG->dataroot . '/lang/he';
if (!is_dir($CFG->dirroot . '/lang/he') && !is_file($rtlpack . '/langconfig.php')) {
    make_writable_directory($rtlpack);
    file_put_contents($rtlpack . '/langconfig.php', implode("\n", [
        '<?php',
        '$string[\'thisdirection\'] = \'rtl\';',
        '$string[\'thislanguage\'] = \'Hebrew (SME RTL test)\';',
        '$string[\'thislanguageint\'] = \'Hebrew\';',
        '$string[\'parentlanguage\'] = \'\';',
        '',
    ]));
    get_string_manager()->reset_caches();
}

// Moodle 5.3+ (theme_boost colour modes): offer the modes, so the dark mode smoke test can switch
// to dark as a user would (#93). The site default stays light; nothing else changes.
if (class_exists('\\theme_boost\\colour_mode')) {
    set_config('enablecolourmodes', 1, 'theme_boost');
}

// Issue #108: the free-text editor's site default, as shipped (a test may have changed it).
set_config('freetexteditor', \local_stackmatheditor\definitions::FREETEXT_EDITOR_FORMATTED, 'local_stackmatheditor');
// The input methods as shipped: flick.spec.js allows one more while it runs.
set_config('allowedmethods', 'none,softkeyboard', 'local_stackmatheditor');
// The pi notation as shipped: a run that was stopped in the middle of conversion-browser.spec.js
// cannot hand it back, and every later suite would see %pi.
set_config('usepercentpi', 0, 'local_stackmatheditor');

// Option --all-groups switches every toolbar group on site-wide. A fresh site offers the default
// selection only, and a run that has to hear the matrix chooser (NVDA, #69) needs it on the page.
if (in_array('--all-groups', $argv ?? [], true)) {
    set_config(
        'default_groups',
        implode(',', array_keys(\local_stackmatheditor\definitions::get_element_groups())),
        'local_stackmatheditor'
    );
    // The NVDA run also has to hear the student switch; it is on by default, this makes the
    // promise explicit instead of depending on the default (#89).
    set_config('allowedmethods', 'none,softkeyboard', 'local_stackmatheditor');
}

require_once($CFG->libdir . '/editorlib.php');
$exports = [
    'SME_BASE_URL' => $CFG->wwwroot,
    'SME_SETTINGS_QBE1' => $qbeids[0] ?? 0,
    'SME_SETTINGS_QBE2' => $qbeids[1] ?? 0,
    'SME_COURSE_ID' => $course->id,
    'SME_SETTINGS_CMID' => $settingscm,
    'SME_LOAD_CMID' => $loadcm,
    'SME_LOAD_PLAN_CMID' => $loadplancm,
    'SME_LOAD_QUESTIONS' => implode(',', $loadquestions),
    'SME_JSXGRAPH_CMID' => $jsxgraphcm,
    'SME_UNITS_CMID' => $unitscm,
    'SME_EQUIV_CMID' => $equivcm,
    'SME_FREETEXT_CMID' => $freetextcm,
    'SME_FREETEXT_TINY_CMID' => $freetexttinycm,
    'SME_FREETEXT_MULTI_CMID' => $freetextmulticm,
    'SME_FREETEXT_EXTRACT_CMID' => $freetextextractcm,
    'SME_FREETEXT_EXTRACT_TINY_CMID' => $freetextextracttinycm,
    // Moodle's TinyMCE enabled on the site (#108): the formatted editor needs it, nothing else -
    // the TinyMCE component is part of this plugin.
    'SME_TINY_ENABLED' => array_key_exists('tiny', editors_get_enabled()) ? 1 : 0,
    'SME_VISIBLE_CMID' => $visiblecm,
    'SME_DIMENSION_CMID' => $dimensioncm,
    'SME_DIMENSION_Q1_ID' => $dimensionq1 ?? 0,
    'SME_INTEROP_TYPES_CMID' => $interoptypescm,
    'SME_INTEROP_JSX_CMID' => $interopjsxcm,
    'SME_INTEROP_GGB_CMID' => $interopggbcm,
    'SME_INTEROP_GGB_ANGLE_CMID' => $interopggbanglecm,
    'SME_INTEROP_JSX_LIST_CMID' => $interopjsxlistcm,
    'SME_INTEROP_GOODIES_CMID' => $interopgoodiescm,
    'SME_SUBSCRIPTS_CMID' => $subscriptscm,
    'SME_LGS_CMID' => $lgscm,
    'SME_MODES_CMID' => $modescm,
    'SME_INTEGRITY_CMID' => $integritycm,
    'SME_JOINS_CMID' => $joinscm,
    'SME_CHAINCAS_CMID' => $chaincascm,
    'SME_INHERIT_CMID' => $inheritcm,
    'SME_INHERIT_QBE1' => $inheritcm ? (int) $inheritentries[0] : 0,
    'SME_SITEDEFAULT_CMID' => $sitedefaultcm,
    'SME_MOUNT_CMID' => $mountcm,
    'SME_OPERANDS_CMID' => $operandscm,
    'SME_STRUCT_CMID' => $structurescm,
    'SME_FROZEN_CMID' => $frozencm,
    'SME_FLICK_CMID' => $flickcm,
    'SME_FROZEN_QBE' => $frozenqbe,
    'SME_SUBSCRIPTS_TOOLBAR_CMID' => $subscriptstoolbarcm,
    'SME_USER_PASS' => $password,
    'SME_STUDENTS' => $students,
];
// Moodle 5.x moves the question categories of courses into question banks by ad hoc tasks
// (mod_qbank transfer_question_categories, transfer_questions). Until they have run, Moodle refuses
// to edit any question ("Questions can't be managed or shared until these tasks are complete"):
// a site built for the tests has no cron, so the seed runs them, as cron would - with the CLI
// Moodle documents for it, its output on stderr. Nothing to do on 4.5, which has no such tasks.
$transfertasks = ['\\mod_qbank\\task\\transfer_question_categories', '\\mod_qbank\\task\\transfer_questions'];
// Moodle 5.1+ keeps admin/cli outside the web root (public/): $CFG->root, the dirroot's parent.
$adhoccli = $CFG->dirroot . '/admin/cli/adhoc_task.php';
if (!is_file($adhoccli)) {
    $adhoccli = ($CFG->root ?? dirname($CFG->dirroot)) . '/admin/cli/adhoc_task.php';
}
for ($round = 0; $round < 3; $round++) {
    $pending = 0;
    foreach ($transfertasks as $taskclass) {
        $pending += $DB->count_records('task_adhoc', ['classname' => $taskclass]);
    }
    if (!$pending) {
        break;
    }
    foreach ($transfertasks as $taskclass) {
        $output = [];
        exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg($adhoccli)
            . ' --execute --force --classname=' . escapeshellarg($taskclass) . ' 2>&1', $output, $taskrc);
        fwrite(STDERR, "Ad hoc tasks {$taskclass}: exit {$taskrc}\n" . implode("\n", array_slice($output, -5)) . "\n");
    }
}
$leftover = 0;
foreach ($transfertasks as $taskclass) {
    $leftover += $DB->count_records('task_adhoc', ['classname' => $taskclass]);
}
if ($leftover) {
    $seedfailed[] = "{$leftover} question bank transfer task(s) still queued: questions cannot be edited";
}

$exports['SME_SEED_NA_TYPES'] = implode(',', $seedna);
foreach ($exports as $key => $value) {
    echo "export {$key}='{$value}'\n";
}
if ($seedjson !== null) {
    // Written last and whole: a seed that ended early leaves no hand-over for the next step.
    file_put_contents($seedjson . '.tmp', json_encode($exports, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n");
    rename($seedjson . '.tmp', $seedjson);
}
if ($seedstrict && $seedfailed) {
    fwrite(STDERR, 'Seed failed (--strict): ' . implode('; ', $seedfailed) . "\n");
    exit(1);
}
