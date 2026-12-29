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
 * #107: formula regions in a STACK free-text answer, in a real attempt (fixture stack_freetext.xml:
 * free-text input ans1, [[ascii]] with a lastexpr extractor into the hidden algebraic input ans2,
 * a PRT on ans2).
 *
 * - The bar sits on the free-text input only; prose typed into the textarea stays as typed.
 * - "Formula" writes `...` at the cursor; Undo and Redo of the textarea take it back and bring
 *   it again; "Edit formula" opens it; Escape changes nothing.
 * - Check sends exactly the textarea's text; STACK's extractor fills ans2 from the region; the PRT
 *   grades it; the stored step and the reload show the same text; the review shows it read-only
 *   without the bar.
 * - The same answer typed without the editor is graded the same.
 * - Keyboard only: Tab reaches the bar, Enter opens the editor, Enter applies; axe (WCAG 2.1 AA)
 *   finds nothing on the bar and the open editor; a narrow (touch) viewport keeps it usable.
 * - Legacy smoke: STACK's textarea input (and any non-free-text input) gets no bar.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const {env, loginAs, open, openPage, closePage, closeLeftovers, submitAllAndFinish, moodleJsReady,
    requireFixture, checkReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const WITH_EDITOR = 'sme_student26';
const WITHOUT_EDITOR = 'sme_student27';
const PROSE = 'The gradient is 2 and *the* line goes through (0,1), costs $5, 100 % sure. ';
const EXPECTED = PROSE + '`y=2x+1`';

/**
 * A fresh attempt of the free-text quiz.
 *
 * @param {import('@playwright/test').Page} page Student page.
 * @returns {Promise<void>}
 */
async function freshAttempt(page) {
    const cmid = env('SME_FREETEXT_CMID');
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
}

const answer = (page) => page.locator('textarea[data-stack-input-type="freetext"]');
const extracted = (page) => page.locator('input[name$="_ans2"]');

/**
 * Check the question; return the request's ans1 and ans2.
 *
 * @param {import('@playwright/test').Page} page Student page.
 * @returns {Promise<Object>} {ans1, ans2} as sent.
 */
async function checkQuestion(page) {
    const button = page.locator('.que [type="submit"][name$="-submit"]').first();
    await checkReady(page, button);
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()), {timeout: 60000});
    const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
    await button.click();
    const request = await requested;
    await navigated;
    await moodleJsReady(page);
    const sent = {};
    const body = request.postData() || '';
    const boundary = (request.headers()['content-type'] || '').split('boundary=')[1];
    const parts = boundary ? body.split('--' + boundary) : [];
    for (const part of parts) {
        const m = part.match(/name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/);
        if (m && /_ans1$/.test(m[1])) {
            sent.ans1 = m[2];
        } else if (m && /_ans2$/.test(m[1])) {
            sent.ans2 = m[2];
        }
    }
    if (!boundary) {
        for (const [name, value] of new URLSearchParams(body)) {
            if (/_ans1$/.test(name)) {
                sent.ans1 = value;
            } else if (/_ans2$/.test(name)) {
                sent.ans2 = value;
            }
        }
    }
    return sent;
}

test.describe('#107: formula regions in a STACK free-text answer', () => {
    test.beforeAll(() => {
        requireFixture(test, Number(process.env.SME_FREETEXT_CMID || 0), 'the free-text quiz (SME_FREETEXT_CMID)');
    });

    test.afterAll(async() => {
        await closeLeftovers();
    });

    test('insert, undo/redo, edit, check, reload and review with the editor', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, WITH_EDITOR, env('SME_USER_PASS'));
        await freshAttempt(page);

        // Positive activation: one bar, on the free-text input only.
        await expect(page.locator('.sme-ft-bar')).toHaveCount(1, {timeout: 60000});
        // Bar and panel stand before the textarea; STACK may put its own ASCII toolbar
        // (div.stack-ascii-input-toolbar) between them and the textarea, depending on timing.
        await expect(page.locator('.sme-ft-bar + .sme-ft-panel ~ textarea[data-stack-input-type="freetext"]'))
            .toHaveCount(1);
        await expect(page.locator('.sme-ft-bar')).toHaveAttribute('aria-label', /.+/);

        // Prose as typed.
        await answer(page).click();
        await page.keyboard.type(PROSE);
        expect(await answer(page).inputValue()).toBe(PROSE);

        // A formula at the cursor, typed in the formula editor, applied with Enter.
        await page.locator('.sme-ft-bar button').nth(0).click();
        await expect(page.locator('.sme-ft-panel')).toBeVisible();
        // The formula editor never locks the answer (re-audit 08.12.2026): a lock is STACK's own.
        await expect(answer(page)).toHaveJSProperty('readOnly', false);
        await page.keyboard.type('y=2x+1');
        await page.keyboard.press('Enter');
        await expect(page.locator('.sme-ft-panel')).toBeHidden();
        expect(await answer(page).inputValue()).toBe(EXPECTED);
        await expect(answer(page)).toBeFocused();

        // The textarea's own Undo and Redo include the formula.
        await page.keyboard.press('Control+z');
        expect(await answer(page).inputValue()).toBe(PROSE);
        await page.keyboard.press('Control+Shift+z');
        expect(await answer(page).inputValue()).toBe(EXPECTED);

        // Edit opens the region; Escape changes nothing.
        await answer(page).evaluate((ta, at) => ta.setSelectionRange(at, at), EXPECTED.indexOf('2x'));
        await answer(page).dispatchEvent('click');
        await expect(page.locator('.sme-ft-bar button').nth(2)).toBeEnabled();
        await page.locator('.sme-ft-bar button').nth(2).click();
        await expect(page.locator('.sme-ft-panel')).toBeVisible();
        await page.keyboard.press('End');
        await page.keyboard.type('0');
        await page.keyboard.press('Escape');
        expect(await answer(page).inputValue()).toBe(EXPECTED);

        // STACK's extractor reads the region into the hidden input.
        await expect.poll(async() => (await extracted(page).inputValue()).replace(/\s/g, ''), {timeout: 30000})
            .toBe('y=2x+1');

        // Check: exactly the text is sent, the PRT grades the extracted formula.
        const sent = await checkQuestion(page);
        expect(sent.ans1.replace(/\r\n/g, '\n')).toBe(EXPECTED);
        expect((sent.ans2 || '').replace(/\s/g, '')).toBe('y=2x+1');
        await expect(page.locator('.que .stackprtfeedback, .que .specificfeedback').first()).toContainText(/Correct answer/);
        expect(await answer(page).inputValue()).toBe(EXPECTED);
        await expect(page.locator('.sme-ft-bar')).toHaveCount(1);

        // Reload: the stored step, the bar once.
        await page.reload();
        await moodleJsReady(page);
        await expect(page.locator('.sme-ft-bar')).toHaveCount(1, {timeout: 60000});
        expect(await answer(page).inputValue()).toBe(EXPECTED);

        // Finish; the review shows the answer read-only, without the bar.
        const id = new URL(page.url()).searchParams.get('attempt');
        await open(page, `/mod/quiz/summary.php?attempt=${id}&cmid=${env('SME_FREETEXT_CMID')}`);
        await submitAllAndFinish(page);
        await expect(page.locator('.que')).toBeVisible();
        await expect(page.locator('.sme-ft-bar')).toHaveCount(0);
        await expect(page.locator('.que .grade')).toContainText(/1[.,]00 out of 1[.,]00|Mark 1[.,]00/);
        await closePage(page);
    });

    test('the same answer typed without the editor is graded the same', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, WITHOUT_EDITOR, env('SME_USER_PASS'));
        await freshAttempt(page);
        await expect(page.locator('.sme-ft-bar')).toHaveCount(1, {timeout: 60000});
        await answer(page).click();
        await page.keyboard.type(EXPECTED);
        await expect.poll(async() => (await extracted(page).inputValue()).replace(/\s/g, ''), {timeout: 30000})
            .toBe('y=2x+1');
        const sent = await checkQuestion(page);
        expect(sent.ans1.replace(/\r\n/g, '\n')).toBe(EXPECTED);
        await expect(page.locator('.que .stackprtfeedback, .que .specificfeedback').first()).toContainText(/Correct answer/);
        await closePage(page);
    });

    test('keyboard only, accessibility and a narrow touch screen', async({browser}, info) => {
        const page = await openPage(browser, {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
        await loginAs(page, WITHOUT_EDITOR, env('SME_USER_PASS'));
        await freshAttempt(page);
        await expect(page.locator('.sme-ft-bar')).toHaveCount(1, {timeout: 60000});
        await answer(page).tap();
        await page.keyboard.type('So ');
        // Shift+Tab from the textarea goes back through the bar (Edit is disabled: skipped). STACK
        // may put its own ASCII toolbar between bar and textarea, so its buttons come first.
        const first = page.locator('.sme-ft-bar button').nth(0);
        for (let i = 0; i < 12 && !(await first.evaluate((el) => el === document.activeElement)); i++) {
            await page.keyboard.press('Shift+Tab');
        }
        await expect(first).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.locator('.sme-ft-panel')).toBeVisible();
        const scan = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
            .include('.sme-ft-bar').include('.sme-ft-panel').analyze();
        await info.attach('axe-freetext', {body: JSON.stringify(scan.violations, null, 2), contentType: 'application/json'});
        expect(scan.violations.map((v) => v.id)).toEqual([]);
        // Nothing wider than the screen.
        const overflow = await page.locator('.sme-ft-panel').evaluate((el) => el.scrollWidth > el.clientWidth + 1);
        expect(overflow).toBe(false);
        await page.keyboard.type('x^2');
        await page.keyboard.press('Enter');
        await expect.poll(() => answer(page).inputValue()).toBe('So `x^2`');
        await expect(page.locator('.sme-ft-status')).toHaveText(/./);
        await closePage(page);
    });

    test('legacy smoke: no bar on STACK\'s textarea input or any other input', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, WITHOUT_EDITOR, env('SME_USER_PASS'));
        const cmid = env('SME_VISIBLE_CMID');
        await open(page, `/mod/quiz/view.php?id=${cmid}`);
        await page.getByRole('button', {name: /Attempt quiz|Re-attempt quiz|Continue your attempt|Continue the last attempt/})
            .click();
        const start = page.getByRole('button', {name: /Start attempt/});
        if (await start.count()) {
            await start.click();
        }
        await page.waitForURL(/attempt\.php/);
        await moodleJsReady(page);
        await page.locator('textarea[data-stack-input-type="textarea"]').first().waitFor({state: 'attached', timeout: 60000});
        await page.waitForTimeout(1000);
        await expect(page.locator('.sme-ft-bar')).toHaveCount(0);
        await closePage(page);
    });
});
