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

namespace local_stackmatheditor\form;

use local_stackmatheditor\definitions;
use local_stackmatheditor\input_methods;
use local_stackmatheditor\variables;

/**
 * Form for configuring MathQuill toolbar per question or per quiz/activity.
 *
 * Operates in two modes depending on $customdata['mode']:
 *   'question' – configure a single STACK question (cmid + qbeid)
 *                (mod_quiz only)
 *   'quiz'     – configure activity-level defaults  (cmid only, qbeid = 0)
 *                (mod_quiz and mod_adaptivequiz)
 *
 * The 'modname' customdata value distinguishes the parent activity:
 *   'quiz'         – standard mod_quiz
 *   'adaptivequiz' – mod_adaptivequiz
 *
 * The 'instancemode' customdata value (0-3) controls the enabled section:
 *   0 – globally off, no override: shows locked-off badge (read-only)
 *   1 – globally on,  no override: shows locked-on  badge (read-only)
 *   2 – default off, override allowed: shows checkbox, default unchecked
 *   3 – default on,  override allowed: shows checkbox, default checked
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class configure_form extends \moodleform {
    /**
     * The question version as it goes into the page.
     *
     * A version is a number; anything else that reaches this field - a mock, a string from a
     * later API - is escaped, never written into the HTML as it is (#97).
     *
     * @param mixed $version Version from the question record.
     * @return string Safe text.
     */
    public static function version_label($version): string {
        if (is_int($version) || (is_string($version) && preg_match('/^\d+$/', $version))) {
            return (string) (int) $version;
        }
        return s((string) $version);
    }

    /**
     * Build the form elements.
     *
     * @return void
     */
    protected function definition(): void {
        $mform      = $this->_form;
        $customdata = $this->_customdata;

        $mode           = $customdata['mode'] ?? 'question';
        $modname        = $customdata['modname'] ?? 'quiz';
        $questionrecord = $customdata['questionrecord'] ?? null;
        // Backwards-compatible: callers may pass 'quiz' or 'activity'.
        $activity       = $customdata['activity'] ?? ($customdata['quiz'] ?? null);
        $grouplabels    = $customdata['grouplabels'];
        $previewhtml    = $customdata['previewhtml'] ?? '';
        $returnurl      = $customdata['returnurl'] ?? '';
        $instancemode   = (int) ($customdata['instancemode'] ?? 1);
        $isadaptivequiz = ($modname === 'adaptivequiz');

        // Info section.
        $mform->addElement(
            'header',
            'infosection',
            get_string('configure', 'local_stackmatheditor')
        );

        // Activity name row: use the correct module string for the label.
        $activitylabelstr = $isadaptivequiz
            ? get_string('modulename', 'adaptivequiz')
            : get_string('modulename', 'quiz');

        $mform->addElement(
            'static',
            'activityname',
            $activitylabelstr,
            format_string((string) ($activity->name ?? ''), true, ['context' => $customdata['activitycontext'] ?? null])
        );

        if ($mode === 'question' && $questionrecord) {
            $mform->addElement(
                'static',
                'questionname',
                get_string('question'),
                format_string($questionrecord->name, true, ['context' => $customdata['questioncontext'] ?? null])
                    . ' <span class="text-muted">(v'
                    . self::version_label($questionrecord->version ?? '') . ')</span>'
            );

            if (!empty($previewhtml)) {
                $collapseid    = 'sme-question-preview';
                $previewbutton =
                    '<a class="btn btn-outline-secondary btn-sm"'
                    // Both attributes: Bootstrap 4 (Moodle 4.5) reads data-toggle, Bootstrap 5
                    // (Moodle 5.x) data-bs-toggle; its compatibility layer for the old name is
                    // deprecated.
                    . ' data-toggle="collapse" data-bs-toggle="collapse"'
                    . ' href="#' . $collapseid . '"'
                    . ' role="button" aria-expanded="false"'
                    . ' aria-controls="' . $collapseid . '">'
                    . get_string('questionpreview', 'local_stackmatheditor')
                    . '</a>';
                $previewcontent =
                    '<div class="collapse mt-2" id="' . $collapseid . '">'
                    . '<div class="card card-body">'
                    . $previewhtml
                    . '</div></div>';

                $mform->addElement(
                    'static',
                    'preview',
                    get_string('questionpreview', 'local_stackmatheditor'),
                    $previewbutton . $previewcontent
                );
            }
        } else {
            // Quiz/activity mode: display a scope note.
            $notemsgkey = $isadaptivequiz
                ? 'configure_adaptivequiz_note'
                : 'configure_quiz_note';

            $mform->addElement(
                'static',
                'activitymodenote',
                '',
                '<div class="alert alert-info mb-0">'
                    . get_string($notemsgkey, 'local_stackmatheditor')
                    . '</div>'
            );
        }

        // Enabled section – always visible.
        $mform->addElement(
            'header',
            'enabledsection',
            get_string('configure_enabled_header', 'local_stackmatheditor')
        );
        $mform->setExpanded('enabledsection', true);

        if ($instancemode === 0) {
            // Globally forced off – read-only info, no checkbox.
            $mform->addElement(
                'static',
                'enabled_info',
                '',
                '<span class="badge badge-secondary bg-secondary px-2 py-1">'
                    . '<i class="fa fa-lock mr-1 me-1" aria-hidden="true"></i>'
                    . get_string('configure_enabled_locked_off', 'local_stackmatheditor')
                    . '</span>'
            );
        } else if ($instancemode === 1) {
            // Globally forced on – read-only info, no checkbox.
            $mform->addElement(
                'static',
                'enabled_info',
                '',
                '<span class="badge badge-success bg-success px-2 py-1">'
                    . '<i class="fa fa-lock mr-1 me-1" aria-hidden="true"></i>'
                    . get_string('configure_enabled_locked_on', 'local_stackmatheditor')
                    . '</span>'
            );
        } else {
            // Modes 2 and 3: override allowed – show editable checkbox.
            if ($mode === 'quiz') {
                $checkboxlabelkey = $isadaptivequiz
                    ? 'configure_enabled_checkboxlabel_adaptivequiz'
                    : 'configure_enabled_checkboxlabel_quiz';
            } else {
                $checkboxlabelkey = 'configure_enabled_checkboxlabel_question';
            }

            $mform->addElement(
                'advcheckbox',
                'enabled',
                get_string('configure_enabled_label', 'local_stackmatheditor'),
                get_string($checkboxlabelkey, 'local_stackmatheditor'),
                ['id' => 'id_sme_enabled'],
                [0, 1]
            );
            $mform->setType('enabled', PARAM_INT);
            $mform->addHelpButton(
                'enabled',
                'configure_enabled_label',
                'local_stackmatheditor'
            );

            // Context hint: show what the parent default is.
            $parenthint = ($instancemode === 3)
                ? get_string('configure_enabled_parenthint_on', 'local_stackmatheditor')
                : get_string('configure_enabled_parenthint_off', 'local_stackmatheditor');
            $mform->addElement(
                'static',
                'enabled_hint',
                '',
                '<small class="text-muted">'
                    . '<i class="fa fa-info-circle mr-1 me-1" aria-hidden="true"></i>'
                    . $parenthint
                    . '</small>'
            );
        }

        // The input methods (1.5). Not only in the override modes: with the editor on everywhere
        // (mode 1) a quiz or a question must still be able to take a method away. Mode 0 has no
        // editor, so there is nothing to choose.
        if ($instancemode !== 0) {
            $this->input_method_fields($customdata, $instancemode);
        }

        // Toolbar groups section.
        $mform->addElement(
            'header',
            'toolbarsection',
            get_string('setting_defaultgroups', 'local_stackmatheditor')
        );
        $mform->setExpanded('toolbarsection', true);

        /** @var \MoodleQuickForm_select $select */
        $select = $mform->addElement(
            'select',
            'groups',
            get_string('setting_defaultgroups', 'local_stackmatheditor'),
            $grouplabels
        );
        $select->setMultiple(true);
        $select->setSize(count($grouplabels));
        $mform->addHelpButton(
            'groups',
            'setting_defaultgroups',
            'local_stackmatheditor'
        );

        // The chooser limit. It only means something with a structured group, so the field
        // is disabled without one - visible, so that the dependency is visible too. An empty
        // value inherits from the level above.
        $mform->addElement(
            'text',
            'maxdimension',
            get_string('setting_maxstructureddimension', 'local_stackmatheditor'),
            ['size' => 4, 'id' => 'id_sme_maxdimension']
        );
        $mform->setType('maxdimension', PARAM_RAW_TRIMMED);
        $mform->addHelpButton('maxdimension', 'setting_maxstructureddimension', 'local_stackmatheditor');

        $this->variable_fields($customdata);

        // Editor for free-text answers (#108). Empty inherits from the level above.
        $mform->addElement(
            'select',
            'freetexteditor',
            get_string('setting_freetexteditor', 'local_stackmatheditor'),
            [
                '' => get_string('setting_freetexteditor_inherit', 'local_stackmatheditor'),
                \local_stackmatheditor\definitions::FREETEXT_EDITOR_FORMATTED =>
                    get_string('setting_freetexteditor_formatted', 'local_stackmatheditor'),
                \local_stackmatheditor\definitions::FREETEXT_EDITOR_TEXT =>
                    get_string('setting_freetexteditor_text', 'local_stackmatheditor'),
            ],
            ['id' => 'id_sme_freetexteditor']
        );
        $mform->setType('freetexteditor', PARAM_ALPHA);
        $mform->addHelpButton('freetexteditor', 'setting_freetexteditor', 'local_stackmatheditor');

        // Groups whose CAS packages this question does not load. The choice can still be
        // made and saved: the author configures the group now and loads the package afterwards.
        // Until then the group stays hidden from learners, and here is what to add.
        $dependencies = $customdata['dependencies'] ?? [];

        foreach ($dependencies as $key => $status) {
            if (!empty($status['available'])) {
                continue;
            }

            $label = $grouplabels[$key] ?? $key;
            $lines = [];

            if (!empty($status['unknown'])) {
                $lines[] = get_string('dependency_unknown', 'local_stackmatheditor');
            }

            foreach ($status['requirements'] as $requirement) {
                if (!empty($requirement['satisfied']) || $requirement['instruction'] === '') {
                    continue;
                }
                $lines[] = get_string(
                    'dependency_missing',
                    'local_stackmatheditor',
                    (object) [
                        'package'     => s($requirement['package']),
                        'instruction' => s($requirement['instruction']),
                    ]
                );
            }

            $mform->addElement(
                'static',
                'dependency_' . $key,
                \html_writer::span(
                    get_string('dependency_marker', 'local_stackmatheditor', s($label))
                ),
                \html_writer::div(
                    implode(\html_writer::empty_tag('br'), $lines),
                    'text-muted small'
                )
            );
        }

        // Input modes as a default of the activity (#148): one switch per mode, inherited from the
        // site, on, or explicitly normal. Questions and inputs can override it.
        if ($mode === 'quiz') {
            $mform->addElement(
                'header',
                'inputmodedefaultssection',
                get_string('inputmodedefaults', 'local_stackmatheditor')
            );
            $mform->setExpanded('inputmodedefaultssection', true);
            $site = $customdata['inputmodesite'] ?? \local_stackmatheditor\definitions::get_instance_input_mode_defaults();
            foreach (\local_stackmatheditor\definitions::input_modes() as $inputmode) {
                $sitevalue = $site[$inputmode] ?? \local_stackmatheditor\definitions::INPUT_MODE_NORMAL;
                $mform->addElement(
                    'select',
                    'inputmodedefault_' . $inputmode,
                    get_string('inputmodedefault_' . $inputmode, 'local_stackmatheditor'),
                    [
                        '' => get_string(
                            'inputmodedefault_inherit',
                            'local_stackmatheditor',
                            get_string('inputmode_name_' . $sitevalue, 'local_stackmatheditor')
                        ),
                        $inputmode => get_string('inputmode_name_' . $inputmode, 'local_stackmatheditor'),
                        \local_stackmatheditor\definitions::INPUT_MODE_NORMAL =>
                            get_string('inputmode_name_normal', 'local_stackmatheditor'),
                    ],
                    ['id' => 'id_sme_inputmodedefault_' . $inputmode]
                );
                $mform->setType('inputmodedefault_' . $inputmode, PARAM_ALPHA);
                $mform->addHelpButton('inputmodedefault_' . $inputmode, 'inputmodedefaults', 'local_stackmatheditor');
            }
        }

        // STACK input semantics. Read-only: STACK stores "insert stars" per input, and
        // that is where it is edited. The editor only makes the value visible where the toolbar
        // is configured.
        $semantics = $customdata['stacksemantics'] ?? ['inputs' => [], 'editurl' => null];

        if ($mode === 'question' && !empty($semantics['inputs'])) {
            $mform->addElement(
                'header',
                'stacksemanticssection',
                get_string('stacksemantics', 'local_stackmatheditor')
            );
            $mform->setExpanded('stacksemanticssection', true);

            foreach ($semantics['inputs'] as $index => $input) {
                $mform->addElement(
                    'static',
                    'stackinsertstars' . $index,
                    s($input['name']),
                    \html_writer::span(s($input['label']))
                );
                if (($input['subscripts'] ?? null) !== null) {
                    // STACK's consolidatesubscripts, shown like insert stars: read-only, edited in STACK (#126 AK03).
                    $mform->addElement(
                        'static',
                        'stacksubscripts' . $index,
                        '',
                        \html_writer::span(s($input['subscripts']), 'sme-stack-subscripts')
                    );
                }
                if (!empty($input['modes'])) {
                    // The author's contract for this input (#135, #136): inherited from the quiz or
                    // the site, said explicitly as "normal", or a mode (#148).
                    $info = $customdata['inputmodeinfo'][$input['name']] ?? null;
                    $options = ['' => $info
                        ? get_string('inputmode_inherit', 'local_stackmatheditor', self::mode_and_origin($info['inherited']))
                        : get_string('inputmode_none', 'local_stackmatheditor')];
                    $options[\local_stackmatheditor\definitions::INPUT_MODE_NORMAL] =
                        get_string('inputmode_normal', 'local_stackmatheditor');
                    foreach ($input['modes'] as $inputmode) {
                        $options[$inputmode] = get_string(
                            'inputmode_' . $inputmode,
                            'local_stackmatheditor',
                            s((string) ($input['template'] ?? ''))
                        );
                    }
                    $mform->addElement(
                        'select',
                        'inputmode_' . $input['name'],
                        get_string('inputmode', 'local_stackmatheditor'),
                        $options,
                        ['class' => 'sme-inputmode']
                    );
                    $mform->setType('inputmode_' . $input['name'], PARAM_ALPHA);
                    $mform->addHelpButton('inputmode_' . $input['name'], 'inputmode', 'local_stackmatheditor');
                    if ($info) {
                        // What applies now and which level says so (#148 AK03).
                        $mform->addElement(
                            'static',
                            'inputmodeeffective_' . $input['name'],
                            '',
                            \html_writer::span(
                                get_string(
                                    'inputmode_effective',
                                    'local_stackmatheditor',
                                    self::mode_and_origin($info['effective'])
                                ),
                                'text-muted sme-inputmode-effective'
                            )
                        );
                    }
                }
                if (!empty($input['missingwords'])) {
                    // Without these allowed words STACK answers every use of the button with
                    // "unknown function": the author has to add them in the question.
                    $mform->addElement(
                        'static',
                        'stackmissingwords' . $index,
                        '',
                        \html_writer::div(
                            get_string(
                                'stacksemantics_missingwords',
                                'local_stackmatheditor',
                                s(implode(', ', $input['missingwords']))
                            ),
                            'alert alert-warning mb-0 sme-missing-words'
                        )
                    );
                }
            }

            $mform->addElement(
                'static',
                'stacksemanticsnote',
                '',
                \html_writer::span(
                    get_string('stacksemantics_desc', 'local_stackmatheditor'),
                    'text-muted'
                )
            );

            if (!empty($semantics['editurl'])) {
                $mform->addElement(
                    'static',
                    'stacksemanticsedit',
                    '',
                    \html_writer::link(
                        $semantics['editurl'],
                        get_string('stacksemantics_edit', 'local_stackmatheditor')
                    )
                );
            }
        }

        // Buttons.
        $buttons   = [];
        $buttons[] = $mform->createElement(
            'submit',
            'submitbutton',
            get_string('save', 'local_stackmatheditor')
        );

        if (!empty($returnurl)) {
            $buttons[] = $mform->createElement(
                'cancel',
                'cancel',
                get_string('back', 'local_stackmatheditor')
            );
        }

        $mform->addGroup($buttons, 'buttonar', '', ' ', false);
        $mform->closeHeaderBefore('buttonar');
    }

    /**
     * Which input methods students may choose, and which one a field starts with (1.5).
     *
     * One checkbox for each method the level above allows; a level can only take away.
     *
     * @param mixed[] $customdata Form data of the controller.
     * @param int $instancemode Activation mode of the site.
     * @return void
     */
    private function input_method_fields(array $customdata, int $instancemode): void {
        $mform = $this->_form;
        $methods = $customdata['inputmethods'] ?? input_methods::labels();
        $fields = [];
        $first = true;
        foreach ($methods as $name => $label) {
            $field = 'inputmethod_' . $name;
            $mform->addElement(
                'advcheckbox',
                $field,
                $first ? get_string('configure_inputmethods', 'local_stackmatheditor') : '',
                s($label),
                ['id' => 'id_sme_' . $field],
                [0, 1]
            );
            $mform->setType($field, PARAM_INT);
            if ($first) {
                $mform->addHelpButton($field, 'configure_inputmethods', 'local_stackmatheditor');
                $first = false;
            }
            $fields[] = $field;
        }
        $mform->addElement(
            'select',
            'defaultmethod',
            get_string('setting_defaultmethod', 'local_stackmatheditor'),
            ['' => get_string('setting_freetexteditor_inherit', 'local_stackmatheditor')] + $methods,
            ['id' => 'id_sme_defaultmethod']
        );
        $mform->setType('defaultmethod', PARAM_ALPHANUM);
        $mform->addHelpButton('defaultmethod', 'setting_defaultmethod', 'local_stackmatheditor');
        $fields[] = 'defaultmethod';
        // Only where an activation checkbox exists: a rule against a field that is not on the form
        // disables the others for good.
        if ($instancemode === 2 || $instancemode === 3) {
            foreach ($fields as $field) {
                $mform->disabledIf($field, 'enabled', 'notchecked');
            }
        }
    }

    /**
     * The variables on the keys of an input method (1.5).
     *
     * @param mixed[] $customdata Form data of the controller.
     * @return void
     */
    private function variable_fields(array $customdata): void {
        $mform = $this->_form;
        foreach (array_keys(variables::LISTS) as $list) {
            $field = 'variables' . $list;
            $mform->addElement(
                'text',
                $field,
                get_string('setting_' . $field, 'local_stackmatheditor'),
                ['size' => 40, 'id' => 'id_sme_' . $field]
            );
            $mform->setType($field, PARAM_RAW_TRIMMED);
            $mform->addHelpButton($field, 'setting_variables', 'local_stackmatheditor');
        }
        // Read from the question, for who may edit it; nothing of it reaches the attempt page.
        $suggestions = $customdata['variablesuggestions'] ?? [];
        if ($suggestions) {
            $mform->addElement(
                'static',
                'variablesuggestions',
                '',
                \html_writer::span(
                    get_string('variables_suggestions', 'local_stackmatheditor', s(implode(', ', $suggestions))),
                    'text-muted small sme-variable-suggestions'
                )
            );
        }
    }

    /**
     * The values of the input mode strings for a resolved mode (#148).
     *
     * @param mixed[] $resolved The mode and its origin, as definitions::resolve_input_mode() gives them.
     * @return \stdClass The mode's name as "mode" and where it comes from as "origin".
     */
    private static function mode_and_origin(array $resolved): \stdClass {
        $mode = $resolved['mode'] ?? \local_stackmatheditor\definitions::INPUT_MODE_NORMAL;
        $values = new \stdClass();
        $values->mode = get_string('inputmode_name_' . $mode, 'local_stackmatheditor');
        $values->origin = get_string('inputmode_origin_' . $resolved['origin'], 'local_stackmatheditor');
        return $values;
    }

    /**
     * Refuse a dimension the plugin cannot honour.
     *
     * @param mixed[] $data Submitted data.
     * @param mixed[] $files Submitted files.
     * @return array<mixed> Errors by element name.
     */
    public function validation($data, $files) {
        $errors = parent::validation($data, $files);

        if (isset($data['maxdimension'])) {
            $error = \local_stackmatheditor\definitions::validate_max_dimension_input(
                (string) $data['maxdimension']
            );
            if ($error !== null) {
                $errors['maxdimension'] = get_string(
                    $error,
                    'local_stackmatheditor',
                    (object) [
                        'min' => \local_stackmatheditor\definitions::MIN_STRUCTURED_DIMENSION,
                        'max' => \local_stackmatheditor\definitions::MAX_STRUCTURED_DIMENSION,
                    ]
                );
            }
        }

        // At least one input method. Without the fields - the editor is off here - nothing is checked.
        $methods = array_filter(
            $data,
            static fn($name): bool => str_starts_with((string) $name, 'inputmethod_'),
            ARRAY_FILTER_USE_KEY
        );
        if ($methods && !array_filter($methods)) {
            $errors[array_key_first($methods)] = get_string('error_noinputmethod', 'local_stackmatheditor');
        }
        foreach (array_keys(variables::LISTS) as $list) {
            $problem = variables::problem((string) ($data['variables' . $list] ?? ''), $list);
            if ($problem !== null) {
                $errors['variables' . $list] = $problem;
            }
        }

        return $errors;
    }
}
