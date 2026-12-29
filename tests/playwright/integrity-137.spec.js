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
 * #137: an edit the converter cannot write yet is held as LaTeX in the editor's normal paths -
 * without any input mode - in a real quiz (seed.php, SME_INTEGRITY_CMID).
 *
 * One flow per kind of input, each through the real Moodle/STACK chain: a valid answer first, then
 * the unfinished edit (an integral without its variable, a matrix with an empty cell), Check (the
 * request, STACK's own refusal, the stored step - never the earlier valid value, never empty), a
 * saved draft (Finish attempt -> summary -> Return to attempt, no Check), a reload, the
 * correction, the grade. Slot 1: algebraic, required and allowempty
 * (tests/fixtures/stack_chain_136.xml, no mode here) - with the deliberately emptied optional input
 * as the counter-check (STACK's EMPTYANSWER, graded as such); slot 2: a plain textarea
 * (tests/fixtures/stack_textarea_137.xml); slot 3: equiv steps with sub-rows
 * (tests/fixtures/stack_equiv_lgs_127.xml).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closePage, requireFixture, submitAllAndFinish, moodleJsReady,
    checkReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 300000});

const STUDENT = 'sme_integrity_student';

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

const CHAIN = [['x+y=3', 'x-y=1'], ['2x=4', 'x-y=1'], ['x=2', 'y=1']];
const CHAIN_SENT = '(x+y=3)nounand(x-y=1)\n(2x=4)nounand(x-y=1)\n(x=2)nounand(y=1)';

/**
 * What the question engine stored and graded for the student's latest attempt.
 *
 * @returns {Object} attempt-state.php output.
 */
function attemptState() {
    const state = JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', STUDENT, env('SME_INTEGRITY_CMID')]).toString());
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
 * Wait until the editors are built.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function ready(page) {
    for (const key of ['1:ans1', '1:ans2']) {
        await page.locator(`${lineOf(key)} .mq-editable-field`).waitFor({state: 'attached', timeout: 60000});
    }
    for (const key of ['2:ans1', '3:ans1']) {
        await rowsOf(page, key).first().waitFor({state: 'attached', timeout: 60000});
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
    await open(page, `/mod/quiz/summary.php?attempt=${id}&cmid=${env('SME_INTEGRITY_CMID')}`);
    await submitAllAndFinish(page);
}

/**
 * Start a fresh attempt (finishing a running one).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function freshAttempt(page) {
    const cmid = env('SME_INTEGRITY_CMID');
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

/**
 * Type mathematics; "_n" as an index.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} text Text.
 * @returns {Promise<void>}
 */
async function typeMath(page, text) {
    const re = /_(\d+)/g;
    let last = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
        await page.keyboard.type(text.slice(last, m.index));
        await page.keyboard.type('_');
        await page.keyboard.type(m[1]);
        await page.keyboard.press('ArrowRight');
        last = m.index + m[0].length;
    }
    await page.keyboard.type(text.slice(last));
}

/**
 * The MathQuill field of a row (and sub-row) of a multi-line editor.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} key "slot:name".
 * @param {number} row Row.
 * @param {number} [sub] Sub-row.
 * @returns {import('@playwright/test').Locator} Field.
 */
const rowField = (page, key, row, sub = 0) => rowsOf(page, key).nth(row).locator('.sme-equiv-mqwrap .mq-editable-field').nth(sub);

test.describe('#137: unfinished edits in the normal paths (no input mode)', () => {
    let page;
    const runs = {};

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_INTEGRITY_CMID || 0), 'the integrity quiz (SME_INTEGRITY_CMID)');
        page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
    });

    test.afterAll(async() => {
        await test.info().attach('integrity-137-runs', {body: JSON.stringify(runs, null, 2), contentType: 'application/json'});
        await closePage(page);
    });

    test('algebraic, required and allowempty: valid -> unfinished (invalid, not EMPTYANSWER, not the earlier value) -> draft -> reload '
        + '-> corrected; emptied is EMPTYANSWER', async() => {
        await freshAttempt(page);
        const run = {};
        const ans1 = page.locator(`${lineOf('1:ans1')} .mq-editable-field`);
        const ans2 = page.locator(`${lineOf('1:ans2')} .mq-editable-field`);
        // A valid (wrong) answer first, typed: the earlier value the unfinished edit must not leave
        // behind. Wrong, so that the question stays open in interactive mode.
        await ans1.click();
        await page.keyboard.press('Control+a');
        await typeMath(page, 's=9');
        await setLatex(ans2, 'w=\\begin{pmatrix}1\\\\1\\end{pmatrix}');
        await page.waitForTimeout(300);
        let request = await check(page, 1);
        run.valid = {ans1: posted(request, '1:ans1'), ans2: posted(request, '1:ans2')};
        expect(run.valid).toEqual({ans1: 's=9', ans2: 'w=matrix([1],[1])'});

        run.typed = {
            ans1: await setLatex(ans1, 's=\\int x'),
            ans2: await setLatex(ans2, 'w=\\begin{pmatrix}2&\\\\1&3\\end{pmatrix}'),
        };
        await page.waitForTimeout(300);
        request = await check(page, 1);
        run.posted = {ans1: posted(request, '1:ans1'), ans2: posted(request, '1:ans2')};
        expect(run.posted).toEqual(run.typed);
        run.validation = {ans1: await validation(page, '1:ans1'), ans2: await validation(page, '1:ans2')};
        expect(run.validation.ans1).toMatch(REFUSED);
        expect(run.validation.ans2).toMatch(REFUSED);
        run.stored = {ans1: attemptState().slots['1'].vars.ans1, ans2: attemptState().slots['1'].vars.ans2};
        expect(run.stored).toEqual(run.posted);
        run.shownAfterCheck = {ans1: await latexOf(ans1), ans2: await latexOf(ans2)};
        expect(run.shownAfterCheck).toEqual(run.typed);

        // The keyboard's undo and redo: MathQuill has no history of its own (the editor's only undo
        // is the index rule's Ctrl+Z right after an index, not used here) - they change nothing,
        // and the input keeps the held value.
        await ans1.click();
        for (const keys of ['Control+z', 'Control+y', 'Control+Shift+z']) {
            await page.keyboard.press(keys);
        }
        await page.waitForTimeout(300);
        run.afterUndoRedo = {shown: await latexOf(ans1), value: await page.locator(`input${field('1:ans1')}`).inputValue()};
        expect(run.afterUndoRedo).toEqual({shown: run.typed.ans1, value: run.typed.ans1});

        // A draft: saved without Check, and back.
        request = await saveDraft(page);
        run.draft = {ans1: posted(request, '1:ans1'), ans2: posted(request, '1:ans2')};
        expect(run.draft).toEqual(run.typed);
        run.storedDraft = {ans1: attemptState().slots['1'].vars.ans1, ans2: attemptState().slots['1'].vars.ans2};
        expect(run.storedDraft).toEqual(run.typed);
        run.shownAfterDraft = {ans1: await latexOf(ans1), ans2: await latexOf(ans2)};
        expect(run.shownAfterDraft).toEqual(run.typed);
        await page.reload({waitUntil: 'domcontentloaded'});
        await ready(page);
        run.shownAfterReload = {ans1: await latexOf(ans1), ans2: await latexOf(ans2)};
        expect(run.shownAfterReload).toEqual(run.typed);

        // Corrected (ans1 typed), and the optional input deliberately emptied: EMPTYANSWER as usual.
        await ans1.click();
        await page.keyboard.press('Control+a');
        await typeMath(page, 's=10');
        await ans2.click();
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Backspace');
        await page.waitForTimeout(300);
        request = await check(page, 1);
        run.corrected = {ans1: posted(request, '1:ans1'), ans2: posted(request, '1:ans2')};
        expect(run.corrected).toEqual({ans1: 's=10', ans2: ''});
        run.validationCorrected = {ans1: await validation(page, '1:ans1'), ans2: await validation(page, '1:ans2')};
        expect(run.validationCorrected.ans1).not.toMatch(REFUSED);
        expect(run.validationCorrected.ans2).not.toMatch(REFUSED);
        await finish(page);
        const graded = attemptState().slots['1'];
        run.grade = graded.fraction;
        run.emptied = graded.vars.ans2;
        expect(run.emptied).toBe('');
        // prt1 right, prt2 gets STACK's EMPTYANSWER and grades it wrong (with the penalty of the
        // wrong first try): some marks, not all - the empty optional answer is graded as empty.
        expect(run.grade).toBeGreaterThan(0);
        expect(run.grade).toBeLessThan(1);
        runs.algebraic = run;
    });

    test('algebraic, R2 (re-audit 2026121800): a held answer ending in a LaTeX space survives STACK\'s trim -> reload exactly',
        async() => {
            await freshAttempt(page);
            const run = {};
            const ans1 = page.locator(`${lineOf('1:ans1')} .mq-editable-field`);
            // Real keys: "s=", "\int", space, out of both limits, "x", then "\" and space.
            await ans1.click();
            await page.keyboard.press('Control+a');
            await page.keyboard.type('s=\\int ');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.press('ArrowRight');
            await page.keyboard.type('x\\ ');
            await page.waitForTimeout(300);
            run.typed = await latexOf(ans1);
            expect(run.typed).toMatch(/\\ $/);
            let request = await check(page, 1);
            run.posted = posted(request, '1:ans1');
            // The LaTeX and the mark: it ends in no white space STACK would trim.
            expect(run.posted).toBe(run.typed + '\\,');
            run.validation = await validation(page, '1:ans1');
            expect(run.validation).toMatch(REFUSED);
            run.stored = attemptState().slots['1'].vars.ans1;
            expect(run.stored).toBe(run.posted);
            await page.reload({waitUntil: 'domcontentloaded'});
            await ready(page);
            run.shownAfterReload = await latexOf(ans1);
            expect(run.shownAfterReload).toBe(run.typed);

            await ans1.click();
            await page.keyboard.press('Control+a');
            await typeMath(page, 's=10');
            await page.waitForTimeout(300);
            request = await check(page, 1);
            run.corrected = posted(request, '1:ans1');
            expect(run.corrected).toBe('s=10');
            run.validationCorrected = await validation(page, '1:ans1');
            expect(run.validationCorrected).not.toMatch(REFUSED);
            runs.algebraicSpaceAtEnd = run;
        });

    test('plain textarea: an unfinished line stays in the list (invalid, never an empty line) -> draft -> reload -> corrected, graded',
        async() => {
            await freshAttempt(page);
            const run = {};
            await rowField(page, '2:ans1', 0).click();
            await typeMath(page, 'x=1');
            await page.locator(`${linesOf('2:ans1')} .sme-equiv-rows + button, ${linesOf('2:ans1')} .btn-outline-secondary.mt-1`)
                .first().click();
            await rowField(page, '2:ans1', 1).click();
            await page.keyboard.press('Control+a');
            await typeMath(page, 'y=2');
            await page.waitForTimeout(400);
            run.valid = await page.locator(`textarea${field('2:ans1')}`).inputValue();
            expect(run.valid).toBe('x=1\ny=2');

            run.typed = await setLatex(rowField(page, '2:ans1', 1), 'y=\\int x');
            await page.waitForTimeout(400);
            let request = await check(page, 2);
            run.posted = posted(request, '2:ans1');
            expect(run.posted).toBe('x=1\n' + run.typed);
            run.validation = await validation(page, '2:ans1');
            expect(run.validation).toMatch(REFUSED);
            expect(attemptState().slots['2'].vars.ans1).toBe(run.posted);

            request = await saveDraft(page);
            expect(posted(request, '2:ans1')).toBe(run.posted);
            expect(attemptState().slots['2'].vars.ans1).toBe(run.posted);
            await page.reload({waitUntil: 'domcontentloaded'});
            await ready(page);
            await expect(rowsOf(page, '2:ans1')).toHaveCount(2);
            run.shownAfterReload = [await latexOf(rowField(page, '2:ans1', 0)), await latexOf(rowField(page, '2:ans1', 1))];
            expect(run.shownAfterReload).toEqual(['x=1', run.typed]);

            await rowField(page, '2:ans1', 1).click();
            await page.keyboard.press('Control+a');
            await typeMath(page, 'y=2');
            await page.waitForTimeout(400);
            request = await check(page, 2);
            run.corrected = posted(request, '2:ans1');
            expect(run.corrected).toBe('x=1\ny=2');
            await finish(page);
            run.grade = attemptState().slots['2'].fraction;
            expect(run.grade).toBe(1);
            runs.textarea = run;
        });

    test('equiv sub-rows: an unfinished sub-row keeps the step\'s system (invalid) -> draft -> reload -> corrected, graded', async() => {
        await freshAttempt(page);
        const run = {};
        await rowsOf(page, '3:ans1').first().locator('.sme-equiv-mqwrap').first().click();
        for (let s = 0; s < CHAIN.length; s += 1) {
            if (s > 0) {
                await page.keyboard.press('Enter');
                await rowsOf(page, '3:ans1').nth(s).locator('.sme-equiv-mqwrap').nth(0).click();
                await page.keyboard.press('Control+a');
                await typeMath(page, CHAIN[s][0]);
                await rowsOf(page, '3:ans1').nth(s).locator('.sme-equiv-mqwrap').nth(1).click();
                await page.keyboard.press('Control+a');
                await typeMath(page, CHAIN[s][1]);
            } else {
                await typeMath(page, CHAIN[0][0]);
                await rowsOf(page, '3:ans1').first().locator('.sme-equiv-subadd').click();
                await page.keyboard.press('Control+a');
                await typeMath(page, CHAIN[0][1]);
            }
            await rowsOf(page, '3:ans1').nth(s).locator('.sme-equiv-mqwrap').nth(1).click();
        }
        await page.waitForTimeout(400);
        expect(await page.locator(`textarea${field('3:ans1')}`).inputValue()).toBe(CHAIN_SENT);

        run.typed = await setLatex(rowField(page, '3:ans1', 1, 1), 'x-y=\\int x');
        await page.waitForTimeout(400);
        let request = await check(page, 3);
        run.posted = posted(request, '3:ans1');
        const lines = CHAIN_SENT.split('\n');
        expect(run.posted).toBe([lines[0], `(2x=4)nounand(${run.typed})`, lines[2]].join('\n'));
        run.validation = await validation(page, '3:ans1');
        expect(run.validation).toMatch(REFUSED);
        expect(attemptState().slots['3'].vars.ans1).toBe(run.posted);

        request = await saveDraft(page);
        expect(posted(request, '3:ans1')).toBe(run.posted);
        await page.reload({waitUntil: 'domcontentloaded'});
        await ready(page);
        await expect(rowsOf(page, '3:ans1')).toHaveCount(3);
        await expect(rowsOf(page, '3:ans1').nth(1).locator('.sme-equiv-mqwrap')).toHaveCount(2);
        run.shownAfterReload = await latexOf(rowField(page, '3:ans1', 1, 1));
        expect(run.shownAfterReload).toBe(run.typed);

        await rowField(page, '3:ans1', 1, 1).click();
        await page.keyboard.press('Control+a');
        await typeMath(page, 'x-y=1');
        await page.waitForTimeout(400);
        request = await check(page, 3);
        run.corrected = posted(request, '3:ans1');
        expect(run.corrected).toBe(CHAIN_SENT);
        await finish(page);
        run.grade = attemptState().slots['3'].fraction;
        expect(run.grade).toBe(1);
        runs.equiv = run;
    });
});
