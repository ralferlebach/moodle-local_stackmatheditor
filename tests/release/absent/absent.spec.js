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
 * #101 AK07, the "not installed" column: the journey of visible-value.spec.js on a site where
 * local_stackmatheditor is not installed at all. The expectations are the same constants as with
 * the editor switched off there - typed, sent, stored and shown after reload and a question change
 * are the same text - so the three columns (on, off, absent) can be compared line by line.
 *
 * Not part of the normal suite (it needs a site without the plugin): run by absent_run.sh, which
 * uninstalls the plugin on a disposable local site, runs this, and installs it again.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const path = require('path');
const {env, loginAs, open, openPage, closeLeftovers, submitAllAndFinish} = require('../../playwright/helpers');

test.describe.configure({mode: 'serial', timeout: 180000});

const STUDENT = 'sme_student13';
const CHAIN = ['1+2*3^3', '1+2*27', '1+54', '55'];
const field = (slot) => `[name$=":${slot}_ans1"]`;
const que = (slot) => `.que:has(${field(slot)})`;
const lines = (value) => String(value).replace(/\r\n?/g, '\n');

/**
 * What the question engine stored for the latest attempt.
 *
 * @returns {Object} attempt-state.php output.
 */
function stored() {
    return JSON.parse(execFileSync('php', [path.join(__dirname, '../../playwright/attempt-state.php'), STUDENT,
        env('SME_VISIBLE_CMID')]).toString());
}

/**
 * A field's value in the request.
 *
 * @param {import('@playwright/test').Request} request Request.
 * @param {number} slot Slot.
 * @returns {?string} Value.
 */
function posted(request, slot) {
    const body = request.postData() || '';
    const boundary = ((request.headers()['content-type'] || '').match(/boundary=(.+)$/) || [])[1];
    const pairs = [];
    if (boundary) {
        for (const part of body.split('--' + boundary)) {
            const m = part.match(/name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/);
            if (m) {
                pairs.push([m[1], m[2]]);
            }
        }
    } else {
        pairs.push(...new URLSearchParams(body));
    }
    const hit = pairs.find(([name]) => new RegExp(`:${slot}_ans1$`).test(name));
    return hit ? lines(hit[1]) : null;
}

/**
 * Type into the native input of a slot.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {string} text Text (lines separated by \n).
 * @returns {Promise<void>}
 */
async function typeNative(page, slot, text) {
    const el = page.locator(`${que(slot)} ${field(slot)}`);
    await el.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    const parts = text.split('\n');
    for (let i = 0; i < parts.length; i += 1) {
        if (i > 0) {
            await page.keyboard.press('Enter');
        }
        await page.keyboard.type(parts[i]);
    }
}

/**
 * Check one question; return the request.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @returns {Promise<import('@playwright/test').Request>} Request.
 */
async function check(page, slot) {
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /\/mod\/quiz\//.test(r.url()), {timeout: 60000});
    const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
    await page.locator(`${que(slot)} [type="submit"][name$="-submit"]`).click();
    const request = await requested;
    await navigated;
    await page.locator(field(slot)).first().waitFor({state: 'attached', timeout: 60000});
    return request;
}

test.describe('#101 AK07: without local_stackmatheditor installed', () => {
    test.beforeAll(() => {
        test.skip(process.env.SME_ABSENT !== '1', 'only on a site without the plugin (absent_run.sh)');
    });

    test.afterAll(closeLeftovers);

    test('single line, equiv chain and textarea: sent, stored, reloaded and after a question change as typed',
        async({browser}, info) => {
            const page = await openPage(browser);
            const smeRequests = [];
            page.on('request', (r) => {
                if (/local_stackmatheditor|stackmatheditor/.test(r.url())) {
                    smeRequests.push(r.url());
                }
            });
            await loginAs(page, STUDENT, env('SME_USER_PASS'));
            const cmid = env('SME_VISIBLE_CMID');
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
            const attempt = new URL(page.url()).searchParams.get('attempt');
            await page.locator(field(1)).waitFor({state: 'visible', timeout: 60000});

            // Nothing of the plugin is on the page.
            await expect(page.locator('[class*="sme-"], .mq-editable-field')).toHaveCount(0);

            const result = {};
            // Single line (the visible-value cases' 2*2=4).
            await typeNative(page, 1, '2*2=4');
            let request = await check(page, 1);
            result.single = {posted: posted(request, 1), stored: stored().slots['1'].vars.ans1,
                shown: lines(await page.locator(field(1)).inputValue())};

            // The four-line equiv chain under the prescribed first line.
            await typeNative(page, 3, CHAIN.join('\n'));
            request = await check(page, 3);
            result.equiv = {posted: posted(request, 3), stored: lines(stored().slots['3'].vars.ans1),
                shown: lines(await page.locator(field(3)).inputValue())};

            // Textarea input.
            await typeNative(page, 4, '[x=1,\ny=2]');
            request = await check(page, 4);
            result.textarea = {posted: posted(request, 4), stored: lines(stored().slots['4'].vars.ans1),
                shown: lines(await page.locator(field(4)).inputValue())};

            // Question change: away and back.
            await open(page, `/mod/quiz/summary.php?attempt=${attempt}&cmid=${cmid}`);
            await open(page, `/mod/quiz/attempt.php?attempt=${attempt}&cmid=${cmid}`);
            await page.locator(field(1)).waitFor({state: 'visible', timeout: 60000});
            result.revisit = {
                single: lines(await page.locator(field(1)).inputValue()),
                equiv: lines(await page.locator(field(3)).inputValue()),
                textarea: lines(await page.locator(field(4)).inputValue()),
            };
            result.smeRequests = smeRequests;
            await info.attach('absent-journey', {body: JSON.stringify(result, null, 2), contentType: 'application/json'});
            // The record, also in the run's log: the evidence of the "not installed" column.
            // eslint-disable-next-line no-console
            console.log('ABSENT-JOURNEY ' + JSON.stringify(result));

            expect(result.single).toEqual({posted: '2*2=4', stored: '2*2=4', shown: '2*2=4'});
            expect(result.equiv).toEqual({posted: CHAIN.join('\n'), stored: CHAIN.join('\n'), shown: CHAIN.join('\n')});
            expect(result.textarea).toEqual({posted: '[x=1,\ny=2]', stored: '[x=1,\ny=2]', shown: '[x=1,\ny=2]'});
            expect(result.revisit).toEqual({single: '2*2=4', equiv: CHAIN.join('\n'), textarea: '[x=1,\ny=2]'});
            expect(smeRequests).toEqual([]);
            await expect(page.locator('[class*="sme-"], .mq-editable-field')).toHaveCount(0);
        });
});
