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
 * The Playwright profile contract and the run-summary gate (PW-5, CI run 48400280150).
 *
 * A default run collected no test of keyboard-xkb.spec.js and the gate expected it: the config and
 * the gate disagreed. Both now read tests/playwright/profiles.js; these tests feed the gate
 * synthetic reports built from manifest.json.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const path = require('path');
const profiles = require(path.join(__dirname, '..', 'playwright', 'profiles.js'));
const {summarise, mergeReports} = require(path.join(__dirname, '..', 'playwright', 'run-summary.js'));

const manifest = profiles.manifest();
const STRICT = {SME_STRICT_FIXTURES: '1'};

/**
 * A Playwright JSON report in which the given test keys ran with the given status.
 *
 * @param {string[]} keys "spec :: describe > title" keys.
 * @param {Function} status (key) => {status, annotations} of the test; default a pass.
 * @returns {Object} Report.
 */
function report(keys, status) {
    const files = new Map();
    keys.forEach((key) => {
        const [file, titles] = key.split(' :: ');
        const parts = titles.split(' > ');
        if (!files.has(file)) {
            files.set(file, {title: file, file, specs: [], suites: []});
        }
        let suite = files.get(file);
        parts.slice(0, -1).forEach((title) => {
            let child = suite.suites.find((s) => s.title === title);
            if (!child) {
                child = {title, file, specs: [], suites: []};
                suite.suites.push(child);
            }
            suite = child;
        });
        const s = status ? status(key) : {status: 'expected', annotations: []};
        suite.specs.push({title: parts[parts.length - 1], file, tests: [{
            status: s.status, annotations: s.annotations || [], results: s.results || [{status: 'passed', annotations: []}]}]});
    });
    return {suites: Array.from(files.values()), stats: {expected: keys.length}};
}

/**
 * Every manifest key of a profile.
 *
 * @param {string} name Profile.
 * @returns {string[]} Keys.
 */
function keysOf(name) {
    return profiles.specs(name).reduce((all, file) => all.concat((manifest[name] || {})[file] || []), []);
}

/**
 * Gate problems of a report for a profile.
 *
 * @param {string} name Profile.
 * @param {Object|null} rep Report.
 * @param {Object} extra Extra environment.
 * @returns {string[]} Problems.
 */
function problems(name, rep, extra) {
    return summarise({report: rep, env: Object.assign({SME_PROFILE: name}, STRICT, extra || {}), manifest}).problems;
}

/**
 * Both verdicts of a report for a profile.
 *
 * @param {string} name Profile.
 * @param {Object|null} rep Report.
 * @param {Object} extra Extra options for summarise.
 * @returns {Object} {problems, failures, out}.
 */
function verdicts(name, rep, extra) {
    return summarise(Object.assign({report: rep, env: {SME_PROFILE: name}, manifest}, extra || {}));
}

describe('profiles', () => {
    test('every spec of the directory belongs to exactly one profile of its own or to default', () => {
        const fs = require('fs');
        const dir = path.join(__dirname, '..', 'playwright');
        const all = fs.readdirSync(dir).filter((f) => f.endsWith('.spec.js'));
        all.forEach((file) => {
            const inDefault = profiles.specs('default').includes(file);
            const own = Object.keys(profiles.OWN_RUN).includes(file);
            expect(inDefault !== own).toBe(true);
        });
    });

    test('xkb, nvda and plugins are never part of the default run', () => {
        const def = profiles.specs('default');
        expect(def).not.toContain('keyboard-xkb.spec.js');
        expect(def).not.toContain('a11y-nvda.spec.js');
        expect(def.some((f) => f.startsWith('plugins/'))).toBe(false);
    });

    test('every spec with a run of its own is in that run: the controller in Firefox', () => {
        expect(profiles.OWN_RUN['controller.spec.js']).toBe('firefox');
        Object.keys(profiles.OWN_RUN).forEach((file) => expect(profiles.specs(profiles.OWN_RUN[file])).toContain(file));
    });

    test('the firefox, webkit and legacy subsets name existing specs', () => {
        const def = profiles.specs('default');
        const own = Object.keys(profiles.OWN_RUN).filter((file) => profiles.OWN_RUN[file] === 'firefox');
        profiles.specs('firefox').concat(profiles.specs('webkit'), profiles.specs('legacy'))
            .filter((file) => !own.includes(file)).forEach((file) => expect(def).toContain(file));
    });

    test('an unknown profile is an error, not a silent default', () => {
        expect(() => profiles.current({SME_PROFILE: 'chromium'})).toThrow(/Unknown Playwright profile/);
    });

    test('the older switches still select their profile', () => {
        expect(profiles.current({})).toBe('default');
        expect(profiles.current({SME_PLUGINS: '1'})).toBe('plugins');
        expect(profiles.current({SME_NVDA: '1'})).toBe('nvda');
        expect(profiles.current({SME_XKB_DISPLAY: ':97'})).toBe('xkb');
    });

    test('the manifest lists every spec of every profile, per profile', () => {
        expect(Object.keys(manifest).sort()).toEqual(profiles.NAMES.slice().sort());
        profiles.NAMES.forEach((name) => profiles.specs(name).forEach((file) => {
            expect([name, file, ((manifest[name] || {})[file] || []).length > 0]).toEqual([name, file, true]);
        }));
    });

    test('collection runs in the profile\'s own environment, not the job\'s (CI-04)', () => {
        const job = {PATH: '/bin', SME_BROWSER: 'firefox', SME_PROFILE: 'firefox', SME_PLUGINS: '1', SME_ADAPTIVE_CMID: ''};
        const env = profiles.collectionEnv('default', job);
        expect(env).toMatchObject({PATH: '/bin', SME_PROFILE: 'default', SME_BROWSER: 'chromium', SME_ADAPTIVE_CMID: '1'});
        expect(env.SME_PLUGINS).toBeUndefined();
        expect(profiles.collectionEnv('firefox', {}).SME_BROWSER).toBe('firefox');
        expect(profiles.collectionEnv('xkb', {}).SME_XKB_DISPLAY).toBe(':0');
    });

    test('the Chromium-only cases are in default and not in firefox', () => {
        const ime = (name) => Object.values(manifest[name]).reduce((a, b) => a.concat(b), [])
            .filter((k) => k.includes('right before an IME composition'));
        expect(ime('default').length).toBe(1);
        expect(ime('firefox').length).toBe(0);
    });

    test('a manifest difference names each test, profile and direction', () => {
        const have = JSON.parse(JSON.stringify(manifest));
        const dropped = have.firefox['unicode.spec.js'].pop();
        have.firefox['unicode.spec.js'].push('unicode.spec.js :: invented');
        delete have.xkb;
        const lines = profiles.difference(manifest, have);
        expect(lines).toContain(`firefox: not in manifest.json: ${dropped}`);
        expect(lines).toContain('firefox: in manifest.json, not collected: unicode.spec.js :: invented');
        expect(lines).toContain('xkb: spec not in manifest.json: keyboard-xkb.spec.js');
        expect(profiles.difference(manifest, manifest)).toEqual([]);
    });
});

describe('run-summary gate', () => {
    test.each(profiles.NAMES)('a complete %s run passes', (name) => {
        expect(problems(name, report(keysOf(name)))).toEqual([]);
    });

    test('the default run no longer expects keyboard-xkb.spec.js (the CI failure)', () => {
        expect(problems('default', report(keysOf('default'))).join()).not.toMatch(/keyboard-xkb/);
    });

    test('an xkb run without tests fails: an empty or missing xkb suite is never green', () => {
        const p = problems('xkb', {suites: [], stats: {}});
        expect(p).toContain('no test was collected');
        expect(p).toContain('keyboard-xkb.spec.js collected no test');
        expect(p.filter((x) => x.startsWith('missing test:')).length).toBe(manifest.xkb['keyboard-xkb.spec.js'].length);
    });

    test('one test dropped inside a spec fails, even though the spec collected others', () => {
        const keys = keysOf('default');
        const dropped = keys.find((k) => k.startsWith('interop.spec.js'));
        const p = problems('default', report(keys.filter((k) => k !== dropped)));
        expect(p).toEqual([`missing test: ${dropped}`]);
    });

    test('a test the manifest does not know fails', () => {
        const keys = keysOf('default').concat(['smoke.spec.js :: a test nobody listed']);
        expect(problems('default', report(keys))).toEqual(['test not in manifest.json: smoke.spec.js :: a test nobody listed']);
    });

    test('a test of another profile in the report fails', () => {
        const keys = keysOf('firefox').concat(manifest.default['configure-links.spec.js'].slice(0, 1));
        expect(problems('firefox', report(keys))[0]).toMatch(/^test outside profile firefox: configure-links\.spec\.js/);
    });

    test('a missing report fails', () => {
        expect(problems('default', null)).toEqual(['no result file - no test ran']);
    });

    test('a stale or unreadable result file is not this run\'s', () => {
        const v = verdicts('default', report(keysOf('default')), {stale: 'written before this run'});
        expect(v.problems).toEqual(['stale result file (written before this run)']);
        expect(v.out.join('\n')).toMatch(/Verdict: none/);
        const fs = require('fs');
        const os = require('os');
        const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sme-rs-')), 'r.json');
        fs.writeFileSync(file, '{}');
        const {staleness} = require(path.join(__dirname, '..', 'playwright', 'run-summary.js'));
        expect(staleness(file, {SME_RUN_STARTED: String(Math.floor(Date.now() / 1000) + 60)})).toMatch(/before this run/);
        expect(staleness(file, {SME_RUN_STARTED: String(Math.floor(Date.now() / 1000) - 60)})).toBeNull();
    });

    test('a complete run with a failed test is complete and failed, never passed (CI-05)', () => {
        const keys = keysOf('default');
        const bad = keys[3];
        const v = verdicts('default', report(keys, (k) => (k === bad
            ? {status: 'unexpected', results: [{status: 'failed', error: {message: 'boom'}}]} : {status: 'expected'})));
        expect(v.problems).toEqual([]);
        expect(v.failures).toEqual([expect.stringMatching(/^unexpected: .* \(failed\)$/)]);
        expect(v.out.join('\n')).toMatch(/Verdict: failed/);
    });

    test('a flaky test (passed on a retry) is a failure', () => {
        const keys = keysOf('legacy');
        const v = verdicts('legacy', report(keys, (k) => (k === keys[0]
            ? {status: 'flaky', results: [{status: 'failed'}, {status: 'passed'}]} : {status: 'expected'})));
        expect(v.failures).toEqual([expect.stringMatching(/^flaky: .*\(failed, passed\)$/)]);
    });

    test('a timed-out or interrupted test and an error outside a test are failures', () => {
        const keys = keysOf('xkb');
        const rep = report(keys, (k) => (k === keys[0]
            ? {status: 'unexpected', results: [{status: 'timedOut'}]} : (k === keys[1]
                ? {status: 'unexpected', results: [{status: 'interrupted'}]} : {status: 'expected'})));
        rep.errors = [{message: 'globalSetup failed'}];
        const v = verdicts('xkb', rep);
        expect(v.failures).toHaveLength(3);
        expect(v.failures.join()).toMatch(/timedOut/);
        expect(v.failures.join()).toMatch(/interrupted/);
        expect(v.failures.join()).toMatch(/error outside a test: globalSetup failed/);
    });

    test('a profile missing from the manifest is not complete', () => {
        const v = summarise({report: report(keysOf('xkb')), env: {SME_PROFILE: 'xkb'}, manifest: {default: manifest.default}});
        expect(v.problems).toContain('manifest.json has no profile xkb');
    });

    test('only a complete run without failures passes', () => {
        const v = verdicts('plugins', report(keysOf('plugins')));
        expect([v.problems, v.failures]).toEqual([[], []]);
        expect(v.out.join('\n')).toMatch(/Verdict: passed/);
    });

    test('fixme and unexpected skips fail, an optional skip passes only where allowed', () => {
        const keys = keysOf('legacy');
        const [a, b, c] = keys;
        const status = (key) => {
            if (key === a) {
                return {status: 'skipped', annotations: [{type: 'fixme'}]};
            }
            if (key === b) {
                return {status: 'skipped', annotations: [{type: 'skip', description: 'no fixture'}]};
            }
            if (key === c) {
                return {status: 'skipped', annotations: [{type: 'optional-skip'}]};
            }
            return {status: 'expected'};
        };
        const p = problems('legacy', report(keys, status));
        expect(p.some((x) => x.startsWith('fixme:'))).toBe(true);
        expect(p.some((x) => x.startsWith('unexpected skip:') && x.includes('no fixture'))).toBe(true);
        expect(p.length).toBe(2);
        expect(problems('legacy', report(keys, status), {SME_NO_OPTIONAL_SKIPS: '1'}).length).toBe(3);
    });
});

describe('the default profile in two parts (CI run 49596411975: one run hit the global limit)', () => {
    const part = (i) => profiles.partSpecs('default', {index: i, total: 2});

    test('the two parts are an exact partition of the profile: every spec once, none twice', () => {
        expect(profiles.shardProblems()).toEqual([]);
        const both = part(1).concat(part(2));
        expect(both.slice().sort()).toEqual(profiles.specs('default'));
        expect(new Set(both).size).toBe(both.length);
        expect(part(2)).toEqual(profiles.SHARD_TWO.slice().sort());
    });

    test('a new spec lands in part 1 unless part 2 names it, so it is always run', () => {
        expect(part(1)).toContain('smoke.spec.js');
        expect(part(2)).not.toContain('smoke.spec.js');
    });

    test('SME_SHARD is read strictly: only the parts of a sharded profile', () => {
        expect(profiles.shard('default', {SME_SHARD: '2/2'})).toEqual({index: 2, total: 2});
        expect(profiles.shard('default', {})).toBeNull();
        expect(() => profiles.shard('default', {SME_SHARD: '3/2'})).toThrow(/not a part/);
        expect(() => profiles.shard('default', {SME_SHARD: '1/3'})).toThrow(/not a part/);
        expect(() => profiles.shard('default', {SME_SHARD: 'x'})).toThrow(/not a part/);
        expect(() => profiles.shard('firefox', {SME_SHARD: '1/2'})).toThrow(/runs whole/);
        expect(profiles.runSpecs({SME_PROFILE: 'default', SME_SHARD: '2/2'})).toEqual(part(2));
        expect(profiles.testMatch('default', '/x', {index: 2, total: 2})).toHaveLength(part(2).length);
    });

    test('a part is complete with its own specs; a test of the other part fails it', () => {
        const keysOfPart = (i) => part(i).reduce((all, file) => all.concat((manifest.default || {})[file] || []), []);
        expect(problems('default', report(keysOfPart(2)), {SME_SHARD: '2/2'})).toEqual([]);
        expect(problems('default', report(keysOfPart(2)), {})).not.toEqual([]);
        const foreign = problems('default', report(keysOfPart(2).concat(keysOfPart(1).slice(0, 1))), {SME_SHARD: '2/2'});
        expect(foreign.some((p) => /test outside profile/.test(p))).toBe(true);
        const missing = problems('default', report(keysOfPart(2).slice(1)), {SME_SHARD: '2/2'});
        expect(missing.some((p) => /missing test/.test(p))).toBe(true);
    });

    test('the union of both parts is checked against the whole profile, and a test run twice is named', () => {
        const keysOfPart = (i) => part(i).reduce((all, file) => all.concat((manifest.default || {})[file] || []), []);
        const merged = mergeReports([report(keysOfPart(1)), report(keysOfPart(2))]);
        expect(merged.twice).toEqual([]);
        expect(problems('default', merged.report, {})).toEqual([]);
        expect(merged.report.stats.expected).toBe(keysOf('default').length);
        const twice = mergeReports([report(keysOfPart(1)), report(keysOfPart(2).concat(keysOfPart(1).slice(0, 1)))]);
        expect(twice.twice).toEqual(keysOfPart(1).slice(0, 1));
        const half = mergeReports([report(keysOfPart(1)), null]);
        expect(problems('default', half.report, {}).length).toBeGreaterThan(0);
    });
});

describe('testMatch', () => {
    // The NVDA job runs on Windows: absolute paths as glob strings matched nothing there
    // ("No tests found", a11y-nvda.yml run 48604756141).
    test('a Windows path and a Linux path of the same spec match, a neighbour does not', () => {
        const win = profiles.testMatch('nvda', 'D:\\a\\repo\\tests\\playwright');
        expect(win).toHaveLength(1);
        expect(win[0].test('D:\\a\\repo\\tests\\playwright\\a11y-nvda.spec.js')).toBe(true);
        expect(win[0].test('D:\\a\\repo\\tests\\playwright\\old-a11y-nvda.spec.js')).toBe(false);
        expect(win[0].test('D:\\a\\repo\\tests\\playwright\\a11y-nvda.spec.jsx')).toBe(false);
        const lin = profiles.testMatch('nvda', '/home/runner/repo/tests/playwright');
        expect(lin[0].test('/home/runner/repo/tests/playwright/a11y-nvda.spec.js')).toBe(true);
    });

    test('every profile: one expression per spec, specs in subdirectories with either separator', () => {
        profiles.NAMES.forEach((name) => {
            expect(profiles.testMatch(name)).toHaveLength(profiles.specs(name).length);
        });
        const plugins = profiles.testMatch('plugins', 'C:\\r\\tests\\playwright');
        const spec = profiles.specs('plugins')[0];
        expect(plugins[0].test('C:\\r\\tests\\playwright\\' + spec.replace(/\//g, '\\'))).toBe(true);
        expect(plugins[0].test('C:/r/tests/playwright/' + spec)).toBe(true);
        expect(plugins[0].test('C:\\r\\tests\\playwright\\other\\' + spec.replace(/\//g, '\\'))).toBe(false);
    });
});
