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
 * #115: the configure links take their language strings as text.
 *
 * A translation that looks like markup - angle brackets, an entity, an element - is shown
 * literally, creates no element and keeps the link's accessible name. Ids from the server data
 * only reach a selector as digits.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const $ = require('jquery');
const {loadAmd} = require('./amd_loader');

const Links = loadAmd('configure_links', {jquery: $});

const TEXTS = [
    'Set up <b>MathQuill</b>',
    '<img src=x onerror="window.__pwned=1">',
    'A & B &amp; C &lt;x&gt;',
    '"quoted" \'single\' <script>window.__pwned=2</script>',
    'Formel­editor einrichten (äöü ß €)'
];

/**
 * The accessible name of a link as a screen reader computes it for these simple cases.
 *
 * @param {HTMLElement} a Link.
 * @returns {string} Name.
 */
function accessibleName(a) {
    if (a.getAttribute('aria-label')) {
        return a.getAttribute('aria-label');
    }
    const visible = Array.from(a.childNodes)
        .filter((n) => !(n.nodeType === 1 && n.getAttribute('aria-hidden') === 'true'))
        .map((n) => n.textContent).join('').trim();
    return visible || a.getAttribute('title') || '';
}

beforeEach(() => {
    document.body.innerHTML = '';
    delete window.__pwned;
});

describe('#115: text links', () => {
    test.each(TEXTS)('%s stays text', (text) => {
        const $a = Links._createTextLink('/local/stackmatheditor/configure.php?cmid=1', text);
        const a = $a[0];
        document.body.appendChild(a);

        // Exactly one element inside: the hidden icon.
        expect(a.querySelectorAll('*').length).toBe(1);
        expect(a.firstElementChild.tagName).toBe('I');
        expect(a.firstElementChild.getAttribute('aria-hidden')).toBe('true');
        // The text is a text node, literally.
        expect(a.lastChild.nodeType).toBe(Node.TEXT_NODE);
        expect(a.textContent).toBe(' ' + text);
        expect(accessibleName(a)).toBe(text.trim());
        expect(a.getAttribute('title')).toBe(text);
        expect(a.getAttribute('href')).toBe('/local/stackmatheditor/configure.php?cmid=1');
        expect(document.querySelectorAll('img, script, b').length).toBe(0);
        expect(window.__pwned).toBeUndefined();
    });
});

describe('#115: icon links', () => {
    test.each(TEXTS)('%s is the name, not markup', (text) => {
        const a = Links._createIconLink('/x', text)[0];
        document.body.appendChild(a);
        expect(a.querySelectorAll('*').length).toBe(1);
        expect(a.getAttribute('aria-label')).toBe(text);
        expect(a.getAttribute('title')).toBe(text);
        expect(accessibleName(a)).toBe(text);
        expect(a.textContent).toBe('');
        expect(window.__pwned).toBeUndefined();
    });
});

describe('#115: the injected links on an attempt page', () => {
    test('link text from the data is literal, and the slot only matches as a number', () => {
        document.body.innerHTML = '<div id="question-5-1" class="que"><div class="info"></div></div>'
            + '<div id="question-5-2" class="que"><div class="info"></div></div>';
        Links._run({
            mode: 'attempt',
            configureUrl: '/local/stackmatheditor/configure.php',
            cmid: 7,
            returnUrl: '/mod/quiz/attempt.php?attempt=3',
            linkText: '<b>Set up</b>',
            slots: {
                '1': {qbeid: 11, questionid: 12},
                // A slot key that is not a number must not become a selector.
                '"], .que, [id="': {qbeid: 13, questionid: 14}
            }
        });
        const links = document.querySelectorAll('a.sme-configure-link');
        expect(links.length).toBe(1);
        expect(links[0].textContent).toBe(' <b>Set up</b>');
        expect(document.querySelectorAll('a b').length).toBe(0);
        expect(links[0].closest('.que').id).toBe('question-5-1');
        expect(links[0].getAttribute('href')).toBe('/local/stackmatheditor/configure.php?cmid=7&qbeid=11'
            + '&questionid=12&returnurl=' + encodeURIComponent('/mod/quiz/attempt.php?attempt=3'));
    });

    test('the edit page links: ids only as digits, the name fallback compares text', () => {
        document.body.innerHTML = '<ul><li class="slot"><a href="/question/bank/editquestion/question.php?id=12">Q</a>'
            + '<span class="actions"></span></li></ul><a href="#">&lt;i&gt;Named&lt;/i&gt;</a>';
        Links._run({
            mode: 'edit',
            configureUrl: '/c.php',
            cmid: 7,
            linkText: 'Set <up>',
            questions: [
                {qbeid: 11, questionid: 12, name: 'Q'},
                {qbeid: '1"]', questionid: 'x', name: '<i>Named</i>'}
            ]
        });
        const icons = document.querySelectorAll('a.sme-configure-edit-link');
        expect(icons.length).toBe(2);
        expect(icons[0].parentElement.className).toBe('actions');
        expect(icons[0].getAttribute('aria-label')).toBe('Set <up>');
        // The second matched its name as text, and no element was created from it.
        expect(icons[1].previousElementSibling.textContent).toBe('<i>Named</i>');
        expect(document.querySelectorAll('i:not(.fa)').length).toBe(0);
    });

    test('the quiz option text is literal', () => {
        document.body.innerHTML = '<form action="/mod/quiz/jumpto.php"><select name="jump"></select></form>';
        Links._run({mode: 'edit', questions: [], quizConfigureUrl: '/c.php?cmid=1', quizLinkText: '<b>Quiz</b> & co'});
        const option = document.querySelector('option[data-sme="quiz"]');
        expect(option.textContent).toBe('<b>Quiz</b> & co');
        expect(option.children.length).toBe(0);
    });
});
