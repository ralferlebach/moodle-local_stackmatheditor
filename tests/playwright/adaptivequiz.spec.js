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
 * #111 AK03/D02: mod_adaptivequiz with the real module installed (seed_adaptivequiz.php).
 *
 * - A teacher finds the configure link in the adaptive quiz's own navigation; it names this
 *   course module and opens the activity-level configuration (an adaptive quiz has no slots).
 * - A student cannot open that configuration (capability) and sees no configure link.
 * - In the student's attempt (attempt.php, which Moodle reports as mod-adaptivequiz-view) the
 *   STACK input gets the editor, configured from this adaptive quiz's own course module: the
 *   activity setting the teacher stored is the one the runtime carries - not the setting of
 *   another activity, not the question id taken for a course module.
 *
 * Where mod_adaptivequiz is not installed (Moodle 5.x rows) the seed prints no SME_ADAPTIVE_CMID
 * and the without-module case runs instead; SME_REQUIRE_ADAPTIVEQUIZ=1 (the 4.5 rows) makes a
 * missing adaptive quiz a failure.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {env, loginAs, open, openPage, closePage, closeLeftovers, moodleJsReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 180000});

// The navigation node's language string (lang/en: configure_quiz_nav).
const NAV_TEXT = 'Set up STACK MathQuill Editor';
const STUDENT = 'sme_adaptive_student';
// A value no other activity of the seed stores, so the runtime shows whose setting it carries.
const MARKER_DIMENSION = '13';

const CMID = process.env.SME_ADAPTIVE_CMID || '';
if (!CMID && process.env.SME_REQUIRE_ADAPTIVEQUIZ === '1') {
    throw new Error('SME_REQUIRE_ADAPTIVEQUIZ=1, but the seed has no adaptive quiz (SME_ADAPTIVE_CMID)');
}

/**
 * The adaptive quiz's course module.
 *
 * @returns {string} Course module id.
 */
function adaptiveCmid() {
    return CMID;
}

// Without the module (the Moodle 5.x rows): the other side of the support boundary, executed
// rather than skipped - no adaptive quiz page exists, and the quiz configuration still works.
// Only the side that applies to this site is defined: neither side ever skips (run-summary.js
// counts a skip as a gap).
if (!CMID) {
    test.describe('#111: a site without mod_adaptivequiz', () => {
        test('no adaptive quiz page; the quiz configuration is unaffected', async({browser}) => {
            const page = await openPage(browser);
            await loginAs(page, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
            const missing = await page.goto(`${env('SME_BASE_URL')}/mod/adaptivequiz/view.php?id=1`);
            expect(missing.status()).toBe(404);
            await open(page, `/local/stackmatheditor/configure.php?cmid=${env('SME_SETTINGS_CMID')}`);
            await expect(page.getByRole('heading', {name: /default settings for quiz/})).toBeVisible();
            await closePage(page);
        });
    });
} else {
    test.describe('#111: mod_adaptivequiz with the module installed', () => {
        test.afterAll(async() => {
            await closeLeftovers();
        });

        test('teacher: the configure link of the adaptive quiz names its course module and opens it', async({browser}) => {
            const cmid = adaptiveCmid();
            const page = await openPage(browser);
            await loginAs(page, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
            await open(page, `/mod/adaptivequiz/view.php?id=${cmid}`);
            await moodleJsReady(page);

            // Moodle 4.x puts module settings into the secondary navigation, overflow items into
            // "More"; the link is in the DOM either way.
            const link = page.locator(`a[href*="/local/stackmatheditor/configure.php"]`).first();
            await expect(link).toHaveCount(1, {timeout: 30000});
            const href = new URL(await link.getAttribute('href'), page.url());
            expect(href.searchParams.get('cmid')).toBe(String(cmid));
            // No question in the URL: an adaptive quiz is configured as a whole.
            expect(href.searchParams.get('qbeid') || '0').toBe('0');
            expect((await link.textContent()).trim()).toBe(NAV_TEXT);

            await open(page, href.pathname + href.search);
            // The activity-level form of an adaptive quiz, for this one.
            await expect(page.getByRole('heading', {name: /default settings for adaptive quiz: SME AdaptiveQuiz/})).toBeVisible();
            const input = page.locator('#id_sme_maxdimension');
            await expect(input).toBeVisible();
            // The size field only means something with a structured group (it is disabled
            // without one): the matrix group is added to whatever the quiz has selected.
            const groups = page.locator('select[name="groups[]"]');
            const selected = await groups.evaluate((el) => Array.from(el.selectedOptions).map((o) => o.value));
            await groups.selectOption(Array.from(new Set([...selected, 'matrix_operators'])));
            await expect(input).toBeEnabled();
            await input.fill(MARKER_DIMENSION);
            await page.getByRole('button', {name: /Save configuration/}).click();
            await page.waitForLoadState('domcontentloaded');
            await open(page, `/local/stackmatheditor/configure.php?cmid=${cmid}`);
            await expect(input).toHaveValue(MARKER_DIMENSION);
            await closePage(page);
        });

        test('student: no configuration access, no configure link', async({browser}) => {
            const cmid = adaptiveCmid();
            const page = await openPage(browser);
            await loginAs(page, STUDENT, env('SME_USER_PASS'));
            const response = await page.goto(`${env('SME_BASE_URL')}/local/stackmatheditor/configure.php?cmid=${cmid}`);
            // Moodle answers a missing capability with its error page, not with the form.
            await expect(page.locator('#id_sme_maxdimension')).toHaveCount(0);
            expect(response.status() === 200 || response.status() === 403 || response.status() === 404).toBe(true);
            await expect(page.locator('body')).toContainText(/permission|required_capability|not allowed|Sorry/i);

            await open(page, `/mod/adaptivequiz/view.php?id=${cmid}`);
            await moodleJsReady(page);
            await expect(page.locator(`a[href*="/local/stackmatheditor/configure.php"]`)).toHaveCount(0);
            await closePage(page);
        });

        test('student attempt: the editor runs with this adaptive quiz\'s own configuration', async({browser}) => {
            const cmid = adaptiveCmid();
            const page = await openPage(browser);
            await loginAs(page, STUDENT, env('SME_USER_PASS'));
            await open(page, `/mod/adaptivequiz/view.php?id=${cmid}`);
            await moodleJsReady(page);
            const start = page.getByRole('button', {name: /Start attempt|Attempt|Continue/}).first();
            if (await start.count()) {
                await Promise.all([page.waitForURL(/\/mod\/adaptivequiz\/attempt\.php/, {timeout: 60000}), start.click()]);
            } else {
                await open(page, `/mod/adaptivequiz/attempt.php?cmid=${cmid}`);
            }
            await moodleJsReady(page);
            const question = page.locator('.que.stack').first();
            await question.waitFor({timeout: 60000});

            // The editor is there: the STACK input is replaced by a MathQuill field.
            await expect(question.locator('.mq-editable-field').first()).toBeVisible({timeout: 30000});
            // The page's runtime carries the activity setting of THIS course module.
            const runtime = await page.evaluate(() => {
                const el = document.getElementById('sme-runtime');
                return el ? JSON.parse(el.textContent) : null;
            });
            expect(runtime).not.toBeNull();
            expect(String(runtime.instanceDefaults._maxStructuredDimension)).toBe(MARKER_DIMENSION);
            // An adaptive quiz has no slot configuration; nothing of another activity is mixed in.
            expect(Object.keys(runtime.slotConfigs || {})).toEqual([]);
            // And a student's attempt shows no configure link.
            await expect(page.locator('a.sme-configure-link, a.sme-configure-edit-link')).toHaveCount(0);

            // #126: the index rules belong to this attempt's question usage - the usage in the
            // field names. Its question has no consolidatesubscripts: known and "off", no hint.
            const fieldName = await question.locator('input[name*=":"][name$="_ans1"]').first().getAttribute('name');
            expect(String(runtime.subscriptsUsage)).toBe(/^q(\d+):/.exec(fieldName)[1]);
            const container = question.locator('.sme-mq-container').first();
            await expect(container).not.toHaveAttribute('data-sme-subscripts', /./);
            // The question fragment swapped in again: the editor asks the adaptive attempt's
            // usage (#126 AK10, its owner may) and learns "off" - not "unknown".
            const asked = page.waitForRequest((r) => /local_stackmatheditor_get_subscripts/.test(r.url() + (r.postData() || '')),
                {timeout: 30000});
            await page.evaluate(async() => {
                const html = await (await fetch(window.location.href, {credentials: 'same-origin'})).text();
                const doc = new DOMParser().parseFromString(html, 'text/html');
                document.querySelector('.que.stack').replaceWith(document.importNode(doc.querySelector('.que.stack'), true));
            });
            const request = await asked;
            const response = await request.response();
            expect(response.status()).toBe(200);
            const body = await response.json();
            expect(body[0].error).toBe(false);
            expect(body[0].data).toEqual([{slot: expect.any(Number), inputs: [{name: 'ans1', consolidate: false, insertstars: 2}]}]);
            await expect(page.locator('.que.stack .mq-editable-field').first()).toBeVisible({timeout: 30000});
            await page.waitForTimeout(500);
            await expect(page.locator('.que.stack .sme-mq-container').first()).not.toHaveAttribute('data-sme-subscripts', /./);
            await closePage(page);
        });
    });
}
