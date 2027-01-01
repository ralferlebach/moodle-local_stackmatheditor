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
const AxeBuilder = require('@axe-core/playwright').default;
const {closePage, closeLeftovers, submitAllAndFinish, moodleJsReady} = require('./helpers');
const {PHONE, field, que, key, siteMethods, stored, attempt, focus, flick, expectValue, connectController,
    controller} = require('./flick-helpers');

test.describe.configure({timeout: 180000});

const STUDENT = 'sme_flick_student';
const OTHER = 'sme_flick_other';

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
    // What the page has without the editor is Moodle's: on 5.3 the closed drawer of the blocks is 4 pixels too wide in
    // WebKit and in Firefox.
    const [wide, bare] = await page.evaluate(() => {
        const over = () => Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
        const parts = Array.from(document.querySelectorAll('.sme-input-wrap, .sme-flick'));
        const first = over();
        const shown = parts.map((part) => part.style.display);
        parts.forEach((part) => {
            part.style.display = 'none';
        });
        const second = over();
        parts.forEach((part, i) => {
            part.style.display = shown[i];
        });
        return [first, second];
    });
    expect(wide).toBeLessThanOrEqual(bare);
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

for (const [name, options, how] of [['the mouse', {viewport: {width: 1000, height: 900}}, 'mouse'], ['a finger', PHONE, 'touch']]) {
    test(`a button of the page is hit with ${name} while the keys are shown: the page keeps still until it is`, async({browser}) => {
        const page = await attempt(browser, STUDENT, options);
        const next = page.locator('[type="submit"][name="next"]').first();
        await focus(page, 3);
        // The button above the keys, where a student scrolls it to.
        await page.evaluate(() => {
            const button = document.querySelector('[type="submit"][name="next"]');
            const keys = document.querySelector('.sme-flick').getBoundingClientRect();
            // The window or, in a wide one, a part of Moodle's page scrolls.
            for (let part = button.parentElement; part; part = part.parentElement) {
                part.scrollBy({top: button.getBoundingClientRect().bottom + 20 - keys.top, behavior: 'instant'});
            }
        });
        await page.waitForTimeout(600);
        const box = await next.boundingBox();
        const at = {x: box.x + box.width / 2, y: box.y + box.height / 2};
        expect(await page.evaluate(({x, y}) => document.elementFromPoint(x, y).name, at)).toBe('next');
        const left = page.waitForURL(/summary\.php/);
        if (how === 'touch' && await page.evaluate(() => navigator.maxTouchPoints > 0)) {
            await page.touchscreen.tap(at.x, at.y);
        } else {
            await page.mouse.move(at.x, at.y);
            await page.mouse.down();
            await page.waitForTimeout(150);
            expect((await next.boundingBox()).y).toBe(box.y);
            await page.mouse.up();
        }
        await left;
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
    const page = await attempt(browser, OTHER, {}, connectController);
    const {frames, press, stick} = controller(page);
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
