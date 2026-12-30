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
 * The JavaScript coverage per functional domain (#178), fail-closed.
 *
 *   node coverage_domains.js <coverage-summary.json> --fork=<mathquill-fork.json>
 *       [--above=<percent>] [--json=<file>] [--text=<file>] [--sha=<commit>]
 *       [--domains=<coverage-domains.json>] [--sources=<amd/src>]
 *
 * Reads Istanbul's summary of `npm run coverage` and tests/coverage-domains.json, which names the
 * domain of every source in amd/src ("tex2max.js") and of the input methods ("flick/layout.js" for
 * input/flick/amd/src/layout.js, 1.5). A source without a domain, a domain with a source that does
 * not exist, a source in two domains or one the summary does not have ends with exit 2: nothing
 * can drop out of the figures. The changes of the MathQuill fork (mathquill_fork_coverage.js
 * --json) are a domain of their own; Istanbul's functions are not part of that report.
 *
 * Printed and written are statements, lines, branches and functions of each domain with their
 * absolute counters. With --above every one of them has to be above that percentage: exactly the
 * percentage is not above it (compared as whole numbers). Exit 1 when one is not.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');

const METRICS = ['statements', 'lines', 'branches', 'functions'];
const FORK = 'MathQuill fork (its own changes)';

/**
 * End with a message.
 *
 * @param {number} code Exit code.
 * @param {string} message Message.
 */
function fail(code, message) {
    process.stderr.write(`coverage_domains: ${message}\n`);
    process.exit(code);
}

/**
 * Read a JSON file.
 *
 * @param {string} file File.
 * @returns {Object} Content.
 */
function read(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
        fail(2, `${file} is not readable: ${e.message}`);
        return null;
    }
}

/**
 * A pair of counters: whole numbers, covered not above total.
 *
 * @param {*} pair [covered, total].
 * @param {string} what What it belongs to.
 * @returns {number[]} The pair.
 */
function counters(pair, what) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every((n) => Number.isInteger(n) && n >= 0) || pair[0] > pair[1]) {
        fail(2, `no counters for ${what}`);
    }
    return pair;
}

const opts = {above: null, json: null, text: null, sha: null, fork: null,
    domains: path.resolve(__dirname, '..', 'coverage-domains.json'), sources: path.resolve(__dirname, '..', '..', 'amd', 'src')};
let input = null;
process.argv.slice(2).forEach((arg) => {
    const m = /^--([a-z]+)=(.+)$/.exec(arg);
    if (m && Object.prototype.hasOwnProperty.call(opts, m[1])) {
        opts[m[1]] = m[2];
    } else if (!m && input === null && !arg.startsWith('--')) {
        input = arg;
    } else {
        fail(2, `unknown argument ${arg}`);
    }
});
if (input === null || opts.fork === null) {
    fail(2, 'usage: node coverage_domains.js <coverage-summary.json> --fork=<mathquill-fork.json> [options]');
}
if (opts.above !== null && !/^\d+(\.\d+)?$/.test(opts.above)) {
    fail(2, '--above must be a number');
}

const domains = (read(opts.domains) || {}).js;
if (!domains || !Object.keys(domains).length) {
    fail(2, `no JavaScript domains in ${opts.domains}`);
}
const scripts = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((file) => file.endsWith('.js')).sort() : []);
const inputs = path.resolve(opts.sources, '..', '..', 'input');
const sources = fs.readdirSync(opts.sources).filter((file) => file.endsWith('.js')).sort()
    .concat(...(fs.existsSync(inputs) ? fs.readdirSync(inputs).sort() : [])
        .map((method) => scripts(path.join(inputs, method, 'amd', 'src')).map((file) => `${method}/${file}`)));

/**
 * The name of a source in the domains.
 *
 * @param {string} name Path in the summary.
 * @returns {string} "tex2max.js", or "flick/layout.js" for an input method.
 */
function sourceName(name) {
    const own = /[/\\]input[/\\]([a-z]+)[/\\]amd[/\\]src[/\\]([^/\\]+)$/.exec(name);
    return own ? `${own[1]}/${own[2]}` : path.basename(name);
}
const summary = new Map(Object.entries(read(input)).filter(([name]) => name !== 'total').map(([name, entry]) => [sourceName(name), entry]));
const owner = new Map();
const result = {};
const files = {};
Object.entries(domains).forEach(([name, members]) => {
    result[name] = {files: members};
    METRICS.forEach((metric) => {
        result[name][metric] = [0, 0];
    });
    members.forEach((file) => {
        if (!sources.includes(file)) {
            fail(2, `domain ${name}: ${file} is no source`);
        }
        if (owner.has(file)) {
            fail(2, `${file} belongs to two domains: ${owner.get(file)} and ${name}`);
        }
        owner.set(file, name);
        if (!summary.has(file)) {
            fail(2, `${file} is not in the coverage summary`);
        }
        files[file] = {domain: name};
        METRICS.forEach((metric) => {
            const entry = summary.get(file)[metric] || {};
            const pair = counters([entry.covered, entry.total], `${file}, ${metric}`);
            files[file][metric] = pair;
            result[name][metric] = result[name][metric].map((n, i) => n + pair[i]);
        });
    });
});
const without = sources.filter((file) => !owner.has(file));
if (without.length) {
    fail(2, `no domain for ${without.join(', ')}`);
}
const fork = read(opts.fork);
result[FORK] = {};
['statements', 'lines', 'branches'].forEach((metric) => {
    result[FORK][metric] = counters(fork[metric], `the fork's ${metric}`);
});

const cut = ([covered, total]) => (total === 0 ? 'n/a' : `${(Math.floor(covered * 10000 / total) / 100).toFixed(2)}%`);
const rows = [['Domain', ...METRICS].map((h, i) => (i ? h.padStart(20) : h.padEnd(34))).join('')];
const failures = [];
Object.entries(result).forEach(([name, figures]) => {
    rows.push(name.padEnd(34) + METRICS.map((metric) => (figures[metric]
        ? `${cut(figures[metric])} ${figures[metric].join('/')}` : '-').padStart(20)).join(''));
    METRICS.filter((metric) => figures[metric] && figures[metric][1] > 0).forEach((metric) => {
        if (opts.above !== null && figures[metric][0] * 100 <= Number(opts.above) * figures[metric][1]) {
            failures.push(`${name}: ${metric} ${cut(figures[metric])} (${figures[metric].join('/')}) not above ${opts.above}%`);
        }
    });
});
process.stdout.write(`${rows.join('\n')}\n`);
if (opts.text !== null) {
    fs.writeFileSync(opts.text, `${rows.join('\n')}\n`);
}
if (opts.json !== null) {
    fs.writeFileSync(opts.json, `${JSON.stringify({sha: opts.sha, above: opts.above, domains: result, files}, null, 1)}\n`);
}
failures.forEach((failure) => process.stderr.write(`coverage_domains: FAIL ${failure}\n`));
process.exit(failures.length ? 1 : 0);
