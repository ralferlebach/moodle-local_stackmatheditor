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
 * #135 / #136: the author's input modes in the browser, against the real STACK and Maxima.
 *
 * The quiz "SME Input Modes Quiz" (seed.php): slot 1 is tests/fixtures/stack_systems_135.xml - two
 * textarea inputs whose syntax hint holds states of an equation system with nounand, [3] and
 * [3, 3] equations, mode "systems"; slot 2 is tests/fixtures/stack_chain_136.xml - two algebraic
 * inputs whose syntax hint is the start of a calculation, "s = 3*4 - 2 =" (required) and
 * "w = matrix([4],[2]) - matrix([2],[1]) =" (allowempty), mode "chain". The modes are stored as the
 * configuration page stores them; the PRTs are the fixtures' own.
 *
 * What runs in the browser (the rest is unit/server, tests/jest/input_modes_135_136.test.js and
 * tests/unit/input_modes_135_136_cas_test.php): the rows a state gets, the textarea and the input
 * untouched at load, the request of a real Check after real typing, STACK's validation, the stored
 * step, the rows and the calculation after the reload, the grade - and the same with the editor
 * switched off for the site (the native contract, #100).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closePage, requireFixture, submitAllAndFinish, moodleJsReady,
    checkReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const STUDENT = 'sme_modes_student';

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

/**
 * What the question engine stored and graded for the student's latest attempt.
 *
 * @returns {Object} attempt-state.php output.
 */
function attemptState() {
    const state = JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', STUDENT, env('SME_MODES_CMID')]).toString());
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
            await rowsOf(page, key).first().waitFor({state: 'attached', timeout: 60000});
        }
        for (const key of ['2:ans1', '2:ans2']) {
            await page.locator(`${lineOf(key)} .mq-editable-field`).waitFor({state: 'attached', timeout: 60000});
        }
    } else {
        await page.locator(`textarea${field('1:ans1')}`).waitFor({state: 'visible', timeout: 60000});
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
    await open(page, `/mod/quiz/summary.php?attempt=${id}&cmid=${env('SME_MODES_CMID')}`);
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
    const cmid = env('SME_MODES_CMID');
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
 * Save the page as a draft, the way Moodle does without Check: "Finish attempt ..." submits the
 * form (the responses are saved as a step), the summary page, "Return to attempt".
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
    await ready(page, true);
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

/** The state of a system, finished: what the student types into the last row. */
const STATE1 = /^\(x\+y\+z ?= ?6\)nounand\(x-y ?= ?0\)nounand\(z=3\)$/;

test.describe('#135/#136 input modes', () => {
    let page;
    let previous;
    const runs = {};

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_MODES_CMID || 0), 'the input modes quiz (SME_MODES_CMID)');
        previous = siteMode('1');
        page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
    });

    test.afterAll(async() => {
        if (previous !== undefined) {
            siteMode(previous);
        }
        await test.info().attach('input-modes-runs', {body: JSON.stringify(runs, null, 2), contentType: 'application/json'});
        await closePage(page);
    });

    test('#135 systems: [3] and [3, 3] rows, nothing written at load; typed, Check, reload, stored, graded', async() => {
        await freshAttempt(page, true);
        const run = {};
        // STACK shows the author's nounand as "and"; the editor draws each state as one row with a brace.
        run.delivered = await values(page);
        expect(run.delivered['1_ans1'][0]).toMatch(/\) and \(/);
        await expect(rowsOf(page, '1:ans1')).toHaveCount(1);
        await expect(rowsOf(page, '1:ans1').nth(0).locator('.sme-equiv-mqwrap')).toHaveCount(3);
        await expect(rowsOf(page, '1:ans1').nth(0).locator('.sme-equiv-system-brace')).toHaveCount(1);
        await expect(rowsOf(page, '1:ans2')).toHaveCount(2);
        for (const row of [0, 1]) {
            await expect(rowsOf(page, '1:ans2').nth(row).locator('.sme-equiv-mqwrap')).toHaveCount(3);
        }
        // Nothing written at load (#101): every input still holds what the page was delivered with.
        for (const [name, [delivered, now]] of Object.entries(run.delivered)) {
            expect(now, name).toBe(delivered);
        }

        // The last row of the first state: "2z=6" -> "z=3"; in ans2 the last row of the second state.
        await rowsOf(page, '1:ans1').nth(0).locator('.sme-equiv-mqwrap').nth(2).click();
        await page.keyboard.press('Control+a');
        await page.keyboard.type('z=3');
        await rowsOf(page, '1:ans2').nth(1).locator('.sme-equiv-mqwrap').nth(2).click();
        await page.keyboard.press('Control+a');
        await page.keyboard.type('z=3');
        await page.waitForTimeout(400);

        const request = await check(page, 1, true);
        run.posted = {ans1: posted(request, '1:ans1'), ans2: posted(request, '1:ans2')};
        run.validation = {ans1: await validation(page, '1:ans1'), ans2: await validation(page, '1:ans2')};
        // One line per state, the editor's join without spaces (#127).
        expect(run.posted.ans1).toMatch(STATE1);
        expect(run.posted.ans2.split('\n')).toHaveLength(2);
        expect(run.posted.ans2.split('\n')[1]).toMatch(STATE1);
        expect(run.validation.ans1).not.toMatch(/spaces|Leerzeichen|invalid|ungültig/i);
        // After the reload: the same rows, the textareas as posted.
        await expect(rowsOf(page, '1:ans1')).toHaveCount(1);
        await expect(rowsOf(page, '1:ans1').nth(0).locator('.sme-equiv-mqwrap')).toHaveCount(3);
        await expect(rowsOf(page, '1:ans2')).toHaveCount(2);
        await expect(rowsOf(page, '1:ans2').nth(1).locator('.sme-equiv-mqwrap')).toHaveCount(3);
        await expect(page.locator(`textarea${field('1:ans1')}`)).toHaveValue(run.posted.ans1);
        const state = attemptState().slots['1'];
        run.stored = {ans1: state.vars.ans1, ans2: state.vars.ans2};
        expect(run.stored).toEqual(run.posted);
        await finish(page);
        run.grade = attemptState().slots['1'].fraction;
        expect(run.grade).toBe(1);
        runs.systemsOn = run;
    });

    test('#135 control (editor off): the native "and" lines are stored as typed and graded alike', async() => {
        siteMode('0');
        try {
            await freshAttempt(page, false);
            const native = '(x+y+z = 6) and (x-y = 0) and (z = 3)';
            await page.locator(`textarea${field('1:ans1')}`).fill(native);
            await page.locator(`textarea${field('1:ans2')}`).fill('(x+y+z = 6) and (x-y = 0) and (2*z = 6)\n' + native);
            const request = await check(page, 1, false);
            const run = {posted: {ans1: posted(request, '1:ans1')}};
            expect(run.posted.ans1).toBe(native);
            await finish(page);
            run.grade = attemptState().slots['1'].fraction;
            expect(run.grade).toBe(runs.systemsOn.grade);
            runs.systemsOff = run;
        } finally {
            siteMode('1');
        }
    });

    test('#136 chain: the start shown, untouched it is no answer; completed it is "first = result"; reload; grade', async() => {
        await freshAttempt(page, true);
        const run = {};
        run.delivered = await values(page);
        expect(run.delivered['2_ans1']).toEqual(['s = 3*4 - 2 =', 's = 3*4 - 2 =']);
        expect(run.delivered['2_ans2'][1]).toBe('w = matrix([4],[2]) - matrix([2],[1]) =');
        await expect(page.locator(`${lineOf('2:ans1')} .sme-chain-hint`)).toHaveCount(1);
        await expect(page.locator(`${lineOf('2:ans1')} .mq-editable-field`)).toContainText('s');

        // Untouched: both inputs go as no answer - required: STACK asks for one, nothing graded.
        let request = await check(page, 2, true);
        run.untouched = {ans1: posted(request, '2:ans1'), ans2: posted(request, '2:ans2')};
        expect(run.untouched).toEqual({ans1: '', ans2: ''});
        // STACK renders the blank inputs with the start again; the editor shows it again.
        run.afterUntouched = await values(page);
        expect(run.afterUntouched['2_ans1'][1]).toBe('s = 3*4 - 2 =');

        // The result after the start.
        await page.locator(`${lineOf('2:ans1')} .mq-editable-field`).click();
        await page.keyboard.press('End');
        await page.keyboard.type('10');
        await page.waitForTimeout(300);
        await expect(page.locator(`input${field('2:ans1')}`)).toHaveValue('s = 10');
        request = await check(page, 2, true);
        run.posted = {ans1: posted(request, '2:ans1'), ans2: posted(request, '2:ans2')};
        expect(run.posted).toEqual({ans1: 's = 10', ans2: ''});
        run.validation = await validation(page, '2:ans1');
        expect(run.validation).not.toMatch(/invalid|ungültig/i);
        // After the reload: the whole calculation in the editor, the input as STACK stored it.
        await expect(page.locator(`input${field('2:ans1')}`)).toHaveValue('s = 10');
        run.shown = await page.locator(`${lineOf('2:ans1')} .mq-editable-field`).innerText();
        expect(run.shown.replace(/\s+/g, '')).toMatch(/s=3.*4.*2=10/);
        const state = attemptState().slots['2'];
        run.stored = {ans1: state.vars.ans1, ans2: state.vars.ans2 === undefined ? null : state.vars.ans2};
        expect(run.stored.ans1).toBe('s = 10');
        await finish(page);
        // ans1 right (1 of 2 marks), ans2 STACK's empty answer (allowempty), graded by its PRT: 0.
        run.grade = attemptState().slots['2'].fraction;
        expect(run.grade).toBeCloseTo(0.5, 6);
        runs.chainOn = run;
    });

    test('#136 control (editor off): the untouched start goes as STACK shows it, and STACK refuses it', async() => {
        siteMode('0');
        try {
            await freshAttempt(page, false);
            const request = await check(page, 2, false);
            const run = {posted: {ans1: posted(request, '2:ans1')}};
            expect(run.posted.ans1).toBe('s = 3*4 - 2 =');
            run.validation = await validation(page, '2:ans1');
            expect(run.validation).not.toBe('');
            runs.chainOff = run;
            await finish(page);
        } finally {
            siteMode('1');
        }
    });

    /**
     * Write LaTeX into a MathQuill field through its own API (as MathQuill does for a typed
     * command): the editor's edit handler, conversion and sync run as for typing.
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

    // STACK refuses a backslash in any answer (illegalcaschars).
    const REFUSED = /not allowed|nicht (erlaubt|zulässig)/i;

    test('F9-1 (re-audit 2026121506): an unfinished result is invalid in STACK, never empty; reload; corrected it is graded',
        async() => {
            await freshAttempt(page, true);
            const run = {};
            const ans1 = page.locator(`${lineOf('2:ans1')} .mq-editable-field`);
            const ans2 = page.locator(`${lineOf('2:ans2')} .mq-editable-field`);
            // ans1 (required): an integral without its variable after the start; ans2 (allowempty):
            // a matrix with an empty cell after the start.
            const start1 = await latexOf(ans1);
            const start2 = await latexOf(ans2);
            run.typed = {
                ans1: await setLatex(ans1, start1 + '\\int x'),
                ans2: await setLatex(ans2, start2 + '\\begin{pmatrix}2&\\\\1&3\\end{pmatrix}'),
            };
            await page.waitForTimeout(300);
            run.local = await page.locator(`${lineOf('2:ans1')} ~ .sme-local-validation, ${lineOf('2:ans1')} .sme-local-validation`)
                .allInnerTexts();
            let request = await check(page, 2, true);
            run.posted = {ans1: posted(request, '2:ans1'), ans2: posted(request, '2:ans2')};
            expect(run.posted.ans1).toBe(run.typed.ans1);
            expect(run.posted.ans2).toBe(run.typed.ans2);
            expect(run.posted.ans2).not.toBe('');
            run.validation = {ans1: await validation(page, '2:ans1'), ans2: await validation(page, '2:ans2')};
            expect(run.validation.ans1).toMatch(REFUSED);
            expect(run.validation.ans2).toMatch(REFUSED);
            // Stored as sent; after the reload the editor shows it as typed, the input holds it.
            let state = attemptState().slots['2'];
            run.stored = {ans1: state.vars.ans1, ans2: state.vars.ans2};
            expect(run.stored).toEqual(run.posted);
            run.shownAfterReload = {ans1: await latexOf(ans1), ans2: await latexOf(ans2)};
            expect(run.shownAfterReload).toEqual(run.typed);
            await expect(page.locator(`input${field('2:ans2')}`)).toHaveValue(run.posted.ans2);

            // Corrected: typed by keyboard in ans1 (the integral's variable), the matrix completed.
            await setLatex(ans1, start1 + '10');
            await ans1.click();
            await page.keyboard.press('End');
            await page.keyboard.press('Backspace');
            await page.keyboard.type('0');
            await setLatex(ans2, start2 + '\\begin{pmatrix}2\\\\1\\end{pmatrix}');
            await page.waitForTimeout(300);
            request = await check(page, 2, true);
            run.corrected = {ans1: posted(request, '2:ans1'), ans2: posted(request, '2:ans2')};
            expect(run.corrected).toEqual({ans1: 's = 10', ans2: 'w = matrix([2],[1])'});
            await finish(page);
            state = attemptState().slots['2'];
            run.grade = state.fraction;
            expect(run.grade).toBe(1);
            runs.chainHeld = run;
        });

    test('F8-1 (re-audit 2026121506): a system row the editor cannot write yet keeps the system invalid; reload; corrected',
        async() => {
            await freshAttempt(page, true);
            const run = {};
            const row = (key, r, f) => rowsOf(page, key).nth(r).locator('.sme-equiv-mqwrap .mq-editable-field').nth(f);
            run.typed = await setLatex(row('1:ans1', 0, 1), 'x-y=\\begin{pmatrix}1&\\\\2&3\\end{pmatrix}');
            await page.waitForTimeout(400);
            let request = await check(page, 1, true);
            run.posted = posted(request, '1:ans1');
            // Three rows in one line; the middle one as its LaTeX - not the shortened system.
            expect(run.posted.split('nounand')).toHaveLength(3);
            expect(run.posted).toContain('(' + run.typed + ')');
            run.validation = await validation(page, '1:ans1');
            expect(run.validation).toMatch(REFUSED);
            expect(attemptState().slots['1'].vars.ans1).toBe(run.posted);
            // After the reload: one state, three rows, the middle row as typed.
            await expect(rowsOf(page, '1:ans1')).toHaveCount(1);
            await expect(rowsOf(page, '1:ans1').nth(0).locator('.sme-equiv-mqwrap')).toHaveCount(3);
            run.shownAfterReload = await latexOf(row('1:ans1', 0, 1));
            expect(run.shownAfterReload).toBe(run.typed);

            // Corrected by typing; the last rows as in the first test: graded.
            await row('1:ans1', 0, 1).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('x-y=0');
            await row('1:ans1', 0, 2).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('z=3');
            await row('1:ans2', 1, 2).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('z=3');
            await page.waitForTimeout(400);
            request = await check(page, 1, true);
            run.corrected = posted(request, '1:ans1');
            expect(run.corrected).toMatch(STATE1);
            await finish(page);
            run.grade = attemptState().slots['1'].fraction;
            expect(run.grade).toBe(1);
            runs.systemsHeld = run;
        });

    test('#135 AK03 (re-audit 2026121701): a row typed into "y" keeps the three rows - Check, reload, draft, correction',
        async() => {
            await freshAttempt(page, true);
            const run = {};
            const row = (f) => rowsOf(page, '1:ans1').nth(0).locator('.sme-equiv-mqwrap .mq-editable-field').nth(f);
            // The student deletes the equality of the middle row while editing: "y" is left.
            await row(1).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('y');
            await page.waitForTimeout(400);
            let request = await check(page, 1, true);
            run.posted = posted(request, '1:ans1');
            const parts = run.posted.split('nounand');
            expect(parts).toHaveLength(3);
            expect(parts[1]).toContain('\\');
            run.validation = await validation(page, '1:ans1');
            expect(run.validation).toMatch(REFUSED);
            expect(attemptState().slots['1'].vars.ans1).toBe(run.posted);
            await expect(rowsOf(page, '1:ans1')).toHaveCount(1);
            await expect(rowsOf(page, '1:ans1').nth(0).locator('.sme-equiv-mqwrap')).toHaveCount(3);
            run.shownAfterCheck = await latexOf(row(1));
            expect(run.shownAfterCheck).toBe('y');

            // Further on, then a draft (no Check): "y=2=3", still not one equation.
            await row(1).click();
            await page.keyboard.press('End');
            await page.keyboard.type('=2=3');
            await page.waitForTimeout(400);
            request = await saveDraft(page);
            run.draft = posted(request, '1:ans1');
            expect(run.draft.split('nounand')).toHaveLength(3);
            expect(attemptState().slots['1'].vars.ans1).toBe(run.draft);
            await page.reload({waitUntil: 'domcontentloaded'});
            await ready(page, true);
            await expect(rowsOf(page, '1:ans1').nth(0).locator('.sme-equiv-mqwrap')).toHaveCount(3);
            run.shownAfterReload = await latexOf(row(1));
            expect(run.shownAfterReload).toBe('y=2=3');

            // Corrected: the state of the first test, graded.
            await row(1).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('x-y=0');
            await row(2).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('z=3');
            await rowsOf(page, '1:ans2').nth(1).locator('.sme-equiv-mqwrap').nth(2).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('z=3');
            await page.waitForTimeout(400);
            request = await check(page, 1, true);
            run.corrected = posted(request, '1:ans1');
            expect(run.corrected).toMatch(STATE1);
            await finish(page);
            run.grade = attemptState().slots['1'].fraction;
            expect(run.grade).toBe(1);
            runs.systemsRoundTrip = run;
        });

    test('#135 R1/R2 (re-audit 2026121800): "and" typed after an integral and a LaTeX space at the end keep the rows exactly',
        async() => {
            await freshAttempt(page, true);
            const run = {};
            const row = (f) => rowsOf(page, '1:ans1').nth(0).locator('.sme-equiv-mqwrap .mq-editable-field').nth(f);
            // R1: the letters "and" typed after an integral in the middle row (real keys: "\int",
            // space, out of both limits, "and").
            await row(1).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('y=\\int ');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.type('and');
            await page.waitForTimeout(400);
            run.typedR1 = await latexOf(row(1));
            expect(run.typedR1).toMatch(/\\int.*and$/);
            let request = await check(page, 1, true);
            run.posted = posted(request, '1:ans1');
            expect(run.posted.split(')nounand(')).toHaveLength(3);
            run.validation = await validation(page, '1:ans1');
            expect(run.validation).toMatch(REFUSED);
            expect(attemptState().slots['1'].vars.ans1).toBe(run.posted);
            await page.reload({waitUntil: 'domcontentloaded'});
            await ready(page, true);
            await expect(rowsOf(page, '1:ans1').nth(0).locator('.sme-equiv-mqwrap')).toHaveCount(3);
            run.shownAfterReloadR1 = await latexOf(row(1));
            expect(run.shownAfterReloadR1).toBe(run.typedR1);

            // R2: the row ends in a LaTeX space ("\" and space); a draft, STACK trims the value.
            await row(1).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('y=\\int ');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.type('x\\ ');
            await page.waitForTimeout(400);
            run.typedR2 = await latexOf(row(1));
            expect(run.typedR2).toMatch(/\\ $/);
            request = await saveDraft(page);
            run.draft = posted(request, '1:ans1');
            expect(run.draft.split(')nounand(')).toHaveLength(3);
            expect(attemptState().slots['1'].vars.ans1).toBe(run.draft);
            await page.reload({waitUntil: 'domcontentloaded'});
            await ready(page, true);
            await expect(rowsOf(page, '1:ans1').nth(0).locator('.sme-equiv-mqwrap')).toHaveCount(3);
            run.shownAfterReloadR2 = await latexOf(row(1));
            expect(run.shownAfterReloadR2).toBe(run.typedR2);

            // Corrected: the state of the first test, graded.
            await row(1).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('x-y=0');
            await row(2).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('z=3');
            await rowsOf(page, '1:ans2').nth(1).locator('.sme-equiv-mqwrap').nth(2).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('z=3');
            await page.waitForTimeout(400);
            request = await check(page, 1, true);
            run.corrected = posted(request, '1:ans1');
            expect(run.corrected).toMatch(STATE1);
            await finish(page);
            run.grade = attemptState().slots['1'].fraction;
            expect(run.grade).toBe(1);
            runs.systemsHeldEdges = run;
        });

    test('#136 AK04 (re-audit 2026121701): the keyboard\'s undo/redo and a draft keep the held calculation', async() => {
        await freshAttempt(page, true);
        const run = {};
        const ans1 = page.locator(`${lineOf('2:ans1')} .mq-editable-field`);
        const start = await latexOf(ans1);
        run.typed = await setLatex(ans1, start + '\\int x');
        await page.waitForTimeout(300);
        // MathQuill keeps no history and the editor's only undo (the index rule's Ctrl+Z right
        // after an index) is not in play: the keys change nothing, the input keeps the held value.
        await ans1.click();
        for (const keys of ['Control+z', 'Control+y', 'Control+Shift+z']) {
            await page.keyboard.press(keys);
        }
        await page.waitForTimeout(300);
        run.afterUndoRedo = {shown: await latexOf(ans1), value: await page.locator(`input${field('2:ans1')}`).inputValue()};
        expect(run.afterUndoRedo).toEqual({shown: run.typed, value: run.typed});
        const request = await saveDraft(page);
        run.draft = posted(request, '2:ans1');
        expect(run.draft).toBe(run.typed);
        run.stored = attemptState().slots['2'].vars.ans1;
        expect(run.stored).toBe(run.typed);
        run.shownAfterDraft = await latexOf(ans1);
        expect(run.shownAfterDraft).toBe(run.typed);
        runs.chainDraftUndo = run;
    });
});

