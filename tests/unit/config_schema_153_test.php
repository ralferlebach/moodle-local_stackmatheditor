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

use local_stackmatheditor\external\get_config;

/**
 * #153: one contract for a stored configuration, wherever it crosses a boundary - saving, restoring
 * a backup, reading for a page, the browser or the web service.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \local_stackmatheditor\config_schema
 * @covers     \local_stackmatheditor\config_manager
 * @covers     \local_stackmatheditor\data_maintenance
 * @covers     \restore_local_stackmatheditor_plugin
 */
final class config_schema_153_test extends \advanced_testcase {
    /** @var int How many rows of the backup got a second one. */
    private int $doubled = 0;

    /**
     * Stored texts: what a read gives, what a restore stores, what is wrong.
     *
     * @return array<string, array>
     */
    public static function stored(): array {
        $longname = str_repeat('x', 60);
        return [
            // JSON; read; restored JSON (true: the text itself); problems.
            'partial' => ['{"trigonometry":false}', ['trigonometry' => false], true, []],
            'every key' => [
                '{"basic_operators":true,"_enabled":false,"_inputMethods":["none","flick"],"_defaultMethod":"flick",'
                    . '"_variables":{"first":["t","phi"],"second":[]},"_variableMode":"stack",'
                    . '"_maxStructuredDimension":7,"_freetextEditor":"text","_inputModes":{"ans1":"normal","ans2":"chain"},'
                    . '"_inputModeDefaults":{"systems":"systems"}}',
                ['basic_operators' => true, '_enabled' => false, '_inputMethods' => ['none', 'flick'],
                    '_defaultMethod' => 'flick', '_variables' => ['first' => ['t', 'phi'], 'second' => []],
                    '_variableMode' => 'stack',
                    '_maxStructuredDimension' => 7, '_freetextEditor' => 'text',
                    '_inputModes' => ['ans1' => 'normal', 'ans2' => 'chain'],
                    '_inputModeDefaults' => ['systems' => 'systems']],
                true, [],
            ],
            'the switch of 1.4, forbidden' => [
                '{"brackets":true,"_allowStudentToggle":0}', ['brackets' => true, '_inputMethods' => ['softkeyboard']],
                '{"brackets":true,"_inputMethods":["softkeyboard"]}', [],
            ],
            'the switch of 1.4, allowed' => [
                '{"brackets":true,"_allowStudentToggle":"1"}', ['brackets' => true], '{"brackets":true}', [],
            ],
            'the switch of 1.4 beside the methods' => [
                '{"_inputMethods":["flick"],"_allowStudentToggle":0}', ['_inputMethods' => ['flick']],
                '{"_inputMethods":["flick"]}', [],
            ],
            'a method another site has' => [
                '{"_inputMethods":["handwriting","none"]}', ['_inputMethods' => ['handwriting', 'none']], true, [],
            ],
            'lists that are none' => [
                '{"_inputMethods":["Flick"],"_defaultMethod":"../x","_variables":{"first":["2x","t","sin"],"third":["a"]}}',
                ['_variables' => ['first' => ['t'], 'second' => []]], '{"_variables":{"first":["t"],"second":[]}}',
                ['"_inputMethods"', '"_defaultMethod"', '_variables."first"', '_variables."third"'],
            ],
            'variables that are no lists' => [
                '{"_variables":"t","logic":true}', ['logic' => true], '{"logic":true}', ['"_variables"'],
            ],
            'flags as earlier versions wrote them' => [
                '{"geometry":1,"logic":"0","_enabled":"1"}',
                ['geometry' => true, 'logic' => false, '_enabled' => true], true, [],
            ],
            'groups and modes of earlier versions' => [
                '{"hyperbolic":true,"brackets":true,"_variableMode":"multi"}',
                ['brackets' => true, '_variableMode' => 'multi'], true, [],
            ],
            'keys that say nothing' => [
                '{"_maxStructuredDimension":"","_freetextEditor":"","_inputModes":[],"_enabled":null}', [], true, [],
            ],
            'an empty object' => ['{}', [], true, []],
            'an empty object as PHP wrote it' => ['[]', [], true, []],
            'unknown and colliding keys' => [
                '{"hasOwnProperty":true,"__proto__":{"a":1},"constructor":false,"brackets":true,"<b>\u00e4":1}',
                ['brackets' => true], '{"brackets":true}',
                ['"hasOwnProperty"', '"__proto__"', '"constructor"', '"?b???"'],
            ],
            'wrong types' => [
                '{"brackets":"yes","logic":[true],"geometry":2,"_enabled":"on","_allowStudentToggle":{},'
                    . '"_variableMode":"other","_freetextEditor":1,"_inputModes":"chain","trigonometry":false}',
                ['trigonometry' => false], '{"trigonometry":false}',
                ['"brackets"', '"logic"', '"geometry"', '"_enabled"', '"_allowStudentToggle"', '"_variableMode"',
                    '"_freetextEditor"', '"_inputModes"'],
            ],
            'a dimension beyond the range' => [
                '{"_maxStructuredDimension":99}', ['_maxStructuredDimension' => 20], '{"_maxStructuredDimension":20}',
                ['_maxStructuredDimension out of range'],
            ],
            'values that are no dimension' => [
                '{"_maxStructuredDimension":"7; x"}', [], null, ['"_maxStructuredDimension"'],
            ],
            'a negative dimension' => ['{"_maxStructuredDimension":-3}', [], null, ['"_maxStructuredDimension"']],
            'entries of the maps' => [
                '{"_inputModes":{"ans1":"chain","ans2":"x","' . $longname . '":"chain"},"_inputModeDefaults":{"chain":"systems"}}',
                ['_inputModes' => ['ans1' => 'chain']], '{"_inputModes":{"ans1":"chain"}}',
                ['_inputModes."ans2"', '_inputModes."' . substr($longname, 0, 40) . '"', '_inputModeDefaults."chain"'],
            ],
            'nothing but foreign entries' => [
                '{"writer":1,"round":2,"_enabled":null}', [], null, ['"writer"', '"round"'],
            ],
            'a list' => ['["brackets"]', null, null, ['not a JSON object']],
            'a number' => ['5', null, null, ['not a JSON object']],
            'broken JSON' => ['{"brackets":tr', null, null, ['not a JSON object']],
            'too deep' => [str_repeat('{"a":', 20) . '1' . str_repeat('}', 20), null, null, ['not a JSON object']],
            'too long' => [
                '{"brackets":true,"x":"' . str_repeat('y', config_schema::MAX_BYTES) . '"}', null, null,
                ['longer than 65535 bytes'],
            ],
            'nothing' => ['', null, '{}', []],
        ];
    }

    /**
     * Reading and restoring one stored text.
     *
     * @dataProvider stored
     * @param string $json Stored text.
     * @param array|null $read What a read gives.
     * @param string|bool|null $restored What a restore stores; true: the text unchanged, null: nothing.
     * @param string[] $problems What is named as wrong.
     * @return void
     */
    public function test_contract(string $json, ?array $read, $restored, array $problems): void {
        $this->assertSame($read, config_schema::read($json));
        $import = config_schema::import($json);
        $this->assertSame($restored === true ? $json : $restored, $import['json']);
        $this->assertSame($problems, $import['problems']);
        if ($import['json'] !== null) {
            // What a restore stores is valid, and reads as the source did.
            $this->assertSame([], config_schema::import($import['json'])['problems']);
            $this->assertSame($read ?? [], config_schema::read($import['json']));
        }
    }

    /**
     * Whatever is stored, the class never lets a key through that the code does not know.
     *
     * @return void
     */
    public function test_every_toolbar_group_is_a_valid_key(): void {
        $all = array_fill_keys(array_keys(definitions::get_element_groups()), true);
        $this->assertSame($all, config_schema::read(json_encode($all)));
        $this->assertSame(json_encode($all), config_schema::require_valid($all));
        $this->assertSame('{}', config_schema::require_valid([]));
    }

    /**
     * The largest configuration a question can have - the modes of a thousand inputs - fits.
     *
     * @return void
     */
    public function test_a_large_valid_configuration_fits(): void {
        $modes = [];
        for ($i = 1; $i <= 1000; $i++) {
            $modes[sprintf('ans%029d', $i)] = 'systems';
        }
        $config = array_fill_keys(array_keys(definitions::get_element_groups()), false) + ['_inputModes' => $modes];
        $json = config_schema::require_valid($config);
        $this->assertCount(1000, config_schema::read($json)['_inputModes']);
    }

    /**
     * Saving refuses what breaks the contract, names it, and leaves the stored row as it is.
     *
     * @return void
     */
    public function test_saving_refuses_and_keeps_the_row(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        config_manager::save_config(5, 6, ['brackets' => true]);
        $before = $DB->get_records(config_manager::TABLE);
        $modes = [];
        for ($i = 1; $i <= 2000; $i++) {
            $modes[sprintf('ans%029d', $i)] = 'systems';
        }
        $refused = [
            '"marker"' => ['marker' => 1, 'brackets' => false],
            '"brackets"' => ['brackets' => 'yes'],
            '_maxStructuredDimension out of range' => ['_maxStructuredDimension' => 21],
            '_inputModes."ans1"' => ['_inputModes' => ['ans1' => 'x']],
            'longer than 65535 bytes' => ['_inputModes' => $modes],
            'and 2 more' => array_fill_keys(range(1, 12), true),
        ];
        foreach ($refused as $named => $config) {
            $saves = [
                fn() => config_manager::save_config(5, 6, $config),
                fn() => config_manager::save_quiz_default(5, $config),
            ];
            foreach ($saves as $save) {
                try {
                    $save();
                    $this->fail("saved: {$named}");
                } catch (\moodle_exception $e) {
                    $this->assertSame('error_invalidconfiguration', $e->errorcode);
                    $this->assertStringContainsString($named, $e->getMessage());
                }
            }
        }
        $this->assertEquals($before, $DB->get_records(config_manager::TABLE));
    }

    /**
     * A course with a quiz that has one STACK question, and its configurations written past the plugin.
     *
     * @param string|null $quizjson Quiz level, null for none.
     * @param string|null $questionjson Question level, null for none.
     * @return array{\stdClass, \stdClass, int} Course, course module, question id.
     */
    private function quiz(?string $quizjson, ?string $questionjson): array {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        require_once($CFG->dirroot . '/course/lib.php');
        require_once($CFG->dirroot . '/backup/util/includes/backup_includes.php');
        require_once($CFG->dirroot . '/backup/util/includes/restore_includes.php');
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course();
        $quiz = $generator->create_module('quiz', ['course' => $course->id]);
        $questions = $generator->get_plugin_generator('core_question');
        $category = $questions->create_question_category(['contextid' => \context_course::instance($course->id)->id]);
        $id = (int) $questions->create_question('stack', 'test3', ['category' => $category->id])->id;
        quiz_add_quiz_question($id, $quiz, 0, 1);
        foreach ([[0, $quizjson], [(int) config_manager::resolve_qbeid($id), $questionjson]] as [$qbeid, $json]) {
            if ($json !== null) {
                $DB->insert_record(config_manager::TABLE, (object) ['cmid' => $quiz->cmid, 'questionbankentryid' => $qbeid,
                    'allowed_elements' => $json, 'usermodified' => 2, 'timecreated' => 10, 'timemodified' => 20]);
            }
        }
        return [$course, get_coursemodule_from_id('quiz', $quiz->cmid, 0, false, MUST_EXIST), $id];
    }

    /**
     * Back up a course and restore it into a new one, through Moodle's own backup and restore.
     *
     * @param \stdClass $course Course.
     * @param callable|null $change Changes the quiz's module.xml in between: gets and returns its text.
     * @return array{int, array<int, string>, string[]} The restored quiz's course module, its rows by
     *     question bank entry (0: the quiz), and this plugin's warnings in the restore log.
     */
    private function backup_and_restore(\stdClass $course, ?callable $change = null): array {
        global $DB, $USER;
        $bc = new \backup_controller(
            \backup::TYPE_1COURSE,
            $course->id,
            \backup::FORMAT_MOODLE,
            \backup::INTERACTIVE_NO,
            \backup::MODE_GENERAL,
            $USER->id
        );
        $bc->execute_plan();
        $file = $bc->get_results()['backup_destination'];
        $backupid = $bc->get_backupid();
        $bc->destroy();
        $directory = make_backup_temp_directory($backupid);
        $file->extract_to_pathname(get_file_packer('application/vnd.moodle.backup'), $directory);
        if ($change) {
            $xml = glob($directory . '/activities/quiz_*/module.xml')[0];
            file_put_contents($xml, $change(file_get_contents($xml)));
        }
        $target = \restore_dbops::create_new_course('Restored', 'R' . random_string(8), $course->category);
        $rc = new \restore_controller(
            $backupid,
            $target,
            \backup::INTERACTIVE_NO,
            \backup::MODE_GENERAL,
            $USER->id,
            \backup::TARGET_NEW_COURSE
        );
        $restoreid = $rc->get_restoreid();
        $this->assertTrue($rc->execute_precheck());
        $rc->execute_plan();
        $rc->destroy();
        $cms = get_fast_modinfo($target)->get_instances_of('quiz');
        $cmid = (int) reset($cms)->id;
        $log = $DB->get_records_select_menu(
            'backup_logs',
            'backupid = :id AND loglevel = :level AND ' . $DB->sql_like('message', ':plugin'),
            ['id' => $restoreid, 'level' => \backup::LOG_WARNING, 'plugin' => '%local_stackmatheditor%'],
            'id',
            'id, message'
        );
        return [
            $cmid,
            $DB->get_records_menu(config_manager::TABLE, ['cmid' => $cmid], '', 'questionbankentryid, allowed_elements'),
            array_values($log),
        ];
    }

    /**
     * Valid configurations - partial, and one of an earlier version - are restored as they are, and
     * inherit as in the source.
     *
     * @return void
     */
    public function test_restore_of_valid_configurations(): void {
        $this->resetAfterTest();
        $quizjson = '{"trigonometry":false,"hyperbolic":true,"_inputModeDefaults":{"systems":"systems"}}';
        $questionjson = '{"geometry":1,"_maxStructuredDimension":9}';
        [$course, $cm, $id] = $this->quiz($quizjson, $questionjson);
        $source = config_manager::get_config((int) $cm->id, 0, $id);

        [$cmid, $rows, $warnings] = $this->backup_and_restore($course);
        $this->assertSame([], $warnings);
        ksort($rows);
        $this->assertSame([$quizjson, $questionjson], array_values($rows));
        $qbeid = max(array_keys($rows));
        $this->assertNotSame(config_manager::resolve_qbeid($id), $qbeid, 'mapped to the restored question');
        $restored = config_manager::get_config($cmid, $qbeid);
        $this->assertSame($source, $restored);
        $this->assertFalse($restored['trigonometry']);
        $this->assertTrue($restored['geometry']);
        $this->assertSame(9, $restored['_maxStructuredDimension']);
        $this->assertArrayNotHasKey('hyperbolic', $restored, 'nothing the toolbar does not know');
    }

    /**
     * A backup with foreign entries: the valid ones are restored, the others are named in the log.
     *
     * @return void
     */
    public function test_restore_leaves_out_invalid_entries_and_says_so(): void {
        $this->resetAfterTest();
        [$course] = $this->quiz(
            '{"hasOwnProperty":true,"trigonometry":false,"_enabled":"on"}',
            '{"brackets":true,"_inputModes":{"ans1":"normal","ans2":"<script>"}}'
        );
        [, $rows, $warnings] = $this->backup_and_restore($course);
        ksort($rows);
        $this->assertSame(['{"trigonometry":false}', '{"brackets":true,"_inputModes":{"ans1":"normal"}}'], array_values($rows));
        $this->assertCount(2, $warnings);
        $log = implode("\n", $warnings);
        $this->assertStringContainsString('configuration of the activity restored without: "hasOwnProperty"; "_enabled"', $log);
        $this->assertStringContainsString('restored without: _inputModes."ans2"', $log);
        $this->assertStringNotContainsString('<script>', $log);
    }

    /**
     * Something that is no configuration, or far too long, is not restored: the level inherits.
     *
     * @return void
     */
    public function test_restore_refuses_what_is_no_configuration(): void {
        $this->resetAfterTest();
        [$course] = $this->quiz('[1,2,3]', '{"brackets":true,"x":"' . str_repeat('y', config_schema::MAX_BYTES) . '"}');
        [$cmid, $rows, $warnings] = $this->backup_and_restore($course);
        $this->assertSame([], $rows);
        $log = implode("\n", $warnings);
        $this->assertStringContainsString('configuration of the activity not restored: not a JSON object', $log);
        $this->assertStringContainsString('not restored: longer than 65535 bytes', $log);
        $this->assertNull(config_manager::get_own_config($cmid));
    }

    /**
     * A second row for a scope that has a valid one: a backup of a site that still had two.
     *
     * @return array[] [second configuration, its time, position, what the scope holds then, what the log names]
     */
    public static function second_rows(): array {
        $valid = '{"brackets":true,"_maxStructuredDimension":7}';
        $foreign = '{"writer":1,"round":2}';
        return [
            'newer, nothing but foreign entries' => [$foreign, 30, 'after', $valid, 'not restored: "writer"; "round"'],
            'as old, nothing but foreign entries' => [$foreign, 20, 'after', $valid, 'not restored: "writer"; "round"'],
            'newer, nothing but foreign entries, read first' => [$foreign, 30, 'before', $valid, 'not restored: "writer"'],
            'newer, only a wrong value' => ['{"brackets":"yes"}', 30, 'after', $valid, 'not restored: "brackets"'],
            'newer, no configuration' => ['[1,2]', 30, 'after', $valid, 'not restored: not a JSON object'],
            'newer, partly valid' => ['{"brackets":false,"x":1}', 30, 'after', '{"brackets":false}', 'restored without: "x"'],
            'newer, inherits everything' => ['{}', 30, 'after', '{}', null],
            'newer, inherits everything, as PHP wrote it' => ['[]', 30, 'after', '[]', null],
            'older, valid' => ['{"brackets":false}', 10, 'after', $valid, null],
        ];
    }

    /**
     * Two rows of the backup for one scope: the newer one wins, but only if it is a configuration.
     * An unusable one never replaces a valid one, and the log says that it was not restored.
     *
     * @dataProvider second_rows
     * @param string $second Second configuration.
     * @param int $time When it was modified; the valid one: 20.
     * @param string $position Whether it stands before or after the valid one in the backup.
     * @param string $expected What the scope holds after the restore.
     * @param string|null $named What the restore log names, null for no warning.
     * @return void
     */
    public function test_restore_of_two_rows_for_a_scope(
        string $second,
        int $time,
        string $position,
        string $expected,
        ?string $named
    ): void {
        $this->resetAfterTest();
        $valid = '{"brackets":true,"_maxStructuredDimension":7}';
        [$course] = $this->quiz($valid, $valid);
        $add = function (string $xml) use ($second, $time, $position): string {
            return preg_replace_callback(
                '~<stackmatheditor_config id="\d+">.*?</stackmatheditor_config>\s*~s',
                function (array $match) use ($second, $time, $position): string {
                    $row = preg_replace('~id="\d+"~', 'id="999999"', $match[0], 1);
                    $row = preg_replace('~(<allowed_elements>).*(</allowed_elements>)~s', '${1}' . s($second) . '$2', $row);
                    $row = preg_replace('~(<timemodified>)\d+~', '${1}' . $time, $row);
                    return $position === 'after' ? $match[0] . $row : $row . $match[0];
                },
                $xml,
                -1,
                $this->doubled
            );
        };
        [, $rows, $warnings] = $this->backup_and_restore($course, $add);
        $this->assertSame(2, $this->doubled, 'the quiz and the question each have two rows in the backup');
        $this->assertCount(2, $rows, 'one row per scope');
        $this->assertSame([$expected, $expected], array_values($rows));
        $this->assertCount($named === null ? 0 : 2, $warnings);
        foreach ($warnings as $warning) {
            $this->assertStringContainsString((string) $named, $warning);
        }
    }

    /**
     * What the concurrency test's writers store is valid; otherwise they are all refused and race
     * for nothing (tests/concurrency, main CI job "Concurrent writes").
     *
     * @return void
     */
    public function test_concurrency_payload_is_valid(): void {
        $file = __DIR__ . '/../concurrency/payload.php';
        if (!is_file($file)) {
            $this->markTestSkipped('tests/concurrency is not part of the release archive');
        }
        require_once($file);
        $seen = [];
        for ($writer = 0; $writer < 12; $writer++) {
            for ($round = 0; $round < 30; $round++) {
                $config = local_stackmatheditor_concurrency_payload($writer, $round);
                $json = config_schema::require_valid($config);
                $this->assertSame(json_encode($config), $json);
                $this->assertSame(['json' => $json, 'problems' => []], config_schema::import($json));
                $seen[$json] = true;
            }
        }
        $this->assertCount(12 * 30, $seen, 'every writer and round is told apart');
    }

    /**
     * What is in the table already: only the valid part reaches the merge and the web service.
     *
     * @return void
     */
    public function test_reads_deliver_only_the_contract(): void {
        global $DB;
        $this->resetAfterTest();
        $bad = '{"hasOwnProperty":true,"constructor":{"x":1},"trigonometry":"no","geometry":true}';
        [$course, $cm, $id] = $this->quiz('{"trigonometry":false,"toString":1}', $bad);
        $before = $DB->get_records(config_manager::TABLE);
        // Someone who prepares the quiz: asked without an attempt (#168).
        $this->setUser($this->getDataGenerator()->create_and_enrol($course, 'editingteacher'));

        $known = array_merge(
            array_keys(definitions::get_element_groups()),
            ['_variableMode', '_enabled', '_inputMethods', '_defaultMethod', '_variables',
            '_maxStructuredDimension', '_freetextEditor',
                '_inputModes', '_inputModeDefaults']
        );
        $service = json_decode(get_config::execute((int) $cm->id, [$id])[0]['config'], true);
        $this->assertSame([], array_values(array_diff(array_keys($service), $known)));
        $this->assertSame([false, true], [$service['trigonometry'], $service['geometry']], 'the invalid value inherits');
        $qbeid = (int) config_manager::resolve_qbeid($id);
        $this->assertSame($service, config_manager::get_configs((int) $cm->id, [$qbeid], [$qbeid => $id])[$qbeid]);
        $this->assertSame($service, config_manager::get_config((int) $cm->id, $qbeid));
        // Reading repairs nothing by itself.
        $this->assertEquals($before, $DB->get_records(config_manager::TABLE));
    }

    /**
     * The diagnosis names the rows, reads only, and stays short on a site with many of them.
     *
     * @return void
     */
    public function test_diagnosis(): void {
        global $DB;
        $this->resetAfterTest();
        $row = fn(int $cmid, int $qbeid, string $json): int => (int) $DB->insert_record(config_manager::TABLE, (object) [
            'cmid' => $cmid, 'questionbankentryid' => $qbeid, 'allowed_elements' => $json, 'usermodified' => 2,
            'timecreated' => 1, 'timemodified' => 1]);
        $row(1, 0, '{"brackets":true,"hyperbolic":true}');
        $this->assertSame(['Configurations with unknown or invalid entries: none'], data_maintenance::schema_diagnosis());
        $id = $row(2, 0, '{"valueOf":1}');
        $lines = data_maintenance::schema_diagnosis();
        $this->assertSame('Configurations with unknown or invalid entries: 1', $lines[0]);
        $this->assertSame("  id={$id} cmid=2 qbeid=default: \"valueOf\"", $lines[1]);
        $this->assertContains($lines[1], data_maintenance::legacy_diagnosis());
        for ($i = 1; $i <= 60; $i++) {
            $row(3, $i, 'broken');
        }
        $lines = data_maintenance::schema_diagnosis();
        $this->assertSame('Configurations with unknown or invalid entries: 61', $lines[0]);
        $this->assertContains('  ... and 11 more', $lines);
        $this->assertCount(53, $lines);
    }
}
