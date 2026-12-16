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
 * Minimal AMD loader for Jest.
 *
 * The modules in amd/src are plain `define([deps], factory)` modules. This loader evaluates the
 * SOURCE file (not the build) with a stub `define`, hands the factory the dependencies passed in
 * and returns what the factory returns. Dependencies on the plugin's own modules
 * (local_stackmatheditor/...) are loaded the same way; any other unknown dependency fails loudly:
 * a module that silently received `undefined` would test something other than what ships.
 *
 * Coverage (#132): with SME_JS_COVERAGE=1 (`npm run coverage`) every source file is instrumented
 * with Istanbul (babel-plugin-istanbul, the instrumenter Jest uses) under its own path in
 * amd/src, so the report counts what the tests ran in the real source - a `new Function` module
 * is invisible to Jest's own instrumentation. The five ES-module sources (tiny_*.js) are turned
 * into AMD by Babel as Moodle's build does, instrumented before that, on the original code.
 * Without the variable nothing is instrumented and the loader evaluates the plain source.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const AMD_SRC = path.join(ROOT, 'amd', 'src');
const COVERAGE = process.env.SME_JS_COVERAGE === '1';
/** Transformed sources of this test file, by path. */
const prepared = new Map();

/**
 * The code a source file is evaluated as: unchanged, or instrumented for coverage; an ES module
 * becomes an AMD module.
 *
 * @param {string} file Absolute path in amd/src.
 * @param {string} source File content.
 * @returns {{code: string, esm: boolean}} Code to evaluate and whether it was an ES module.
 */
function prepare(file, source) {
    const esm = /^\s*(import|export)\s/m.test(source);
    if (!COVERAGE && !esm) {
        return {code: source, esm};
    }
    // One transformation per file and test file: modules are loaded many times per suite.
    const cached = prepared.get(file);
    if (cached && cached.source === source) {
        return cached.result;
    }
    const babel = require('@babel/core');
    const plugins = [];
    let initial = null;
    if (COVERAGE) {
        plugins.push([require('babel-plugin-istanbul'), {cwd: ROOT, include: ['amd/src/**/*.js'],
            excludeNodeModules: true, useInlineSourceMaps: false,
            onCover: (f, fileCoverage) => {
                initial = fileCoverage;
            }}]);
    }
    if (esm) {
        plugins.push(require('@babel/plugin-transform-modules-amd'));
    }
    const out = babel.transformSync(source, {filename: file, babelrc: false, configFile: false,
        sourceType: esm ? 'module' : 'script', compact: false, plugins});
    // The counters as instrumented, all at zero (for a source no test runs).
    const result = {code: out.code, esm, initial};
    prepared.set(file, {source, result});
    return result;
}

/**
 * Run a module's code with a `define` that takes an optional id, the dependency ids and the
 * factory; 'exports' is the module's export object (Babel's AMD output of an ES module).
 *
 * @param {string} code Code to evaluate.
 * @param {Function} resolve Maps a dependency id to its value.
 * @param {string} file For the error message.
 * @returns {*} The module's export.
 */
function run(code, resolve, file) {
    let exported;
    let defined = false;
    const define = (...args) => {
        const factory = args.pop();
        const ids = Array.isArray(args[args.length - 1]) ? args.pop() : [];
        const exportsObject = {};
        const values = ids.map((id) => (id === 'exports' ? exportsObject : resolve(id)));
        const returned = typeof factory === 'function' ? factory(...values) : factory;
        exported = typeof returned === 'undefined' ? exportsObject : returned;
        defined = true;
    };
    // eslint-disable-next-line no-new-func
    new Function('define', code)(define);
    if (!defined) {
        throw new Error(`${file} did not call define().`);
    }
    return exported;
}

/**
 * Load one AMD module from amd/src.
 *
 * @param {string} name Module file name without extension, e.g. 'tex2max'.
 * @param {Object} [deps] Map of dependency id to the value handed to the factory.
 * @returns {*} The module's export.
 */
function loadAmd(name, deps = {}) {
    const file = path.join(AMD_SRC, name + '.js');
    const {code} = prepare(file, fs.readFileSync(file, 'utf8'));
    return run(code, (id) => {
        if (Object.prototype.hasOwnProperty.call(deps, id)) {
            return deps[id];
        }
        // The plugin's own modules are loaded from amd/src as well.
        if (id.indexOf('local_stackmatheditor/') === 0) {
            return loadAmd(id.substring('local_stackmatheditor/'.length), deps);
        }
        throw new Error(`AMD module '${name}' needs '${id}' - pass it to loadAmd().`);
    }, file);
}

/**
 * Load a module from amd/build, as Moodle's build made it (ES modules: tiny_*.js).
 *
 * The build is a named AMD module whose first dependency may be "exports" (Babel's output).
 * Modules of this plugin it needs are loaded from amd/src (loadAmd) unless passed in deps.
 *
 * @param {string} name Module name without component, e.g. 'tiny_commands'.
 * @param {Object} [deps] Map of dependency id => value.
 * @returns {*} The module.
 */
function loadBuilt(name, deps = {}) {
    const file = path.join(AMD_SRC, '..', 'build', name + '.min.js');
    const source = fs.readFileSync(file, 'utf8');
    let exported;
    const define = (id, ids, factory) => {
        const exportsObject = {};
        const args = ids.map((dep) => {
            if (dep === 'exports') {
                return exportsObject;
            }
            if (Object.prototype.hasOwnProperty.call(deps, dep)) {
                return deps[dep];
            }
            if (dep.indexOf('local_stackmatheditor/tiny_') === 0) {
                return loadBuilt(dep.substring('local_stackmatheditor/'.length), deps);
            }
            if (dep.indexOf('local_stackmatheditor/') === 0) {
                return loadAmd(dep.substring('local_stackmatheditor/'.length), deps);
            }
            throw new Error(`Built module '${name}' needs '${dep}' - pass it to loadBuilt().`);
        });
        const returned = factory(...args);
        exported = typeof returned === 'undefined' ? exportsObject : returned;
    };
    // eslint-disable-next-line no-new-func
    new Function('define', source)(define);
    return exported;
}

/**
 * Load the server-side definitions the converters receive in production.
 *
 * tests/jest/fixtures/definitions.json is an export of definitions::export_for_js() (the keys the
 * converters read). tests/unit/jest_fixture_test.php fails as soon as the fixture and the PHP
 * definitions drift apart, so the Jest tests never run against outdated definitions.
 *
 * @param {Object} [overrides] Keys to add or replace, e.g. {usePercentPi: true}.
 * @returns {Object} Definitions object.
 */
function loadDefinitions(overrides = {}) {
    const file = path.join(__dirname, 'fixtures', 'definitions.json');
    return Object.assign(JSON.parse(fs.readFileSync(file, 'utf8')), overrides);
}

/** All implicit-multiplication / variable modes the converters support. */
const VARIABLE_MODES = ['explicit_single', 'explicit_multi', 'space_single', 'space_multi', 'stack'];

/** The JavaScript coverage scope: every source file in amd/src (#132). */
const SOURCES = fs.readdirSync(AMD_SRC).filter((f) => f.endsWith('.js')).sort();

/**
 * Coverage runs: put every source's Istanbul counters into the report without running any of its
 * code - the counters the instrumentation produced, all at zero. A source a test of this file
 * already ran keeps its hits; Jest adds up the counters of all test files.
 *
 * @returns {string[]} Absolute paths in the report.
 */
function registerUnrun() {
    const coverage = globalThis.__coverage__ || (globalThis.__coverage__ = {});
    return SOURCES.map((name) => {
        const file = path.join(AMD_SRC, name);
        const {initial} = prepare(file, fs.readFileSync(file, 'utf8'));
        if (!coverage[file]) {
            coverage[file] = JSON.parse(JSON.stringify(initial));
        }
        return file;
    });
}

module.exports = {loadAmd, loadBuilt, loadDefinitions, VARIABLE_MODES, SOURCES, registerUnrun};
