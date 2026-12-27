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
 * Issue #154: an editor that cannot be started leaves the student the STACK input, and the answer
 * typed there is validated, stored, graded and shown as without the plugin.
 * Issue #77: a script that writes into the input of a running relation system is followed, and its answer
 * is sent, stored and graded as without the editor.
 * Issue #153: a configuration with invalid entries does not cost a question its editor.
 *
 * Real attempts at "SME Mount Quiz" (seed.php, SME_MOUNT_CMID): slot 1, 3 and 5 an algebraic input
 * (teacher's answer a*b), slot 2 a textarea input, slot 4 eight algebraic inputs of which a1 is
 * prefilled with a relation system; in slot 5 students may not switch the editor off. Three #154
 * tests need no injected fault: in two, a student without JavaScript stored answers with a missing
 * exponent, which MathQuill cannot draw and does not complain about; in the last one the inputs change
 * while their editors are being built. In the others, the failure is made in the page, by the only means
 * a test has:
 * MathQuill's MathField() throws for the inputs of slots 1, 2 and a1 of slot 4. Everything after it is
 * the plugin, STACK and Moodle: visible and typed into is the original input, Check sends it, the
 * question engine stores and grades it (attempt-state.php).
 *
 * The third question's configuration was written past the plugin with keys and values no form
 * produces.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closePage, requireFixture, submitAllAndFinish, moodleJsReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const STUDENT = 'sme_mount_student';
const NOTICE = 'The formula editor is not available for this field. Type your answer as text.';
const TEXTAREA_ANSWER = 'x=1#pm#a\nx=2 nounor x=-2';

const field = (slot, name = 'ans1') => `[name$=":${slot}_${name}"]`;
const que = (slot) => `.que:has(${field(slot, slot === 4 ? 'a1' : 'ans1')})`;
/** The editor of an input: the wrapper right before it. */
const editorOf = (slot, name) => `:is(.sme-input-wrap, .sme-equiv-wrap):has(+ ${field(slot, name)})`;

/**
 * Runs in the page before any script: MathQuill's fields fail for the chosen inputs.
 *
 * A one-line editor's wrapper stands before its input when the field is made, so the input's name
 * tells which one it is; a multi-line editor is built before it is put into the page.
 */
function breakMathQuill() {
    const fails = (el) => {
        const wrap = el.closest('.sme-input-wrap');
        const input = wrap && wrap.nextElementSibling;
        return input ? /:1_ans1$|:4_a1$/.test(input.name) : !!el.closest('.sme-equiv-lines, .sme-equiv-step-lines');
    };
    let mathquill;
    window.smeBroken = 0;
    Object.defineProperty(window, 'MathQuill', {
        configurable: true,
        get: () => mathquill,
        set: (value) => {
            const getInterface = value.getInterface;
            value.getInterface = function(version) {
                const MQ = getInterface.call(this, version);
                const MathField = MQ.MathField;
                if (!MathField.smeWrapped) {
                    MQ.MathField = Object.assign(function(el) {
                        if (el && el.closest && fails(el)) {
                            window.smeBroken++;
                            throw new Error('injected: MathField() failed');
                        }
                        return MathField.apply(this, arguments);
                    }, MathField, {smeWrapped: true});
                }
                return MQ;
            };
            mathquill = value;
        },
    });
}

/**
 * What the question engine stored for the student's latest attempt.
 *
 * @returns {Object} attempt-state.php output.
 */
function stored() {
    return JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', STUDENT, env('SME_MOUNT_CMID')]).toString());
}

const lines = (value) => String(value).replace(/\r\n?/g, '\n');

/** An answer without its spaces: the editor writes a typed product as "a* b". */
const compact = (value) => String(value).replace(/ /g, '');

/**
 * Wait until the editors that can start have started and the others have stepped back.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function ready(page) {
    await expect(page.locator(`${que(3)} ${field(3)}`)).toHaveAttribute('data-sme-init', '1', {timeout: 60000});
    await expect(page.locator(field(4, 'a8'))).toHaveAttribute('data-sme-init', '1', {timeout: 60000});
    await expect(page.locator(field(5))).toHaveAttribute('data-sme-init', /1|failed/, {timeout: 60000});
    await expect(page.locator(field(2))).toHaveAttribute('data-sme-init', /1|failed/, {timeout: 60000});
    await page.waitForTimeout(500);
}

/**
 * The same page without the editor's scripts: STACK's inputs as STACK runs them.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function nativeReady(page) {
    await moodleJsReady(page);
    await expect(page.locator('.que :is(.sme-input-wrap, .sme-equiv-wrap, [data-sme-init])')).toHaveCount(0);
}

/**
 * A new attempt; a running one is finished first.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {Function} [settled] Waits for the attempt page; without an editor, see nativeReady().
 * @returns {Promise<void>}
 */
async function freshAttempt(page, settled = ready) {
    const cmid = env('SME_MOUNT_CMID');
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
    await settled(page);
}

/**
 * Press a question's Check button; the values the request carries for some fields.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {Function} [settled] Waits for the attempt page; without an editor, see nativeReady().
 * @returns {Promise<Function>} (slot, name) => value in the request.
 */
async function check(page, slot, settled = ready) {
    const button = page.locator(`[type="submit"][name$=":${slot}_-submit"]`);
    await expect(page.locator(que(slot)).locator('.waiting, .loading')).toHaveCount(0, {timeout: 30000});
    await expect(button).toBeEnabled();
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()), {timeout: 60000});
    const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
    await button.click();
    const body = (await requested).postData() || '';
    await navigated;
    await settled(page);
    return (s, name = 'ans1') => {
        const part = new RegExp(`name="[^"]*:${s}_${name}"\\r\\n\\r\\n([\\s\\S]*?)\\r\\n--`).exec(body);
        return part ? lines(part[1]) : null;
    };
}

/**
 * The original input is what the student has: seen, usable, explained - and no part of an editor.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {string} [name] Input name.
 * @returns {Promise<void>}
 */
async function expectNative(page, slot, name = 'ans1') {
    const input = page.locator(field(slot, name));
    await expect(input).toBeVisible();
    await expect(input).toBeEditable();
    const box = await input.boundingBox();
    expect(box.width).toBeGreaterThan(40);
    expect(box.height).toBeGreaterThan(15);
    await expect(input).toHaveAttribute('data-sme-init', 'failed');
    await expect(page.locator(editorOf(slot, name))).toHaveCount(0);
    const notice = page.locator(`.sme-mount-notice:has(+ ${field(slot, name)})`);
    await expect(notice).toHaveText(NOTICE);
    await expect(input).toHaveAccessibleDescription(new RegExp(NOTICE.replace(/\./g, '\\.')));
}

test.describe('#154: an editor that cannot be started', () => {
    /** @type {import('@playwright/test').Page} */
    let page;

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_MOUNT_CMID || 0), 'the mount quiz (SME_MOUNT_CMID)');
        page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
    });
    test.afterAll(async() => closePage(page));

    test('the student answers in the STACK inputs: typed, validated, stored, graded', async() => {
        await page.addInitScript(breakMathQuill);
        await freshAttempt(page);
        // One field each of the one-line, the multi-line and the system editor failed; no second try.
        expect(await page.evaluate(() => window.smeBroken)).toBe(3);
        await expectNative(page, 1);
        await expectNative(page, 2);
        await expectNative(page, 4, 'a1');
        await expect(page.locator('.sme-mount-notice')).toHaveCount(3);
        // The prefilled system is what STACK rendered; the inputs beside it have their editors.
        await expect(page.locator(field(4, 'a1'))).toHaveValue(/^\(x\+y=3\) ?nounand ?\(x-y=1\)$/);
        for (const name of ['a2', 'a3', 'a8']) {
            await expect(page.locator(`${editorOf(4, name)} .mq-editable-field`).first()).toBeVisible();
        }

        // A wrong answer first: STACK's own validation shows it as typed, and grades it.
        await page.locator(field(1)).fill('a+b');
        await expect(page.locator(`${que(1)} .stackinputfeedback`).first()).toContainText(/Your last answer was interpreted/i,
            {timeout: 30000});
        let sent = await check(page, 1);
        expect(sent(1)).toBe('a+b');
        let slots = stored().slots;
        expect([slots[1].vars.ans1, slots[1].fraction]).toEqual(['a+b', 0]);

        // The page after Check: again the native input, with the stored answer; now the right one.
        await expectNative(page, 1);
        await expect(page.locator(field(1))).toHaveValue('a+b');
        await page.locator(field(1)).fill('a*b');
        await page.locator(field(2)).fill(TEXTAREA_ANSWER);
        const system = '(x+y=5)nounand(x-y=1)';
        await page.locator(field(4, 'a1')).fill(system);
        // The question beside them is answered in its editor, on the same page.
        await page.locator(`${editorOf(3, 'ans1')} .mq-editable-field`).click();
        await page.keyboard.type('a*b');
        await expect(page.locator(field(3))).toHaveValue(/^a ?\* ?b$/);

        for (const slot of [1, 2, 3, 4]) {
            sent = await check(page, slot);
        }
        expect([sent(1), sent(2), compact(sent(3)), sent(4, 'a1')]).toEqual(['a*b', TEXTAREA_ANSWER, 'a*b', system]);
        slots = stored().slots;
        expect([lines(slots[1].vars.ans1), lines(slots[2].vars.ans1), compact(slots[3].vars.ans1), slots[4].vars.a1])
            .toEqual(['a*b', TEXTAREA_ANSWER, 'a*b', system]);
        // Right on the second try, and the other two at once (0.1 penalty for the wrong answer before).
        expect(slots[1].state).toBe('complete');
        expect([slots[1].fraction, slots[2].fraction, slots[3].fraction]).toEqual([0.9, 1, 1]);
        await expect(page.locator(`${que(1)} .stackprtfeedback`).first()).toContainText(/Correct answer/i);
    });

    test('the same attempt with working editors shows these answers; finished, they are graded', async({browser}) => {
        const normal = await openPage(browser);
        try {
            await loginAs(normal, STUDENT, env('SME_USER_PASS'));
            await open(normal, `/mod/quiz/attempt.php?attempt=${stored().attempt}&cmid=${env('SME_MOUNT_CMID')}`);
            await ready(normal);
            await expect(normal.locator('.sme-mount-notice')).toHaveCount(0);
            for (const [slot, name, value] of [[1, 'ans1', 'a*b'], [2, 'ans1', TEXTAREA_ANSWER], [4, 'a1', '(x+y=5)nounand(x-y=1)']]) {
                await expect(normal.locator(field(slot, name))).toHaveClass(/sme-original-hidden/);
                expect(lines(await normal.locator(field(slot, name)).inputValue())).toBe(value);
                await expect(normal.locator(`${editorOf(slot, name)} .mq-editable-field`).first()).toBeVisible();
            }
            const latex = (sel) => normal.locator(sel).evaluateAll(
                (els) => els.map((el) => window.MathQuill.getInterface(2)(el).latex()));
            expect(await latex(`${editorOf(4, 'a1')} .mq-editable-field`)).toEqual(['x+y=5', 'x-y=1']);
            // Off, on, reload: the switch works as before, and nothing is written by looking.
            const box = normal.locator(`${que(1)} .sme-toggle-input`);
            await normal.locator(`${que(1)} .sme-toggle-label`).click();
            await expect(box).not.toBeChecked();
            await expect(normal.locator(field(1))).toBeVisible();
            await normal.locator(`${que(1)} .sme-toggle-label`).click();
            await expect(box).toBeChecked();
            await expect(normal.locator(field(1))).toHaveValue('a*b');
            await normal.reload();
            await ready(normal);
            await expect(normal.locator(field(1))).toHaveValue('a*b');

            const {attempt} = stored();
            await open(normal, `/mod/quiz/summary.php?attempt=${attempt}&cmid=${env('SME_MOUNT_CMID')}`);
            await submitAllAndFinish(normal);
        } finally {
            await closePage(normal);
        }
        const {state, slots} = stored();
        expect(state).toBe('finished');
        expect([slots[1].state, slots[2].state, slots[3].state]).toEqual(['gradedright', 'gradedright', 'gradedright']);
        expect([slots[1].fraction, slots[2].fraction, slots[3].fraction]).toEqual([0.9, 1, 1]);
    });
});

test.describe('#154: a stored answer MathQuill cannot draw', () => {
    test('is seen and corrected in the STACK input, also where the editor may not be switched off', async({browser}) => {
        requireFixture(test, Number(process.env.SME_MOUNT_CMID || 0), 'the mount quiz (SME_MOUNT_CMID)');
        const cmid = env('SME_MOUNT_CMID');
        const before = {one: 'a*b^', lines: 'x=1\nx=2^'};
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page);
        const {attempt} = stored();
        await open(page, '/my/');
        // Without JavaScript the student has STACK's inputs, and sends what is typed there.
        const plain = await openPage(browser, {javaScriptEnabled: false, storageState: await page.context().storageState()});
        try {
            await open(plain, `/mod/quiz/attempt.php?attempt=${attempt}&cmid=${cmid}`);
            await plain.locator(field(5)).fill(before.one);
            await plain.locator(field(2)).fill(before.lines);
            // By keyboard: click() first waits for animation frames, which a page without JavaScript may
            // not deliver.
            await plain.locator('[type="submit"][name="next"]').first().focus();
            await plain.keyboard.press('Enter');
            await plain.waitForURL(/summary\.php/);
        } finally {
            await closePage(plain);
        }
        let {slots} = stored();
        expect([slots[5].vars.ans1, lines(slots[2].vars.ans1)]).toEqual([before.one, before.lines]);
        // Stored as typed; STACK grades nothing it cannot read.
        expect([slots[5].state, slots[5].fraction, slots[2].state, slots[2].fraction]).toEqual(['todo', null, 'todo', null]);

        try {
            await open(page, `/mod/quiz/attempt.php?attempt=${attempt}&cmid=${cmid}`);
            await ready(page);
            // No switch by the author's setting, and the answer is there all the same.
            const setting = await page.evaluate(() => JSON.parse(document.getElementById('sme-runtime').textContent)
                .slotConfigs[5]._allowStudentToggle);
            expect(Number(setting)).toBe(0);
            await expectNative(page, 5);
            await expectNative(page, 2);
            await expect(page.locator('.sme-mount-notice')).toHaveCount(2);
            await expect(page.locator(`${que(5)} .sme-toggle`)).toHaveCount(0);
            await expect(page.locator(field(5))).toHaveValue(before.one);
            expect(lines(await page.locator(field(2)).inputValue())).toBe(before.lines);

            // The other question's editor works, and its Check writes nothing over these answers.
            await page.locator(`${editorOf(3, 'ans1')} .mq-editable-field`).click();
            await page.keyboard.type('a*b');
            let sent = await check(page, 3);
            expect([compact(sent(3)), sent(5), sent(2)]).toEqual(['a*b', before.one, before.lines]);
            await expectNative(page, 5);

            await page.locator(field(5)).fill('a*b');
            await expect(page.locator(`${que(5)} .stackinputfeedback`).first())
                .toContainText(/Your last answer was interpreted/i, {timeout: 30000});
            await page.locator(field(2)).fill(TEXTAREA_ANSWER);
            await check(page, 5);
            sent = await check(page, 2);
            expect([sent(5), sent(2)]).toEqual(['a*b', TEXTAREA_ANSWER]);
            ({slots} = stored());
            expect([slots[5].vars.ans1, lines(slots[2].vars.ans1)]).toEqual(['a*b', TEXTAREA_ANSWER]);
            expect([slots[2].fraction, slots[3].fraction, slots[5].fraction]).toEqual([1, 1, 1]);

            // An answer that can be drawn has its editor again; there is still no switch.
            await expect(page.locator(field(5))).toHaveAttribute('data-sme-init', '1');
            await expect(page.locator(`${editorOf(5, 'ans1')} .mq-editable-field`)).toBeVisible();
            await expect(page.locator(`${que(5)} .sme-toggle`)).toHaveCount(0);
            await expect(page.locator(field(5))).toHaveValue('a*b');

            await open(page, `/mod/quiz/summary.php?attempt=${attempt}&cmid=${cmid}`);
            await submitAllAndFinish(page);
        } finally {
            await closePage(page);
        }
        let state;
        ({state, slots} = stored());
        expect(state).toBe('finished');
        expect([slots[2].state, slots[3].state, slots[5].state]).toEqual(['gradedright', 'gradedright', 'gradedright']);
        expect([slots[2].fraction, slots[3].fraction, slots[5].fraction]).toEqual([1, 1, 1]);
    });
});

test.describe('#154: a stored answer MathQuill cannot draw, with the editor switched off', () => {
    test('switching on without a change leaves the STACK input; an answer that can be drawn gets the editor', async({browser}) => {
        requireFixture(test, Number(process.env.SME_MOUNT_CMID || 0), 'the mount quiz (SME_MOUNT_CMID)');
        const cmid = env('SME_MOUNT_CMID');
        const before = {system: '(x+y=3)nounand(x-y=1^)', lines: 'x=1\nx=2^\nx=3'};
        const switchOf = (slot, name = 'ans1') => page.locator(`${editorOf(slot, name)} .sme-toggle-input`);
        const page = await openPage(browser);
        try {
            await loginAs(page, STUDENT, env('SME_USER_PASS'));
            await freshAttempt(page);
            const {attempt} = stored();
            // The student's choice, remembered by the browser for every field.
            await switchOf(3).uncheck();
            await open(page, '/my/');
            const plain = await openPage(browser, {javaScriptEnabled: false, storageState: await page.context().storageState()});
            try {
                await open(plain, `/mod/quiz/attempt.php?attempt=${attempt}&cmid=${cmid}`);
                await plain.locator(field(4, 'a1')).fill(before.system);
                await plain.locator(field(2)).fill(before.lines);
                await plain.locator('[type="submit"][name="next"]').first().focus();
                await plain.keyboard.press('Enter');
                await plain.waitForURL(/summary\.php/);
            } finally {
                await closePage(plain);
            }

            await open(page, `/mod/quiz/attempt.php?attempt=${attempt}&cmid=${cmid}`);
            await ready(page);
            await page.evaluate((selectors) => {
                window.smeHidden = [];
                selectors.forEach((selector) => new MutationObserver((records) => records.forEach(({target}) => {
                    if (target.classList.contains('sme-original-hidden')) {
                        window.smeHidden.push(target.name);
                    }
                })).observe(document.querySelector(selector), {attributes: true, attributeFilter: ['class']}));
            }, [field(4, 'a1'), field(2)]);
            for (const [slot, name, value] of [[4, 'a1', before.system], [2, 'ans1', before.lines]]) {
                const input = page.locator(field(slot, name));
                await expect(input).toBeVisible();
                await expect(input).toHaveAttribute('data-sme-init', '1');
                await expect(switchOf(slot, name)).not.toBeChecked();
                await switchOf(slot, name).click();
                await expectNative(page, slot, name);
                expect(lines(await input.inputValue())).toBe(value);
            }
            await expect(page.locator('.sme-mount-notice')).toHaveCount(2);
            expect(await page.evaluate(() => window.smeHidden)).toEqual([]);

            // Beside them the switch does what it always did.
            await switchOf(3).check();
            await expect(page.locator(field(3))).toHaveClass(/sme-original-hidden/);
            await page.locator(`${editorOf(3, 'ans1')} .mq-editable-field`).click();
            await page.keyboard.type('a*b');
            let sent = await check(page, 3);
            expect([compact(sent(3)), sent(4, 'a1'), sent(2)]).toEqual(['a*b', before.system, before.lines]);

            // Corrected in the STACK inputs, checked, stored.
            const system = '(x+y=3)nounand(x-y=1)';
            await expectNative(page, 4, 'a1');
            await page.locator(field(4, 'a1')).fill(system);
            await expect(page.locator(`${que(4)} .stackinputfeedback`).first())
                .toContainText(/Your last answer was interpreted/i, {timeout: 30000});
            await page.locator(field(2)).fill(TEXTAREA_ANSWER);
            sent = await check(page, 4);
            expect([sent(4, 'a1'), sent(2)]).toEqual([system, TEXTAREA_ANSWER]);
            sent = await check(page, 2);
            expect([sent(4, 'a1'), sent(2)]).toEqual([system, TEXTAREA_ANSWER]);
            const {slots} = stored();
            expect([slots[4].vars.a1, lines(slots[2].vars.ans1)]).toEqual([system, TEXTAREA_ANSWER]);
            expect([slots[2].fraction, slots[3].fraction]).toEqual([1, 1]);

            // Now both have their editors; off and on without a change keeps them and the answer.
            for (const [slot, name, value] of [[4, 'a1', system], [2, 'ans1', TEXTAREA_ANSWER]]) {
                const input = page.locator(field(slot, name));
                await expect(input).toHaveClass(/sme-original-hidden/);
                await switchOf(slot, name).uncheck();
                await expect(input).not.toHaveClass(/sme-original-hidden/);
                await switchOf(slot, name).check();
                await expect(input).toHaveClass(/sme-original-hidden/);
                await expect(input).toHaveAttribute('data-sme-init', '1');
                await expect(page.locator(`${editorOf(slot, name)} .mq-editable-field`).nth(1)).toBeVisible();
                expect(lines(await input.inputValue())).toBe(value);
            }
            await expect(page.locator('.sme-mount-notice')).toHaveCount(0);

            await open(page, `/mod/quiz/summary.php?attempt=${attempt}&cmid=${cmid}`);
            await submitAllAndFinish(page);
        } finally {
            await closePage(page);
        }
        const {state, slots} = stored();
        expect(state).toBe('finished');
        expect([slots[4].vars.a1, lines(slots[2].vars.ans1)]).toEqual(['(x+y=3)nounand(x-y=1)', TEXTAREA_ANSWER]);
        expect([slots[2].state, slots[3].state, slots[4].state]).toEqual(['gradedright', 'gradedright', 'gradedright']);
        expect([slots[2].fraction, slots[3].fraction, slots[4].fraction]).toEqual([1, 1, 1]);
    });
});

/**
 * Runs in the page before any script: while the editor of an input is being built, the input gets
 * another value - as from a script or a student who is quicker than the page. Once per key, so that
 * the page after a Check is left alone.
 *
 * @param {Object} change {key, event, values: {end of the input's name: value}}.
 */
function changeWhileBuilding(change) {
    if (window.sessionStorage.getItem('smeChange-' + change.key)) {
        return;
    }
    window.smeChanged = {};
    new MutationObserver((records) => records.forEach(({target}) => {
        const name = Object.keys(change.values).find((end) => (target.name || '').endsWith(end));
        if (!name || name in window.smeChanged || target.getAttribute('data-sme-init') !== 'building') {
            return;
        }
        window.smeChanged[name] = !target.classList.contains('sme-original-hidden');
        window.sessionStorage.setItem('smeChange-' + change.key, '1');
        target.value = change.values[name];
        if (change.event) {
            target.dispatchEvent(new Event('input'));
            target.dispatchEvent(new Event('change'));
        }
    })).observe(document, {subtree: true, attributes: true, attributeFilter: ['data-sme-init']});
}

test.describe('#154: the input changes while its editor is being built', () => {
    test('the editor stands for the new answer, and an edit of one row keeps the others', async({browser}) => {
        requireFixture(test, Number(process.env.SME_MOUNT_CMID || 0), 'the mount quiz (SME_MOUNT_CMID)');
        const cmid = env('SME_MOUNT_CMID');
        const switchOf = (slot, name = 'ans1') => page.locator(`${editorOf(slot, name)} .sme-toggle-input`);
        const rows = (slot, name) => page.locator(`${editorOf(slot, name)} .mq-editable-field`);
        /** What the rows of an editor show. */
        const shown = (slot, name) => rows(slot, name).evaluateAll((els) => els.map((el) =>
            window.MathQuill.getInterface(2)(el).latex().replace(/\\cdot|\s/g, '')));
        /** Append to the first row of an editor, as a student does. */
        const append = async(slot, name, text) => {
            await rows(slot, name).first().click();
            await page.keyboard.press('End');
            await page.keyboard.type(text);
        };
        const page = await openPage(browser);
        try {
            await loginAs(page, STUDENT, env('SME_USER_PASS'));
            await freshAttempt(page);
            const {attempt} = stored();
            /** Open the attempt; the inputs change while their editors are being built. */
            const reopen = async(change) => {
                await page.addInitScript(changeWhileBuilding, change);
                await open(page, `/mod/quiz/attempt.php?attempt=${attempt}&cmid=${cmid}`);
                await ready(page);
                // The change came in time, and into an input that was shown.
                expect(await page.evaluate(() => window.smeChanged))
                    .toEqual(Object.fromEntries(Object.keys(change.values).map((name) => [name, true])));
            };

            // Switched on, no event: a relation system, an empty multi-line and an empty one-line input.
            await reopen({key: 'on', event: false, values: {
                ':4_a1': '(x+y=5)nounand(x-y=2)', ':2_ans1': 'x=1\nx=2', ':1_ans1': 'a*b',
            }});
            for (const [slot, name, value, latex] of [
                [4, 'a1', '(x+y=5)nounand(x-y=2)', ['x+y=5', 'x-y=2']], [2, 'ans1', 'x=1\nx=2', ['x=1', 'x=2']],
                [1, 'ans1', 'a*b', ['ab']],
            ]) {
                await expect(page.locator(field(slot, name))).toHaveClass(/sme-original-hidden/);
                expect(lines(await page.locator(field(slot, name)).inputValue())).toBe(value);
                await expect.poll(() => shown(slot, name)).toEqual(latex);
            }
            await append(4, 'a1', '1');
            await append(2, 'ans1', '0');
            let sent = await check(page, 4);
            expect([compact(sent(4, 'a1')), sent(2), compact(sent(1))])
                .toEqual(['(x+y=51)nounand(x-y=2)', 'x=10\nx=2', 'a*b']);
            const {slots} = stored();
            expect(compact(slots[4].vars.a1)).toBe('(x+y=51)nounand(x-y=2)');

            // Switched off, with events; switched on without a change.
            await switchOf(3).uncheck();
            await reopen({key: 'off', event: true, values: {':4_a1': '(x+y=7)nounand(x-y=4)', ':2_ans1': 'x=3\nx=4'}});
            for (const [slot, name, latex] of [[4, 'a1', ['x+y=7', 'x-y=4']], [2, 'ans1', ['x=3', 'x=4']]]) {
                await expect(page.locator(field(slot, name))).toBeVisible();
                await switchOf(slot, name).click();
                await expect(page.locator(field(slot, name))).toHaveClass(/sme-original-hidden/);
                await expect.poll(() => shown(slot, name)).toEqual(latex);
            }
            await append(4, 'a1', '1');
            await append(2, 'ans1', '0');
            sent = await check(page, 4);
            expect([compact(sent(4, 'a1')), sent(2)]).toEqual(['(x+y=71)nounand(x-y=4)', 'x=30\nx=4']);

            // A new answer the editor cannot show: the student keeps the input, corrects and submits it.
            await reopen({key: 'undrawable', event: false, values: {':4_a1': '(x+y=3)nounand(x-y=1^)'}});
            await expectNative(page, 4, 'a1');
            expect(await page.locator(field(4, 'a1')).inputValue()).toBe('(x+y=3)nounand(x-y=1^)');
            await expect(page.locator('.sme-mount-notice')).toHaveCount(1);
            await page.locator(field(4, 'a1')).fill('(x+y=3)nounand(x-y=1)');
            await expect(page.locator(`${que(4)} .stackinputfeedback`).first())
                .toContainText(/Your last answer was interpreted/i, {timeout: 30000});
            sent = await check(page, 4);
            expect(sent(4, 'a1')).toBe('(x+y=3)nounand(x-y=1)');
            await open(page, `/mod/quiz/summary.php?attempt=${attempt}&cmid=${cmid}`);
            await submitAllAndFinish(page);
        } finally {
            await closePage(page);
        }
        const {state, slots} = stored();
        expect(state).toBe('finished');
        // One penalty: STACK does not grade the first answer of this question, with or without the editor.
        expect([slots[4].vars.a1, slots[4].state, slots[4].fraction]).toEqual(['(x+y=3)nounand(x-y=1)', 'gradedright', 0.9]);
        expect([compact(slots[1].vars.ans1), slots[1].state]).toEqual(['a*b', 'gradedright']);
        expect(lines(slots[2].vars.ans1)).toBe('x=30\nx=4');
    });
});

test.describe('#77: a script writes into the input of a running relation system', () => {
    test('the rows follow, Check sends the newer answer, and it is stored as without the editor', async({browser}) => {
        test.setTimeout(480000);
        requireFixture(test, Number(process.env.SME_MOUNT_CMID || 0), 'the mount quiz (SME_MOUNT_CMID)');
        const cmid = env('SME_MOUNT_CMID');

        /** One attempt; what each Check sent and what the question engine made of it. */
        const journey = async(withEditor) => {
            const settled = withEditor ? ready : nativeReady;
            const record = [];
            const page = await openPage(browser);
            const input = page.locator(field(4, 'a1'));
            const rows = page.locator(`${editorOf(4, 'a1')} .mq-editable-field`);
            const toggle = page.locator(`${editorOf(4, 'a1')} .sme-toggle-input`);
            /** As a JSXGraph binding or STACK-JS does it: the value, and an event that does not bubble. */
            const script = async(value, type, shown) => {
                await input.evaluate((el, [text, name]) => {
                    el.value = text;
                    el.dispatchEvent(new Event(name));
                }, [value, type]);
                if (withEditor && shown) {
                    // At once: no blur, no switch, no reload.
                    expect(await rows.evaluateAll((els) => els.map((el) =>
                        window.MathQuill.getInterface(2)(el).latex().replace(/\s/g, '')))).toEqual(shown);
                }
                expect(await input.inputValue()).toBe(value);
            };
            /** The student types at the end of the first row; without the editor, the whole answer. */
            const type = async(text, whole) => {
                if (withEditor) {
                    await rows.first().click();
                    await page.keyboard.press('End');
                    await page.keyboard.type(text);
                } else {
                    await input.fill(whole);
                }
                await expect(input).toHaveValue(whole);
            };
            const press = async() => {
                const sent = await check(page, 4, settled);
                const {vars, state, fraction} = stored().slots[4];
                record.push({sent: sent(4, 'a1'), stored: vars.a1, state, fraction});
            };
            try {
                if (!withEditor) {
                    await page.route((url) => /stackmatheditor/.test(url.href) && /\.js/.test(url.href), (route) => route.abort());
                }
                await loginAs(page, STUDENT, env('SME_USER_PASS'));
                await freshAttempt(page, settled);
                const {attempt} = stored();

                // The student edits, a script writes later, Check is pressed: the script's answer counts.
                await type('1', '(x+y=31)nounand(x-y=1)');
                await script('(x+y=5) nounand (x-y=2)', 'change', ['x+y=5', 'x-y=2']);
                await press();

                // A script writes, the student edits one row: the other new row stays.
                await script('(x+y=7)nounand(x-y=4)', 'input', ['x+y=7', 'x-y=4']);
                await type('1', '(x+y=71)nounand(x-y=4)');
                await press();

                // Switched off, the script writes into what the student sees; switched on, the rows follow.
                if (withEditor) {
                    await toggle.uncheck();
                    await expect(input).toBeVisible();
                }
                await script('(x+y=3)nounand(x-y=1)', 'change');
                if (withEditor) {
                    await toggle.check();
                    await expect(input).toHaveClass(/sme-original-hidden/);
                }
                await press();
                if (withEditor) {
                    // Loaded again, the editor shows the stored answer.
                    await expect.poll(() => rows.evaluateAll((els) => els.map((el) =>
                        window.MathQuill.getInterface(2)(el).latex().replace(/\s/g, '')))).toEqual(['x+y=3', 'x-y=1']);
                    await expect(page.locator('.sme-mount-notice')).toHaveCount(0);
                }
                await open(page, `/mod/quiz/summary.php?attempt=${attempt}&cmid=${cmid}`);
                await submitAllAndFinish(page);
            } finally {
                await closePage(page);
            }
            const {state, slots} = stored();
            expect(state).toBe('finished');
            record.push({stored: slots[4].vars.a1, state: slots[4].state, fraction: slots[4].fraction});
            return record;
        };

        const editor = await journey(true);
        expect(editor.map((step) => step.stored)).toEqual([
            '(x+y=5) nounand (x-y=2)', '(x+y=71)nounand(x-y=4)', '(x+y=3)nounand(x-y=1)', '(x+y=3)nounand(x-y=1)',
        ]);
        expect(editor.slice(0, 3).map((step) => step.sent)).toEqual(editor.slice(0, 3).map((step) => step.stored));
        expect(editor[3].state).toBe('gradedright');
        // STACK alone, the same answers: sent, stored and graded the same.
        expect(await journey(false)).toEqual(editor);
    });
});

test.describe('#153: a configuration with invalid entries', () => {
    test('the page gets the valid part only, and the question its editor and its answer', async({browser}) => {
        requireFixture(test, Number(process.env.SME_MOUNT_CMID || 0), 'the mount quiz (SME_MOUNT_CMID)');
        const page = await openPage(browser);
        try {
            await loginAs(page, STUDENT, env('SME_USER_PASS'));
            await freshAttempt(page);
            const config = await page.evaluate(() =>
                JSON.parse(document.getElementById('sme-runtime').textContent).slotConfigs[3]);
            expect(Object.keys(config)).not.toEqual(expect.arrayContaining(['constructor']));
            expect(Object.keys(config).includes('hasOwnProperty')).toBe(false);
            // The valid entry applies; the invalid one inherits the site's value.
            expect([config.logic, config.trigonometry]).toEqual([true, true]);
            const groups = page.locator(`${editorOf(3, 'ans1')} .sme-tb-group`);
            await expect(groups.and(page.locator('[data-group="logic"]'))).toHaveCount(1);
            await expect(groups.and(page.locator('[data-group="trigonometry"]'))).toHaveCount(1);
            await page.locator(`${editorOf(3, 'ans1')} .mq-editable-field`).click();
            await page.keyboard.type('a*b');
            const sent = await check(page, 3);
            expect(compact(sent(3))).toBe('a*b');
            expect(stored().slots[3].fraction).toBe(1);
        } finally {
            await closePage(page);
        }
    });

    test('such keys in the page itself cost no question its editor', async({browser}) => {
        requireFixture(test, Number(process.env.SME_MOUNT_CMID || 0), 'the mount quiz (SME_MOUNT_CMID)');
        const page = await openPage(browser);
        try {
            await loginAs(page, STUDENT, env('SME_USER_PASS'));
            // What an older cache, another plugin or a tampered response could deliver: the browser is
            // handed the keys the server leaves out.
            await page.addInitScript(() => {
                const parse = JSON.parse;
                JSON.parse = function(...args) {
                    const value = parse.apply(this, args);
                    if (value && typeof value === 'object' && value.slotConfigs) {
                        Object.values(value.slotConfigs).forEach((config) => Object.assign(config, {
                            hasOwnProperty: true, valueOf: 1, toString: 'x', unknown: true}));
                        window.smeHostile = true;
                    }
                    return value;
                };
            });
            await open(page, `/mod/quiz/attempt.php?attempt=${stored().attempt}&cmid=${env('SME_MOUNT_CMID')}`);
            await ready(page);
            expect(await page.evaluate(() => window.smeHostile)).toBe(true);
            await expect(page.locator('.sme-mount-notice')).toHaveCount(0);
            for (const [slot, name] of [[1, 'ans1'], [2, 'ans1'], [3, 'ans1'], [4, 'a1']]) {
                await expect(page.locator(`${editorOf(slot, name)} .sme-tb-group`).first()).toBeVisible();
            }
            await page.locator(`${editorOf(1, 'ans1')} .mq-editable-field`).click();
            await page.keyboard.type('a+1');
            await expect(page.locator(field(1))).toHaveValue('a+1');
        } finally {
            await closePage(page);
        }
    });
});
