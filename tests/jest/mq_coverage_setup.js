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
 * Coverage runs with SME_MQ_COVERAGE=1 (#132 AK01): the shipped MathQuill bundle, instrumented with
 * Istanbul, wherever a test reads it.
 *
 * The tests load thirdparty/mathquill/mathquill.js with fs.readFileSync and run it; here that one
 * read returns the instrumented bundle. Its counters go to a variable of their own
 * (__smeMathQuillCoverage__), not to the run's coverage: the plugin's figures, its minimum and the
 * report for the coverage service stay the plugin's. After each test file they are written to
 * coverage-mathquill/raw/ (one file per test file); mathquill_fork_coverage.js adds them up and
 * counts the lines the fork changed (mathquill_fork_changes.json). Nothing else is read
 * differently; without SME_MQ_COVERAGE this file is not part of the run (jest.config.js), and the
 * same single run measures both.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const BUNDLE = path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js');
const VARIABLE = '__smeMathQuillCoverage__';
const RAW = path.join(__dirname, 'coverage-mathquill', 'raw');
// Jest shares the fs module between the test files of a worker and runs this file for each of
// them: the original reader is kept once, never a reader this file already replaced.
const read = fs.smeOriginalReadFileSync || (fs.smeOriginalReadFileSync = fs.readFileSync);

/**
 * The instrumented bundle, made once per bundle content and kept in the temporary directory.
 *
 * @returns {string} Code.
 */
function instrumented() {
    const source = read.call(fs, BUNDLE, 'utf8');
    const hash = crypto.createHash('sha256').update(source).digest('hex');
    const cache = path.join(os.tmpdir(), `sme-mathquill-istanbul-${VARIABLE}-${hash}.js`);
    try {
        return read.call(fs, cache, 'utf8');
    } catch (e) {
        const {createInstrumenter} = require(require.resolve('istanbul-lib-instrument', {paths: [__dirname]}));
        // The bundle's licence header stays its first lines (docs_package_smoke_125 reads it).
        const header = (/^\/\*\*[\s\S]*?\*\/\n/.exec(source) || [''])[0];
        const code = header + createInstrumenter({coverageVariable: VARIABLE, esModules: false, compact: false})
            .instrumentSync(source, BUNDLE);
        fs.writeFileSync(cache + '.' + process.pid, code);
        fs.renameSync(cache + '.' + process.pid, cache);
        return code;
    }
}

fs.readFileSync = function(file, ...rest) {
    if (typeof file === 'string' && path.resolve(file) === BUNDLE) {
        const code = instrumented();
        const encoding = typeof rest[0] === 'string' ? rest[0] : (rest[0] && rest[0].encoding);
        return encoding ? code : Buffer.from(code);
    }
    return read.call(fs, file, ...rest);
};

afterAll(() => {
    const counters = globalThis[VARIABLE];
    if (!counters || !counters[BUNDLE]) {
        return;
    }
    fs.mkdirSync(RAW, {recursive: true});
    const name = path.basename(expect.getState().testPath || 'unknown') + '-' + process.pid + '-' + Date.now() + '.json';
    fs.writeFileSync(path.join(RAW, name), JSON.stringify({[BUNDLE]: counters[BUNDLE]}));
});
