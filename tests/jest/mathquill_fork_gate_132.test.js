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
 * #132: the gate of the MathQuill fork's coverage fails closed (re-audit 2026121506).
 *
 * The real script (mathquill_fork_coverage.js) in its own process, on reports made from the
 * bundle's own instrumentation (--print-expected) with chosen counters:
 * - a complete report passes, with the expected scope, and is written as figures and raw report;
 * - 0 hits are counted as 0 % (not 100 %) and fail a minimum (exit 1), they are no missing data;
 * - empty maps (the re-audit's reproduction), missing or invalid counters, a changed span, another
 *   hash or schema, a file without the bundle, no files, a file that is no JSON, an invalid plugin
 *   summary, an inventory of another bundle: exit 2;
 * - a statement that starts on an unchanged line belongs to the scope when a changed line holds a
 *   part of it of its own (bundle lines 5884-5886), with its branch and both arms;
 * - re-audit 2026121701: lines are the start lines of the scope's statements (as Istanbul counts
 *   lines), the owned changed lines a diagnostic; the inventory's ranges are validated (whole
 *   numbers, inside the bundle, in order, not overlapping, adding up to its count); the scope is
 *   pinned (mathquill_fork_scope.json: 567 / 524 / 242) - smaller, larger, another bundle, a
 *   shortened but consistent inventory or no pin at all: exit 2.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawnSync} = require('child_process');

const SCRIPT = path.join(__dirname, 'mathquill_fork_coverage.js');
const BUNDLE = path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sme-fork-gate-'));

/**
 * Run the gate.
 *
 * @param {string[]} args Arguments.
 * @returns {{status: number, out: string, err: string}} Result.
 */
function gate(args) {
    const run = spawnSync(process.execPath, [SCRIPT].concat(args), {encoding: 'utf8'});
    return {status: run.status, out: run.stdout, err: run.stderr};
}

let expected;

/**
 * A report directory with one file per given coverage.
 *
 * @param {string} name Directory name.
 * @param {Array<Object|string>} files File coverages of the bundle, or raw file contents.
 * @returns {string} Directory.
 */
function reports(name, files) {
    const dir = path.join(work, name);
    fs.mkdirSync(dir, {recursive: true});
    files.forEach((file, i) => fs.writeFileSync(path.join(dir, `t${i}.json`),
        typeof file === 'string' ? file : JSON.stringify({[BUNDLE]: file})));
    return dir;
}

/**
 * A copy of the expected coverage with every counter set.
 *
 * @param {number} count Counter value.
 * @returns {Object} File coverage.
 */
function counted(count) {
    const file = JSON.parse(JSON.stringify(expected.coverage));
    Object.keys(file.s).forEach((id) => {
        file.s[id] = count;
    });
    Object.keys(file.f).forEach((id) => {
        file.f[id] = count;
    });
    Object.keys(file.b).forEach((id) => {
        file.b[id] = file.b[id].map(() => count);
    });
    return file;
}

/**
 * The pinned scope for an inventory: --print-expected with it, written as a scope file.
 *
 * @param {string} inventory Inventory file.
 * @param {string} name File name for the pin.
 * @returns {{file: string, scope: Object}} The pin.
 */
function pinnedFor(inventory, name) {
    const out = path.join(work, `expected-${name}`);
    expect(gate([`--print-expected=${out}`, `--inventory=${inventory}`]).status).toBe(0);
    const printed = JSON.parse(fs.readFileSync(out, 'utf8'));
    const file = path.join(work, name);
    fs.writeFileSync(file, JSON.stringify({bundlesha256: printed.bundlesha256, scope: printed.scope}));
    return {file, scope: printed.scope};
}

/**
 * A plugin summary.
 *
 * @param {Object} [total] Its total.
 * @returns {string} Path.
 */
function summary(total) {
    const file = path.join(work, `summary-${Math.random().toString(36).slice(2)}.json`);
    const pair = {total: 100, covered: 90, skipped: 0, pct: 90};
    fs.writeFileSync(file, JSON.stringify({total: total || {statements: pair, lines: pair, branches: pair, functions: pair}}));
    return file;
}

beforeAll(() => {
    const file = path.join(work, 'expected.json');
    const run = gate([`--print-expected=${file}`]);
    expect(run.status).toBe(0);
    expected = JSON.parse(fs.readFileSync(file, 'utf8'));
}, 60000);

afterAll(() => {
    fs.rmSync(work, {recursive: true, force: true});
});

describe('#132: the fork gate', () => {
    test('the expected scope is not empty and belongs to the inventory\'s bundle', () => {
        const inventory = JSON.parse(fs.readFileSync(path.join(__dirname, 'mathquill_fork_changes.json'), 'utf8'));
        expect(expected.bundlesha256).toBe(inventory.bundlesha256);
        expect(expected.scope.statements).toBeGreaterThan(0);
        expect(expected.scope.lines).toBeGreaterThan(0);
        expect(expected.scope.branches).toBeGreaterThan(0);
        expect(typeof expected.coverage.hash).toBe('string');
        expect(typeof expected.coverage._coverageSchema).toBe('string');
    });

    test('a complete report passes: the expected scope, figures and the compact raw report', () => {
        const json = path.join(work, 'ok.json');
        const raw = path.join(work, 'ok-raw.json');
        const run = gate([reports('ok', [counted(1), counted(0)]), `--json=${json}`, `--raw=${raw}`,
            `--plugin-summary=${summary()}`, '--min-statements=85', '--min-lines=85', '--min-branches=80']);
        expect(run.err).toBe('');
        expect(run.status).toBe(0);
        const result = JSON.parse(fs.readFileSync(json, 'utf8'));
        expect(result.measured).toEqual(expected.scope);
        expect(result.expected).toEqual(expected.scope);
        expect(result.percent).toEqual({statements: 100, lines: 100, branches: 100});
        expect(result.files).toBe(2);
        const report = JSON.parse(fs.readFileSync(raw, 'utf8'));
        expect(report.bundlesha256).toBe(expected.bundlesha256);
        expect(report.statements).toHaveLength(expected.scope.statements);
        expect(report.branches.reduce((n, b) => n + b.counts.length, 0)).toBe(expected.scope.branches);
    }, 30000);

    test('0 hits are 0 %, not 100 %: below a minimum it fails (exit 1), it is no missing data', () => {
        const json = path.join(work, 'zero.json');
        let run = gate([reports('zero', [counted(0)]), `--json=${json}`]);
        expect(run.status).toBe(0);
        expect(JSON.parse(fs.readFileSync(json, 'utf8')).percent).toEqual({statements: 0, lines: 0, branches: 0});
        run = gate([reports('zero', [counted(0)]), `--plugin-summary=${summary()}`, '--min-statements=85']);
        expect(run.status).toBe(1);
        expect(run.err).toMatch(/statements .* below 85%/);
    }, 30000);

    test.each([
        ['empty maps and counters (the re-audit\'s reproduction)', (f) => Object.assign(f, {statementMap: {}, branchMap: {}, s: {}, b: {}}),
            /statementMap missing or empty/],
        ['an empty branch map', (f) => Object.assign(f, {branchMap: {}}), /branchMap missing or empty/],
        ['no statement counters', (f) => delete f.s, /counters s missing/],
        ['a missing statement counter', (f) => delete f.s[Object.keys(f.s)[3]], /counters s incomplete/],
        ['a negative counter', (f) => {
            f.s[Object.keys(f.s)[0]] = -1;
        }, /counters s incomplete or invalid/],
        ['a counter that is no number', (f) => {
            f.s[Object.keys(f.s)[0]] = '1';
        }, /counters s incomplete or invalid/],
        ['a missing function counter', (f) => delete f.f[Object.keys(f.f)[0]], /counters f incomplete/],
        ['a missing branch', (f) => delete f.b[Object.keys(f.b)[0]], /counters b incomplete/],
        ['a missing branch arm', (f) => {
            f.b[Object.keys(f.b)[0]] = [1];
        }, /counters of branch .* incomplete/],
        ['a changed span', (f) => {
            f.statementMap[Object.keys(f.statementMap)[10]].start.line += 1;
        }, /statementMap differs/],
        ['a branch moved', (f) => {
            f.branchMap[Object.keys(f.branchMap)[5]].locations[0].end.column += 1;
        }, /branchMap differs/],
        ['another bundle or instrumentation (hash)', (f) => {
            f.hash = 'feedfacefeedfacefeedfacefeedfacefeedface';
        }, /another instrumentation/],
        ['another Istanbul coverage schema', (f) => {
            f._coverageSchema = 'deadbeef';
        }, /another instrumentation/],
    ])('%s: exit 2', (label, change, message) => {
        const file = counted(1);
        change(file);
        const run = gate([reports(`bad-${label.replace(/\W+/g, '-')}`, [counted(1), file]), `--plugin-summary=${summary()}`,
            '--min-statements=0']);
        expect(run.status).toBe(2);
        expect(run.err).toMatch(message);
    }, 30000);

    test.each([
        ['no report files', []],
        ['a file without the bundle', ['{"/elsewhere/mathquill.js": {}}']],
        ['a file that is no JSON', ['{']],
    ])('%s: exit 2', (label, files) => {
        const run = gate([reports(`files-${label.replace(/\W+/g, '-')}`, files)]);
        expect(run.status).toBe(2);
    }, 30000);

    test.each([
        ['without totals', {}],
        ['an empty denominator', {statements: {total: 0, covered: 0}, lines: {total: 10, covered: 9}, branches: {total: 10, covered: 9}}],
        ['covered above total', {statements: {total: 10, covered: 11}, lines: {total: 10, covered: 9}, branches: {total: 10, covered: 9}}],
        ['a missing counter', {statements: {total: 10}, lines: {total: 10, covered: 9}, branches: {total: 10, covered: 9}}],
    ])('a plugin summary %s: exit 2', (label, total) => {
        const run = gate([reports('ok', [counted(1)]), `--plugin-summary=${summary(total)}`]);
        expect(run.status).toBe(2);
        expect(run.err).toMatch(/no valid total/);
    }, 30000);

    test('an inventory of another bundle: exit 2', () => {
        const file = path.join(work, 'inventory-other.json');
        fs.writeFileSync(file, JSON.stringify({bundlesha256: '0'.repeat(64), ranges: [[1, 2]], lines: 2}));
        const run = gate([reports('ok', [counted(1)]), `--inventory=${file}`]);
        expect(run.status).toBe(2);
        expect(run.err).toMatch(/not the one of the inventory/);
    }, 30000);

    test('an inventory whose lines hold no code: empty scope, exit 2', () => {
        const file = path.join(work, 'inventory-empty.json');
        fs.writeFileSync(file, JSON.stringify({bundlesha256: expected.bundlesha256, ranges: [[1, 1]], lines: 1}));
        const run = gate([reports('ok', [counted(1)]), `--inventory=${file}`]);
        expect(run.status).toBe(2);
        expect(run.err).toMatch(/empty scope/);
    }, 30000);

    test('bundle lines 5884-5886: the "else if" that starts on an unchanged line counts, with both arms', () => {
        const inventory = path.join(work, 'inventory-5885.json');
        fs.writeFileSync(inventory, JSON.stringify({bundlesha256: expected.bundlesha256, ranges: [[5885, 5886]], lines: 2}));
        const scope = pinnedFor(inventory, 'scope-5885.json');
        const raw = path.join(work, 'raw-5885.json');
        const json = path.join(work, 'json-5885.json');
        const run = gate([reports('ok', [counted(1)]), `--inventory=${inventory}`, `--scope=${scope.file}`, `--raw=${raw}`,
            `--json=${json}`]);
        expect(run.err).toBe('');
        expect(run.status).toBe(0);
        // Lines as Istanbul counts them: the start lines 5884 (the "if") and 5886 (its return); the
        // comment line 5885 the fork added is only in the diagnostic of owned lines.
        const result = JSON.parse(fs.readFileSync(json, 'utf8'));
        expect(result.lines).toEqual([2, 2]);
        expect(result.ownedlines).toEqual([2, 2]);
        expect(scope.scope.lines).toBe(2);
        const report = JSON.parse(fs.readFileSync(raw, 'utf8'));
        const starts = report.statements.map((s) => s.span[0]);
        expect(starts).toContain(5884);
        expect(starts).toContain(5886);
        const branch = report.branches.find((b) => b.span[0] === 5884 && b.type === 'if');
        expect(branch).toBeDefined();
        expect(branch.counts).toHaveLength(2);
        // The start-line rule of build 2026121506 had neither the statement nor the branch.
        expect(report.statements.filter((s) => s.span[0] === 5884)).toHaveLength(1);
    }, 30000);

    test('the pinned scope is the one of the shipped bundle and inventory (567 / 524 / 242)', () => {
        const pinned = JSON.parse(fs.readFileSync(path.join(__dirname, 'mathquill_fork_scope.json'), 'utf8'));
        expect(pinned.bundlesha256).toBe(expected.bundlesha256);
        expect(pinned.scope).toEqual(expected.scope);
        expect(expected.scope).toEqual({statements: 567, lines: 524, branches: 242});
        expect(expected.ownedlines).toBe(778);
    });

    test('lines are the start lines of the scope\'s statements; owned changed lines are a diagnostic', () => {
        const json = path.join(work, 'lines.json');
        const raw = path.join(work, 'lines-raw.json');
        expect(gate([reports('ok', [counted(1)]), `--json=${json}`, `--raw=${raw}`]).status).toBe(0);
        const result = JSON.parse(fs.readFileSync(json, 'utf8'));
        const report = JSON.parse(fs.readFileSync(raw, 'utf8'));
        const starts = new Set(report.statements.map((st) => st.span[0]));
        expect(result.lines[1]).toBe(starts.size);
        expect(result.ownedlines[1]).toBe(778);
        expect(result.ownedlines[1]).toBeGreaterThan(result.lines[1]);
    }, 30000);

    test.each([
        ['a pin with a smaller scope', (pin) => Object.assign(pin, {scope: {statements: 500, lines: 400, branches: 200}}), /is not the pinned/],
        ['a pin with a larger scope', (pin) => Object.assign(pin, {scope: {statements: 600, lines: 524, branches: 242}}), /is not the pinned/],
        ['a pin of another bundle', (pin) => Object.assign(pin, {bundlesha256: '0'.repeat(64)}), /is not the pinned/],
    ])('%s: exit 2', (label, change, message) => {
        const pin = JSON.parse(fs.readFileSync(path.join(__dirname, 'mathquill_fork_scope.json'), 'utf8'));
        const file = path.join(work, `pin-${label.replace(/\W+/g, '-')}.json`);
        fs.writeFileSync(file, JSON.stringify(change(pin)));
        const run = gate([reports('ok', [counted(1)]), `--scope=${file}`]);
        expect(run.status).toBe(2);
        expect(run.err).toMatch(message);
    }, 30000);

    test('no pinned scope: exit 2', () => {
        const run = gate([reports('ok', [counted(1)]), `--scope=${path.join(work, 'missing.json')}`]);
        expect(run.status).toBe(2);
        expect(run.err).toMatch(/pinned scope not readable/);
    }, 30000);

    test.each([
        ['a range that is no pair of whole numbers', [[5885.5, 5886]], 2, /not a pair of whole line numbers/],
        ['a range given as text', [['5885', '5886']], 2, /not a pair of whole line numbers/],
        ['a range ending before it starts', [[5886, 5885]], 2, /not inside the bundle/],
        ['a range at line 0', [[0, 1]], 2, /not inside the bundle/],
        ['a range beyond the bundle', [[999999, 1000000]], 2, /not inside the bundle/],
        ['overlapping ranges', [[5880, 5886], [5885, 5890]], 13, /overlaps or comes before/],
        ['ranges out of order', [[5885, 5886], [100, 101]], 4, /overlaps or comes before/],
        ['a line count that does not add up', [[5885, 5886]], 3, /hold 2 lines, it names 3/],
        ['the real ranges with a shortened count', null, 945, /it names 945/],
    ])('an inventory with %s: exit 2', (label, ranges, lines, message) => {
        const real = JSON.parse(fs.readFileSync(path.join(__dirname, 'mathquill_fork_changes.json'), 'utf8'));
        const file = path.join(work, `inventory-${label.replace(/\W+/g, '-')}.json`);
        fs.writeFileSync(file, JSON.stringify({bundlesha256: expected.bundlesha256, ranges: ranges || real.ranges, lines}));
        const run = gate([reports('ok', [counted(1)]), `--inventory=${file}`]);
        expect(run.status).toBe(2);
        expect(run.err).toMatch(message);
    }, 30000);

    test('a shortened inventory that is consistent in itself still fails against the pin', () => {
        const real = JSON.parse(fs.readFileSync(path.join(__dirname, 'mathquill_fork_changes.json'), 'utf8'));
        const ranges = real.ranges.slice(0, Math.floor(real.ranges.length / 2));
        const lines = ranges.reduce((n, [a, b]) => n + b - a + 1, 0);
        const file = path.join(work, 'inventory-short.json');
        fs.writeFileSync(file, JSON.stringify({bundlesha256: expected.bundlesha256, ranges, lines}));
        const run = gate([reports('ok', [counted(1)]), `--inventory=${file}`]);
        expect(run.status).toBe(2);
        expect(run.err).toMatch(/is not the pinned/);
    }, 30000);
});

