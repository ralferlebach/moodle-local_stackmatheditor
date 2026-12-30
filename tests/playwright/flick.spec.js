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
 * The Flick keys (#117) and the controller (#118) in a real quiz (seed.php, SME_FLICK_CMID): one line,
 * several lines, equivalence reasoning. What STACK gets is read from its own input and from the question
 * engine.
 *
 * The finger is Chromium's (DevTools protocol), the controller is a stand-in for navigator.getGamepads():
 * real devices are part of the manual acceptance (docs/MANUAL-ACCEPTANCE.md).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const path = require('path');
const {execFileSync} = require('child_process');
const AxeBuilder = require('@axe-core/playwright').default;
const {env, loginAs, open, openPage, closePage, closeLeftovers, submitAllAndFinish, moodleJsReady} = require('./helpers');

test.describe.configure({timeout: 180000});

const STUDENT = 'sme_flick_student';
const OTHER = 'sme_flick_other';
// Playwright's Firefox has neither isMobile nor the DevTools protocol for touches: there the mouse flicks.
const PHONE = process.env.SME_BROWSER === 'firefox' ? {viewport: {width: 390, height: 844}}
    : {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true};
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
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [from]});
        if (at) {
            await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [to]});
        }
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
        await cdp.detach();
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

let before;

test.beforeAll(() => {
    before = siteMethods('none,softkeyboard,flick');
});

test.afterEach(closeLeftovers);

test.afterAll(() => {
    siteMethods(before);
});

test('on a phone: write, undo, submit, graded; nothing scrolls sideways', async({browser}) => {
    const page = await attempt(browser, STUDENT, PHONE);
    await expect(page.locator(`${que(1)} .sme-method-select`)).toHaveValue('flick');
    await focus(page, 1);
    // The keyboard of the phone stays away.
    await expect(page.locator(`${que(1)} .mq-editable-field textarea`).first()).toHaveAttribute('inputmode', 'none');
    await flick(page, 'foot3');
    await flick(page, 'operations3');
    await flick(page, 'foot3', 1);
    await expectValue(page, 1, 'a*b');
    await flick(page, 'tab0');
    await expectValue(page, 1, 'a*b7');
    await flick(page, 'operations2', 1);
    await expectValue(page, 1, 'a*b');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // Leave the field: the keys are gone and the page can be used.
    await flick(page, 'foot6');
    await expect(page.locator('.sme-flick')).toHaveCount(0);
    await page.locator('[type="submit"][name="next"]').first().click();
    await page.waitForURL(/summary\.php/);
    await submitAllAndFinish(page);
    const state = stored(STUDENT);
    expect([state.slots[1].vars.ans1.replace(/ /g, ''), Number(state.slots[1].fraction)]).toEqual(['a*b', 1]);
    await closePage(page);
});

for (const [width, height] of [[360, 640], [390, 844], [844, 390], [820, 1180], [1180, 820]]) {
    test(`${width} x ${height}: every symbol of every key lies in the window, the field above the keys`, async({browser}, info) => {
        const page = await attempt(browser, STUDENT, {viewport: {width, height}});
        await focus(page, 1);
        // Moodle 5.x scrolls smoothly: the field is there a moment later.
        await expect.poll(() => page.evaluate((selector) => {
            const rect = (el) => el.getBoundingClientRect();
            return rect(document.querySelector('.sme-flick')).top - rect(document.querySelector(selector)).bottom;
        }, `${que(1)} .mq-editable-field`)).toBeGreaterThanOrEqual(0);
        const tabs = await page.locator('.sme-flick-tab').count();
        let seen = 0;
        for (let tab = 0; tab < tabs; tab++) {
            await page.locator('.sme-flick-tab').nth(tab).click();
            const outside = await page.evaluate(async() => {
                const found = [];
                let count = 0;
                const press = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true,
                    pointerId: 7, pointerType: 'touch', clientX: x, clientY: y}));
                for (const id of Array.from(document.querySelectorAll('.sme-flick-key:not(:disabled)')).map((el) => el.dataset.key)) {
                    const el = document.querySelector(`[data-key="${id}"]`);
                    const own = el.getBoundingClientRect();
                    if (own.left < 0 || own.top < 0 || own.right > innerWidth + 0.5 || own.bottom > innerHeight + 0.5) {
                        found.push(id);
                    }
                    press(el, 'pointerdown', own.left + 5, own.top + 5);
                    document.querySelectorAll('.sme-flick-petal').forEach((petal) => {
                        const box = petal.getBoundingClientRect();
                        count++;
                        if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight
                                || petal.scrollWidth > petal.clientWidth + 1) {
                            found.push(`${id} ${petal.textContent}`);
                        }
                    });
                    press(document, 'pointercancel', 0, 0);
                }
                return {found, count};
            });
            expect(outside.found).toEqual([]);
            seen += outside.count;
        }
        expect(seen).toBeGreaterThan(150);
        const result = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
            .include('.sme-flick').include('.sme-method-choice').analyze();
        await info.attach('axe', {body: JSON.stringify(result.violations, null, 2), contentType: 'application/json'});
        expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 5)}`)).toEqual([]);
        await info.attach('keys', {body: await page.screenshot(), contentType: 'image/png'});
        await closePage(page);
    });
}

test('the choice works at this field at once, at the others from the next page on', async({browser}) => {
    const page = await attempt(browser, OTHER);
    await focus(page, 1);
    await page.keyboard.type('a');
    await expectValue(page, 1, 'a');
    const select = page.locator(`${que(1)} .sme-method-select`);
    await select.selectOption('softkeyboard');
    await expect(page.locator(`${que(1)} .sme-toolbar`)).toHaveCount(1);
    await expect(page.locator(`${que(2)} .sme-toolbar`)).toHaveCount(0);
    await select.selectOption('none');
    await expect(page.locator(field(1))).toBeVisible();
    await page.locator(field(1)).fill('a*b');
    await select.selectOption('flick');
    await expectValue(page, 1, 'a*b');
    await expect(page.locator(`${que(1)} .mq-editable-field`)).toContainText('b');
    await select.selectOption('softkeyboard');
    await page.reload();
    await moodleJsReady(page);
    await expect(page.locator(`${que(2)} .sme-toolbar`)).toHaveCount(1);
    await expect(page.locator(`${que(2)} .sme-method-select`)).toHaveValue('softkeyboard');
    await closePage(page);
});

test('several lines and equations with the keys', async({browser}) => {
    const page = await attempt(browser, OTHER, {viewport: {width: 390, height: 844}});
    await focus(page, 2);
    await flick(page, 'foot3', 3);
    await flick(page, 'operations5');
    await flick(page, 'tab6');
    await flick(page, 'foot6');
    await flick(page, 'tab7');
    await expectValue(page, 2, 'x=1\nx=12');
    await flick(page, 'foot5', 2);
    await flick(page, 'tab8');
    await expect.poll(async() => (await page.locator(field(2)).inputValue()).split('\n')[0].replace(/ /g, '')).toMatch(/3/);
    await flick(page, 'operations2', 1);
    await flick(page, 'operations2', 1);
    await flick(page, 'operations2', 1);
    await expectValue(page, 2, 'x=1');
    await focus(page, 3);
    await flick(page, 'foot3', 3);
    await flick(page, 'operations5');
    await flick(page, 'tab6');
    await flick(page, 'foot6', 3);
    await flick(page, 'tab7');
    await expect.poll(async() => (await page.locator(field(3)).inputValue()).replace(/ /g, '')).toMatch(/^\(?x=1\)?nounand\(?x=12\)?$/);
    await closePage(page);
});

test('without a finger: keyboard alone, and the way back to the field', async({browser}) => {
    const page = await attempt(browser, OTHER);
    await focus(page, 1);
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.locator(`${que(1)} .sme-flick-open`).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => !!document.activeElement.closest('.sme-flick'))).toBe(true);
    await page.locator(key('operations0')).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.sme-flick-petal').first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator(key('operations0'))).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.type('1');
    await expect.poll(() => page.evaluate((selector) => window.MathQuill.getInterface(2)(document.querySelector(selector)).latex(),
        `${que(1)} .mq-editable-field`)).toMatch(/^\\frac\{1\}/);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await expectValue(page, 1, '');
    await closePage(page);
});

test('a method that cannot be loaded: the toolbar takes over, the answer can be written', async({browser}) => {
    const page = await attempt(browser, OTHER, {}, async(p) => {
        // Moodle sends the modules of all plugins in one file: there it is missing, and alone it cannot be had.
        await p.route(/smeinput_flick/, (route) => route.abort());
        await p.route(/requirejs\.php/, async(route) => {
            const response = await route.fetch();
            await route.fulfill({response, body: (await response.text()).split('"smeinput_flick/method"').join('"gone/method"')});
        });
    });
    await expect(page.locator(`${que(1)} .sme-toolbar`)).toHaveCount(1);
    await expect(page.locator(`${que(1)} .sme-method-note`)).toContainText('Flick');
    await page.locator(`${que(1)} .mq-editable-field`).click();
    await page.keyboard.type('a*b');
    await expectValue(page, 1, 'a*b');
    await closePage(page);
});

test('a controller writes while the field has the focus, and only then', async({browser}) => {
    const page = await attempt(browser, OTHER, {}, (p) => p.addInitScript(() => {
        const pad = {index: 0, mapping: 'standard', connected: true, axes: [0, 0, 0, 0],
            buttons: Array.from({length: 17}, () => ({pressed: false, value: 0}))};
        window.smePad = pad;
        navigator.getGamepads = () => [pad];
    }));
    const frames = () => page.waitForTimeout(80);
    const press = async(button) => {
        await page.evaluate((b) => {
            window.smePad.buttons[b] = {pressed: true, value: 1};
        }, button);
        await frames();
        await page.evaluate((b) => {
            window.smePad.buttons[b] = {pressed: false, value: 0};
        }, button);
        await frames();
    };
    const stick = async(axes) => {
        await page.evaluate((a) => {
            window.smePad.axes = a;
        }, axes);
        await frames();
    };
    await press(0);
    await expectValue(page, 1, '');
    await focus(page, 1);
    // The wide keys have no page of digits on the left: the letters come first there.
    await page.setViewportSize({width: 600, height: 900});
    await frames();
    await stick([-1, -1, 0, 0]);
    await press(0);
    await expectValue(page, 1, '7');
    await stick([-1, -1, 0, -1]);
    await stick([0, 0, 0, 0]);
    await expectValue(page, 1, '7^7');
    await press(8);
    await expectValue(page, 1, '7');
    await press(1);
    await expectValue(page, 1, '');
    await closePage(page);
});
