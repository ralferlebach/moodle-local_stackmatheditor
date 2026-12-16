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
 * It is a gate (#89, CI-05) and exits with 1 when the run is not complete:
 *   - no result file was written (no test ran), the file is unreadable, or it is older than this
 *     run (SME_RUN_STARTED, set by the workflow before Playwright starts),
 *   - no test was collected, or a spec file of this run's profile (profiles.js, SME_PROFILE)
 *     collected no test,
 *   - a test that manifest.json lists for this profile is missing from the report, or the report
 *     holds a test the profile's manifest does not know (a test dropped or added inside a spec),
 *   - a test was skipped without the 'optional-skip' annotation (helpers.optionalSkip), or at
 *     all when SME_NO_OPTIONAL_SKIPS=1 (the run has to execute every test), or
 *   - a test is marked fixme: a known-broken path does not pass as a skip;
 * and when what ran did not pass: a failed, timed-out or interrupted test, a flaky test (passed
 * only on a retry), or an error outside a test. The two verdicts are printed apart.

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
 * Two verdicts, kept apart (CI-05): `problems` says whether the run is complete - a report, every
 * spec and every test of the profile's manifest collected, no unknown test, no unaccepted skip,
 * no fixme; `failures` says whether what ran passed - no failed, flaky, timed-out or interrupted
 * test and no error outside a test. Either one fails the run; a summary never passes a run that
 * Playwright failed.
 *
 * @param {Object} opts {report: parsed JSON report or null, env, title, transcripts: dir,
 *     manifest: manifest.json (per profile), stale: reason the report file is not this run's}
 * @returns {{out: string[], problems: string[], failures: string[]}} Markdown lines and verdicts.
 */
function summarise(opts) {
    const env = opts.env;
    const out = [];
    const problems = [];
    const failures = [];
    const profile = profiles.current(env);
    const part = profiles.shard(profile, env);
    out.push(`## ${opts.title || 'Playwright'} run (profile ${profile}${part ? `, part ${part.index} of ${part.total}` : ''})`, '', `Site: \`${env.SME_BASE_URL || 'not set'}\``, '');

    if (opts.stale) {
        out.push(`The result file is not this run's: ${opts.stale}.`, '');
        problems.push(`stale result file (${opts.stale})`);
    } else if (opts.report) {
        const report = opts.report;
        const all = (report.suites || []).reduce((list, suite) => specs(suite, list), []);

        (report.errors || []).forEach((error) => {
            out.push('**Error outside a test**', '', '```', plain(error.message || error.stack), '```', '');
            failures.push(`error outside a test: ${plain(error.message || error.stack || '').split('\n')[0]}`);
        });
        if (!all.length) {
            out.push('No test was collected.', '');
            problems.push('no test was collected');
        }

        // Every spec file of the profile has to contribute tests, and every test the manifest
        // lists for it has to be in the report - a test dropped inside a spec is as visible as a
        // spec that collected nothing. A test the manifest does not know fails too.
        // A part of a sharded profile (SME_SHARD) is checked against its own specs; the union job
        // checks both parts' reports together against the whole profile (--merge).
        const expectedfiles = profiles.runSpecs(env);
        expectedfiles.forEach((file) => {
            if (!all.some((spec) => (spec.file || '').replace(/\\/g, '/') === file && (spec.tests || []).length)) {
                problems.push(`${file} collected no test`);
            }
        });
        const found = profiles.testsOf(report);
        // The manifest is per profile: what a profile collects depends on its browser (CDP-only
        // cases) and its site (CI-04).
        const listed = (opts.manifest || {})[profile];
        if (!listed) {
            problems.push(`manifest.json has no profile ${profile}`);
        }
        expectedfiles.forEach((file) => {
            ((listed || {})[file] || []).forEach((key) => {
                if (!found.has(key) || !found.get(key).length) {
                    problems.push(`missing test: ${key}`);
                }
            });
            if (listed && !(file in listed)) {
                problems.push(`${file} is not in manifest.json`);
            }
        });
        found.forEach((tests, key) => {
            const file = key.split(' :: ')[0];
            if (!expectedfiles.includes(file)) {
                problems.push(`test outside profile ${profile}: ${key}`);
            } else if (!((listed || {})[file] || []).includes(key)) {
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
                if (test.status === 'unexpected' || test.status === 'flaky') {
                    // A flaky test passed on a retry: it is not a pass (no retry counts as one).
                    const how = runs.map((run) => run.status).join(', ');
                    failures.push(`${test.status}: ${spec.file || ''} - ${spec.title} (${how})`);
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
        out.push('Playwright wrote no result file: no test of this profile ran (the setup ended the job, '
            + 'or Playwright did not start). No test result is claimed.', '');
        problems.push('no result file - no test ran');
    }

    out.push(problems.length ? '### Completeness: not complete' : '### Completeness: every spec and every listed test ran, '
        + 'no unaccepted skip, no fixme', '');
    problems.forEach((problem) => out.push(`* ${problem}`));
    out.push(failures.length ? '### Verdict: failed' : (problems.length ? '### Verdict: none (the run is not complete)'
        : '### Verdict: passed'), '');
    failures.forEach((failure) => out.push(`* ${failure}`));
    out.push('');

    if (opts.transcripts && fs.existsSync(opts.transcripts)) {
        fs.readdirSync(opts.transcripts).sort().forEach((file) => {
            out.push(`### Transcript: ${file}`, '', '```',
                fs.readFileSync(path.join(opts.transcripts, file), 'utf8').slice(0, 6000), '```', '');
        });
    } else if (profile === 'nvda') {
        out.push('NVDA recorded no transcript.', '');
    }
    return {out, problems, failures};
}

/**
 * Why a result file is not this run's, or null: written before the run started (SME_RUN_STARTED,
 * seconds since the epoch, set by the workflow before Playwright starts).
 *
 * @param {string} file Result file.
 * @param {Object} env Environment.
 * @returns {?string} Reason.
 */
function staleness(file, env) {
    const started = Number(env.SME_RUN_STARTED || 0);
    if (!started || !fs.existsSync(file)) {
        return null;
    }
    const written = Math.floor(fs.statSync(file).mtimeMs / 1000);
    return written < started ? `written at ${written}, before this run started at ${started}` : null;
}

/**
 * One report from the reports of the parts of a sharded profile (--merge): their suites, errors
 * and totals together, and every test that more than one part ran.
 *
 * @param {Array<?Object>} reports Parsed reports, null for a part without a readable report.
 * @returns {{report: Object, twice: string[]}} The union and the keys found in two or more parts.
 */
function mergeReports(reports) {
    const report = {suites: [], errors: [], stats: {expected: 0, unexpected: 0, flaky: 0, skipped: 0}};
    const owner = new Map();
    const twice = [];
    reports.forEach((part, index) => {
        if (!part) {
            return;
        }
        report.suites = report.suites.concat(part.suites || []);
        report.errors = report.errors.concat(part.errors || []);
        Object.keys(report.stats).forEach((key) => {
            report.stats[key] += Number((part.stats || {})[key] || 0);
        });
        profiles.testsOf(part).forEach((tests, key) => {
            if (owner.has(key) && owner.get(key) !== index && !twice.includes(key)) {
                twice.push(key);
            }
            owner.set(key, index);
        });
    });
    return {report, twice};
}

module.exports = {summarise, staleness, mergeReports};

if (require.main === module && process.argv[2] === '--merge') {
    // node run-summary.js --merge <title> <part 1 report> <part 2 report> ...: the parts of a
    // sharded profile together against the whole profile (SME_SHARD must not be set).
    const files = process.argv.slice(4);
    const env = Object.assign({}, process.env);
    delete env.SME_SHARD;
    const problems = [];
    const reports = files.map((file, index) => {
        try {
            return JSON.parse(fs.readFileSync(file, 'utf8'));
        } catch (e) {
            problems.push(`part ${index + 1}: no readable report (${file}: ${e.message})`);
            return null;
        }
    });
    const merged = mergeReports(reports);
    const result = summarise({
        report: files.length ? merged.report : null,
        env,
        title: process.argv[3],
        manifest: profiles.manifest(),
    });
    merged.twice.forEach((key) => problems.push(`ran in two parts: ${key}`));
    const all = problems.concat(result.problems);
    result.out.push(`### Parts: ${files.length} report(s)`, '');
    problems.forEach((problem) => result.out.push(`* ${problem}`));
    process.stdout.write(result.out.join('\n') + '\n');
    if (all.length || result.failures.length) {
        process.stderr.write(`Run summary (union): ${all.concat(result.failures).join('; ')}\n`);
        process.exitCode = 1;
    }
} else if (require.main === module) {
    const results = process.env.SME_RESULTS_FILE || path.join(__dirname, 'test-results', 'results.json');
    let report = null;
    let broken = null;
    if (fs.existsSync(results)) {
        try {
            report = JSON.parse(fs.readFileSync(results, 'utf8'));
        } catch (e) {
            broken = `unreadable result file: ${e.message}`;
        }
    }
    const result = summarise({
        report,
        stale: broken || staleness(results, process.env),
        env: process.env,
        title: process.argv[2],
        transcripts: path.join(__dirname, 'transcripts'),
        manifest: profiles.manifest(),
    });
    process.stdout.write(result.out.join('\n') + '\n');
    if (result.problems.length || result.failures.length) {
        process.stderr.write(`Run summary: ${result.problems.concat(result.failures).join('; ')}\n`);
        process.exitCode = 1;
    }
}
