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
 * #132 AK01/AK02: the JavaScript coverage scope is every source file in amd/src.
 *
 * Under `npm run coverage` this file puts each source into the report with nothing covered:
 * it registers the file's Istanbul counters (the same instrumentation amd_loader.js uses) without
 * running any of its code. Jest merges the counters of all test files, so a source some test runs
 * gets that test's hits, and a source no test runs stays at 0 % - it cannot drop out of the
 * report. Outside coverage runs the file only checks the inventory itself.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const {registerUnrun, SOURCES, MODULES, INPUT_METHODS, fileOf} = require('./amd_loader');

describe('JavaScript coverage scope (#132)', () => {
    test('the scope is every .js file in amd/src, nothing else', () => {
        const onDisk = fs.readdirSync(path.join(__dirname, '..', '..', 'amd', 'src'))
            .filter((f) => f.endsWith('.js')).sort();
        expect(SOURCES).toEqual(onDisk);
        expect(onDisk.length).toBeGreaterThan(30);
    });

    test('and every module of every input method (1.5): none can stay out of the tests unseen', () => {
        const input = path.join(__dirname, '..', '..', 'input');
        const onDisk = fs.readdirSync(input).flatMap((name) => fs.readdirSync(path.join(input, name, 'amd', 'src'))
            .filter((f) => f.endsWith('.js')).map((f) => path.join(input, name, 'amd', 'src', f)));
        expect(INPUT_METHODS).toEqual(expect.arrayContaining(['flick', 'softkeyboard']));
        expect(MODULES.slice(SOURCES.length).map(fileOf).sort()).toEqual(onDisk.sort());
    });

    test('in a coverage run, every source is in the report with its own counters at zero', () => {
        if (process.env.SME_JS_COVERAGE !== '1') {
            // Plain runs instrument nothing; there is no report to fill.
            expect(globalThis.__coverage__).toBeUndefined();
            return;
        }
        const registered = registerUnrun();
        expect(registered.length).toBe(MODULES.length);
        for (const file of registered) {
            const data = globalThis.__coverage__[file];
            expect(Object.keys(data.statementMap).length).toBeGreaterThan(0);
            expect(Object.values(data.s).every((n) => n === 0)).toBe(true);
            expect(Object.values(data.f).every((n) => n === 0)).toBe(true);
            expect(Object.values(data.b).every((arms) => arms.every((n) => n === 0))).toBe(true);
        }
    });
});
