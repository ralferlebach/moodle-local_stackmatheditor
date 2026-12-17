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
 * The one Istanbul instrumentation of the shipped MathQuill bundle (#132).
 *
 * mq_coverage_setup.js runs the bundle instrumented so; mathquill_fork_coverage.js instruments it
 * the same way to know which statements, branches and functions a report of it must have, with
 * which spans and which hash - a report that differs is not a report of this bundle.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const path = require('path');

const BUNDLE = path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js');
const VARIABLE = '__smeMathQuillCoverage__';

/**
 * Instrument the bundle's source.
 *
 * @param {string} source The bundle's source.
 * @returns {{code: string, coverage: Object}} The instrumented code and its empty file coverage
 *     (statementMap, fnMap, branchMap, s, f, b, hash, _coverageSchema).
 */
function instrument(source) {
    const {createInstrumenter} = require(require.resolve('istanbul-lib-instrument', {paths: [__dirname]}));
    const instrumenter = createInstrumenter({coverageVariable: VARIABLE, esModules: false, compact: false});
    const code = instrumenter.instrumentSync(source, BUNDLE);
    const coverage = instrumenter.lastFileCoverage();
    // The hash and schema the instrumented code writes into every report of it (not part of
    // lastFileCoverage()).
    const hash = /\bvar hash = "([0-9a-f]+)"/.exec(code);
    const schema = /\b_coverageSchema: "([0-9a-f]+)"/.exec(code);
    if (!hash || !schema) {
        throw new Error('the instrumented bundle names no hash or coverage schema');
    }
    coverage.hash = hash[1];
    coverage._coverageSchema = schema[1];
    return {code: code, coverage: coverage};
}

module.exports = {BUNDLE, VARIABLE, instrument};
