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
 * Playwright configuration for the local_stackmatheditor browser tests.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {defineConfig} = require('@playwright/test');
const profiles = require('./profiles');

// Which specs this run executes is the profile's (profiles.js: default, firefox, webkit, legacy,
// xkb, nvda, plugins; SME_PROFILE, or the older SME_PLUGINS / SME_NVDA / SME_XKB_DISPLAY switches).
// run-summary.js checks the run against the same profile, so the two cannot disagree (PW-5).
// - The screen reader suite (#69) needs NVDA on Windows, a visible browser and a worker of its
//   own: a11y-nvda.yml, profile nvda.
// - plugins/ needs the optional plugins on the site (mod_geogebra, R5): profile plugins, after
//   plugins/seed-plugins.php.
// - keyboard-xkb.spec.js types with a real X keyboard layout (#106): profile xkb, started by
//   tests/release/xkb/run-xkb.sh on an X display with that layout; without the display it fails.
// The default profile runs in two parts in CI (SME_SHARD, profiles.js); without SME_SHARD a run
// executes the whole profile.
const profile = profiles.current(process.env);
const MEDIA_ALL = process.env.SME_MEDIA === 'all';
const files = profiles.testMatch(profile, __dirname, profiles.shard(profile, process.env));

module.exports = defineConfig({
    testDir: '.',
    testMatch: files,
    // A site switch an interrupted run left behind is put back before any test (global-setup.js).
    globalSetup: require.resolve('./global-setup.js'),
    projects: profile === 'nvda' ? [
        {
            name: 'nvda',
            use: {headless: false},
            timeout: 300000,
        },
    ] : (profile === 'xkb' ? [
        {
            name: 'xkb',
            use: {headless: false, launchOptions: {env: Object.assign({}, process.env,
                {DISPLAY: process.env.SME_XKB_DISPLAY || ''})}},
            timeout: 300000,
        },
    ] : undefined),
    timeout: 60000,
    expect: {timeout: 10000},
    // One retry in CI only; a flaky pass is still visible in the report.
    retries: process.env.CI ? 1 : 0,
    // In CI, Playwright ends the run itself before the job limit (playwright.yml, 70 minutes) and
    // still writes its reports: a run that runs out of time is reported with the tests it did not
    // reach, instead of being killed without a result file (#105). The summary gate stays red.
    globalTimeout: process.env.CI ? 55 * 60 * 1000 : 0,
    // PHP's built-in server is the CI target; parallel workers would only queue up behind it.
    workers: 1,
    use: {
        baseURL: process.env.SME_BASE_URL || 'http://127.0.0.1:8000',
        // Chromium by default; the Firefox and WebKit jobs of playwright.yml set SME_BROWSER (R6).
        browserName: process.env.SME_BROWSER || 'chromium',
        headless: true,
        // Recorded for every test at full quality; kept for every test that failed (each attempt,
        // the retry included) and dropped for every test that passed. A red CI run then uploads
        // the failed tests with video, trace and screenshot instead of 1.1 GB of passed journeys
        // (owner decision, 15 December 2026). SME_MEDIA=all keeps everything (evidence runs).
        screenshot: MEDIA_ALL ? 'on' : 'only-on-failure',
        trace: MEDIA_ALL ? 'on' : 'retain-on-failure',
        video: MEDIA_ALL ? 'on' : 'retain-on-failure',
    },
    // In GitHub Actions each failure also becomes an annotation on the run page, and the JSON
    // file feeds the NVDA job summary - a red run can be read without opening a log.
    reporter: process.env.GITHUB_ACTIONS
        ? [['list'], ['html', {open: 'never'}], ['github'],
            ['json', {outputFile: process.env.SME_RESULTS_FILE || 'test-results/results.json'}]]
        : [['list'], ['html', {open: 'never'}]],
});
