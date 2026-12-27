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
 * The configuration page opens only the quiz's own questions (#84).
 *
 * The request names the course module and the question bank entry independently. Changing the
 * entry in the address must not open a question of another quiz - not even for an administrator,
 * whom no capability stops: the entry has to belong to the quiz.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {env, loginAs, moodleJsReady} = require('./helpers');

/**
 * Open the configuration page as administrator.
 *
 * @param {import('@playwright/test').Page} page Playwright page.
 * @param {string} cmid Course module id.
 * @param {string} qbeid Question bank entry id.
 * @returns {Promise<?import('@playwright/test').Response>} The response.
 */
async function configure(page, cmid, qbeid) {
    await loginAs(page, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
    return page.goto(`/local/stackmatheditor/configure.php?cmid=${cmid}&qbeid=${qbeid}`);
}

test('the quiz\'s own question opens with its preview', async({page}) => {
    const response = await configure(page, env('SME_SETTINGS_CMID'), env('SME_SETTINGS_QBE1'));

    expect(response.status()).toBe(200);
    // The preview sits in a collapsed section; it is rendered, not necessarily shown.
    await expect(page.locator('.que.stack')).toHaveCount(1);
    await expect(page.locator('form[action*="configure.php"]')).toHaveCount(1);
});

test('another quiz\'s question is refused, like one that does not exist', async({page}) => {
    // SME_SETTINGS_QBE1 belongs to the settings quiz; the load quiz does not use it.
    const foreign = await configure(page, env('SME_LOAD_CMID'), env('SME_SETTINGS_QBE1'));
    const foreignText = await page.locator('.errormessage').first().innerText();

    expect(foreign.status()).not.toBe(200);
    await expect(page.locator('.que.stack')).toHaveCount(0);
    await expect(page.locator('form[action*="configure.php"]')).toHaveCount(0);

    const missing = await page.goto(
        `/local/stackmatheditor/configure.php?cmid=${env('SME_LOAD_CMID')}&qbeid=987654321`
    );
    const missingText = await page.locator('.errormessage').first().innerText();

    // Same status, same message: the page does not tell foreign from missing.
    expect(missing.status()).toBe(foreign.status());
    expect(missingText.trim()).toBe(foreignText.trim());
    expect(foreignText.trim().length).toBeGreaterThan(0);
});

test('Back returns to the page the configuration was opened from; an outside return URL does not (#96)', async({page}) => {
    // TEST-MIGRATION rows 71 - 73: the quiz view and edit pages link to the configuration with
    // themselves as the return URL; "Back" (the form's cancel) goes there. A direct call with an
    // outside URL falls back to the quiz's view page.
    const cmid = env('SME_SETTINGS_CMID');
    await loginAs(page, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
    const pages = [
        [`/mod/quiz/view.php?id=${cmid}`, new RegExp(`/mod/quiz/view\\.php\\?id=${cmid}$`)],
        [`/mod/quiz/edit.php?cmid=${cmid}`, new RegExp(`/mod/quiz/edit\\.php\\?cmid=${cmid}`)],
    ];
    for (const [from, back] of pages) {
        await page.goto(from);
        // The link this page offers (the quiz navigation's, or the configure link on the edit page).
        const link = page.locator(`a[href*="/local/stackmatheditor/configure.php?cmid=${cmid}"]`
            + ':not([href*="qbeid"])').first();
        await expect(link).toBeAttached();
        const href = await link.getAttribute('href');
        expect(new URL(href, page.url()).searchParams.get('returnurl')).toMatch(back);
        await page.goto(href);
        await expect(page.locator('form[action*="configure.php"]')).toHaveCount(1);
        await page.getByRole('button', {name: 'Back', exact: true}).click();
        await expect(page).toHaveURL(back);
    }
    await page.goto(`/local/stackmatheditor/configure.php?cmid=${cmid}&returnurl=${encodeURIComponent('https://example.org/')}`);
    await page.getByRole('button', {name: 'Back', exact: true}).click();
    await expect(page).toHaveURL(new RegExp(`/mod/quiz/view\\.php\\?id=${cmid}$`));
});

test('"Edit STACK input settings" opens the question editor and returns to the configuration (owner, 18.12.2026)', async({page}) => {
    // Moodle's question editor accepts only a return URL starting with "/"; the configuration page
    // passed its absolute address, and the link ended in "returnurl must be a local URL starting
    // with '/'". Opened from an attempt, as in the report: the page's own return URL is absolute.
    const cmid = env('SME_SETTINGS_CMID');
    const qbeid = env('SME_SETTINGS_QBE1');
    await loginAs(page, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
    const from = new URL(`/mod/quiz/view.php?id=${cmid}`, page.url()).href;
    await page.goto(`/local/stackmatheditor/configure.php?cmid=${cmid}&qbeid=${qbeid}&returnurl=${encodeURIComponent(from)}`);
    const link = page.locator('a[href*="/question/bank/editquestion/question.php"]');
    await expect(link).toHaveCount(1);
    const returnurl = new URL(await link.getAttribute('href'), page.url()).searchParams.get('returnurl');
    expect(returnurl).toMatch(new RegExp(`^/local/stackmatheditor/configure\\.php\\?cmid=${cmid}&qbeid=${qbeid}&`));
    await link.click();
    await expect(page.locator('form#mform1, form.mform').first()).toBeVisible();
    await expect(page.locator('.errormessage')).toHaveCount(0);
    await expect(page.locator('input[name="name"]')).toBeVisible();
    // Cancel returns to the configuration page it came from.
    await page.locator('input[name="cancel"], button[name="cancel"]').first().click();
    await expect(page).toHaveURL(new RegExp(`/local/stackmatheditor/configure\\.php\\?cmid=${cmid}&qbeid=${qbeid}`));
    await expect(page.locator('form[action*="configure.php"]')).toHaveCount(1);
});

test('#149 AK02: "Save changes" in the question editor also returns to the configuration, with its own return URL', async({page}) => {
    test.setTimeout(120000);
    const cmid = env('SME_SETTINGS_CMID');
    const qbeid = env('SME_SETTINGS_QBE1');
    await loginAs(page, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
    const from = new URL(`/mod/quiz/view.php?id=${cmid}`, page.url()).href;
    await page.goto(`/local/stackmatheditor/configure.php?cmid=${cmid}&qbeid=${qbeid}&returnurl=${encodeURIComponent(from)}`);
    await page.locator('a[href*="/question/bank/editquestion/question.php"]').click();
    await expect(page.locator('input[name="name"]')).toBeVisible();
    await expect(page.locator('.errormessage')).toHaveCount(0);
    // Saved unchanged: STACK validates the question, Moodle stores it and follows the return URL.
    await page.locator('input[name="submitbutton"], button[name="submitbutton"]').first().click();
    await expect(page).toHaveURL(new RegExp(`/local/stackmatheditor/configure\\.php\\?cmid=${cmid}&qbeid=${qbeid}`), {timeout: 60000});
    await expect(page.locator('form[action*="configure.php"]')).toHaveCount(1);
    // The configuration page keeps its own return URL (the quiz it was opened from).
    expect(new URL(page.url()).searchParams.get('returnurl')).toBe(from);
});

/**
 * #149 AK02 from the real entries of a configuration page: its link on a teacher's preview attempt
 * and on the quiz edit page. Cancel or save in Moodle's question editor returns to the configuration
 * of the same question, which keeps its own return URL - and "Back" there lands on the page the
 * configuration was opened from.
 *
 * @param {import('@playwright/test').Page} page Page on the entry, logged in as administrator.
 * @param {import('@playwright/test').Locator} entry The configure link of the entry.
 * @param {string} button "cancel" or "submitbutton" in the question editor.
 * @returns {Promise<{from: string, returnurl: string, after: string, back: string}>} What was seen.
 */
async function roundTrip(page, entry, button) {
    const from = page.url();
    await Promise.all([page.waitForURL(/\/local\/stackmatheditor\/configure\.php/), entry.click()]);
    const configure = new URL(page.url());
    const returnurl = configure.searchParams.get('returnurl');
    await page.locator('a[href*="/question/bank/editquestion/question.php"]').click();
    await expect(page.locator('input[name="name"]')).toBeVisible();
    await expect(page.locator('.errormessage')).toHaveCount(0);
    await page.locator(`input[name="${button}"], button[name="${button}"]`).first().click();
    await page.waitForURL(/\/local\/stackmatheditor\/configure\.php/, {timeout: 60000});
    const after = new URL(page.url());
    expect(after.searchParams.get('cmid')).toBe(configure.searchParams.get('cmid'));
    expect(after.searchParams.get('qbeid')).toBe(configure.searchParams.get('qbeid'));
    await page.locator('input[name="cancel"], button[name="cancel"]').first().click();
    await page.waitForLoadState('domcontentloaded');
    return {from, returnurl, after: after.searchParams.get('returnurl'), back: page.url()};
}

test('#149 AK02 from a teacher\'s preview attempt: cancel returns, Back lands on the same attempt', async({page}) => {
    test.setTimeout(150000);
    const cmid = env('SME_SETTINGS_CMID');
    await loginAs(page, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
    await page.goto(`/mod/quiz/view.php?id=${cmid}`);
    await page.getByRole('button', {name: /Preview quiz|Continue the last preview|Continue your preview/}).first().click();
    const start = page.getByRole('button', {name: /Start attempt/});
    if (await start.count()) {
        await start.click();
    }
    await page.waitForURL(/attempt\.php/);
    await moodleJsReady(page);
    const link = page.locator('.sme-configure-wrapper a.sme-configure-link').first();
    await expect(link).toBeVisible({timeout: 30000});
    const attempt = new URL(page.url()).searchParams.get('attempt');
    const seen = await roundTrip(page, link, 'cancel');
    // The configuration was opened with the attempt as its return URL, and kept it.
    expect(new URL(seen.returnurl, page.url()).pathname).toBe('/mod/quiz/attempt.php');
    expect(new URL(seen.returnurl, page.url()).searchParams.get('attempt')).toBe(attempt);
    expect(seen.after).toBe(seen.returnurl);
    expect(new URL(seen.back).pathname).toBe('/mod/quiz/attempt.php');
    expect(new URL(seen.back).searchParams.get('attempt')).toBe(attempt);
});

test('#149 AK02 from the quiz edit page: save returns, Back lands on the edit page', async({page}) => {
    test.setTimeout(150000);
    const cmid = env('SME_SETTINGS_CMID');
    await loginAs(page, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
    await page.goto(`/mod/quiz/edit.php?cmid=${cmid}`);
    const link = page.locator('a.sme-configure-edit-link').first();
    await expect(link).toBeVisible({timeout: 30000});
    const seen = await roundTrip(page, link, 'submitbutton');
    expect(new URL(seen.returnurl, page.url()).pathname).toBe('/mod/quiz/edit.php');
    expect(seen.after).toBe(seen.returnurl);
    expect(new URL(seen.back).pathname).toBe('/mod/quiz/edit.php');
    expect(new URL(seen.back).searchParams.get('cmid')).toBe(String(cmid));
});
