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
 * Toolbar element definitions for STACK MathEditor.
 *
 * Each group has:
 *   - label:           Human-readable group name (resolved via get_string()).
 *   - default_enabled: Whether the group is enabled by default.
 *   - elements:        Array of button definitions.
 *
 * Each element has:
 *   - display:  Symbol or text shown on the button face.
 *   - tooltip:  Descriptive hover text (get_string() for natural language).
 *               Omit for buttons where display alone is self-explanatory
 *               (e.g. sin, cos, +, −).
 *   - label:    LaTeX string used as rendered button face when it contains
 *               a backslash. Plain symbols are redundant if display is set.
 *   - write:    MathQuill write() command (template with cursor placeholders).
 *   - cmd:      MathQuill cmd() command (inserts a single symbol/command).
 *
 * Tooltip priority in toolbar.js: tooltip > display > label > command.
 * Always set tooltip when display alone would not describe the button clearly.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class definitions {
    /** Short stored form of IMPLICIT_EXPLICIT_SINGLE (single-character variables). */
    const VAR_SINGLE = 'single';

    /** Short stored form of IMPLICIT_EXPLICIT_MULTI (multi-character variables). */
    const VAR_MULTI = 'multi';

    /** Explicit multiplication, assume single-character variables. */
    const IMPLICIT_EXPLICIT_SINGLE = 'explicit_single';

    /** Explicit multiplication, assume multi-character variables. */
    const IMPLICIT_EXPLICIT_MULTI = 'explicit_multi';

    /** Space separation, assume single-character variables. */
    const IMPLICIT_SPACE_SINGLE = 'space_single';

    /** Space separation, assume multi-character variables. */
    const IMPLICIT_SPACE_MULTI = 'space_multi';

    /** Leave untouched; STACK handles implicit multiplication. */
    const IMPLICIT_STACK = 'stack';

    /**
     * Normalise stored implicit multiplication mode values.
     *
     * Also accepts the short forms 'single' and 'multi', which map to the explicit modes.
     *
     * @param string $mode Raw mode.
     * @return string Normalised mode.
     */
    public static function normalise_implicit_mode(string $mode): string {
        return match ($mode) {
            self::VAR_SINGLE => self::IMPLICIT_EXPLICIT_SINGLE,
            self::VAR_MULTI => self::IMPLICIT_EXPLICIT_MULTI,
            self::IMPLICIT_EXPLICIT_SINGLE,
            self::IMPLICIT_EXPLICIT_MULTI,
            self::IMPLICIT_SPACE_SINGLE,
            self::IMPLICIT_SPACE_MULTI => $mode,
            default => self::IMPLICIT_STACK,
        };
    }

    /**
     * Return all element group definitions.
     *
     * Group labels and button tooltips containing natural language are resolved
     * through Moodle's get_string() so they are delivered in the current user
     * language. Pure mathematical symbols used as button faces stay as literals.
     *
     * @return array<mixed> Associative array keyed by group identifier.
     */
    public static function get_element_groups(): array {
        $p = 'local_stackmatheditor';

        return [

            // 0. What a keyboard has anyway (1.5): only an input method with keys of its own shows
            // these two groups. "keyboard" is that mark.
            'numbers' => [
                'label'           => get_string('group_numbers', $p),
                'default_enabled' => true,
                'keyboard'        => true,
                'elements'        => self::get_number_elements($p),
            ],
            'letters' => [
                'label'           => get_string('group_letters', $p),
                'default_enabled' => true,
                'keyboard'        => true,
                'elements'        => array_map(
                    static fn(string $letter): array => ['display' => $letter, 'write' => $letter],
                    range('a', 'z')
                ),
            ],

            // 1. Basic arithmetic.
            'basic_operators' => [
                'label'           => get_string('group_basic_operators', $p),
                'default_enabled' => true,
                'elements'        => [
                    ['display' => '+', 'write' => '+',
                        'tooltip' => get_string('btn_plus', $p)],
                    ['display' => '−', 'write' => '-',
                        'tooltip' => get_string('btn_minus', $p)],
                    ['display' => '·', 'cmd'   => '\\cdot',
                        'tooltip' => get_string('btn_cdot', $p)],
                    ['display' => '÷', 'cmd'   => '\\div',
                        'tooltip' => get_string('btn_div', $p)],
                    ['label'        => '\\frac{a}{b}', 'write' => '\\frac{}{}', 'left' => 2,
                        'display_html'  => '<sup>a</sup>&#x2044;<sub>b</sub>',
                        'tooltip'       => get_string('btn_fraction', $p)],
                    ['display' => '%', 'write' => '\\%',
                        'tooltip' => get_string('btn_percent', $p)],
                ],
            ],

            // 2. Powers and roots.
            'power_root' => [
                'label'           => get_string('group_power_root', $p),
                'default_enabled' => true,
                'elements'        => [
                    ['display' => "x\u{207F}", 'write' => '^{}', 'left' => 1,
                        'tooltip' => get_string('btn_power', $p)],
                    ['display' => "\u{221A}", 'write' => '\\sqrt{}', 'left' => 1,
                        'tooltip' => get_string('btn_sqrt', $p)],
                    ['display' => "ⁿ\u{221A}", 'write' => '\\nthroot{}{}', 'left' => 2,
                        'tooltip' => get_string('btn_nthroot', $p)],
                ],
            ],

            // 2b. Variable decorations (#126): an index on a variable. Its own group, off by default;
            // vector arrows stay with the vectors. Whether a typed digit becomes an index is STACK's
            // consolidatesubscripts option of the input, not this group: switching the group off
            // removes the button and nothing else.
            'variable_decorations' => [
                'label'           => get_string('group_variable_decorations', $p),
                'default_enabled' => false,
                'elements'        => [
                    ['display' => "x\u{2099}", 'write' => '_{}', 'left' => 1,
                        'tooltip' => get_string('btn_subscript', $p)],
                ],
            ],

            // 3. Exponential and logarithm.
            'exponential_log' => [
                'label'           => get_string('group_exponential_log', $p),
                'default_enabled' => true,
                'elements'        => [
                    ['display' => 'exp', 'write' => '\\exp\\left(\\right)',
                        'tooltip' => get_string('btn_exp', $p)],
                    ['display' => 'log', 'write' => '\\log\\left(\\right)',
                        'tooltip' => get_string('btn_log', $p)],
                    ['display' => 'ln', 'write' => '\\ln\\left(\\right)',
                        'tooltip' => get_string('btn_ln', $p)],
                ],
            ],

            // 4. Comparison operators.
            'comparators' => [
                'label'           => get_string('group_comparators', $p),
                'default_enabled' => true,
                'elements'        => [
                    ['display' => '=', 'write' => '=',
                        'tooltip' => get_string('btn_equal', $p)],
                    ['display' => '≠', 'cmd'   => '\\neq',
                        'tooltip' => get_string('btn_neq', $p)],
                    // No approximately-equal sign: Maxima has no such operator, and STACK
                    // rejects every answer that contains one (#96). It is not offered.
                    ['display' => '<', 'write' => '<',
                        'tooltip' => get_string('btn_less', $p)],
                    ['display' => '>', 'write' => '>',
                        'tooltip' => get_string('btn_greater', $p)],
                    ['display' => '≤', 'cmd'   => '\\leq',
                        'tooltip' => get_string('btn_leq', $p)],
                    ['display' => '≥', 'cmd'   => '\\geq',
                        'tooltip' => get_string('btn_geq', $p)],
                ],
            ],

            // 4b. Combinatorics (1.5). Off by default like every group a site did not have before.
            'combinatorics' => [
                'label'           => get_string('group_combinatorics', $p),
                'default_enabled' => false,
                'elements'        => [
                    ['display' => 'n!', 'write' => '!',
                        'tooltip' => get_string('btn_factorial', $p)],
                    ['display_html' => '(<sup>n</sup><sub>k</sub>)', 'display' => '(n k)',
                        'write' => '\\binom{}{}', 'left' => 2,
                        'tooltip' => get_string('btn_binomial', $p)],
                ],
            ],

            // 5. Absolute value, plus-minus.
            'absolute' => [
                'label'           => get_string('group_absolute', $p),
                'default_enabled' => true,
                'elements'        => [
                    ['display' => '|x|', 'write' => '\\left|\\right|',
                        'tooltip' => get_string('btn_abs', $p)],
                    ['display' => '±', 'cmd' => '\\pm',
                        'tooltip' => get_string('btn_pm', $p)],
                    ['display' => '∓', 'cmd' => '\\mp',
                        'tooltip' => get_string('btn_mp', $p)],
                ],
            ],

            // 6. Set theory.
            'set_theory' => [
                'label'           => get_string('group_set_theory', $p),
                'default_enabled' => false,
                'elements'        => [
                    ['display' => '∈', 'cmd'   => '\\in',
                        'tooltip' => get_string('btn_in', $p)],
                    ['display' => '∉', 'cmd'   => '\\notin',
                        'tooltip' => get_string('btn_notin', $p)],
                    ['display' => '∪', 'cmd'   => '\\cup',
                        'tooltip' => get_string('btn_cup', $p)],
                    ['display' => '∩', 'cmd'   => '\\cap',
                        'tooltip' => get_string('btn_cap', $p)],
                    ['display' => '∖', 'cmd'   => '\\setminus',
                        'tooltip' => get_string('btn_setminus', $p)],
                    ['display' => '⊆', 'cmd'   => '\\subseteq',
                        'tooltip' => get_string('btn_subseteq', $p)],
                    ['display' => '⊇', 'cmd'   => '\\supseteq',
                        'tooltip' => get_string('btn_supseteq', $p)],
                    ['display' => '⊂', 'cmd'   => '\\subset',
                        'tooltip' => get_string('btn_subset', $p)],
                    ['display' => '⊃', 'cmd'   => '\\supset',
                        'tooltip' => get_string('btn_supset', $p)],
                ],
            ],

            // 7. Logic.
            'logic' => [
                'label'           => get_string('group_logic', $p),
                'default_enabled' => false,
                'elements'        => [
                    ['display' => '¬', 'cmd' => '\\neg',
                        'tooltip' => get_string('btn_neg', $p)],
                    ['display' => '∧', 'cmd' => '\\land',
                        'tooltip' => get_string('btn_logical_and', $p)],
                    ['display' => '∨', 'cmd' => '\\lor',
                        'tooltip' => get_string('btn_logical_or', $p)],
                    ['display' => '⇒', 'cmd' => '\\Rightarrow',
                        'tooltip' => get_string('btn_implies', $p)],
                    ['display' => '⇐', 'cmd' => '\\Leftarrow',
                        'tooltip' => get_string('btn_impliedby', $p)],
                    ['display' => '⇔', 'cmd' => '\\Leftrightarrow',
                        'tooltip' => get_string('btn_iff', $p)],
                ],
            ],

            // Differential calculus: three structured templates, canonical ∂ (diff(...) does
            // not record d vs. ∂). The operand bracket is part of the template; the cursor
            // starts inside it. The total order is checked against the denominator orders.
            'differential_operators' => [
                'label'           => get_string('group_differential_operators', $p),
                'default_enabled' => false,
                'elements'        => [
                    ['display' => '∂/∂x', 'write' => '\\frac{\\partial}{\\partial x}\\left(\\right)', 'left' => 1,
                        'tooltip' => get_string('btn_partial', $p)],
                    ['display' => '∂ⁿ/∂xⁿ', 'write' => '\\frac{\\partial^{2}}{\\partial x^{2}}\\left(\\right)', 'left' => 1,
                        'tooltip' => get_string('btn_partial_n', $p)],
                    ['display' => '∂²/∂x∂y',
                        'write' => '\\frac{\\partial^{2}}{\\partial x\\partial y}\\left(\\right)', 'left' => 1,
                        'tooltip' => get_string('btn_partial_mixed', $p)],
                ],
            ],

            // Integral calculus: one structured template - limits (leave empty for an
            // indefinite integral), integrand in brackets, atomic variable after d. The cursor
            // starts in the integrand. The contour integral has no STACK semantics and is not
            // offered.
            'integral_operators' => [
                'label'           => get_string('group_integral_operators', $p),
                'default_enabled' => false,
                'elements'        => [
                    ['display' => '∫', 'write' => '\\int_{}^{}\\left(\\right)\\mathrm{d}x', 'left' => 5,
                        'tooltip' => get_string('btn_integral', $p)],
                ],
            ],

            // 8. Brackets.
            'brackets' => [
                'label'           => get_string('group_brackets', $p),
                'default_enabled' => true,
                'elements'        => [
                    ['display' => '( )', 'write' => '\\left(\\right)',
                        'tooltip' => get_string('btn_round_brackets', $p)],
                    ['display' => '[ ]', 'write' => '\\left[\\right]',
                        'tooltip' => get_string('btn_square_brackets', $p)],
                    ['display' => '{ }', 'write' => '\\left\\{\\right\\}',
                        'tooltip' => get_string('btn_curly_brackets', $p)],
                ],
            ],

            // 9. Mathematical constants.
            'constants_math' => [
                'label'           => get_string('group_constants_math', $p),
                'default_enabled' => true,
                'elements'        => [
                    ['display' => 'π', 'cmd'   => '\\pi',
                        'tooltip' => get_string('btn_pi', $p)],
                    ['display' => '∞', 'cmd'   => '\\infty',
                        'tooltip' => get_string('btn_infty', $p)],
                    ['display' => 'e', 'write' => '\\mathrm{e}',
                        'tooltip' => get_string('btn_euler', $p)],
                    ['display' => 'i', 'write' => '\\mathrm{i}',
                        'tooltip' => get_string('btn_imaginary', $p)],
                ],
            ],

            // 11. Geometry.
            'geometry' => [
                'label'           => get_string('group_geometry', $p),
                'default_enabled' => false,
                // Distance, Angle and Length come from STACK's own geometry.mac: core,
                // so the group is available wherever STACK is.
                'requires'        => [
                    ['type' => 'stack_core', 'package' => 'geometry.mac'],
                ],
                'elements'        => array_merge(self::get_geometry_elements($p), [
                    ['label'   => '\\overline{AB}', 'write' => '\\overline{}', 'left' => 1,
                        'display' => 'AB̅',
                        'tooltip' => get_string('btn_overline', $p)],
                    // The degree sign, the bare angle symbol and the perpendicular sign have no
                    // Maxima counterpart - "90circ", "angle" and "a perp b" are not expressions
                    // The angle itself is among the structured entries above.
                ]),
            ],

            // 12. Trigonometry.
            'trigonometry' => [
                'label'           => get_string('group_trigonometry', $p),
                'default_enabled' => true,
                'elements'        => [
                    ['display' => 'sin', 'write' => '\\sin\\left(\\right)',
                        'tooltip' => get_string('btn_sin', $p)],
                    ['display' => 'cos', 'write' => '\\cos\\left(\\right)',
                        'tooltip' => get_string('btn_cos', $p)],
                    ['display' => 'tan', 'write' => '\\tan\\left(\\right)',
                        'tooltip' => get_string('btn_tan', $p)],
                    ['display' => 'asin', 'write' => '\\arcsin\\left(\\right)',
                        'tooltip' => get_string('btn_arcsin', $p)],
                    ['display' => 'acos', 'write' => '\\arccos\\left(\\right)',
                        'tooltip' => get_string('btn_arccos', $p)],
                    ['display' => 'atan', 'write' => '\\arctan\\left(\\right)',
                        'tooltip' => get_string('btn_arctan', $p)],
                ],
            ],

            // 15. Vectors.
            // 15b. Vector products: their own group, because the cross product needs Maxima's
            // vect package and the arrow, the dot and the norm do not. The group is not rendered
            // where the question does not load that package.
            'vector_products' => [
                'label'           => get_string('group_vector_products', $p),
                'default_enabled' => false,
                'requires'        => [
                    ['type' => 'maxima_share', 'package' => 'vect'],
                ],
                'elements'        => [
                    [
                        'display'  => '×',
                        'semantic' => 'crossproduct',
                        'cmd'      => '\\times',
                        'tooltip'  => get_string('btn_cross', $p),
                    ],
                ],
            ],

            'vector_operators' => [
                'label'           => get_string('group_vector_operators', $p),
                'default_enabled' => false,
                // The cross product is not here: LaTeX's times sign is multiplication, and
                // Maxima needs express(a ~ b) from the vect package for a cross product.
                'elements'        => self::get_vector_elements($p),
            ],

            // 17. Vector differential.
            'vector_differential' => [
                'label'           => get_string('group_vector_differential', $p),
                'default_enabled' => false,
                // The vect package provides grad, div and curl, and they need express().
                'requires'        => [
                    ['type' => 'maxima_share', 'package' => 'vect'],
                ],
                'elements'        => self::get_differential_operator_elements($p),
            ],

            // 18. Matrices.
            'matrix_operators' => [
                'label'           => get_string('group_matrix_operators', $p),
                'default_enabled' => false,
                'elements'        => [
                    [
                        'display' => '[⋮] ▾',
                        'popup'   => 'matrix',
                        'tooltip' => get_string('btn_matrix_popup', $p),
                    ],
                    [
                        'display' => '(a⋮b) ▾',
                        'popup'   => 'vector',
                        'tooltip' => get_string('btn_vector_popup', $p),
                    ],
                    [
                        'display' => 'det',
                        'write'   => '\\det\\left(\\right)',
                        'left'    => 1,
                        'tooltip' => get_string('btn_determinant', $p),
                    ],
                    [
                        'display' => 'ident',
                        'write'   => '\\operatorname{ident}\\left(\\right)',
                        'left'    => 1,
                        'tooltip' => get_string('btn_unity_matrix', $p),
                    ],
                    [
                        'display' => 'Aᵀ',
                        'write'   => '\\operatorname{transpose}\\left(\\right)',
                        'left'    => 1,
                        'tooltip' => get_string('btn_transpose', $p),
                    ],
                    // A* and A-dagger are not here: "A^(*)" is not an expression Maxima
                    // accepts, and there is no verified mapping for them.
                ],
            ],

            // 21. Greek letters (lowercase).
            'greek_lower' => [
                'label'           => get_string('group_greek_lower', $p),
                'default_enabled' => true,
                'elements'        => [
                    ['display' => 'α', 'cmd' => '\\alpha', 'tooltip' => get_string('btn_alpha', $p)],
                    ['display' => 'β', 'cmd' => '\\beta', 'tooltip' => get_string('btn_beta', $p)],
                    ['display' => 'γ', 'cmd' => '\\gamma', 'tooltip' => get_string('btn_gamma', $p)],
                    ['display' => 'δ', 'cmd' => '\\delta', 'tooltip' => get_string('btn_delta', $p)],
                    ['display' => 'ε', 'cmd' => '\\epsilon', 'tooltip' => get_string('btn_epsilon', $p)],
                    ['display' => 'ζ', 'cmd' => '\\zeta', 'tooltip' => get_string('btn_zeta', $p)],
                    ['display' => 'η', 'cmd' => '\\eta', 'tooltip' => get_string('btn_eta', $p)],
                    ['display' => 'θ', 'cmd' => '\\theta', 'tooltip' => get_string('btn_theta', $p)],
                    ['display' => 'ι', 'cmd' => '\\iota', 'tooltip' => get_string('btn_iota', $p)],
                    ['display' => 'κ', 'cmd' => '\\kappa', 'tooltip' => get_string('btn_kappa', $p)],
                    ['display' => 'λ', 'cmd' => '\\lambda', 'tooltip' => get_string('btn_lambda', $p)],
                    ['display' => 'μ', 'cmd' => '\\mu', 'tooltip' => get_string('btn_mu', $p)],
                    ['display' => 'ν', 'cmd' => '\\nu', 'tooltip' => get_string('btn_nu', $p)],
                    ['display' => 'ξ', 'cmd' => '\\xi', 'tooltip' => get_string('btn_xi', $p)],
                    ['display' => 'ο', 'write' => 'o', 'tooltip' => get_string('btn_omicron', $p)],
                    ['display' => 'π', 'cmd' => '\\pi', 'tooltip' => get_string('btn_pi_greek', $p)],
                    ['display' => 'ρ', 'cmd' => '\\rho', 'tooltip' => get_string('btn_rho', $p)],
                    ['display' => 'σ', 'cmd' => '\\sigma', 'tooltip' => get_string('btn_sigma', $p)],
                    ['display' => 'τ', 'cmd' => '\\tau', 'tooltip' => get_string('btn_tau', $p)],
                    ['display' => 'υ', 'cmd' => '\\upsilon', 'tooltip' => get_string('btn_upsilon', $p)],
                    ['display' => 'φ', 'cmd' => '\\phi', 'tooltip' => get_string('btn_phi', $p)],
                    ['display' => 'χ', 'cmd' => '\\chi', 'tooltip' => get_string('btn_chi', $p)],
                    ['display' => 'ψ', 'cmd' => '\\psi', 'tooltip' => get_string('btn_psi', $p)],
                    ['display' => 'ω', 'cmd' => '\\omega', 'tooltip' => get_string('btn_omega', $p)],
                ],
            ],

            // 22. Greek letters (uppercase).
            'greek_upper' => [
                'label'           => get_string('group_greek_upper', $p),
                'default_enabled' => true,
                'elements'        => [
                    ['display' => 'Α', 'write' => 'A', 'tooltip' => get_string('btn_Alpha', $p)],
                    ['display' => 'Β', 'write' => 'B', 'tooltip' => get_string('btn_Beta', $p)],
                    ['display' => 'Γ', 'cmd'   => '\\Gamma', 'tooltip' => get_string('btn_Gamma', $p)],
                    ['display' => 'Δ', 'cmd'   => '\\Delta', 'tooltip' => get_string('btn_Delta', $p)],
                    ['display' => 'Ε', 'write' => 'E', 'tooltip' => get_string('btn_Epsilon', $p)],
                    ['display' => 'Ζ', 'write' => 'Z', 'tooltip' => get_string('btn_Zeta', $p)],
                    ['display' => 'Η', 'write' => 'H', 'tooltip' => get_string('btn_Eta', $p)],
                    ['display' => 'Θ', 'cmd'   => '\\Theta', 'tooltip' => get_string('btn_Theta', $p)],
                    ['display' => 'Ι', 'write' => 'I', 'tooltip' => get_string('btn_Iota', $p)],
                    ['display' => 'Κ', 'write' => 'K', 'tooltip' => get_string('btn_Kappa', $p)],
                    ['display' => 'Λ', 'cmd'   => '\\Lambda', 'tooltip' => get_string('btn_Lambda', $p)],
                    ['display' => 'Μ', 'write' => 'M', 'tooltip' => get_string('btn_Mu', $p)],
                    ['display' => 'Ν', 'write' => 'N', 'tooltip' => get_string('btn_Nu', $p)],
                    ['display' => 'Ξ', 'cmd'   => '\\Xi', 'tooltip' => get_string('btn_Xi', $p)],
                    ['display' => 'Ο', 'write' => 'O', 'tooltip' => get_string('btn_Omicron', $p)],
                    ['display' => 'Π', 'cmd'   => '\\Pi', 'tooltip' => get_string('btn_Pi', $p)],
                    ['display' => 'Ρ', 'write' => 'P', 'tooltip' => get_string('btn_Rho', $p)],
                    ['display' => 'Σ', 'cmd'   => '\\Sigma', 'tooltip' => get_string('btn_Sigma', $p)],
                    ['display' => 'Τ', 'write' => 'T', 'tooltip' => get_string('btn_Tau', $p)],
                    ['display' => 'Υ', 'cmd'   => '\\Upsilon', 'tooltip' => get_string('btn_Upsilon', $p)],
                    ['display' => 'Φ', 'cmd'   => '\\Phi', 'tooltip' => get_string('btn_Phi', $p)],
                    ['display' => 'Χ', 'write' => 'X', 'tooltip' => get_string('btn_Chi', $p)],
                    ['display' => 'Ψ', 'cmd'   => '\\Psi', 'tooltip' => get_string('btn_Psi', $p)],
                    ['display' => 'Ω', 'cmd'   => '\\Omega', 'tooltip' => get_string('btn_Omega', $p)],
                ],
            ],

        ];
    }

    /**
     * Return all known function names for tex2max/max2tex conversion.
     *
     * @return array<mixed> List of function name strings.
     */
    public static function get_functions(): array {
        return [
            'sin', 'cos', 'tan',
            'arcsin', 'arccos', 'arctan',
            'asin', 'acos', 'atan',
            'sinh', 'cosh', 'tanh',
            'exp', 'log', 'ln',
            'sqrt', 'abs',
        ];
    }

    /**
     * Return all known Maxima constant names.
     *
     * @return array<mixed> List of constant strings.
     */
    public static function get_constants(): array {
        return ['pi', 'inf', 'minf', 'true', 'false'];
    }

    /**
     * Return operator symbols used in tex2max conversion.
     *
     * @return array<mixed> List of operator strings.
     */
    public static function get_operators(): array {
        return ['*', '/', '+', '-'];
    }

    /**
     * Return comparison operator LaTeX commands.
     *
     * @return array<mixed> List of LaTeX comparison strings.
     */
    public static function get_comparison(): array {
        return ['=', '\\neq', '\\leq', '\\geq', '<', '>', '\\approx'];
    }

    /**
     * Return Greek letter names used for variable detection.
     *
     * @return array<mixed> List of Greek letter name strings.
     */
    public static function get_greek(): array {
        return [
            'alpha', 'beta', 'gamma', 'delta',
            'epsilon', 'zeta', 'eta', 'theta',
            'iota', 'kappa', 'lambda', 'mu',
            'nu', 'xi', 'pi', 'rho',
            'sigma', 'tau', 'upsilon', 'phi',
            'chi', 'psi', 'omega',
            'Gamma', 'Delta', 'Theta', 'Lambda',
            'Xi', 'Pi', 'Sigma', 'Upsilon',
            'Phi', 'Psi', 'Omega',
        ];
    }

    /**
     * Return SI and common unit abbreviations for the units input type.
     *
     * @return array<mixed> List of unit abbreviation strings.
     */
    public static function get_units(): array {
        return [
            'm', 'km', 'cm', 'mm', 'nm', 'um',
            'kg', 'g', 'mg', 'ug',
            's', 'ms', 'us', 'ns', 'min', 'hr',
            'N', 'kN', 'mN',
            'Pa', 'kPa', 'MPa', 'GPa', 'bar', 'mbar',
            'J', 'kJ', 'MJ', 'eV', 'keV', 'MeV',
            'W', 'kW', 'MW',
            'A', 'mA', 'uA',
            'V', 'kV', 'mV',
            'C', 'F', 'uF', 'nF', 'pF',
            'Ohm', 'kOhm', 'MOhm',
            'H', 'mH', 'uH',
            'T', 'mT', 'Hz', 'kHz', 'MHz', 'GHz',
            'mol', 'K', 'cd', 'lm', 'lx',
        ];
    }

    /**
     * Return display symbols for units (maps abbreviation to Unicode symbol).
     *
     * @return array<mixed> Unit abbreviation => display symbol string.
     */
    public static function get_unit_symbols(): array {
        return [
            'm' => 'm', 'km' => 'km', 'cm' => 'cm',
            'mm' => 'mm', 'nm' => 'nm', 'um' => 'µm',
            'kg' => 'kg', 'g' => 'g', 'mg' => 'mg',
            'ug' => 'µg',
            's' => 's', 'ms' => 'ms', 'us' => 'µs',
            'ns' => 'ns', 'min' => 'min', 'hr' => 'h',
            'N' => 'N', 'kN' => 'kN', 'mN' => 'mN',
            'Pa' => 'Pa', 'kPa' => 'kPa', 'MPa' => 'MPa',
            'GPa' => 'GPa', 'bar' => 'bar', 'mbar' => 'mbar',
            'J' => 'J', 'kJ' => 'kJ', 'MJ' => 'MJ',
            'eV' => 'eV', 'keV' => 'keV', 'MeV' => 'MeV',
            'W' => 'W', 'kW' => 'kW', 'MW' => 'MW',
            'A' => 'A', 'mA' => 'mA', 'uA' => 'µA',
            'V' => 'V', 'kV' => 'kV', 'mV' => 'mV',
            'C' => 'C',
            'F' => 'F', 'uF' => 'µF', 'nF' => 'nF',
            'pF' => 'pF',
            'Ohm' => 'Ω', 'kOhm' => 'kΩ', 'MOhm' => 'MΩ',
            'H' => 'H', 'mH' => 'mH', 'uH' => 'µH',
            'T' => 'T', 'mT' => 'mT',
            'Hz' => 'Hz', 'kHz' => 'kHz', 'MHz' => 'MHz',
            'GHz' => 'GHz',
            'mol' => 'mol', 'K' => 'K',
            'cd' => 'cd', 'lm' => 'lm', 'lx' => 'lx',
        ];
    }

    /**
     * Return function names for LaTeX-to-Maxima detection.
     *
     * @return array<mixed> List of function name strings.
     */
    public static function get_function_names(): array {
        return [
            'sin', 'cos', 'tan',
            'arcsin', 'arccos', 'arctan',
            'sinh', 'cosh', 'tanh',
            'exp', 'log', 'ln',
            'sqrt', 'abs', 'sgn',
            // Complete-token functions: max(x,y) and min(x,y) are function calls,
            // while max inside Umax or argmax is just part of the identifier.
            'max', 'min',
            // Structural operators: without them, "det" and "norm" are split into single
            // variables by implicit multiplication ("d*e*t").
            'det', 'determinant', 'norm', 'transpose',
        ];
    }

    /**
     * Return reserved Maxima keywords.
     *
     * @return array<mixed> List of reserved word strings.
     */
    public static function get_reserved_words(): array {
        return [
            'if', 'then', 'else', 'elseif',
            'and', 'or', 'not',
            'true', 'false',
            'do', 'for', 'while', 'unless',
            'thru', 'step', 'in',
            'inf', 'minf',
        ];
    }

    /**
     * Return names treated as percent-prefixed constants in Maxima.
     *
     * @return array<mixed> List of percent-constant strings (including % prefix).
     */
    public static function get_percent_constants(): array {
        return ['%pi', '%e', '%i', '%phi', '%gamma'];
    }

    /**
     * Language strings the editor needs synchronously (accessible names of its controls).
     *
     * @return array<mixed> Map string key => text in the current language.
     */
    public static function get_js_strings(): array {
        $keys = [
            'aria_add_line',
            'aria_add_line_below',
            'aria_add_row',
            'aria_formula_input',
            'aria_remove_row',
            'aria_remove_step',
            'freetext_apply',
            'freetext_aslatex',
            'freetext_cancel',
            'freetext_cannotopen',
            'freetext_changed',
            'freetext_cutsregion',
            'freetext_edit',
            'freetext_formatted_toolbar',
            'freetext_held_notstorable',
            'freetext_held_toolong',
            'freetext_insert',
            'freetext_insert_block',
            'freetext_inserted',
            'freetext_kept_changed',
            'freetext_kept_conflict',
            'freetext_kept_external',
            'freetext_kept_failed',
            'freetext_kept_lossy',
            'freetext_mode_formatted',
            'freetext_mode_text',
            'freetext_notregion',
            'freetext_notstorable',
            'freetext_notstorable_nocopy',
            'freetext_panel',
            'freetext_proceeded_notstorable',
            'freetext_proceeded_toolong',
            'freetext_reason_notstorable',
            'freetext_reason_toolong',
            'freetext_removed',
            'freetext_restored',
            'freetext_restored_aid',
            'freetext_restored_notstorable',
            'freetext_restored_toolong',
            'freetext_switch_held_notstorable',
            'freetext_switch_held_toolong',
            'freetext_toolbar',
            'freetext_toolong',
            'freetext_toolong_nocopy',
            'freetext_unsaved',
            'freetext_unsupported',
            'freetext_updated',
            'hold_dialog_back',
            'hold_dialog_continue',
            'hold_dialog_empty',
            'hold_dialog_intro',
            'hold_dialog_nocopy',
            'hold_dialog_question',
            'hold_dialog_question_unnamed',
            'hold_dialog_saved',
            'hold_dialog_switch',
            'hold_dialog_title',
            'resize_confirm',
            'structure_target_gone',
            'structure_too_large',
            'subscripts_hint',
            'subscripts_hint_singlechar',
            'subscripts_hint_unknown',
            'lines_hint_textarea',
            'lines_hint_equiv',
            'lines_hint_systems',
            'chain_hint',
            'inputmethod_choice',
            'inputmethod_failed',
            'inputmethod_none',
            'mount_failed',
            'proposal_apply',
            'proposal_discard',
            'proposal_empty',
            'proposal_title',
            'proposal_unsure',
            'toggle_editor',
            'toggle_editor_off',
            'toggle_editor_on',
        ];
        $strings = [];
        foreach ($keys as $key) {
            $strings[$key] = get_string($key, 'local_stackmatheditor');
        }
        return $strings;
    }

    /**
     * The digits and both decimal marks. Which mark STACK reads is the question's setting; the editor
     * converts it as it does for a typed one.
     *
     * @param string $p Component for the strings.
     * @return array<mixed>[] Elements.
     */
    private static function get_number_elements(string $p): array {
        $elements = array_map(
            static fn(int $digit): array => ['display' => (string) $digit, 'write' => (string) $digit],
            range(0, 9)
        );
        $elements[] = ['display' => ',', 'write' => ',', 'tooltip' => get_string('btn_comma', $p)];
        $elements[] = ['display' => '.', 'write' => '.', 'tooltip' => get_string('btn_point', $p)];
        return $elements;
    }

    /**
     * Toolbar entries for vector operations.
     *
     * Only what the converter can map: the arrow is decoration and disappears, the dot is
     * multiplication. The norm needs a Maxima function, so its button appears only once the site
     * has named one - without that, the double bar would become abs(), a different function.
     *
     * @param string $p Plugin component name for get_string().
     * @return array<mixed> Toolbar elements.
     */
    private static function get_vector_elements(string $p): array {
        $elements = [
            [
                'label'   => '\\vec{v}',
                'write'   => '\\vec{}',
                'left'    => 1,
                'display' => 'v⃗',
                'tooltip' => get_string('btn_vec', $p),
            ],
            [
                'display' => '·',
                'cmd'     => '\\cdot',
                'tooltip' => get_string('btn_cdot', $p),
            ],
        ];

        if (self::get_norm_function() !== '') {
            $elements[] = [
                'display' => '‖v‖',
                // MathQuill parses the double bar only as \lVert ... \rVert; \left\| is dropped
                // without a trace, and the button would write nothing.
                'write'   => '\\left\\lVert \\right\\rVert ',
                'left'    => 1,
                'tooltip' => get_string('btn_norm', $p),
            ];
        }

        return $elements;
    }

    /**
     * Toolbar entries for elementary geometry.
     *
     * School notation on the surface, STACK's geometry.mac underneath. Only the constructs with
     * a documented STACK counterpart are offered: a point is a list of coordinates, a distance
     * is Distance(A,B), an angle is Angle(A,B,C). A segment, ray, line, circle or sphere has no
     * STACK type, and this plugin does not invent one.
     *
     * @param string $p Plugin component name for get_string().
     * @return array<mixed> Toolbar elements.
     */
    private static function get_geometry_elements(string $p): array {
        $separator = self::get_coordinate_separator();

        return [
            [
                'display' => 'P(x' . $separator . 'y)',
                'semantic' => 'point2d',
                'write'   => '\\left(' . $separator . '\\right)',
                'left'    => 3,
                'tooltip' => get_string('btn_point_2d', $p),
            ],
            [
                'display' => 'P(x' . $separator . 'y' . $separator . 'z)',
                'semantic' => 'point3d',
                'write'   => '\\left(' . $separator . $separator . '\\right)',
                'left'    => 5,
                'tooltip' => get_string('btn_point_3d', $p),
            ],
            [
                'display' => 'd(A,B)',
                'semantic' => 'distance',
                'write'   => 'd\\left(,\\right)',
                'left'    => 3,
                'tooltip' => get_string('btn_distance', $p),
            ],
            [
                'display' => "\u{2220}ABC",
                'semantic' => 'angle',
                'write'   => '\\angle ',
                'tooltip' => get_string('btn_angle_object', $p),
            ],
            [
                'display' => '|AB|',
                'semantic' => 'segmentlength',
                'write'   => '\\left|\\overline{}\\right|',
                'left'    => 2,
                'tooltip' => get_string('btn_segment_length', $p),
            ],
        ];
    }

    /**
     * Separator between the coordinates of a point.
     *
     * Display only: it changes what a student sees and types, never the meaning. STACK receives
     * a list either way.
     *
     * @return string One of "|", ";" or ",".
     */
    public static function get_coordinate_separator(): string {
        $value = (string) get_config('local_stackmatheditor', 'coordinateseparator');

        return in_array($value, ['|', ';', ','], true) ? $value : '|';
    }

    /**
     * Toolbar entries for the vector differential operators.
     *
     * A LaTeX symbol is not a CAS operation. Maxima has no gradient, divergence or curl that
     * works everywhere: those functions live in the vect package, need express() and depend on
     * the coordinate system, and whether a given STACK installation provides them - or a question
     * defines its own - cannot be decided here. The CAS name therefore comes from a setting, and
     * an operator without one is not offered at all, rather than producing an expression the CAS
     * will reject.
     *
     * "rot" is the German label for what Maxima calls curl; the UI name never becomes the CAS
     * name.
     *
     * @param string $p Plugin component name for get_string().
     * @return array<mixed> Toolbar elements, possibly empty.
     */
    private static function get_differential_operator_elements(string $p): array {
        $operators = [
            'gradient' => [
                'display' => 'grad',
                'latex'   => '\\operatorname{grad}',
                'tooltip' => get_string('btn_grad', $p),
            ],
            'divergence' => [
                'display' => 'div',
                'latex'   => '\\operatorname{div}',
                'tooltip' => get_string('btn_div_op', $p),
            ],
            'curl' => [
                'display' => 'rot',
                'latex'   => '\\operatorname{rot}',
                'tooltip' => get_string('btn_rot', $p),
            ],
            'laplacian' => [
                'display' => 'Δ',
                'latex'   => '\\Delta',
                'tooltip' => get_string('btn_laplacian', $p),
            ],
        ];

        $configured = self::get_differential_operators();
        $elements   = [];

        foreach ($operators as $semantic => $operator) {
            if (($configured[$semantic] ?? '') === '') {
                continue;
            }
            $elements[] = [
                'display'  => $operator['display'],
                'semantic' => $semantic,
                // The operand belongs to the template: the cursor lands inside the brackets.
                'write'    => $operator['latex'] . '\\left(\\right)',
                'left'     => 1,
                'tooltip'  => $operator['tooltip'],
            ];
        }

        return $elements;
    }

    /**
     * CAS function names for the differential operators, from the site settings.
     *
     * An empty value means the operator is not available on this site.
     *
     * @return array<mixed> Semantic id => Maxima function name.
     */
    public static function get_differential_operators(): array {
        $operators = [];

        foreach (['gradient', 'divergence', 'curl', 'laplacian'] as $semantic) {
            $value = trim((string) get_config('local_stackmatheditor', 'diffop' . $semantic));
            $operators[$semantic] = preg_match('/^[a-z_][a-z0-9_]*$/i', $value) ? $value : '';
        }

        return $operators;
    }

    /**
     * Every button the toolbar offers, with the LaTeX it writes.
     *
     * The catalogue behind the contract test: a visible button has to have a mapping, and the
     * mapping is the template - not the label, which is why no language strings are in here.
     *
     * @return array<mixed> List of buttons with group, display, kind, template and semantic id.
     */
    public static function export_button_catalogue(): array {
        $catalogue = [];

        foreach (self::get_element_groups() as $key => $group) {
            foreach ($group['elements'] ?? [] as $element) {
                // What a button does is one of these keys; none would be a button that does nothing.
                $kinds = array_intersect(['write', 'cmd', 'popup'], array_keys($element));
                $kind = $kinds ? reset($kinds) : 'unknown';

                $catalogue[] = [
                    'group'    => $key,
                    'display'  => (string) ($element['display'] ?? ''),
                    'kind'     => $kind,
                    'template' => (string) ($element[$kind] ?? ''),
                    'semantic' => (string) ($element['semantic'] ?? ''),
                    'left'     => (int) ($element['left'] ?? 0),
                ];
            }
        }

        return $catalogue;
    }

    /**
     * CAS words the enabled buttons write that STACK accepts from a student only when allowed.
     *
     * STACK rejects a function name it does not know in a student answer unless the input lists
     * it under "Allowed words". The geometry functions, the norm and the differential operators
     * are such names: a question that offers their buttons without allowing them gets an
     * "unknown function" message for every answer that uses one (#96).
     *
     * @param mixed[] $config Configuration: group key => enabled.
     * @return array<mixed> Sorted list of words.
     */
    public static function get_required_words(array $config): array {
        $diffops = self::get_differential_operators();
        $words = [];

        foreach (self::export_button_catalogue() as $button) {
            if (empty($config[$button['group']])) {
                continue;
            }
            $semantic = $button['semantic'];
            $segment = $button['group'] === 'geometry' && $button['template'] === '\\overline{}';
            if ($segment || in_array($semantic, ['distance', 'segmentlength'], true)) {
                $words[] = 'Distance';
            } else if ($semantic === 'angle') {
                $words[] = 'Angle';
            } else if (strpos($button['template'], '\\lVert') !== false) {
                $words[] = self::get_norm_function();
            } else if (($diffops[$semantic] ?? '') !== '') {
                $words[] = $diffops[$semantic];
            }
        }

        $words = array_values(array_unique(array_filter($words, static fn($word): bool => (string) $word !== '')));
        sort($words);
        return $words;
    }

    /**
     * Smallest value the dimension setting accepts.
     */
    public const MIN_STRUCTURED_DIMENSION = 2;

    /**
     * Largest value the dimension setting accepts.
     */
    public const MAX_STRUCTURED_DIMENSION = 20;

    /**
     * Default when nothing is configured anywhere.
     *
     * The value the plugin has always used, so an upgrade changes nothing.
     */
    public const DEFAULT_STRUCTURED_DIMENSION = 5;

    /**
     * Free-text answers are edited in the formatted editor (#108): bold, italic, lists and
     * formula objects, written back to STACK as Markdown with AsciiMath formulas.
     */
    public const FREETEXT_EDITOR_FORMATTED = 'formatted';

    /**
     * Free-text answers stay a plain textarea; formulas are inserted region by region (#107).
     */
    public const FREETEXT_EDITOR_TEXT = 'text';

    /**
     * An input mode (#135): lines of a STACK textarea answer that join parenthesised equations
     * with "and" or "nounand" are one state of an equation system - one row with a sub-row per
     * equation, written back as one line "(e1)nounand(e2)".
     */
    public const INPUT_MODE_SYSTEMS = 'systems';

    /**
     * An input mode (#136): the start of a calculation the author gives as the syntax hint of an
     * algebraic input ("w = a - b =") is completed by the student; STACK gets "w = result", and the
     * unchanged start is no answer.
     */
    public const INPUT_MODE_CHAIN = 'chain';

    /**
     * No input mode, said explicitly (#148): a level that stores it switches off what a level
     * above would give the input. Not storing anything inherits.
     */
    public const INPUT_MODE_NORMAL = 'normal';

    /** Where an input's mode comes from (#148): its question's own setting. */
    public const INPUT_MODE_FROM_QUESTION = 'question';

    /** Where an input's mode comes from (#148): the default of the quiz (or adaptive quiz). */
    public const INPUT_MODE_FROM_QUIZ = 'quiz';

    /** Where an input's mode comes from (#148): the site default. */
    public const INPUT_MODE_FROM_SITE = 'site';

    /**
     * The input modes, each the setting of one kind of input (#148): "systems" for textarea
     * inputs, "chain" for algebraic inputs whose syntax hint is the start of a calculation.
     *
     * @return string[] INPUT_MODE_SYSTEMS, INPUT_MODE_CHAIN.
     */
    public static function input_modes(): array {
        return [self::INPUT_MODE_SYSTEMS, self::INPUT_MODE_CHAIN];
    }

    /**
     * Read the stored input modes of a question (#135, #136, #148): input name => mode.
     *
     * Only modes this build knows, "normal" (explicitly none, #148) and names STACK can have;
     * anything else is left out, which inherits.
     *
     * @param mixed $value Stored value.
     * @return array<string, string> Input name => INPUT_MODE_* constant (or INPUT_MODE_NORMAL).
     */
    public static function clean_input_modes($value): array {
        $modes = [];
        if (!is_array($value)) {
            return $modes;
        }
        $known = array_merge(self::input_modes(), [self::INPUT_MODE_NORMAL]);
        foreach ($value as $name => $mode) {
            if (
                is_string($name) && preg_match('/^[A-Za-z][A-Za-z0-9_]{0,31}$/', $name)
                    && in_array($mode, $known, true)
            ) {
                $modes[$name] = $mode;
            }
        }
        ksort($modes);
        return $modes;
    }

    /**
     * Read stored input mode defaults (#148): mode => the mode itself (on) or INPUT_MODE_NORMAL.
     *
     * The quiz level stores one value per mode; a mode it says nothing about inherits from the
     * site. Anything else - another mode under a key, an unknown key - is left out.
     *
     * @param mixed $value Stored value.
     * @return array<string, string> INPUT_MODE_SYSTEMS/CHAIN => that mode or INPUT_MODE_NORMAL.
     */
    public static function clean_input_mode_defaults($value): array {
        $defaults = [];
        if (!is_array($value)) {
            return $defaults;
        }
        foreach (self::input_modes() as $mode) {
            $stored = $value[$mode] ?? null;
            if ($stored === $mode || $stored === self::INPUT_MODE_NORMAL) {
                $defaults[$mode] = $stored;
            }
        }
        return $defaults;
    }

    /**
     * The site defaults of the input modes (#148), from the plugin settings.
     *
     * A site that never saved them - and every value but the mode itself - is "normal": the
     * behaviour before #148.
     *
     * @return array<string, string> INPUT_MODE_SYSTEMS/CHAIN => that mode or INPUT_MODE_NORMAL.
     */
    public static function get_instance_input_mode_defaults(): array {
        $defaults = [];
        foreach (self::input_modes() as $mode) {
            $defaults[$mode] = get_config('local_stackmatheditor', 'inputmode_' . $mode) === $mode
                ? $mode : self::INPUT_MODE_NORMAL;
        }
        return $defaults;
    }

    /**
     * The mode that applies to one input, and where it comes from (#148).
     *
     * The most specific level that says something wins: the input's own setting, then the quiz
     * default for the input's kind, then the site default. "normal" is something to say - it
     * switches the level above off for this input. Only a mode the input's contract allows
     * (stack_inputs::get_input_contracts() of the shown question version) can apply; a stored
     * own mode the contract no longer allows says nothing, and the input inherits.
     *
     * @param string[] $allowed Modes the input's contract allows.
     * @param string|null $own The input's own setting (a mode, INPUT_MODE_NORMAL or null).
     * @param string[] $quiz Quiz defaults, mode => value (clean_input_mode_defaults()).
     * @param string[] $site Site defaults, mode => value (get_instance_input_mode_defaults()).
     * @return array{mode: ?string, origin: string} The mode (null: normal) and INPUT_MODE_FROM_*.
     */
    public static function resolve_input_mode(array $allowed, ?string $own, array $quiz, array $site): array {
        if ($own === self::INPUT_MODE_NORMAL) {
            return ['mode' => null, 'origin' => self::INPUT_MODE_FROM_QUESTION];
        }
        if ($own !== null && in_array($own, $allowed, true)) {
            return ['mode' => $own, 'origin' => self::INPUT_MODE_FROM_QUESTION];
        }
        foreach ($allowed as $mode) {
            if (isset($quiz[$mode])) {
                return [
                    'mode' => $quiz[$mode] === $mode ? $mode : null,
                    'origin' => self::INPUT_MODE_FROM_QUIZ,
                ];
            }
            if (($site[$mode] ?? null) === $mode) {
                return ['mode' => $mode, 'origin' => self::INPUT_MODE_FROM_SITE];
            }
        }
        return ['mode' => null, 'origin' => self::INPUT_MODE_FROM_SITE];
    }

    /**
     * Whether a level could give any input a mode (#148): some default of the quiz or the site
     * is on. Without one, and without own settings, a page needs no contracts at all.
     *
     * @param string[] $quiz Quiz defaults, mode => value (clean_input_mode_defaults()).
     * @param string[] $site Site defaults, mode => value (get_instance_input_mode_defaults()).
     * @return bool True when a default switches a mode on.
     */
    public static function input_mode_defaults_on(array $quiz, array $site): bool {
        foreach (self::input_modes() as $mode) {
            $value = $quiz[$mode] ?? ($site[$mode] ?? self::INPUT_MODE_NORMAL);
            if ($value === $mode) {
                return true;
            }
        }
        return false;
    }

    /**
     * Read a stored free-text editor choice, or null when the level said nothing.
     *
     * @param mixed $value Stored value.
     * @return string|null One of the FREETEXT_EDITOR_* constants, or null.
     */
    public static function clean_freetext_editor($value): ?string {
        if ($value === self::FREETEXT_EDITOR_FORMATTED || $value === self::FREETEXT_EDITOR_TEXT) {
            return $value;
        }
        return null;
    }

    /**
     * Site default for the free-text editor.
     *
     * A site that never saved the setting gets the formatted editor - where the optional
     * TinyMCE adapter is not installed, the runtime falls back to the plain textarea anyway.
     *
     * @return string One of the FREETEXT_EDITOR_* constants.
     */
    public static function get_instance_freetext_editor(): string {
        return self::clean_freetext_editor(get_config('local_stackmatheditor', 'freetexteditor'))
            ?? self::FREETEXT_EDITOR_FORMATTED;
    }

    /**
     * Read a stored dimension, or null when there is none.
     *
     * 0, null and '' are not dimensions - they mean the level said nothing, and the question has
     * to be passed up. Anything outside the range is clamped rather than discarded: a value that
     * once was valid should not silently disable a chooser.
     *
     * @param mixed $value Stored value.
     * @return int|null Usable dimension, or null.
     */
    public static function clean_max_dimension($value): ?int {
        if ($value === null || $value === '' || $value === false) {
            return null;
        }

        $number = (int) $value;
        if ($number <= 0) {
            return null;
        }

        return max(
            self::MIN_STRUCTURED_DIMENSION,
            min(self::MAX_STRUCTURED_DIMENSION, $number)
        );
    }

    /**
     * Validate what a teacher typed into the dimension field.
     *
     * Different from clean_max_dimension(), and deliberately so: a stored value is read as
     * generously as possible, because it is already there and something once meant it. A value
     * being typed now is checked strictly - silently turning 40 into 20 would tell the author
     * their input was accepted as given.
     *
     * @param string $raw Raw form input.
     * @return string|null Error string identifier, or null when the value is acceptable.
     */
    public static function validate_max_dimension_input(string $raw): ?string {
        $value = trim($raw);

        if ($value === '') {
            // Empty means inherit, which is always allowed.
            return null;
        }

        if (!preg_match('/^\d+$/', $value)) {
            return 'error_maxdimension_number';
        }

        $number = (int) $value;
        if (
            $number < self::MIN_STRUCTURED_DIMENSION
                || $number > self::MAX_STRUCTURED_DIMENSION
        ) {
            return 'error_maxdimension_range';
        }

        return null;
    }

    /**
     * The limits of the matrix and vector choosers, for the browser.
     *
     * @return array<mixed> min, max and default size.
     */
    public static function get_structured_dimension_contract(): array {
        return [
            'min' => self::MIN_STRUCTURED_DIMENSION,
            'max' => self::MAX_STRUCTURED_DIMENSION,
            'default' => self::DEFAULT_STRUCTURED_DIMENSION,
        ];
    }

    /**
     * The site-wide maximum.
     *
     * @return int Dimension between MIN_STRUCTURED_DIMENSION and MAX_STRUCTURED_DIMENSION.
     */
    public static function get_instance_max_dimension(): int {
        $value = self::clean_max_dimension(
            get_config('local_stackmatheditor', 'maxstructureddimension')
        );

        return $value ?? self::DEFAULT_STRUCTURED_DIMENSION;
    }

    /**
     * Labels for the matrix and vector popups.
     *
     * The popup runs in JavaScript and cannot call get_string(), so the strings travel with the
     * definitions export.
     *
     * @return array<mixed> Map of label keys to translated strings.
     */
    public static function get_popup_strings(): array {
        $p = 'local_stackmatheditor';

        return [
            'matrixTitle'    => get_string('popup_matrix_title', $p),
            'vectorTitle'    => get_string('popup_vector_title', $p),
            'size'           => get_string('popup_matrix_size', $p),
            'dimension'      => get_string('popup_dimension', $p),
            'orientation'    => get_string('popup_orientation', $p),
            'rowVector'      => get_string('popup_row_vector', $p),
            'columnVector'   => get_string('popup_column_vector', $p),
            'vectorSize'     => get_string('popup_vector_size', $p),
        ];
    }

    /**
     * How a one-row or one-column matrix is written to Maxima.
     *
     * 'matrix' keeps matrix([a,b,c]); 'list' writes [a,b,c], which is what STACK questions whose
     * model answer is a list expect. The orientation of a vector is not part of a list, so the
     * setting also decides how a list is drawn again on pre-fill.
     *
     * @return string Either 'matrix' or 'list'.
     */
    public static function get_vector_format(): string {
        $value = get_config('local_stackmatheditor', 'vectorformat');

        return $value === 'list' ? 'list' : 'matrix';
    }

    /**
     * Name of the Maxima function a norm is written to.
     *
     * Maxima has no norm function that covers both vectors and matrices, so the name is a
     * setting: question authors define it in the question variables (e.g. norm(v) :=
     * sqrt(v . v)) and enter the same name here. An empty setting - the default since build
     * 2026122700 (#171) - or one that is no function name follows the vector format. A name a site
     * has stored counts as it is, "norm" too, whoever wrote it.
     *
     * @return string Maxima function name.
     */
    public static function get_norm_function(): string {
        $value = trim((string)get_config('local_stackmatheditor', 'normfunction'));

        if ($value === '' || !preg_match('/^[a-z_][a-z0-9_]*$/i', $value)) {
            // The default follows the vector format, because the two have to fit: STACK's own
            // Length() takes a list and refuses a matrix, so it is only the right answer where
            // vectors are written as lists. With matrix vectors there is no function in STACK
            // that does this, and the question has to define one - "norm" is the conventional
            // name for it.
            return self::get_vector_format() === 'list' ? 'Length' : 'norm';
        }

        return $value;
    }

    /**
     * Export all definitions as a data structure for JSON encoding.
     *
     * Called by mathjax_injector to pass definitions to JavaScript modules.
     *
     * @return array<mixed> Nested data structure suitable for json_encode().
     */
    public static function export_for_js(): array {
        return [
            'elementGroups'    => self::get_element_groups(),
            'functions'        => self::get_functions(),
            'constants'        => self::get_constants(),
            'operators'        => self::get_operators(),
            'comparison'       => self::get_comparison(),
            'greek'            => self::get_greek(),
            'units'            => self::get_units(),
            'unitSymbols'      => self::get_unit_symbols(),
            'functionNames'    => self::get_function_names(),
            'reservedWords'    => self::get_reserved_words(),
            'percentConstants' => self::get_percent_constants(),
            'usePercentPi'     => (bool)(int)get_config('local_stackmatheditor', 'usepercentpi'),
            'vectorFormat'     => self::get_vector_format(),
            'popupStrings'     => self::get_popup_strings(),
            'diffOps'          => self::get_differential_operators(),
            'coordinateSeparator' => self::get_coordinate_separator(),
            'pointNotation'    => (bool)(int)get_config(
                'local_stackmatheditor',
                'pointnotation'
            ),
            'normFunction'     => self::get_norm_function(),
            // The one dimension contract of the matrix and vector choosers (#113): the client
            // takes its limits from here instead of keeping constants of its own.
            'structuredDimension' => self::get_structured_dimension_contract(),
            // Accessible names of the editor's own controls, needed synchronously on page load.
            'strings'          => self::get_js_strings(),
        ];
    }

    /**
     * Return group labels with up to three example button faces for the settings UI.
     *
     * Used to populate the multi-select on the admin settings page and the
     * configure form, giving teachers a preview of what each group contains.
     *
     * @return array<mixed> Group key => label string (with examples appended).
     */
    public static function get_group_labels_with_examples(): array {
        $groups = self::get_element_groups();
        $result = [];
        foreach ($groups as $key => $group) {
            $label    = $group['label'] ?? $key;
            $examples = [];
            $count    = 0;
            foreach (($group['elements'] ?? []) as $el) {
                if ($count >= 3) {
                    $examples[] = '…';
                    break;
                }
                $examples[] = $el['display'] ?? $el['label'] ?? '';
                $count++;
            }
            if (!empty($examples)) {
                $label .= ' (' . implode(', ', $examples) . ')';
            }
            $result[$key] = $label;
        }
        return $result;
    }

    /**
     * Return only the default enabled state for each group.
     *
     * @return array<mixed> Group key => bool.
     */
    public static function get_default_enabled(): array {
        $result = [];
        foreach (self::get_element_groups() as $key => $group) {
            $result[$key] = (bool) ($group['default_enabled'] ?? false);
        }
        return $result;
    }
}
