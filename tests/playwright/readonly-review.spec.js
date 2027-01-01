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
 * #112: real STACK attempts - no initial write, and the review stays native.
 *
 * The quiz (seed.php, SME_VISIBLE_CMID): slots 1 and 2 algebraic, slot 3 equiv with a prescribed
 * first line, slot 4 textarea. One attempt of its own student:
 *
 * 1. Slot 1 holds a relation system in a spelling of its own ("x+y=3 nounand x-y=1", not the
 *    editor's "(x+y=3) nounand (x-y=1)"). After Check and reload the system editor shows it; an
 *    untouched Check sends exactly that value, and the question engine stores it.
 * 2. Slot 4 holds two lines typed into the plain textarea; slot 3 keeps its first line.
 * 3. The attempt is finished. On the review page - loaded, and loaded again - the inputs are
 *    STACK's own markup: no MathQuill, no editor wrapper, no switch, nothing focusable added.
 *    What STACK renders there is recorded as an attachment of the test (the "actual review
 *    markup" the issue asks to document), and asserted: read-only or not an input at all.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const fs = require('fs');
const {env, loginAs, open, openPage, closeLeftovers, requireFixture, submitAllAndFinish,
    checkReady, moodleJsReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const STUDENT = 'sme_student21';
const STORAGE_KEY = 'local_stackmatheditor_input_method';
const SYSTEM = 'x+y=3 nounand x-y=1';

const field = (slot) => `[name$=":${slot}_ans1"]`;
const que = (slot) => `.que:has([name$=":${slot}_ans1"]), .que:has(#q${slot}), .que[id$="-${slot}"]`;

/**
 * The lines of a textarea value without the padding STACK adds.
 *
 * @param {string} value Value.
 * @returns {string[]} Lines.
 */
const trimLines = (value) => String(value).split(/\r\n?|\n/).map((l) => l.trim()).filter((l) => l !== '');

/**
 * What the question engine stored for the student's latest attempt.
 *
 * @returns {Object} attempt-state.php output.
 */
function stored() {
    return JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', STUDENT, env('SME_VISIBLE_CMID')])
        .toString());
}

/**
 * The value of one answer field in a request body (multipart or url-encoded).
 *
 * @param {import('@playwright/test').Request} request Request.
 * @param {number} slot Slot.
 * @returns {?string} Value.
 */
function posted(request, slot) {
    const body = request.postData() || '';
    const type = request.headers()['content-type'] || '';
    const boundary = (type.match(/boundary=(.+)$/) || [])[1];
    const re = new RegExp(`:${slot}_ans1$`);
    if (boundary) {
        for (const part of body.split('--' + boundary)) {
            const m = part.match(/name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/);
            if (m && re.test(m[1])) {
                return m[2].replace(/\r\n?/g, '\n');
            }
        }
        return null;
    }
    for (const [name, value] of new URLSearchParams(body)) {
        if (re.test(name)) {
            return value.replace(/\r\n?/g, '\n');
        }
    }
    return null;
}

/**
 * Wait until the editors of the attempt page are built.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function ready(page) {
    await page.locator(`.que:has(${field(1)}) .sme-toggle-input`).waitFor({state: 'attached', timeout: 60000});
    await moodleJsReady(page);
    await page.waitForTimeout(800);
}

/**
 * Press Check of a slot and return the request it sent.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @returns {Promise<import('@playwright/test').Request>} Request.
 */
async function check(page, slot) {
    const button = page.locator(`.que:has(${field(slot)}) [type="submit"][name$="-submit"]`);
    await checkReady(page, button);
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()),
        {timeout: 60000});
    const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
    await button.click();
    const request = await requested;
    await navigated;
    await ready(page);
    return request;
}

/**
 * Switch the editor of a slot on or off.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {boolean} on Editor on.
 * @returns {Promise<void>}
 */
async function editor(page, slot, on) {
    const box = page.locator(`.que:has(${field(slot)}) .sme-toggle-input`);
    if ((await box.isChecked()) !== on) {
        await page.locator(`.que:has(${field(slot)}) .sme-toggle-label`).click();
    }
    await expect(box).toBeChecked({checked: on});
}

/**
 * Type into the visible plain field of a slot.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {string} text Text; "\n" is Enter.
 * @returns {Promise<void>}
 */
async function typeVisible(page, slot, text) {
    const el = page.locator(`.que:has(${field(slot)}) ${field(slot)}`);
    await expect(el).toBeVisible();
    await el.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    const parts = text.split('\n');
    for (let i = 0; i < parts.length; i += 1) {
        if (i > 0) {
            await page.keyboard.press('Enter');
        }
        await page.keyboard.type(parts[i]);
    }
}

/**
 * What the review shows for each slot: STACK's markup, the editor's traces.
 *
 * @param {import('@playwright/test').Page} page Review page.
 * @returns {Promise<Object>} Per slot: markup and findings.
 */
async function reviewState(page) {
    return page.evaluate(() => {
        const result = {};
        document.querySelectorAll('.que.stack').forEach((q, index) => {
            const slot = index + 1;
            const inputs = Array.from(q.querySelectorAll('input[name*="_ans"], textarea[name*="_ans"]'))
                .filter((el) => el.type !== 'hidden');
            result[slot] = {
                markup: (q.querySelector('.formulation') || q).innerHTML,
                inputs: inputs.map((el) => ({
                    tag: el.tagName.toLowerCase(),
                    name: el.name,
                    type: el.getAttribute('data-stack-input-type'),
                    readonly: el.readOnly || el.hasAttribute('readonly'),
                    disabled: el.disabled,
                    hidden: el.classList.contains('sme-hidden-input'),
                    value: el.value,
                })),
                mathquill: q.querySelectorAll('.mq-editable-field, .mq-root-block').length,
                wrappers: q.querySelectorAll('.sme-equiv-wrap, .sme-mq-container, .sme-system-wrap, .sme-wrap').length,
                toggles: q.querySelectorAll('.sme-toggle-input').length,
                initialised: q.querySelectorAll('[data-sme-init]').length,
            };
        });
        return result;
    });
}

test.describe('#112: no initial write, native review', () => {
    /** @type {import('@playwright/test').Page} */
    let student;
    let attemptid = 0;

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_VISIBLE_CMID || 0), 'the visible value quiz (SME_VISIBLE_CMID)');
        student = await openPage(browser);
        await loginAs(student, STUDENT, env('SME_USER_PASS'));
    });

    test.afterAll(async() => {
        if (student) {
            await student.evaluate((key) => window.localStorage.removeItem(key), STORAGE_KEY).catch(() => undefined);
        }
        await closeLeftovers();
    });

    test('a relation system in its own spelling is sent and stored unchanged', async() => {
        const page = student;
        const cmid = env('SME_VISIBLE_CMID');
        await open(page, `/mod/quiz/view.php?id=${cmid}`);
        await page.getByRole('button',
            {name: /Attempt quiz|Re-attempt quiz|Continue your attempt|Continue the last attempt/}).click();
        const start = page.getByRole('button', {name: /Start attempt/});
        if (await start.count()) {
            await start.click();
        }
        await page.waitForURL(/attempt\.php/);
        attemptid = Number(new URL(page.url()).searchParams.get('attempt'));
        await ready(page);

        // The system typed into the plain input, then checked.
        await editor(page, 1, false);
        await typeVisible(page, 1, SYSTEM);
        let request = await check(page, 1);
        expect(posted(request, 1)).toBe(SYSTEM);
        expect(stored().slots['1'].vars.ans1).toBe(SYSTEM);

        // Editor on: built from the stored value as a system; nothing written at start.
        await editor(page, 1, true);
        await expect(page.locator(`.que:has(${field(1)}) .sme-system-row`)).toHaveCount(2);
        expect(await page.locator(field(1)).inputValue()).toBe(SYSTEM);

        // Reload with the editor on: the system editor is built at page load. Untouched Check.
        await page.reload();
        await ready(page);
        await expect(page.locator(`.que:has(${field(1)}) .sme-system-row`)).toHaveCount(2);
        expect(await page.locator(field(1)).inputValue()).toBe(SYSTEM);
        request = await check(page, 1);
        expect(posted(request, 1)).toBe(SYSTEM);
        expect(stored().slots['1'].vars.ans1).toBe(SYSTEM);
    });

    test('two lines in the textarea, then the attempt is finished', async() => {
        const page = student;
        await editor(page, 4, false);
        await typeVisible(page, 4, 'a+1\nb-2');
        const request = await check(page, 4);
        expect(posted(request, 4)).toBe('a+1\nb-2');
        // STACK stores a textarea in its own layout (padded lines): compared line by line.
        expect(trimLines(stored().slots['4'].vars.ans1)).toEqual(['a+1', 'b-2']);
        await editor(page, 4, true);

        const cmid = env('SME_VISIBLE_CMID');
        await open(page, `/mod/quiz/summary.php?attempt=${attemptid}&cmid=${cmid}`);
        await submitAllAndFinish(page);
    });

    for (const pass of ['loaded', 'reloaded']) {
        test(`review ${pass}: STACK's own markup, no editor`, async({}, testInfo) => {
            const page = student;
            await open(page, `/mod/quiz/review.php?attempt=${attemptid}`);
            if (pass === 'reloaded') {
                await page.reload();
                await page.waitForLoadState('domcontentloaded');
            }
            // The editor's bootstrap runs on the review page as well; give it time to (not) act.
            await page.waitForTimeout(2500);
            const state = await reviewState(page);
            // Kept as a file as well: the attachment goes only into the report, and the issue asks
            // for the actual review markup to be documented whatever the outcome.
            const body = JSON.stringify(state, null, 2);
            fs.writeFileSync(testInfo.outputPath(`review-markup-${pass}.json`), body);
            await testInfo.attach(`review-markup-${pass}.json`, {body, contentType: 'application/json'});

            expect(Object.keys(state).length).toBeGreaterThanOrEqual(4);
            for (const slot of Object.keys(state)) {
                const s = state[slot];
                expect(s.mathquill, `slot ${slot}: no MathQuill in the review`).toBe(0);
                expect(s.wrappers, `slot ${slot}: no editor wrapper`).toBe(0);
                expect(s.toggles, `slot ${slot}: no switch`).toBe(0);
                expect(s.initialised, `slot ${slot}: nothing initialised`).toBe(0);
                for (const input of s.inputs) {
                    expect(input.hidden, `slot ${slot}: STACK's field is not hidden`).toBe(false);
                    expect(input.readonly || input.disabled, `slot ${slot} ${input.name}: not editable`).toBe(true);
                }
            }
            // The answers are the stored ones, shown by STACK.
            const textarea = state[4].inputs.find((i) => i.tag === 'textarea');
            if (textarea) {
                expect(trimLines(textarea.value)).toEqual(['a+1', 'b-2']);
            } else {
                expect(state[4].markup).toContain('a+1');
            }
            const system = state[1].inputs.find((i) => i.tag === 'input');
            if (system) {
                expect(system.value).toBe(SYSTEM);
            }
            // Nothing of the editor took the focus.
            expect(await page.evaluate(() => !!document.activeElement.closest('.que'))).toBe(false);
        });
    }
});
