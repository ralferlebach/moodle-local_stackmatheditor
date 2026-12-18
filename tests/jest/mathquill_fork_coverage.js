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
 * Coverage of the MathQuill fork's own changes in the shipped bundle (#132 AK01), fail-closed.
 *
 *   node mathquill_fork_coverage.js <coverage-mathquill/raw> [--json=<file>] [--raw=<file>]
 *       [--min-statements=N] [--min-lines=N] [--min-branches=N]
 *       [--plugin-summary=<coverage/coverage-summary.json>] [--inventory=<file>] [--scope=<file>]
 *   node mathquill_fork_coverage.js --print-expected=<file> [--inventory=<file>]
 *
 * Adds up the Istanbul counters of the bundle that a coverage run with SME_MQ_COVERAGE=1 wrote per
 * test file (mq_coverage_setup.js) and reads the inventory mathquill_fork_changes.json
 * (tools/mathquill_fork_lines.py: the lines the fork added or changed against its upstream base).
 *
 * Nothing is taken on trust (re-audit 2026121506, #132): the bundle must be the one of the
 * inventory (SHA-256), and this script instruments it itself (mq_instrument.js, the instrumentation
 * of the run). Every file of the run must hold the counters of exactly that instrumentation - the
 * same hash, schema, statement, function and branch maps (spans included) - and a counter for each
 * statement, function and branch arm, an integer of at least 0. A counter of 0 is a statement that
 * did not run; a missing counter is no report. Anything else ends with exit 2: no files, a file
 * without the bundle, empty or changed maps, a missing or negative counter, another bundle or
 * Istanbul version, an empty scope.
 *
 * The scope is the source the fork changed. A statement belongs to it when a changed line holds a
 * character of its own: inside its span, not white space, and not inside a statement or function
 * nested in it ("if (a) return b;" - both the if and the return). So a statement that starts on an
 * unchanged line counts when a changed line has a part of it that is no statement of its own
 * (bundle lines 5884-5886: an "else if" whose comment and return the fork added). A branch belongs
 * to it when a changed line holds a character of its own in the same way (nested branches and
 * functions are theirs), and then with all its arms. Lines are counted as Istanbul counts them:
 * the start line of each statement of the scope, covered when one of the scope's statements
 * starting there ran (re-audit 2026121701; the changed lines the statements own - comments and
 * braces included - are reported as a diagnostic, "ownedlines", not gated). The inventory's ranges
 * must be pairs of whole line numbers inside the bundle, in order, not overlapping, and add up to
 * its line count. The scope's size follows from bundle and inventory (--print-expected writes it
 * with the maps it comes from, without any run) and is pinned in mathquill_fork_scope.json
 * (--scope=<file> for another): a scope that differs - smaller or larger - ends with exit 2 until
 * the pin is changed on purpose.
 *
 * Percentages are cut to two decimals, never rounded up. With --plugin-summary (the json-summary of
 * `npm run coverage`) it also prints the plugin's JavaScript and the fork's changes together - the
 * scope of #132 AK01 - and the minimums apply to that sum; the fork has no minimum of its own.
 * --json writes the figures and the comparison with the expected scope, --raw the compact raw
 * report: every statement and branch of the scope with its span and counters. Exit 1 below a
 * given minimum, 2 for missing, incomplete or foreign data.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {BUNDLE, instrument} = require('./mq_instrument');

/**
 * End with a message.
 *
 * @param {number} code Exit code.
 * @param {string} message Message.
 */
function fail(code, message) {
    process.stderr.write(`mathquill_fork_coverage: ${message}\n`);
    process.exit(code);
}

/**
 * Compare two source positions.
 *
 * @param {Object} a {line, column}.
 * @param {Object} b {line, column}.
 * @returns {number} <0, 0, >0.
 */
function cmp(a, b) {
    const col = (p) => (typeof p.column === 'number' ? p.column : Infinity);
    return a.line !== b.line ? a.line - b.line : col(a) - col(b);
}

/**
 * Is span x inside span y, and not y itself?
 *
 * @param {Object} x {start, end}.
 * @param {Object} y {start, end}.
 * @returns {boolean} True when strictly inside.
 */
function strictlyInside(x, y) {
    return cmp(x.start, y.start) >= 0 && cmp(x.end, y.end) <= 0
        && (cmp(x.start, y.start) !== 0 || cmp(x.end, y.end) !== 0);
}

/**
 * The span of a branch: its decision and all its arms.
 *
 * @param {Object} branch Istanbul branch map entry.
 * @returns {Object} {start, end}.
 */
function branchSpan(branch) {
    const all = [branch.loc].concat(branch.locations || []).filter((loc) => loc && loc.start && loc.end);
    return all.reduce((span, loc) => ({
        start: cmp(loc.start, span.start) < 0 ? loc.start : span.start,
        end: cmp(loc.end, span.end) > 0 ? loc.end : span.end,
    }), {start: all[0].start, end: all[0].end});
}

/**
 * The part of a line inside a span, as columns [from, to).
 *
 * @param {Object} span {start, end}.
 * @param {number} line Line.
 * @returns {number[]} [from, to).
 */
function onLine(span, line) {
    const from = line === span.start.line ? span.start.column || 0 : 0;
    const to = line === span.end.line && typeof span.end.column === 'number' ? span.end.column : Infinity;
    return [from, to];
}

/**
 * The changed lines each span owns: a line holds a character - not white space - inside the span
 * and inside no other span nested in it.
 *
 * @param {Object[]} spans [{id, span}] - the candidates.
 * @param {Object[]} nested [{span}] - what may be nested in them (the candidates themselves and
 *     functions).
 * @param {number[]} changed Changed lines, sorted.
 * @param {string[]} text The bundle's lines (index 0 = line 1).
 * @returns {Map<string, number[]>} id -> owned changed lines (only ids that own one).
 */
function owners(spans, nested, changed, text) {
    const byLine = new Map();
    const inSpan = (span) => {
        const out = [];
        let lo = 0;
        let hi = changed.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (changed[mid] < span.start.line) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        for (let i = lo; i < changed.length && changed[i] <= span.end.line; i++) {
            out.push(changed[i]);
        }
        return out;
    };
    nested.forEach((item) => inSpan(item.span).forEach((line) => {
        if (!byLine.has(line)) {
            byLine.set(line, []);
        }
        byLine.get(line).push(item.span);
    }));
    const owns = (span, line) => {
        const chars = text[line - 1] || '';
        const [from, to] = onLine(span, line);
        const inner = (byLine.get(line) || []).filter((other) => strictlyInside(other, span)).map((other) => onLine(other, line));
        for (let col = from; col < Math.min(to, chars.length); col++) {
            if (/\S/.test(chars.charAt(col)) && !inner.some(([a, b]) => col >= a && col < b)) {
                return true;
            }
        }
        return false;
    };
    const owned = new Map();
    spans.forEach(({id, span}) => {
        const lines = inSpan(span).filter((line) => owns(span, line));
        if (lines.length) {
            owned.set(id, lines);
        }
    });
    return owned;
}

/**
 * The scope of the fork's changes in a file coverage of the bundle.
 *
 * @param {Object} coverage Istanbul file coverage (maps; counters optional).
 * @param {number[]} changed Changed lines, sorted.
 * @param {string[]} text The bundle's lines.
 * @returns {Object} {statements: Map id->lines, branches: Map id->lines, lines: Map line->[statement ids]}.
 */
function scopeOf(coverage, changed, text) {
    const fns = Object.values(coverage.fnMap).map((fn) => ({span: fn.loc}));
    const statements = Object.entries(coverage.statementMap).map(([id, loc]) => ({id, span: loc}));
    const branches = Object.entries(coverage.branchMap).map(([id, branch]) => ({id, span: branchSpan(branch)}));
    const ownedStatements = owners(statements, statements.concat(fns), changed, text);
    const ownedBranches = owners(branches, branches.concat(fns), changed, text);
    // Lines as Istanbul counts them: the start line of each statement of the scope, covered when
    // one of the scope's statements starting there ran (re-audit 2026121701: a comment or a brace
    // the fork changed is no line of code). The changed lines a statement owns stay a diagnostic.
    const lines = new Map();
    const owned = new Map();
    ownedStatements.forEach((ownLines, id) => {
        const start = coverage.statementMap[id].start.line;
        if (!lines.has(start)) {
            lines.set(start, []);
        }
        lines.get(start).push(id);
        ownLines.forEach((line) => {
            if (!owned.has(line)) {
                owned.set(line, []);
            }
            owned.get(line).push(id);
        });
    });
    return {statements: ownedStatements, branches: ownedBranches, lines: lines, owned: owned};
}

/**
 * Check a file coverage of the bundle against the expected one: the same instrumentation and a
 * counter for everything.
 *
 * @param {Object} file The file coverage of a report.
 * @param {Object} expected The file coverage of this script's own instrumentation.
 * @param {string} where Where it comes from, for the message.
 */
function checkFile(file, expected, where) {
    if (!file || typeof file !== 'object') {
        fail(2, `${where}: no counters of thirdparty/mathquill/mathquill.js`);
    }
    if (file.hash !== expected.hash || file._coverageSchema !== expected._coverageSchema) {
        fail(2, `${where}: another instrumentation (hash ${file.hash}, schema ${file._coverageSchema}; `
            + `expected ${expected.hash}, ${expected._coverageSchema}) - another bundle or Istanbul version`);
    }
    ['statementMap', 'fnMap', 'branchMap'].forEach((key) => {
        if (!file[key] || typeof file[key] !== 'object' || !Object.keys(file[key]).length) {
            fail(2, `${where}: ${key} missing or empty`);
        }
        if (JSON.stringify(file[key]) !== JSON.stringify(expected[key])) {
            fail(2, `${where}: ${key} differs from the instrumentation of the bundle (changed spans or entries)`);
        }
    });
    const count = (value) => Number.isInteger(value) && value >= 0;
    [['s', 'statementMap'], ['f', 'fnMap']].forEach(([key, map]) => {
        const counters = file[key];
        if (!counters || typeof counters !== 'object') {
            fail(2, `${where}: counters ${key} missing`);
        }
        const ids = Object.keys(expected[map]);
        if (Object.keys(counters).length !== ids.length || ids.some((id) => !count(counters[id]))) {
            fail(2, `${where}: counters ${key} incomplete or invalid (${Object.keys(counters).length} of ${ids.length})`);
        }
    });
    if (!file.b || typeof file.b !== 'object') {
        fail(2, `${where}: counters b missing`);
    }
    const ids = Object.keys(expected.branchMap);
    if (Object.keys(file.b).length !== ids.length) {
        fail(2, `${where}: counters b incomplete (${Object.keys(file.b).length} of ${ids.length})`);
    }
    ids.forEach((id) => {
        const arms = file.b[id];
        if (!Array.isArray(arms) || arms.length !== expected.branchMap[id].locations.length || !arms.every(count)) {
            fail(2, `${where}: counters of branch ${id} incomplete or invalid`);
        }
    });
}

const args = process.argv.slice(2);
const opts = {};
let input = null;
args.forEach((arg) => {
    const m = /^--(json|raw|min-statements|min-lines|min-branches|plugin-summary|inventory|scope|print-expected)=(.+)$/.exec(arg);
    if (m) {
        opts[m[1]] = m[2];
    } else if (!arg.startsWith('--') && input === null) {
        input = arg;
    } else {
        fail(2, `unexpected argument ${arg}`);
    }
});
['min-statements', 'min-lines', 'min-branches'].forEach((key) => {
    if (opts[key] !== undefined && !(Number(opts[key]) >= 0 && Number(opts[key]) <= 100)) {
        fail(2, `--${key} must be a percentage`);
    }
});
if (!input && !opts['print-expected']) {
    fail(2, 'usage: mathquill_fork_coverage.js <coverage-mathquill/raw> [options]');
}

let inventory;
try {
    inventory = JSON.parse(fs.readFileSync(opts.inventory || path.join(__dirname, 'mathquill_fork_changes.json'), 'utf8'));
} catch (e) {
    fail(2, `inventory not readable: ${opts.inventory || 'mathquill_fork_changes.json'}`);
}
if (!Array.isArray(inventory.ranges) || !inventory.ranges.length || typeof inventory.bundlesha256 !== 'string') {
    fail(2, 'inventory without ranges or bundle SHA-256');
}
const source = fs.readFileSync(BUNDLE, 'utf8');
const sha = crypto.createHash('sha256').update(source).digest('hex');
if (sha !== inventory.bundlesha256) {
    fail(2, `the shipped bundle (${sha}) is not the one of the inventory (${inventory.bundlesha256})`);
}
// The inventory's ranges (re-audit 2026121701): pairs of whole line numbers inside the bundle, in
// order, none overlapping another, and as many lines as the inventory says.
const bundleLines = source.split('\n').length;
let last = 0;
let count = 0;
inventory.ranges.forEach((range, i) => {
    const [from, to] = Array.isArray(range) ? range : [];
    if (!Array.isArray(range) || range.length !== 2 || !Number.isInteger(from) || !Number.isInteger(to)) {
        fail(2, `inventory range ${i}: not a pair of whole line numbers (${JSON.stringify(range)})`);
    }
    if (from < 1 || to < from || to > bundleLines) {
        fail(2, `inventory range ${i}: [${from}, ${to}] is not inside the bundle's ${bundleLines} lines`);
    }
    if (from <= last) {
        fail(2, `inventory range ${i}: [${from}, ${to}] overlaps or comes before the range ending at ${last}`);
    }
    last = to;
    count += to - from + 1;
});
if (!Number.isInteger(inventory.lines) || count !== inventory.lines) {
    fail(2, `the inventory's ranges hold ${count} lines, it names ${inventory.lines}`);
}
const changed = [];
inventory.ranges.forEach(([from, to]) => {
    for (let line = from; line <= to; line++) {
        changed.push(line);
    }
});
const expected = instrument(source).coverage;
const scope = scopeOf(expected, changed, source.split('\n'));
const arms = [...scope.branches.keys()].reduce((n, id) => n + expected.branchMap[id].locations.length, 0);
const expectedScope = {statements: scope.statements.size, lines: scope.lines.size, branches: arms};
if (!expectedScope.statements || !expectedScope.lines || !expectedScope.branches) {
    fail(2, `empty scope (${JSON.stringify(expectedScope)}): the inventory does not fit the bundle`);
}

if (!opts['print-expected']) {
    // The scope is pinned (mathquill_fork_scope.json): a smaller one - a shortened inventory, a
    // changed counting - is not taken from the run, it fails until the pin is changed on purpose.
    const scopeFile = opts.scope || path.join(__dirname, 'mathquill_fork_scope.json');
    let pinned;
    try {
        pinned = JSON.parse(fs.readFileSync(scopeFile, 'utf8'));
    } catch (e) {
        fail(2, `pinned scope not readable: ${scopeFile}`);
    }
    if (pinned.bundlesha256 !== sha || JSON.stringify(pinned.scope) !== JSON.stringify(expectedScope)) {
        fail(2, `scope ${JSON.stringify(expectedScope)} of bundle ${sha} is not the pinned `
            + `${JSON.stringify(pinned.scope)} of bundle ${pinned.bundlesha256} (${scopeFile})`);
    }
}

if (opts['print-expected']) {
    fs.writeFileSync(opts['print-expected'], JSON.stringify({
        bundlesha256: sha,
        scope: expectedScope,
        ownedlines: scope.owned.size,
        coverage: expected,
    }) + '\n');
    process.stdout.write(`expected scope of the fork changes: ${JSON.stringify(expectedScope)}\n`);
    process.exit(0);
}

let names = [];
try {
    names = fs.readdirSync(input).filter((name) => name.endsWith('.json')).sort();
} catch (e) {
    fail(2, `not readable: ${input}`);
}
if (!names.length) {
    fail(2, `no counters in ${input} - run the coverage with SME_MQ_COVERAGE=1`);
}
// One instrumentation, one map: the counters of all test files add up - each file checked first.
const total = {s: {}, b: {}};
Object.keys(expected.statementMap).forEach((id) => {
    total.s[id] = 0;
});
Object.keys(expected.branchMap).forEach((id) => {
    total.b[id] = expected.branchMap[id].locations.map(() => 0);
});
names.forEach((name) => {
    let part;
    try {
        part = JSON.parse(fs.readFileSync(path.join(input, name), 'utf8'));
    } catch (e) {
        fail(2, `${name}: not JSON`);
    }
    checkFile(part && part[BUNDLE], expected, name);
    Object.keys(total.s).forEach((id) => {
        total.s[id] += part[BUNDLE].s[id];
    });
    Object.keys(total.b).forEach((id) => {
        part[BUNDLE].b[id].forEach((count, arm) => {
            total.b[id][arm] += count;
        });
    });
});

const statements = [0, 0];
scope.statements.forEach((owned, id) => {
    statements[1]++;
    statements[0] += total.s[id] > 0 ? 1 : 0;
});
const linePair = [0, 0];
const uncovered = [];
[...scope.lines.keys()].sort((a, b) => a - b).forEach((line) => {
    const hit = scope.lines.get(line).some((id) => total.s[id] > 0);
    linePair[1]++;
    linePair[0] += hit ? 1 : 0;
    if (!hit) {
        uncovered.push(line);
    }
});
const branches = [0, 0];
scope.branches.forEach((owned, id) => total.b[id].forEach((count) => {
    branches[1]++;
    branches[0] += count > 0 ? 1 : 0;
}));
const measured = {statements: statements[1], lines: linePair[1], branches: branches[1]};
if (JSON.stringify(measured) !== JSON.stringify(expectedScope)) {
    fail(2, `measured scope ${JSON.stringify(measured)} is not the expected ${JSON.stringify(expectedScope)}`);
}
const pct = (pair) => Math.floor(pair[0] / pair[1] * 10000) / 100;

const result = {
    fork: inventory.fork,
    bundlesha256: sha,
    istanbul: {hash: expected.hash, schema: expected._coverageSchema},
    files: names.length,
    ownlines: inventory.lines,
    expected: expectedScope,
    measured: measured,
    statements: statements,
    lines: linePair,
    branches: branches,
    percent: {statements: pct(statements), lines: pct(linePair), branches: pct(branches)},
    uncoveredlines: uncovered,
    // Diagnostic, not gated: every changed line a statement of the scope owns (comments and braces
    // included), covered when one of its statements ran.
    ownedlines: (() => {
        const pair = [0, 0];
        scope.owned.forEach((ids) => {
            pair[1]++;
            pair[0] += ids.some((id) => total.s[id] > 0) ? 1 : 0;
        });
        return pair;
    })(),
};
process.stdout.write(`MathQuill fork changes (${inventory.lines} lines of the bundle, ${names.length} report files): `
    + `statements ${pct(statements).toFixed(2)}% (${statements[0]}/${statements[1]}), `
    + `lines ${pct(linePair).toFixed(2)}% (${linePair[0]}/${linePair[1]}), `
    + `branches ${pct(branches).toFixed(2)}% (${branches[0]}/${branches[1]}); scope as expected\n`);
let checked = result.percent;
if (opts['plugin-summary']) {
    let plugin;
    try {
        plugin = JSON.parse(fs.readFileSync(opts['plugin-summary'], 'utf8')).total;
    } catch (e) {
        fail(2, `not readable: ${opts['plugin-summary']}`);
    }
    ['statements', 'lines', 'branches'].forEach((key) => {
        const t = plugin && plugin[key];
        if (!t || !Number.isInteger(t.total) || !Number.isInteger(t.covered) || t.total <= 0 || t.covered < 0
                || t.covered > t.total) {
            fail(2, `${opts['plugin-summary']}: no valid total of ${key}`);
        }
    });
    const sum = (key, own) => [plugin[key].covered + own[0], plugin[key].total + own[1]];
    result.combined = {statements: sum('statements', statements), lines: sum('lines', linePair),
        branches: sum('branches', branches)};
    result.combined.percent = {statements: pct(result.combined.statements), lines: pct(result.combined.lines),
        branches: pct(result.combined.branches)};
    checked = result.combined.percent;
    const c = result.combined;
    process.stdout.write(`Plugin JavaScript with the fork changes: statements ${c.percent.statements.toFixed(2)}% `
        + `(${c.statements[0]}/${c.statements[1]}), lines ${c.percent.lines.toFixed(2)}% (${c.lines[0]}/${c.lines[1]}), `
        + `branches ${c.percent.branches.toFixed(2)}% (${c.branches[0]}/${c.branches[1]})\n`);
}
if (opts.json) {
    fs.writeFileSync(opts.json, JSON.stringify(result, null, 1) + '\n');
}
if (opts.raw) {
    const span = (loc) => [loc.start.line, loc.start.column, loc.end.line, loc.end.column];
    fs.writeFileSync(opts.raw, JSON.stringify({
        bundle: 'thirdparty/mathquill/mathquill.js',
        bundlesha256: sha,
        istanbul: result.istanbul,
        files: names,
        statements: [...scope.statements.entries()].map(([id, owned]) => ({id: id, span: span(expected.statementMap[id]),
            changed: owned, count: total.s[id]})),
        branches: [...scope.branches.entries()].map(([id, owned]) => ({id: id, type: expected.branchMap[id].type,
            span: span(expected.branchMap[id].loc), arms: expected.branchMap[id].locations.map(span),
            changed: owned, counts: total.b[id]})),
    }) + '\n');
}
const below = [['min-statements', 'statements'], ['min-lines', 'lines'], ['min-branches', 'branches']]
    .filter(([opt, key]) => opts[opt] !== undefined && checked[key] < Number(opts[opt]));
if (below.length) {
    fail(1, below.map(([opt, key]) => `${key} ${checked[key]}% below ${opts[opt]}%`).join(', '));
}
