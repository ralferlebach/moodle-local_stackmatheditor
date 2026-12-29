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
 * docs/TEST-MIGRATION.md: every one of the 92 removed Behat scenario instances names a test that
 * exists (#96 C, F, J; "kein Vertrag verloren").
 *
 * This is the integrity check of the mapping, not its review: a row may only name a test file
 * that is in the repository, a PHPUnit method that the file defines, and a test title - quoted,
 * or "(same title)" for the scenario's own title - that the file contains. A renamed, moved or
 * deleted test turns this red. Whether the named test asserts what the scenario asserted is the
 * semantic review (the column "Review" of the table).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DIRS = {Jest: 'tests/jest', PHPUnit: 'tests/unit', Playwright: 'tests/playwright', Behat: 'tests/behat'};

/**
 * The mapping rows.
 *
 * @returns {Array<Object>} {n, scenario, covered, review}.
 */
function mapping() {
    const text = fs.readFileSync(path.join(ROOT, 'docs', 'TEST-MIGRATION.md'), 'utf8');
    const start = text.indexOf('## Mapping of every removed scenario instance');
    const end = text.indexOf('\n## ', start + 5);
    const header = text.slice(start, end).split('\n').find((l) => l.startsWith('| # |'));
    const columns = header.split(' | ').map((c) => c.replace(/^\| /, '').replace(/ \|$/, '').trim());
    return text.slice(start, end).split('\n').filter((l) => /^\| \d+ \| /.test(l)).map((l) => {
        // Cells are split on " | " outside backticks and quotes: titles hold no " | ".
        const cells = l.replace(/^\| /, '').replace(/ \|$/, '').split(' | ');
        const row = {};
        columns.forEach((c, i) => {
            row[c] = (cells[i] || '').trim();
        });
        return {n: Number(row['#']), scenario: row.Scenario, covered: row['Now covered by'], review: row.Review};
    });
}

/**
 * The references of a "Now covered by" cell.
 *
 * @param {string} cell Cell.
 * @returns {Array<Object>} {kind, file, methods[], titles[], same}.
 */
function references(cell) {
    // "Contract `id` in `math_contracts.json`: ..." - one of the 16 former cas_contract groups.
    const contract = /^Contract `([a-z0-9-]+)` in `math_contracts\.json`: (.*)$/.exec(cell);
    if (contract) {
        return [{contract: contract[1]}, ...references(contract[2])];
    }
    return cell.split(/;\s*(?=(?:Jest|PHPUnit|Playwright|Behat) `)/).map((part) => {
        const m = /^(Jest|PHPUnit|Playwright|Behat) `([^`:]+)(?:::([^`]+))?`(.*)$/.exec(part.trim());
        if (!m) {
            return {bad: part};
        }
        const rest = m[4];
        const methods = [m[3], ...Array.from(rest.matchAll(/`([a-z_0-9]+)`/g), (x) => x[1])]
            .filter((x) => x && /^test_/.test(x));
        const titles = Array.from(rest.matchAll(/"((?:[^"\\]|\\.)*)("|$)/g), (x) => x[1].replace(/\\"/g, '"'))
            .map((t) => t.replace(/^\s*…\s*|\s*…\s*$/g, '').trim()).filter((t) => t.length > 3);
        return {kind: m[1], file: m[2], methods, titles, same: /\(same title\)/.test(rest)};
    });
}

/**
 * Find a test file by its name under the kind's directory.
 *
 * @param {string} kind Jest | PHPUnit | Playwright | Behat.
 * @param {string} file File name or path.
 * @returns {?string} Path.
 */
function find(kind, file) {
    const base = path.join(ROOT, DIRS[kind]);
    const direct = path.join(base, file);
    if (fs.existsSync(direct)) {
        return direct;
    }
    const walk = (dir) => fs.readdirSync(dir, {withFileTypes: true}).flatMap((e) => {
        if (e.name === 'node_modules') {
            return [];
        }
        const p = path.join(dir, e.name);
        return e.isDirectory() ? walk(p) : (e.name === path.basename(file) ? [p] : []);
    });
    return walk(base)[0] || null;
}

const CONTRACTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'math_contracts.json'), 'utf8'));

const norm = (s) => s.replace(/\s+/g, ' ').replace(/\\(.)/g, '$1');

describe('docs/TEST-MIGRATION.md (#96)', () => {
    const rows = mapping();

    test('92 rows, numbered 1 - 92, each naming at least one test', () => {
        expect(rows.map((r) => r.n)).toEqual(Array.from({length: 92}, (_, i) => i + 1));
        rows.forEach((r) => expect([r.n, references(r.covered).length > 0]).toEqual([r.n, true]));
    });

    test('every named test file, PHPUnit method and title exists', () => {
        const missing = [];
        rows.forEach((r) => references(r.covered).forEach((ref) => {
            if (ref.contract) {
                // The group contract is a CAS case that STACK accepts, not a known defect.
                const c = CONTRACTS.find((x) => x.id === ref.contract);
                if (!c || c.cas !== 'accept' || !c.behatScenario) {
                    missing.push(`#${r.n}: contract ${ref.contract} is not an accepted CAS case of a Behat scenario`);
                }
                return;
            }
            if (ref.bad) {
                missing.push(`#${r.n}: unreadable reference "${ref.bad}"`);
                return;
            }
            const file = find(ref.kind, ref.file);
            if (!file) {
                missing.push(`#${r.n}: ${ref.kind} ${ref.file} does not exist`);
                return;
            }
            const source = norm(fs.readFileSync(file, 'utf8'));
            ref.methods.forEach((m) => {
                if (!source.includes(`function ${m}(`)) {
                    missing.push(`#${r.n}: ${ref.file} has no ${m}()`);
                }
            });
            ref.titles.forEach((t) => {
                if (!source.includes(norm(t))) {
                    missing.push(`#${r.n}: ${ref.file} has no test "${t}"`);
                }
            });
            if (ref.same && !source.includes(norm(r.scenario.replace(/^"|"$/g, '')))) {
                missing.push(`#${r.n}: ${ref.file} has no test titled "${r.scenario}"`);
            }
        }));
        expect(missing).toEqual([]);
    });

    test('the 16 former cas_contract groups: each an accepted CAS case, one row each', () => {
        const ids = rows.flatMap((r) => references(r.covered).filter((x) => x.contract).map((x) => x.contract));
        expect(new Set(ids).size).toBe(16);
        expect(ids.length).toBe(16);
    });

    test('every row has its semantic review', () => {
        const open = rows.filter((r) => !/^(equivalent|broader|split|kept)\b/.test(r.review || ''));
        expect(open.map((r) => `#${r.n}: "${r.review || ''}"`)).toEqual([]);
    });
});
