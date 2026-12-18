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
 * #96 semantic check of the Behat migration: the removed scenarios themselves, re-executed.
 *
 * docs/TEST-MIGRATION.md maps each of the 92 removed scenario instances to the tests that took it
 * over, and test_migration_96.test.js proves the named tests exist. That does not prove that the
 * new test asserts what the scenario asserted. Here the original feature files (frozen from the
 * commit before their removal, fixtures/removed_behat_96/) are parsed, Scenario Outlines expanded
 * row by row, and every step that does not need a browser is executed against the shipped code
 * with the scenario's own values:
 *
 * - "When I enter latex X into the MathQuill field" -> what the STACK input receives: tex2max in
 *   'stack' mode with the server definitions (the Behat quiz input), usePercentPi as the scenario
 *   set it;
 * - "When the tex2max output for latex X in variableMode M is evaluated" -> convert(X, {M});
 * - "When the STACK input is set to X by an external script" + "the MathQuill field should
 *   contain LaTeX containing Y" -> max2tex(X) contains Y (the converter half of #77; that the
 *   field follows the input is Playwright's external-values.spec.js);
 * - every "Then ... should be / contain / not contain" with its literal value.
 *
 * A scenario with a step that needs a real browser (keyboard events, rows of the multi-line
 * editor, page navigation, the rendered page) is not simulated: its row in the mapping has to
 * name a Playwright test (or the kept Behat smoke), and that test is checked to exist by
 * test_migration_96.test.js. The counts of both kinds add up to the table's rows per feature, so
 * no scenario instance falls between the two.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

'use strict';

const fs = require('fs');
const path = require('path');
const {loadAmd, loadDefinitions} = require('./amd_loader');

const tex2max = loadAmd('tex2max');
const max2tex = loadAmd('max2tex');
const defs = loadDefinitions();

const ROOT = path.join(__dirname, '..', '..');
const FROZEN = path.join(__dirname, 'fixtures', 'removed_behat_96');

/**
 * Scenario instances of a feature text: one per Scenario, one per Examples row of an Outline.
 *
 * @param {string} text Feature text.
 * @returns {Array<Object>} {line, title, steps: [{keyword, text}], example}.
 */
function instances(text) {
    const lines = text.split('\n');
    const out = [];
    let background = [];
    let current = null;
    let mode = null;
    let header = null;
    const finish = () => {
        if (current && current.kind === 'Scenario') {
            out.push({line: current.line, title: current.title, steps: [...background, ...current.steps], example: ''});
        }
        current = null;
    };
    lines.forEach((raw, i) => {
        const l = raw.trim();
        let m;
        if ((m = l.match(/^Background:/))) {
            finish();
            mode = 'background';
        } else if ((m = l.match(/^Scenario( Outline)?:\s*(.*)$/))) {
            finish();
            current = {kind: m[1] ? 'Outline' : 'Scenario', line: i + 1, title: m[2], steps: []};
            mode = 'steps';
            header = null;
        } else if (/^Examples:/.test(l)) {
            mode = 'examples';
        } else if ((m = l.match(/^(Given|When|Then|And|But)\s+(.*)$/))) {
            (mode === 'background' ? background : current.steps).push({keyword: m[1], text: m[2]});
        } else if (l.startsWith('|') && mode === 'examples' && current && current.kind === 'Outline') {
            const cells = l.slice(1, -1).split('|').map((c) => c.trim());
            if (!header) {
                header = cells;
            } else {
                const row = {};
                header.forEach((h, k) => {
                    row[h] = cells[k];
                });
                const fill = (s) => s.replace(/<([^>]+)>/g, (all, key) => (key in row ? row[key] : all));
                out.push({
                    // The mapping names an Examples row by its own line.
                    line: i + 1,
                    title: current.title,
                    steps: [...background, ...current.steps].map((s) => ({keyword: s.keyword, text: fill(s.text)})),
                    example: header.map((h) => `${h}=${row[h]}`).join('; '),
                });
            }
        }
    });
    finish();
    // Background tables ("the following users exist") are data, not steps of their own.
    return out;
}

/** Steps that only set the stage (site, users, quiz, login); they hold no assertion. */
const STAGE = [
    /^the following "[^"]*" exist:$/, /^the following config values are set as admin:$/,
    /^the STACK CAS platform is reset to direct Maxima$/, /^the plugin enabled mode is set to "\d"$/,
    /^a STACK quiz "[^"]*" with (algebraic|textarea) input exists in "[^"]*"$/, /^I log in as "[^"]*"$/,
    /^I start the STACK MathQuill quiz attempt "[^"]*"$/,
];

/**
 * Frozen expectations the owner revised (docs/TEST-MIGRATION.md, "Owner revisions of frozen
 * contracts"): by feature and scenario line, the frozen value and the value that replaces it.
 * An instance listed here must still assert exactly the frozen value in the frozen file, the code
 * must give exactly the new value, and its mapping row must say "authorized changed contract"
 * with the issue - a revision is a recorded decision, never a looser comparison.
 *
 * #131 (F-127-A, owner 15.12.2026): the editor writes its nounor join without spaces, which
 * STACK's algebraic input otherwise refuses with insertstars 1 or 2 when an alternative holds an
 * implied product; both spellings parse to the same expression.
 */
const REVISED = {
    'tex2max_conversion.feature': {
        84: {from: '(x=2) nounor (x=-2)', to: '(x=2)nounor(x=-2)', issue: '#131'},
        90: {from: '(a+b) nounor (a-b)', to: '(a+b)nounor(a-b)', issue: '#131'},
        95: {from: '(x=a+b-c) nounor (x=a-b+c)', to: '(x=a+b-c)nounor(x=a-b+c)', issue: '#131'},
        100: {from: '(x=-2) nounor (x=2)', to: '(x=-2)nounor(x=2)', issue: '#131'},
    },
};

/** Unescape a Gherkin string argument (the feature writes \\ for one backslash only in a few places). */
const arg = (s) => s;

/**
 * Run the instance's steps without a browser, or say which step needs one.
 *
 * @param {Object} inst Scenario instance.
 * @returns {Object} {browser: ?string, checks: number}.
 */
function execute(inst, revised = null) {
    let percentpi = false;
    let stack = null;
    let result = null;
    let external = null;
    let checks = 0;
    for (const {text} of inst.steps) {
        let m;
        if (STAGE.some((re) => re.test(text))) {
            continue;
        }
        if ((m = text.match(/^the plugin usePercentPi setting is "([01])"$/))) {
            percentpi = m[1] === '1';
        } else if ((m = text.match(/^I enter latex "(.*)" into the MathQuill field for "ans1"$/))) {
            stack = tex2max.convert(arg(m[1]), {defs: {...defs, usePercentPi: percentpi}, variableMode: 'stack'});
        } else if ((m = text.match(/^the tex2max output for latex "(.*)" in variableMode "([^"]+)" is evaluated$/))) {
            result = tex2max.convert(arg(m[1]), {variableMode: m[2]});
        } else if ((m = text.match(/^the STACK input for "ans1" is set to "(.*)" by an external script$/))) {
            // The input holds the written value; the editor shows max2tex of it. Were the editor to
            // write back what it shows, the input would have to keep the same value (no drift, #77).
            external = max2tex.convert(arg(m[1]));
            stack = arg(m[1]);
            expect([inst.title, tex2max.convert(external, {defs: {...defs, usePercentPi: percentpi}, variableMode: 'stack'})])
                .toEqual([inst.title, stack]);
        } else if ((m = text.match(/^the (underlying STACK input for "ans1"|tex2max result) should (be|contain|not contain) "(.*)"$/))) {
            const value = m[1] === 'tex2max result' ? result : stack;
            expect([inst.title, inst.example, value === null]).toEqual([inst.title, inst.example, false]);
            const want = arg(m[3]);
            if (m[2] === 'be' && revised && want === revised.from) {
                // The owner's revision: the frozen value stands in the frozen file, the code gives
                // exactly the revised one.
                expect([inst.title, revised.issue, value]).toEqual([inst.title, revised.issue, revised.to]);
            } else if (m[2] === 'be') {
                expect([inst.title, inst.example, value]).toEqual([inst.title, inst.example, want]);
            } else {
                expect([inst.title, inst.example, m[2], value.includes(want)])
                    .toEqual([inst.title, inst.example, m[2], m[2] === 'contain']);
            }
            checks += 1;
        } else if ((m = text.match(/^the MathQuill field for "ans1" should contain LaTeX containing "(.*)"$/)) && external !== null) {
            expect([inst.title, external.includes(arg(m[1]))]).toEqual([inst.title, true]);
            checks += 1;
        } else {
            return {browser: text, checks};
        }
    }
    return {browser: null, checks};
}

/**
 * The mapping rows of docs/TEST-MIGRATION.md for one feature.
 *
 * @param {string} feature File name.
 * @returns {Array<Object>} {n, line, scenario, example, covered}.
 */
function mapping(feature) {
    const text = fs.readFileSync(path.join(ROOT, 'docs', 'TEST-MIGRATION.md'), 'utf8');
    return text.split('\n').filter((l) => /^\| \d+ \| /.test(l) && l.includes(`| \`${feature}\` |`)).map((l) => {
        const c = l.replace(/^\| /, '').replace(/ \|$/, '').split(' | ');
        return {n: Number(c[0]), line: Number(c[2]), scenario: c[3], example: c[4], covered: c[5], review: c[6] || ''};
    });
}

const FEATURES = ['tex2max_conversion.feature', 'editor_rendering.feature', 'multiline_editor.feature'];

describe.each(FEATURES)('#96 removed scenarios of %s', (feature) => {
    const all = instances(fs.readFileSync(path.join(FROZEN, `${feature}.txt`), 'utf8'));
    const rows = mapping(feature);
    let results = [];
    const revisions = REVISED[feature] || {};
    beforeAll(() => {
        results = all.map((inst) => ({inst, ...execute(inst, revisions[inst.line] || null)}));
    });

    test('every owner revision names a frozen instance that asserts the old value, and its row says so', () => {
        Object.keys(revisions).forEach((line) => {
            const revision = revisions[line];
            const inst = all.find((i) => i.line === Number(line));
            expect([line, !!inst]).toEqual([line, true]);
            const asserted = inst.steps.some((step) => step.text.endsWith(`should be "${revision.from}"`));
            expect([line, revision.from, asserted]).toEqual([line, revision.from, true]);
            expect(revision.to).not.toBe(revision.from);
            const row = rows.find((r) => r.line === Number(line));
            expect([line, row.review.includes('authorized changed contract'), row.review.includes(revision.issue)])
                .toEqual([line, true, true]);
        });
    });

    test('every scenario instance of the feature has exactly one mapping row', () => {
        expect(all.length).toBe(rows.length);
        const norm = (e) => e.replace(/\s+/g, '');
        const unmatched = all.filter((i) => rows.filter((r) => r.line === i.line && norm(r.example) === norm(i.example)).length !== 1);
        expect(unmatched.map((i) => `${i.line} ${i.title} ${i.example}`)).toEqual([]);
    });

    test('each instance is either re-executed with its own values or named to a browser test', () => {
        results.forEach(({inst, browser, checks}) => {
            if (browser === null) {
                // Re-executed: at least one of the scenario's own assertions ran.
                expect([inst.title, checks > 0]).toEqual([inst.title, true]);
                return;
            }
            const row = rows.find((r) => r.line === inst.line);
            expect([inst.title, /Playwright|Behat `/.test(row.covered)]).toEqual([inst.title, true]);
        });
    });

    test('every browser-only instance names Playwright tests that exist, by file and title', () => {
        const PW = path.join(ROOT, 'tests', 'playwright');
        results.filter((r) => r.browser !== null).forEach(({inst}) => {
            const row = rows.find((r) => r.line === inst.line);
            const refs = [];
            const re = /Playwright `([^`]+)` ((?:"(?:[^"\\]|\\.)*"(?:, )?)+|\(same title\)|\(each example\))?/g;
            let m;
            while ((m = re.exec(row.covered)) !== null) {
                const file = path.join(PW, m[1]);
                expect([inst.title, m[1], fs.existsSync(file)]).toEqual([inst.title, m[1], true]);
                const source = fs.readFileSync(file, 'utf8').replace(/\\(["'])/g, '$1');
                const titles = m[2] && m[2] !== '(same title)' && m[2] !== '(each example)'
                    ? m[2].match(/"(?:[^"\\]|\\.)*"/g).map((t) => t.slice(1, -1).replace(/\\"/g, '"'))
                    : [inst.title];
                titles.forEach((title) => {
                    // A title may be shortened with "…" in the table; every piece must be in the spec.
                    title.split('…').map((piece) => piece.trim()).filter(Boolean).forEach((piece) => {
                        refs.push(piece);
                        expect([inst.title, m[1], piece, source.includes(piece)]).toEqual([inst.title, m[1], piece, true]);
                    });
                });
            }
            expect([inst.title, refs.length > 0]).toEqual([inst.title, true]);
        });
    });

    test('the split is recorded (re-executed + browser = all)', () => {
        const executed = results.filter((r) => r.browser === null).length;
        const browser = results.length - executed;
        expect(executed + browser).toBe(rows.length);
        // eslint-disable-next-line no-console
        console.log(`${feature}: ${results.length} instances, ${executed} re-executed with their own assertions `
            + `(${results.reduce((s, r) => s + (r.browser === null ? r.checks : 0), 0)} checks), ${browser} browser-only`);
    });
});

describe('#96 removed scenarios of cas_contract.feature: the contract carries the scenario', () => {
    const contracts = require('../fixtures/math_contracts.json');
    const list = Array.isArray(contracts) ? contracts : contracts.contracts;
    const all = instances(fs.readFileSync(path.join(FROZEN, 'cas_contract.feature.txt'), 'utf8'));
    const rows = mapping('cas_contract.feature');

    test('16 removed instances, each named to one contract', () => {
        expect(rows.length).toBe(16);
        rows.forEach((r) => expect([r.n, /Contract `[a-z0-9-]+`/.test(r.covered)]).toEqual([r.n, true]));
    });

    test.each(rows.map((r) => [r.n, r]))('row %i: the contract writes what the scenario entered, and STACK validates it', (n, row) => {
        const inst = all.find((i) => i.line === row.line);
        expect(inst).toBeDefined();
        const entered = inst.steps.map((s) => s.text.match(/^I enter latex "(.*)" into the MathQuill field for "ans1"$/))
            .filter(Boolean).map((m) => m[1]);
        expect(entered.length).toBe(1);
        expect(inst.steps.some((s) => /^STACK should accept the answer in "ans1"$/.test(s.text))).toBe(true);
        const id = row.covered.match(/Contract `([a-z0-9-]+)`/)[1];
        const contract = list.find((c) => c.id === id);
        expect(contract).toBeDefined();
        // Same Maxima from the scenario's LaTeX as from the contract's (MathQuill may spell the
        // LaTeX differently), and that Maxima is what cas_contract_test.php sends to STACK.
        const fromScenario = tex2max.analyse(entered[0], {defs, variableMode: 'stack'});
        if (fromScenario.maxima !== contract.maxima) {
            // The only accepted difference: the scenario's spelling is refused on purpose with a
            // message to the student, and the mapping row says the input was changed and why.
            expect([id, fromScenario.maxima, fromScenario.problems.length > 0]).toEqual([id, '', true]);
            expect([id, /changed input/.test(row.review)]).toEqual([id, true]);
            fromScenario.problems.forEach((p) => expect(row.review).toContain(p));
        }
        expect([id, tex2max.convert(contract.latex, {defs, variableMode: 'stack'})]).toEqual([id, contract.maxima]);
    });
});

describe('#96 the re-execution is not vacuous', () => {
    test('a changed expectation fails', () => {
        const inst = {title: 'probe', example: '', steps: [
            {keyword: 'When', text: 'I enter latex "\\frac{1}{2}" into the MathQuill field for "ans1"'},
            {keyword: 'Then', text: 'the underlying STACK input for "ans1" should be "(1)/(3)"'},
        ]};
        expect(() => execute(inst)).toThrow();
        inst.steps[1].text = 'the underlying STACK input for "ans1" should be "(1)/(2)"';
        expect(execute(inst)).toEqual({browser: null, checks: 1});
    });

    test('an unknown step is never treated as passed', () => {
        expect(execute({title: 'probe', example: '', steps: [{keyword: 'When', text: 'I press the keys "x" into the MathQuill field for "ans1"'}]}).browser)
            .toMatch(/press the keys/);
    });
});

describe('#96 every reference of the mapping table resolves (all five removed features)', () => {
    const ALL = ['tex2max_conversion.feature', 'editor_rendering.feature', 'multiline_editor.feature',
        'configure_toolbar.feature', 'cas_contract.feature'];
    const read = (file) => fs.readFileSync(file, 'utf8');
    const find = (dir, name) => {
        for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
            if (entry.name === 'node_modules') {
                continue;
            }
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                const hit = find(full, name);
                if (hit) {
                    return hit;
                }
            } else if (entry.name === name) {
                return full;
            }
        }
        return null;
    };

    test.each(ALL)('%s: PHPUnit tests, Behat scenarios and Playwright files named in the table exist', (feature) => {
        const rows = mapping(feature);
        expect(rows.length).toBeGreaterThan(0);
        let resolved = 0;
        rows.forEach((row) => {
            const before = resolved;
            // PHPUnit `file.php::test_a`, `test_b`: the file and every named test method.
            const php = /PHPUnit `([a-z0-9_]+\.php)(?:::(test_[a-z0-9_]+))?`((?:, `test_[a-z0-9_]+`)*)/g;
            let m;
            while ((m = php.exec(row.covered)) !== null) {
                const file = find(path.join(ROOT, 'tests'), m[1]);
                expect([row.n, m[1], !!file]).toEqual([row.n, m[1], true]);
                const methods = [m[2]].concat((m[3].match(/test_[a-z0-9_]+/g) || [])).filter(Boolean);
                methods.forEach((method) => {
                    expect([row.n, m[1], method, new RegExp(`function ${method}\\(`).test(read(file))])
                        .toEqual([row.n, m[1], method, true]);
                    resolved++;
                });
                resolved++;
            }
            // Behat `x.feature` "Scenario title": the kept scenario exists.
            const behat = /Behat `([a-z0-9_]+\.feature)` "([^"]+)"/g;
            while ((m = behat.exec(row.covered)) !== null) {
                const file = path.join(ROOT, 'tests', 'behat', m[1]);
                expect([row.n, m[1], fs.existsSync(file) && read(file).includes(m[2])]).toEqual([row.n, m[1], true]);
                resolved++;
            }
            // Playwright `x.spec.js`: the file exists (titles: see the browser-only test above).
            const pw = /Playwright `([^`]+\.spec\.js)`|\(([a-z0-9_-]+\.spec\.js)\)/g;
            while ((m = pw.exec(row.covered + ' ' + row.review)) !== null) {
                const name = m[1] || m[2];
                expect([row.n, name, fs.existsSync(path.join(ROOT, 'tests', 'playwright', name))]).toEqual([row.n, name, true]);
                resolved++;
            }
            // Jest `x.test.js`: the file exists.
            const jest = /Jest `([a-z0-9_]+\.test\.js)`/g;
            while ((m = jest.exec(row.covered)) !== null) {
                expect([row.n, m[1], fs.existsSync(path.join(ROOT, 'tests', 'jest', m[1]))]).toEqual([row.n, m[1], true]);
                resolved++;
            }
            // Contracts of math_contracts.json.
            const contract = /Contract `([a-z0-9-]+)`/g;
            const ids = (() => {
                const c = require('../fixtures/math_contracts.json');
                return (Array.isArray(c) ? c : c.contracts).map((x) => x.id);
            })();
            while ((m = contract.exec(row.covered)) !== null) {
                expect([row.n, m[1], ids.includes(m[1])]).toEqual([row.n, m[1], true]);
                resolved++;
            }
            // Every row names at least one test that exists.
            expect([row.n, resolved > before]).toEqual([row.n, true]);
        });
        expect(resolved).toBeGreaterThanOrEqual(rows.length);
    });
});
