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
 * #108/#107 (re-audit 09.12.2026): an edit of the formatted editor that cannot be written.
 *
 * STACK's free-text answer allows 4096 characters (its textarea: maxlength 5096). The student
 * pastes more into the formatted editor. That edit cannot be written; it must not be lost, and
 * nothing may pretend it was saved:
 *
 *  1. Check right away: the first press is held (no request), the editor says why and has the
 *     focus; the second press sends the last saved answer - not the long one - and the stored
 *     step is that answer. After the reload the long edit is back in the editor, with the
 *     reason. Shortened, it is written; Check sends and stores it, nothing is held any more.
 *  2. "Finish attempt ..." is held the same way; the second press reaches the summary page with
 *     the last saved answer; back on the attempt the edit is back.
 *  3. The quiz's own autosave sends the last saved answer while the long edit is in the editor
 *     (the notice stays); switching to plain text is held once, then switches and shows the
 *     edit below the answer for copying.
 *
 * Fixture "SME Freetext Multi Quiz" (see freetext_lifecycle.spec.js), student with the formatted
 * editor.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {execFileSync} = require('child_process');
const {test, expect} = require('@playwright/test');
const {env, loginAs, open, openPage, closePage, submitAllAndFinish, moodleJsReady, requireFixture} =
    require('./helpers');

test.describe.configure({mode: 'serial', timeout: 360000});

const STUDENT = 'sme_tiny_student';
// More than STACK's 5096 (4096 + 1000) characters.
const LONG = 'long '.repeat(1100).trim();

/**
 * A fresh attempt of the multi quiz.
 *
 * @param {import('@playwright/test').Page} page Student page.
 * @returns {Promise<void>}
 */
async function freshAttempt(page) {
    const cmid = env('SME_FREETEXT_MULTI_CMID');
    await open(page, `/mod/quiz/view.php?id=${cmid}`);
    const resume = page.getByRole('button', {name: /Continue your attempt|Continue the last attempt/});
    if (await resume.count()) {
        await resume.click();
        await page.waitForURL(/attempt\.php/);
        const id = new URL(page.url()).searchParams.get('attempt');
        await open(page, `/mod/quiz/summary.php?attempt=${id}&cmid=${cmid}`);
        await submitAllAndFinish(page);
        await open(page, `/mod/quiz/view.php?id=${cmid}`);
    }
    await page.getByRole('button', {name: /Attempt quiz|Re-attempt quiz/}).click();
    const start = page.getByRole('button', {name: /Start attempt/});
    if (await start.count()) {
        await start.click();
    }
    await page.waitForURL(/attempt\.php/);
    await moodleJsReady(page);
    await editorsReady(page);
}

/**
 * Both formatted editors are set up (freetext_tiny marks the answer only after a complete start;
 * TinyMCE's container is there before its document is).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function editorsReady(page) {
    await expect(page.locator('textarea[data-sme-freetext-mode="formatted"]')).toHaveCount(2, {timeout: 60000});
}

/**
 * Put the caret into the first editor and make sure the keyboard reaches it.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function focusEditor(page) {
    // Near the editor's top left: the middle of a long document is outside the editor's frame.
    await page.locator('iframe.tox-edit-area__iframe').nth(0).click({position: {x: 30, y: 20}});
    await expect.poll(() => body(page).evaluate((b) => b.isContentEditable && b.ownerDocument.hasFocus())).toBe(true);
}

const answer = (page) => page.locator('textarea[data-stack-input-type="freetext"]').nth(0);
const body = (page) => page.frameLocator('iframe.tox-edit-area__iframe').nth(0).locator('body');
const status = (page) => page.locator('.sme-ft-fbar .sme-ft-status').nth(0);
const quizPost = (r) => r.method() === 'POST' && /\/mod\/quiz\/(processattempt|attempt)\.php/.test(r.url());

/**
 * The values a request sent, by input suffix (":<slot>_<input>").
 *
 * @param {import('@playwright/test').Request} request Request.
 * @returns {Object} Suffix => value.
 */
function sentValues(request) {
    const raw = request.postData() || '';
    const boundary = (request.headers()['content-type'] || '').split('boundary=')[1];
    const pairs = [];
    if (boundary) {
        for (const part of raw.split('--' + boundary)) {
            const m = part.match(/name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/);
            if (m) {
                pairs.push([m[1], m[2]]);
            }
        }
    } else {
        pairs.push(...new URLSearchParams(raw));
    }
    const out = {};
    for (const [name, value] of pairs) {
        const m = /:(\d+_\w+)$/.exec(name);
        if (m) {
            out[m[1]] = value.replace(/\r\n/g, '\n');
        }
    }
    return out;
}

/**
 * What the question engine stored for slot 1's answer in the student's latest attempt.
 *
 * @returns {string} Stored value.
 */
function storedAnswer() {
    const state = JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', STUDENT,
        env('SME_FREETEXT_MULTI_CMID')]).toString());
    return ((state.slots || {})['1'] || {vars: {}}).vars.ans1;
}

/**
 * Type "Saved" into the first editor (written), then paste the long text after it.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function saveThenOverflow(page) {
    await focusEditor(page);
    await body(page).pressSequentially('Saved');
    await expect.poll(() => answer(page).inputValue()).toBe('Saved');
    await page.keyboard.press('Enter');
    await page.keyboard.insertText(LONG);
    await expect(status(page)).toContainText(/longer than this question allows/);
    // Not written: the answer is what was saved last.
    expect(await answer(page).inputValue()).toBe('Saved');
}

/**
 * Press a submit control and tell whether the quiz received a request within a short time.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {import('@playwright/test').Locator} control Control.
 * @returns {Promise<?import('@playwright/test').Request>} The request, or null when held.
 */
async function press(page, control) {
    const requested = page.waitForRequest(quizPost, {timeout: 4000}).catch(() => null);
    await control.click();
    return requested;
}

test.describe('#108: an edit the answer cannot hold is never lost', () => {
    test.beforeAll(() => {
        requireFixture(test, Number(process.env.SME_FREETEXT_MULTI_CMID || 0),
            'the quiz with two free-text answers (SME_FREETEXT_MULTI_CMID)');
        requireFixture(test, Number(process.env.SME_TINY_ENABLED || 0), 'TinyMCE enabled on the site (SME_TINY_ENABLED)');
    });

    test('Check: held once, then the last saved answer; the edit comes back and can be fixed', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page);
        await saveThenOverflow(page);
        const check = page.locator('.que').nth(0).locator('[type="submit"][name$="-submit"]');

        expect(await press(page, check)).toBeNull();
        await expect(status(page)).toContainText(/not saved/);
        await expect(status(page)).toContainText(/press the button again/);
        // The editor has the focus, the edit is still there.
        expect(await page.evaluate(() => document.activeElement && document.activeElement.tagName)).toBe('IFRAME');
        await expect(body(page)).toContainText('long long');

        const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
        const request = await press(page, check);
        expect(request).not.toBeNull();
        expect(sentValues(request)['1_ans1']).toBe('Saved');
        await navigated;
        await moodleJsReady(page);
        expect(storedAnswer()).toBe('Saved');

        // After the reload the edit is back, with the reason; the answer is still the saved one.
        await editorsReady(page);
        await expect(body(page)).toContainText('long long');
        await expect(status(page)).toContainText(/was put back into the editor/);
        expect(await answer(page).inputValue()).toBe('Saved');

        // Shortened: written; Check is not held and sends it.
        await focusEditor(page);
        await page.keyboard.press('Control+a');
        await body(page).pressSequentially('Saved and fixed');
        await expect.poll(() => answer(page).inputValue()).toBe('Saved and fixed');
        await expect(status(page)).toHaveText('');
        const again = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
        const fixed = await press(page, check);
        expect(fixed).not.toBeNull();
        expect(sentValues(fixed)['1_ans1']).toBe('Saved and fixed');
        await again;
        await moodleJsReady(page);
        expect(storedAnswer()).toBe('Saved and fixed');
        await editorsReady(page);
        await expect(body(page)).toHaveText('Saved and fixed');
        expect(await page.evaluate(() => Object.keys(window.sessionStorage)
            .filter((k) => k.indexOf('local_stackmatheditor/freetext-unwritten/') === 0).length)).toBe(0);
        await closePage(page);
    });

    test('Finish attempt: held once, then the summary with the last saved answer; back, the edit is there', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page);
        await saveThenOverflow(page);
        const finish = page.locator('#mod_quiz-next-nav, input[name="next"], button[name="next"]').first();

        expect(await press(page, finish)).toBeNull();
        await expect(status(page)).toContainText(/not saved/);

        const navigated = page.waitForURL(/summary\.php/, {timeout: 90000});
        const request = await press(page, finish);
        expect(request).not.toBeNull();
        expect(sentValues(request)['1_ans1']).toBe('Saved');
        await navigated;

        // Back to the attempt (the summary page's "Return to attempt").
        await page.getByRole('button', {name: /Return to attempt/}).click();
        await page.waitForURL(/attempt\.php/);
        await moodleJsReady(page);
        await editorsReady(page);
        await expect(body(page)).toContainText('long long');
        await expect(status(page)).toContainText(/was put back into the editor/);
        expect(await answer(page).inputValue()).toBe('Saved');
        await closePage(page);
    });

    test('autosave sends the last saved answer; plain text is held once, then shows the edit', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page);
        const autosaved = page.waitForRequest(
            (r) => r.method() === 'POST' && /\/mod\/quiz\/autosave\.ajax\.php/.test(r.url()), {timeout: 150000});
        await saveThenOverflow(page);
        const saved = sentValues(await autosaved);
        expect(saved['1_ans1']).toBe('Saved');
        // Nothing claims the long edit was saved.
        await expect(status(page)).toContainText(/longer than this question allows/);
        await expect(body(page)).toContainText('long long');

        const toText = page.locator('.sme-ft-fbar .sme-ft-mode').nth(0);
        await toText.click();
        await expect(page.locator('.tox-tinymce')).toHaveCount(2);
        await expect(status(page)).toContainText(/press "Edit as plain text" again/);
        await toText.click();
        await expect(page.locator('.tox-tinymce')).toHaveCount(1);
        await expect(answer(page)).toBeVisible();
        expect(await answer(page).inputValue()).toBe('Saved');
        const kept = page.locator('.sme-ft-unsaved-text').first();
        await expect(kept).toBeVisible();
        expect((await kept.inputValue()).startsWith('Saved\n\nlong long')).toBe(true);
        await closePage(page);
    });
});
