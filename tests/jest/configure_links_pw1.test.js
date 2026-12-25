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
 * PW-1 (CI run 48400280150): each configure icon goes into the row of its own question.
 *
 * The edit links were found by the substring "id=<questionid>", which also matched "cmid=2" and
 * "id=12": with the settings quiz at cmid 2 the icon of question 2 went into the row of question
 * 1. The markup is the quiz edit page of Moodle 4.5/5.3 (li#slot-N, .activityinstance, .actions).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const $ = require('jquery');
const {loadAmd} = require('./amd_loader');

const Links = loadAmd('configure_links', {jquery: $});

/**
 * A quiz edit page row as Moodle renders it.
 *
 * @param {Object} r {slot, id (question id), cmid, name, withId (row id, default true)}
 * @returns {string} HTML.
 */
function row(r) {
    const href = '/question/bank/editquestion/question.php?returnurl=%2Fmod%2Fquiz%2Fedit.php%3Fcmid%3D'
        + r.cmid + '&amp;cmid=' + r.cmid + '&amp;id=' + r.id;
    return `<li ${r.withId === false ? '' : `id="slot-${r.slot}"`} class="activity stack qtype_stack">`
        + `<div class="mod-indent-outer"><div class="activityinstance"><a href="${href}">${r.name}</a></div>`
        + `<span class="actions"><a href="/question/bank/previewquestion/preview.php?id=${r.id}">preview</a></span></div></li>`;
}

/**
 * Run the edit-page injection.
 *
 * @param {Object[]} questions Server data.
 * @param {number} cmid Course module.
 */
function run(questions, cmid) {
    Links._run({mode: 'edit', configureUrl: '/local/stackmatheditor/configure.php', cmid, linkText: 'Configure editor',
        questions});
}

/**
 * The icons of a row, as the qbeid of their target.
 *
 * @param {string} selector Row selector.
 * @returns {string[]} qbeid values.
 */
function iconsIn(selector) {
    return Array.from(document.querySelectorAll(`${selector} a.sme-configure-edit-link`))
        .map((a) => new URL(a.getAttribute('href'), 'http://x/').searchParams.get('qbeid'));
}

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('PW-1: the configure icon of a question is in that question\'s row', () => {
    test('cmid 2 with questions 1 and 2 (the CI site): no icon in the other row', () => {
        document.body.innerHTML = '<ul>' + row({slot: 1, id: 1, cmid: 2, name: 'Q1'})
            + row({slot: 2, id: 2, cmid: 2, name: 'Q2'}) + '</ul>';
        run([{qbeid: 1, questionid: 1, name: 'Q1', slot: 1}, {qbeid: 2, questionid: 2, name: 'Q2', slot: 2}], 2);
        expect(iconsIn('#slot-1')).toEqual(['1']);
        expect(iconsIn('#slot-2')).toEqual(['2']);
    });

    test('question ids 1 and 12 do not collide', () => {
        document.body.innerHTML = '<ul>' + row({slot: 1, id: 12, cmid: 5, name: 'Twelve'})
            + row({slot: 2, id: 1, cmid: 5, name: 'One'}) + '</ul>';
        run([{qbeid: 30, questionid: 1, name: 'One', slot: 2}, {qbeid: 31, questionid: 12, name: 'Twelve', slot: 1}], 5);
        expect(iconsIn('#slot-1')).toEqual(['31']);
        expect(iconsIn('#slot-2')).toEqual(['30']);
    });

    test('without slot ids the exact edit link decides, cmid=2 in every link notwithstanding', () => {
        document.body.innerHTML = '<ul>' + row({slot: 1, id: 1, cmid: 2, name: 'Q1', withId: false})
            + row({slot: 2, id: 2, cmid: 2, name: 'Q2', withId: false}) + '</ul>';
        run([{qbeid: 1, questionid: 1, name: 'Q1', slot: 9}, {qbeid: 2, questionid: 2, name: 'Q2', slot: 8}], 2);
        const rows = document.querySelectorAll('li.activity');
        expect(Array.from(rows[0].querySelectorAll('a.sme-configure-edit-link')).length).toBe(1);
        expect(rows[0].querySelector('a.sme-configure-edit-link').getAttribute('href')).toContain('qbeid=1&');
        expect(rows[1].querySelector('a.sme-configure-edit-link').getAttribute('href')).toContain('qbeid=2&');
    });

    test('the question bank entry id is never compared with the edit link\'s question id', () => {
        // qbeid 1 must not select the row of question 1 for question 7.
        document.body.innerHTML = '<ul>' + row({slot: 1, id: 1, cmid: 3, name: 'A', withId: false}) + '</ul>';
        run([{qbeid: 1, questionid: 7, name: 'B', slot: 4}], 3);
        expect(document.querySelectorAll('a.sme-configure-edit-link').length).toBe(0);
    });

    test('the same question linked in two rows: no icon rather than a guess', () => {
        document.body.innerHTML = '<ul>' + row({slot: 1, id: 4, cmid: 3, name: 'A', withId: false})
            + row({slot: 2, id: 4, cmid: 3, name: 'A', withId: false}) + '</ul>';
        run([{qbeid: 9, questionid: 4, name: 'A', slot: 7}], 3);
        expect(document.querySelectorAll('a.sme-configure-edit-link').length).toBe(0);
    });

    test('a preview link with the same id is not an edit link', () => {
        document.body.innerHTML = '<ul><li class="activity"><span class="actions">'
            + '<a href="/question/bank/previewquestion/preview.php?id=5">p</a></span></li></ul>';
        run([{qbeid: 9, questionid: 5, name: 'Nameless here', slot: 3}], 3);
        expect(document.querySelectorAll('a.sme-configure-edit-link').length).toBe(0);
    });

    test('name fallback: only one link with that name, and no other question with that name', () => {
        document.body.innerHTML = '<div><a href="#">Same</a><a href="#">Same</a><a href="#">Unique</a></div>';
        run([{qbeid: 1, questionid: 'x', name: 'Same'}, {qbeid: 2, questionid: 'y', name: 'Same'},
            {qbeid: 3, questionid: 'z', name: 'Unique'}], 3);
        const icons = document.querySelectorAll('a.sme-configure-edit-link');
        expect(icons.length).toBe(1);
        expect(icons[0].previousElementSibling.textContent).toBe('Unique');
        expect(icons[0].getAttribute('href')).toContain('qbeid=3&');
    });

    test('the icon keeps its accessible name, its icon is hidden from assistive technology', () => {
        document.body.innerHTML = '<ul>' + row({slot: 1, id: 1, cmid: 2, name: 'Q1'}) + '</ul>';
        run([{qbeid: 1, questionid: 1, name: 'Q1', slot: 1}], 2);
        const a = document.querySelector('#slot-1 a.sme-configure-edit-link');
        expect(a.getAttribute('aria-label')).toBe('Configure editor');
        expect(Array.from(a.children).map((c) => c.tagName + ':' + c.getAttribute('aria-hidden'))).toEqual(['I:true']);
    });
});
