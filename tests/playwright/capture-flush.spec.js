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
 * #100 DoD: what the capture-phase flush does to the visible answer, recorded at three points.
 *
 * The real editor widget, the real switch and a real click on Check. The value of the STACK input
 * is read
 * - before the flush: a capture listener on window, which runs before the bridge's listener on
 *   document, on pointerdown and on click;
 * - after the flush: a listener on the Check button itself (target phase, after every capture
 *   listener);
 * - in the request: the processattempt POST body.
 * Single line (slot 2) and multi-line (slot 3, equiv), each: the editor holds an old answer, the
 * student switches it off, types a new answer into the visible field and presses Check.
 *
 * The three values must all be the visible answer. The record is attached to the test result
 * (capture-flush-<slot>.json); run against the build of the #100 report it shows the flush
 * writing the old editor answer over the visible one (docs/REVIEW for the A/B run). With
 * SME_CAPTURE_RECORD_ONLY=1 the test records without asserting - only for that A/B run.
 *
 * Quiz: SME_VISIBLE_CMID (slot 2 algebraic, slot 3 equiv).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closeLeftovers, requireFixture, moodleJsReady, checkReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const STUDENT = 'sme_student30';
const RECORD_ONLY = process.env.SME_CAPTURE_RECORD_ONLY === '1';
const field = (slot) => `[name$=":${slot}_ans1"]`;
const que = (slot) => `.que:has(${field(slot)})`;
const norm = (s) => String(s === null || s === undefined ? '' : s).replace(/\r\n/g, '\n').split('\n')
    .map((l) => l.replace(/\s+/g, '')).filter((l) => l).join('\n');

/**
 * The value of a slot's answer in a request body (urlencoded or multipart).
 *
 * @param {import('@playwright/test').Request} request Request.
 * @param {number} slot Slot.
 * @returns {?string} Value.
 */
function posted(request, slot) {
    const body = request.postData() || '';
    const multipart = body.match(new RegExp(`name="[^"]*:${slot}_ans1"\\r\\n\\r\\n([\\s\\S]*?)\\r\\n--`));
    if (multipart) {
        return multipart[1];
    }
    for (const pair of body.split('&')) {
        const [name, value] = pair.split('=').map((p) => decodeURIComponent((p || '').replace(/\+/g, ' ')));
        if (new RegExp(`:${slot}_ans1$`).test(name)) {
            return value;
        }
    }
    return null;
}

/**
 * Start a new attempt of the visible-value quiz.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function attempt(page) {
    await open(page, `/mod/quiz/view.php?id=${env('SME_VISIBLE_CMID')}`);
    await page.getByRole('button',
        {name: /Attempt quiz|Re-attempt quiz|Continue your attempt|Continue the last attempt/}).click();
    const start = page.getByRole('button', {name: /Start attempt/});
    if (await start.count()) {
        await start.click();
    }
    await page.waitForURL(/attempt\.php/);
    await moodleJsReady(page);
    await page.locator(`${que(2)} .sme-toggle-input`).waitFor({state: 'attached', timeout: 60000});
    await page.locator(`${que(3)} .sme-equiv-row`).first().waitFor({state: 'attached', timeout: 60000});
    await moodleJsReady(page);
}

/**
 * Install the recorders: before the flush (window, capture) and after it (the button).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @returns {Promise<void>}
 */
async function record(page, slot) {
    await page.evaluate(([sel, button]) => {
        const input = document.querySelector(sel);
        const check = document.querySelector(button);
        window.__smeRecord = {pointerdown: {}, click: {}};
        ['pointerdown', 'click'].forEach((type) => {
            window.addEventListener(type, (e) => {
                if (e.target === check || check.contains(e.target)) {
                    window.__smeRecord[type].before = input.value;
                }
            }, true);
            check.addEventListener(type, () => {
                window.__smeRecord[type].after = input.value;
            });
        });
    }, [field(slot), `${que(slot)} [type="submit"][name$="-submit"]`]);
}

/**
 * The scenario of the #100 report for one slot, recorded.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {string} old Answer typed into the editor first.
 * @param {string} visible Answer typed into the visible field after switching off.
 * @param {import('@playwright/test').TestInfo} info Test info.
 * @returns {Promise<Object>} The record.
 */
async function scenario(page, slot, old, visible, info) {
    const box = page.locator(`${que(slot)} .sme-toggle-input`);
    if (!(await box.isChecked())) {
        await page.locator(`${que(slot)} .sme-toggle-label`).click();
    }
    // The editor holds the old answer, typed by keyboard.
    const editable = slot === 3 ? `${que(slot)} .sme-equiv-row .mq-editable-field` : `${que(slot)} .sme-mq-container`;
    await page.locator(editable).last().click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(old);
    await page.waitForTimeout(600);
    // Switched off: the original field is what the student sees; the new answer goes there.
    await page.locator(`${que(slot)} .sme-toggle-label`).click();
    await expect(box).not.toBeChecked();
    const input = page.locator(`${que(slot)} ${field(slot)}`);
    await expect(input).toBeVisible();
    await input.fill(visible);
    await record(page, slot);

    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()),
        {timeout: 90000});
    const button = page.locator(`${que(slot)} [type="submit"][name$="-submit"]`);
    await button.scrollIntoViewIfNeeded();
    // STACK's validation answer moves the button; between press and release there is no click then.
    await checkReady(page, button);
    // Pointerdown is where the bridge flushes first; the record is read before the button is
    // released, while the page is still there.
    const result = {pointerdown: {}};
    const [request] = await Promise.all([
        requested,
        (async() => {
            await button.hover();
            await page.mouse.down();
            result.pointerdown = await page.evaluate(() => Object.assign({}, window.__smeRecord.pointerdown));
            await page.mouse.up();
        })(),
    ]);
    await request.response();
    await page.waitForLoadState('domcontentloaded');
    // The step the question engine stored, once the processed attempt is saved.
    const readStored = () => JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', STUDENT,
        env('SME_VISIBLE_CMID')]).toString());
    let stored = readStored();
    for (let i = 0; i < 20 && norm(stored.slots[String(slot)].vars.ans1) !== norm(posted(request, slot)); i++) {
        await page.waitForTimeout(500);
        stored = readStored();
    }
    const out = {
        slot,
        oldEditorAnswer: old,
        visibleAnswer: visible,
        beforeFlushPointerdown: result.pointerdown.before,
        afterFlushPointerdown: result.pointerdown.after,
        request: posted(request, slot),
        stored: stored.slots[String(slot)].vars.ans1,
    };
    await info.attach(`capture-flush-${slot}.json`, {body: JSON.stringify(out, null, 2), contentType: 'application/json'});
    // Also as a file in the test's output folder, which is kept for passed tests as well.
    require('fs').writeFileSync(info.outputPath(`capture-flush-${slot}.json`), JSON.stringify(out, null, 2));
    return out;
}

test.describe('#100: the capture-phase flush and the visible answer', () => {
    /** @type {import('@playwright/test').Page} */
    let page;

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_VISIBLE_CMID || 0), 'the visible value quiz (SME_VISIBLE_CMID)');
        page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await attempt(page);
    });

    test.afterAll(async() => {
        await closeLeftovers();
    });

    test('single line: old answer in the editor, switched off, new visible answer - before, after, request', async({}, info) => {
        const salt = Date.now() % 89;
        const r = await scenario(page, 2, `x^3+${salt}`, `2*2+${salt}`, info);
        if (RECORD_ONLY) {
            return;
        }
        expect(norm(r.beforeFlushPointerdown)).toBe(norm(r.visibleAnswer));
        expect(norm(r.afterFlushPointerdown)).toBe(norm(r.visibleAnswer));
        expect(norm(r.request)).toBe(norm(r.visibleAnswer));
        expect(norm(r.stored)).toBe(norm(r.visibleAnswer));
    });

    test('multi-line: old step in the editor, switched off, new visible chain - before, after, request', async({}, info) => {
        const salt = Date.now() % 89;
        // A chain of this run: STACK keeps Check disabled for an answer it has already checked.
        const visible = `${salt}+1\n${salt + 1}`;
        const r = await scenario(page, 3, `1+${salt}`, visible, info);
        if (RECORD_ONLY) {
            return;
        }
        expect(norm(r.beforeFlushPointerdown)).toBe(norm(visible));
        expect(norm(r.afterFlushPointerdown)).toBe(norm(visible));
        expect(norm(r.request)).toBe(norm(visible));
        expect(norm(r.stored)).toBe(norm(visible));
    });
});
