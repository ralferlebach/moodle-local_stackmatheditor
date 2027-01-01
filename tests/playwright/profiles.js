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
 * The profile contract of the browser tests (#96, #106; CI run 48400280150, PW-5).
 *
 * One place says which spec files a run of a profile must execute; playwright.config.js selects
 * them, run-summary.js checks them, the workflows only name the profile (SME_PROFILE):
 *
 *   default  every spec of this directory except the ones with a run of their own (Chromium CI)
 *   firefox  the agreed Firefox subset (playwright.yml, R6), and the controller through the browser itself
 *   webkit   the input methods in the engine of Safari, as an iPhone (playwright.yml, #117)
 *   legacy   the classic suites on the oldest STACK version.php allows (tests/release/legacy)
 *   xkb      keyboard-xkb.spec.js on an X display with the German layout (tests/release/xkb)
 *   nvda     a11y-nvda.spec.js with NVDA on Windows (a11y-nvda.yml)
 *   plugins  plugins/*.spec.js on a site with the optional plugins (plugins/seed-plugins.php)
 *
 * The default profile runs in two disjoint parts on two CI jobs per Moodle branch (SME_SHARD=1/2,
 * 2/2): one run of every spec on one site took 55 minutes on Moodle 4.5 in CI run 49596411975 and
 * hit Playwright's global limit (interop.spec.js alone 14 minutes, behat_frozen_96.spec.js 5).
 * SHARD_TWO names the specs of part 2, measured from that run to about half of the time each;
 * part 1 is every other spec of the profile, so a new spec is always run. Each part is checked
 * against its own specs (run-summary.js), and the union job of playwright.yml checks the reports of
 * both parts together against the whole profile: every spec and every test once, none twice.
 *
 * manifest.json lists, per profile, the title of every test of every spec of that profile. What a
 * profile collects depends on its browser (CDP-only cases are Chromium's) and on the CI site
 * contract (mod_adaptivequiz installed), so each profile is listed in an environment of its own,
 * set explicitly (COLLECTION_ENV) and not inherited from the job (CI-04: the Firefox job's
 * SME_BROWSER once made the default profile lose its Chromium-only cases). run-summary.js fails a
 * run when a test of its profile is missing from the report or the report holds a test the
 * profile's manifest does not know, so a test dropped inside a spec is as visible as a spec that
 * collected nothing.
 *
 *   node profiles.js --write-manifest   rewrite manifest.json from `playwright test --list`
 *   node profiles.js --check-manifest   exit 1 when manifest.json and the specs disagree
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');

/** Specs with a run of their own, never in the default profile. */
const OWN_RUN = {'a11y-nvda.spec.js': 'nvda', 'keyboard-xkb.spec.js': 'xkb', 'controller.spec.js': 'firefox'};

/** The Firefox subset agreed for the Firefox job (R6). */
const FIREFOX = ['smoke.spec.js', 'editor-rendering.spec.js', 'visible-value.spec.js', 'multiline.spec.js',
    'equiv.spec.js', 'units-and-systems.spec.js', 'unicode.spec.js', 'dimension.spec.js', 'readonly-review.spec.js',
    'mathjax-lifecycle.spec.js', 'jsxgraph.spec.js', 'interop.spec.js', 'toolbar_layout.spec.js',
    'conversion-browser.spec.js', 'structures.spec.js', 'flick.spec.js', 'flick-answer.spec.js',
    'controller.spec.js'];

/**
 * What a student does at the field, in WebKit with the size, the touches and the name of an iPhone. The engine is
 * Safari's; the device's keyboard, its gestures and its system are not there (docs/MANUAL-ACCEPTANCE.md, 2b).
 */
const WEBKIT = ['smoke.spec.js', 'visible-value.spec.js', 'structures.spec.js', 'multiline.spec.js', 'flick.spec.js',
    'flick-answer.spec.js'];

/** The classic suites, run on the oldest supported STACK (#107 E6, #176). */
const LEGACY = ['smoke.spec.js', 'editor-rendering.spec.js', 'capture-flush.spec.js', 'visible-value.spec.js',
    'equiv.spec.js', 'unicode.spec.js', 'readonly-review.spec.js', 'subscripts.spec.js'];

/**
 * The specs of the second part of the default profile (minutes in CI run 49596411975, Moodle 4.5):
 * interop 14.3, behat_frozen_96 5.2, freetext_lifecycle 3.6, settings 2.8, freetext_unwritten 2.3
 * - 28 of 55 minutes.
 */
const SHARD_TWO = ['interop.spec.js', 'behat_frozen_96.spec.js', 'freetext_lifecycle.spec.js', 'settings.spec.js',
    'freetext_unwritten.spec.js'];

/** Profiles that run in parts, with the number of parts. */
const SHARDED = {default: 2};

const NAMES = ['default', 'firefox', 'webkit', 'legacy', 'xkb', 'nvda', 'plugins'];

/** The browser each profile runs in (the Firefox and the WebKit job; everything else Chromium). */
const BROWSER = {default: 'chromium', firefox: 'firefox', webkit: 'webkit', legacy: 'chromium', xkb: 'chromium',
    nvda: 'chromium', plugins: 'chromium'};

/**
 * The environment a profile's tests are collected in: the profile, its browser, the X display of
 * the XKB run, and the CI site contract (#111: mod_adaptivequiz is installed, so adaptivequiz.spec.js
 * declares its with-module cases). Every other SME_ variable of the calling process is dropped.
 *
 * @param {string} name Profile name.
 * @param {Object} env The calling environment.
 * @returns {Object} Environment for `playwright test --list`.
 */
function collectionEnv(name, env) {
    const clean = {};
    Object.keys(env).forEach((key) => {
        if (!key.startsWith('SME_')) {
            clean[key] = env[key];
        }
    });
    return Object.assign(clean, {SME_PROFILE: name, SME_BROWSER: BROWSER[name], SME_XKB_DISPLAY: name === 'xkb' ? ':0' : '',
        SME_ADAPTIVE_CMID: '1', SME_REQUIRE_ADAPTIVEQUIZ: '1'});
}

/**
 * The spec files of this directory (not of plugins/).
 *
 * @param {string} dir Directory.
 * @returns {string[]} File names, sorted.
 */
function specsIn(dir) {
    return fs.readdirSync(dir).filter((file) => file.endsWith('.spec.js')).sort();
}

/**
 * The spec files a profile runs, relative to this directory.
 *
 * @param {string} name Profile name.
 * @returns {string[]} Spec paths.
 */
function specs(name) {
    switch (name) {
        case 'default':
            return specsIn(__dirname).filter((file) => !OWN_RUN[file]);
        case 'firefox':
            return FIREFOX.slice();
        case 'webkit':
            return WEBKIT.slice();
        case 'legacy':
            return LEGACY.slice();
        case 'xkb':
            return ['keyboard-xkb.spec.js'];
        case 'nvda':
            return ['a11y-nvda.spec.js'];
        case 'plugins':
            return specsIn(path.join(__dirname, 'plugins')).map((file) => 'plugins/' + file);
        default:
            throw new Error(`Unknown Playwright profile "${name}" (known: ${NAMES.join(', ')})`);
    }
}

/**
 * The part of a profile this run executes: SME_SHARD "i/n" for a sharded profile, else null.
 *
 * @param {string} name Profile name.
 * @param {Object} env Environment.
 * @returns {?{index: number, total: number}} Part, or null for the whole profile.
 */
function shard(name, env) {
    const raw = String(env.SME_SHARD || '').trim();
    if (raw === '') {
        return null;
    }
    const m = raw.match(/^([1-9]\d*)\/([1-9]\d*)$/);
    if (!m || !SHARDED[name] || Number(m[2]) !== SHARDED[name] || Number(m[1]) > Number(m[2])) {
        throw new Error(`SME_SHARD "${raw}" is not a part of profile "${name}"`
            + (SHARDED[name] ? ` (1/${SHARDED[name]} to ${SHARDED[name]}/${SHARDED[name]})` : ' (it runs whole)'));
    }
    return {index: Number(m[1]), total: Number(m[2])};
}

/**
 * The spec files of one part of a profile (every spec of the profile without a part).
 *
 * @param {string} name Profile name.
 * @param {?{index: number, total: number}} part Part, or null.
 * @returns {string[]} Spec paths.
 */
function partSpecs(name, part) {
    const all = specs(name);
    if (!part) {
        return all;
    }
    const two = all.filter((file) => SHARD_TWO.includes(file));
    return part.index === 2 ? two : all.filter((file) => !two.includes(file));
}

/**
 * The spec files this run executes: its profile, and of that its part (SME_SHARD).
 *
 * @param {Object} env Environment.
 * @returns {string[]} Spec paths.
 */
function runSpecs(env) {
    const name = current(env);
    return partSpecs(name, shard(name, env));
}

/**
 * Why the parts of the sharded profiles are not an exact partition of them, one line each: every
 * spec of part 2 exists in its profile, and the parts together are the profile, with no spec twice.
 *
 * @returns {string[]} Problems (none when the parts are sound).
 */
function shardProblems() {
    const lines = [];
    Object.keys(SHARDED).forEach((name) => {
        const all = specs(name);
        if (name === 'default') {
            SHARD_TWO.filter((file) => !all.includes(file))
                .forEach((file) => lines.push(`${name}: part 2 names ${file}, which is not a spec of the profile`));
        }
        const parts = [];
        for (let i = 1; i <= SHARDED[name]; i++) {
            parts.push(partSpecs(name, {index: i, total: SHARDED[name]}));
        }
        const seen = parts.reduce((a, b) => a.concat(b), []);
        all.filter((file) => !seen.includes(file)).forEach((file) => lines.push(`${name}: ${file} is in no part`));
        seen.filter((file, i) => seen.indexOf(file) !== i).forEach((file) => lines.push(`${name}: ${file} is in two parts`));
        parts.forEach((files, i) => {
            if (!files.length) {
                lines.push(`${name}: part ${i + 1} has no spec`);
            }
        });
    });
    return lines;
}

/**
 * The profile of this run: SME_PROFILE, else the older switches (SME_PLUGINS, SME_NVDA,
 * SME_XKB_DISPLAY), else default.
 *
 * @param {Object} env Environment.
 * @returns {string} Profile name.
 */
function current(env) {
    if (env.SME_PROFILE) {
        specs(env.SME_PROFILE);
        return env.SME_PROFILE;
    }
    if (env.SME_PLUGINS) {
        return 'plugins';
    }
    if (env.SME_NVDA) {
        return 'nvda';
    }
    if (env.SME_XKB_DISPLAY) {
        return 'xkb';
    }
    return 'default';
}

/**
 * The tests of a Playwright JSON report (or `--list` output), as "spec :: title path" keys with
 * their test entries.
 *
 * @param {Object} report Parsed JSON report.
 * @returns {Map<string, Object[]>} Key to the tests (one per project) of that spec entry.
 */
function testsOf(report) {
    const found = new Map();
    const walk = (suite, titles) => {
        const here = suite.title && !suite.title.endsWith('.spec.js') ? titles.concat([suite.title]) : titles;
        (suite.specs || []).forEach((spec) => {
            const file = (spec.file || suite.file || '').replace(/\\/g, '/');
            const key = `${file} :: ${here.concat([spec.title]).join(' > ')}`;
            found.set(key, (found.get(key) || []).concat(spec.tests || []));
        });
        (suite.suites || []).forEach((child) => walk(child, here));
    };
    (report.suites || []).forEach((suite) => walk(suite, []));
    return found;
}

/**
 * The manifest: spec path to the sorted keys of its tests.
 *
 * @returns {Object} Parsed manifest.json.
 */
function manifest() {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8'));
}

/**
 * Sorted copy of a spec -> keys map.
 *
 * @param {Object} map Spec path to keys.
 * @returns {Object} Sorted.
 */
function sortedMap(map) {
    const sorted = {};
    Object.keys(map).sort().forEach((spec) => {
        sorted[spec] = map[spec].slice().sort();
    });
    return sorted;
}

/**
 * List the tests of one profile with Playwright, without running anything.
 *
 * @param {string} name Profile name.
 * @returns {Object} Spec path to sorted test keys.
 */
function listProfile(name) {
    const {execFileSync} = require('child_process');
    const raw = execFileSync('npx', ['playwright', 'test', '--list', '--reporter=json'], {
        cwd: __dirname,
        env: collectionEnv(name, process.env),
        maxBuffer: 64 * 1024 * 1024,
    }).toString();
    const map = {};
    testsOf(JSON.parse(raw)).forEach((tests, key) => {
        const spec = key.split(' :: ')[0];
        map[spec] = map[spec] || [];
        if (!map[spec].includes(key)) {
            map[spec].push(key);
        }
    });
    return sortedMap(map);
}

/**
 * List every test of every profile, profile by profile.
 *
 * @returns {Object} Profile to (spec path to sorted test keys).
 */
function listAll() {
    const all = {};
    NAMES.forEach((name) => {
        // The NVDA suite loads its screen reader at import: only Windows can list it. Elsewhere its
        // entries are kept as they are (a11y-nvda.yml checks them on Windows).
        if (name === 'nvda' && process.platform !== 'win32') {
            all.nvda = sortedMap((manifest().nvda) || {});
            return;
        }
        all[name] = listProfile(name);
    });
    return all;
}

/**
 * The differences between two manifests, one line per test.
 *
 * @param {Object} want The specs' manifest.
 * @param {Object} have manifest.json.
 * @returns {string[]} "profile: missing|extra: key" lines.
 */
function difference(want, have) {
    const lines = [];
    NAMES.forEach((name) => {
        const keys = (m) => Object.values((m || {})[name] || {}).reduce((a, b) => a.concat(b), []);
        const w = keys(want);
        const h = keys(have);
        w.filter((key) => !h.includes(key)).forEach((key) => lines.push(`${name}: not in manifest.json: ${key}`));
        h.filter((key) => !w.includes(key)).forEach((key) => lines.push(`${name}: in manifest.json, not collected: ${key}`));
        const ws = Object.keys((want || {})[name] || {});
        const hs = Object.keys((have || {})[name] || {});
        ws.filter((spec) => !hs.includes(spec)).forEach((spec) => lines.push(`${name}: spec not in manifest.json: ${spec}`));
        hs.filter((spec) => !ws.includes(spec)).forEach((spec) => lines.push(`${name}: spec in manifest.json, not collected: ${spec}`));
    });
    Object.keys(have || {}).filter((name) => !NAMES.includes(name)).forEach((name) => lines.push(`unknown profile: ${name}`));
    return lines;
}

/**
 * Playwright's testMatch for a profile: one regular expression per spec, matched against the
 * absolute path of a file with either separator.
 *
 * Absolute paths as glob strings do not match on Windows: there the backslashes of the path are
 * read as glob escapes, and the NVDA job (the only Windows job) found no test at all - "Error: No
 * tests found" (a11y-nvda.yml, run 48604756141, attempt 1).
 *
 * @param {string} name Profile name.
 * @param {string} [dir] Directory of the specs (this directory).
 * @param {?{index: number, total: number}} [portion] Part of a sharded profile, or null for all.
 * @returns {RegExp[]} One expression per spec.
 */
function testMatch(name, dir = __dirname, portion = null) {
    const quote = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const root = dir.split(/[\\/]+/).filter((part) => part !== '').map(quote).join('[\\\\/]+');
    return partSpecs(name, portion).map((file) => new RegExp('(^|[\\\\/])' + root + '[\\\\/]+'
        + file.split('/').map(quote).join('[\\\\/]+') + '$'));
}

module.exports = {NAMES, OWN_RUN, BROWSER, SHARD_TWO, SHARDED, specs, current, shard, partSpecs, runSpecs, shardProblems,
    testsOf, manifest, collectionEnv, difference, testMatch};

if (require.main === module) {
    const arg = process.argv[2];
    if (arg === '--write-manifest') {
        fs.writeFileSync(path.join(__dirname, 'manifest.json'), JSON.stringify(listAll(), null, 1) + '\n');
        process.stdout.write('manifest.json written\n');
    } else if (arg === '--check-manifest') {
        const lines = shardProblems().concat(difference(listAll(), manifest()));
        if (lines.length) {
            process.stderr.write(lines.join('\n') + '\nmanifest.json does not match the specs: check the '
                + 'differences above, then node profiles.js --write-manifest\n');
            process.exitCode = 1;
        } else {
            process.stdout.write('manifest.json matches the specs\n');
        }
    } else {
        process.stdout.write(runSpecs(process.env).join('\n') + '\n');
    }
}
