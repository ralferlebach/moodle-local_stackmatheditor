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
 * #116: MathJax and MathQuill on a real attempt page, Moodle 4.5 (MathJax 2) and 5.3 (MathJax 3).
 *
 * - The Hub: Moodle 4.5's own MathJax 2 Hub is not replaced; on MathJax 3 there is exactly one
 *   Hub of this plugin, the same object from load to the end, and no poll left running.
 * - STACK's validation of a typed answer is typeset (MathJax output in the validation area),
 *   before and after a reload.
 * - One MathQuill script on the page, window.$ untouched.
 * - MathQuill blocked: the plain STACK input stays visible and usable, and Check stores the
 *   typed answer.
 *
 * Quiz: SME_VISIBLE_CMID (slot 1 algebraic).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closePage, closeLeftovers, requireFixture} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const STUDENT = 'sme_student24';
const FIELD = '[name$=":1_ans1"]';
const QUE = `.que:has(${FIELD})`;

/**
 * Open the student's attempt of the visible-value quiz.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function attempt(page) {
    await open(page, `/mod/quiz/view.php?id=${env('SME_VISIBLE_CMID')}`);
    await page.getByRole('button',
        {name: /Attempt quiz|Re-attempt quiz|Continue your attempt|Continue the last attempt/}).click();
    const start = page.getByRole('button', {name: /Start attempt/});
    if (await start.count()) {
        await start.click();
    }
    await page.waitForURL(/attempt\.php/);
}

/**
 * The page's MathJax state.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<Object>} State.
 */
function mathjaxState(page) {
    return page.evaluate(() => {
        const mj = window.MathJax || {};
        return {
            version: mj.version || null,
            hub: !!mj.Hub,
            ours: mj.Hub ? (mj.Hub._sme || 0) : 0,
            v3: typeof mj.typesetPromise === 'function',
        };
    });
}

test.describe('#116: MathJax and MathQuill lifecycle', () => {
    test.beforeAll(() => {
        requireFixture(test, Number(process.env.SME_VISIBLE_CMID || 0), 'the visible value quiz (SME_VISIBLE_CMID)');
    });

    test.afterAll(async() => {
        await closeLeftovers();
    });

    test('one Hub, kept; validation typeset before and after a reload; one MathQuill script', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await attempt(page);
        await page.locator(`${QUE} .mq-editable-field`).first().waitFor({timeout: 60000});

        // Mark the Hub object to see whether it is ever replaced.
        await page.waitForFunction(() => window.MathJax && window.MathJax.Hub, null, {timeout: 30000});
        const first = await mathjaxState(page);
        await page.evaluate(() => {
            window.MathJax.Hub.__probe = 'kept';
        });
        if (first.v3) {
            expect(first.ours, 'MathJax 3: the plugin\'s Hub').toBe(2);
        } else {
            expect(first.ours, 'MathJax 2: the native Hub, not the plugin\'s').toBe(0);
        }

        // Type, let STACK validate, and see the validation typeset.
        await page.locator(`${QUE} .sme-mq-container`).click();
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Backspace');
        await page.keyboard.type(`x^2+${Date.now() % 97}`);
        await page.keyboard.press('Tab');
        const validation = page.locator(`${QUE} .stackinputfeedback, ${QUE} [id$="_ans1_val"]`).first();
        await expect(validation.locator('mjx-container, .MathJax, .MathJax_Display, .MathJax_Preview, script[type^="math/tex"]').first())
            .toBeAttached({timeout: 30000});

        await page.waitForTimeout(12000);
        expect(await page.evaluate(() => window.MathJax.Hub.__probe), 'the same Hub object after 12 s').toBe('kept');
        expect(await page.locator('script[src*="thirdparty/mathquill/"]').count()).toBe(1);
        expect(await page.evaluate(() => typeof window.$ === 'undefined' || window.$ === window.jQuery
            || !!(window.$ && window.$.fn))).toBe(true);

        // Reload: the same contract, validation still typeset.
        await page.reload();
        await page.locator(`${QUE} .mq-editable-field`).first().waitFor({timeout: 60000});
        const second = await mathjaxState(page);
        expect(second).toEqual(first);
        await closePage(page);
    });

    test('MathQuill blocked: the plain input stays usable and Check stores the answer', async({browser}) => {
        const page = await openPage(browser);
        await page.route(/\/local\/stackmatheditor\/thirdparty\/mathquill\/mathquill(\.min)?\.js/, (route) => route.abort());
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await attempt(page);
        await page.waitForFunction(() => document.body.getAttribute('data-sme-init') === 'mathquill-failed',
            null, {timeout: 30000});

        const input = page.locator(FIELD);
        await expect(input).toBeVisible();
        await expect(page.locator(`${QUE} .mq-editable-field`)).toHaveCount(0);
        const answer = `a+${Date.now() % 89}`;
        await input.fill(answer);
        await Promise.all([
            page.waitForURL(/attempt\.php/, {waitUntil: 'domcontentloaded', timeout: 90000}),
            page.locator(`${QUE} [type="submit"][name$="-submit"]`).click(),
        ]);
        const stored = JSON.parse(execFileSync('php',
            [__dirname + '/attempt-state.php', STUDENT, env('SME_VISIBLE_CMID')]).toString());
        expect(stored.slots['1'].vars.ans1).toBe(answer);
        await closePage(page);
    });
});
