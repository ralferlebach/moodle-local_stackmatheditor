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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * What an input method must not do (1.5, docs/INPUT-METHODS.md): it has the host and nothing else. Read from
 * the sources, so that it holds for a method somebody adds later.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const {MODULES, INPUT_METHODS, fileOf, loadAmd} = require('./amd_loader');

const ROOT = path.resolve(__dirname, '..', '..');
const SURFACES = MODULES.filter((name) => name.startsWith('smeinput_'));

/**
 * A source without its comments.
 *
 * @param {string} name Module.
 * @returns {string} Code.
 */
const code = (name) => fs.readFileSync(fileOf(name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('the two methods of this package are there', () => {
    expect(INPUT_METHODS).toEqual(['flick', 'softkeyboard']);
});

describe.each(SURFACES)('%s', (name) => {
    test('needs only its own modules', () => {
        const own = name.split('/')[0] + '/';
        const list = /define\(\[([\s\S]*?)\]/.exec(code(name))[1];
        (list.match(/'[^']+'/g) || []).forEach((id) => expect(id.slice(1)).toMatch(new RegExp(`^${own}`)));
    });

    test.each([
        ['MathQuill or its classes', /mathquill|\bMQ\b|\.mq-|__controller/i],
        ['a converter, the bridge or a STACK input', /tex2max|max2tex|stack_bridge|_ans|data-stack|\bname=/],
        ['LaTeX of a formula', /\.latex\(|\.write\(\s*'\\\\/],
        ['keys of the whole page', /(document|window|body)\.addEventListener\('key/],
        ['the network', /fetch\(|XMLHttpRequest|sendBeacon|core\/ajax|https?:\/\/(?!www\.gnu)/],
        ['code from text', /\beval\(|new Function|insertAdjacentHTML|outerHTML/],
    ])('does not touch %s', (what, pattern) => {
        expect(code(name)).not.toMatch(pattern);
    });
});

describe.each(INPUT_METHODS)('input/%s', (method) => {
    const php = fs.readFileSync(path.join(ROOT, 'input', method, 'classes', 'method.php'), 'utf8');
    const strings = ['en', 'de'].map((lang) => {
        const file = path.join(ROOT, 'input', method, 'lang', lang, `smeinput_${method}.php`);
        return (fs.readFileSync(file, 'utf8').match(/^\$string\['([^']+)'\]/gm) || []).map((line) => line.slice(9, -2));
    });

    test('exports create()', () => {
        expect(typeof loadAmd(`smeinput_${method}/method`).create).toBe('function');
    });

    test('has every text in both languages, and hands the browser each it asks for', () => {
        expect(strings[0]).toEqual(expect.arrayContaining(['pluginname', 'methodname', 'privacy:metadata']));
        expect(strings[1].sort()).toEqual(strings[0].slice().sort());
        const exported = (php.match(/JS_STRINGS = \[([\s\S]*?)\]/) || ['', ''])[1].match(/[a-z_]+(?=')/g) || [];
        exported.forEach((key) => expect(strings[0]).toContain(key));
        const asked = SURFACES.filter((name) => name.startsWith(`smeinput_${method}/`))
            .map((name) => (code(name).match(/(?:text|say)\('([a-z_]+)'\)/g) || []).map((call) => call.split("'")[1]));
        [].concat(...asked).forEach((key) => expect(exported).toContain(key));
    });
});

describe('where data goes (Q5)', () => {
    const dir = path.join(ROOT, 'amd', 'src');
    const sources = fs.readdirSync(dir).filter((file) => file.endsWith('.js')).map((file) => [file,
        fs.readFileSync(path.join(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')]);
    const having = (pattern) => sources.filter(([, text]) => pattern.test(text)).map(([file]) => file);

    test('the editor asks its own site one question and sends no answer', () => {
        expect(having(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|\$\.(ajax|get|post)\(/)).toEqual([]);
        expect(having(/core\/ajax/)).toEqual(['mathquill_init.js']);
        const text = sources.find(([file]) => file === 'mathquill_init.js')[1];
        expect(text.match(/methodname: '[^']+'/g)).toEqual(["methodname: 'local_stackmatheditor_get_subscripts'"]);
        expect(text).toMatch(/args: \{usageid: usage, slots: slots\}/);
    });

    test('the choice of the method stays in the browser', () => {
        expect(having(/localStorage|sessionStorage|document\.cookie/)).toEqual(['freetext_tiny.js', 'input_methods.js']);
    });
});
