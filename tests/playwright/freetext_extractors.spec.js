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
 * #107/#108 together: STACK's own extractors on answers written with the formula editor, in both
 * editor modes (fixture stack_freetext_extract.xml, two such questions on one page, interactive
 * behaviour with three tries and "Redo question").
 *
 * The question's [[ascii]] block runs four of STACK's extractors in its own frame: lastexpr (ans2),
 * lastregexremainder `^y\s*=\s*` (ans3), lastregexmatch `^b\s*=` (ans4) and
 * laststringremainderwhitespace `f(x) =` (ans5); four PRTs grade the hidden inputs. The tests check
 * what STACK extracted, what was sent and stored, and what the PRTs gave - with the editor and for
 * the same text typed without it, in two slots at once.
 *
 * - Plain textarea: Markdown prose (heading, list, emphasis, escapes, a code span, currency, an
 *   HTML marker that must stay text), inline and display formulas from the bar.
 * - Control: the editor switched off for the site, the same text typed into STACK's own textarea -
 *   the same extraction, request, stored step and grade.
 * - Try again (interactive): the bar comes back once with the answer; the formula is edited; one
 *   input and one change event per write; the second try is graded with STACK's penalty.
 * - Redo question: a new question in the same slot gets one new bar and an empty answer; nothing of
 *   the old question is written into it.
 * - Forced detach: the answer locked while a formula is open - closed without a write; unlocked -
 *   one bar again.
 * - Moodle's text editor: the Markdown it writes (bold, italics, a line break, a list, characters
 *   Markdown would read, formula objects), extracted and graded the same; plain text and back keep
 *   the bytes (round trip); a formula region whose source is HTML with a script marker stays text.
 * - SIMULATION: the formula editor fed through Chromium's DevTools protocol the way an input method
 *   or a soft keyboard commits text (Input.insertText, Input.imeSetComposition). No real IME or
 *   touch keyboard is driven; Firefox skips these steps.
 * - XSS marker: an `<img onerror>` in the prose never runs in Moodle's origin - not in the page,
 *   not after Check, reload or in the review. STACK's [[ascii]] frame renders raw HTML of the
 *   Markdown (with and without the editor); that frame is sandboxed with an opaque origin, which
 *   the test asserts.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const path = require('path');
const {env, loginAs, open, openPage, closePage, closeLeftovers, submitAllAndFinish, moodleJsReady, requireFixture} =
    require('./helpers');

test.describe.configure({mode: 'serial', timeout: 300000});

const TEXT_STUDENT = 'sme_extract_text';
const TINY_STUDENT = 'sme_extract_tiny';
const OFF_STUDENT = 'sme_extract_off';
const XSS = '<img src="sme-xss" onerror="window.__smeXss=1">';
// The prose of the plain-text answer, typed with the keyboard (Markdown as STACK reads it).
const PROSE = '# Working\n* The gradient is **2**, and \\*not\\* 3: costs $5, 100 %.\n'
    + '* A code span `` `x` `` stays code; ' + XSS + ' is text.\n\nThe line:\n';
// What STACK's extractors must find in every answer of these tests.
const EXTRACTED = {ans2: 'y=2x+1', ans3: '2x+1', ans4: 'b=1', ans5: 'x^2'};

// The plain-text answer of the first test, for the control without the editor.
let plainAnswer = null;

const que = (page, n) => page.locator('.que').nth(n);
const answer = (page, n) => que(page, n).locator('textarea[data-stack-input-type="freetext"]');
const hidden = (page, n, input) => que(page, n).locator(`input[name$="_${input}"]`);
const bar = (page, n) => que(page, n).locator('.sme-ft-bar:not(.sme-ft-fbar)');
const panel = (page, n) => que(page, n).locator('.sme-ft-panel');

/**
 * What the question engine stored for the user's latest attempt.
 *
 * @param {string} user Username.
 * @param {string} cmidKey Environment key of the quiz.
 * @returns {Object} attempt-state.php's JSON.
 */
function stored(user, cmidKey) {
    return JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', user, env(cmidKey)]).toString());
}

/**
 * A fresh attempt (a running one is finished first).
 *
 * @param {import('@playwright/test').Page} page Student page.
 * @param {string} cmidKey Environment key of the quiz.
 * @returns {Promise<string>} Attempt id.
 */
async function freshAttempt(page, cmidKey) {
    const cmid = env(cmidKey);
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
    return new URL(page.url()).searchParams.get('attempt');
}

/**
 * The values STACK's extractors wrote into the hidden inputs of a question, spaces removed.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} n Question index on the page.
 * @returns {Promise<Object>} {ans2..ans5}.
 */
async function extracted(page, n) {
    const out = {};
    for (const input of Object.keys(EXTRACTED)) {
        out[input] = (await hidden(page, n, input).inputValue()).replace(/\s/g, '');
    }
    return out;
}

/**
 * Press a question's button (Check, Try again, Redo) and wait for the page that follows.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {import('@playwright/test').Locator} button The button.
 * @returns {Promise<Object>} The values of the request, by input name (ans1..ans5) and slot.
 */
async function press(page, button) {
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /\/mod\/quiz\//.test(r.url()), {timeout: 60000});
    const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
    await button.click();
    const request = await requested;
    await navigated;
    await moodleJsReady(page);
    const sent = {};
    const raw = request.postData() || '';
    const boundary = (request.headers()['content-type'] || '').split('boundary=')[1];
    const pairs = [];
    if (boundary) {
        for (const part of raw.split('--' + boundary)) {
            const m = part.match(/name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/);
            if (m) {
                pairs.push([m[1], m[2]]);
            }
        }
    } else {
        pairs.push(...new URLSearchParams(raw));
    }
    for (const [name, value] of pairs) {
        const m = name.match(/^q\d+:(\d+)_(ans\d)$/);
        if (m) {
            sent[m[1]] = sent[m[1]] || {};
            sent[m[1]][m[2]] = value.replace(/\r\n?/g, '\n');
        }
    }
    return sent;
}

const checkButton = (page, n) => que(page, n).locator('[type="submit"][name$="-submit"]');

/**
 * Count the input and change events the answer gets from now on (the browser's change event for
 * earlier typing has come before).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} n Question index.
 * @returns {Promise<void>}
 */
async function countEvents(page, n) {
    await answer(page, n).evaluate((ta) => {
        // The browser's own change event for what the student typed comes when the textarea loses
        // the focus; let it come before counting, so only the editor's write is counted.
        ta.blur();
        ta.smeCount = {input: 0, change: 0};
        ta.addEventListener('input', () => ta.smeCount.input++);
        ta.addEventListener('change', () => ta.smeCount.change++);
    });
}

/**
 * The XSS marker never ran: not in the page, not in any frame (STACK's [[ascii]] frame).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function noXss(page) {
    const seen = [];
    for (const frame of page.frames()) {
        const info = await frame.evaluate(() => ({
            ran: window.__smeXss === 1,
            origin: window.origin,
            parent: (() => {
                try {
                    return !!window.parent.document;
                } catch (e) {
                    return false;
                }
            })(),
        })).catch(() => null);
        if (info) {
            const el = await frame.frameElement().catch(() => null);
            info.sandbox = el ? await el.getAttribute('sandbox') : null;
            info.url = frame.url();
            seen.push(info);
        }
    }
    // Evidence of every frame (the log of the run keeps it).
    console.log('XSS-PROBE ' + JSON.stringify(seen));
    for (const info of seen) {
        if (info.origin !== 'null') {
            // Moodle's origin (the page and any same-origin frame): the marker never runs.
            expect(info.ran, 'XSS marker ran in ' + info.url).toBe(false);
        } else {
            // STACK's [[ascii]] frame renders the student's Markdown itself, raw HTML included, with
            // or without the editor (slot 2 is typed). It is sandboxed with an opaque origin and
            // no allow-same-origin: whatever runs there cannot reach the page, its cookies or
            // the answer. Finding for STACK, not changed by SME (see the completion matrix).
            expect(info.sandbox || '').not.toMatch(/allow-same-origin/);
            expect(info.parent).toBe(false);
        }
    }
    await expect(page.locator('img[src="sme-xss"]')).toHaveCount(0);
}

/**
 * Commit text into the focused field the way an input method or soft keyboard does. SIMULATION.
 *
 * @param {Object} cdp Chromium DevTools session.
 * @param {string} text Text, committed character by character.
 * @param {boolean} compose Run a composition before each commit.
 * @returns {Promise<void>}
 */
async function imeCommit(cdp, text, compose) {
    for (const ch of text) {
        if (compose) {
            await cdp.send('Input.imeSetComposition', {text: ch, selectionStart: 1, selectionEnd: 1});
        }
        await cdp.send('Input.insertText', {text: ch});
        // A person's commits come tens of milliseconds apart; MathQuill reads its textarea
        // asynchronously, and commits sent back to back within a millisecond can overtake it
        // (seen after Redo: "x", "^", "2" gave "2"). Not the editor's code path, so the
        // simulation keeps a person's pace.
        await new Promise((resolve) => setTimeout(resolve, 40));
    }
}

/**
 * A formula from the plain bar: inline (0) or display (1), typed in the formula editor.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} n Question index.
 * @param {number} which Bar button: 0 inline, 1 display.
 * @param {string} keys Keys for MathQuill.
 * @returns {Promise<void>}
 */
async function formula(page, n, which, keys) {
    await bar(page, n).locator('button').nth(which).click();
    await expect(panel(page, n)).toBeVisible();
    await page.keyboard.type(keys);
    await page.keyboard.press('Enter');
    await expect(panel(page, n)).toBeHidden();
}

test.describe('#107/#108: STACK\'s extractors on answers written with the formula editor', () => {
    test.beforeAll(() => {
        requireFixture(test, Number(process.env.SME_FREETEXT_EXTRACT_CMID || 0),
            'the free-text extractor quiz (SME_FREETEXT_EXTRACT_CMID)');
    });

    test.afterAll(async() => {
        await closeLeftovers();
    });

    test('plain textarea: four extractors, two slots, editor and keyboard alike; no XSS', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, TEXT_STUDENT, env('SME_USER_PASS'));
        const attempt = await freshAttempt(page, 'SME_FREETEXT_EXTRACT_CMID');
        await expect(page.locator('.sme-ft-bar')).toHaveCount(2, {timeout: 60000});

        // Slot 1 with the editor: prose typed, formulas from the bar.
        await answer(page, 0).click();
        await page.keyboard.type(PROSE);
        await formula(page, 0, 1, 'y=2x+1');
        await page.keyboard.type('\n');
        await formula(page, 0, 1, 'b=1');
        await page.keyboard.type('\nf(x) = ');
        await formula(page, 0, 0, 'x^2');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.type('\nSo the line is ');
        await formula(page, 0, 0, 'y=2x+1');
        const written = (await answer(page, 0).inputValue()).replace(/\r\n/g, '\n');
        plainAnswer = written;
        // The documented forms: a display formula is a backtick line, the source, a backtick line.
        expect(written).toBe(PROSE + '`\ny=2x+1\n`\n`\nb=1\n`\nf(x) = `x^2`\nSo the line is `y=2x+1`');
        await expect.poll(() => extracted(page, 0), {timeout: 30000}).toEqual(EXTRACTED);

        // Slot 2 without the editor's buttons: the same text typed.
        await answer(page, 1).click();
        await page.keyboard.type(written);
        await expect.poll(() => extracted(page, 1), {timeout: 30000}).toEqual(EXTRACTED);
        // Slot 1 is untouched by slot 2.
        expect((await answer(page, 0).inputValue()).replace(/\r\n/g, '\n')).toBe(written);
        await noXss(page);

        // Check slot 1, then slot 2: what is sent, stored and graded.
        let sent = await press(page, checkButton(page, 0));
        expect(sent['1'].ans1).toBe(written);
        for (const [input, value] of Object.entries(EXTRACTED)) {
            expect((sent['1'][input] || '').replace(/\s/g, '')).toBe(value);
        }
        sent = await press(page, checkButton(page, 1));
        expect(sent['2'].ans1).toBe(written);
        let state = stored(TEXT_STUDENT, 'SME_FREETEXT_EXTRACT_CMID');
        for (const slot of ['1', '2']) {
            expect(state.slots[slot].vars.ans1.replace(/\r\n/g, '\n')).toBe(written);
            expect(state.slots[slot].vars.ans3.replace(/\s/g, '')).toBe('2x+1');
            expect(state.slots[slot].state).toBe('gradedright');
            expect(state.slots[slot].fraction).toBeCloseTo(1, 5);
        }
        await expect(que(page, 0).locator('.stackprtfeedback, .specificfeedback').first()).toContainText(/Correct answer/);
        await noXss(page);

        // Reload and review: the stored text, the marker still text.
        await page.reload();
        await moodleJsReady(page);
        await noXss(page);
        await open(page, `/mod/quiz/summary.php?attempt=${attempt}&cmid=${env('SME_FREETEXT_EXTRACT_CMID')}`);
        await submitAllAndFinish(page);
        await expect(page.locator('.sme-ft-bar')).toHaveCount(0);
        await expect(page.locator('.que').first().locator('.grade')).toContainText(/1[.,]00 out of 1[.,]00|Mark 1[.,]00/);
        await noXss(page);
        state = stored(TEXT_STUDENT, 'SME_FREETEXT_EXTRACT_CMID');
        expect(state.slots['1'].vars.ans1.replace(/\r\n/g, '\n')).toBe(written);
        await closePage(page);
    });

    test('control: the editor switched off for the site - the same text in STACK\'s own textarea, the same result',
        async({browser}) => {
            requireFixture(test, plainAnswer !== null, 'the answer of the first test');
            const previous = execFileSync('php', [path.join(__dirname, 'editor-switch.php'), '0']).toString().trim();
            const page = await openPage(browser);
            try {
                await loginAs(page, OFF_STUDENT, env('SME_USER_PASS'));
                await freshAttempt(page, 'SME_FREETEXT_EXTRACT_CMID');
                await page.waitForTimeout(2000);
                // No editor of this plugin on the page.
                await expect(page.locator('.sme-ft-bar, .sme-mq-container, .tox-tinymce')).toHaveCount(0);
                await answer(page, 0).click();
                await page.keyboard.type(plainAnswer);
                await expect.poll(() => extracted(page, 0), {timeout: 30000}).toEqual(EXTRACTED);
                const sent = await press(page, checkButton(page, 0));
                expect(sent['1'].ans1).toBe(plainAnswer);
                const state = stored(OFF_STUDENT, 'SME_FREETEXT_EXTRACT_CMID');
                expect(state.slots['1'].vars.ans1.replace(/\r\n/g, '\n')).toBe(plainAnswer);
                expect(state.slots['1'].state).toBe('gradedright');
                expect(state.slots['1'].fraction).toBeCloseTo(1, 5);
                for (const input of Object.keys(EXTRACTED)) {
                    expect(state.slots['1'].vars[input].replace(/\s/g, ''), input).toBe(EXTRACTED[input]);
                }
                await noXss(page);
            } finally {
                execFileSync('php', [path.join(__dirname, 'editor-switch.php'), previous]);
                await closePage(page);
            }
        });

    test('Try again, Redo question and a forced detach; formulas entered as an input method would (SIMULATION)',
        async({browser, browserName}) => {
            const page = await openPage(browser);
            await loginAs(page, TEXT_STUDENT, env('SME_USER_PASS'));
            await freshAttempt(page, 'SME_FREETEXT_EXTRACT_CMID');
            await expect(page.locator('.sme-ft-bar')).toHaveCount(2, {timeout: 60000});
            const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
            const enter = async(keys, compose) => {
                // The formula editor has the focus before anything is committed (a commit that
                // comes earlier goes to the answer, as it would on a device).
                await expect(panel(page, 0)).toBeVisible();
                // MathQuill of the formula editor is built and has the focus (it marks itself
                // mq-focused once its own handlers are in place).
                await expect(panel(page, 0).locator('.mq-editable-field.mq-focused')).toHaveCount(1);
                await expect.poll(() => page.evaluate(() => !!(document.activeElement
                    && document.activeElement.closest('.sme-ft-panel')))).toBe(true);
                if (cdp) {
                    await imeCommit(cdp, keys, compose);
                } else {
                    await page.keyboard.type(keys);
                }
            };

            // First try: a wrong line (the other three extractions right).
            await answer(page, 0).click();
            await page.keyboard.type('Line:\n');
            for (const [which, keys, after] of [[1, 'y=2x+1', '\n'], [1, 'b=1', '\nf(x) = '], [0, 'x^2', null]]) {
                await bar(page, 0).locator('button').nth(which).click();
                await expect(panel(page, 0)).toBeVisible();
                await enter(keys, which === 1);
                await page.keyboard.press('Enter');
                await expect(panel(page, 0)).toBeHidden();
                if (after) {
                    await page.keyboard.type(after);
                }
            }
            await page.keyboard.press('End');
            await page.keyboard.type('\nSo ');
            await countEvents(page, 0);
            await bar(page, 0).locator('button').nth(0).click();
            await enter('y=3x+1', true);
            await page.keyboard.press('Enter');
            const first = 'Line:\n`\ny=2x+1\n`\n`\nb=1\n`\nf(x) = `x^2`\nSo `y=3x+1`';
            await expect.poll(async() => (await answer(page, 0).inputValue()).replace(/\r\n/g, '\n')).toBe(first);
            // One write: one input and one change event.
            expect(await answer(page, 0).evaluate((ta) => ta.smeCount)).toEqual({input: 1, change: 1});
            await expect.poll(() => extracted(page, 0), {timeout: 30000}).toEqual({...EXTRACTED, ans2: 'y=3x+1'});
            await press(page, checkButton(page, 0));
            let state = stored(TEXT_STUDENT, 'SME_FREETEXT_EXTRACT_CMID');
            expect(state.slots['1'].state).toBe('todo');

            // Try again: the bar once, the answer as it was; the formula is edited.
            const tryAgain = que(page, 0).locator('[type="submit"][name$="-tryagain"]');
            await expect(tryAgain).toBeVisible();
            await press(page, tryAgain);
            await expect(bar(page, 0)).toHaveCount(1, {timeout: 60000});
            await expect(page.locator('.sme-ft-bar')).toHaveCount(2);
            expect((await answer(page, 0).inputValue()).replace(/\r\n/g, '\n')).toBe(first);
            await countEvents(page, 0);
            await answer(page, 0).evaluate((ta, at) => ta.setSelectionRange(at, at), first.lastIndexOf('3x'));
            await answer(page, 0).dispatchEvent('click');
            await expect(bar(page, 0).locator('button').nth(2)).toBeEnabled();
            await bar(page, 0).locator('button').nth(2).click();
            await expect(panel(page, 0)).toBeVisible();
            await page.keyboard.press('Control+a');
            await page.keyboard.press('Backspace');
            await enter('y=2x+1', true);
            await page.keyboard.press('Enter');
            const second = first.replace('y=3x+1', 'y=2x+1');
            await expect.poll(async() => (await answer(page, 0).inputValue()).replace(/\r\n/g, '\n')).toBe(second);
            expect(await answer(page, 0).evaluate((ta) => ta.smeCount)).toEqual({input: 1, change: 1});
            await expect.poll(() => extracted(page, 0), {timeout: 30000}).toEqual(EXTRACTED);
            const sent = await press(page, checkButton(page, 0));
            expect(sent['1'].ans1).toBe(second);
            state = stored(TEXT_STUDENT, 'SME_FREETEXT_EXTRACT_CMID');
            expect(state.slots['1'].state).toBe('gradedright');
            // STACK's penalty (0.1) only on the PRT that was wrong at the first try (prt1, worth
            // 0.25): 1 - 0.25 * 0.1.
            expect(state.slots['1'].fraction).toBeCloseTo(0.975, 5);

            // Redo question: a new question in the same place, one new bar, nothing of the old one.
            const redo = que(page, 0).locator('[type="submit"][name^="redoslot"]');
            await expect(redo).toBeVisible();
            await press(page, redo);
            await expect(page.locator('.sme-ft-bar')).toHaveCount(2, {timeout: 60000});
            await expect(bar(page, 0)).toHaveCount(1);
            await page.waitForTimeout(1500);
            expect(await answer(page, 0).inputValue()).toBe('');
            expect(await extracted(page, 0)).toEqual({ans2: '', ans3: '', ans4: '', ans5: ''});
            await answer(page, 0).click();
            await bar(page, 0).locator('button').nth(0).click();
            await enter('x^2', false);
            await page.keyboard.press('Enter');
            await expect.poll(() => answer(page, 0).inputValue()).toBe('`x^2`');

            // Forced detach: the answer is locked while a formula is open - nothing is written.
            await bar(page, 0).locator('button').nth(0).click();
            await expect(panel(page, 0)).toBeVisible();
            await enter('z', false);
            await answer(page, 0).evaluate((ta) => {
                ta.readOnly = true;
            });
            await expect(bar(page, 0)).toHaveCount(0);
            await expect(panel(page, 0)).toHaveCount(0);
            await page.waitForTimeout(500);
            expect(await answer(page, 0).inputValue()).toBe('`x^2`');
            // ... and unlocked again: one bar, which works.
            await answer(page, 0).evaluate((ta) => {
                ta.readOnly = false;
            });
            await expect(bar(page, 0)).toHaveCount(1, {timeout: 10000});
            await answer(page, 0).click();
            await page.keyboard.press('End');
            await page.keyboard.type(' and ');
            await formula(page, 0, 0, 'y');
            await expect.poll(() => answer(page, 0).inputValue()).toBe('`x^2` and `y`');
            await expect(page.locator('.sme-ft-bar')).toHaveCount(2);
            if (cdp) {
                await cdp.detach();
            }
            await closePage(page);
        });

    test('Moodle\'s text editor: the Markdown it writes is extracted and graded alike; plain text and back keep it',
        async({browser, browserName}) => {
            requireFixture(test, Number(process.env.SME_FREETEXT_EXTRACT_TINY_CMID || 0),
                'the free-text extractor quiz for the text editor (SME_FREETEXT_EXTRACT_TINY_CMID)');
            requireFixture(test, Number(process.env.SME_TINY_ENABLED || 0), 'TinyMCE enabled on the site (SME_TINY_ENABLED)');
            const page = await openPage(browser);
            await loginAs(page, TINY_STUDENT, env('SME_USER_PASS'));
            const attempt = await freshAttempt(page, 'SME_FREETEXT_EXTRACT_TINY_CMID');
            const tox = que(page, 0).locator('.tox-tinymce');
            await expect(tox).toHaveCount(1, {timeout: 60000});
            const frame = que(page, 0).frameLocator('iframe.tox-edit-area__iframe');
            const button = (name) => que(page, 0).locator(`.tox-toolbar__group button[aria-label="${name}"]`);
            const dialog = page.locator('.modal.show .sme-formula-dialog');
            const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
            const enter = async(keys, compose) => {
                if (cdp) {
                    await imeCommit(cdp, keys, compose);
                } else {
                    await page.keyboard.type(keys);
                }
            };
            const insert = async(name, keys) => {
                await button(name).click();
                await expect(dialog).toBeVisible();
                await enter(keys, true);
                await page.keyboard.press('Enter');
                await expect(page.locator('.modal.show')).toHaveCount(0);
            };

            await frame.locator('body').click({position: {x: 30, y: 20}});
            await page.keyboard.type('The gradient is ');
            await page.keyboard.press('Control+b');
            await page.keyboard.type('2');
            await page.keyboard.press('Control+b');
            await page.keyboard.type(' and ' + XSS + ' is text.');
            // A line break inside the paragraph, characters Markdown would read, italics, a list.
            await page.keyboard.press('Shift+Enter');
            await page.keyboard.type('Escapes: 2*3, a_b and a\\b are text.');
            await page.keyboard.press('Enter');
            await page.keyboard.press('Control+i');
            await page.keyboard.type('italic');
            await page.keyboard.press('Control+i');
            await page.keyboard.type(' words.');
            await page.keyboard.press('Enter');
            await button('Bullet list').click();
            await page.keyboard.type('first point');
            await page.keyboard.press('Enter');
            await page.keyboard.type('second point');
            await page.keyboard.press('Enter');
            await page.keyboard.press('Enter');
            await insert('Formula block', 'y=2x+1');
            await insert('Formula block', 'b=1');
            await page.keyboard.type('f(x) = ');
            await insert('Formula', 'x^2');
            await page.keyboard.press('Enter');
            await page.keyboard.type('So the line is ');
            await insert('Formula', 'y=2x+1');
            await expect.poll(() => extracted(page, 0), {timeout: 30000}).toEqual(EXTRACTED);
            const markdown = (await answer(page, 0).inputValue()).replace(/\r\n/g, '\n');
            // The editor writes Markdown: emphasis, the HTML marker escaped as text, the formulas in
            // the documented forms.
            expect(markdown).toContain('**2**');
            expect(markdown).toMatch(/is text\.(  |\\)?\nEscapes: 2\\\*3, a\\_b and a\\\\b are text\./);
            expect(markdown).toMatch(/(^|\n)[*_]italic[*_] words\.\n/);
            expect(markdown).toMatch(/\n[*-] first point\n[*-] second point\n/);
            // ... and what the editor holds is that structure.
            await expect(frame.locator('body em')).toHaveText('italic');
            await expect(frame.locator('body ul > li')).toHaveCount(2);
            await expect(frame.locator('body br:not([data-mce-bogus])')).toHaveCount(1);
            expect(markdown).toContain('`\ny=2x+1\n`');
            expect(markdown).toContain('`\nb=1\n`');
            expect(markdown).toMatch(/f\(x\) = `x\^2`/);
            expect(markdown).toMatch(/So the line is `y=2x\+1`$/);
            await noXss(page);

            // Round trip: plain text and back change no byte.
            await que(page, 0).locator('.sme-ft-fbar .sme-ft-mode').click();
            await expect(tox).toHaveCount(0);
            expect((await answer(page, 0).inputValue()).replace(/\r\n/g, '\n')).toBe(markdown);
            await que(page, 0).locator('.sme-ft-bar:not(.sme-ft-fbar) .sme-ft-mode').click();
            await expect(tox).toHaveCount(1, {timeout: 30000});
            expect((await answer(page, 0).inputValue()).replace(/\r\n/g, '\n')).toBe(markdown);

            // A formula region whose source is HTML with a script marker, typed in plain text: in the
            // text editor it becomes a formula object whose source is text - attribute and content
            // escaped, nothing runs; or, where the editor cannot hold it, the plain textarea stays.
            await que(page, 0).locator('.sme-ft-fbar .sme-ft-mode').click();
            await expect(tox).toHaveCount(0);
            const hostile = '`"><img src="sme-xss" onerror="window.__smeXss=1">`';
            await answer(page, 0).fill(hostile + '\n\n' + markdown);
            await que(page, 0).locator('.sme-ft-bar:not(.sme-ft-fbar) .sme-ft-mode').click();
            await page.waitForTimeout(1500);
            const held = (await tox.count()) > 0;
            console.log('HOSTILE-FORMULA ' + (held ? 'held as a formula object' : 'plain textarea kept'));
            if (held) {
                const source = await frame.locator('.sme-formula').first().getAttribute('data-sme-source');
                expect(source).toBe(hostile.slice(1, -1));
                await expect(frame.locator('img[src="sme-xss"]')).toHaveCount(0);
            }
            await noXss(page);
            // Back to the answer under test.
            if (await tox.count()) {
                await que(page, 0).locator('.sme-ft-fbar .sme-ft-mode').click();
                await expect(tox).toHaveCount(0);
            }
            await answer(page, 0).fill(markdown);
            await que(page, 0).locator('.sme-ft-bar:not(.sme-ft-fbar) .sme-ft-mode').click();
            await expect(tox).toHaveCount(1, {timeout: 30000});
            expect((await answer(page, 0).inputValue()).replace(/\r\n/g, '\n')).toBe(markdown);

            // The same Markdown typed into slot 2's editor-free fallback is not needed: slot 2 gets
            // it through its own text editor's plain-text mode, typed.
            await que(page, 1).locator('.sme-ft-fbar .sme-ft-mode').click();
            await answer(page, 1).click();
            await page.keyboard.type(markdown);
            await expect.poll(() => extracted(page, 1), {timeout: 30000}).toEqual(EXTRACTED);

            const sent = await press(page, checkButton(page, 0));
            expect(sent['1'].ans1).toBe(markdown);
            // Right at the first try: interactive behaviour closes the question, STACK shows the
            // answer read-only - no editor on it (#112).
            await expect(answer(page, 0)).toHaveJSProperty('readOnly', true);
            await expect(tox).toHaveCount(0);
            expect((await answer(page, 0).inputValue()).replace(/\r\n/g, '\n')).toBe(markdown);
            await press(page, checkButton(page, 1));
            const state = stored(TINY_STUDENT, 'SME_FREETEXT_EXTRACT_TINY_CMID');
            for (const slot of ['1', '2']) {
                expect(state.slots[slot].vars.ans1.replace(/\r\n/g, '\n')).toBe(markdown);
                expect(state.slots[slot].vars.ans5.replace(/\s/g, '')).toBe('x^2');
                expect(state.slots[slot].state).toBe('gradedright');
                expect(state.slots[slot].fraction).toBeCloseTo(1, 5);
            }
            await noXss(page);
            await page.reload();
            await moodleJsReady(page);
            expect((await answer(page, 0).inputValue()).replace(/\r\n/g, '\n')).toBe(markdown);
            await expect(tox).toHaveCount(0);
            await noXss(page);
            await open(page, `/mod/quiz/summary.php?attempt=${attempt}&cmid=${env('SME_FREETEXT_EXTRACT_TINY_CMID')}`);
            await submitAllAndFinish(page);
            await expect(page.locator('.tox-tinymce')).toHaveCount(0);
            await noXss(page);
            if (cdp) {
                await cdp.detach();
            }
            await closePage(page);
        });
});
