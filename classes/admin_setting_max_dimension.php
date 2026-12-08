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
 * The site-wide largest matrix/vector size, validated like the per-quiz field (#113).
 *
 * A plain PARAM_INT text field accepted 1, 0 or 40 and left it to the clamp when the value was
 * read. The same range as the configuration form applies now (definitions::
 * validate_max_dimension_input()): an administrator who types 40 is told so instead of getting
 * 20 without a word. A value stored before this check is still read through
 * definitions::clean_max_dimension(), which clamps it into the range.
 *
 * @package    local_stackmatheditor
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class admin_setting_max_dimension extends \admin_setting_configtext {
    /**
     * Validate the submitted value.
     *
     * @param string $data Submitted value.
     * @return bool|string True when valid, else the error message.
     */
    public function validate($data) {
        $raw = trim((string) $data);
        if ($raw === '') {
            // The site value has no level above it: empty is not "inherit" here.
            return get_string('error_maxdimension_range', 'local_stackmatheditor', [
                'min' => definitions::MIN_STRUCTURED_DIMENSION,
                'max' => definitions::MAX_STRUCTURED_DIMENSION,
            ]);
        }
        $error = definitions::validate_max_dimension_input($raw);
        if ($error !== null) {
            return get_string($error, 'local_stackmatheditor', [
                'min' => definitions::MIN_STRUCTURED_DIMENSION,
                'max' => definitions::MAX_STRUCTURED_DIMENSION,
            ]);
        }
        return true;
    }
}
