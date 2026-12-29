/**
 * @jest-environment ./jsdom_environment.js
 */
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
/**
 * #147 (#140): the Babel toolchain of the Jest tests is two peer-consistent package sets.
 *
 * Jest 30 runs on Babel 7 (tests/jest); the ES modules of amd/src are turned into AMD by Babel 8
 * (tests/jest/amd-transform, @babel/plugin-transform-modules-amd 8 needs @babel/core ^8). Each
 * lockfile has to satisfy every peer dependency it lists with a version of the same lockfile -
 * what `npm ci` installs without --force or --legacy-peer-deps.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const semver = require('semver');

/**
 * A lockfile's packages.
 *
 * @param {string} dir Directory of the package.
 * @returns {Object} Lockfile "packages".
 */
function lock(dir) {
    return JSON.parse(fs.readFileSync(path.join(dir, 'package-lock.json'), 'utf8')).packages;
}

/**
 * The version a package at a lockfile path resolves a dependency to (Node's lookup upwards).
 *
 * @param {Object} packages Lockfile "packages".
 * @param {string} at Lockfile path of the dependent ('' for the root).
 * @param {string} name Dependency.
 * @returns {?string} Version or null.
 */
function resolved(packages, at, name) {
    let base = at;
    for (;;) {
        const key = (base ? base + '/' : '') + 'node_modules/' + name;
        if (packages[key]) {
            return packages[key].version;
        }
        if (!base) {
            return null;
        }
        const cut = base.lastIndexOf('/node_modules/');
        base = cut < 0 ? '' : base.slice(0, cut);
    }
}

/**
 * Every peer dependency of a lockfile that it does not satisfy.
 *
 * @param {string} dir Directory of the package.
 * @returns {string[]} "dependent: peer range (resolved)".
 */
function unmetPeers(dir) {
    const packages = lock(dir);
    const unmet = [];
    Object.entries(packages).forEach(([at, pkg]) => {
        Object.entries(pkg.peerDependencies || {}).forEach(([name, range]) => {
            const optional = ((pkg.peerDependenciesMeta || {})[name] || {}).optional;
            const version = resolved(packages, at, name);
            if (version === null ? !optional : !semver.satisfies(version, range, {includePrerelease: true})) {
                unmet.push(`${at}: ${name} ${range} (${version})`);
            }
        });
    });
    return unmet;
}

const JEST = __dirname;
const TRANSFORM = path.join(__dirname, 'amd-transform');

describe('#147 Babel toolchain', () => {
    test.each([['tests/jest', JEST], ['tests/jest/amd-transform', TRANSFORM]])('%s: every peer is met', (name, dir) => {
        expect(unmetPeers(dir)).toEqual([]);
    });

    test('Babel 8 with its AMD plugin in amd-transform, pinned; Jest keeps Babel 7; no Babel 8 in Jest\'s tree', () => {
        const sub = JSON.parse(fs.readFileSync(path.join(TRANSFORM, 'package.json'), 'utf8')).devDependencies;
        expect(Object.keys(sub).sort()).toEqual(['@babel/core', '@babel/plugin-transform-modules-amd']);
        Object.values(sub).forEach((version) => expect(semver.valid(version)).toBe(version));
        expect(semver.major(sub['@babel/core'])).toBe(8);
        expect(semver.major(sub['@babel/plugin-transform-modules-amd'])).toBe(8);
        const packages = lock(TRANSFORM);
        expect(packages['node_modules/@babel/core'].version).toBe(sub['@babel/core']);
        expect(packages['node_modules/@babel/plugin-transform-modules-amd'].version).toBe(sub['@babel/plugin-transform-modules-amd']);

        const root = JSON.parse(fs.readFileSync(path.join(JEST, 'package.json'), 'utf8')).devDependencies;
        expect(Object.keys(root).filter((n) => n.indexOf('@babel/') === 0)).toEqual([]);
        const jest = lock(JEST);
        Object.entries(jest).filter(([at]) => /node_modules\/@babel\/core$/.test(at)).forEach(([at, pkg]) => {
            expect(`${at} ${semver.major(pkg.version)}`).toBe(`${at} 7`);
        });
        // Istanbul's plugin, which amd_prepare.js takes from tests/jest, supports both majors; it and
        // semver (this test) are declared there, pinned to what Jest's tree resolves - no hoisting
        // is relied on (re-audit 2026122100).
        expect(jest['node_modules/babel-plugin-istanbul'].version).toMatch(/^8\./);
        for (const name of ['babel-plugin-istanbul', 'semver']) {
            expect(root[name]).toBe(jest['node_modules/' + name].version);
        }
    });

    test('the lookup follows Node: nested first, then upwards', () => {
        const packages = {
            'node_modules/a': {version: '1.0.0'},
            'node_modules/b': {version: '1.0.0'},
            'node_modules/b/node_modules/a': {version: '2.0.0'},
        };
        expect(resolved(packages, 'node_modules/b', 'a')).toBe('2.0.0');
        expect(resolved(packages, 'node_modules/c', 'a')).toBe('1.0.0');
        expect(resolved(packages, '', 'x')).toBe(null);
    });
});
