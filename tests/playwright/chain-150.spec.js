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
 * #150: the mode "chain" for a start of a calculation with CAS text, in the browser, against the
 * real STACK and Maxima.
 *
 * The quiz "SME Chain CAS Quiz" (seed.php): one slot, tests/fixtures/stack_chain_150.xml - two
 * algebraic inputs whose syntax hint is "s = {#a1#}*4 - 2 =" (required) and "w = {#p2#} - {#p1#} ="
 * (allowempty), mode "chain". STACK renders them for the attempt as "s = 3*4 - 2 =" and
 * "w = matrix([4],[2]) - matrix([2],[1]) =" - the field shows the rendering, and the template the
 * editor gets is that rendering, read from the attempt's own question usage
 * (editor_injector::build_slot_input_modes(), output\rendered_hints).
 *
 * What runs here (the server side is tests/unit/input_modes_135_136_cas_test.php): the rendered
 * start in the field, untouched it is no answer (AK03); completed, "first = result" is sent and
 * graded with full marks (AK01); after Check and after a reload the whole calculation is in the
 * editor (AK02); and the editor switched off for the site, the native contract (#100).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closePage, requireFixture, submitAllAndFinish, moodleJsReady,
    checkReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const STUDENT = 'sme_chaincas_student';

/** A textarea or input of slot:name. */
const field = (key) => {
    const [slot, name] = key.split(':');
    return `[name$=":${slot}_${name}"]`;
};
/** The single-line editor of an input (inserted right before it). */
const lineOf = (key) => `.sme-input-wrap:has(+ input${field(key)})`;

/**
 * What the question engine stored and graded for the student's latest attempt.
 *
 * @returns {Object} attempt-state.php output.
 */
function attemptState() {
    const state = JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', STUDENT, env('SME_CHAINCAS_CMID')]).toString());
    Object.values(state.slots || {}).forEach((slot) => Object.keys(slot.vars).forEach((name) => {
        slot.vars[name] = slot.vars[name].replace(/\r\n?/g, '\n');
    }));
    return state;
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
 * Wait until the editors are built (editor on) or the page is there (editor off).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {boolean} on Editor on.
 * @returns {Promise<void>}
 */
async function ready(page, on) {
    if (on) {
        for (const key of ['1:ans1', '1:ans2']) {
            await page.locator(`${lineOf(key)} .mq-editable-field`).waitFor({state: 'attached', timeout: 60000});
        }
    } else {
        await page.locator(`input${field('1:ans1')}`).waitFor({state: 'visible', timeout: 60000});
    }
    await page.waitForTimeout(600);
}

/**
 * Submit all and finish the open attempt.
 *
 * @param {import('@playwright/test').Page} page Page on the attempt.
 * @returns {Promise<void>}
 */
async function finish(page) {
    const id = new URL(page.url()).searchParams.get('attempt');
    await open(page, `/mod/quiz/summary.php?attempt=${id}&cmid=${env('SME_CHAINCAS_CMID')}`);
    await submitAllAndFinish(page);
}

/**
 * Start a fresh attempt (finishing a running one).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {boolean} on Editor on.
 * @returns {Promise<void>}
 */
async function freshAttempt(page, on) {
    const cmid = env('SME_CHAINCAS_CMID');
    await open(page, `/mod/quiz/view.php?id=${cmid}`);
    const resume = page.getByRole('button', {name: /Continue your attempt|Continue the last attempt/});
    if (await resume.count()) {
        await resume.click();
        await page.waitForURL(/attempt\.php/);
        await moodleJsReady(page);
        await finish(page);
        await open(page, `/mod/quiz/view.php?id=${cmid}`);
    }
    await page.getByRole('button', {name: /Attempt quiz|Re-attempt quiz/}).click();
    const start = page.getByRole('button', {name: /Start attempt/});
    if (await start.count()) {
        await start.click();
    }
    await page.waitForURL(/attempt\.php/);
    await moodleJsReady(page);
    await ready(page, on);
}

/**
 * Press the Check button of a slot; the request it sent. The attempt page is open again.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {boolean} on Editor on.
 * @returns {Promise<import('@playwright/test').Request>} POST request.
 */
async function check(page, slot, on) {
    const button = page.locator(`[type="submit"][name$=":${slot}_-submit"]`);
    await expect(page.locator('.que .waiting, .que .loading')).toHaveCount(0, {timeout: 30000});
    await checkReady(page, button);
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()), {timeout: 60000});
    const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
    await button.click();
    const request = await requested;
    await navigated;
    await ready(page, on);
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
 * Switch the editor of the whole site (editor-switch.php); returns the previous mode.
 *
 * @param {string} mode '0' off, '1' on.
 * @returns {string} Previous mode.
 */
function siteMode(mode) {
    return execFileSync('php', [__dirname + '/editor-switch.php', mode]).toString().trim();
}

/**
 * The value the page was delivered with and the value now, of every input of the quiz.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<Object>} name => [delivered, now].
 */
function values(page) {
    return page.evaluate(() => {
        const out = {};
        document.querySelectorAll('textarea[name*="_ans"], input[type="text"][name*="_ans"]').forEach((el) => {
            out[el.name.replace(/^q\d+:/, '')] = [el.defaultValue, el.value];
        });
        return out;
    });
}

/**
 * Write LaTeX into a MathQuill field through its own API (as MathQuill does for a typed command):
 * the editor's edit handler, conversion and sync run as for typing.
 *
 * @param {import('@playwright/test').Locator} locator The .mq-editable-field.
 * @param {string} latex LaTeX.
 * @returns {Promise<string>} The field's LaTeX afterwards.
 */
function setLatex(locator, latex) {
    return locator.evaluate((el, value) => {
        const mq = window.MathQuill.getInterface(2)(el);
        mq.latex(value);
        return mq.latex();
    }, latex);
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

/** STACK's rendering of the two starts for the attempt (the questions' only variant). */
const START = {ans1: 's = 3*4 - 2 =', ans2: 'w = matrix([4],[2]) - matrix([2],[1]) ='};

test.describe('#150 chain with CAS text in the start', () => {
    let page;
    let previous;
    const runs = {};

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_CHAINCAS_CMID || 0), 'the chain CAS quiz (SME_CHAINCAS_CMID)');
        previous = siteMode('1');
        page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
    });

    test.afterAll(async() => {
        if (previous !== undefined) {
            siteMode(previous);
        }
        await test.info().attach('chain-150-runs', {body: JSON.stringify(runs, null, 2), contentType: 'application/json'});
        await closePage(page);
    });

    test('rendered start shown; untouched no answer; completed "first = result", full marks; Check and reload', async() => {
        await freshAttempt(page, true);
        const run = {};
        const ans1 = page.locator(`${lineOf('1:ans1')} .mq-editable-field`);
        const ans2 = page.locator(`${lineOf('1:ans2')} .mq-editable-field`);
        // The field holds STACK's rendering, never the CAS text; nothing written at load (#101).
        run.delivered = await values(page);
        expect(run.delivered['1_ans1']).toEqual([START.ans1, START.ans1]);
        expect(run.delivered['1_ans2']).toEqual([START.ans2, START.ans2]);
        // The mode applies: the chain hint, the start in the editor.
        await expect(page.locator(`${lineOf('1:ans1')} .sme-chain-hint`)).toHaveCount(1);
        await expect(page.locator(`${lineOf('1:ans2')} .sme-chain-hint`)).toHaveCount(1);
        run.start = {ans1: await latexOf(ans1), ans2: await latexOf(ans2)};
        expect(run.start.ans1).toMatch(/=$/);
        expect(run.start.ans2).toMatch(/=$/);

        // AK03: untouched, both go as no answer - required: STACK asks for one, nothing graded.
        let request = await check(page, 1, true);
        run.untouched = {ans1: posted(request, '1:ans1'), ans2: posted(request, '1:ans2')};
        expect(run.untouched).toEqual({ans1: '', ans2: ''});
        run.afterUntouched = await values(page);
        expect(run.afterUntouched['1_ans1'][1]).toBe(START.ans1);
        // ans2 (allowempty): STACK stored its empty answer and shows the field as it stored it.
        expect([START.ans2, '']).toContain(run.afterUntouched['1_ans2'][1]);

        // A graded empty answer of ans2 costs a penalty in the next try: AK01 in an attempt of its own.
        await finish(page);
        await freshAttempt(page, true);

        // AK01: the results after the starts - ans1 typed by keyboard, ans2 the column vector.
        await ans1.click();
        await page.keyboard.press('End');
        await page.keyboard.type('10');
        await setLatex(ans2, run.start.ans2 + '\\begin{pmatrix}2\\\\1\\end{pmatrix}');
        await page.waitForTimeout(300);
        await expect(page.locator(`input${field('1:ans1')}`)).toHaveValue('s = 10');
        await expect(page.locator(`input${field('1:ans2')}`)).toHaveValue('w = matrix([2],[1])');
        request = await check(page, 1, true);
        run.posted = {ans1: posted(request, '1:ans1'), ans2: posted(request, '1:ans2')};
        expect(run.posted).toEqual({ans1: 's = 10', ans2: 'w = matrix([2],[1])'});
        run.validation = {ans1: await validation(page, '1:ans1'), ans2: await validation(page, '1:ans2')};
        expect(run.validation.ans1).not.toMatch(/invalid|ungültig|chained|verkettet|LOGICAL/i);
        expect(run.validation.ans2).not.toMatch(/invalid|ungültig|chained|verkettet|LOGICAL/i);

        // AK02: after Check the whole calculation is in the editor, the inputs as STACK stored them.
        await expect(page.locator(`input${field('1:ans1')}`)).toHaveValue('s = 10');
        await expect(page.locator(`input${field('1:ans2')}`)).toHaveValue('w = matrix([2],[1])');
        run.shownAfterCheck = {ans1: await latexOf(ans1), ans2: await latexOf(ans2)};
        expect(run.shownAfterCheck.ans1.startsWith(run.start.ans1)).toBe(true);
        expect(run.shownAfterCheck.ans2.startsWith(run.start.ans2)).toBe(true);
        expect(run.shownAfterCheck.ans2).toMatch(/pmatrix/);
        // ... and after a reload of the page.
        await page.reload({waitUntil: 'domcontentloaded'});
        await ready(page, true);
        run.shownAfterReload = {ans1: await latexOf(ans1), ans2: await latexOf(ans2)};
        expect(run.shownAfterReload).toEqual(run.shownAfterCheck);
        const state = attemptState().slots['1'];
        run.stored = {ans1: state.vars.ans1, ans2: state.vars.ans2};
        expect(run.stored).toEqual(run.posted);
        await finish(page);
        run.grade = attemptState().slots['1'].fraction;
        expect(run.grade).toBe(1);
        runs.chainCasOn = run;
    });

    test('control (editor off): the rendered start goes as STACK shows it, and STACK refuses the chain', async() => {
        siteMode('0');
        try {
            await freshAttempt(page, false);
            await page.locator(`input${field('1:ans2')}`).fill(START.ans2 + ' matrix([2],[1])');
            const request = await check(page, 1, false);
            const run = {posted: {ans1: posted(request, '1:ans1'), ans2: posted(request, '1:ans2')}};
            expect(run.posted.ans1).toBe(START.ans1);
            run.validation = {ans1: await validation(page, '1:ans1'), ans2: await validation(page, '1:ans2')};
            expect(run.validation.ans1).not.toBe('');
            expect(run.validation.ans2).not.toBe('');
            runs.chainCasOff = run;
            await finish(page);
        } finally {
            siteMode('1');
        }
    });
});
