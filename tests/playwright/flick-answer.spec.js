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
 * The answer on its whole way (#117 AK03, AK04; #118 AK02 to AK04): written with the Flick keys or a controller,
 * the same value stands in STACK's own input, in the request, in the stored step of the attempt, in the page after
 * a reload and in the grade. What the student did in between - choosing another method, leaving the field, jumping
 * within the page, holding a button while the focus comes - never writes an old answer.
 *
 * Fingers are Chromium's (DevTools protocol); Firefox and WebKit get taps from Playwright and pointer events of a
 * finger, for they have no protocol for a moving one. Real devices are part of docs/MANUAL-ACCEPTANCE.md.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {env, open, loginAs, openPage, closePage, closeLeftovers, submitAllAndFinish, moodleJsReady} = require('./helpers');
const {BROWSER, PHONE, field, que, key, siteMethods, stored, attempt, focus, flick, expectValue, finger, connectController,
    controller, toSummary} = require('./flick-helpers');

test.describe.configure({timeout: 240000});

const STUDENT = 'sme_flick_answer';
const FIREFOX = BROWSER === 'firefox';
const CHROMIUM = BROWSER === 'chromium';
const NARROW = {viewport: {width: 390, height: 844}};
const select = (page, slot = 1) => page.locator(`${que(slot)} .sme-method-select`);

/**
 * What is selected in the formula field of a slot, as LaTeX; '' for nothing.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @returns {Promise<string>} LaTeX without spaces.
 */
const selected = (page, slot = 1) => page.evaluate((selector) => {
    const mq = window.MathQuill.getInterface(2)(document.querySelector(selector));
    const selection = mq.selection ? mq.selection() : null;
    return String((selection && selection.latex ? selection.latex.slice(selection.startIndex, selection.endIndex) : '') || '')
        .replace(/ /g, '');
}, `${que(slot)} .mq-editable-field`);

/**
 * Where a digit or letter of the formula is, once it stands still: the page scrolls the field above the keys, and a
 * browser takes a tap on a moving page for "stop".
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} text Its text.
 * @returns {Promise<{x: number, y: number}>} Its middle.
 */
async function middle(page, text) {
    const sign = page.locator(`${que(1)} .mq-root-block .mq-digit, ${que(1)} .mq-root-block var`)
        .filter({hasText: new RegExp(`^${text}$`)}).first();
    let box = await sign.boundingBox();
    await expect.poll(async() => {
        const last = box;
        await page.waitForTimeout(200);
        box = await sign.boundingBox();
        return last.x === box.x && last.y === box.y;
    }).toBe(true);
    return {x: box.x + box.width / 2, y: box.y + box.height / 2};
}

/**
 * From the page of the attempt to the grade: request, stored step, the page once more, submission.
 *
 * @param {import('@playwright/test').Page} page Page with the answer.
 * @param {string} value The answer.
 */
async function wholeWay(page, value) {
    const address = page.url();
    await expectValue(page, 1, value);
    expect(await toSummary(page, 1)).toBe(value);
    expect(stored(STUDENT).slots[1].vars.ans1.replace(/ /g, '')).toBe(value);
    await open(page, address);
    await moodleJsReady(page);
    await expect(page.locator(`${que(1)} .mq-editable-field`)).toHaveCount(1);
    await expectValue(page, 1, value);
    // The answer is there, its history is not: there is nothing to undo.
    await page.locator(`${que(1)} .mq-editable-field`).click();
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(400);
    await expectValue(page, 1, value);
    expect(await toSummary(page, 1)).toBe(value);
    await submitAllAndFinish(page);
    const state = stored(STUDENT);
    expect([state.slots[1].vars.ans1.replace(/ /g, ''), Number(state.slots[1].fraction)]).toEqual([value, 1]);
}

let before;

test.beforeAll(() => {
    before = siteMethods('none,softkeyboard,flick');
});

test.afterEach(closeLeftovers);

test.afterAll(() => {
    siteMethods(before);
});

test('Flick keys: the same value in the input, the request, the stored step, after a reload and in the grade', async({browser}) => {
    const page = await attempt(browser, STUDENT, PHONE);
    await focus(page, 1);
    await flick(page, 'foot3');
    await flick(page, 'operations3');
    // Beside the short formula: the field and the keys stay.
    const box = await page.locator(`${que(1)} .sme-mq-container`).boundingBox();
    if (!FIREFOX) {
        await finger(page, [{x: box.x + box.width - 20, y: box.y + box.height / 2}]);
    } else {
        await page.mouse.click(box.x + box.width - 20, box.y + box.height / 2);
    }
    await page.waitForTimeout(300);
    await expect(page.locator('.sme-flick')).toHaveCount(1);
    await expect(page.locator(`${que(1)} .mq-editable-field textarea`).first()).toBeFocused();
    await flick(page, 'foot3', 1);
    // Done: the keys are gone, and nothing below them was clicked.
    const address = page.url();
    await flick(page, 'foot6');
    await expect(page.locator('.sme-flick')).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(page.url()).toBe(address);
    await wholeWay(page, 'a*b');
    await closePage(page);
});

test('a controller: the same value on the whole way; a button that is held when the focus comes writes nothing', async({browser}) => {
    const page = await attempt(browser, STUDENT, {viewport: {width: 600, height: 900}}, connectController);
    const pad = controller(page);
    const outside = () => page.locator('h1').first().click({position: {x: 2, y: 2}});
    // Start is held (it would leave the field), then A (it would write).
    for (const button of [9, 0]) {
        await pad.hold(button);
        await focus(page, 1);
        await pad.frames();
        await expect(page.locator('.sme-flick')).toHaveCount(1);
        await expectValue(page, 1, '');
        await pad.release(button);
        await outside();
        await expect(page.locator('.sme-flick')).toHaveCount(0);
    }
    // a, times, b: the row of buttons below with RT, the operations with RB.
    await focus(page, 1);
    await pad.hold(7);
    await pad.stick([0, 0, 0, 0]);
    await pad.press(0);
    await pad.release(7);
    await expectValue(page, 1, 'a');
    await pad.hold(6);
    await pad.stick([-1, 0, 0, 0]);
    await pad.press(0);
    await pad.release(6);
    await pad.stick([0, 0, 0, 0]);
    // The field loses the focus while B is held and gets it back: B deletes nothing until it is pressed anew.
    await outside();
    await expect(page.locator('.sme-flick')).toHaveCount(0);
    await pad.hold(1);
    await focus(page, 1);
    await page.keyboard.press('End');
    await pad.frames();
    await pad.release(1);
    await pad.hold(7);
    await pad.stick([0, 0, -1, 0]);
    await pad.stick([0, 0, 0, 0]);
    await pad.release(7);
    await expectValue(page, 1, 'a*b');
    // The page is hidden while B goes down, and the controller is taken off and put back while it is held.
    await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', {configurable: true, get: () => true});
    });
    await pad.frames();
    await pad.hold(1);
    await page.evaluate(() => {
        delete document.hidden;
    });
    await pad.frames();
    await expectValue(page, 1, 'a*b');
    await page.evaluate(() => {
        window.smePads = [null];
    });
    await pad.frames();
    await page.evaluate(() => {
        window.smePads = [window.smePad];
    });
    await pad.frames();
    await expectValue(page, 1, 'a*b');
    // Pressed anew it deletes once, and undo brings that back.
    await pad.release(1);
    await pad.press(1);
    await expectValue(page, 1, 'a*');
    await pad.press(8);
    await wholeWay(page, 'a*b');
    await closePage(page);
});

test('the history survives choosing another method, in both directions, and is empty after a reload', async({browser}) => {
    const page = await attempt(browser, STUDENT, NARROW);
    const math = page.locator(`${que(1)} .mq-editable-field`);
    // Written with the Flick keys, taken back and brought back at the toolbar.
    await focus(page, 1);
    await flick(page, 'foot3');
    await flick(page, 'operations3');
    await flick(page, 'tab0');
    await flick(page, 'tab0');
    await expectValue(page, 1, 'a*77');
    await select(page).selectOption('softkeyboard');
    await expect(page.locator(`${que(1)} .sme-toolbar`)).toHaveCount(1);
    await math.click();
    await page.keyboard.press('Control+z');
    await expectValue(page, 1, 'a*7');
    await page.keyboard.press('Control+y');
    await expectValue(page, 1, 'a*77');
    // Written at the toolbar, taken back and brought back with the Flick keys.
    await page.keyboard.press('End');
    await page.keyboard.type('+b');
    await expectValue(page, 1, 'a*77+b');
    await select(page).selectOption('flick');
    await focus(page, 1);
    for (let i = 0; i < 6 && (await page.locator(field(1)).inputValue()) !== ''; i++) {
        await flick(page, 'operations2', 1);
        await page.waitForTimeout(300);
    }
    await expectValue(page, 1, '');
    for (let i = 0; i < 6 && (await page.locator(field(1)).inputValue()).replace(/ /g, '') !== 'a*77+b'; i++) {
        await flick(page, 'operations2', 3);
        await page.waitForTimeout(300);
    }
    await expectValue(page, 1, 'a*77+b');
    // The page once more: the answer stays, the history does not.
    const address = page.url();
    expect(await toSummary(page, 1)).toBe('a*77+b');
    await open(page, address);
    await moodleJsReady(page);
    await focus(page, 1);
    await flick(page, 'operations2', 1);
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(400);
    await expectValue(page, 1, 'a*77+b');
    await closePage(page);
});

test('a finger selects: double tap, once more, dragging; scrolling and an interrupted touch select nothing', async({browser}) => {
    const page = await attempt(browser, STUDENT, FIREFOX ? Object.assign({hasTouch: true}, NARROW) : PHONE);
    await focus(page, 1);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('12+a');
    await expectValue(page, 1, '12+a');
    const tap = async(at) => page.touchscreen.tap(at.x, at.y);
    const two = await middle(page, '2');
    const letter = await middle(page, 'a');
    await tap(two);
    await tap(two);
    await expect.poll(() => selected(page)).toBe('12');
    await tap(two);
    await expect.poll(() => selected(page)).toBe('12+a');
    // Tapped elsewhere, much later: only the cursor.
    await page.waitForTimeout(900);
    await page.locator(`${que(1)} .mq-editable-field`).evaluate((el) => window.MathQuill.getInterface(2)(el).clearSelection());
    await expect.poll(() => selected(page)).toBe('');
    // Something else pressed between two taps, all within one moment: the cursor, no selection.
    const press = (points) => page.evaluate((list) => list.forEach((at) => {
        const target = at ? document.elementFromPoint(at.x, at.y) : document.body;
        ['pointerdown', 'pointerup'].forEach((type) => target.dispatchEvent(new PointerEvent(type, {bubbles: true,
            cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: at ? at.x : 1, clientY: at ? at.y : 1})));
    }), points);
    await press([two, null, two]);
    expect(await selected(page)).toBe('');
    await press([two]);
    expect(await selected(page)).toBe('12');
    await page.locator(`${que(1)} .mq-editable-field`).evaluate((el) => window.MathQuill.getInterface(2)(el).clearSelection());
    await page.waitForTimeout(900);
    // Dragging from the a to the left takes in the plus sign.
    await finger(page, [{x: letter.x + 2, y: letter.y}, {x: letter.x - 10, y: letter.y}, {x: two.x + 6, y: two.y}]);
    await expect.poll(() => selected(page)).toBe('+a');
    // A key takes what is selected in; undo gives it back.
    await flick(page, 'operations0');
    await expect.poll(async() => (await page.locator(field(1)).inputValue()).replace(/ /g, '')).not.toBe('12+a');
    await flick(page, 'operations2', 1);
    await expectValue(page, 1, '12+a');
    await page.locator(`${que(1)} .mq-editable-field`).evaluate((el) => window.MathQuill.getInterface(2)(el).clearSelection());
    await page.waitForTimeout(900);
    // Up and down belongs to the page.
    if (CHROMIUM) {
        const at = await middle(page, 'a');
        const top = () => page.evaluate(() => window.scrollY + (document.querySelector('#page') || document.body).scrollTop);
        const was = await top();
        await finger(page, [at, {x: at.x + 2, y: at.y + 25}, {x: at.x + 3, y: at.y + 60}, {x: at.x + 3, y: at.y + 120}]);
        await expect.poll(async() => (await top()) !== was || was === 0).toBe(true);
    } else {
        const at = await middle(page, 'a');
        await finger(page, [at, {x: at.x + 2, y: at.y + 4}], 'pointercancel');
    }
    expect(await selected(page)).toBe('');
    await expectValue(page, 1, '12+a');
    await closePage(page);
});

test('the mouse selects: double click and dragging', async({browser}) => {
    const page = await attempt(browser, STUDENT, {viewport: {width: 1000, height: 900}});
    await focus(page, 1);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('12+a');
    await expectValue(page, 1, '12+a');
    const two = await middle(page, '2');
    const letter = await middle(page, 'a');
    await page.mouse.dblclick(two.x, two.y);
    await expect.poll(() => selected(page)).toBe('12');
    await page.waitForTimeout(900);
    await page.mouse.move(letter.x + 2, letter.y);
    await page.mouse.down();
    await page.mouse.move(letter.x - 4, letter.y, {steps: 3});
    await page.mouse.move(two.x + 6, two.y, {steps: 3});
    await page.mouse.up();
    await expect.poll(() => selected(page)).toBe('+a');
    await expectValue(page, 1, '12+a');
    await closePage(page);
});

test('ABC and back: the keyboard of the device writes, composed input too, and the keys go on', async({browser}) => {
    const page = await attempt(browser, STUDENT, PHONE);
    const textarea = page.locator(`${que(1)} .mq-editable-field textarea`).first();
    await focus(page, 1);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await expect(textarea).toHaveAttribute('inputmode', 'none');
    await flick(page, 'foot3');
    await flick(page, 'foot0');
    await expect(textarea).not.toHaveAttribute('inputmode', /./);
    await expect(textarea).toBeFocused();
    await expect(page.locator(key('foot0'))).toHaveCount(0);
    if (!CHROMIUM) {
        await page.keyboard.type('+x');
    } else {
        // Gboard and Safari compose: the text is under way first and then committed.
        const cdp = await page.context().newCDPSession(page);
        for (const text of ['+', 'x']) {
            await cdp.send('Input.imeSetComposition', {text, selectionStart: 1, selectionEnd: 1});
            await cdp.send('Input.insertText', {text});
        }
        await cdp.detach();
    }
    await expectValue(page, 1, 'a+x');
    await page.locator('.sme-flick-back').click();
    await expect(textarea).toHaveAttribute('inputmode', 'none');
    await flick(page, 'operations2', 1);
    await expect.poll(async() => (await page.locator(field(1)).inputValue()).replace(/ /g, '')).toMatch(/^a\+?$/);
    await flick(page, 'operations2', 3);
    await expectValue(page, 1, 'a+x');
    await closePage(page);
});

test('leaving the field, the plain input, a jump and an exchanged question never write an old answer', async({browser}) => {
    const page = await attempt(browser, STUDENT, NARROW);
    const address = page.url();
    await focus(page, 1);
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await flick(page, 'foot3');
    await expectValue(page, 1, 'a');
    // A newer answer in STACK's own input.
    await select(page).selectOption('none');
    await page.locator(field(1)).fill('b*a');
    await page.locator(field(1)).blur();
    await select(page).selectOption('flick');
    await expectValue(page, 1, 'b*a');
    await focus(page, 1);
    await page.locator(`${que(2)} .mq-editable-field`).first().click();
    await focus(page, 1);
    await expectValue(page, 1, 'b*a');
    // The page's own links: another part of the page, back and forward.
    for (const hash of ['#sme-top', '#region-main']) {
        await page.evaluate((to) => {
            window.location.hash = to;
        }, hash);
        await expectValue(page, 1, 'b*a');
    }
    await page.goBack();
    await page.goForward();
    await page.evaluate(() => {
        window.dispatchEvent(new Event('blur'));
        window.dispatchEvent(new Event('focus'));
    });
    await expectValue(page, 1, 'b*a');
    expect(page.url().split('#')[0]).toBe(address.split('#')[0]);
    // The question is exchanged while the keys are open and something is just being written: the new part of the page has a
    // newer answer, and neither the old editor nor its history may touch it.
    await focus(page, 1);
    await flick(page, 'tab0');
    await page.evaluate(async([selector, name]) => {
        const html = await (await fetch(window.location.href.split('#')[0], {credentials: 'same-origin'})).text();
        const fresh = document.importNode(new DOMParser().parseFromString(html, 'text/html').querySelector(selector), true);
        fresh.querySelector(name).value = 'a*b';
        document.querySelector(selector).replaceWith(fresh);
    }, [que(1), field(1)]);
    await expect(page.locator('.sme-flick')).toHaveCount(0);
    await expect(page.locator(`${que(1)} .mq-editable-field`)).toHaveCount(1);
    await page.waitForTimeout(600);
    await expectValue(page, 1, 'a*b');
    await focus(page, 1);
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(400);
    await expectValue(page, 1, 'a*b');
    await wholeWay(page, 'a*b');
    await closePage(page);
});

test('Moodle\'s plugin overview: each input method can be switched off alone', async({browser}) => {
    const admin = await openPage(browser);
    await loginAs(admin, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
    await open(admin, '/admin/plugins.php');
    // Both are listed below the editor, each as enabled.
    for (const name of ['softkeyboard', 'flick']) {
        const row = admin.locator(`tr.name-smeinput_${name}`);
        await expect(row).toHaveCount(1);
        await expect(row).toHaveClass(/(^| )enabled/);
    }
    const page = await attempt(browser, STUDENT, NARROW);
    const box = (name) => admin.locator(`input[type="checkbox"][name="s_local_stackmatheditor_allowedmethods[${name}]"]`);
    // The way an administrator goes: the link in the method's row, its box, "Save changes".
    const set = async(name, on) => {
        await open(admin, '/admin/plugins.php');
        await admin.locator(`tr.name-smeinput_${name} a.settings`).click();
        await box(name).setChecked(on);
        await admin.getByRole('button', {name: 'Save changes'}).click();
        await expect(admin.locator('.alert-success')).toBeVisible();
        await open(admin, '/admin/plugins.php');
        await expect(admin.locator(`tr.name-smeinput_${name}`)).toHaveClass(on ? /(^| )enabled/ : /(^| )disabled/);
    };
    for (const [off, stays] of [['flick', 'softkeyboard'], ['softkeyboard', 'flick']]) {
        await set(off, false);
        await expect(admin.locator(`tr.name-smeinput_${stays}`)).toHaveClass(/(^| )enabled/);
        await page.reload();
        await moodleJsReady(page);
        // One method is left: a switch instead of the choice, and only that method at the field.
        await expect(select(page)).toHaveCount(0);
        await expect(page.locator(`${que(1)} .sme-flick-open`)).toHaveCount(stays === 'flick' ? 1 : 0);
        await expect(page.locator(`${que(1)} .sme-toolbar`)).toHaveCount(stays === 'flick' ? 0 : 1);
        await set(off, true);
    }
    expect(siteMethods(null).split(',').sort()).toEqual(['flick', 'none', 'softkeyboard']);
    await closePage(page);
    await closePage(admin);
});
