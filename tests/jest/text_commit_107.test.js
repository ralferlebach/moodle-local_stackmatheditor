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
 * F-107-Q (#107, #106): commits that reach MathQuill's textarea faster than it reads them.
 *
 * The vendored MathQuill inserts what an input left in its textarea on its next tick, and only
 * when it is one character. The control cases show the loss with MathQuill alone ("x", "^", "2"
 * back to back gave "2" right after "Redo question"); text_commit.js inserts such input character
 * by character. Inputs as a browser delivers them: the textarea's value changes, then an "input"
 * event (insertText) - no timers are skipped or advanced between them, which is exactly the race.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const $ = require('jquery');
const {loadAmd} = require('./amd_loader');

window.jQuery = $;
// eslint-disable-next-line no-new-func
new Function('window', 'document', 'jQuery',
    fs.readFileSync(path.resolve(__dirname, '..', '..', 'thirdparty', 'mathquill', 'mathquill.js'), 'utf8')
).call(window, window, document, $);

const TextCommit = loadAmd('text_commit');

/**
 * A field as the editor makes it, with or without the guard.
 *
 * @param {boolean} guarded Attach text_commit.
 * @returns {{mq: Object, ta: HTMLTextAreaElement}} Field and its textarea.
 */
function field(guarded) {
    const span = document.createElement('span');
    document.body.appendChild(span);
    const mq = window.MathQuill.getInterface(2).MathField(span);
    if (guarded) {
        TextCommit.attach(mq);
    }
    mq.focus();
    return {mq, ta: span.querySelector('textarea')};
}

/**
 * Commit text the way an input method or soft keyboard does: into the textarea at the caret,
 * then the input event.
 *
 * @param {HTMLTextAreaElement} ta Textarea.
 * @param {string} text Committed text.
 * @param {Object} [init] InputEvent init (inputType, isComposing).
 */
function commit(ta, text, init = {}) {
    const at = ta.selectionEnd;
    ta.value = ta.value.slice(0, ta.selectionStart) + text + ta.value.slice(at);
    ta.setSelectionRange(ta.selectionStart + text.length, ta.selectionStart + text.length);
    ta.dispatchEvent(new window.InputEvent('input', Object.assign({bubbles: true, inputType: 'insertText', data: text}, init)));
}

/**
 * Let MathQuill's tick run.
 *
 * @returns {Promise<void>}
 */
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

afterEach(() => {
    document.body.innerHTML = '';
});

describe('F-107-Q: back-to-back commits', () => {
    test('control: MathQuill alone loses "x" and "^" when they come before its tick', async() => {
        const {mq, ta} = field(false);
        commit(ta, 'x');
        commit(ta, '^');
        commit(ta, '2');
        await tick();
        expect(mq.latex()).not.toBe('x^{2}');
    });

    test('with the guard every character arrives, in order', async() => {
        const {mq, ta} = field(true);
        commit(ta, 'x');
        commit(ta, '^');
        commit(ta, '2');
        await tick();
        expect(mq.latex()).toBe('x^{2}');
        expect(ta.value).toBe('');
    });

    test('a longer burst, and commits at a person\'s pace, give the same', async() => {
        const fast = field(true);
        for (const ch of 'y=2x+1') {
            commit(fast.ta, ch);
        }
        await tick();
        const paced = field(true);
        for (const ch of 'y=2x+1') {
            commit(paced.ta, ch);
            await tick();
        }
        expect(fast.mq.latex()).toBe('y=2x+1');
        expect(paced.mq.latex()).toBe('y=2x+1');
    });

    test('a word committed at once (a soft keyboard) is typed letter by letter', async() => {
        const control = field(false);
        commit(control.ta, 'ab');
        await tick();
        expect(control.mq.latex()).toBe('');
        const {mq, ta} = field(true);
        commit(ta, 'ab');
        await tick();
        expect(mq.latex()).toBe('ab');
    });

    test('a character outside the Basic Multilingual Plane arrives once, whole', async() => {
        const {mq, ta} = field(true);
        commit(ta, '\u{1D465}');
        await tick();
        expect(Array.from(mq.latex())).toHaveLength(1);
        expect(mq.latex()).toBe('\u{1D465}');
    });

    test('single characters, compositions and pastes stay MathQuill\'s', async() => {
        const {mq, ta} = field(true);
        commit(ta, 'a');
        await tick();
        expect(mq.latex()).toBe('a');
        // A composition in progress: MathQuill's compositionend inserts it, nothing here.
        ta.dispatchEvent(new window.CompositionEvent('compositionstart', {bubbles: true}));
        commit(ta, 'bc', {isComposing: true, inputType: 'insertCompositionText'});
        expect(ta.value).toBe('bc');
        ta.dispatchEvent(new window.CompositionEvent('compositionend', {bubbles: true, data: 'bc'}));
        await tick();
        expect(mq.latex()).toBe('abc');
        // A paste is MathQuill's paste path.
        commit(ta, 'de', {inputType: 'insertFromPaste'});
        expect(ta.value).toBe('de');
    });

    test('attached once, however often the editor asks', async() => {
        const {mq, ta} = field(true);
        TextCommit.attach(mq);
        TextCommit.attach(mq);
        commit(ta, 'x');
        commit(ta, 'y');
        await tick();
        expect(mq.latex()).toBe('xy');
    });
});
