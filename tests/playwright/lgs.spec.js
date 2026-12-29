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
 * #127: equation systems in STACK's multi-line inputs, in the browser.
 *
 * Slot 1 is LGS-01 a) (tests/fixtures/stack_lgs_127.xml): two textarea inputs with the original
 * input settings and grading library (lgs_tomat). A textarea answer is STACK's list - one line,
 * one element - so the editor writes one row per equation. Slot 2 is an equivalence chain whose
 * steps are equation systems (tests/fixtures/stack_equiv_lgs_127.xml): there a step is one
 * conjunction, written "(e1)nounand(e2)".
 *
 * Real keyboard input (indices with "_" and the right arrow, Enter, the row "+"), the real Check
 * and Finish; the hidden textareas are only read. Compared with the editor switched off (the same
 * lines typed into STACK's textarea): the request, STACK's validation, the stored step and the
 * grade. Also: the spelling of older builds (one line, spaced nounand) stored and mounted again,
 * unfinished lines, an explicit conjunction, switch off/on, reload, the question fragment
 * replaced, and the review.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closePage, requireFixture, submitAllAndFinish, moodleJsReady,
    checkReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const STUDENT = 'sme_lgs_student';

/** The textarea of an input: "1:ans1", "1:ans2", "2:ans1". */
const field = (key) => {
    const [slot, name] = key.split(':');
    return `textarea[name$=":${slot}_${name}"]`;
};
/** The editor of an input (inserted right before the textarea). */
const editorOf = (key) => `.sme-equiv-wrap:has(+ ${field(key)})`;
/** The rows of an input's editor. */
const rowsOf = (page, key) => page.locator(`${editorOf(key)} .sme-equiv-row`);

/**
 * What the question engine stored and graded for the student's latest attempt.
 *
 * @returns {Object} attempt-state.php output.
 */
function attemptState() {
    const state = JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', STUDENT, env('SME_LGS_CMID')]).toString());
    // The step stores the textarea as the browser posted it, with CRLF line breaks.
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
        for (const key of ['1:ans1', '1:ans2', '2:ans1']) {
            await rowsOf(page, key).first().waitFor({state: 'attached', timeout: 60000});
        }
    } else {
        await page.locator(field('1:ans1')).waitFor({state: 'visible', timeout: 60000});
    }
    await page.waitForTimeout(500);
}

/**
 * Start a fresh attempt (finishing a running one).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {boolean} on Editor on.
 * @returns {Promise<void>}
 */
async function freshAttempt(page, on) {
    const cmid = env('SME_LGS_CMID');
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
 * Submit all and finish the open attempt; the review page stays open.
 *
 * @param {import('@playwright/test').Page} page Page on the attempt.
 * @returns {Promise<void>}
 */
async function finish(page) {
    const id = new URL(page.url()).searchParams.get('attempt');
    await open(page, `/mod/quiz/summary.php?attempt=${id}&cmid=${env('SME_LGS_CMID')}`);
    await submitAllAndFinish(page);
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
    const button = page.locator(`.que:has([name$=":${slot}_-submit"]) [type="submit"][name$=":${slot}_-submit"]`);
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
 * Type a formula with the keyboard into the focused MathQuill field: "x_1" types "_", the digits
 * and the right arrow out of the index, everything else key by key.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} text Formula.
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
 * Click into a row (and sub-row) of an input's editor.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} key "slot:name".
 * @param {number} row Row, from 0.
 * @param {number} [sub] Sub-row, from 0.
 * @returns {Promise<void>}
 */
async function focusRow(page, key, row, sub = 0) {
    await rowsOf(page, key).nth(row).locator('.sme-equiv-mqwrap').nth(sub).click();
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

/** LGS-01 a): the step after eliminating the first column, and an echelon form. */
const STEP = ['x_1+2x_2-x_3=1', 'x_2+3x_3+x_4=2', '3x_2+3x_3+2x_4=3'];
const ECHELON = ['x_1+2x_2-x_3=1', 'x_2+3x_3+x_4=2', '-6x_3-x_4=-3'];
/** The equivalence chain, step by step, each step one system. */
const CHAIN = [['x+y=3', 'x-y=1'], ['2x=4', 'x-y=1'], ['x=2', 'y=1']];
const CHAIN_SENT = '(x+y=3)nounand(x-y=1)\n(2x=4)nounand(x-y=1)\n(x=2)nounand(y=1)';

test.describe('#127 LGS in textarea and equiv inputs', () => {
    let page;
    let previous;
    const runs = {};

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_LGS_CMID || 0), 'the LGS quiz (SME_LGS_CMID)');
        previous = siteMode('1');
        page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
    });

    test.afterAll(async() => {
        if (previous !== undefined) {
            siteMode(previous);
        }
        await test.info().attach('lgs-127-runs', {body: JSON.stringify(runs, null, 2), contentType: 'application/json'});
        await closePage(page);
    });

    test('keyboard: one equation per row is one list element; Check, reload and grade (editor on)', async() => {
        await freshAttempt(page, true);
        // ans1 with Enter between the equations.
        await focusRow(page, '1:ans1', 0);
        for (let i = 0; i < STEP.length; i += 1) {
            if (i > 0) {
                // Enter opens a copy of the row (#130); the student types over it.
                await page.keyboard.press('Enter');
                await page.keyboard.press('Control+a');
            }
            await typeMath(page, STEP[i]);
        }
        // ans2 with the row "+" between the equations.
        await focusRow(page, '1:ans2', 0);
        for (let i = 0; i < ECHELON.length; i += 1) {
            if (i > 0) {
                await rowsOf(page, '1:ans2').nth(i - 1).locator('.sme-equiv-subadd').click();
                await page.keyboard.press('Control+a');
            }
            await typeMath(page, ECHELON[i]);
        }
        await expect(page.locator(`${editorOf('1:ans1')} .sme-equiv-system-brace`)).toHaveCount(0);
        await expect(page.locator(`${editorOf('1:ans2')} .sme-equiv-system-brace`)).toHaveCount(0);
        await page.waitForTimeout(400);
        await expect(page.locator(field('1:ans1'))).toHaveValue(STEP.join('\n'));
        await expect(page.locator(field('1:ans2'))).toHaveValue(ECHELON.join('\n'));

        const request = await check(page, 1, true);
        const run = {
            posted: {ans1: posted(request, '1:ans1'), ans2: posted(request, '1:ans2')},
            validation: {ans1: await validation(page, '1:ans1'), ans2: await validation(page, '1:ans2')},
        };
        expect(run.posted).toEqual({ans1: STEP.join('\n'), ans2: ECHELON.join('\n')});
        expect(run.validation.ans1).not.toMatch(/spaces|Leerzeichen/i);
        // After Check (a reload): one row per equation, no sub-rows, the textarea untouched.
        await expect(rowsOf(page, '1:ans1')).toHaveCount(3);
        await expect(page.locator(`${editorOf('1:ans1')} .sme-equiv-line`)).toHaveCount(3);
        await expect(page.locator(field('1:ans1'))).toHaveValue(STEP.join('\n'));
        const state = attemptState().slots['1'];
        run.stored = {ans1: state.vars.ans1, ans2: state.vars.ans2};
        expect(run.stored).toEqual(run.posted);
        await finish(page);
        run.grade = attemptState().slots['1'].fraction;
        expect(run.grade).toBe(1);
        runs.on = run;
    });

    test('control: the same lines typed into STACK\'s textarea (editor off) - same request, store, grade', async() => {
        siteMode('0');
        try {
            await freshAttempt(page, false);
            await page.locator(field('1:ans1')).fill(STEP.join('\n'));
            await page.locator(field('1:ans2')).fill(ECHELON.join('\n'));
            const request = await check(page, 1, false);
            const run = {posted: {ans1: posted(request, '1:ans1'), ans2: posted(request, '1:ans2')}};
            const state = attemptState().slots['1'];
            run.stored = {ans1: state.vars.ans1, ans2: state.vars.ans2};
            await finish(page);
            run.grade = attemptState().slots['1'].fraction;
            runs.off = run;
            expect(run.posted).toEqual(runs.on.posted);
            expect(run.stored).toEqual(runs.on.stored);
            expect(run.grade).toBe(runs.on.grade);
        } finally {
            siteMode('1');
        }
    });

    test('a one-line system of build 2026121400 stays one entry: mounted, switched, replaced, untouched', async() => {
        const old = '(x_1+2x_2-x_3=1) nounand (x_2+3x_3+x_4=2) nounand (3x_2+3x_3+2x_4=3)';
        // Stored as the older editor stored it: typed into the textarea with the editor off.
        siteMode('0');
        try {
            await freshAttempt(page, false);
            await page.locator(field('1:ans1')).fill(old);
            await check(page, 1, false);
            runs.legacy = {validationOff: await validation(page, '1:ans1')};
        } finally {
            siteMode('1');
        }
        await page.reload({waitUntil: 'domcontentloaded'});
        await ready(page, true);
        // One row, drawn as the conjunction it is; the stored text is not rewritten at mount.
        await expect(rowsOf(page, '1:ans1')).toHaveCount(1);
        await expect(page.locator(`${editorOf('1:ans1')} .sme-equiv-line`)).toHaveCount(1);
        await expect(page.locator(field('1:ans1'))).toHaveValue(old);
        // Switch off and on.
        const box = page.locator(`${editorOf('1:ans1')} .sme-toggle-input`);
        await page.locator(`${editorOf('1:ans1')} .sme-toggle-label`).click();
        await expect(box).not.toBeChecked();
        await page.locator(`${editorOf('1:ans1')} .sme-toggle-label`).click();
        await expect(box).toBeChecked();
        await expect(page.locator(field('1:ans1'))).toHaveValue(old);
        // The question fragment replaced, as a consumer that swaps fragments does.
        await page.evaluate(async() => {
            const html = await (await fetch(window.location.href, {credentials: 'same-origin'})).text();
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const fresh = doc.querySelectorAll('.que');
            document.querySelectorAll('.que').forEach((que, i) => que.replaceWith(document.importNode(fresh[i], true)));
        });
        await ready(page, true);
        await expect(page.locator(field('1:ans1'))).toHaveValue(old);
        // Check without a change sends the stored text: no silent split into three entries.
        const request = await check(page, 1, true);
        expect(posted(request, '1:ans1')).toBe(old);
        runs.legacy.validationOn = await validation(page, '1:ans1');
        expect(runs.legacy.validationOn).toBe(runs.legacy.validationOff);
        expect(attemptState().slots['1'].vars.ans1).toBe(old);
    });

    test('an unfinished line stays a row and is STACK\'s to judge; an explicit "and" is one entry', async() => {
        await freshAttempt(page, true);
        await focusRow(page, '1:ans1', 0);
        await typeMath(page, STEP[0]);
        await page.keyboard.press('Enter');
        await page.keyboard.press('Control+a');
        await typeMath(page, 'x_2+');
        await focusRow(page, '1:ans2', 0);
        // A conjunction typed on purpose: "\land" is MathQuill's command for the and sign.
        await typeMath(page, 'x_1=1');
        await page.keyboard.type('\\land ');
        await typeMath(page, 'x_2=2');
        await page.waitForTimeout(400);
        const request = await check(page, 1, true);
        expect(posted(request, '1:ans1')).toBe(`${STEP[0]}\nx_2+`);
        expect(posted(request, '1:ans2')).toBe('x_1=1 and x_2=2');
        await expect(rowsOf(page, '1:ans1')).toHaveCount(2);
        await expect(rowsOf(page, '1:ans2')).toHaveCount(1);
        const v = await validation(page, '1:ans1');
        expect(v).not.toBe('');
        expect(v).not.toMatch(/=\s*0\b/);
        runs.unfinished = {ans1: posted(request, '1:ans1'), ans2: posted(request, '1:ans2'), validation: v};
        // The unfinished row can be finished in place.
        await focusRow(page, '1:ans1', 1);
        await page.keyboard.press('End');
        await typeMath(page, '3x_3+x_4=2');
        await page.waitForTimeout(400);
        await expect(page.locator(field('1:ans1'))).toHaveValue(`${STEP[0]}\nx_2+3x_3+x_4=2`);
    });

    test('equiv: every step one system, implied products included; valid, kept after reload, graded', async() => {
        await freshAttempt(page, true);
        await focusRow(page, '2:ans1', 0);
        for (let s = 0; s < CHAIN.length; s += 1) {
            if (s > 0) {
                // Enter copies the step with its system; the student replaces the first relation.
                await page.keyboard.press('Enter');
                await focusRow(page, '2:ans1', s, 0);
                await page.keyboard.press('Control+a');
                await typeMath(page, CHAIN[s][0]);
                await focusRow(page, '2:ans1', s, 1);
                await page.keyboard.press('Control+a');
                await typeMath(page, CHAIN[s][1]);
            } else {
                await typeMath(page, CHAIN[0][0]);
                await rowsOf(page, '2:ans1').first().locator('.sme-equiv-subadd').click();
                await page.keyboard.press('Control+a');
                await typeMath(page, CHAIN[0][1]);
            }
            await focusRow(page, '2:ans1', s, 1);
        }
        await page.waitForTimeout(400);
        await expect(page.locator(field('2:ans1'))).toHaveValue(CHAIN_SENT);
        const request = await check(page, 2, true);
        expect(posted(request, '2:ans1')).toBe(CHAIN_SENT);
        const v = await validation(page, '2:ans1');
        expect(v).not.toMatch(/spaces|Leerzeichen/i);
        await expect(rowsOf(page, '2:ans1')).toHaveCount(3);
        await expect(page.locator(`${editorOf('2:ans1')} .sme-equiv-system-brace`)).toHaveCount(3);
        await page.reload({waitUntil: 'domcontentloaded'});
        await ready(page, true);
        await expect(page.locator(`${editorOf('2:ans1')} .sme-equiv-line`)).toHaveCount(6);
        await expect(page.locator(field('2:ans1'))).toHaveValue(CHAIN_SENT);
        await finish(page);
        const graded = attemptState().slots['2'];
        expect(graded.vars.ans1).toBe(CHAIN_SENT);
        expect(graded.fraction).toBe(1);
        runs.equiv = {posted: CHAIN_SENT, validation: v, fraction: graded.fraction};
    });

    test('equiv control: the spaced spelling of older builds is refused by STACK itself (illegal spaces)', async() => {
        siteMode('0');
        try {
            await freshAttempt(page, false);
            await page.locator(field('2:ans1')).fill('(x+y=3) nounand (2x-y=0)');
            await check(page, 2, false);
            const spaced = await validation(page, '2:ans1');
            await page.locator(field('2:ans1')).fill('(x+y=3)nounand(2x-y=0)');
            await check(page, 2, false);
            const joined = await validation(page, '2:ans1');
            runs.equivControl = {spaced, joined};
            expect(spaced).toMatch(/spaces|Leerzeichen/i);
            expect(joined).not.toMatch(/spaces|Leerzeichen/i);
            await finish(page);
        } finally {
            siteMode('1');
        }
    });

    test('#131 algebraic: a ± pair with an implied product - no spaces at the join; valid, stored, reloaded, graded',
        async() => {
            // Slot 3: an algebraic input with insertstars 1, teacher answer (2*x=4) nounor (2*x=-4).
            const input = page.locator('input[name$=":3_ans1"]');
            const que = page.locator('.que:has(input[name$=":3_ans1"])');
            const sent = '(2x=4)nounor(2x=-4)';
            await freshAttempt(page, true);
            await que.locator('.mq-editable-field').first().click();
            await page.keyboard.type('2x=');
            await que.locator('.sme-tb-btn').filter({hasText: /^±$/}).first().click();
            await page.keyboard.type('4');
            await expect(input).toHaveValue(sent);
            const request = await check(page, 3, true);
            expect(posted(request, '3:ans1')).toBe(sent);
            const v = await validation(page, '3:ans1');
            expect(v).not.toMatch(/spaces|Leerzeichen|missing|fehlen/i);
            // Reloaded: the stored pair is shown as one ± again, and nothing is written over it.
            await page.reload({waitUntil: 'domcontentloaded'});
            await ready(page, true);
            await expect(input).toHaveValue(sent);
            const shown = await page.evaluate(() => {
                const el = document.querySelector('.que:has(input[name$=":3_ans1"]) .mq-editable-field');
                return window.MathQuill.getInterface(2)(el).latex();
            });
            expect(shown).toMatch(/\\pm/);
            await finish(page);
            const graded = attemptState().slots['3'];
            expect(graded.vars.ans1).toBe(sent);
            expect(graded.fraction).toBe(1);
            runs.algebraic131 = {posted: sent, validation: v, shown, fraction: graded.fraction};
        });

    test('#131 algebraic control (editor off): the same answer typed is stored and graded alike; the spaced spelling is refused',
        async() => {
            const input = page.locator('input[name$=":3_ans1"]');
            siteMode('0');
            try {
                await freshAttempt(page, false);
                await input.fill('(2x=4) nounor (2x=-4)');
                await check(page, 3, false);
                const spaced = await validation(page, '3:ans1');
                await input.fill('(2x=4)nounor(2x=-4)');
                const request = await check(page, 3, false);
                const joined = await validation(page, '3:ans1');
                expect(posted(request, '3:ans1')).toBe('(2x=4)nounor(2x=-4)');
                runs.algebraic131Control = {spaced, joined};
                expect(spaced).toMatch(/spaces|Leerzeichen/i);
                expect(joined).not.toMatch(/spaces|Leerzeichen/i);
                await finish(page);
                const graded = attemptState().slots['3'];
                expect(graded.vars.ans1).toBe('(2x=4)nounor(2x=-4)');
                expect(graded.fraction).toBe(1);
            } finally {
                siteMode('1');
            }
        });

    test('review: STACK\'s own read-only lines (#112), the stored answer unchanged', async() => {
        await freshAttempt(page, true);
        await focusRow(page, '1:ans1', 0);
        await typeMath(page, STEP[0]);
        await page.keyboard.press('Enter');
        await page.keyboard.press('Control+a');
        await typeMath(page, STEP[1]);
        await page.waitForTimeout(400);
        await check(page, 1, true);
        await finish(page);
        // The review page: STACK's read-only textarea, no editor over it.
        await expect(page.locator(field('1:ans1'))).toHaveCount(1);
        await expect(page.locator('.sme-equiv-wrap')).toHaveCount(0);
        expect(attemptState().slots['1'].vars.ans1).toBe(`${STEP[0]}\n${STEP[1]}`);
    });
});
