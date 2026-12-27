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
 * #107/#108 (re-audit 08.12.2026): both free-text modes with several slots on one page, and the
 * lifecycle of the editors in a real attempt.
 *
 * Fixture "SME Freetext Multi Quiz": two free-text questions (STACK freetext with an [[ascii]]
 * lastexpr extractor into a hidden algebraic input, a PRT on it) and an algebraic question, all
 * on one page.
 *
 * - Plain textarea (a student whose editor is plain text): one formula bar per answer, MathQuill
 *   only once a formula is opened; each formula goes into its own answer; a lock set while a
 *   formula is open writes nothing and keeps STACK's lock; a replaced answer field gets exactly
 *   one bar and neither copy is written.
 * - Formatted editor: one TinyMCE per answer; each writes its own; Check right after typing
 *   sends the final values; a value set without an event is never overwritten (shown when the
 *   student had no edit, handed back visibly when both changed); a lock removes the editor
 *   without writing; a formula object replaced while its dialog is open is not written; switching
 *   one answer to plain text leaves the other editor working.
 * - The quiz's own autosave (no submit, no Check) sends and keeps what the student sees, in both
 *   modes; the formatted editor's own copy is never sent.
 * - Every case checks the request and, where the attempt goes on, the stored step after reload.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {env, loginAs, open, openPage, closePage, closeLeftovers, submitAllAndFinish, moodleJsReady, requireFixture,
    quizAutosaveWatchesTiny} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 300000});

const STUDENT = 'sme_tiny_student';
const PLAIN_STUDENT = 'sme_tiny_plain';

/**
 * A fresh attempt of the multi quiz.
 *
 * @param {import('@playwright/test').Page} page Student page.
 * @returns {Promise<string>} Attempt id.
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
    return new URL(page.url()).searchParams.get('attempt');
}

const answers = (page) => page.locator('textarea[data-stack-input-type="freetext"]');
const answer = (page, i) => answers(page).nth(i);
const tox = (page) => page.locator('.tox-tinymce');
const plainBars = (page) => page.locator('.sme-ft-bar:not(.sme-ft-fbar)');
const frame = (page, i) => page.frameLocator('iframe.tox-edit-area__iframe').nth(i);
const editArea = (page, i) => page.locator('iframe.tox-edit-area__iframe').nth(i);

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
 * Press a question's Check button with the keyboard right away; return what was sent.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} q Question index (0-based).
 * @returns {Promise<Object>} Values sent.
 */
async function checkNow(page, q) {
    const button = page.locator('.que').nth(q).locator('[type="submit"][name$="-submit"]');
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()), {timeout: 60000});
    const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
    await button.focus();
    await page.keyboard.press('Enter');
    const request = await requested;
    await navigated;
    await moodleJsReady(page);
    return sentValues(request);
}

test.describe('#107/#108: several free-text answers on one page, lifecycle', () => {
    test.beforeAll(() => {
        requireFixture(test, Number(process.env.SME_FREETEXT_MULTI_CMID || 0),
            'the quiz with two free-text answers and an algebraic input (SME_FREETEXT_MULTI_CMID)');
        requireFixture(test, Number(process.env.SME_TINY_ENABLED || 0), 'TinyMCE enabled on the site (SME_TINY_ENABLED)');
    });

    test.afterAll(async() => {
        await closeLeftovers();
    });

    test('plain textarea: two answers, one bar each, locks and replaced fields never written', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, PLAIN_STUDENT, env('SME_USER_PASS'));
        const attempt = await freshAttempt(page);
        await expect(plainBars(page)).toHaveCount(2, {timeout: 60000});
        await expect(tox(page)).toHaveCount(0);
        // The algebraic question keeps its ordinary SME field.
        await expect(page.locator('.que').nth(2).locator('.mq-editable-field').first()).toBeVisible();

        // Prose is typed; the formula editor does not even exist yet.
        await answer(page, 0).click();
        await page.keyboard.type('First and x');
        await answer(page, 1).click();
        await page.keyboard.type('Second ');
        await expect(page.locator('.sme-ft-field.mq-editable-field')).toHaveCount(0);

        // A formula into the second answer only.
        await plainBars(page).nth(1).getByRole('button', {name: /^Formula$/}).click();
        await expect(page.locator('.sme-ft-field.mq-editable-field')).toHaveCount(1);
        await page.keyboard.type('y=2x');
        await page.keyboard.press('Enter');
        await expect.poll(() => answer(page, 1).inputValue()).toBe('Second `y=2x`');
        expect(await answer(page, 0).inputValue()).toBe('First and x');

        // A lock set while a formula is open: nothing is written, STACK's lock stays, the bar goes.
        await answer(page, 0).click();
        await page.keyboard.press('End');
        await plainBars(page).nth(0).getByRole('button', {name: /^Formula$/}).click();
        await page.keyboard.type('z');
        await answer(page, 0).evaluate((ta) => {
            ta.readOnly = true;
        });
        await expect(plainBars(page)).toHaveCount(1);
        expect(await answer(page, 0).inputValue()).toBe('First and x');
        expect(await answer(page, 0).evaluate((ta) => ta.readOnly)).toBe(true);
        // Unlocked again: one bar again.
        await answer(page, 0).evaluate((ta) => {
            ta.readOnly = false;
        });
        await expect(plainBars(page)).toHaveCount(2);

        // The second answer's field is replaced (as a question fragment would be) while a formula
        // is open: neither copy is written, and the new field has exactly one bar.
        await answer(page, 1).click();
        await page.keyboard.press('End');
        await plainBars(page).nth(1).getByRole('button', {name: /^Formula$/}).click();
        await page.keyboard.type('w');
        await answer(page, 1).evaluate((ta) => {
            const copy = ta.cloneNode(true);
            copy.value = ta.value;
            ta.replaceWith(copy);
        });
        await expect(plainBars(page)).toHaveCount(2);
        await expect(page.locator('.sme-ft-panel:not([hidden])')).toHaveCount(0);
        expect(await answer(page, 1).inputValue()).toBe('Second `y=2x`');

        // What is sent and stored: exactly what the student sees.
        const sent = await checkNow(page, 1);
        expect(sent['1_ans1']).toBe('First and x');
        expect(sent['2_ans1']).toBe('Second `y=2x`');
        await expect(plainBars(page)).toHaveCount(2, {timeout: 60000});
        await page.reload();
        await moodleJsReady(page);
        await expect(plainBars(page)).toHaveCount(2, {timeout: 60000});
        expect(await answer(page, 0).inputValue()).toBe('First and x');
        expect(await answer(page, 1).inputValue()).toBe('Second `y=2x`');
        const cmid = env('SME_FREETEXT_MULTI_CMID');
        await open(page, `/mod/quiz/summary.php?attempt=${attempt}&cmid=${cmid}`);
        await submitAllAndFinish(page);
        await expect(page.locator('.sme-ft-bar')).toHaveCount(0);
        await closePage(page);
    });

    test('formatted editor: one editor per answer, each writes its own; Check right after typing', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page);
        await expect(tox(page)).toHaveCount(2, {timeout: 60000});
        await expect(answers(page).first()).toBeHidden();

        await editArea(page, 0).click({position: {x: 30, y: 20}});
        await page.keyboard.type('One');
        await expect.poll(() => answer(page, 0).inputValue()).toBe('One');
        expect(await answer(page, 1).inputValue()).toBe('');

        await editArea(page, 1).click({position: {x: 30, y: 20}});
        await page.keyboard.type('Two ');
        await page.keyboard.press('Control+b');
        await page.keyboard.type('bold');
        // Check at once, by keyboard: the request carries the final values of both answers.
        const sent = await checkNow(page, 1);
        expect(sent['1_ans1']).toBe('One');
        expect(sent['2_ans1']).toBe('Two **bold**');
        await expect(tox(page)).toHaveCount(2, {timeout: 60000});
        expect(await answer(page, 1).inputValue()).toBe('Two **bold**');

        // Back to plain text for the first answer only: the second editor still writes.
        await page.locator('.sme-ft-fbar .sme-ft-mode').first().click();
        await expect(tox(page)).toHaveCount(1);
        await editArea(page, 0).click({position: {x: 30, y: 20}});
        await page.keyboard.press('Control+End');
        await page.keyboard.type('!');
        await expect.poll(() => answer(page, 1).inputValue()).toMatch(/^Two \*\*bold(!\*\*|\*\*!)$/);
        const second = await answer(page, 1).inputValue();
        expect(await answer(page, 0).inputValue()).toBe('One');

        // Stored as sent: the next page view shows both answers again (the switch is per view).
        await checkNow(page, 0);
        await page.reload();
        await moodleJsReady(page);
        await expect(tox(page)).toHaveCount(2, {timeout: 60000});
        expect(await answer(page, 0).inputValue()).toBe('One');
        expect(await answer(page, 1).inputValue()).toBe(second);
        await closePage(page);
    });

    test('formatted editor: values set without an event, conflicts and locks', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page);
        await expect(tox(page)).toHaveCount(2, {timeout: 60000});

        // Another script sets the first answer directly, without an event; the student had no
        // edit. The editor shows the answer as soon as it is used, and writes on top of it.
        await answer(page, 0).evaluate((ta) => {
            ta.value = 'Set from outside';
        });
        await editArea(page, 0).click({position: {x: 30, y: 20}});
        await expect(frame(page, 0).locator('body')).toHaveText('Set from outside');
        await page.keyboard.press('Control+End');
        await page.keyboard.type('!');
        await expect.poll(() => answer(page, 0).inputValue()).toBe('Set from outside!');

        // Both changed: the student types, another script sets the value, the student types on.
        // The answer keeps the other script's value; the editor hands over and shows the edit.
        await editArea(page, 1).click({position: {x: 30, y: 20}});
        await page.keyboard.type('mine');
        await expect.poll(() => answer(page, 1).inputValue()).toBe('mine');
        await answer(page, 1).evaluate((ta) => {
            ta.value = 'theirs';
        });
        await page.keyboard.type(' too');
        await expect(tox(page)).toHaveCount(1);
        expect(await answer(page, 1).inputValue()).toBe('theirs');
        await expect(answer(page, 1)).toBeVisible();
        // The edit that could not be applied: what was typed until the conflict was noticed.
        await expect(page.locator('.sme-ft-unsaved-text')).toHaveValue(/^mine\s*$/);
        await expect(plainBars(page).nth(1).locator('.sme-ft-status')).toHaveText(/another part of the page|anderen Teil/);
        // The unsaved copy is not part of the form.
        expect(await page.locator('.sme-ft-unsaved-text').getAttribute('name')).toBeNull();

        // A lock: the first editor goes without writing; STACK's read-only answer is visible.
        const before = await answer(page, 0).inputValue();
        await answer(page, 0).evaluate((ta) => {
            ta.setAttribute('readonly', 'readonly');
        });
        await expect(tox(page)).toHaveCount(0);
        await expect(answer(page, 0)).toBeVisible();
        expect(await answer(page, 0).inputValue()).toBe(before);
        await expect(plainBars(page)).toHaveCount(1);
        await closePage(page);
    });

    test('formatted editor: a formula object replaced while its dialog is open is not written', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page);
        await expect(tox(page)).toHaveCount(2, {timeout: 60000});
        await editArea(page, 0).click({position: {x: 30, y: 20}});
        await page.keyboard.type('So ');
        await page.locator('.tox-toolbar__group button[aria-label="Formula"]').first().click();
        await expect(page.locator('.modal.show .sme-formula-dialog')).toBeVisible();
        await page.keyboard.type('x^2');
        await page.keyboard.press('Enter');
        await expect.poll(() => answer(page, 0).inputValue()).toBe('So `x^2`');

        // Open the object again; meanwhile the answer is replaced from outside (with an event).
        await page.keyboard.press('End');
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('Enter');
        await expect(page.locator('.modal.show .sme-formula-dialog')).toBeVisible();
        await answer(page, 0).evaluate((ta) => {
            ta.value = 'Replaced `y`';
            ta.dispatchEvent(new Event('input', {bubbles: true}));
        });
        await page.keyboard.type('+1');
        await page.keyboard.press('Enter');
        await expect(page.locator('.modal.show')).toHaveCount(0);
        expect(await answer(page, 0).inputValue()).toBe('Replaced `y`');
        await expect(frame(page, 0).locator('body')).toContainText('Replaced');
        await expect(page.locator('.tox-notification')).toContainText(/changed while the formula editor was open|geändert/);
        // The second answer was never touched.
        expect(await answer(page, 1).inputValue()).toBe('');
        await closePage(page);
    });

    test('both modes: the quiz\'s own autosave stores what the student sees', async({browser}) => {
        // The quiz saves on its own a while after the first change (quiz | autosaveperiod, 60 s on
        // the test sites); the request is the form as it is then, read by the quiz, not by SME.
        const autosaved = (page) => page.waitForRequest(
            (r) => r.method() === 'POST' && /\/mod\/quiz\/autosave\.ajax\.php/.test(r.url()), {timeout: 150000});

        // Plain textarea with a formula region.
        let page = await openPage(browser);
        await loginAs(page, PLAIN_STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page);
        await expect(plainBars(page)).toHaveCount(2, {timeout: 60000});
        let request = autosaved(page);
        await answer(page, 0).click();
        await page.keyboard.type('Saved by the quiz ');
        await plainBars(page).nth(0).getByRole('button', {name: /^Formula$/}).click();
        await page.keyboard.type('a+1');
        await page.keyboard.press('Enter');
        await expect.poll(() => answer(page, 0).inputValue()).toBe('Saved by the quiz `a+1`');
        const plainsave = await request;
        let sent = sentValues(plainsave);
        expect(sent['1_ans1']).toBe(await answer(page, 0).inputValue());
        expect(sent['2_ans1']).toBe('');
        // Stored only once the quiz answered: a reload before that can cut the save off (the request
        // alone is no proof that it was stored; local runs of build 2026122200, m45 and m53 once each).
        expect((await plainsave.response()).ok()).toBe(true);
        await page.reload();
        await moodleJsReady(page);
        await expect(plainBars(page)).toHaveCount(2, {timeout: 60000});
        expect(await answer(page, 0).inputValue()).toBe('Saved by the quiz `a+1`');
        await closePage(page);

        // Formatted editor: the editor's own copy has no name and is not sent.
        page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page);
        await expect(tox(page)).toHaveCount(2, {timeout: 60000});
        await quizAutosaveWatchesTiny(page);
        request = autosaved(page);
        await editArea(page, 1).click({position: {x: 30, y: 20}});
        await page.keyboard.type('Kept ');
        await page.keyboard.press('Control+b');
        await page.keyboard.type('bold');
        await expect.poll(() => answer(page, 1).inputValue()).toBe('Kept **bold**');
        const saved = await request;
        sent = sentValues(saved);
        expect(sent['2_ans1']).toBe('Kept **bold**');
        expect(sent['1_ans1']).toBe('');
        expect(saved.postData() || '').not.toMatch(/sme-tiny/);
        expect((await saved.response()).ok()).toBe(true);
        await page.reload();
        await moodleJsReady(page);
        await expect(tox(page)).toHaveCount(2, {timeout: 60000});
        expect(await answer(page, 1).inputValue()).toBe('Kept **bold**');
        await expect(frame(page, 1).locator('body strong')).toHaveText('bold');
        await closePage(page);
    });
});
