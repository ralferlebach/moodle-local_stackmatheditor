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

/**
 * #178: the gate over the functional domains of the JavaScript (coverage_domains.js), on data the
 * test writes itself: complete data passes; exactly the percentage is not above it; a source
 * without a domain, in two domains, unknown or missing in the summary, counters that are none, a
 * missing fork report or an unknown option end with exit 2 - nothing drops out of the figures.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawnSync} = require('child_process');
const {MODULES} = require('./amd_loader');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sme-domains-'));
const file = (name) => path.join(work, name);
const write = (name, data) => fs.writeFileSync(file(name), typeof data === 'string' ? data : JSON.stringify(data));

afterAll(() => fs.rmSync(work, {recursive: true, force: true}));

/**
 * Counters of one source as Istanbul's summary has them.
 *
 * @param {number} covered Covered of ten branches; everything else is complete.
 * @returns {Object} Entry.
 */
const entry = (covered) => ({statements: {covered: 10, total: 10}, lines: {covered: 10, total: 10},
    functions: {covered: 1, total: 1}, branches: {covered, total: 10}});

/**
 * Run the gate on two sources in two domains.
 *
 * @param {Object} [change] {domains, summary, fork, args}.
 * @returns {{status: number, out: string, err: string}} Result.
 */
function gate(change = {}) {
    fs.mkdirSync(file('src'), {recursive: true});
    write('src/a.js', '');
    write('src/b.js', '');
    write('domains.json', change.domains || {js: {One: ['a.js'], Two: ['b.js']}});
    write('summary.json', change.summary || {total: entry(1), '/x/amd/src/a.js': entry(10), '/x/amd/src/b.js': entry(10)});
    write('fork.json', change.fork || {statements: [9, 9], lines: [9, 9], branches: [10, 10]});
    const args = [path.join(__dirname, 'coverage_domains.js'), file('summary.json'), `--fork=${file('fork.json')}`,
        `--domains=${file('domains.json')}`, `--sources=${file('src')}`].concat(change.args || ['--above=90']);
    const run = spawnSync(process.execPath, args, {encoding: 'utf8'});
    return {status: run.status, out: run.stdout, err: run.stderr};
}

test('complete data passes and is written with its counters', () => {
    const run = gate({args: ['--above=90', `--json=${file('out.json')}`, `--text=${file('out.txt')}`, '--sha=abc']});
    expect([run.status, run.err]).toEqual([0, '']);
    const json = JSON.parse(fs.readFileSync(file('out.json'), 'utf8'));
    expect(json.sha).toBe('abc');
    expect(json.domains.One.branches).toEqual([10, 10]);
    expect(json.files['b.js'].domain).toBe('Two');
    expect(fs.readFileSync(file('out.txt'), 'utf8')).toContain('MathQuill fork');
});

test('the sources of the input methods belong to the scope, by the name of their method', () => {
    const dir = path.join(work, 'plugin', 'input', 'flick', 'amd', 'src');
    const own = path.join(work, 'plugin', 'amd', 'src');
    fs.mkdirSync(dir, {recursive: true});
    fs.mkdirSync(own, {recursive: true});
    fs.mkdirSync(path.join(work, 'plugin', 'input', 'plain'));
    write('plugin/amd/src/a.js', '');
    write('plugin/input/flick/amd/src/a.js', '');
    const summary = {[`${own}/a.js`]: entry(10), [`${dir}/a.js`]: entry(9)};
    const run = (js) => gate({domains: {js}, summary, args: ['--above=90', `--sources=${own}`]});
    expect(run({One: ['a.js']}).err).toContain('no domain for flick/a.js');
    expect(run({One: ['a.js'], Two: ['flick/a.js']}).err).toContain('Two: branches 90.00% (9/10)');
});

test('exactly 90 % is not above 90 %, in a domain and in the fork; without a percentage it only reports', () => {
    const summary = {'/x/a.js': entry(10), '/x/b.js': entry(9)};
    const below = gate({summary});
    expect(below.status).toBe(1);
    expect(below.err).toBe('coverage_domains: FAIL Two: branches 90.00% (9/10) not above 90%\n');
    expect(gate({summary, args: []}).status).toBe(0);
    expect(gate({summary, args: ['--above=89.99']}).status).toBe(0);
    const fork = gate({fork: {statements: [9, 9], lines: [9, 9], branches: [9, 10]}});
    expect([fork.status, fork.err]).toEqual([1, expect.stringContaining('MathQuill fork (its own changes): branches')]);
});

test('files of one domain are added up; nothing to count is no 100 %', () => {
    const none = {statements: {covered: 1, total: 1}, lines: {covered: 1, total: 1}, functions: {covered: 0, total: 0},
        branches: {covered: 0, total: 0}};
    const run = gate({domains: {js: {One: ['a.js', 'b.js']}}, summary: {'/x/a.js': entry(9), '/x/b.js': entry(10)}});
    expect([run.status, /One .*95\.00% 19\/20/.test(run.out)]).toEqual([0, true]);
    expect(gate({summary: {'/x/a.js': entry(10), '/x/b.js': none}}).out).toContain('n/a 0/0');
});

test.each([
    ['a source without a domain', {domains: {js: {One: ['a.js']}}}, 'no domain for b.js'],
    ['a source in two domains', {domains: {js: {One: ['a.js', 'b.js'], Two: ['b.js']}}}, 'b.js belongs to two domains'],
    ['a domain with an unknown source', {domains: {js: {One: ['a.js', 'b.js', 'c.js']}}}, 'c.js is no source'],
    ['no domains', {domains: {php: {}}}, 'no JavaScript domains'],
    ['a source the summary does not have', {summary: {'/x/a.js': entry(10)}}, 'b.js is not in the coverage summary'],
    ['counters that are none', {summary: {'/x/a.js': entry(10), '/x/b.js': {statements: {covered: 2, total: 1}}}}, 'no counters'],
    ['a fork report without counters', {fork: {statements: [1, 1], lines: [1, 1]}}, 'no counters for the fork'],
    ['a summary that is no JSON', {summary: 'x'}, 'not readable'],
    ['an unknown option', {args: ['--min=3']}, 'unknown argument'],
    ['a percentage that is none', {args: ['--above=high']}, 'must be a number'],
])('%s: exit 2', (_, change, message) => {
    const run = gate(change);
    expect([run.status, run.err]).toEqual([2, expect.stringContaining(message)]);
});

test('the domains of the repository name every source exactly once', () => {
    const {js} = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'coverage-domains.json'), 'utf8'));
    const named = Object.values(js).flat().sort();
    // An input method's source is named with its method: "flick/layout.js".
    expect(named).toEqual(MODULES.map((name) => `${name.replace('smeinput_', '')}.js`).sort());
    const run = spawnSync(process.execPath, [path.join(__dirname, 'coverage_domains.js')], {encoding: 'utf8'});
    expect(run.status).toBe(2);
});
