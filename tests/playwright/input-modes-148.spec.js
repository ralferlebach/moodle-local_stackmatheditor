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
 * #148: the input modes as defaults of the site and the quiz, in the browser.
 *
 * - The site default reaches a quiz nobody configured ("SME Site Default Quiz", the textarea joins
 *   of #131, SME_SITEDEFAULT_CMID): with "systems" on for the site, every textarea line that is a
 *   system shows its rows, an alternative stays one row; on load, after Check, after a page change
 *   (draft save, summary, back) and after a reload; the requests carry what STACK rendered (#101).
 *   With the site default "normal" again, every line is one row (#135 AK04).
 * - The configuration pages show where a mode comes from (AK03): the quiz default on the quiz page
 *   of "SME Inherit Quiz", and per input on its question's page - t1 from the quiz default, t8
 *   "normal" as its own setting.
 *
 * The quiz default itself, with t8 explicitly "normal", runs the whole #131 matrix in
 * joins-131.spec.js (SME_INHERIT_CMID).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closePage, requireFixture, submitAllAndFinish, moodleJsReady,
    checkReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 300000});

const STUDENT = 'sme_joins_student';
const TA = ['1:t1', '1:t2', '1:t3', '1:t4', '1:t5', '1:t6', '1:t7', '1:t8'];
const SYSTEM = ['x+y=3', 'x-y=1'];
const OWNER = ['x_{1}+2\\cdot x_{2}-x_{3}=2', '-2\\cdot x_{1}+2\\cdot x_{2}+7\\cdot x_{3}=-1', '3\\cdot x_{1}-4\\cdot x_{3}=1'];

/** A textarea of slot:name. */
const field = (key) => {
    const [slot, name] = key.split(':');
    return `[name$=":${slot}_${name}"]`;
};
/** The rows of the multi-line editor of a textarea. */
const rowsOf = (page, key) => page.locator(`.sme-equiv-wrap:has(+ textarea${field(key)}) .sme-equiv-row`);

/**
 * Read or set the site default of an input mode (inputmode-default.php).
 *
 * @param {string} mode systems or chain.
 * @param {string} [value] The mode or normal; omitted: only read.
 * @returns {string} The value before.
 */
function siteDefault(mode, value) {
    const args = [__dirname + '/inputmode-default.php', mode].concat(value ? [value] : []);
    return execFileSync('php', args).toString().trim();
}

/**
 * Per textarea its rows with the LaTeX of their sub-rows, and its native value.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<Object>} key => {value, rows}.
 */
async function snapshot(page) {
    const out = {};
    for (const key of TA) {
        const rows = rowsOf(page, key);
        const shown = [];
        for (let i = 0; i < await rows.count(); i++) {
            shown.push(await rows.nth(i).locator('.sme-equiv-mqwrap .mq-editable-field').evaluateAll(
                (els) => els.map((el) => window.MathQuill.getInterface(2)(el).latex())));
        }
        out[key] = {value: await page.locator(`textarea${field(key)}`).inputValue(), rows: shown};
    }
    return out;
}

/**
 * The value of one input in a request.
 *
 * @param {import('@playwright/test').Request} request Request.
 * @param {string} key "slot:name".
 * @returns {?string} Value or null.
 */
function posted(request, key) {
    const [slot, name] = key.split(':');
    const body = request.postData() || '';
    const type = request.headers()['content-type'] || '';
    const boundary = (type.match(/boundary=(.+)$/) || [])[1];
    const re = new RegExp(`:${slot}_${name}$`);
    const entries = [];
    if (boundary) {
        body.split('--' + boundary).forEach((part) => {
            const m = part.match(/name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/);
            if (m) {
                entries.push([m[1], m[2]]);
            }
        });
    } else {
        entries.push(...new URLSearchParams(body));
    }
    const hit = entries.find(([n]) => re.test(n));
    return hit ? hit[1].replace(/\r\n?/g, '\n') : null;
}

/**
 * Wait until the editors are built.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function ready(page) {
    for (const key of TA) {
        await rowsOf(page, key).first().waitFor({state: 'attached', timeout: 60000});
    }
    await page.waitForTimeout(600);
}

/**
 * Start a fresh attempt of the site default quiz (finishing a running one).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function freshAttempt(page) {
    const cmid = env('SME_SITEDEFAULT_CMID');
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
    await ready(page);
}

/**
 * Press the Check button of slot 1; the request it sent. The attempt page is open again.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<import('@playwright/test').Request>} POST request.
 */
async function check(page) {
    const button = page.locator('[type="submit"][name$=":1_-submit"]');
    await expect(page.locator('.que .waiting, .que .loading')).toHaveCount(0, {timeout: 30000});
    await checkReady(page, button);
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()), {timeout: 60000});
    const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
    await button.click();
    const request = await requested;
    await navigated;
    await ready(page);
    return request;
}

/**
 * Save the page as a draft and come back: "Finish attempt ...", the summary, "Return to attempt".
 *
 * @param {import('@playwright/test').Page} page Page on the attempt.
 * @returns {Promise<import('@playwright/test').Request>} The saving POST.
 */
async function saveDraft(page) {
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()), {timeout: 60000});
    await page.locator('#mod_quiz-next-nav').click();
    const request = await requested;
    await page.waitForURL(/summary\.php/, {timeout: 90000});
    await page.getByRole('button', {name: /Return to attempt/}).click();
    await page.waitForURL(/attempt\.php/, {timeout: 90000});
    await moodleJsReady(page);
    await ready(page);
    return request;
}

/**
 * The display with "systems" from the site: t8 has no setting here and inherits as well.
 *
 * @param {Object} shot snapshot().
 * @returns {void}
 */
function expectSystems(shot) {
    for (const key of ['1:t1', '1:t2', '1:t3', '1:t4', '1:t8']) {
        expect(shot[key].rows, key).toEqual([SYSTEM]);
    }
    expect(shot['1:t7'].rows, '1:t7').toEqual([OWNER]);
    for (const key of ['1:t5', '1:t6']) {
        expect(shot[key].rows, key).toEqual([['(x=2)\\vee(x=-2)']]);
    }
}

test.describe('#148 the site default reaches a quiz nobody configured', () => {
    let page;
    let previous;
    const runs = {};

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_SITEDEFAULT_CMID || 0), 'the site default quiz (SME_SITEDEFAULT_CMID)');
        previous = siteDefault('systems');
        page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
    });

    test.afterAll(async() => {
        if (previous !== undefined) {
            siteDefault('systems', previous);
        }
        await test.info().attach('input-modes-148-runs', {body: JSON.stringify(runs, null, 2), contentType: 'application/json'});
        await closePage(page);
    });

    test('"systems" for the site: systems as rows on load, after Check, a page change and a reload; sent as rendered', async() => {
        siteDefault('systems', 'systems');
        await freshAttempt(page);
        const run = {load: await snapshot(page)};
        expectSystems(run.load);
        let request = await check(page);
        run.posted = Object.fromEntries(TA.map((k) => [k, posted(request, k)]));
        for (const key of TA) {
            expect(run.posted[key], key).toBe(run.load[key].value);
        }
        run.afterCheck = await snapshot(page);
        expectSystems(run.afterCheck);
        request = await saveDraft(page);
        run.draft = Object.fromEntries(TA.map((k) => [k, posted(request, k)]));
        for (const key of TA) {
            expect(run.draft[key], key).toBe(run.load[key].value);
        }
        run.afterPageChange = await snapshot(page);
        expectSystems(run.afterPageChange);
        await page.reload({waitUntil: 'domcontentloaded'});
        await ready(page);
        run.afterReload = await snapshot(page);
        expectSystems(run.afterReload);
        runs.siteSystems = run;
    });

    test('"normal" for the site again: every line one row, as without the mode (#135 AK04)', async() => {
        siteDefault('systems', 'normal');
        await freshAttempt(page);
        const run = {load: await snapshot(page)};
        for (const key of TA) {
            expect(run.load[key].rows, key).toHaveLength(1);
            expect(run.load[key].rows[0], key).toHaveLength(1);
        }
        expect(run.load['1:t1'].rows).toEqual([['(x+y=3)\\wedge(x-y=1)']]);
        runs.siteNormal = run;
    });
});

test.describe('#148 the configuration pages show where a mode comes from', () => {
    test('quiz page: the quiz default; question page: t1 from the quiz default, t8 "normal" of its own', async({page}) => {
        requireFixture(test, Number(process.env.SME_INHERIT_CMID || 0), 'the inherit quiz (SME_INHERIT_CMID)');
        await loginAs(page, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
        const cmid = env('SME_INHERIT_CMID');
        await page.goto(`/local/stackmatheditor/configure.php?cmid=${cmid}`);
        await expect(page.locator('select[name="inputmodedefault_systems"]')).toHaveValue('systems');
        await expect(page.locator('select[name="inputmodedefault_chain"]')).toHaveValue('');

        await page.goto(`/local/stackmatheditor/configure.php?cmid=${cmid}&qbeid=${env('SME_INHERIT_QBE1')}`);
        await expect(page.locator('select[name="inputmode_t1"]')).toHaveValue('');
        await expect(page.locator('select[name="inputmode_t8"]')).toHaveValue('normal');
        const applies = page.locator('.sme-inputmode-effective');
        const texts = await applies.allInnerTexts();
        // One line per textarea input, in the order of the inputs: t1-t7 from the quiz, t8 its own.
        expect(texts).toHaveLength(8);
        for (const text of texts.slice(0, 7)) {
            expect(text).toBe('Applies: Equation systems in lines (default of the quiz)');
        }
        expect(texts[7]).toBe('Applies: Normal (own setting of this input)');
        await expect(page.locator('select[name="inputmode_t1"] option[value=""]'))
            .toHaveText('Inherit (Equation systems in lines, default of the quiz)');
    });
});
