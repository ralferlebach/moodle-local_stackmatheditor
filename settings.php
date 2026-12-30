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
 * Plugin settings for local_stackmatheditor.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

if ($hassiteconfig) {
    $settings = new admin_settingpage(
        'local_stackmatheditor',
        get_string('pluginname', 'local_stackmatheditor')
    );

    // Global enabled mode (0-3).
    $settings->add(new admin_setting_configselect(
        'local_stackmatheditor/enabled',
        get_string('setting_enabled', 'local_stackmatheditor'),
        get_string('setting_enabled_desc', 'local_stackmatheditor'),
        1,
        [
            0 => get_string('enabled_mode_0', 'local_stackmatheditor'),
            1 => get_string('enabled_mode_1', 'local_stackmatheditor'),
            2 => get_string('enabled_mode_2', 'local_stackmatheditor'),
            3 => get_string('enabled_mode_3', 'local_stackmatheditor'),
        ]
    ));

    // Use percent-pi notation (%pi) instead of plain pi.
    $settings->add(new admin_setting_configcheckbox(
        'local_stackmatheditor/usepercentpi',
        get_string('setting_usepercentpi', 'local_stackmatheditor'),
        get_string('setting_usepercentpi_desc', 'local_stackmatheditor'),
        '0'
    ));

    // How a one-row or one-column matrix is written to Maxima.
    $settings->add(new admin_setting_configselect(
        'local_stackmatheditor/vectorformat',
        get_string('setting_vectorformat', 'local_stackmatheditor'),
        get_string('setting_vectorformat_desc', 'local_stackmatheditor'),
        'matrix',
        [
            'matrix' => get_string('setting_vectorformat_matrix', 'local_stackmatheditor'),
            'list'   => get_string('setting_vectorformat_list', 'local_stackmatheditor'),
        ]
    ));

    // Maxima function a norm is written to; empty: the one that fits the vector format (#171).
    $settings->add(new admin_setting_configtext(
        'local_stackmatheditor/normfunction',
        get_string('setting_normfunction', 'local_stackmatheditor'),
        get_string('setting_normfunction_desc', 'local_stackmatheditor'),
        '',
        PARAM_ALPHANUMEXT
    ));

    // Largest structure the matrix and vector choosers offer. Only has an effect where
    // one of those groups is active; the value is kept either way.
    // Validated against the same range as the configuration form (#113).
    $settings->add(new \local_stackmatheditor\admin_setting_max_dimension(
        'local_stackmatheditor/maxstructureddimension',
        get_string('setting_maxstructureddimension', 'local_stackmatheditor'),
        get_string('setting_maxstructureddimension_desc', 'local_stackmatheditor'),
        (string) \local_stackmatheditor\definitions::DEFAULT_STRUCTURED_DIMENSION,
        PARAM_INT
    ));

    // Editor for STACK free-text answers (#108). "formatted" uses Moodle's TinyMCE (with this plugin's
    // own TinyMCE component); where TinyMCE is not available, the plain textarea with formula regions
    // (#107) is used.
    $settings->add(new admin_setting_configselect(
        'local_stackmatheditor/freetexteditor',
        get_string('setting_freetexteditor', 'local_stackmatheditor'),
        get_string('setting_freetexteditor_desc', 'local_stackmatheditor'),
        \local_stackmatheditor\definitions::FREETEXT_EDITOR_FORMATTED,
        [
            \local_stackmatheditor\definitions::FREETEXT_EDITOR_FORMATTED =>
                get_string('setting_freetexteditor_formatted', 'local_stackmatheditor'),
            \local_stackmatheditor\definitions::FREETEXT_EDITOR_TEXT =>
                get_string('setting_freetexteditor_text', 'local_stackmatheditor'),
        ]
    ));

    // Input modes (#135, #136) as site defaults (#148): for every input whose contract allows the
    // mode, unless the quiz or the input says otherwise. "normal" - the default on installation
    // and upgrade - is the behaviour without the setting.
    $settings->add(new admin_setting_configselect(
        'local_stackmatheditor/inputmode_systems',
        get_string('setting_inputmode_systems', 'local_stackmatheditor'),
        get_string('setting_inputmode_systems_desc', 'local_stackmatheditor'),
        \local_stackmatheditor\definitions::INPUT_MODE_NORMAL,
        [
            \local_stackmatheditor\definitions::INPUT_MODE_NORMAL => get_string('inputmode_name_normal', 'local_stackmatheditor'),
            \local_stackmatheditor\definitions::INPUT_MODE_SYSTEMS => get_string('inputmode_name_systems', 'local_stackmatheditor'),
        ]
    ));
    $settings->add(new admin_setting_configselect(
        'local_stackmatheditor/inputmode_chain',
        get_string('setting_inputmode_chain', 'local_stackmatheditor'),
        get_string('setting_inputmode_chain_desc', 'local_stackmatheditor'),
        \local_stackmatheditor\definitions::INPUT_MODE_NORMAL,
        [
            \local_stackmatheditor\definitions::INPUT_MODE_NORMAL => get_string('inputmode_name_normal', 'local_stackmatheditor'),
            \local_stackmatheditor\definitions::INPUT_MODE_CHAIN => get_string('inputmode_name_chain', 'local_stackmatheditor'),
        ]
    ));

    // The input methods students may choose from (1.5), and the one a field starts with. Subordinate
    // to the activation above: with no editor there is nothing to choose.
    $inputmethodlabels = \local_stackmatheditor\input_methods::labels();
    $settings->add(new \local_stackmatheditor\admin_setting_input_methods(
        'local_stackmatheditor/allowedmethods',
        get_string('setting_allowedmethods', 'local_stackmatheditor'),
        get_string('setting_allowedmethods_desc', 'local_stackmatheditor'),
        array_fill_keys(\local_stackmatheditor\input_methods::SITE_DEFAULT, 1),
        $inputmethodlabels
    ));
    $settings->add(new admin_setting_configselect(
        'local_stackmatheditor/defaultmethod',
        get_string('setting_defaultmethod', 'local_stackmatheditor'),
        get_string('setting_defaultmethod_desc', 'local_stackmatheditor'),
        \local_stackmatheditor\input_methods::SOFTKEYBOARD,
        $inputmethodlabels
    ));

    // The variables on the keys of an input method (1.5).
    foreach (array_keys(\local_stackmatheditor\variables::LISTS) as $variablelist) {
        $settings->add(new \local_stackmatheditor\admin_setting_variables(
            'local_stackmatheditor/variables' . $variablelist,
            get_string('setting_variables' . $variablelist, 'local_stackmatheditor'),
            get_string('setting_variables' . $variablelist . '_desc', 'local_stackmatheditor'),
            '',
            PARAM_RAW_TRIMMED
        ));
    }

    // CAS function names for the differential operators. Empty means the operator is not
    // offered: Maxima's gradient, divergence and curl live in the vect package and depend on the
    // coordinate system, so the name has to come from whoever knows this installation.
    foreach (['gradient', 'divergence', 'curl', 'laplacian'] as $smediffop) {
        $settings->add(new admin_setting_configtext(
            'local_stackmatheditor/diffop' . $smediffop,
            get_string('setting_diffop_' . $smediffop, 'local_stackmatheditor'),
            get_string('setting_diffop_' . $smediffop . '_desc', 'local_stackmatheditor'),
            '',
            PARAM_ALPHANUMEXT
        ));
    }

    // Page types of further question-engine consumers. The editor already runs on the
    // pages it knows; this is for a module it does not.
    $settings->add(new admin_setting_configtextarea(
        'local_stackmatheditor/extrapagetypes',
        get_string('setting_extrapagetypes', 'local_stackmatheditor'),
        get_string('setting_extrapagetypes_desc', 'local_stackmatheditor'),
        '',
        PARAM_RAW
    ));

    // Coordinate separator for points. Display only.
    $settings->add(new admin_setting_configselect(
        'local_stackmatheditor/coordinateseparator',
        get_string('setting_coordinateseparator', 'local_stackmatheditor'),
        get_string('setting_coordinateseparator_desc', 'local_stackmatheditor'),
        '|',
        ['|' => 'P(2 | 3)', ';' => 'P(2; 3)', ',' => 'P(2, 3)']
    ));

    // Whether a stored list is drawn as a point again.
    $settings->add(new admin_setting_configcheckbox(
        'local_stackmatheditor/pointnotation',
        get_string('setting_pointnotation', 'local_stackmatheditor'),
        get_string('setting_pointnotation_desc', 'local_stackmatheditor'),
        '0'
    ));

    // Default element groups multiselect.
    $grouplabels = \local_stackmatheditor\definitions::get_group_labels_with_examples();
    $groups      = \local_stackmatheditor\definitions::get_element_groups();

    $defaultselected = [];
    foreach ($groups as $key => $group) {
        if ($group['default_enabled']) {
            $defaultselected[] = $key;
        }
    }

    $settings->add(new \local_stackmatheditor\admin_setting_multiselect_sized(
        'local_stackmatheditor/default_groups',
        get_string('setting_defaultgroups', 'local_stackmatheditor'),
        get_string('setting_defaultgroups_desc', 'local_stackmatheditor'),
        $defaultselected,
        $grouplabels
    ));

    $ADMIN->add('localplugins', $settings);
}
