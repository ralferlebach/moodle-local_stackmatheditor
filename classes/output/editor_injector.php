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

namespace local_stackmatheditor\output;

use local_stackmatheditor\config_manager;
use local_stackmatheditor\dependency_resolver;
use local_stackmatheditor\definitions;
use local_stackmatheditor\quiz_helper;
use local_stackmatheditor\stack_inputs;
use local_stackmatheditor\output\page_helper;

/**
 * Injects MathQuill editor runtime data.
 *
 * Computes a per-slot enabled map (slotEnabled) and passes it to the
 * JS runtime so input_fields.js / textarea_fields.js can skip disabled slots.
 *
 * For mod_adaptivequiz, per-slot configuration is not available (only one
 * question is shown at a time and there is no per-question override UI).
 * The runtime is injected with empty slot maps; all inputs fall back to
 * the quiz-level default (or instance default) via instanceDefaults.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class editor_injector {
    /**
     * @var string Build of the vendored MathQuill fork (thirdpartylibs.xml). It is the cache key of
     * the library URLs: the plugin version stays the same when only the library is rebuilt, and a
     * browser must not keep running the previous build.
     */
    public const MATHQUILL_VERSION = '0.10.1-sme.9';

    /**
     * Inject MathQuill CSS, init call, and runtime JSON.
     *
     * @param int $cmid Course module ID.
     * @return void
     */
    public static function inject(int $cmid): void {
        global $PAGE;

        // Every lookup below reads the configuration of this course module (#111).
        $cmid = self::context_cmid($cmid);

        $plugindir = __DIR__ . '/../../thirdparty/mathquill/';
        $jsfile    = file_exists($plugindir . 'mathquill.min.js')
            ? 'mathquill.min.js'
            : 'mathquill.js';

        $mqjsurl  = (new \moodle_url(
            '/local/stackmatheditor/thirdparty/mathquill/' . $jsfile,
            ['v' => self::MATHQUILL_VERSION]
        ))->out(false);
        $mqcssurl = (new \moodle_url(
            '/local/stackmatheditor/thirdparty/mathquill/mathquill.css',
            ['v' => self::MATHQUILL_VERSION]
        ))->out(false);

        // Resolve per-slot configs.
        // For mod_adaptivequiz pages this returns [] — the JS falls back to instanceDefaults.
        $slotconfigs  = self::resolve_slot_configs($cmid);
        $slotvarmodes = self::build_variable_modes($slotconfigs);

        // Build per-slot enabled map.
        $slotenabled = self::build_slot_enabled($slotconfigs);
        // And, for every slot that has an editor, whether students may switch it off.
        $slottoggle = self::build_slot_student_toggle($slotconfigs, $slotenabled);
        // Largest structure the choosers offer in each slot.
        $slotmax = self::build_slot_max_dimension($slotconfigs);
        // And which editor free-text answers get (#108).
        $slotfreetext = self::build_slot_freetext_editor($slotconfigs);
        // STACK's index semantics of every input on the page, read from the shown question versions (#126).
        $rendered = self::resolve_rendered_questions($cmid);
        $semantics = $rendered['slots']
            ? stack_inputs::get_subscript_semantics(array_values($rendered['slots'])) : [];
        $slotsubscripts = self::build_slot_subscripts($rendered['slots'], $semantics);
        // Every input's insertstars, for the products a stored value writes with "*" (#131).
        $slotinsertstars = self::build_slot_insertstars($rendered['slots'], $semantics);
        $instancevarmode = config_manager::get_instance_variable_mode();

        // For mod_adaptivequiz: use the quiz-level default as instanceDefaults so
        // The JS runtime picks up any quiz-level customisation even though the
        // per-slot maps are empty.
        $instancedefaults = self::resolve_instance_defaults($cmid);
        // The input modes (#135, #136), checked against the shown question versions; inherited
        // from the quiz default and the site (#148) - for an adaptive quiz, whose slots have no
        // configuration of their own, the quiz default.
        $slotinputmodes = self::build_slot_input_modes(
            $slotconfigs,
            $rendered['slots'],
            $rendered['usage'],
            $instancedefaults
        );
        $freetextdefault = self::resolve_freetext_editor($instancedefaults);

        // AMD init call.
        $PAGE->requires->js_call_amd(
            'local_stackmatheditor/mathquill_init',
            'init',
            [[
                'mathquillJsUrl'  => $mqjsurl,
                'mathquillCssUrl' => $mqcssurl,
                'cmid'            => $cmid,
                'variableMode'    => $instancevarmode,
            ]]
        );

        // Runtime JSON element.
        page_helper::inject_json_element('sme-runtime', [
            'slotConfigs'      => !empty($slotconfigs) ? $slotconfigs : new \stdClass(),
            'slotVarModes'     => !empty($slotvarmodes) ? $slotvarmodes : new \stdClass(),
            'slotEnabled'      => !empty($slotenabled) ? $slotenabled : new \stdClass(),
            // What applies to a field the slot map says nothing about - an adaptive quiz has no
            // per-question configuration, and the page gate does not decide per quiz, so without
            // this the runtime would enable everything.
            'defaultEnabled'   => config_manager::get_effective_enabled($cmid),
            'slotStudentToggle' => !empty($slottoggle) ? $slottoggle : new \stdClass(),
            'allowStudentToggle' => config_manager::get_instance_student_toggle(),
            'slotMaxDimension' => !empty($slotmax) ? $slotmax : new \stdClass(),
            'maxDimension'     => definitions::get_instance_max_dimension(),
            'instanceDefaults' => $instancedefaults,
            'slotFreetextEditor' => !empty($slotfreetext) ? $slotfreetext : new \stdClass(),
            // Slot => input name => {c: consolidatesubscripts, s: insertstars} (#126). A field that
            // is not listed (an adaptive quiz, an unknown input) counts as "off".
            'slotSubscripts'   => !empty($slotsubscripts) ? $slotsubscripts : new \stdClass(),
            // The question usage the map belongs to: a field of another usage (a fragment a
            // consumer swapped in) has no known index rule there and is treated as "off" (#126).
            'subscriptsUsage'  => $rendered['usage'],
            // Slot => input name => STACK's insertstars, for every input the editor converts
            // (#131, owner 18.12.2026): where it inserts no star for an implied product (0, 3),
            // the editor shows "2*x" as "2\cdot x", so an edit of the field keeps the star.
            'slotInsertStars'  => !empty($slotinsertstars) ? $slotinsertstars : new \stdClass(),
            // Slot => input name => {mode: 'systems'} or {mode: 'chain', template: STACK's syntax
            // hint} (#135, #136). An input that is not listed keeps its normal behaviour.
            'slotInputModes'   => !empty($slotinputmodes) ? $slotinputmodes : new \stdClass(),
            'freetextEditor'   => $freetextdefault,
            // Options for the formatted free-text editor, or null where TinyMCE cannot serve it.
            'freetextTiny'     => self::resolve_freetext_tiny($freetextdefault, $slotfreetext),
        ]);
    }

    /**
     * Free-text editor for fields the slot map says nothing about.
     *
     * @param mixed[] $instancedefaults Defaults the runtime falls back to.
     * @return string One of the definitions::FREETEXT_EDITOR_* constants.
     */
    private static function resolve_freetext_editor(array $instancedefaults): string {
        return definitions::clean_freetext_editor($instancedefaults['_freetextEditor'] ?? null)
            ?? definitions::get_instance_freetext_editor();
    }

    /**
     * TinyMCE options for the formatted free-text editor (#108), when a field may use it.
     *
     * Built only when the site default or a slot of the page asks for the formatted editor.
     * freetext_tiny decides whether Moodle's TinyMCE can serve this user here (enabled, the
     * user's preferred editor); without it the plain textarea with formula regions stays.
     *
     * @param string $default Free-text editor for fields the slot map says nothing about.
     * @param string[] $slots Free-text editor per slot.
     * @return array<mixed>|null Options for editor_tiny/editor::setupForTarget(), or null.
     */
    private static function resolve_freetext_tiny(string $default, array $slots): ?array {
        global $PAGE;

        $wanted = array_merge([$default], array_values($slots));
        if (!in_array(definitions::FREETEXT_EDITOR_FORMATTED, $wanted, true)) {
            return null;
        }

        // A boundary: a failing TinyMCE setup costs the formatted editor, not the whole editor.
        try {
            return freetext_tiny::editor_options($PAGE->context);
        } catch (\Throwable $e) {
            quiz_helper::caught($e, 'freetext_tiny options');
            return null;
        }
    }

    /**
     * The course module whose configuration applies on this page, or 0 for the site defaults.
     *
     * #111: the course module has to belong to what the page shows.
     *  - Quiz attempt and review: the page's quiz; the attempt is checked against it later.
     *  - Adaptive quiz attempt: the page's adaptive quiz.
     *  - Question preview: preview.php accepts any course module the user can reach as "cmid".
     *    It counts only if its quiz uses the question, or its adaptive quiz draws from the
     *    question's category. A preview from the question bank (course or system) has none and
     *    gets the site defaults.
     *  - Any other page: the site defaults, as context_resolver documents.
     *
     * @param int $cmid Course module of the page (quiz_helper::get_cmid()).
     * @return int
     */
    public static function context_cmid(int $cmid): int {
        global $PAGE;

        if ($cmid <= 0) {
            return 0;
        }
        $pagetype = (string) $PAGE->pagetype;
        if (in_array($pagetype, ['mod-quiz-attempt', 'mod-quiz-review', 'mod-adaptivequiz-view'], true)) {
            return $cmid;
        }
        if (in_array($pagetype, \local_stackmatheditor\context_resolver::PREVIEW_PAGE_TYPES, true)) {
            $questionid = optional_param('id', 0, PARAM_INT);
            return quiz_helper::question_belongs_to_cm($cmid, $questionid) ? $cmid : 0;
        }
        return 0;
    }

    /**
     * Resolve the instance defaults to pass to the JS runtime.
     *
     * For mod_quiz and question preview pages the standard instance defaults
     * are used; per-slot configs override them.
     *
     * For mod_adaptivequiz there are no per-slot configs, so the quiz-level
     * default (if one has been saved) is promoted to instanceDefaults.  This
     * ensures any quiz-level toolbar customisation is honoured.
     *
     * @param int $cmid Course module ID.
     * @return array<mixed> Instance defaults config array.
     */
    private static function resolve_instance_defaults(int $cmid): array {
        global $PAGE;

        if ($PAGE->pagetype === 'mod-adaptivequiz-view' && $cmid > 0) {
            $quizdefault = config_manager::get_quiz_default($cmid);
            if ($quizdefault !== null) {
                return $quizdefault;
            }
        }

        return config_manager::get_instance_defaults();
    }

    /**
     * Resolve slot configs depending on page type.
     *
     * Returns an empty array for mod_adaptivequiz: there is no per-slot
     * configuration UI, and the JS runtime falls back to instanceDefaults for
     * every input it finds.
     *
     * @param int $cmid Course module ID.
     * @return array<mixed> Slot => config.
     */
    private static function resolve_slot_configs(int $cmid): array {
        global $PAGE;

        if (in_array($PAGE->pagetype, ['mod-quiz-attempt', 'mod-quiz-review'])) {
            return self::resolve_attempt_configs($cmid);
        }
        if (in_array($PAGE->pagetype, \local_stackmatheditor\context_resolver::PREVIEW_PAGE_TYPES, true)) {
            return self::resolve_preview_configs($cmid);
        }
        // Mod-adaptivequiz-view and any future page types: no per-slot config.
        return [];
    }

    /**
     * Resolve configs from a quiz attempt.
     *
     * @param int $cmid Course module ID.
     * @return array<mixed> Slot => config.
     */
    private static function resolve_attempt_configs(int $cmid): array {
        $attemptid = optional_param('attempt', 0, PARAM_INT);
        if (!$attemptid) {
            return [];
        }

        // The attempt has to be one of this quiz's: the configuration is read for $cmid.
        $stackdata = quiz_helper::load_attempt_stack_slots(
            $attemptid,
            quiz_helper::get_quiz_instance_id($cmid)
        );
        if (empty($stackdata['slotmap'])) {
            return [];
        }

        $slotconfigs = [];

        if (!empty($stackdata['qbeids'])) {
            $qbeids  = array_values(array_unique($stackdata['qbeids']));
            $configs = config_manager::get_configs($cmid, $qbeids, $stackdata['qbeidmap']);
            foreach ($stackdata['qbeids'] as $slot => $qbeid) {
                $slotconfigs[$slot] = $configs[$qbeid]
                    ?? config_manager::get_instance_defaults();
            }
        }

        // Fallback for slots without qbeid.
        foreach ($stackdata['slotmap'] as $slot => $qid) {
            if (!isset($slotconfigs[$slot])) {
                $slotconfigs[$slot] = config_manager::get_config($cmid, 0, $qid);
            }
        }

        foreach ($stackdata['slotmap'] as $slot => $qid) {
            if (isset($slotconfigs[$slot])) {
                $slotconfigs[$slot] = self::drop_unavailable_groups($slotconfigs[$slot], $qid);
            }
        }

        return $slotconfigs;
    }

    /**
     * Resolve configs for question preview.
     *
     * @param int $cmid Course module ID.
     * @return array<mixed> Slot => config.
     */
    private static function resolve_preview_configs(int $cmid): array {
        $questionid = self::preview_question_id();
        if (!$questionid) {
            return [];
        }
        $qbeid = config_manager::resolve_qbeid($questionid);
        if (!$qbeid) {
            return [];
        }
        return [
            1 => self::drop_unavailable_groups(
                config_manager::get_config($cmid, $qbeid),
                $questionid
            ),
        ];
    }

    /**
     * The question a preview page shows, if the user may use it; 0 otherwise.
     *
     * @return int Question id or 0.
     */
    private static function preview_question_id(): int {
        global $CFG, $DB;

        $questionid = optional_param('id', 0, PARAM_INT);
        if (!$questionid || !$DB->record_exists('question', ['id' => $questionid])) {
            return 0;
        }
        // The preview page has checked this already; the injector does not rely on it, because it
        // takes the question id from the request on its own.
        require_once($CFG->libdir . '/questionlib.php');
        try {
            if (!question_has_capability_on($questionid, 'use')) {
                return 0;
            }
        } catch (\moodle_exception $e) {
            // A question without category or context: no configuration for the preview.
            quiz_helper::caught($e, 'resolve_preview_configs');
            return 0;
        }
        return $questionid;
    }

    /**
     * The questions the page renders: slot => question id, and the question usage they belong to.
     *
     * Only what the page itself renders counts (#126): the attempt in the URL (quiz attempt and
     * review, checked against the quiz), the current user's running attempt of an adaptive quiz
     * (its usage; mod_adaptivequiz shows that attempt's newest slot), or the previewed question.
     * No id from the client is trusted, and one query reads every slot.
     *
     * @param int $cmid Course module id.
     * @return array{usage: ?int, slots: array<int, int>} Usage id (null for a preview) and slots.
     */
    private static function resolve_rendered_questions(int $cmid): array {
        global $PAGE, $DB, $USER;

        if (in_array($PAGE->pagetype, ['mod-quiz-attempt', 'mod-quiz-review'])) {
            $attemptid = optional_param('attempt', 0, PARAM_INT);
            if (!$attemptid) {
                return ['usage' => null, 'slots' => []];
            }
            $loaded = quiz_helper::load_attempt_stack_slots($attemptid, quiz_helper::get_quiz_instance_id($cmid));
            return ['usage' => $loaded['usage'] ?? null, 'slots' => $loaded['slotmap']];
        }
        if ($PAGE->pagetype === 'mod-adaptivequiz-view' && $cmid > 0) {
            $cm = get_coursemodule_from_id('adaptivequiz', $cmid, 0, false, IGNORE_MISSING);
            if (!$cm || !$DB->get_manager()->table_exists('adaptivequiz_attempt')) {
                return ['usage' => null, 'slots' => []];
            }
            $attempts = $DB->get_records('adaptivequiz_attempt', [
                'instance' => $cm->instance,
                'userid' => $USER->id,
                'attemptstate' => 'inprogress',
            ], 'id DESC', 'id, uniqueid', 0, 1);
            $attempt = reset($attempts);
            if (!$attempt || empty($attempt->uniqueid)) {
                return ['usage' => null, 'slots' => []];
            }
            $slots = $DB->get_records_menu(
                'question_attempts',
                ['questionusageid' => $attempt->uniqueid],
                'slot ASC',
                'slot, questionid'
            );
            return ['usage' => (int) $attempt->uniqueid, 'slots' => array_map('intval', $slots)];
        }
        if (in_array($PAGE->pagetype, \local_stackmatheditor\context_resolver::PREVIEW_PAGE_TYPES, true)) {
            $questionid = self::preview_question_id();
            return ['usage' => null, 'slots' => $questionid ? [1 => $questionid] : []];
        }
        return ['usage' => null, 'slots' => []];
    }

    /**
     * STACK's index semantics per slot and input (#126).
     *
     * One query for all questions of the page. Only inputs whose consolidatesubscripts option is
     * on are listed; everything else is "off" in the runtime.
     *
     * @param int[] $slotquestions Slot => question id.
     * @param mixed[]|null $semantics The semantics of these
     *     questions (stack_inputs::get_subscript_semantics()), when the caller has read it already
     *     (one query per page).
     * @return array<int, array<string, array{c: int, s: int}>> Slot => input name => semantics.
     */
    public static function build_slot_subscripts(array $slotquestions, ?array $semantics = null): array {
        if (!$slotquestions) {
            return [];
        }
        $semantics = $semantics ?? stack_inputs::get_subscript_semantics(array_values($slotquestions));
        $result = [];
        foreach ($slotquestions as $slot => $questionid) {
            foreach ($semantics[$questionid] ?? [] as $name => $input) {
                if ($input['consolidate']) {
                    $result[(int) $slot][$name] = ['c' => 1, 's' => $input['insertstars']];
                }
            }
        }
        return $result;
    }

    /**
     * STACK's insertstars of every input the editor converts, per slot (#131, owner 18.12.2026).
     *
     * @param int[] $slotquestions Slot => question id.
     * @param mixed[]|null $semantics The semantics of these
     *     questions (stack_inputs::get_subscript_semantics()), when the caller has read it already.
     * @return array<int, array<string, int>> Slot => input name => insertstars.
     */
    public static function build_slot_insertstars(array $slotquestions, ?array $semantics = null): array {
        if (!$slotquestions) {
            return [];
        }
        $semantics = $semantics ?? stack_inputs::get_subscript_semantics(array_values($slotquestions));
        $result = [];
        foreach ($slotquestions as $slot => $questionid) {
            foreach ($semantics[$questionid] ?? [] as $name => $input) {
                $result[(int) $slot][$name] = (int) $input['insertstars'];
            }
        }
        return $result;
    }

    /**
     * The input modes that apply, per slot and input (#135, #136, #148).
     *
     * Each input gets the mode of the most specific level that says something
     * (definitions::resolve_input_mode()): its own setting, the quiz default for its kind, the
     * site default. A mode counts only where the question version shown in the slot allows it: a
     * textarea for "systems", an algebraic input whose syntax hint is shown as its value and is
     * the start of a calculation for "chain" - the template is that syntax hint, read from the
     * same version. Anything else keeps the input's normal behaviour. Without an own setting and
     * without a default that is on, no contract is read (no query, as before #148).
     *
     * A syntax hint with CAS text (`{#p2#}`, `{@f@}`) is filled per variant: the field shows what
     * STACK rendered for this attempt, not the stored text. Its template is therefore the hint
     * STACK rendered for the slot of the page's own question usage (#150), and it has to be the
     * start of a calculation itself. Without that usage (a preview, no attempt) or when it cannot be
     * read, the mode is not applied to the input, as for a hint that is no start.
     *
     * @param mixed[] $slotconfigs Slot => effective config (the quiz layer merged in).
     * @param int[] $slotquestions Slot => question id.
     * @param int|null $usageid The question usage the page renders (resolve_rendered_questions()).
     * @param mixed[]|null $fallback Config of a slot without one in $slotconfigs - the quiz
     *     default of an adaptive quiz, which has no per-slot configuration.
     * @return array<mixed> Slot => input name => mode (and template).
     */
    public static function build_slot_input_modes(
        array $slotconfigs,
        array $slotquestions,
        ?int $usageid = null,
        ?array $fallback = null
    ): array {
        global $CFG;
        $site = definitions::get_instance_input_mode_defaults();
        $wanted = [];
        foreach ($slotquestions as $slot => $questionid) {
            $cfg = $slotconfigs[$slot] ?? $fallback;
            $cfg = is_array($cfg) ? $cfg : [];
            $own = definitions::clean_input_modes($cfg['_inputModes'] ?? null);
            $quiz = definitions::clean_input_mode_defaults($cfg['_inputModeDefaults'] ?? null);
            $ownon = array_diff($own, [definitions::INPUT_MODE_NORMAL]);
            if ($ownon || definitions::input_mode_defaults_on($quiz, $site)) {
                $wanted[(int) $slot] = ['own' => $own, 'quiz' => $quiz];
            }
        }
        if (!$wanted) {
            return [];
        }
        $contracts = stack_inputs::get_input_contracts(array_values(array_intersect_key($slotquestions, $wanted)));
        $result = [];
        // Read only when a template needs it: loading a question usage evaluates its questions.
        $hints = null;
        foreach ($wanted as $slot => $levels) {
            $questionid = (int) $slotquestions[$slot];
            foreach ($contracts[$questionid] ?? [] as $name => $contract) {
                $mode = definitions::resolve_input_mode(
                    $contract['modes'],
                    $levels['own'][$name] ?? null,
                    $levels['quiz'],
                    $site
                )['mode'];
                if ($mode === null) {
                    continue;
                }
                $entry = ['mode' => $mode];
                if ($mode === definitions::INPUT_MODE_CHAIN) {
                    $template = (string) $contract['template'];
                    if (stack_inputs::has_castext($template)) {
                        if ($hints === null) {
                            require_once($CFG->libdir . '/questionlib.php');
                            $hints = new rendered_hints($usageid);
                        }
                        $template = $hints->syntax_hint($slot, $questionid, (string) $name);
                        if ($template === null || stack_inputs::chain_first_member($template) === null) {
                            continue;
                        }
                    }
                    $entry['template'] = $template;
                }
                $result[$slot][$name] = $entry;
            }
        }
        return $result;
    }

    /**
     * Remove groups whose CAS packages are not available in this question.
     *
     * A group that is configured but unavailable is switched off for the learner, who never
     * learns why: a button that the question cannot execute is worse than no button, and the
     * reason is an author's concern. The configuration itself is untouched - the author keeps
     * their choice, and it takes effect as soon as the question loads the package.
     *
     * @param mixed[] $config Group key => enabled.
     * @param int $questionid Question the editor is rendered for.
     * @return array<mixed> Config with unavailable groups switched off.
     */
    private static function drop_unavailable_groups(array $config, int $questionid): array {
        foreach (dependency_resolver::get_unavailable_groups($questionid) as $group) {
            if (array_key_exists($group, $config)) {
                $config[$group] = 0;
            }
        }

        return $config;
    }

    /**
     * Build variable modes from slot configs.
     *
     * @param mixed[] $slotconfigs Slot => config.
     * @return array<mixed> Slot => mode string.
     */
    private static function build_variable_modes(array $slotconfigs): array {
        $modes   = [];
        $default = config_manager::get_instance_variable_mode();
        foreach ($slotconfigs as $slot => $config) {
            $modes[$slot] = definitions::normalise_implicit_mode(
                (string) ($config['_variableMode'] ?? $default)
            );
        }
        return $modes;
    }

    /**
     * Build per-slot enabled map.
     *
     * For each slot, determines whether MathQuill should be activated:
     *   - Instance mode 0: always false
     *   - Instance mode 1: always true
     *   - Instance mode 2: false unless _enabled=true in config
     *   - Instance mode 3: true unless _enabled=false in config
     *
     * The _enabled value in $slotconfigs already reflects the full
     * lookup chain (question-level → quiz-level → instance defaults).
     *
     * For mod_adaptivequiz, $slotconfigs is always empty so this returns
     * an empty array.  The JS runtime does not find a slot entry and
     * therefore does not suppress any input field.
     *
     * @param mixed[] $slotconfigs Slot => merged config array.
     * @return array<mixed> Slot => bool (true = activate MathQuill).
     */
    private static function build_slot_enabled(array $slotconfigs): array {
        $instancemode = config_manager::get_instance_enabled_mode();
        $enabled      = [];

        foreach ($slotconfigs as $slot => $cfg) {
            if ($instancemode === 0) {
                $enabled[$slot] = false;
            } else if ($instancemode === 1) {
                $enabled[$slot] = true;
            } else {
                // Modes 2 and 3: honour _enabled flag if present.
                if (array_key_exists('_enabled', $cfg)) {
                    $enabled[$slot] = (bool) $cfg['_enabled'];
                } else {
                    // No explicit setting: mode 3 defaults to on, mode 2 to off.
                    $enabled[$slot] = ($instancemode === 3);
                }
            }
        }

        return $enabled;
    }

    /**
     * Per-slot permission for the student switch.
     *
     * A subordinate permission: no editor, no switch, and any level that says no is final. The
     * merged slot config carries the quiz and question values, so the AND is over the site
     * setting and whatever the config holds.
     *
     * @param mixed[] $slotconfigs Slot => merged config array.
     * @param mixed[] $slotenabled Slot => whether the editor is active there.
     * @return array<mixed> Slot => bool.
     */
    private static function build_slot_student_toggle(
        array $slotconfigs,
        array $slotenabled
    ): array {
        $site = config_manager::get_instance_student_toggle();
        $toggle = [];

        foreach ($slotconfigs as $slot => $cfg) {
            if (empty($slotenabled[$slot]) || !$site) {
                $toggle[$slot] = false;
                continue;
            }
            $toggle[$slot] = !array_key_exists('_allowStudentToggle', $cfg)
                || (bool) $cfg['_allowStudentToggle'];
        }

        return $toggle;
    }

    /**
     * Per-slot chooser limit.
     *
     * The client is handed the resolved number, never the levels it came from: resolving a
     * hierarchy is a server's job, and a browser that knows only the answer cannot get it wrong.
     *
     * @param mixed[] $slotconfigs Slot => merged config array.
     * @return array<mixed> Slot => int.
     */
    private static function build_slot_max_dimension(array $slotconfigs): array {
        $site = definitions::get_instance_max_dimension();
        $max = [];

        foreach ($slotconfigs as $slot => $cfg) {
            $value = definitions::clean_max_dimension($cfg['_maxStructuredDimension'] ?? null);
            $max[$slot] = $value ?? $site;
        }

        return $max;
    }

    /**
     * Free-text editor per slot (#108).
     *
     * The slot configs are already merged question over quiz over site, so a slot's own value
     * wins and everything else falls back to the site default.
     *
     * @param mixed[] $slotconfigs Slot => merged config.
     * @return array<string> Slot => definitions::FREETEXT_EDITOR_* constant.
     */
    private static function build_slot_freetext_editor(array $slotconfigs): array {
        $site = definitions::get_instance_freetext_editor();
        $editors = [];

        foreach ($slotconfigs as $slot => $cfg) {
            $editors[$slot] = definitions::clean_freetext_editor($cfg['_freetextEditor'] ?? null) ?? $site;
        }

        return $editors;
    }
}
