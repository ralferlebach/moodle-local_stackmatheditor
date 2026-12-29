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
 * #106: characters typed with a real keyboard layout - German (de) under X11 - and AltGr.
 *
 * Not the browser's insertText (unicode.spec.js): the keys go through the X server
 * (xdotool, XTEST) with the layout "de" loaded by setxkbmap, into a visible Chromium on that
 * display. X turns AltGr+2 into "²", AltGr+3 into "³", AltGr+, into "·" and AltGr+Shift+, into
 * "×", exactly as on a Linux desktop with a German keyboard. The page records every keydown
 * (key, code, AltGraph state) to show that the characters came as key events of that layout, not
 * as inserted text. Then Check: request, STACK's stored answer and the field after the reload.
 *
 * Runs only with SME_XKB_DISPLAY (tests/release/xkb/run-xkb.sh: Xvfb, setxkbmap de, this spec
 * in a visible browser). Windows (AltGr+2/3 there) and Android long press are not available in
 * the development environment; docs/UNICODE.md names that limit.
 *
 * Quiz: SME_VISIBLE_CMID, slot 2 (algebraic), with an account of its own (sme_xkb_student).
 *
 * Starting conditions (CI run 49596411975, Moodle 4.5: the run waited 60 s for an editor that the
 * site had switched off, left so by a default run ended at its time limit): global-setup.js puts
 * back a site switch an interrupted run left behind; the run's own account has no attempt but the
 * one it starts; and when the editor of slot 2 does not appear, the failure says why - the site's
 * editor mode, the page, whether the field is there, the browser's errors - instead of a bare
 * timeout. Nothing is retried or relaxed: the editor has to mount, the keys have to be real.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closeLeftovers, requireFixture, moodleJsReady, checkReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const STUDENT = 'sme_xkb_student';
const DISPLAY = process.env.SME_XKB_DISPLAY;
const field = (slot) => `[name$=":${slot}_ans1"]`;
const que = (slot) => `.que:has(${field(slot)})`;
const compact = (s) => String(s).replace(/\s+/g, '');

/**
 * Run xdotool on the X display of the test.
 *
 * @param {...string} args Arguments.
 * @returns {string} Output.
 */
function xdo(...args) {
    return execFileSync('xdotool', args, {env: Object.assign({}, process.env, {DISPLAY: DISPLAY})}).toString();
}

/**
 * Press keys of the physical keyboard. A step is a key name ("x", "2", "comma", "plus") or
 * "AltGr+<key>" / "AltGr+Shift+<key>": AltGr is the de layout's ISO_Level3_Shift (right Alt).
 *
 * @param {string[]} steps Keys.
 */
function press(steps) {
    for (const step of steps) {
        const parts = step.split('+');
        const key = parts.pop();
        const mods = parts.map((m) => (m === 'AltGr' ? 'ISO_Level3_Shift' : m));
        mods.forEach((m) => xdo('keydown', m));
        xdo('key', key);
        mods.reverse().forEach((m) => xdo('keyup', m));
    }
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
    const boundary = ((request.headers()['content-type'] || '').match(/boundary=(.+)$/) || [])[1];
    const re = new RegExp(`:${slot}_ans1$`);
    if (boundary) {
        for (const part of body.split('--' + boundary)) {
            const m = part.match(/name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/);
            if (m && re.test(m[1])) {
                return m[2];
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
 * What the question engine stored for the student's latest attempt.
 *
 * @returns {Object} attempt-state.php output.
 */
function stored() {
    return JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', STUDENT, env('SME_VISIBLE_CMID')]).toString());
}

/** Browser errors of the page, for the diagnosis. */
const pageErrors = [];

/**
 * Why the editor of slot 2 is not there: what the site and the page say.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<string>} One line.
 */
async function diagnosis(page) {
    const mode = execFileSync('php', [__dirname + '/editor-switch.php']).toString().trim();
    const fieldThere = await page.locator(field(2)).count();
    const containers = await page.locator('.sme-mq-container').count();
    return `site editor mode ${mode} (0 = off for the site), page ${page.url()}, slot 2 field `
        + `${fieldThere ? 'present' : 'missing'}, editor containers ${containers}, browser errors: `
        + (pageErrors.length ? pageErrors.slice(0, 5).join(' | ') : 'none');
}

/**
 * Wait for the editor of slot 2, give the browser window the X focus and the pointer, and record
 * every keydown of the page.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function ready(page) {
    try {
        await page.locator(`${que(2)} .mq-editable-field`).first().waitFor({timeout: 60000});
    } catch (e) {
        throw new Error(`the editor of slot 2 did not appear: ${await diagnosis(page)}\n${e.message}`);
    }
    // Boost moves the focus while the page starts, see attempt() in permissions.spec.js.
    await moodleJsReady(page);
    const win = xdo('search', '--onlyvisible', '--class', 'chrom').trim().split('\n').pop();
    xdo('windowfocus', '--sync', win);
    xdo('mousemove', '--window', win, '200', '200');
    await page.evaluate(() => {
        window.smeKeys = [];
        document.addEventListener('keydown', (e) => {
            window.smeKeys.push({key: e.key, code: e.code, altgr: e.getModifierState('AltGraph'), composing: e.isComposing});
        }, true);
    });
}

// A per-run constant keeps every answer new: STACK disables Check for an answer it has checked.
const RUN = String((Date.now() % 89) + 2);
const digits = RUN.split('');

const CASES = [
    // [title, keys, characters the keys must give, the Maxima STACK must receive]
    ['AltGr+2 (superscript two)', ['x', 'AltGr+2', 'plus', ...digits], '²', `x^2+${RUN}`],
    ['AltGr+3 (superscript three)', ['x', 'AltGr+3', 'plus', ...digits], '³', `x^3+${RUN}`],
    ['AltGr+comma (middle dot)', ['1', 'plus', '3', 'AltGr+comma', 'x', 'plus', ...digits], '·', `1+3*x+${RUN}`],
    ['AltGr+Shift+comma (multiplication sign)', ['2', 'AltGr+Shift+comma', '3', 'plus', ...digits], '×', `2*3+${RUN}`],
];

test.describe('#106: a real German keyboard layout under X11', () => {
    /** @type {import('@playwright/test').Page} */
    let page;

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_VISIBLE_CMID || 0), 'the visible value quiz (SME_VISIBLE_CMID)');
        requireFixture(test, DISPLAY ? 1 : 0, 'an X display with the de layout (SME_XKB_DISPLAY)');
        page = await openPage(browser);
        page.on('pageerror', (error) => pageErrors.push(error.message));
        page.on('console', (message) => {
            if (message.type() === 'error') {
                pageErrors.push(message.text());
            }
        });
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

    for (const [title, keys, char, maxima] of CASES) {
        test(`${title}: key events of the layout, request, stored answer, reload`, async() => {
            await page.locator(`${que(2)} .sme-mq-container`).click();
            await page.keyboard.press('Control+a');
            await page.keyboard.press('Backspace');
            await page.evaluate(() => {
                window.smeKeys = [];
            });
            press(keys);
            await page.waitForTimeout(400);
            const seen = await page.evaluate(() => window.smeKeys);
            test.info().annotations.push({type: 'keydown', description: JSON.stringify(seen)});
            // The character came as a key event of the layout, with AltGr held, not as text input.
            const hit = seen.find((k) => k.key === char);
            expect(hit, `a keydown with key "${char}"`).toBeTruthy();
            expect(hit.altgr).toBe(true);
            expect(hit.composing).toBe(false);

            const button = page.locator(`${que(2)} [type="submit"][name$="-submit"]`);
            await checkReady(page, button);
            const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()),
                {timeout: 90000});
            await Promise.all([page.waitForURL(/attempt\.php/, {waitUntil: 'domcontentloaded', timeout: 90000}), button.click()]);
            const request = await requested;
            await ready(page);
            expect(compact(posted(request, 2))).toBe(maxima);
            expect(compact(stored().slots['2'].vars.ans1)).toBe(maxima);
            expect(compact(await page.locator(field(2)).inputValue())).toBe(maxima);
        });
    }
});
