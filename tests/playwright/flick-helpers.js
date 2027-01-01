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
 * What the specs of the input methods (#117, #118) share: the quiz, a finger on a key, a controller, and the
 * value on its way from STACK's own input to the question engine.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {expect, devices} = require('@playwright/test');
const path = require('path');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, submitAllAndFinish, moodleJsReady} = require('./helpers');

const BROWSER = process.env.SME_BROWSER || 'chromium';
// Playwright's Firefox has no isMobile: there the mouse flicks. WebKit is the engine of Safari and gets the
// phone's own description; it is not Safari on a phone (no keyboard of the device, no gestures of the system).
const PHONE = {
    chromium: {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true},
    firefox: {viewport: {width: 390, height: 844}},
    webkit: Object.assign({}, devices['iPhone 15'], {viewport: {width: 390, height: 844}})
}[BROWSER];
delete PHONE.defaultBrowserType;
const field = (slot) => `[name$=":${slot}_ans1"]`;
const que = (slot) => `.que:has(${field(slot)})`;
const key = (id) => `.sme-flick-key[data-key="${id}"]`;
const STEPS = [[0, 0], [-1, 0], [0, -1], [1, 0], [0, 1], [-1, -1], [1, -1], [1, 1], [-1, 1]];

/**
 * Read or set the methods the site allows.
 *
 * @param {?string} value New value, null to read.
 * @returns {string} Value before.
 */
function siteMethods(value) {
    const code = `define('CLI_SCRIPT', true); require('${path.join(__dirname, '..', '..', '..', '..', 'config.php')}');`
        + "echo (string) get_config('local_stackmatheditor', 'allowedmethods');"
        + (value === null ? '' : `set_config('allowedmethods', '${value}', 'local_stackmatheditor'); purge_caches(['muc' => true]);`);
    return execFileSync('php', ['-r', code]).toString().trim();
}

/**
 * What the question engine stored.
 *
 * @param {string} user Username.
 * @returns {Object} attempt-state.php output.
 */
const stored = (user) => JSON.parse(
    execFileSync('php', [path.join(__dirname, 'attempt-state.php'), user, env('SME_FLICK_CMID')]).toString());

/**
 * A new attempt, the previous one finished first.
 *
 * @param {import('@playwright/test').Browser} browser Browser.
 * @param {string} user Username.
 * @param {Object} [options] Context options.
 * @param {Function} [before] Called with the page before the attempt is opened.
 * @returns {Promise<import('@playwright/test').Page>} Page.
 */
async function attempt(browser, user, options, before) {
    const page = await openPage(browser, options);
    await loginAs(page, user, env('SME_USER_PASS'));
    const state = stored(user);
    if (state.attempt && state.state === 'inprogress') {
        await open(page, `/mod/quiz/summary.php?attempt=${state.attempt}&cmid=${env('SME_FLICK_CMID')}`);
        await submitAllAndFinish(page);
    }
    if (before) {
        await before(page);
    }
    await open(page, `/mod/quiz/view.php?id=${env('SME_FLICK_CMID')}`);
    await page.getByRole('button', {name: /Attempt quiz|Re-attempt quiz|Continue/}).click();
    const start = page.getByRole('button', {name: /Start attempt/});
    if (await start.count()) {
        await start.click();
    }
    await page.waitForURL(/attempt\.php/);
    await moodleJsReady(page);
    await page.waitForTimeout(800);
    return page;
}

/**
 * Put the focus into the formula field of a slot and wait for the keys.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {number} [row] Row.
 */
async function focus(page, slot, row = 0) {
    await page.locator(`${que(slot)} .mq-editable-field`).nth(row).click();
    await page.locator('.sme-flick').waitFor();
}

/**
 * Use a key: with a real touch where the page has one, else with the mouse.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} id Key.
 * @param {number} [at] Place.
 */
async function flick(page, id, at = 0) {
    const box = await page.locator(key(id)).boundingBox();
    const from = {x: box.x + box.width / 2, y: box.y + box.height / 2};
    const to = {x: from.x + STEPS[at][0] * 25, y: from.y + STEPS[at][1] * 25};
    if (await page.evaluate(() => navigator.maxTouchPoints > 0)) {
        await finger(page, at ? [from, to] : [from]);
    } else {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, {steps: 3});
        await page.mouse.up();
    }
}

/**
 * STACK's own input.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {string} value Expected value without spaces.
 */
async function expectValue(page, slot, value) {
    await expect.poll(async() => (await page.locator(field(slot)).inputValue()).replace(/ /g, ''), {timeout: 6000}).toBe(value);
}

/**
 * A finger on the screen: by the DevTools protocol in Chromium. Playwright has a real tap for the others and no
 * moving finger; there what lies under it gets the pointer events of one.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {Array<{x: number, y: number}>} points Where it goes down, moves to and leaves.
 * @param {string} [last] 'pointercancel' when the system takes the finger away (not in Chromium).
 */
async function finger(page, points, last = 'pointerup') {
    if (BROWSER !== 'chromium') {
        if (points.length === 1 && last === 'pointerup') {
            await page.touchscreen.tap(points[0].x, points[0].y);
            return;
        }
        await page.evaluate(([list, end]) => {
            let target = null;
            const send = (type, at) => {
                target = target || document.elementFromPoint(at.x, at.y);
                target.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, pointerId: 5,
                    pointerType: 'touch', isPrimary: true, clientX: at.x, clientY: at.y}));
            };
            send('pointerdown', list[0]);
            list.slice(1).forEach((at) => send('pointermove', at));
            send(end, list[list.length - 1]);
        }, [points, last]);
        return;
    }
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [points[0]]});
    for (const point of points.slice(1)) {
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [point]});
    }
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    await cdp.detach();
}

/**
 * Put stand-ins for controllers into the page, before it loads.
 *
 * @param {import('@playwright/test').Page} page Page.
 */
async function connectController(page) {
    await page.addInitScript(() => {
        window.smePad = {index: 0, mapping: 'standard', connected: true, axes: [0, 0, 0, 0],
            buttons: Array.from({length: 17}, () => ({pressed: false, value: 0}))};
        window.smePads = [window.smePad];
        navigator.getGamepads = () => window.smePads;
    });
}

/**
 * Wait until the page has read the controller: it does so once per frame, and a busy machine draws one every 130 ms
 * instead of every 16. A fixed time loses presses there.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>} After the third frame from now on.
 */
const drawn = (page) => page.evaluate(() => new Promise((resolve) => {
    let left = 3;
    const next = () => (left-- ? window.requestAnimationFrame(next) : resolve());
    next();
}));

/**
 * The controller's buttons and sticks.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Object} {frames(), hold(button), release(button), press(button), stick(axes)}.
 */
function controller(page) {
    const frames = () => drawn(page);
    const set = async(button, pressed) => {
        await page.evaluate(([b, on]) => {
            window.smePad.buttons[b] = {pressed: on, value: on ? 1 : 0};
        }, [button, pressed]);
        await frames();
    };
    return {
        frames,
        hold: (button) => set(button, true),
        release: (button) => set(button, false),
        press: async(button) => {
            await set(button, true);
            await set(button, false);
        },
        stick: async(axes) => {
            await page.evaluate((a) => {
                window.smePad.axes = a;
            }, axes);
            await frames();
        }
    };
}

/**
 * A controller in the browser itself: Firefox's own test service creates one below the page, and the page meets it
 * by the browser's Gamepad API, with everything that belongs to it - it is not there before it is used, it changes
 * frame by frame, it goes and comes back. Needs the start options of controller.spec.js.
 *
 * @param {import('@playwright/test').Page} page Page; a new one needs a new controller.
 * @param {{id: string, buttons: number, known: boolean}} model What it calls itself, how many buttons it has, and
 *     whether the browser knows them (mapping "standard").
 * @returns {Promise<Object>} {press(button), hold(button), release(button), trigger(button, values), stick(axes),
 *     path(points, pause), together(button, axes), remove(), frames()}; sticks are [x, y, x, y].
 */
async function realController(page, model) {
    const handle = await page.evaluate(async({id, buttons, known}) => {
        // The service needs a window that has asked for controllers once; without, the page ends (Firefox 162).
        window.addEventListener('gamepadconnected', () => null);
        navigator.getGamepads();
        const service = window.smeService = window.smeService || navigator.requestGamepadServiceTest();
        return service.addGamepad(id, known ? service.standardMapping : service.noMapping, service.noHand, buttons, 4, 0, 0, 0);
    }, model);
    // The service reports an event a moment after the call; then the page needs its frames.
    const frames = async() => {
        await page.waitForTimeout(80);
        await drawn(page);
    };
    const button = async(number, value) => {
        await page.evaluate(([pad, b, v]) => {
            window.smeService.newButtonValueEvent(pad, b, v > 0.1, v > 0, v);
        }, [handle, number, value]);
        await frames();
    };
    // One set of axes after the other, each axis an event of its own, as a driver reports them.
    const path = async(points, pause = 16) => {
        await page.evaluate(async([pad, list, wait]) => {
            for (const axes of list) {
                axes.forEach((value, axis) => window.smeService.newAxisMoveEvent(pad, axis, value));
                await new Promise((resolve) => setTimeout(resolve, wait));
            }
        }, [handle, points, pause]);
        await frames();
    };
    return {
        frames, path,
        hold: (number) => button(number, 1),
        release: (number) => button(number, 0),
        press: async(number) => {
            await button(number, 1);
            await button(number, 0);
        },
        trigger: async(number, values) => {
            for (const value of values) {
                await button(number, value);
            }
        },
        stick: (axes) => path([axes]),
        // A button and the sticks in one and the same frame.
        together: async(number, axes) => {
            await page.evaluate(([pad, b, list]) => {
                window.smeService.newButtonValueEvent(pad, b, true, true, 1);
                list.forEach((value, axis) => window.smeService.newAxisMoveEvent(pad, axis, value));
            }, [handle, number, axes]);
            await frames();
        },
        remove: async() => {
            await page.evaluate((pad) => window.smeService.removeGamepad(pad), handle);
            await frames();
        }
    };
}

/**
 * The answer in the body of a request, urlencoded or multipart.
 *
 * @param {import('@playwright/test').Request} request Request.
 * @param {number} slot Slot.
 * @returns {?string} Value without spaces.
 */
function posted(request, slot) {
    const body = request.postData() || '';
    const part = body.match(new RegExp(`name="[^"]*:${slot}_ans1"\\r\\n\\r\\n([\\s\\S]*?)\\r\\n--`));
    const pair = Array.from(new URLSearchParams(part ? '' : body)).find(([name]) => name.endsWith(`:${slot}_ans1`));
    const value = part ? part[1] : pair && pair[1];
    return value === undefined ? null : value.replace(/ /g, '');
}

/**
 * Go to the summary of the attempt.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @returns {Promise<?string>} What the request sent for the slot.
 */
async function toSummary(page, slot) {
    // The keys lie above the lower part of the window while the field has the focus.
    await page.evaluate(() => document.activeElement.blur());
    const request = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()));
    await page.locator('[type="submit"][name="next"]').first().click();
    const sent = posted(await request, slot);
    await page.waitForURL(/summary\.php/);
    return sent;
}

module.exports = {BROWSER, PHONE, field, que, key, siteMethods, stored, attempt, focus, flick, expectValue, finger, connectController,
    controller, realController, posted, toSummary};
