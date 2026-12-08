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
 * #111: the question preview reads the configuration of the quiz it belongs to - or none.
 *
 * The question is question 1 of the dimension quiz (seed.php): that quiz allows matrices up to 15
 * for the question; the site allows 5. The preview is opened three ways and the runtime data the
 * page received is read back:
 *
 * - with the dimension quiz as course module: the quiz's configuration (15);
 * - with another quiz as course module, one that does not use the question: the site defaults;
 * - from the course, without a course module: the site defaults.
 *
 * In each case the editor is there and works; nothing of the other quiz reaches the page.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {env, loginAs, open, openPage, closeLeftovers, requireFixture} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 180000});

/**
 * Open a preview and return what the editor received.
 *
 * @param {import('@playwright/test').Page} page Admin page.
 * @param {string} query Query string after id=.
 * @returns {Promise<Object>} {runtime, toolbars, matrixButtons}.
 */
async function preview(page, query) {
    await open(page, `/question/bank/previewquestion/preview.php?id=${env('SME_DIMENSION_Q1_ID')}${query}`);
    await page.locator('.mq-editable-field').first().waitFor({timeout: 60000});
    return page.evaluate(() => ({
        runtime: JSON.parse(document.getElementById('sme-runtime').textContent),
        matrixButtons: document.querySelectorAll('.sme-tb-btn[data-command="matrix"]').length,
    }));
}

test.describe('#111: question preview context', () => {
    /** @type {import('@playwright/test').Page} */
    let page;

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_DIMENSION_Q1_ID || 0), 'the dimension quiz question (SME_DIMENSION_Q1_ID)');
        page = await openPage(browser);
        await loginAs(page, env('SME_ADMIN_USER'), env('SME_ADMIN_PASS'));
    });

    test.afterAll(async() => {
        await closeLeftovers();
    });

    test('from its own quiz: the quiz\'s configuration', async() => {
        const {runtime, matrixButtons} = await preview(page, `&cmid=${env('SME_DIMENSION_CMID')}`);
        expect(runtime.slotMaxDimension['1']).toBe(15);
        expect(runtime.slotConfigs['1']._maxStructuredDimension).toBe(15);
        expect(matrixButtons).toBeGreaterThan(0);
    });

    test('with another quiz as course module: the site defaults, nothing of that quiz', async() => {
        const {runtime, matrixButtons} = await preview(page, `&cmid=${env('SME_VISIBLE_CMID')}`);
        expect(runtime.slotMaxDimension['1']).toBe(runtime.maxDimension);
        expect(runtime.slotMaxDimension['1']).not.toBe(15);
        expect(runtime.slotConfigs['1']._maxStructuredDimension).toBeUndefined();
        // The editor is there all the same, with the site's toolbar.
        expect(matrixButtons).toBeGreaterThan(0);
    });

    test('from the course, without a course module: the site defaults', async() => {
        const {runtime, matrixButtons} = await preview(page, `&courseid=${env('SME_COURSE_ID')}`);
        expect(runtime.slotMaxDimension['1']).toBe(runtime.maxDimension);
        expect(runtime.slotMaxDimension['1']).not.toBe(15);
        expect(runtime.slotConfigs['1']._maxStructuredDimension).toBeUndefined();
        // The editor is there all the same, with the site's toolbar.
        expect(matrixButtons).toBeGreaterThan(0);
    });
});
