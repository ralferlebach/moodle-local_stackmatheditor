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
 * #115 D02: the configure links the plugin adds, clicked in a real quiz.
 *
 * - Quiz edit page: next to each STACK question an icon link; its accessible name is the
 *   language string (aria-label, the icon is hidden), it points to the configuration of exactly
 *   that question in this quiz, and a click opens that page.
 * - Quiz preview by a teacher: a text link per STACK slot; the text is the language string as
 *   text, the only element inside is the hidden icon, and a click opens the question's
 *   configuration.
 * - A student's attempt shows no configure link at all.
 *
 * Direct calls with foreign ids are configure-access.spec.js, the capability matrix
 * permissions.spec.js and tests/unit; this file is the click on the link the page offers.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {env, loginAs, open, openPage, closePage, closeLeftovers, moodleJsReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 180000});

const LINK_TEXT = 'Configure editor';
const STUDENT = 'sme_student29';

/**
 * The query parameters of a link.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {import('@playwright/test').Locator} link Link.
 * @returns {Promise<URLSearchParams>} Parameters.
 */
async function params(page, link) {
    return new URL(await link.getAttribute('href'), page.url()).searchParams;
}

test.describe('#115: configure links, as a teacher and a student meet them', () => {
    test.afterAll(async() => {
        await closeLeftovers();
    });

    test('quiz edit page: icon link per STACK question, named by the language string, opens that question', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
        const cmid = env('SME_SETTINGS_CMID');
        await open(page, `/mod/quiz/edit.php?cmid=${cmid}`);
        await moodleJsReady(page);

        const links = page.locator('a.sme-configure-edit-link');
        await links.first().waitFor({state: 'attached', timeout: 30000});
        // PW-1 (b): in CI the first link was attached but hidden. On failure the box and the
        // computed display/visibility/size of the link and its ancestors are attached to the report.
        try {
            await expect(links.first()).toBeVisible({timeout: 30000});
        } catch (e) {
            const chain = await links.first().evaluate((a) => {
                const out = [];
                for (let el = a; el && el !== document.body; el = el.parentElement) {
                    const cs = getComputedStyle(el);
                    const r = el.getBoundingClientRect();
                    out.push({tag: el.tagName, id: el.id, cls: String(el.className), display: cs.display,
                        visibility: cs.visibility, opacity: cs.opacity, width: r.width, height: r.height,
                        fontFamily: cs.fontFamily});
                }
                return out;
            });
            await test.info().attach('pw1-hidden-link-chain.json', {body: JSON.stringify(chain, null, 1),
                contentType: 'application/json'});
            throw e;
        }
        const count = await links.count();
        // One link per STACK question of the quiz, in that question's own row (PW-1: a substring
        // match put the link of question 2 into the row of question 1 on a site with cmid 2).
        expect(count).toBe(await page.locator('li.activity.qtype_stack').count());
        for (let i = 0; i < count; i++) {
            const link = links.nth(i);
            await expect(link).toBeVisible();
            await expect(link).toHaveAttribute('aria-label', LINK_TEXT);
            // Only the hidden icon inside: the name is the attribute, not markup.
            expect(await link.evaluate((a) => Array.from(a.children).map((c) => c.tagName + ':'
                + c.getAttribute('aria-hidden')))).toEqual(['I:true']);
            const p = await params(page, link);
            expect(p.get('cmid')).toBe(String(cmid));
            expect(Number(p.get('qbeid'))).toBeGreaterThan(0);
            // The row the link is in edits exactly the question the link configures.
            const rowquestion = await link.evaluate((a) => {
                const row = a.closest('li.activity');
                const edit = row && Array.from(row.querySelectorAll('a[href]')).find((e) =>
                    /\/question\/bank\/editquestion\/question\.php$/.test(new URL(e.href).pathname));
                return edit ? new URL(edit.href).searchParams.get('id') : null;
            });
            expect(rowquestion, `link ${i + 1} sits in the row of its own question`).toBe(p.get('questionid'));
        }
        // Found by its accessible name, as assistive technology finds it.
        await expect(page.getByRole('link', {name: LINK_TEXT, exact: true}).first()).toBeVisible();

        // Operated with the keyboard: focus, Enter, and the configuration of that question opens.
        const first = links.first();
        const target = await params(page, first);
        await first.focus();
        await expect(first).toBeFocused();
        await Promise.all([page.waitForURL(/\/local\/stackmatheditor\/configure\.php/), page.keyboard.press('Enter')]);
        const here = new URL(page.url()).searchParams;
        expect(here.get('cmid')).toBe(target.get('cmid'));
        expect(here.get('qbeid')).toBe(target.get('qbeid'));
        expect(here.get('questionid')).toBe(target.get('questionid'));
        await expect(page.locator('#id_sme_maxdimension, form[action*="configure.php"]').first()).toBeVisible();
        await closePage(page);
    });

    test('teacher preview: text link per STACK slot, text as text, opens the slot\'s question', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
        const cmid = env('SME_SETTINGS_CMID');
        await open(page, `/mod/quiz/view.php?id=${cmid}`);
        await page.getByRole('button', {name: /Preview quiz|Continue the last preview|Continue your preview/}).first().click();
        const start = page.getByRole('button', {name: /Start attempt/});
        if (await start.count()) {
            await start.click();
        }
        await page.waitForURL(/attempt\.php/);
        await moodleJsReady(page);

        const links = page.locator('.sme-configure-wrapper a.sme-configure-link');
        await expect(links.first()).toBeVisible({timeout: 30000});
        const count = await links.count();
        // One per STACK slot on the page, not more.
        expect(count).toBe(await page.locator('.que.stack').count());
        for (let i = 0; i < count; i++) {
            const link = links.nth(i);
            expect((await link.textContent()).trim()).toBe(LINK_TEXT);
            expect(await link.evaluate((a) => a.children.length)).toBe(1);
            await expect(link.locator('i')).toHaveAttribute('aria-hidden', 'true');
            const p = await params(page, link);
            expect(p.get('cmid')).toBe(String(cmid));
            expect(Number(p.get('qbeid'))).toBeGreaterThan(0);
        }
        await expect(page.getByRole('link', {name: LINK_TEXT, exact: true}).first()).toBeVisible();

        const first = links.first();
        const target = await params(page, first);
        await Promise.all([page.waitForURL(/\/local\/stackmatheditor\/configure\.php/), first.click()]);
        expect(new URL(page.url()).searchParams.get('qbeid')).toBe(target.get('qbeid'));
        await closePage(page);
    });

    test('a student\'s attempt shows no configure link', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await open(page, `/mod/quiz/view.php?id=${env('SME_SETTINGS_CMID')}`);
        await page.getByRole('button',
            {name: /Attempt quiz|Re-attempt quiz|Continue your attempt|Continue the last attempt/}).click();
        const start = page.getByRole('button', {name: /Start attempt/});
        if (await start.count()) {
            await start.click();
        }
        await page.waitForURL(/attempt\.php/);
        await moodleJsReady(page);
        await page.locator('.que.stack').first().waitFor({timeout: 60000});
        await expect(page.locator('a[href*="/local/stackmatheditor/configure.php"]')).toHaveCount(0);
        await expect(page.locator('.sme-configure-wrapper, .sme-configure-edit-link')).toHaveCount(0);
        await closePage(page);
    });
});
