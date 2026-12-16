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
 * Coverage of the MathQuill fork's own changes in the shipped bundle (#132 AK01).
 *
 *   node mathquill_fork_coverage.js <coverage-mathquill/raw> [--json=<file>] [--min-statements=N]
 *       [--min-lines=N] [--min-branches=N] [--plugin-summary=<coverage/coverage-summary.json>]
 *
 * Adds up the Istanbul counters of the bundle that a coverage run with SME_MQ_COVERAGE=1 wrote per
 * test file (mq_coverage_setup.js) and reads the inventory
 * mathquill_fork_changes.json (tools/mathquill_fork_lines.py: the lines the fork added or changed
 * against its upstream base). Counted are the statements and branches that start on such a line,
 * and those lines that hold a statement. The bundle must be the one of the inventory (SHA-256);
 * percentages are cut to two decimals, never rounded up. With --plugin-summary (the json-summary of
 * `npm run coverage`) it also prints the plugin's JavaScript and the fork's changes together - the
 * scope of #132 AK01 - and the minimums apply to that sum. Exit 1 below a given minimum, 2 for
 * missing or foreign data.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BUNDLE = path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js');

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

const args = process.argv.slice(2);
const opts = {};
let input = null;
args.forEach((arg) => {
    const m = /^--(json|min-statements|min-lines|min-branches|plugin-summary)=(.+)$/.exec(arg);
    if (m) {
        opts[m[1]] = m[2];
    } else if (!arg.startsWith('--') && input === null) {
        input = arg;
    } else {
        fail(2, `unexpected argument ${arg}`);
    }
});
if (!input) {
    fail(2, 'usage: mathquill_fork_coverage.js <coverage-final.json> [options]');
}
let parts = [];
try {
    parts = fs.readdirSync(input).filter((name) => name.endsWith('.json'))
        .map((name) => JSON.parse(fs.readFileSync(path.join(input, name), 'utf8')));
} catch (e) {
    fail(2, `not readable: ${input}`);
}
if (!parts.length) {
    fail(2, `no counters in ${input} - run the coverage with SME_MQ_COVERAGE=1`);
}
// One instrumentation, one map: the counters of all test files add up.
const data = {};
parts.forEach((part) => Object.entries(part).forEach(([name, counters]) => {
    if (!data[name]) {
        data[name] = JSON.parse(JSON.stringify(counters));
        return;
    }
    Object.keys(counters.s).forEach((id) => {
        data[name].s[id] += counters.s[id];
    });
    Object.keys(counters.b).forEach((id) => {
        counters.b[id].forEach((count, arm) => {
            data[name].b[id][arm] += count;
        });
    });
}));
const inventory = JSON.parse(fs.readFileSync(path.join(__dirname, 'mathquill_fork_changes.json'), 'utf8'));
const sha = crypto.createHash('sha256').update(fs.readFileSync(BUNDLE)).digest('hex');
if (sha !== inventory.bundlesha256) {
    fail(2, `the shipped bundle (${sha}) is not the one of the inventory (${inventory.bundlesha256})`);
}
const file = data[BUNDLE];
if (!file) {
    fail(2, 'no counters of thirdparty/mathquill/mathquill.js');
}

const own = new Set();
inventory.ranges.forEach(([from, to]) => {
    for (let line = from; line <= to; line++) {
        own.add(line);
    }
});

const statements = [0, 0];
const lines = new Map();
Object.entries(file.statementMap).forEach(([id, loc]) => {
    if (!own.has(loc.start.line)) {
        return;
    }
    const hit = file.s[id] > 0;
    statements[1]++;
    statements[0] += hit ? 1 : 0;
    lines.set(loc.start.line, (lines.get(loc.start.line) || false) || hit);
});
const branches = [0, 0];
Object.entries(file.branchMap).forEach(([id, branch]) => {
    if (!own.has(branch.loc.start.line)) {
        return;
    }
    file.b[id].forEach((count) => {
        branches[1]++;
        branches[0] += count > 0 ? 1 : 0;
    });
});
const linePair = [[...lines.values()].filter(Boolean).length, lines.size];
const pct = (pair) => (pair[1] === 0 ? 100 : Math.floor(pair[0] / pair[1] * 10000) / 100);
const uncovered = [...lines.entries()].filter(([, hit]) => !hit).map(([line]) => line).sort((a, b) => a - b);

const result = {
    fork: inventory.fork,
    bundlesha256: sha,
    ownlines: inventory.lines,
    statements: statements,
    lines: linePair,
    branches: branches,
    percent: {statements: pct(statements), lines: pct(linePair), branches: pct(branches)},
    uncoveredlines: uncovered,
};
process.stdout.write(`MathQuill fork changes (${inventory.lines} lines of the bundle): statements ${pct(statements).toFixed(2)}% `
    + `(${statements[0]}/${statements[1]}), lines ${pct(linePair).toFixed(2)}% (${linePair[0]}/${linePair[1]}), `
    + `branches ${pct(branches).toFixed(2)}% (${branches[0]}/${branches[1]})\n`);
let checked = result.percent;
if (opts['plugin-summary']) {
    let total;
    try {
        total = JSON.parse(fs.readFileSync(opts['plugin-summary'], 'utf8')).total;
    } catch (e) {
        fail(2, `not readable: ${opts['plugin-summary']}`);
    }
    const sum = (key, own) => [total[key].covered + own[0], total[key].total + own[1]];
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
const below = [['min-statements', 'statements'], ['min-lines', 'lines'], ['min-branches', 'branches']]
    .filter(([opt, key]) => opts[opt] !== undefined && checked[key] < Number(opts[opt]));
if (below.length) {
    fail(1, below.map(([opt, key]) => `${key} ${checked[key]}% below ${opts[opt]}%`).join(', '));
}
