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
 *   firefox  the agreed Firefox subset (playwright.yml, R6)
 *   legacy   the classic suites on a site with STACK older than 4.13 (tests/release/legacy)
 *   xkb      keyboard-xkb.spec.js on an X display with the German layout (tests/release/xkb)
 *   nvda     a11y-nvda.spec.js with NVDA on Windows (a11y-nvda.yml)
 *   plugins  plugins/*.spec.js on a site with the optional plugins (plugins/seed-plugins.php)
 *
 * manifest.json lists the title of every test of every spec. run-summary.js fails a run when a
 * test of its profile's specs is missing from the report or the report holds a test the manifest
 * does not know, so a test dropped inside a spec is as visible as a spec that collected nothing.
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
const OWN_RUN = {'a11y-nvda.spec.js': 'nvda', 'keyboard-xkb.spec.js': 'xkb'};

/** The Firefox subset agreed for the Firefox job (R6). */
const FIREFOX = ['smoke.spec.js', 'editor-rendering.spec.js', 'visible-value.spec.js', 'multiline.spec.js',
    'equiv.spec.js', 'units-and-systems.spec.js', 'unicode.spec.js', 'dimension.spec.js', 'readonly-review.spec.js',
    'mathjax-lifecycle.spec.js', 'jsxgraph.spec.js', 'interop.spec.js', 'toolbar_layout.spec.js',
    'conversion-browser.spec.js'];

/** The classic suites that run on STACK without the freetext input (#107, E6). */
const LEGACY = ['smoke.spec.js', 'editor-rendering.spec.js', 'capture-flush.spec.js', 'visible-value.spec.js',
    'equiv.spec.js', 'unicode.spec.js', 'readonly-review.spec.js'];

const NAMES = ['default', 'firefox', 'legacy', 'xkb', 'nvda', 'plugins'];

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
 * List every test of every profile with Playwright, without running anything.
 *
 * @returns {Object} Spec path to sorted test keys.
 */
function listAll() {
    const {execFileSync} = require('child_process');
    const all = {};
    // The NVDA suite loads its screen reader at import: only Windows can list it. Elsewhere its
    // manifest entries are kept as they are (a11y-nvda.yml checks them on Windows).
    const listable = NAMES.filter((name) => name !== 'nvda' || process.platform === 'win32');
    if (!listable.includes('nvda')) {
        const kept = manifest();
        specs('nvda').forEach((spec) => {
            all[spec] = (kept[spec] || []).slice();
        });
    }
    listable.forEach((name) => {
        const raw = execFileSync('npx', ['playwright', 'test', '--list', '--reporter=json'], {
            cwd: __dirname,
            // The CI contract: mod_adaptivequiz is installed (SME_REQUIRE_ADAPTIVEQUIZ, #111), so
            // adaptivequiz.spec.js declares its with-module cases.
            env: Object.assign({}, process.env, {SME_PROFILE: name, SME_XKB_DISPLAY: name === 'xkb' ? ':0' : '',
                SME_ADAPTIVE_CMID: process.env.SME_ADAPTIVE_CMID || '1'}),
            maxBuffer: 64 * 1024 * 1024,
        }).toString();
        testsOf(JSON.parse(raw)).forEach((tests, key) => {
            const spec = key.split(' :: ')[0];
            all[spec] = all[spec] || [];
            if (!all[spec].includes(key)) {
                all[spec].push(key);
            }
        });
    });
    Object.keys(all).forEach((spec) => all[spec].sort());
    const sorted = {};
    Object.keys(all).sort().forEach((spec) => {
        sorted[spec] = all[spec];
    });
    return sorted;
}

module.exports = {NAMES, OWN_RUN, specs, current, testsOf, manifest};

if (require.main === module) {
    const arg = process.argv[2];
    if (arg === '--write-manifest') {
        fs.writeFileSync(path.join(__dirname, 'manifest.json'), JSON.stringify(listAll(), null, 1) + '\n');
        process.stdout.write('manifest.json written\n');
    } else if (arg === '--check-manifest') {
        const want = JSON.stringify(listAll());
        const have = JSON.stringify(manifest());
        if (want !== have) {
            process.stderr.write('manifest.json does not match the specs: run node profiles.js --write-manifest\n');
            process.exitCode = 1;
        } else {
            process.stdout.write('manifest.json matches the specs\n');
        }
    } else {
        process.stdout.write(specs(current(process.env)).join('\n') + '\n');
    }
}
