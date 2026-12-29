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
 * - The overview, a refused attempt and the web service say nothing about an attempt the module would
 *   not show this user now (#182).
 *
 * Where mod_adaptivequiz is not installed (Moodle 5.x rows) the seed prints no SME_ADAPTIVE_CMID
 * and the without-module case runs instead; SME_REQUIRE_ADAPTIVEQUIZ=1 (the 4.5 rows) makes a
 * missing adaptive quiz a failure.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const path = require('path');
const {execFileSync} = require('child_process');
const {test, expect} = require('@playwright/test');
const {env, loginAs, open, openPage, closePage, closeLeftovers, moodleJsReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 180000});

// The navigation node's language string (lang/en: configure_quiz_nav).
const NAV_TEXT = 'Set up STACK MathQuill Editor';
const STUDENT = 'sme_adaptive_student';
// #126: the change of question (its own account: the first student's attempt stays at question 1).
const SWITCH_STUDENT = 'sme_adaptive_switch';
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

        test('#126: the adaptive quiz moves on to a question with the opposite index rule - the editor follows it',
            async({browser}) => {
                // The pool (seed_adaptivequiz.php): the first question without consolidatesubscripts
                // at the starting level, a second one with it above the start. A correct answer
                // raises the level and the adaptive quiz draws the second question: the page is
                // built anew for slot 2 of the same question usage. The editor has to take that
                // question's rule (index, with its hint) and nothing of the first question's state.
                const cmid = adaptiveCmid();
                const page = await openPage(browser);
                await loginAs(page, SWITCH_STUDENT, env('SME_USER_PASS'));
                const attemptUrl = `${env('SME_BASE_URL')}/mod/adaptivequiz/attempt.php?cmid=${cmid}`;
                // Into the attempt the way a student goes: the activity's own link where the view page
                // offers one (4.5); mod_adaptivequiz 2.6 (5.3) may show its item-bank notice instead
                // of the link, and the attempt page is opened directly, as the case above does.
                const enter = async() => {
                    await open(page, `/mod/adaptivequiz/view.php?id=${cmid}`);
                    await moodleJsReady(page);
                    const link = page.locator('a[href*="/mod/adaptivequiz/attempt.php"]').first();
                    if (await link.count()) {
                        await Promise.all([page.waitForURL(/\/mod\/adaptivequiz\/attempt\.php/, {timeout: 60000}), link.click()]);
                    } else {
                        await open(page, `/mod/adaptivequiz/attempt.php?cmid=${cmid}`);
                    }
                    await moodleJsReady(page);
                };
                await enter();
                const runtime = () => page.evaluate(() => JSON.parse(document.getElementById('sme-runtime').textContent));
                // The account's attempt starts at the first question; the adaptive quiz does not draw
                // a question a student has had before, so the case runs once per seeded site.
                const first = page.locator('.que.stack').first();
                await expect(first.locator('.mq-editable-field').first()).toBeVisible({timeout: 30000});
                const name1 = await first.locator('input[name$="_ans1"]').first().getAttribute('name');
                const [, usage, slot1] = /^q(\d+):(\d+)_ans1$/.exec(name1);
                expect(slot1, 'the attempt starts at its first question (a freshly seeded site)').toBe('1');
                expect(String((await runtime()).subscriptsUsage)).toBe(usage);
                expect((await runtime()).slotSubscripts[slot1]).toBeUndefined();
                await expect(first.locator('.sme-mq-container').first()).not.toHaveAttribute('data-sme-subscripts', /./);
                await expect(first.locator('.sme-subscripts-hint')).toHaveCount(0);
                // The first question's answer, typed (its text shows it): a*b.
                await first.locator('.mq-editable-field').first().click();
                await page.keyboard.type('a*b');
                await expect.poll(() => first.locator('input[name$="_ans1"]').first().inputValue(), {timeout: 5000})
                    .toMatch(/^a\*\s?b$/);
                await Promise.all([page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000}),
                    page.locator('[type="submit"][name="submitanswer"]').click()]);
                await moodleJsReady(page);

                // The second question: same usage, the next slot, a page of its own.
                const second = page.locator('.que.stack').first();
                await expect(second.locator('.mq-editable-field').first()).toBeVisible({timeout: 30000});
                const name2 = await second.locator('input[name$="_ans1"]').first().getAttribute('name');
                const [, usage2, slot2] = /^q(\d+):(\d+)_ans1$/.exec(name2);
                expect(usage2).toBe(usage);
                expect(Number(slot2)).toBe(Number(slot1) + 1);
                const rt = await runtime();
                expect(String(rt.subscriptsUsage)).toBe(usage);
                expect(rt.slotSubscripts[slot2]).toEqual({ans1: {c: 1, s: 1}});
                expect(rt.slotSubscripts[slot1]).toBeUndefined();
                await expect(second.locator('.sme-mq-container').first()).toHaveAttribute('data-sme-subscripts', 'index');
                await expect(second.locator('.sme-subscripts-hint')).toHaveText(/x_1 and x1/);
                // Nothing of the first question: an empty field and an empty editor.
                expect(await second.locator('input[name$="_ans1"]').first().inputValue()).toBe('');
                // The rule acts: a number typed right after a variable becomes its index.
                await second.locator('.mq-editable-field').first().click();
                await page.keyboard.type('x1+y12');
                await expect.poll(() => second.locator('input[name$="_ans1"]').first().inputValue(), {timeout: 5000})
                    .toBe('x_1+y_12');
                // The fragment of the second question swapped in again: the service answers for
                // this slot alone, with both of its STACK options (atomic, #126 AK10).
                const asked = page.waitForRequest((r) => /local_stackmatheditor_get_subscripts/.test(r.url() + (r.postData() || '')),
                    {timeout: 30000});
                // (The page after the answer was a POST; its fragment comes from the attempt's address.)
                await page.evaluate(async(url) => {
                    const html = await (await fetch(url, {credentials: 'same-origin'})).text();
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    document.querySelector('.que.stack').replaceWith(document.importNode(doc.querySelector('.que.stack'), true));
                }, attemptUrl);
                const body = await (await (await asked).response()).json();
                expect(body[0].error).toBe(false);
                expect(body[0].data).toEqual([{slot: Number(slot2), inputs: [{name: 'ans1', consolidate: true, insertstars: 1}]}]);
                await expect(page.locator('.que.stack .sme-mq-container').first()).toHaveAttribute('data-sme-subscripts', 'index',
                    {timeout: 30000});
                await closePage(page);
            });

        test('#182: only the attempt page of the user who may attempt says anything about the attempt',
            async({browser}) => {
                // Both students have an attempt that runs (the cases above). The overview has the page
                // type and the page address of the attempt page, so each page is read as the server
                // sent it (HTML with its scripts) and as the browser built it.
                const cmid = adaptiveCmid();
                const attempt = `/mod/adaptivequiz/attempt.php?cmid=${cmid}`;
                const right = (action) => execFileSync('php', [path.join(__dirname, 'adaptive-right.php'), STUDENT, cmid, action])
                    .toString().trim();
                const visit = async(page, url) => {
                    const response = await page.goto(env('SME_BASE_URL') + url);
                    const html = await response.text();
                    await moodleJsReady(page);
                    return {html, dom: await page.content(), runtime: await page.evaluate(() => {
                        const el = document.getElementById('sme-runtime');
                        return el ? JSON.parse(el.textContent) : null;
                    })};
                };
                // Slots the web service names for a usage, asked by the page's user.
                const ask = (page, usage, slots) => page.evaluate(([usageid, list]) => new Promise((resolve, reject) => {
                    window.require(['core/ajax'], (Ajax) => {
                        Ajax.call([{methodname: 'local_stackmatheditor_get_subscripts', args: {usageid, slots: list}}])[0]
                            .then((rows) => resolve(rows.map((row) => row.slot))).catch((e) => reject(new Error(e.message)));
                    });
                }), [Number(usage), slots]);
                const silent = (seen, usage, what) => {
                    expect(seen.runtime, what).toBeNull();
                    for (const text of [seen.html, seen.dom]) {
                        expect(text, what).not.toContain('sme-runtime');
                        expect(text, what).not.toContain('subscriptsUsage');
                        expect(text, what).not.toContain('local_stackmatheditor/mathquill_init');
                        expect(text, what).not.toMatch(new RegExp(`q${usage}:\\d+_`));
                    }
                };
                const running = async(page) => {
                    const seen = await visit(page, attempt);
                    await expect(page.locator('.que.stack .mq-editable-field').first()).toBeVisible({timeout: 30000});
                    const name = await page.locator('.que.stack input[name$="_ans1"]').first().getAttribute('name');
                    const [, usage, slot] = /^q(\d+):(\d+)_ans1$/.exec(name);
                    expect(String(seen.runtime.subscriptsUsage)).toBe(usage);
                    expect(Object.keys(seen.runtime.slotInsertStars)).toEqual([slot]);
                    return {usage, slot: Number(slot)};
                };

                expect(right('restore')).toBe('allowed');
                const page = await openPage(browser);
                await loginAs(page, STUDENT, env('SME_USER_PASS'));
                const own = await running(page);
                expect(await ask(page, own.usage, [own.slot])).toEqual([own.slot]);
                for (const query of [`id=${cmid}`, `id=${cmid}&cmid=${cmid}`, `id=${cmid}&cmid=${cmid}&uniqueid=${own.usage}`]) {
                    silent(await visit(page, `/mod/adaptivequiz/view.php?${query}`), own.usage, query);
                }
                try {
                    expect(right('withdraw')).toBe('refused');
                    const refused = await visit(page, attempt);
                    await expect(page.locator('.que')).toHaveCount(0);
                    silent(refused, own.usage, 'right withdrawn, attempt page');
                    silent(await visit(page, `/mod/adaptivequiz/view.php?id=${cmid}&cmid=${cmid}`), own.usage,
                        'right withdrawn, overview');
                    expect(await ask(page, own.usage, [own.slot])).toEqual([]);
                } finally {
                    expect(right('restore')).toBe('allowed');
                }
                expect(await running(page), 'the attempt runs on').toEqual(own);
                await closePage(page);

                // The second student: an attempt of their own, and nothing about the first one's.
                const second = await openPage(browser);
                await loginAs(second, SWITCH_STUDENT, env('SME_USER_PASS'));
                const other = await running(second);
                expect(other.usage).not.toBe(own.usage);
                expect(await ask(second, own.usage, [own.slot])).toEqual([]);
                expect(await ask(second, other.usage, [other.slot])).toEqual([other.slot]);
                silent(await visit(second, `/mod/adaptivequiz/view.php?id=${cmid}&cmid=${cmid}`), other.usage, 'second student');
                await closePage(second);
            });
    });
}
