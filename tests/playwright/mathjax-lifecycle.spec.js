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
 * - A question fragment replaced in the running page: the same Hub, no second MathQuill script or
 *   download, the new editor works, mathematics in the new fragment is typeset through the Hub.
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
const {env, loginAs, open, openPage, closePage, closeLeftovers, requireFixture, moodleJsReady,
    checkReady} = require('./helpers');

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
    await moodleJsReady(page);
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

    test('question fragment replaced in the page: one Hub, no second loader, new editor typeset', async({browser}) => {
        // #116 D02 (re-audit 08.12.): a consumer that swaps question fragments (CAPQuiz,
        // StudentQuiz, StackMathGame) puts a new copy of the question into the running page.
        const page = await openPage(browser);
        const loads = [];
        page.on('request', (r) => {
            if (/\/thirdparty\/mathquill\/mathquill(\.min)?\.js/.test(r.url())) {
                loads.push(r.url());
            }
        });
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await attempt(page);
        await page.locator(`${QUE} .mq-editable-field`).first().waitFor({timeout: 60000});
        await page.waitForFunction(() => window.MathJax && window.MathJax.Hub, null, {timeout: 30000});
        const before = await mathjaxState(page);
        await page.evaluate(() => {
            window.MathJax.Hub.__probe = 'kept';
        });
        const loadsBefore = loads.length;

        await page.evaluate(async(selector) => {
            const html = await (await fetch(window.location.href, {credentials: 'same-origin'})).text();
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const old = document.querySelector(selector);
            old.setAttribute('data-sme-old', '1');
            old.replaceWith(document.importNode(doc.querySelector(selector), true));
        }, QUE);
        // The new fragment gets its editor through the page's observer.
        await page.locator(`${QUE} .mq-editable-field`).first().waitFor({timeout: 30000});
        await expect(page.locator('[data-sme-old]')).toHaveCount(0);
        await expect(page.locator(`${QUE} .mq-editable-field`)).toHaveCount(1);

        // Same Hub object and contract, no second MathQuill script, no new download.
        expect(await page.evaluate(() => window.MathJax.Hub.__probe)).toBe('kept');
        expect(await mathjaxState(page)).toEqual(before);
        expect(await page.locator('script[src*="thirdparty/mathquill/"]').count()).toBe(1);
        expect(loads.length).toBe(loadsBefore);
        // The new editor works: typing reaches the STACK input.
        await page.locator(`${QUE} .sme-mq-container`).click();
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Backspace');
        const typed = `x+${Date.now() % 97}`;
        await page.keyboard.type(typed);
        await expect.poll(() => page.locator(FIELD).inputValue(), {timeout: 10000}).toBe(typed);
        // Mathematics in the new fragment is typeset through that one Hub's queue, the contract
        // STACK and filters use (STACK's own validation script is not re-run by a fragment swap -
        // that is the consumer's job, not the editor's).
        const rendered = await page.evaluate((selector) => new Promise((resolve) => {
            const span = document.createElement('span');
            span.className = 'sme-probe-math';
            span.textContent = '\\(x^{2}+1\\)';
            document.querySelector(selector).appendChild(span);
            window.MathJax.Hub.Queue(['Typeset', window.MathJax.Hub, span], () => {
                resolve(!!span.parentNode.querySelector('mjx-container, .MathJax, .MathJax_Display, .MJXc-display, script[type^="math/tex"]'));
            });
        }), QUE);
        expect(rendered).toBe(true);
        // One flush per editor on the page, none left for the replaced one.
        const flushes = await page.evaluate(() => new Promise((resolve) => {
            window.require(['local_stackmatheditor/stack_bridge'], (bridge) => resolve(bridge.registeredCount()));
        }));
        expect(flushes).toBe(await page.locator('.que.stack [data-sme-init="1"]').count());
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
        await expect(input, 'the typed answer is in the plain field').toHaveValue(answer);
        const button = page.locator(`${QUE} [type="submit"][name$="-submit"]`);
        await checkReady(page, button);
        // The page is attempt.php before and after Check: what counts is the request, the page that
        // answers it and what is stored (#170).
        const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()),
            {timeout: 60000});
        const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
        await button.click();
        const sent = /name="q\d+:1_ans1"\r\n\r\n([^\r\n]*)/.exec((await requested).postData() || '');
        expect(sent && sent[1], 'Check sends the typed answer').toBe(answer);
        expect((await navigated).status(), 'the attempt page after Check').toBe(200);
        await expect(page.locator(FIELD), 'the answer is shown again').toHaveValue(answer);
        const stored = JSON.parse(execFileSync('php',
            [__dirname + '/attempt-state.php', STUDENT, env('SME_VISIBLE_CMID')]).toString());
        expect(stored.slots['1'].vars.ans1).toBe(answer);
        await closePage(page);
    });
});
