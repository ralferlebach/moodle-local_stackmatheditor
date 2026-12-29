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
 * #131 (owner, 18.12.2026): and, or, nounand and nounor with and without spaces, as STACK syntax
 * hints, end to end in a real quiz (seed.php, SME_JOINS_CMID).
 *
 * Slot 1 (tests/fixtures/stack_joins_textarea_131.xml): eight textarea inputs - t1-t4 a system with
 * nounand / and, spaced and unspaced; t5/t6 an alternative with nounor / or; t7 the owner's hint
 * built in castext ([{@gw_hint@}], a string of a list); t1-t7 in the author's mode "systems", t8 the
 * same hint as t1 without a mode. Slot 2 (tests/fixtures/stack_joins_algebraic_131.xml): eight
 * algebraic inputs with the same joins, spaced and unspaced.
 *
 * The same matrix runs a second time on the quiz "SME Inherit Quiz" (SME_INHERIT_CMID, #148): there
 * t1-t7 have no setting of their own and get "systems" from the quiz default, and t8 says "normal"
 * explicitly - what is shown, sent and graded is the same as with the inputs' own settings.
 *
 * Untouched: what is shown on load, after Check, after a page change (Finish attempt -> summary ->
 * Return to attempt) and after a reload; the requests carry exactly what STACK rendered (nothing is
 * written on load, #101). Edited: one equation of each system and each alternative, typed; the
 * requests carry the editor's spelling ("(e1)nounand(e2)", no spaces at the join), STACK accepts it,
 * and after Check and a reload the rows are the edited ones.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {env, loginAs, open, openPage, closePage, requireFixture, submitAllAndFinish, moodleJsReady, checkReady} =
    require('./helpers');

test.describe.configure({mode: 'serial', timeout: 300000});

const STUDENT = 'sme_joins_student';

/** A textarea or input of slot:name. */
const field = (key) => {
    const [slot, name] = key.split(':');
    return `[name$=":${slot}_${name}"]`;
};
/** The multi-line editor of a textarea (inserted right before it). */
const linesOf = (key) => `.sme-equiv-wrap:has(+ textarea${field(key)})`;
/** The single-line editor of an input (inserted right before it). */
const lineOf = (key) => `.sme-input-wrap:has(+ input${field(key)})`;
/** The rows of a multi-line editor. */
const rowsOf = (page, key) => page.locator(`${linesOf(key)} .sme-equiv-row`);

// STACK refuses a backslash in any answer (illegalcaschars).
const REFUSED = /not allowed|nicht (erlaubt|zulässig)/i;

// Slot 1: textarea inputs, t1-t7 in the author's mode "systems", t8 without a mode. Slot 2:
// algebraic inputs (no mode exists for joins there).
const TA = ['1:t1', '1:t2', '1:t3', '1:t4', '1:t5', '1:t6', '1:t7', '1:t8'];
const AL = ['2:a1', '2:a2', '2:a3', '2:a4', '2:a5', '2:a6', '2:a7', '2:a8'];
const SYSTEM = ['x+y=3', 'x-y=1'];
// insertstars 0: the hint's products keep their star in the editor ("2\\cdot x"), so an edit of
// the row does not turn "2*x_2" into "2x_2", which STACK would refuse (owner, 18.12.2026).
const OWNER = ['x_{1}+2\\cdot x_{2}-x_{3}=2', '-2\\cdot x_{1}+2\\cdot x_{2}+7\\cdot x_{3}=-1', '3\\cdot x_{1}-4\\cdot x_{3}=1'];

/**
 * What the editors show: per textarea its rows with the LaTeX of their sub-rows, per algebraic
 * input its fields (a relation system shows one field per row), and every native value.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<Object>} key => {value, rows} or {value, fields, system}.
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
    for (const key of AL) {
        const fields = await page.locator(`${lineOf(key)} .mq-editable-field`).evaluateAll(
            (els) => els.map((el) => ({latex: window.MathQuill.getInterface(2)(el).latex(), row: !!el.closest('.sme-system-row')})));
        out[key] = {
            value: await page.locator(`input${field(key)}`).inputValue(),
            fields: fields.map((f) => f.latex),
            system: fields.length > 1 && fields.every((f) => f.row),
        };
    }
    return out;
}

/**
 * The rules the editor follows for these hints (docs/INPUT-MODES.md): with the mode "systems" a
 * textarea line whose parts, joined by and or nounand with or without spaces, are each one
 * equation in brackets is one state with one sub-row per equation - also a hint built in castext
 * (t7, the owner's question); an or/nounor line is one row; without the mode (t8) a line stays one
 * row (#135 AK04). An algebraic input shows a nounand system as rows (#131), and/or and nounor as
 * one field (no reinterpretation of and/or, #131 AK02; nounor of x=2 and x=-2 is the coupled +-).
 *
 * @param {Object} shot snapshot().
 * @returns {void}
 */
function expectDisplay(shot) {
    for (const key of ['1:t1', '1:t2', '1:t3', '1:t4']) {
        expect(shot[key].rows, key).toEqual([SYSTEM]);
    }
    expect(shot['1:t7'].rows, '1:t7').toEqual([OWNER]);
    for (const key of ['1:t5', '1:t6']) {
        expect(shot[key].rows, key).toEqual([['(x=2)\\vee(x=-2)']]);
    }
    expect(shot['1:t8'].rows, '1:t8').toEqual([['(x+y=3)\\wedge(x-y=1)']]);
    for (const key of ['2:a1', '2:a2']) {
        expect([shot[key].system, shot[key].fields], key).toEqual([true, SYSTEM]);
    }
    for (const key of ['2:a3', '2:a4']) {
        expect([shot[key].system, shot[key].fields], key).toEqual([false, ['(x+y=3)\\wedge(x-y=1)']]);
    }
    for (const key of ['2:a5', '2:a6']) {
        expect([shot[key].system, shot[key].fields], key).toEqual([false, ['x=\\pm2']]);
    }
    for (const key of ['2:a7', '2:a8']) {
        expect([shot[key].system, shot[key].fields], key).toEqual([false, ['(x=2)\\vee(x=-2)']]);
    }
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
    for (const key of AL) {
        await page.locator(`${lineOf(key)} .mq-editable-field`).first().waitFor({state: 'attached', timeout: 60000});
    }
    await page.waitForTimeout(600);
}

/**
 * Submit all and finish the open attempt.
 *
 * @param {import('@playwright/test').Page} page Page on the attempt.
 * @param {string} cmid Course module of the quiz.
 * @returns {Promise<void>}
 */
async function finish(page, cmid) {
    const id = new URL(page.url()).searchParams.get('attempt');
    await open(page, `/mod/quiz/summary.php?attempt=${id}&cmid=${cmid}`);
    await submitAllAndFinish(page);
}

/**
 * Start a fresh attempt (finishing a running one).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} cmid Course module of the quiz.
 * @returns {Promise<void>}
 */
async function freshAttempt(page, cmid) {
    await open(page, `/mod/quiz/view.php?id=${cmid}`);
    const resume = page.getByRole('button', {name: /Continue your attempt|Continue the last attempt/});
    if (await resume.count()) {
        await resume.click();
        await page.waitForURL(/attempt\.php/);
        await moodleJsReady(page);
        await finish(page, cmid);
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
 * Press the Check button of a slot; the request it sent. The attempt page is open again.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @returns {Promise<import('@playwright/test').Request>} POST request.
 */
async function check(page, slot) {
    const button = page.locator(`[type="submit"][name$=":${slot}_-submit"]`);
    // STACK holds back the Check of a question while it validates that question's inputs; the
    // validations of the other question on the page do not hold it back, so only this one's wait counts.
    // (Waiting for both made the edited case wait for 16 CAS validations instead of 8; on a cold CAS
    // cache that took longer than 30 s, Playwright run of 22.12.2026, Moodle 4.5 Chromium part 1.)
    // An answer to the other question that is on its way does count: it moves the button (#170).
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
 * Save the page as a draft, the way Moodle does without Check: "Finish attempt ..." submits the
 * form (the responses are saved as a step), the summary page, "Return to attempt". The request is
 * the save.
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
 * STACK's validation text of an input after Check.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} key "slot:name".
 * @returns {Promise<string>} Text.
 */
async function validation(page, key) {
    const [slot, name] = key.split(':');
    const box = page.locator(`[id$=":${slot}_${name}_val"], [id$="${slot}_${name}_val"]`).first();
    return (await box.count()) ? (await box.innerText()).replace(/\s+/g, ' ') : '';
}


/**
 * The LaTeX of a MathQuill field.
 *
 * @param {import('@playwright/test').Locator} locator The .mq-editable-field.
 * @returns {Promise<string>} LaTeX.
 */
function latexOf(locator) {
    return locator.evaluate((el) => window.MathQuill.getInterface(2)(el).latex());
}

/**
 * Click into a field and type at its end.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {import('@playwright/test').Locator} locator The .mq-editable-field.
 * @param {string} text Keys.
 * @returns {Promise<void>}
 */
async function typeAtEnd(page, locator, text) {
    await locator.click();
    await page.keyboard.press('End');
    await page.keyboard.type(text);
}

const rowField = (page, key, row, sub = 0) => rowsOf(page, key).nth(row).locator('.sme-equiv-mqwrap .mq-editable-field').nth(sub);

/**
 * The matrix for one quiz.
 *
 * @param {string} title Title of the suite.
 * @param {string} key Seed key of the quiz's course module.
 * @param {string} tag Name of the attachment.
 * @returns {void}
 */
function joinsSuite(title, key, tag) {
    test.describe(title, () => {
        let page;
        const runs = {};

        test.beforeAll(async({browser}) => {
            requireFixture(test, Number(process.env[key] || 0), `the quiz ${key}`);
            page = await openPage(browser);
            await loginAs(page, STUDENT, env('SME_USER_PASS'));
        });

        test.afterAll(async() => {
            await test.info().attach(tag, {body: JSON.stringify(runs, null, 2), contentType: 'application/json'});
            await closePage(page);
        });

        test('untouched: shown as the rules say on load, after Check, a page change and a reload; sent as STACK rendered it',
            async() => {
                await freshAttempt(page, env(key));
                const run = {load: await snapshot(page)};
                expectDisplay(run.load);
                let request = await check(page, 1);
                run.posted = Object.fromEntries(TA.map((k) => [k, posted(request, k)]));
                request = await check(page, 2);
                Object.assign(run.posted, Object.fromEntries(AL.map((k) => [k, posted(request, k)])));
                for (const key of TA.concat(AL)) {
                    expect(run.posted[key], key).toBe(run.load[key].value);
                    run.validation = run.validation || {};
                    run.validation[key] = await validation(page, key);
                    expect(run.validation[key], key).not.toMatch(REFUSED);
                }
                run.afterCheck = await snapshot(page);
                expectDisplay(run.afterCheck);
                request = await saveDraft(page);
                run.draft = Object.fromEntries(TA.concat(AL).map((k) => [k, posted(request, k)]));
                for (const key of TA.concat(AL)) {
                    expect(run.draft[key], key).toBe(run.load[key].value);
                }
                run.afterPageChange = await snapshot(page);
                expectDisplay(run.afterPageChange);
                await page.reload({waitUntil: 'domcontentloaded'});
                await ready(page);
                run.afterReload = await snapshot(page);
                expectDisplay(run.afterReload);
                runs.untouched = run;
            });

        test('edited: one equation of each system and each alternative typed; the editor\'s spelling is sent and comes back',
            async() => {
                await freshAttempt(page, env(key));
                const run = {typed: {}};
                // Textarea systems (mode): the first equation becomes x+y=3+1.
                for (const key of ['1:t1', '1:t2', '1:t3', '1:t4']) {
                    await typeAtEnd(page, rowField(page, key, 0, 0), '+1');
                }
                await typeAtEnd(page, rowField(page, '1:t7', 0, 2), '+1');
                // Alternatives and the line without a mode: one field each.
                for (const key of ['1:t5', '1:t6', '1:t8']) {
                    await typeAtEnd(page, rowField(page, key, 0, 0), '+1');
                }
                // Algebraic: a row of the nounand system, the single field of the others.
                await typeAtEnd(page, page.locator(`${lineOf('2:a1')} .sme-system-row .mq-editable-field`).first(), '+1');
                // The toolbar writes into the row the cursor is in (#178).
                await typeAtEnd(page, page.locator(`${lineOf('2:a2')} .sme-system-row .mq-editable-field`).first(), '');
                await page.locator(`${lineOf('2:a2')} .sme-tb-btn`).getByText('+', {exact: true}).click();
                await page.keyboard.type('1');
                for (const key of ['2:a3', '2:a4', '2:a5', '2:a6', '2:a7', '2:a8']) {
                    await typeAtEnd(page, page.locator(`${lineOf(key)} .mq-editable-field`).first(), '+1');
                }
                await page.waitForTimeout(800);
                run.shownBefore = await snapshot(page);
                let request = await check(page, 1);
                run.posted = Object.fromEntries(TA.map((k) => [k, posted(request, k)]));
                request = await check(page, 2);
                Object.assign(run.posted, Object.fromEntries(AL.map((k) => [k, posted(request, k)])));
                // Systems: the editor's spelling, no spaces at the join (#127, #131); the edited row as
                // the editor writes it, a row nobody edited as STACK rendered it in the hint.
                for (const key of ['1:t1', '1:t2', '1:t3', '1:t4']) {
                    expect(run.posted[key], key).toBe('(x+y=3+1)nounand(x-y = 1)');
                }
                for (const key of ['2:a1', '2:a2']) {
                    expect(run.posted[key], key).toBe('(x+y=3+1)nounand(x-y=1)');
                }
                expect(run.posted['1:t7']).toBe('(x_1+2*x_2-x_3 = 2)nounand(-2*x_1+2*x_2+7*x_3 = -1)nounand(3* x_1-4* x_3=1+1)');
                run.validation = {};
                for (const key of TA.concat(AL)) {
                    run.validation[key] = await validation(page, key);
                    expect(run.validation[key], key).not.toMatch(REFUSED);
                    expect(run.validation[key], key).not.toMatch(/invalid|ungültig/i);
                }
                run.afterCheck = await snapshot(page);
                await page.reload({waitUntil: 'domcontentloaded'});
                await ready(page);
                run.afterReload = await snapshot(page);
                for (const shot of [run.afterCheck, run.afterReload]) {
                    for (const key of ['1:t1', '1:t2', '1:t3', '1:t4']) {
                        expect(shot[key].rows, key).toEqual([['x+y=3+1', 'x-y=1']]);
                    }
                    expect(shot['1:t7'].rows).toEqual([[OWNER[0], OWNER[1], '3\\cdot x_{1}-4\\cdot x_{3}=1+1']]);
                    for (const key of ['2:a1', '2:a2']) {
                        expect([shot[key].system, shot[key].fields], key).toEqual([true, ['x+y=3+1', 'x-y=1']]);
                    }
                    // One row or field each, as it was typed: nothing split, nothing merged.
                    for (const key of ['1:t5', '1:t6', '1:t8']) {
                        expect(shot[key].rows, key).toHaveLength(1);
                        expect(shot[key].rows[0], key).toHaveLength(1);
                        expect(shot[key].rows[0][0], key).toBe(run.shownBefore[key].rows[0][0]);
                    }
                    for (const key of ['2:a5', '2:a6', '2:a7', '2:a8']) {
                        expect(shot[key].fields, key).toEqual(run.shownBefore[key].fields);
                    }
                }
                runs.edited = run;
            });
    });
}

// The author's own settings: t1-t7 "systems" per input, t8 without a setting (#131, #135).
joinsSuite('#131: joins as syntax hints, untouched and edited, Check, page change, reload',
    'SME_JOINS_CMID', 'joins-131-runs');
// The same matrix with the mode inherited (#148): the quiz default "systems", no setting on t1-t7,
// t8 explicitly "normal" - the display, the requests and the grading are the same.
joinsSuite('#148/#131: the same joins with "systems" from the quiz default, t8 explicitly normal',
    'SME_INHERIT_CMID', 'joins-148-runs');
