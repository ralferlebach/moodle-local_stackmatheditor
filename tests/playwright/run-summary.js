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
 * Markdown summary of a Playwright run for the GitHub job summary.
 *
 * Prints the totals, every test that did not simply pass with its first error, and - for the
 * NVDA run (#69) - every transcript. The run page shows it, so a red run can be read without
 * opening the log or downloading the artefact.
 *
 * With SME_STRICT_FIXTURES=1 (the CI workflows) it is also a gate (#89) and exits with 1 when
 *   - no result file was written or no test was collected,
 *   - a spec file of this run's profile (profiles.js, SME_PROFILE) collected no test,
 *   - a test that manifest.json lists for those specs is missing from the report, or the report
 *     holds a test manifest.json does not know (a test dropped or added inside a spec, PW-5),
 *   - a test was skipped without the 'optional-skip' annotation (helpers.optionalSkip), or at
 *     all when SME_NO_OPTIONAL_SKIPS=1 (the run has to execute every test), or
 *   - a test is marked fixme: a known-broken path does not pass as a skip.
 * The process exit code of Playwright says that nothing failed; this says that what should have
 * run did run.
 *
 *   node run-summary.js "Playwright" >> "$GITHUB_STEP_SUMMARY"
 *
 * SME_RESULTS_FILE names the JSON report (default test-results/results.json); each profile of a
 * job writes its own file, so no run reads another one's or an old report.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const profiles = require('./profiles');

/**
 * Strip terminal colour codes and keep a message short enough for a summary.
 *
 * @param {string} text Raw error text.
 * @returns {string} Plain text.
 */
function plain(text) {
    // eslint-disable-next-line no-control-regex
    return String(text || '').replace(/\u001b\[[0-9;]*m/g, '').slice(0, 1500);
}

/**
 * Collect the specs of a suite and of everything nested in it.
 *
 * @param {Object} suite A suite from Playwright's JSON report.
 * @param {Array} into Collected specs.
 * @returns {Array} The collected specs.
 */
function specs(suite, into) {
    (suite.specs || []).forEach((spec) => into.push(spec));
    (suite.suites || []).forEach((child) => specs(child, into));
    return into;
}

/**
 * The summary and the gate verdict of one run.
 *
 * @param {Object} opts {report: parsed JSON report or null, env, title, transcripts: dir, manifest}
 * @returns {{out: string[], problems: string[]}} Markdown lines and gate problems.
 */
function summarise(opts) {
    const env = opts.env;
    const out = [];
    const problems = [];
    const profile = profiles.current(env);
    out.push(`## ${opts.title || 'Playwright'} run (profile ${profile})`, '', `Site: \`${env.SME_BASE_URL || 'not set'}\``, '');

    if (opts.report) {
        const report = opts.report;
        const all = (report.suites || []).reduce((list, suite) => specs(suite, list), []);

        (report.errors || []).forEach((error) => {
            out.push('**Error outside a test**', '', '```', plain(error.message || error.stack), '```', '');
        });
        if (!all.length) {
            out.push('No test was collected.', '');
            problems.push('no test was collected');
        }

        // Every spec file of the profile has to contribute tests, and every test the manifest
        // lists for it has to be in the report - a test dropped inside a spec is as visible as a
        // spec that collected nothing. A test the manifest does not know fails too.
        const expectedfiles = profiles.specs(profile);
        expectedfiles.forEach((file) => {
            if (!all.some((spec) => (spec.file || '').replace(/\\/g, '/') === file && (spec.tests || []).length)) {
                problems.push(`${file} collected no test`);
            }
        });
        const found = profiles.testsOf(report);
        const listed = opts.manifest || {};
        expectedfiles.forEach((file) => {
            (listed[file] || []).forEach((key) => {
                if (!found.has(key) || !found.get(key).length) {
                    problems.push(`missing test: ${key}`);
                }
            });
            if (!(file in listed)) {
                problems.push(`${file} is not in manifest.json`);
            }
        });
        found.forEach((tests, key) => {
            const file = key.split(' :: ')[0];
            if (!expectedfiles.includes(file)) {
                problems.push(`test outside profile ${profile}: ${key}`);
            } else if (!(listed[file] || []).includes(key)) {
                problems.push(`test not in manifest.json: ${key}`);
            }
        });

        const stats = report.stats || {};
        out.push(`Passed ${stats.expected || 0}, failed ${stats.unexpected || 0}, `
            + `flaky ${stats.flaky || 0}, skipped ${stats.skipped || 0}.`, '');

        all.forEach((spec) => {
            (spec.tests || []).forEach((test) => {
                const runs = test.results || [];
                // "expected" is a plain pass; everything else is worth a line.
                if (test.status === 'expected') {
                    return;
                }
                if (test.status === 'skipped') {
                    const annotations = (test.annotations || [])
                        .concat(...runs.map((run) => run.annotations || []));
                    const types = annotations.map((annotation) => annotation.type);
                    if (types.includes('fixme')) {
                        problems.push(`fixme: ${spec.file || ''} - ${spec.title}`);
                    } else if (!types.includes('optional-skip') || env.SME_NO_OPTIONAL_SKIPS === '1') {
                        const reason = (annotations.find((annotation) => annotation.type === 'skip') || {}).description;
                        problems.push(`unexpected skip: ${spec.file || ''} - ${spec.title}`
                            + (reason ? ` (${reason})` : ''));
                    }
                }
                out.push(`### ${test.status}: ${spec.file || ''} - ${spec.title}`, '');
                runs.forEach((run, index) => {
                    const error = (run.errors || [])[0] || run.error;
                    if (error) {
                        out.push(`Attempt ${index + 1} (${run.status}, ${run.duration} ms)`, '',
                            '```', plain(error.message || error.stack), '```', '');
                    }
                });
            });
        });
    } else {
        out.push('Playwright wrote no result file: the run ended before a test started.', '');
        problems.push('no result file');
    }

    if (problems.length) {
        out.push(env.SME_STRICT_FIXTURES === '1' ? '### Gate: failed' : '### Gate (informational, SME_STRICT_FIXTURES is not set)', '');
        problems.forEach((problem) => out.push(`* ${problem}`));
        out.push('');
    } else {
        out.push('### Gate: every spec and every listed test ran, no unexpected skip, no fixme', '');
    }

    if (opts.transcripts && fs.existsSync(opts.transcripts)) {
        fs.readdirSync(opts.transcripts).sort().forEach((file) => {
            out.push(`### Transcript: ${file}`, '', '```',
                fs.readFileSync(path.join(opts.transcripts, file), 'utf8').slice(0, 6000), '```', '');
        });
    } else if (profile === 'nvda') {
        out.push('NVDA recorded no transcript.', '');
    }
    return {out, problems};
}

module.exports = {summarise};

if (require.main === module) {
    const results = process.env.SME_RESULTS_FILE || path.join(__dirname, 'test-results', 'results.json');
    const result = summarise({
        report: fs.existsSync(results) ? JSON.parse(fs.readFileSync(results, 'utf8')) : null,
        env: process.env,
        title: process.argv[2],
        transcripts: path.join(__dirname, 'transcripts'),
        manifest: profiles.manifest(),
    });
    process.stdout.write(result.out.join('\n') + '\n');
    if (process.env.SME_STRICT_FIXTURES === '1' && result.problems.length) {
        process.stderr.write(`Run summary gate failed: ${result.problems.join('; ')}\n`);
        process.exitCode = 1;
    }
}
