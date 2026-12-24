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
 * Jest configuration for the local_stackmatheditor AMD unit tests.
 *
 * The tests live in their own directory with their own package.json on purpose: a package.json
 * in the plugin root would make moodle-plugin-ci run an extra `npm install` inside the plugin
 * during every install step.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// SME_MQ_COVERAGE=1 (#132 AK01): the same run also instruments the shipped MathQuill bundle
// (mq_coverage_setup.js) into a counter of its own, written to coverage-mathquill/raw/;
// mathquill_fork_coverage.js reports the fork's changes from it. The plugin's report, minimum and
// lcov are not affected.
const fork = process.env.SME_MQ_COVERAGE === '1';

module.exports = {
    rootDir: __dirname,
    // #147: the ES modules and, for coverage, every source of amd/src, prepared once by Babel 8
    // (tests/jest/amd-transform) in plain Node before the tests run; amd_loader.js reads them.
    globalSetup: '<rootDir>/amd_prepare.js',
    setupFilesAfterEnv: fork ? ['<rootDir>/mq_coverage_setup.js'] : [],
    testEnvironment: 'node',
    testMatch: ['<rootDir>/**/*.test.js'],
    testPathIgnorePatterns: ['/node_modules/'],
    // `npm run coverage` (SME_JS_COVERAGE=1): amd_loader.js instruments every source it loads,
    // coverage_scope.test.js adds the sources no test loads with nothing covered (#132 AK02).
    // Jest's own instrumentation would add this directory's helpers (amd_loader.js); they are
    // test code, not part of the scope.
    coveragePathIgnorePatterns: ['/node_modules/', '<rootDir>/'],
    coverageDirectory: '<rootDir>/coverage',
    // lcov with repository-relative paths (amd/src/...), as the coverage service expects them.
    coverageReporters: ['json', 'json-summary', ['lcov', {projectRoot: require('path').resolve(__dirname, '..', '..')}],
        'cobertura', 'text', 'text-summary'],
    // #132: the 1.4 minimum for the plugin's JavaScript; a run below it fails.
    coverageThreshold: {
        global: {statements: 85, lines: 85, branches: 80},
    },
};
