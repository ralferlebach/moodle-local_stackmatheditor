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
 * Jest globalSetup (#147): the sources amd_loader.js cannot evaluate as they are, prepared once
 * per run by Babel 8 in plain Node.
 *
 * Two kinds of source need Babel: the five ES modules in amd/src (tiny_*.js), which Moodle's
 * build turns into AMD and so does this step (@babel/plugin-transform-modules-amd), and - in a
 * coverage run (SME_JS_COVERAGE=1) - every source, instrumented with Istanbul
 * (babel-plugin-istanbul, the instrumenter Jest uses, from tests/jest) under its own path in
 * amd/src, before any other transformation.
 *
 * Babel 8 lives in a package of its own, tests/jest/amd-transform, with its own lockfile: Jest
 * 30 itself runs on Babel 7 (babel-jest, jest-snapshot), and one tree with both majors is no
 * peer-consistent install (#140, #147). Babel 8 is published as ES modules only, which Jest's
 * module registry does not load; Jest's globalSetup runs in plain Node, where it is imported.
 *
 * What it writes, per source: the code to evaluate, the Istanbul counters as instrumented (all
 * at zero, for a source no test runs) and the SHA-256 of the source it was made from. The
 * directory is a function of the checkout's path and the mode; amd_loader.js reads it and
 * refuses an entry whose source has changed since.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {createRequire} = require('module');
const {pathToFileURL} = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
const AMD_SRC = path.join(ROOT, 'amd', 'src');
const TRANSFORM = path.join(__dirname, 'amd-transform');

/**
 * Whether this run instruments for coverage.
 *
 * @returns {boolean} SME_JS_COVERAGE=1.
 */
function coverage() {
    return process.env.SME_JS_COVERAGE === '1';
}

/**
 * Whether a source is an ES module (import/export at the start of a line).
 *
 * @param {string} source File content.
 * @returns {boolean} True for an ES module.
 */
function isEsm(source) {
    return /^\s*(import|export)\s/m.test(source);
}

/**
 * SHA-256 of a text.
 *
 * @param {string} text Text.
 * @returns {string} Hex digest.
 */
function sha256(text) {
    return crypto.createHash('sha256').update(text).digest('hex');
}

/**
 * Where the prepared sources of this checkout and mode are.
 *
 * @param {boolean} [instrumented] Coverage run; default: this run's mode.
 * @returns {string} Directory.
 */
function dir(instrumented = coverage()) {
    return path.join(__dirname, 'node_modules', '.cache', `sme-amd-${sha256(ROOT).slice(0, 12)}-${instrumented ? 'coverage' : 'plain'}`);
}

/**
 * The sources of the plugin and of its input methods (subplugins, 1.5).
 *
 * @returns {string[]} Absolute paths.
 */
function sources() {
    const input = path.join(ROOT, 'input');
    return [AMD_SRC].concat(fs.readdirSync(input).sort().map((name) => path.join(input, name, 'amd', 'src')))
        .flatMap((folder) => fs.readdirSync(folder).filter((f) => f.endsWith('.js')).sort().map((f) => path.join(folder, f)));
}

/**
 * Where the prepared form of a source is.
 *
 * @param {string} file Absolute path of the source.
 * @param {boolean} [instrumented] Coverage run; default: this run's mode.
 * @returns {string} Path.
 */
function entry(file, instrumented = coverage()) {
    // Two input methods may have a module of the same name.
    return path.join(dir(instrumented), path.relative(ROOT, file).split(path.sep).join('_') + '.json');
}

/**
 * Babel 8 and the AMD plugin from tests/jest/amd-transform; Istanbul's plugin from tests/jest.
 *
 * @returns {Promise<{babel: Object, amd: Function, istanbul: Function}>} The tools.
 */
async function tools() {
    const resolve = createRequire(path.join(TRANSFORM, 'package.json'));
    let core;
    try {
        core = resolve.resolve('@babel/core');
    } catch (e) {
        throw new Error('tests/jest/amd-transform is not installed: run `npm ci` in tests/jest/amd-transform (#147).');
    }
    const babel = await import(pathToFileURL(core).href);
    const amd = (await import(pathToFileURL(resolve.resolve('@babel/plugin-transform-modules-amd')).href)).default;
    // Jest's own instrumenter (declared in tests/jest at the version @jest/transform uses), as
    // before #147; it supports Babel ^7 and ^8 (api.assertVersion in babel-plugin-istanbul 8).
    const istanbul = require('babel-plugin-istanbul');
    return {babel, amd, istanbul: istanbul.default || istanbul};
}

/**
 * Prepare one source.
 *
 * @param {Object} use tools().
 * @param {string} file Absolute path in amd/src.
 * @param {string} source File content.
 * @param {boolean} instrumented Coverage run.
 * @returns {{sha256: string, code: string, esm: boolean, initial: ?Object}} The entry.
 */
function transform(use, file, source, instrumented) {
    const esm = isEsm(source);
    const plugins = [];
    let initial = null;
    if (instrumented) {
        plugins.push([use.istanbul, {cwd: ROOT, include: ['amd/src/**/*.js', 'input/*/amd/src/**/*.js'],
            excludeNodeModules: true, useInlineSourceMaps: false,
            onCover: (f, fileCoverage) => {
                initial = fileCoverage;
            }}]);
    }
    if (esm) {
        plugins.push(use.amd);
    }
    const out = use.babel.transformSync(source, {filename: file, babelrc: false, configFile: false,
        sourceType: esm ? 'module' : 'script', compact: false, plugins});
    return {sha256: sha256(source), code: out.code, esm, initial};
}

/**
 * Jest globalSetup: prepare every source that needs Babel in this mode.
 *
 * @returns {Promise<void>}
 */
async function globalSetup() {
    const instrumented = coverage();
    const target = dir(instrumented);
    fs.mkdirSync(target, {recursive: true});
    let use = null;
    for (const file of sources()) {
        const source = fs.readFileSync(file, 'utf8');
        if (!instrumented && !isEsm(source)) {
            continue;
        }
        use = use || await tools();
        const prepared = transform(use, file, source, instrumented);
        // Written whole: a second run of the same checkout never reads half an entry.
        const out = entry(file, instrumented);
        fs.writeFileSync(out + '.' + process.pid, JSON.stringify(prepared));
        fs.renameSync(out + '.' + process.pid, out);
    }
}

module.exports = globalSetup;
module.exports.dir = dir;
module.exports.entry = entry;
module.exports.sources = sources;
module.exports.isEsm = isEsm;
module.exports.sha256 = sha256;
module.exports.transform = transform;
module.exports.tools = tools;
