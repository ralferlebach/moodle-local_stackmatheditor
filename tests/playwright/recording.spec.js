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
 * Recordings of real devices, played in the browser (#117, #118), and the tool that makes them.
 *
 * tests/device/record.js notes on a device what fingers, controller and keyboard did and which values STACK's inputs
 * came to. Every file in tests/device/recordings is played here with the same input, and the values must be the same:
 * what differs is the device's doing. SME_RECORDING=/path/file.json plays one more file, without putting it there.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const {test, expect} = require('@playwright/test');
const {closePage, closeLeftovers} = require('./helpers');
const {PHONE, que, siteMethods, attempt, focus, flick, expectValue, toSummary} = require('./flick-helpers');
const replay = require('./replay');

test.describe.configure({timeout: 240000});

const STUDENT = 'sme_flick_answer';
const DIR = path.join(__dirname, '..', 'device', 'recordings');
const FILES = fs.readdirSync(DIR).filter((file) => file.endsWith('.json')).sort().map((file) => path.join(DIR, file));

/**
 * Play a recording in a new attempt.
 *
 * @param {import('@playwright/test').Browser} browser Browser.
 * @param {Object} wanted Recording.
 * @returns {Promise<string[]>} Differences.
 */
async function played(browser, wanted) {
    const [width, height] = wanted.entries.find((entry) => entry.kind === 'view').window;
    const touch = wanted.device.touch > 0;
    const page = await attempt(browser, STUDENT, {viewport: {width: Math.round(width), height: Math.round(height)},
        hasTouch: touch, isMobile: touch}, (each) => replay.prepare(each));
    await replay.play(page, wanted);
    const got = await replay.recording(page);
    await closePage(page);
    return replay.differences(wanted, got);
}

let before;

test.beforeAll(() => {
    before = siteMethods('none,softkeyboard,flick');
});

test.afterEach(closeLeftovers);

test.afterAll(() => {
    siteMethods(before);
});

test('what is recorded can be played: fingers, keyboard, another method, the next page; a wrong value is found', async({browser}) => {
    const page = await attempt(browser, STUDENT, PHONE, (each) => replay.prepare(each));
    const panel = page.locator('.sme-device-recorder');
    await focus(page, 1);
    await flick(page, 'foot3');
    await flick(page, 'operations3');
    await flick(page, 'foot3', 1);
    await expectValue(page, 1, 'a*b');
    // The panel takes neither the focus nor the keys, and hands over a file.
    await panel.locator('button').first().click();
    await expect(page.locator(`${que(1)} .mq-editable-field textarea`).first()).toBeFocused();
    await expect(page.locator('.sme-flick')).toHaveCount(1);
    await page.evaluate(() => {
        navigator.canShare = undefined;
    });
    const [download] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', {name: 'Save'}).click()]);
    expect(download.suggestedFilename()).toMatch(/^sme-recording-[\dTZ-]+\.json$/);
    const file = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    expect([file.format, file.entries.filter((entry) => entry.kind === 'down' && entry.target.key).length]).toEqual([1, 3]);
    await panel.locator('button').first().click();
    // What the device's own keyboard writes, at another field with another method.
    await page.locator(`${que(2)} .sme-method-select`).selectOption('softkeyboard');
    await page.locator(`${que(2)} .mq-editable-field`).first().click();
    await page.keyboard.type('x+1');
    await expectValue(page, 2, 'x+1');
    await page.waitForTimeout(500);
    expect(await toSummary(page, 1)).toBe('a*b');
    await page.waitForTimeout(500);
    const wanted = await replay.recording(page);
    expect(wanted.entries.filter((entry) => entry.kind === 'page').map((entry) => entry.path))
        .toEqual(['mod/quiz/attempt.php', 'mod/quiz/summary.php']);
    await closePage(page);
    expect(await played(browser, wanted)).toEqual([]);
    // The device came to another value: that is said.
    const other = JSON.parse(JSON.stringify(wanted));
    const last = other.entries.filter((entry) => entry.kind === 'value' && entry.field === '1_ans1').pop();
    last.value = 'a*c';
    expect(await played(browser, other)).toEqual([
        expect.stringMatching(/^page 1, 1_ans1: "a\*c" was not reached, the replay has .*"a\*b"/),
        'page 1, 1_ans1: ends with "a*b" instead of "a*c"'
    ]);
});

for (const file of FILES.concat(process.env.SME_RECORDING || [])) {
    test(`recording ${path.basename(file)}`, async({browser}, info) => {
        const wanted = JSON.parse(fs.readFileSync(file, 'utf8'));
        info.annotations.push({type: 'device', description: wanted.device.agent});
        expect(await played(browser, wanted)).toEqual([]);
    });
}
