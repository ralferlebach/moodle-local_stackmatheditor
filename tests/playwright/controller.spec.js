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
 * The controller, by the browser's real Gamepad API (#118; firefox profile only).
 *
 * flick.spec.js and flick-answer.spec.js replace navigator.getGamepads(). Here nothing of the page is replaced:
 * Firefox has a test service that puts a controller below the page, where a driver would, and the browser does the
 * rest - it hides a controller until it is used, hands out new states per frame, reports it gone. The service exists
 * only in the start options below, which are Mozilla's own for automated tests and make that Firefox refuse every
 * address outside this machine. What stays for a hand is what lies below the browser: the plug, the driver, the
 * mapping the system gives a model (docs/MANUAL-ACCEPTANCE.md, 2b j).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const {test, expect} = require('@playwright/test');
const {open, closePage, closeLeftovers, submitAllAndFinish, moodleJsReady} = require('./helpers');
const {field, que, siteMethods, stored, attempt, focus, expectValue, realController, toSummary} = require('./flick-helpers');
const replay = require('./replay');

test.describe.configure({timeout: 240000});
test.use({launchOptions: {
    env: Object.assign({}, process.env, {MOZ_DISABLE_NONLOCAL_CONNECTIONS: '1'}),
    firefoxUserPrefs: {
        'dom.gamepad.test.enabled': true,
        'security.turn_off_all_security_so_that_viruses_can_take_over_this_computer': true
    },
    // Requests to other machines (MathJax) end at a closed door of this one instead of ending the browser.
    proxy: {server: 'http://127.0.0.1:9', bypass: '127.0.0.1,localhost'}
}});

const STUDENT = 'sme_flick_answer';
const VIEW = {viewport: {width: 600, height: 900}};
const XBOX = {id: '045e-02ea-Microsoft X-Box One S pad', buttons: 17, known: true};
const MODELS = [
    XBOX,
    {id: '054c-0ce6-DualSense Wireless Controller', buttons: 18, known: true},
    {id: '057e-2009-Nintendo Switch Pro Controller', buttons: 18, known: true}
];
const A = 0;
const B = 1;
const LT = 6;
const RT = 7;
const BACK = 8;
const START = 9;
const REST = [0, 0, 0, 0];
const outside = (page) => page.locator('h1').first().click({position: {x: 2, y: 2}});
const seen = (page) => page.evaluate(() => Array.from(navigator.getGamepads()).filter(Boolean).length);
const answer = async(page, slot = 1) => (await page.locator(field(slot)).inputValue()).replace(/ /g, '');

/**
 * A stick on its way out and back, as a hand moves it: twelve steps out, a while there with a trembling hand, back
 * in ten, over the middle and to rest beside it.
 *
 * @param {number} x Direction.
 * @param {number} y Direction.
 * @returns {number[][]} Axes of both sticks, the right one moving.
 */
function sweep(x, y) {
    const ways = [];
    for (let i = 1; i <= 12; i++) {
        ways.push(i / 12);
    }
    ways.push(0.97, 1, 0.96, 0.99, 1, 0.95);
    for (let i = 9; i >= 0; i--) {
        ways.push(i / 10);
    }
    ways.push(-0.22, -0.1, 0.06, 0.09, 0.08);
    return ways.map((way) => [0.04, -0.05, x * way, y * way]);
}

let before;

test.beforeAll(() => {
    before = siteMethods('none,softkeyboard,flick');
});

test.afterEach(closeLeftovers);

test.afterAll(() => {
    siteMethods(before);
});

test('the browser shows the controller when it is used; that press writes nothing, the next one does; to the grade', async({browser}) => {
    const page = await attempt(browser, STUDENT, VIEW, (each) => replay.prepare(each, false));
    const address = page.url();
    let pad = await realController(page, XBOX);
    await focus(page, 1);
    await pad.frames();
    expect(await seen(page)).toBe(0);
    await pad.press(A);
    expect(await seen(page)).toBe(1);
    await expect(page.locator('.sme-flick')).toContainText('Controller connected.');
    await expectValue(page, 1, '');
    // a, times, b: the row below with RT, the operations with LT.
    await pad.hold(RT);
    await pad.stick(REST);
    await pad.press(A);
    await pad.release(RT);
    await expectValue(page, 1, 'a');
    await pad.hold(LT);
    await pad.stick([-1, 0, 0, 0]);
    await pad.press(A);
    await pad.release(LT);
    await pad.stick(REST);
    await pad.hold(RT);
    await pad.path(sweep(-1, 0));
    await pad.release(RT);
    await expectValue(page, 1, 'a*b');
    await pad.press(B);
    await expectValue(page, 1, 'a*');
    await pad.press(BACK);
    await expectValue(page, 1, 'a*b');
    await page.waitForTimeout(500);
    if (process.env.SME_RECORDING_OUT) {
        // tests/device/README.md: the example recording comes from here.
        fs.writeFileSync(process.env.SME_RECORDING_OUT, JSON.stringify(await replay.recording(page)) + '\n');
    }
    // Start leaves the field: the keys are gone, the controller writes nothing more.
    await pad.press(START);
    await expect(page.locator('.sme-flick')).toHaveCount(0);
    await pad.press(B);
    await expectValue(page, 1, 'a*b');
    expect(await toSummary(page, 1)).toBe('a*b');
    expect(stored(STUDENT).slots[1].vars.ans1.replace(/ /g, '')).toBe('a*b');
    await open(page, address);
    await moodleJsReady(page);
    await expectValue(page, 1, 'a*b');
    // A new page: the controller is unknown again, and its first press deletes nothing.
    pad = await realController(page, XBOX);
    await focus(page, 1);
    await pad.press(B);
    await expectValue(page, 1, 'a*b');
    await outside(page);
    expect(await toSummary(page, 1)).toBe('a*b');
    await submitAllAndFinish(page);
    const state = stored(STUDENT);
    expect([state.slots[1].vars.ans1.replace(/ /g, ''), Number(state.slots[1].fraction)]).toEqual(['a*b', 1]);
    await closePage(page);
});

test('sticks and triggers as a hand moves them: one symbol per way out and back, none from drift', async({browser}) => {
    const page = await attempt(browser, STUDENT, VIEW);
    const pad = await realController(page, XBOX);
    await focus(page, 1);
    await pad.press(LT);
    // Drift beside the middle for a second marks the key in the middle and writes nothing.
    await pad.path(Array.from({length: 60}, (unused, i) => [0.12, -0.1, 0.15 * Math.sin(i), 0.18 * Math.cos(i)]));
    await expect(page.locator('.sme-flick-marked')).toHaveAttribute('data-key', 'tab4');
    await expectValue(page, 1, '');
    // A half pressed trigger is not held, a trembling stick around the border writes nothing by itself.
    await pad.trigger(RT, [0.1, 0.3, 0.45]);
    await expect(page.locator('.sme-flick-marked')).toHaveAttribute('data-key', 'tab4');
    await pad.trigger(RT, [0.7, 1]);
    await expect(page.locator('.sme-flick-marked')).toHaveAttribute('data-key', 'foot3');
    await pad.path(Array.from({length: 40}, (unused, i) => [0, 0, i % 2 ? -0.58 : -0.63, 0]));
    await expectValue(page, 1, '');
    await expect(page.locator('.sme-flick-chosen')).toHaveAttribute('data-place', '1');
    await pad.path([[0, 0, -0.3, 0], [0, 0, 0.05, 0]]);
    await expectValue(page, 1, 'b');
    // Three ways out and back are three symbols, the bounce over the middle is none.
    for (const count of [2, 3, 4]) {
        await pad.path(sweep(-1, 0));
        await expect.poll(async() => (await answer(page)).replace(/\*/g, '')).toBe('b'.repeat(count));
    }
    await pad.trigger(RT, [0.6, 0.2, 0]);
    // B while a place is pointed at takes it back.
    const value = await answer(page);
    await pad.stick([0, 0, 0, -1]);
    await pad.press(B);
    await pad.stick(REST);
    await page.waitForTimeout(400);
    expect(await answer(page)).toBe(value);
    await closePage(page);
});

test('the plug: pulled while a place is shown, put back while a button is held, exchanged for another one', async({browser}) => {
    const page = await attempt(browser, STUDENT, VIEW);
    let pad = await realController(page, XBOX);
    await focus(page, 1);
    await pad.press(A);
    await pad.press(A);
    const value = await answer(page);
    expect(value).not.toBe('');
    // Pulled while the stick points: the place closes, nothing is written, now or later.
    await pad.stick([0, 0, 0, -1]);
    await expect(page.locator('.sme-flick-chosen')).toHaveCount(1);
    await pad.remove();
    expect(await seen(page)).toBe(0);
    await expect(page.locator('.sme-flick-chosen')).toHaveCount(0);
    await expect(page.locator('.sme-flick-marked')).toHaveCount(0);
    // Back again, with B held and the stick out: neither deletes nor writes until it is done anew.
    pad = await realController(page, XBOX);
    await pad.together(B, [0, 0, 0, -1]);
    await pad.release(B);
    await pad.stick(REST);
    await page.waitForTimeout(400);
    expect(await answer(page)).toBe(value);
    await pad.press(B);
    await expectValue(page, 1, '');
    // A second one: the one that is used writes, taking it up writes nothing.
    const second = await realController(page, MODELS[1]);
    await second.press(A);
    await expectValue(page, 1, '');
    await second.press(A);
    await expectValue(page, 1, value);
    await second.remove();
    // The first one speaks again at once: it was at rest when the second one went.
    await pad.press(BACK);
    await expectValue(page, 1, '');
    await pad.remove();
    // One whose buttons the browser does not know is reported and writes nothing; the keyboard goes on.
    const strange = await realController(page, {id: '0079-0006-Generic USB Joystick', buttons: 12, known: false});
    await strange.press(A);
    await strange.press(A);
    await expect(page.locator('.sme-flick')).toContainText('does not know the buttons');
    await expectValue(page, 1, '');
    await page.keyboard.type('7');
    await expectValue(page, 1, '7');
    await closePage(page);
});

for (const model of MODELS) {
    test(`${model.id.slice(10)}, ${model.buttons} buttons: every control does what the documentation says`, async({browser}) => {
        const page = await attempt(browser, STUDENT, VIEW);
        const pad = await realController(page, model);
        const tab = () => page.locator('.sme-flick [data-tab][aria-selected="true"], .sme-flick [data-tab][aria-pressed="true"]')
            .first().getAttribute('data-tab');
        await focus(page, 2);
        await pad.press(16);
        // A at each corner of the left stick: 7, 9, 1, 3.
        for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            await pad.stick([x, y, 0, 0]);
            await pad.press(A);
        }
        await pad.stick(REST);
        await expectValue(page, 2, '7913');
        // Left, B: the 1 goes. Back brings it again.
        await pad.press(14);
        await pad.press(B);
        await expectValue(page, 2, '793');
        await pad.press(BACK);
        await expectValue(page, 2, '7913');
        // Right to the end, X: a new line, which starts as the one above (#130); Y: the first variable; up and down
        // change the line.
        await pad.press(15);
        await pad.press(2);
        await pad.press(3);
        await expectValue(page, 2, '7913\n7913a');
        await pad.press(12);
        await page.keyboard.press('End');
        await pad.press(B);
        await expectValue(page, 2, '791\n7913a');
        await pad.press(13);
        await page.keyboard.press('End');
        await pad.press(B);
        await expectValue(page, 2, '791\n7913');
        // RT and left select: B deletes what is selected.
        await pad.press(12);
        await page.keyboard.press('End');
        await pad.hold(RT);
        await pad.press(14);
        await pad.release(RT);
        await pad.press(B);
        await expectValue(page, 2, '79\n7913');
        // RB and LB: the next page of keys and back.
        const first = await tab();
        await pad.press(5);
        expect(await tab()).not.toBe(first);
        await pad.press(4);
        expect(await tab()).toBe(first);
        // The buttons that have no task do nothing: both sticks pressed, the middle one, the touchpad or capture.
        for (let number = 10; number < model.buttons; number += number === 11 ? 5 : 1) {
            await pad.press(number);
        }
        await page.waitForTimeout(400);
        expect(await answer(page, 2)).toBe('79\n7913');
        await pad.press(START);
        await expect(page.locator('.sme-flick')).toHaveCount(0);
        await expect(page.locator(`${que(2)} .mq-editable-field.mq-focused`)).toHaveCount(0);
        await closePage(page);
    });
}
