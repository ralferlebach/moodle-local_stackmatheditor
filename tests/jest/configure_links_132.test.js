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
 * #132 AK03: where the configure links go, and the one redirect the module makes.
 *
 * On attempt and review pages the link goes next to the question's edit link, into its info
 * block, before the formulation or at the top - in that order of preference - and only into the
 * question of its own slot. On the quiz's edit page the quiz-level option joins the navigation
 * select once; choosing it navigates only to an address on this Moodle site (#122, no open
 * redirect), and other options are left to Moodle's own handler. init() reads the server's JSON
 * once more after a short delay, for pages that write it after the module started.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const $ = require('jquery');
const {loadAmd} = require('./amd_loader');

const Links = loadAmd('configure_links', {jquery: $});

const BASE = {cmid: 9, linkText: 'Set up editor',
    returnUrl: '/mod/quiz/attempt.php?attempt=3'};

/**
 * Navigation attempts jsdom reports (it does not navigate; it says so on the console).
 *
 * @param {Function} action What to do.
 * @returns {number} How many navigations were attempted.
 */
function navigations(action) {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    action();
    const n = error.mock.calls.filter((c) => /navigation/i.test(String(c[0] && (c[0].message || c[0])))).length;
    error.mockRestore();
    return n;
}

beforeEach(() => {
    document.body.innerHTML = '';
    delete window.M;
});

describe('attempt pages: the link goes into the question of its slot', () => {
    /**
     * Run attempt mode for one slot.
     *
     * @param {Object} [slots] Slot data.
     */
    function attempt(slots) {
        Links._run(Object.assign({mode: 'attempt', slots: slots || {3: {qbeid: 41, questionid: 52}}}, BASE));
    }

    test('next to the edit link in the info block, with the full configure URL', () => {
        document.body.innerHTML = '<div class="que" id="question-12-3"><div class="info">'
            + '<span class="e"><a href="/question/bank/editquestion/question.php?id=52">Edit</a></span>'
            + '<span class="other">x</span></div><div class="formulation"></div></div>';
        attempt();
        const wrapper = document.querySelector('.sme-configure-wrapper');
        expect(wrapper.previousElementSibling.className).toBe('e');
        const href = wrapper.querySelector('a').getAttribute('href');
        expect(href).toBe('/local/stackmatheditor/configure.php?cmid=9&qbeid=41&questionid=52'
            + '&returnurl=' + encodeURIComponent(BASE.returnUrl));
    });

    test('an info block without an edit link gets the link at its end', () => {
        document.body.innerHTML = '<div class="que" id="question-12-3"><div class="info"><span>1</span></div></div>';
        attempt();
        expect(document.querySelector('.info').lastElementChild.className).toContain('sme-configure-wrapper');
    });

    test('no info block: before the formulation; neither: at the top of the question', () => {
        document.body.innerHTML = '<div class="que" id="question-12-3"><div class="formulation"></div></div>'
            + '<div class="que" id="question-12-4"><p>text</p></div>';
        attempt({3: {qbeid: 1}, 4: {qbeid: 2}});
        expect(document.querySelector('.formulation').previousElementSibling.className)
            .toContain('sme-configure-wrapper');
        expect(document.getElementById('question-12-4').firstElementChild.className)
            .toContain('sme-configure-wrapper');
    });

    test('a slot without a question on the page, or a slot that is no number, gets nothing', () => {
        document.body.innerHTML = '<div class="que" id="question-12-3"></div>';
        attempt({5: {qbeid: 1}, 'x"]': {qbeid: 2}, 0: {qbeid: 3}});
        expect(document.querySelectorAll('.sme-configure-wrapper')).toHaveLength(0);
    });

    test('slot 3 is not slot 13: the id is compared, not matched as a pattern', () => {
        document.body.innerHTML = '<div class="que" id="question-12-13"></div><div class="que" id="question-12-3"></div>';
        attempt();
        expect(document.querySelectorAll('.sme-configure-wrapper')).toHaveLength(1);
        expect(document.getElementById('question-12-3').querySelector('.sme-configure-wrapper')).not.toBeNull();
    });

    test('a question container without the .que class is found by its id question-<usage>-<slot>', () => {
        document.body.innerHTML = '<section id="question-12-13"></section><section id="question-12-3"></section>';
        attempt();
        expect(document.getElementById('question-12-3').querySelector('.sme-configure-wrapper')).not.toBeNull();
        expect(document.getElementById('question-12-13').querySelector('.sme-configure-wrapper')).toBeNull();
    });

    test('without qbeid and question id the URL names only the module; no slots, no links', () => {
        document.body.innerHTML = '<div class="que" id="question-12-3"></div>';
        // The address is this site's own page, whatever else the data element says (#179).
        Links._run({mode: 'attempt', slots: {3: {}}, configureUrl: 'javascript:alert(1)//', cmid: 2, linkText: 'L'});
        expect(document.querySelector('.sme-configure-wrapper a').getAttribute('href'))
            .toBe('/local/stackmatheditor/configure.php?cmid=2');
        window.M = {cfg: {wwwroot: 'https://example.org/moodle'}};
        document.body.innerHTML = '<div class="que" id="question-12-3"></div>';
        Links._run({mode: 'attempt', slots: {3: {}}, cmid: '2&x=<b>', linkText: 'L'});
        expect(document.querySelector('.sme-configure-wrapper a').getAttribute('href'))
            .toBe('https://example.org/moodle/local/stackmatheditor/configure.php?cmid=2%26x%3D%3Cb%3E');
        delete window.M;
        document.body.innerHTML = '<div class="que" id="question-12-3"></div>';
        Links._run({mode: 'attempt', cmid: 2, linkText: 'L'});
        expect(document.querySelectorAll('.sme-configure-wrapper')).toHaveLength(0);
    });

    test('an unknown mode changes nothing', () => {
        document.body.innerHTML = '<div class="que" id="question-12-3"></div>';
        Links._run(Object.assign({mode: 'review-and-more', slots: {3: {qbeid: 1}}}, BASE));
        expect(document.body.innerHTML).toBe('<div class="que" id="question-12-3"></div>');
    });
});

describe('edit page: the quiz-level option in the navigation select', () => {
    const NAV = '<form action="/course/jumpto.php"><select name="jump">'
        + '<option value="/mod/quiz/view.php?id=9">View</option></select></form>';

    /**
     * Run edit mode with a quiz URL.
     *
     * @param {string} url Quiz configure URL.
     */
    function edit(url) {
        Links._run({mode: 'edit', questions: [], quizConfigureUrl: url, quizLinkText: 'Editor for the quiz'});
    }

    test('the option is added once, with the text as text', () => {
        document.body.innerHTML = NAV;
        edit('https://moodle.example/local/stackmatheditor/configure.php?cmid=9');
        edit('https://moodle.example/local/stackmatheditor/configure.php?cmid=9');
        const options = document.querySelectorAll('option[data-sme="quiz"]');
        expect(options).toHaveLength(1);
        expect(options[0].textContent).toBe('Editor for the quiz');
        expect(options[0].value).toBe('https://moodle.example/local/stackmatheditor/configure.php?cmid=9');
    });

    test('no URL or no text from the server, or no select on the page: no option', () => {
        document.body.innerHTML = NAV;
        Links._run({mode: 'edit', questions: [], quizConfigureUrl: '', quizLinkText: 'x'});
        Links._run({mode: 'edit', questions: [], quizConfigureUrl: '/c.php', quizLinkText: ''});
        expect(document.querySelectorAll('option[data-sme]')).toHaveLength(0);
        document.body.innerHTML = '<select name="jump"></select>';
        edit('https://moodle.example/c.php');
        expect(document.querySelectorAll('option[data-sme]')).toHaveLength(0);
    });

    test('choosing it goes to the configure page of this site, and Moodle\'s own handler does not run', () => {
        window.M = {cfg: {wwwroot: 'http://localhost'}};
        document.body.innerHTML = NAV;
        const other = jest.fn();
        edit('http://localhost/local/stackmatheditor/configure.php?cmid=9');
        $('select[name="jump"]').on('change', other);
        const select = document.querySelector('select');
        select.value = 'http://localhost/local/stackmatheditor/configure.php?cmid=9';
        expect(navigations(() => $(select).trigger('change'))).toBe(1);
        expect(other).not.toHaveBeenCalled();
    });

    test('an address on another site is never navigated to (#122)', () => {
        window.M = {cfg: {wwwroot: 'http://localhost'}};
        document.body.innerHTML = NAV;
        edit('https://evil.example/phish?x=http://localhost/');
        const select = document.querySelector('select');
        select.value = 'https://evil.example/phish?x=http://localhost/';
        expect(navigations(() => $(select).trigger('change'))).toBe(0);
        // A wwwroot that is a prefix of another host is no match: "http://localhost/" ends in "/".
        document.body.innerHTML = NAV;
        edit('http://localhost.evil.example/configure.php');
        const s2 = document.querySelector('select');
        s2.value = 'http://localhost.evil.example/configure.php';
        expect(navigations(() => $(s2).trigger('change'))).toBe(0);
    });

    test('without a known wwwroot nothing is navigated to', () => {
        document.body.innerHTML = NAV;
        edit('http://localhost/local/stackmatheditor/configure.php?cmid=9');
        const select = document.querySelector('select');
        select.value = 'http://localhost/local/stackmatheditor/configure.php?cmid=9';
        expect(navigations(() => $(select).trigger('change'))).toBe(0);
    });

    test('another option is left to Moodle\'s handler', () => {
        window.M = {cfg: {wwwroot: 'http://localhost'}};
        document.body.innerHTML = NAV;
        const other = jest.fn();
        edit('http://localhost/local/stackmatheditor/configure.php?cmid=9');
        $('select[name="jump"]').on('change', other);
        const select = document.querySelector('select');
        select.value = '/mod/quiz/view.php?id=9';
        expect(navigations(() => $(select).trigger('change'))).toBe(0);
        expect(other).toHaveBeenCalledTimes(1);
    });
});

describe('edit page: the icon of a question', () => {
    /**
     * Run edit mode for questions.
     *
     * @param {Object[]} questions Question data.
     */
    function edit(questions) {
        Links._run(Object.assign({mode: 'edit', questions}, BASE));
    }

    const EDIT = (id) => `<a href="/question/bank/editquestion/question.php?returnurl=x&amp;id=${id}">Edit</a>`;

    test('into the actions of the slot\'s row', () => {
        document.body.innerHTML = '<li id="slot-2"><div class="actions"><a href="#">a</a></div></li>';
        edit([{slot: 2, qbeid: 5, questionid: 6, name: 'Q'}]);
        expect(document.querySelector('.actions').firstElementChild.className).toContain('sme-configure-edit-link');
        expect(document.querySelector('.sme-configure-edit-link').getAttribute('aria-label')).toBe('Set up editor');
    });

    test('a row without actions: behind the edit link of exactly this question', () => {
        document.body.innerHTML = '<li id="slot-2">' + EDIT(66) + EDIT(6) + '</li>';
        edit([{slot: 2, qbeid: 5, questionid: 6, name: 'Q'}]);
        const icon = document.querySelector('.sme-configure-edit-link');
        expect(icon.previousElementSibling.getAttribute('href')).toContain('id=6');
        expect(document.querySelectorAll('.sme-configure-edit-link')).toHaveLength(1);
    });

    test('no row: the question\'s edit link in exactly one activity row decides', () => {
        document.body.innerHTML = '<ul><li class="activity"><span class="actions"></span>' + EDIT(6) + '</li></ul>';
        edit([{slot: 9, qbeid: 5, questionid: 6, name: 'Q'}]);
        expect(document.querySelector('.actions .sme-configure-edit-link')).not.toBeNull();
    });

    test('an edit link outside any row, alone on the page: the icon goes behind it', () => {
        document.body.innerHTML = '<p>' + EDIT(6) + '</p>';
        edit([{questionid: 6, name: 'Q'}]);
        expect(document.querySelector('p a + .sme-configure-edit-link')).not.toBeNull();
    });

    test('edit links of the question in two rows: ambiguous, no icon', () => {
        document.body.innerHTML = '<li class="slot">' + EDIT(6) + '</li><li class="slot">' + EDIT(6) + '</li>';
        edit([{questionid: 6, name: 'Q'}]);
        expect(document.querySelectorAll('.sme-configure-edit-link')).toHaveLength(0);
    });

    test('an edit link with a malformed address does not count', () => {
        document.body.innerHTML = '<li id="slot-2"><a href="http://[bad">Edit</a></li>';
        edit([{slot: 2, questionid: 6, name: ''}]);
        expect(document.querySelectorAll('.sme-configure-edit-link')).toHaveLength(0);
    });

    test('by name only when exactly one link and one question carry it', () => {
        document.body.innerHTML = '<a href="#a">Unique</a><a href="#b">Twice</a><a href="#c">Twice</a>';
        edit([{name: 'Unique'}, {name: 'Twice'}, {name: 'Same'}, {name: 'Same'}, {name: ''}]);
        const icons = document.querySelectorAll('.sme-configure-edit-link');
        expect(icons).toHaveLength(1);
        expect(icons[0].previousElementSibling.textContent).toBe('Unique');
        document.body.innerHTML = '<a href="#a">Same</a>';
        edit([{name: 'Same'}, {name: 'Same'}]);
        expect(document.querySelectorAll('.sme-configure-edit-link')).toHaveLength(0);
    });
});

describe('init(): the server\'s data', () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));

    // Once the document is ready, a ready callback runs on the next turn - the order the tests
    // rely on; and every retry a test started is over before the next test begins.
    beforeAll(() => new Promise((r) => $(r)));
    afterEach(() => wait(80));

    /**
     * Add the server's JSON.
     *
     * @param {string} text Content.
     */
    function data(text) {
        const el = document.createElement('script');
        el.type = 'application/json';
        el.id = 'sme-configure-data';
        el.textContent = text;
        document.body.appendChild(el);
    }

    const ATTEMPT = JSON.stringify(Object.assign({mode: 'attempt', slots: {3: {qbeid: 1}}}, BASE));

    test('present at once: the links are there', async() => {
        document.body.innerHTML = '<div class="que" id="question-1-3"></div>';
        data(ATTEMPT);
        Links.init();
        await wait(10);
        expect(document.querySelectorAll('.sme-configure-wrapper')).toHaveLength(1);
    });

    test('written after the start: one more look after 50 ms', async() => {
        document.body.innerHTML = '<div class="que" id="question-1-3"></div>';
        Links.init();
        await wait(10);
        expect(document.querySelectorAll('.sme-configure-wrapper')).toHaveLength(0);
        data(ATTEMPT);
        await wait(80);
        expect(document.querySelectorAll('.sme-configure-wrapper')).toHaveLength(1);
    });

    test('never there, or broken: nothing, and debug mode says why', async() => {
        const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
        window.M = {cfg: {developerdebug: true}};
        document.body.innerHTML = '<div class="que" id="question-1-3"></div>';
        Links.init();
        await wait(80);
        data('{"mode": ');
        Links.init();
        await wait(80);
        expect(document.querySelectorAll('.sme-configure-wrapper')).toHaveLength(0);
        const said = log.mock.calls.map((c) => c[0]).join('\n');
        expect(said).toContain('[SME-links] no data found');
        expect(said).toContain('[SME-links] parse error');
        log.mockRestore();
    });
});
