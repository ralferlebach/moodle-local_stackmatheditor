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

namespace local_stackmatheditor\unit;

use advanced_testcase;
use local_stackmatheditor\output\page_helper;

/**
 * Unit tests for local_stackmatheditor\output\page_helper.
 *
 * @package    local_stackmatheditor
 * @covers     \local_stackmatheditor\output\page_helper
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class page_helper_test extends advanced_testcase {
    /**
     * What the browser reads back is what was given, whatever it contains, and no part of it is
     * markup in the page: the statement is ASCII without "<", so nothing can close the script.
     *
     * @group local_stackmatheditor_db
     */
    public function test_data_comes_back_unchanged_and_is_never_markup(): void {
        global $PAGE;
        $this->resetAfterTest();
        $this->setAdminUser();

        $data = [
            'endmarker' => '</script><script>alert(1)</script>',
            'comment' => '<!--<script>',
            'quotes' => "\"double\" 'single' \x60back\x60",
            'backslashes' => 'a\\b \\\\ \\" \\u003C \\n',
            'lines' => "one\ntwo\r\n\u{2028}\u{2029}\0",
            'unicode' => "äöü √ \u{1D4D0} \u{1F600}",
            'key </script>' => ['nested' => [1, 2.5, true, null, ['"' => '\\']]],
        ];
        page_helper::inject_json_element('sme-test-element', $data);

        $code = $PAGE->requires->get_end_code();
        $string = '("(?:[^"\\\\]|\\\\.)*")';
        $this->assertSame(1, preg_match("/el\\.id = {$string}; el\\.textContent = {$string};/", $code, $m));
        $this->assertMatchesRegularExpression('/^[\x20-\x7e]*$/', $m[0]);
        $this->assertStringNotContainsString('<', $m[0]);
        $this->assertSame('sme-test-element', json_decode($m[1], true, 512, JSON_THROW_ON_ERROR));
        // Twice, as the page does: the string literal, then JSON.parse() of the element's text.
        $text = json_decode($m[2], true, 512, JSON_THROW_ON_ERROR);
        $this->assertStringNotContainsString('<', $text);
        $this->assertSame($data, json_decode($text, true, 512, JSON_THROW_ON_ERROR));
    }

    /**
     * inject_json_element() must throw for un-serialisable data.
     */
    public function test_inject_throws_for_invalid_data(): void {
        // A resource cannot be JSON-encoded.
        $resource = fopen('php://memory', 'r');
        $this->expectException(\JsonException::class);
        try {
            page_helper::inject_json_element('test', $resource);
        } finally {
            fclose($resource);
        }
    }
}
