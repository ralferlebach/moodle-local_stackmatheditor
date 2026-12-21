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

/**
 * Read-only view of STACK's input semantics.
 *
 * STACK stores "insert stars" per input in qtype_stack_inputs, so one question can have several
 * inputs with different settings. This class reads that value and nothing else: the editor never
 * writes it, and it keeps no second copy. Editing stays in STACK.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class stack_inputs {
    /**
     * STACK's own language string per insertstars value.
     *
     * Mirrors stack_options::get_insert_star_options(). The strings are read from qtype_stack so
     * that the editor shows exactly the wording a teacher sees in the question, in their
     * language, instead of a parallel set of terms.
     */
    public const INSERT_STARS_STRINGS = [
        0 => 'insertstarsno',
        1 => 'insertstarsyes',
        2 => 'insertstarsassumesinglechar',
        3 => 'insertspaces',
        4 => 'insertstarsspaces',
        5 => 'insertstarsspacessinglechar',
        6 => 'insertspacesfunctions',
        7 => 'insertspacesfunctionssingle',
    ];

    /**
     * Return the insertstars value of every input of a STACK question.
     *
     * @param int $questionid Question id.
     * @return array<mixed> Input name => insertstars value, ordered by input name.
     */
    public static function get_insertstars(int $questionid): array {
        global $DB;

        if ($questionid <= 0) {
            return [];
        }

        // STACK is a dependency, but the table may still be missing during an upgrade.
        if (!$DB->get_manager()->table_exists('qtype_stack_inputs')) {
            return [];
        }

        $records = $DB->get_records(
            'qtype_stack_inputs',
            ['questionid' => $questionid],
            'name ASC',
            'id, name, insertstars'
        );

        $values = [];
        foreach ($records as $record) {
            $values[$record->name] = (int) $record->insertstars;
        }

        return $values;
    }

    /**
     * Input types whose answers the editor converts and whose consolidatesubscripts option it
     * honours (#126). Other types keep their own syntax contract.
     */
    public const SUBSCRIPT_TYPES = ['algebraic', 'units', 'textarea', 'equiv'];

    /**
     * insertstars values under which STACK reads a typed x1 as the same atom as x_1 (#126).
     *
     * With consolidatesubscripts on, STACK turns x_1 into x1 in every mode. In the modes that
     * assume single-character variables (2, 5 and 7) it reads a typed x1 as x*1, so drawing it as
     * x_1 would change what STACK evaluates; there the editor leaves typed digits alone. Measured
     * with STACK's own validation on 4.15 (tests/unit/subscripts_126_cas_test.php over 0-7 and
     * Nachweis 126/seq_probe_m45.json): 0, 1, 3, 4 and 6 read x1, x12, x1y and a1b2 alike in both
     * spellings.
     */
    public const SUBSCRIPT_SAFE_INSERTSTARS = [0, 1, 3, 4, 6];

    /**
     * STACK's consolidatesubscripts option and insertstars value for every input of some questions.
     *
     * One query for all questions of a page (#126 AK09). The option is read through STACK's own
     * input classes from the row of the very question version that is shown, so the parser and its
     * defaults are STACK's; an input type the editor does not convert, an unknown type or an
     * unreadable row counts as "off", which is the conservative reading.
     *
     * @param int[] $questionids Question ids (versions), any order, duplicates allowed.
     * @return array<int, array<string, array{consolidate: bool, insertstars: int}>> Question id =>
     *     input name => semantics; inputs of other types are left out.
     */
    public static function get_subscript_semantics(array $questionids): array {
        global $CFG, $DB;

        $questionids = array_values(array_unique(array_filter(array_map('intval', $questionids))));
        if (!$questionids || !$DB->get_manager()->table_exists('qtype_stack_inputs')) {
            return [];
        }
        require_once($CFG->dirroot . '/question/type/stack/stack/input/factory.class.php');

        [$insql, $params] = $DB->get_in_or_equal($questionids, SQL_PARAMS_NAMED, 'sqid');
        $records = $DB->get_records_select(
            'qtype_stack_inputs',
            "questionid {$insql}",
            $params,
            'questionid ASC, name ASC',
            'id, questionid, name, type, insertstars, options'
        );

        $semantics = [];
        foreach ($records as $record) {
            if (!in_array($record->type, self::SUBSCRIPT_TYPES, true)) {
                continue;
            }
            $semantics[(int) $record->questionid][$record->name] = [
                'consolidate' => self::consolidates_subscripts($record->type, $record->name, (string) $record->options),
                'insertstars' => (int) $record->insertstars,
            ];
        }
        return $semantics;
    }

    /**
     * Does STACK consolidate subscripts in this input? Read with STACK's own option parser.
     *
     * @param string $type STACK input type.
     * @param string $name Input name.
     * @param string $options The input's "extra options" as stored by STACK.
     * @return bool True only when STACK reports the option as set.
     */
    public static function consolidates_subscripts(string $type, string $name, string $options): bool {
        global $CFG;

        if (trim($options) === '') {
            return false;
        }
        // Loaded here as well (#132): a public method must not depend on its caller having loaded
        // STACK's input factory - called on its own it ended in "Class stack_input_factory not found".
        require_once($CFG->dirroot . '/question/type/stack/stack/input/factory.class.php');
        try {
            // As STACK's own form validation does: no teacher answer, no question options, not at runtime.
            $input = \stack_input_factory::make($type, $name, '', null, ['options' => $options], false);
            return $input->get_extra_option('consolidatesubscripts', false) === true;
        } catch (\Exception $e) {
            // An input STACK itself cannot build (stack_exception for an unknown type or option):
            // no claim about its semantics. Anything else is a defect and reaches the page's
            // boundary (hook_callbacks).
            quiz_helper::caught($e, 'consolidates_subscripts');
            return false;
        }
    }

    /**
     * Does the editor draw a typed numeric index as a subscript in this input (#126)?
     *
     * @param bool $consolidate STACK's consolidatesubscripts option of the input.
     * @param int $insertstars STACK's insertstars value of the input.
     * @return bool True where STACK evaluates x1 and x_1 alike.
     */
    public static function subscripts_equivalent(bool $consolidate, int $insertstars): bool {
        return $consolidate && in_array($insertstars, self::SUBSCRIPT_SAFE_INSERTSTARS, true);
    }

    /**
     * Return the allowed words of every input of a STACK question.
     *
     * @param int $questionid Question id.
     * @return array<mixed> Input name => list of allowed words, ordered by input name.
     */
    public static function get_allowwords(int $questionid): array {
        global $DB;

        if ($questionid <= 0 || !$DB->get_manager()->table_exists('qtype_stack_inputs')) {
            return [];
        }

        $records = $DB->get_records(
            'qtype_stack_inputs',
            ['questionid' => $questionid],
            'name ASC',
            'id, name, allowwords'
        );

        $values = [];
        foreach ($records as $record) {
            // STACK stores a comma-separated list and compares the words as written.
            $values[$record->name] = array_values(array_filter(
                array_map('trim', explode(',', (string) $record->allowwords)),
                static fn(string $word): bool => $word !== ''
            ));
        }

        return $values;
    }

    /**
     * What STACK does with x1 and x_1 in an input, in words for the configuration page (#126 AK03).
     *
     * @param mixed[] $semantics From get_subscript_semantics(): 'consolidate' (bool), 'insertstars' (int).
     * @return string Explanation of the active semantics.
     */
    public static function get_subscripts_label(array $semantics): string {
        if (!$semantics['consolidate']) {
            return get_string('stacksubscripts_off', 'local_stackmatheditor');
        }
        if (!self::subscripts_equivalent(true, $semantics['insertstars'])) {
            return get_string('stacksubscripts_on_singlechar', 'local_stackmatheditor');
        }
        return get_string('stacksubscripts_on', 'local_stackmatheditor');
    }

    /**
     * Label for an insertstars value, in STACK's own words.
     *
     * @param int $value Value from qtype_stack_inputs.insertstars.
     * @return string Human readable label.
     */
    public static function get_insertstars_label(int $value): string {
        if (!isset(self::INSERT_STARS_STRINGS[$value])) {
            // A value this plugin does not know about: show it rather than claim a meaning.
            return get_string('insertstars_unknown', 'local_stackmatheditor', $value);
        }

        $identifier = self::INSERT_STARS_STRINGS[$value];

        if (get_string_manager()->string_exists($identifier, 'qtype_stack')) {
            return trim(get_string($identifier, 'qtype_stack'));
        }

        return get_string('insertstars_unknown', 'local_stackmatheditor', $value);
    }

    /**
     * URL for editing the STACK question, or null without the capability.
     *
     * The editor does not offer a way in when the user may not edit the question; it still shows
     * the value, because knowing the semantics is useful even without edit rights.
     *
     * @param int $questionid Question id.
     * @param int $courseid Course the editor was opened from.
     * @param string $returnurl Where the question editor should return to.
     * @return \moodle_url|null URL or null.
     */
    public static function get_edit_url(
        int $questionid,
        int $courseid,
        string $returnurl = ''
    ): ?\moodle_url {
        global $DB;

        if ($questionid <= 0) {
            return null;
        }

        // Ask before letting the question engine ask: a missing question makes
        // question_has_capability_on() emit a debugging message, which is noise here and an
        // error in a PHPUnit run.
        if (!$DB->record_exists('question', ['id' => $questionid])) {
            return null;
        }

        // The page that calls this happens to load the question library; this method does not
        // rely on it. A missing function inside the catch-all below would otherwise mean a link
        // that silently never appears.
        global $CFG;
        require_once($CFG->libdir . '/questionlib.php');

        try {
            if (!question_has_capability_on($questionid, 'edit')) {
                return null;
            }
        } catch (\moodle_exception $e) {
            // No category, no context, no answer: no link.
            quiz_helper::caught($e, 'stack_inputs edit link');
            return null;
        }

        // The question bank the question lives in: Moodle 5.0+ asks for its course module (cmid is
        // required there), Moodle 4.5 takes the cmid of a module bank or the course (#149).
        $bankcmid = self::question_bank_cmid($questionid);
        $params = $bankcmid ? ['id' => $questionid, 'cmid' => $bankcmid] : ['id' => $questionid, 'courseid' => $courseid];
        $local = self::local_return_url($returnurl);
        if ($local !== null) {
            $params['returnurl'] = $local;
        }

        return new \moodle_url('/question/bank/editquestion/question.php', $params);
    }

    /**
     * The course module of the question bank a question lives in, or 0 when its category is not in
     * a module context (a course or system category on Moodle 4.5).
     *
     * @param int $questionid Question id.
     * @return int Course module id or 0.
     */
    public static function question_bank_cmid(int $questionid): int {
        global $DB;
        $context = $DB->get_record_sql(
            "SELECT ctx.contextlevel, ctx.instanceid
               FROM {question_versions} qv
               JOIN {question_bank_entries} qbe ON qbe.id = qv.questionbankentryid
               JOIN {question_categories} qc ON qc.id = qbe.questioncategoryid
               JOIN {context} ctx ON ctx.id = qc.contextid
              WHERE qv.questionid = :questionid",
            ['questionid' => $questionid]
        );
        return $context && (int) $context->contextlevel === CONTEXT_MODULE ? (int) $context->instanceid : 0;
    }

    /**
     * The return URL as Moodle's question editor accepts it: a path on this site starting with "/".
     *
     * question/bank/editquestion/question.php refuses anything else with a coding exception
     * ("returnurl must be a local URL starting with '/'") - the configuration page passed its own
     * absolute URL, so the link "Edit STACK input settings" ended in that error (#149). An absolute
     * URL of this site becomes its path; a URL of another site, or nothing, gives no return URL
     * (the editor then returns to the question bank).
     *
     * @param string $returnurl Return URL, absolute or a path.
     * @return string|null A path starting with "/", or null.
     */
    public static function local_return_url(string $returnurl): ?string {
        global $CFG;
        $returnurl = trim($returnurl);
        if ($returnurl === '') {
            return null;
        }
        if (strpos($returnurl, $CFG->wwwroot . '/') === 0) {
            $returnurl = substr($returnurl, strlen($CFG->wwwroot));
        }
        // A path of this site: one leading slash, not "//host" (protocol-relative) or "/\\host".
        if (!preg_match('~^/(?![/\\\\])~', $returnurl)) {
            return null;
        }
        return $returnurl;
    }

    /**
     * Everything the configuration page needs to show the STACK input semantics.
     *
     * @param int $questionid Question id.
     * @param int $courseid Course id.
     * @param string $returnurl Return URL for the question editor.
     * @param mixed[] $requiredwords Words the enabled buttons need allowed (definitions::get_required_words()).
     * @return array<mixed> Array with 'inputs' (name, value, label, missingwords, subscripts, modes, template) and
     *     'editurl' (moodle_url|null).
     */
    public static function get_semantics_summary(
        int $questionid,
        int $courseid,
        string $returnurl = '',
        array $requiredwords = []
    ): array {
        $allowed = $requiredwords ? self::get_allowwords($questionid) : [];
        $subscripts = self::get_subscript_semantics([$questionid])[$questionid] ?? [];
        $contracts = self::get_input_contracts([$questionid])[$questionid] ?? [];
        $inputs = [];
        foreach (self::get_insertstars($questionid) as $name => $value) {
            $inputs[] = [
                'name'  => $name,
                'value' => $value,
                'label' => self::get_insertstars_label($value),
                'missingwords' => array_values(array_diff($requiredwords, $allowed[$name] ?? [])),
                // STACK's consolidatesubscripts, read-only (#126 AK03); null for types it does not apply to.
                'subscripts' => isset($subscripts[$name]) ? self::get_subscripts_label($subscripts[$name]) : null,
                // The input modes the author can choose here (#135, #136), and the chain template.
                'modes' => $contracts[$name]['modes'] ?? [],
                'template' => $contracts[$name]['template'] ?? null,
            ];
        }

        return [
            'inputs'  => $inputs,
            'editurl' => self::get_edit_url($questionid, $courseid, $returnurl),
        ];
    }

    /**
     * The input modes an author can choose for the inputs of some questions (#135, #136).
     *
     * - definitions::INPUT_MODE_SYSTEMS for a textarea input (STACK's list, one line per entry);
     * - definitions::INPUT_MODE_CHAIN for an algebraic input whose syntax hint is shown as its
     *   value and is the start of a calculation (chain_first_member()); the hint is the template.
     *
     * Read from the rows of the given question versions; one query for all of them.
     *
     * @param int[] $questionids Question ids (versions).
     * @return array<int, array<string, array{type: string, modes: string[], template: ?string}>>
     *     Question id => input name => what the input allows; inputs that allow no mode are left out.
     */
    public static function get_input_contracts(array $questionids): array {
        global $DB;

        $questionids = array_values(array_unique(array_filter(array_map('intval', $questionids))));
        if (!$questionids || !$DB->get_manager()->table_exists('qtype_stack_inputs')) {
            return [];
        }
        [$insql, $params] = $DB->get_in_or_equal($questionids, SQL_PARAMS_NAMED, 'cqid');
        $records = $DB->get_records_select(
            'qtype_stack_inputs',
            "questionid {$insql}",
            $params,
            'questionid ASC, name ASC',
            'id, questionid, name, type, syntaxhint, syntaxattribute'
        );

        $contracts = [];
        foreach ($records as $record) {
            $modes = [];
            $template = null;
            if ($record->type === 'textarea') {
                $modes[] = definitions::INPUT_MODE_SYSTEMS;
            } else if (
                $record->type === 'algebraic' && (int) $record->syntaxattribute === 0
                    && self::chain_first_member((string) $record->syntaxhint) !== null
            ) {
                $modes[] = definitions::INPUT_MODE_CHAIN;
                $template = trim((string) $record->syntaxhint);
            }
            if ($modes) {
                $contracts[(int) $record->questionid][$record->name] = [
                    'type' => $record->type,
                    'modes' => $modes,
                    'template' => $template,
                ];
            }
        }
        return $contracts;
    }

    /**
     * Does a syntax hint hold CAS text that STACK fills per variant (`{#p2#}`, `{@f@}`, #150)?
     *
     * @param string $hint STACK's syntax hint as stored.
     * @return bool True when the field shows a rendered text, not this one.
     */
    public static function has_castext(string $hint): bool {
        return strpos($hint, '{#') !== false || strpos($hint, '{@') !== false;
    }

    /**
     * The first member of the start of a calculation, or null when the text is none (#136).
     *
     * A start of a calculation is a chain of equalities whose last member is still empty: "s =",
     * "w = matrix([4],[2]) - matrix([2],[1]) =". Every "=" outside brackets is a plain equality
     * (no "==", "<=", ">=", ":=", "~=", "#="), no member but the last is empty, and outside
     * brackets there is no other relation ("<", ">", "#"), no logical word (and, or, not, nounand,
     * nounor) and no string; brackets pair by type ("[1}" and "(a]" are none) and there is no line
     * break (CR or LF). The same rules as ChainTemplate.parse() in amd/src/chain_template.js; the
     * cases both are tested with are in tests/fixtures/input_modes_contracts.json.
     *
     * @param string $hint STACK's syntax hint of the input.
     * @return string|null The first member ("w"), or null.
     */
    public static function chain_first_member(string $hint): ?string {
        $text = trim($hint);
        if ($text === '' || strpbrk($text, "\"\r\n") !== false) {
            return null;
        }
        $closes = ['(' => ')', '[' => ']', '{' => '}'];
        $members = [];
        $open = [];
        $start = 0;
        $length = strlen($text);
        for ($i = 0; $i < $length; $i++) {
            $ch = $text[$i];
            if (isset($closes[$ch])) {
                $open[] = $closes[$ch];
            } else if (in_array($ch, [')', ']', '}'], true)) {
                if (array_pop($open) !== $ch) {
                    return null;
                }
            } else if (!$open) {
                if (in_array($ch, ['<', '>', '#', ':', '~'], true)) {
                    return null;
                }
                if ($ch === '=') {
                    if (($text[$i + 1] ?? '') === '=') {
                        return null;
                    }
                    $members[] = substr($text, $start, $i - $start);
                    $start = $i + 1;
                }
            }
        }
        if ($open) {
            return null;
        }
        $members[] = substr($text, $start);
        if (count($members) < 2 || trim(end($members)) !== '') {
            return null;
        }
        array_pop($members);
        foreach ($members as $member) {
            if (trim($member) === '' || preg_match('/(^|[^A-Za-z0-9_])(and|or|not|nounand|nounor)([^A-Za-z0-9_]|$)/', $member)) {
                return null;
            }
        }
        return trim($members[0]);
    }
}
