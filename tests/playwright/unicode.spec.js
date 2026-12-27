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
 * #106: mathematical characters typed directly, through the browser's text input path.
 *
 * insertText is what the browser does with a character a keyboard layout, a long press or an
 * IME commits; it is not a physical key combination (that is the manual check in
 * docs/MANUAL-ACCEPTANCE.md, section 2a). Each case: the character goes into the editor of a real
 * STACK input, Check is pressed, and the request, STACK's validation and the stored answer are
 * compared with what the corresponding key would give. Then the page is reloaded and the answer
 * is still the same; Backspace removes one character or structure.
 *
 * Quiz: SME_VISIBLE_CMID - slot 2 algebraic, slot 3 equiv with the prescribed first line.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closeLeftovers, requireFixture, moodleJsReady, checkReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const STUDENT = 'sme_student25';
const field = (slot) => `[name$=":${slot}_ans1"]`;
const que = (slot) => `.que:has(${field(slot)})`;
const compact = (s) => String(s).replace(/\s+/g, '');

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
 * The value of an answer field in a request body.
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
            return value;
        }
    }
    return null;
}

/**
 * Wait for the editors.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function ready(page) {
    await page.locator(`${que(2)} .mq-editable-field`).first().waitFor({timeout: 60000});
    await page.locator(`${que(3)} .sme-equiv-row`).first().waitFor({state: 'attached', timeout: 60000});
    await page.waitForTimeout(600);
}

/**
 * Empty the single-line editor of slot 2 and commit text as the browser's text input does.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string[]} commits One insertText per element, as a keyboard or an IME delivers them.
 * @returns {Promise<void>}
 */
async function commit(page, commits) {
    await page.locator(`${que(2)} .sme-mq-container`).click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    for (const text of commits) {
        await page.keyboard.insertText(text);
    }
    await page.waitForTimeout(400);
}

/**
 * Press Check of a slot, wait for the reload, return the request.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @returns {Promise<import('@playwright/test').Request>} Request.
 */
async function check(page, slot) {
    const button = page.locator(`${que(slot)} [type="submit"][name$="-submit"]`);
    await checkReady(page, button);
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()),
        {timeout: 90000});
    await Promise.all([
        page.waitForURL(/attempt\.php/, {waitUntil: 'domcontentloaded', timeout: 90000}),
        button.click(),
    ]);
    const request = await requested;
    await ready(page);
    return request;
}

/**
 * The LaTeX of the single-line editor of a slot.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @returns {Promise<string>} LaTeX.
 */
function latexOf(page, slot) {
    return page.evaluate((sel) => {
        const editable = document.querySelector(sel).previousElementSibling.querySelector('.mq-editable-field');
        return window.MathQuill.getInterface(2)(editable).latex();
    }, field(slot));
}

// A per-run constant keeps every answer new: STACK disables Check for an answer it has checked.
const RUN = (Date.now() % 89) + 2;

const CASES = [
    // [title, commits, the Maxima STACK must receive]
    ['middle dot (AltGr+Komma, Linux)', ['1', '+', '3', '·', 'x', '+', ...String(RUN).split('')], `1+3*x+${RUN}`],
    ['superscript two (AltGr+2, Windows)', ['x', '²', '+', ...String(RUN).split('')], `x^2+${RUN}`],
    ['superscript three (AltGr+3, Windows)', ['x', '³', '+', ...String(RUN).split('')], `x^3+${RUN}`],
    ['superscript one two', ['x', '¹', '²', '+', ...String(RUN).split('')], `x^12+${RUN}`],
    ['superscript minus one', ['x', '⁻', '¹', '+', ...String(RUN).split('')], `x^(-1)+${RUN}`],
    ['vulgar fraction one half (long press)', ['½', '+', ...String(RUN).split('')], `(1)/(2)+${RUN}`],
    // As the π button after 2: the editor writes what was typed, STACK's "insert stars" decides.
    ['Greek pi (Option+P, macOS)', ['2', 'π', '+', ...String(RUN).split('')], `2pi+${RUN}`],
    ['minus sign and multiplication sign between numbers', ['2', '×', '3', '−', ...String(RUN).split('')], `2*3-${RUN}`],
    ['fullwidth IME commit', ['３', '＋', 'ｘ', '＋', ...String(RUN).split('')], `3+x+${RUN}`],
    // Re-audit 08.12.: a typed × next to a number is the product, also before a letter.
    ['multiplication sign between a number and a letter', ['2', '×', 'x', '+', ...String(RUN).split('')], `2*x+${RUN}`],
];

test.describe('#106: typed mathematical characters reach STACK as their keys do', () => {
    /** @type {import('@playwright/test').Page} */
    let page;

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_VISIBLE_CMID || 0), 'the visible value quiz (SME_VISIBLE_CMID)');
        page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await open(page, `/mod/quiz/view.php?id=${env('SME_VISIBLE_CMID')}`);
        await page.getByRole('button',
            {name: /Attempt quiz|Re-attempt quiz|Continue your attempt|Continue the last attempt/}).click();
        const start = page.getByRole('button', {name: /Start attempt/});
        if (await start.count()) {
            await start.click();
        }
        await page.waitForURL(/attempt\.php/);
        await moodleJsReady(page);
        await ready(page);
    });

    test.afterAll(async() => {
        await closeLeftovers();
    });

    for (const [title, commits, maxima] of CASES) {
        test(`${title}: request, validation, stored answer, reload`, async() => {
            await commit(page, commits);
            // STACK's validation of the field, before Check: valid, no notice of the editor.
            await expect(page.locator(`${que(2)} .sme-local-validation:not([hidden])`)).toHaveCount(0);
            const request = await check(page, 2);
            expect(compact(posted(request, 2))).toBe(maxima);
            expect(compact(stored().slots['2'].vars.ans1)).toBe(maxima);
            // After the reload STACK shows its validation for the stored answer, without an error.
            await expect(page.locator(`${que(2)} .stackinputerror`)).toHaveCount(0);
            expect(compact(await page.locator(field(2)).inputValue())).toBe(maxima);
        });
    }

    test('Backspace after a typed superscript removes it, not the base', async() => {
        await commit(page, ['x', '²']);
        expect(await latexOf(page, 2)).toBe('x^{2}');
        // The cursor stands after the exponent, as after any structure: the first Backspace
        // steps into it (MathQuill's rule for every structure), the second removes the "2". The
        // base stays.
        await page.keyboard.press('Backspace');
        expect(await latexOf(page, 2)).toBe('x^{2}');
        await page.keyboard.press('Backspace');
        const after = await latexOf(page, 2);
        expect(after).not.toContain('2');
        expect(after.replace(/\^\{\s*\}/, '')).toBe('x');
        // Enter adds nothing and changes nothing in a single-line editor.
        await page.keyboard.press('Enter');
        expect(await latexOf(page, 2)).toBe(after);
    });

    test('a character without a contract is not guessed: the editor says so, STACK decides', async() => {
        await commit(page, ['x', '≈', '2']);
        const value = await page.locator(field(2)).inputValue();
        expect(value).toContain('≈');
        const notice = page.locator(`${que(2)} .sme-local-validation:not([hidden])`);
        await expect(notice).toHaveAttribute('data-problems', /unicode_approx/);
    });

    test('× typed between letters is not decided by the editor: notice, sent as typed', async() => {
        await commit(page, ['a', '×', 'b']);
        expect(await latexOf(page, 2)).toBe('a\\timessign b');
        expect(await page.locator(field(2)).inputValue()).toContain('×');
        const notice = page.locator(`${que(2)} .sme-local-validation:not([hidden])`);
        await expect(notice).toHaveAttribute('data-problems', /unicode_times/);
    });

    test('equiv input: a step with a middle dot is stored as the key would write it', async() => {
        const rows = page.locator(`${que(3)} .sme-equiv-row`);
        const before = await rows.count();
        await page.locator(`${que(3)} .sme-equiv-wrap > button.btn`).last().click();
        await expect(rows).toHaveCount(before + 1);
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Backspace');
        for (const text of ['1', '+', '2', '·', ...String(27 + RUN).split('')]) {
            await page.keyboard.insertText(text);
        }
        await page.waitForTimeout(400);
        const request = await check(page, 3);
        const lines = String(posted(request, 3)).split('\n').map(compact);
        expect(lines[lines.length - 1]).toBe(`1+2*${27 + RUN}`);
        const storedLines = String(stored().slots['3'].vars.ans1).split(/\r?\n/).map(compact).filter((l) => l);
        expect(storedLines[storedLines.length - 1]).toBe(`1+2*${27 + RUN}`);
    });

    // Input.imeSetComposition is a Chromium DevTools command: the case exists in Chromium runs
    // only - not defined elsewhere rather than skipped, so a Firefox run has no skip to explain.
    if ((process.env.SME_BROWSER || 'chromium') === 'chromium') {
        test('simulated IME composition (Chromium CDP), then commit: the committed text counts', async() => {
            await commit(page, []);
            const cdp = await page.context().newCDPSession(page);
            // The composition shows provisional text; only the commit becomes input.
            await cdp.send('Input.imeSetComposition', {text: '３', selectionStart: 1, selectionEnd: 1});
            await cdp.send('Input.imeSetComposition', {text: '３＋', selectionStart: 2, selectionEnd: 2});
            await cdp.send('Input.insertText', {text: '３＋ｙ'});
            await page.waitForTimeout(400);
            expect(await latexOf(page, 2)).toBe('3+y');
            expect(compact(await page.locator(field(2)).inputValue())).toBe('3+y');
        });

        test('text typed right before an IME composition: every committed character once (sme.9)', async() => {
            // A character arrives as text input (soft keyboard, character viewer), then an IME
            // composes. The text input left MathQuill's typedText registered; before sme.9 the
            // composition's first event ran it and it took the provisional "３": x33+y.
            await commit(page, ['x']);
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Input.imeSetComposition', {text: '３', selectionStart: 1, selectionEnd: 1});
            await cdp.send('Input.imeSetComposition', {text: '３＋', selectionStart: 2, selectionEnd: 2});
            await cdp.send('Input.insertText', {text: '３＋ｙ'});
            await expect.poll(() => latexOf(page, 2)).toBe('x3+y');
            await expect.poll(async() => compact(await page.locator(field(2)).inputValue())).toBe('x3+y');
        });
    }
});
