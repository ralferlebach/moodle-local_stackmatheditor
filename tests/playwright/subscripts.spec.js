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
 * #126 D04: numeric variable indices and STACK's consolidatesubscripts, in the real attempt.
 *
 * The question (tests/fixtures/stack_subscripts.xml) has three inputs: ans1 algebraic with
 * consolidatesubscripts, ans2 algebraic without, ans3 textarea with it; each has a PRT against
 * x1+y12, x1 and [x1=1,x12=2]. Real keyboard input and the real Check button; hidden inputs are only
 * read. Compared: the drawing, the value in the field, the request of the Check, the step the
 * question engine stored, and the grade.
 *
 * SME_SUBSCRIPTS_CMID: toolbar group "variable decorations" off (its default) - the semantics must
 * work without the button. SME_SUBSCRIPTS_TOOLBAR_CMID: the group on - the index button.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closePage, requireFixture, submitAllAndFinish, moodleJsReady,
    checkReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 180000});

const STUDENT = 'sme_subscripts_student';
const TOOLBAR_STUDENT = 'sme_subscripts_toolbar';

/**
 * Selector of a STACK input of the question.
 *
 * @param {string} input Input name.
 * @returns {string} Selector.
 */
const field = (input) => `[name$=":1_${input}"]`;

/**
 * Selector of the editor of an input (the editor is inserted right before the input).
 *
 * @param {string} input Input name.
 * @returns {string} Selector.
 */
const editorOf = (input) => input === 'ans3'
    ? `.sme-equiv-wrap:has(+ ${field(input)})`
    : `.sme-input-wrap:has(+ ${field(input)})`;

/**
 * What the question engine stored for a student's latest attempt.
 *
 * @param {string} user Username.
 * @param {string} cmidKey Environment key of the quiz.
 * @returns {Object} Slot 1 of attempt-state.php.
 */
function stored(user, cmidKey) {
    const state = JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', user, env(cmidKey)]).toString());
    return state.slots ? state.slots['1'] : null;
}

/**
 * The value of one input in the Check request.
 *
 * @param {import('@playwright/test').Request} request Request.
 * @param {string} input Input name.
 * @returns {?string} Value or null.
 */
function posted(request, input) {
    const body = request.postData() || '';
    const type = request.headers()['content-type'] || '';
    const boundary = (type.match(/boundary=(.+)$/) || [])[1];
    const re = new RegExp(`:1_${input}$`);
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
            return value.replace(/\r\n?/g, '\n');
        }
    }
    return null;
}

/**
 * Start a fresh attempt (finishing a running one) and wait for the editors.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} cmidKey Environment key of the quiz.
 * @returns {Promise<void>}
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
    await ready(page);
}

/**
 * Wait until the three editors are built.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function ready(page) {
    for (const input of ['ans1', 'ans2']) {
        await page.locator(`${editorOf(input)} .sme-mq-container`).waitFor({state: 'attached', timeout: 60000});
    }
    await page.locator(`${editorOf('ans3')} .sme-equiv-row`).first().waitFor({state: 'attached', timeout: 60000});
    await page.waitForTimeout(500);
}

/**
 * Clear the single-line editor of an input and type with the keyboard.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} input Input name.
 * @param {string} keys Keys to type.
 * @returns {Promise<void>}
 */
async function typeInto(page, input, keys) {
    await page.locator(`${editorOf(input)} .sme-mq-container`).click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(keys);
    await page.waitForTimeout(300);
}

/**
 * Number of indices drawn in an input's editor.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} input Input name.
 * @returns {Promise<number>} Count of MathQuill subscripts.
 */
const indices = (page, input) => page.locator(`${editorOf(input)} .mq-supsub`).count();

/**
 * Press the question's Check button once it is there and active; the request it sent.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<import('@playwright/test').Request>} The POST request.
 */
async function check(page) {
    const button = page.locator('.que [type="submit"][name$="-submit"]').first();
    const validating = page.locator('.que .waiting, .que .loading');
    // As in visible-value.spec.js: STACK disables Check while it validates; wait for that to end.
    await expect(async() => {
        await expect(validating).toHaveCount(0, {timeout: 1000});
        await expect(button).toBeEnabled({timeout: 1000});
    }).toPass({timeout: 15000});
    await checkReady(page, button);
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()), {timeout: 60000});
    const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
    await button.click();
    const request = await requested;
    await navigated;
    await ready(page);
    return request;
}

/**
 * Switch the editor of an input on or off with its switch.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} input Input name.
 * @param {boolean} on Editor on.
 * @returns {Promise<void>}
 */
async function switchEditor(page, input, on) {
    const box = page.locator(`${editorOf(input)} .sme-toggle-input`);
    if ((await box.isChecked()) !== on) {
        await page.locator(`${editorOf(input)} .sme-toggle-label`).click();
    }
    await expect(box).toBeChecked({checked: on});
}

test.describe('#126 indices and consolidatesubscripts', () => {
    let page;

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_SUBSCRIPTS_CMID || 0), 'the subscripts quiz (SME_SUBSCRIPTS_CMID)');
        page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
    });

    test.afterAll(async() => {
        await closePage(page);
    });

    test('option on: typed digits become indices, sent as x_1, graded as STACK says', async() => {
        await freshAttempt(page, 'SME_SUBSCRIPTS_CMID');
        // The quiz switches the toolbar group off (seed.php): no index button - the semantics do not
        // depend on it. The site default of the group (off) is PHPUnit's (subscripts_126_test.php).
        await expect(page.locator('.que').getByRole('button', {name: /Subscript|Tiefgestellt/})).toHaveCount(0);
        // The active semantics are explained in the editor (AK03), only where the option is on.
        await expect(page.locator(editorOf('ans1') + ' .sme-subscripts-hint')).toHaveCount(1);
        await expect(page.locator(editorOf('ans1') + ' .sme-mq-container')).toHaveAttribute('data-sme-subscripts', 'index');
        await expect(page.locator(editorOf('ans2') + ' .sme-subscripts-hint')).toHaveCount(0);

        await typeInto(page, 'ans1', 'x1+y12');
        expect(await indices(page, 'ans1')).toBe(2);
        await expect(page.locator(field('ans1'))).toHaveValue('x_1+y_12');

        await typeInto(page, 'ans2', 'x1');
        expect(await indices(page, 'ans2')).toBe(0);
        await expect(page.locator(field('ans2'))).toHaveValue('x1');

        await page.locator(`${editorOf('ans3')} .sme-equiv-row .mq-editable-field`).first().click();
        await page.keyboard.type('x1=1');
        // Enter opens a copy of the line (#130); the second line is typed over it.
        await page.keyboard.press('Enter');
        await page.keyboard.press('Control+a');
        await page.keyboard.type('x12=2');
        await page.waitForTimeout(800);
        expect(await indices(page, 'ans3')).toBe(2);
        await expect(page.locator(field('ans3'))).toHaveValue(/^x_1=1\r?\nx_12=2$/);

        const request = await check(page);
        expect(posted(request, 'ans1')).toBe('x_1+y_12');
        expect(posted(request, 'ans2')).toBe('x1');
        expect(posted(request, 'ans3')).toBe('x_1=1\nx_12=2');
        const slot = stored(STUDENT, 'SME_SUBSCRIPTS_CMID');
        expect(slot.vars.ans1).toBe('x_1+y_12');
        expect(slot.vars.ans2).toBe('x1');
        // x_1+y_12 is right for the teacher answer x1+y12 only because STACK consolidates (D03).
        expect(slot.fraction).toBeCloseTo(1, 5);
        // After the reload of the Check: still drawn as indices, the field holds the stored step.
        expect(await indices(page, 'ans1')).toBe(2);
        await expect(page.locator(field('ans1'))).toHaveValue('x_1+y_12');
    });

    test('option off: x_1 is not x1 - an explicit index stays an index, and is graded wrong against x1', async() => {
        await freshAttempt(page, 'SME_SUBSCRIPTS_CMID');
        // A Unicode subscript (#106) is an explicit index in every input.
        await typeInto(page, 'ans2', 'x₁');
        expect(await indices(page, 'ans2')).toBe(1);
        await expect(page.locator(field('ans2'))).toHaveValue('x_1');
        await typeInto(page, 'ans1', 'x1+y12');
        await check(page);
        const slot = stored(STUDENT, 'SME_SUBSCRIPTS_CMID');
        expect(slot.vars.ans2).toBe('x_1');
        expect(slot.fraction).toBeLessThan(1);
    });

    test('a stored x1 is drawn as an index but not rewritten: reload, switch, Check without change', async() => {
        await freshAttempt(page, 'SME_SUBSCRIPTS_CMID');
        // The answer as a student without the editor types it.
        await switchEditor(page, 'ans1', false);
        const raw = page.locator(field('ans1'));
        await raw.click();
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Delete');
        await page.keyboard.type('x1+y12');
        await switchEditor(page, 'ans1', true);
        let request = await check(page);
        expect(posted(request, 'ans1')).toBe('x1+y12');
        expect(stored(STUDENT, 'SME_SUBSCRIPTS_CMID').vars.ans1).toBe('x1+y12');

        // Shown: drawn as indices; the field keeps the stored text (no initial write, AK08).
        expect(await indices(page, 'ans1')).toBe(2);
        await expect(raw).toHaveValue('x1+y12');
        await page.reload({waitUntil: 'domcontentloaded'});
        await ready(page);
        expect(await indices(page, 'ans1')).toBe(2);
        await expect(raw).toHaveValue('x1+y12');
        await switchEditor(page, 'ans1', false);
        await expect(raw).toHaveValue('x1+y12');
        await switchEditor(page, 'ans1', true);
        await expect(raw).toHaveValue('x1+y12');

        // The question fragment replaced in the page, as a consumer that swaps fragments does.
        await page.evaluate(async() => {
            const html = await (await fetch(window.location.href, {credentials: 'same-origin'})).text();
            const doc = new DOMParser().parseFromString(html, 'text/html');
            document.querySelector('.que').replaceWith(document.importNode(doc.querySelector('.que'), true));
        });
        await ready(page);
        // A fragment swapped in after the page was built may hold another question. The editor
        // asks the attempt's usage what its slot holds now (#126 AK10, the web service
        // local_stackmatheditor_get_subscripts) and takes that rule - the same question here, so
        // "index" again; the stored text is untouched (no initial write).
        await expect(page.locator(editorOf('ans1') + ' .sme-mq-container')).toHaveAttribute('data-sme-subscripts', 'index');
        await expect(page.locator(field('ans1'))).toHaveValue('x1+y12');

        // Check without a change sends the stored text, not the drawing.
        request = await check(page);
        expect(posted(request, 'ans1')).toBe('x1+y12');
        expect(stored(STUDENT, 'SME_SUBSCRIPTS_CMID').vars.ans1).toBe('x1+y12');

        // A fragment of a usage this student may not see (another attempt's field names): the
        // usage does not answer, the rule stays unknown and "off", and the editor says so.
        await page.evaluate(async() => {
            const html = await (await fetch(window.location.href, {credentials: 'same-origin'})).text();
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const que = doc.querySelector('.que');
            que.querySelectorAll('[name]').forEach((el) => el.setAttribute('name', el.getAttribute('name').replace(/^q\d+:/, 'q999999:')));
            document.querySelector('.que').replaceWith(document.importNode(que, true));
        });
        await ready(page);
        await expect(page.locator(editorOf('ans1') + ' .sme-mq-container')).toHaveAttribute('data-sme-subscripts', 'unknown');
        await page.locator(editorOf('ans1') + ' .sme-mq-container').click();
        await page.keyboard.press('End');
        await page.keyboard.type('+z3');
        expect(await indices(page, 'ans1')).toBe(0);
    });

    test('Ctrl+Z puts a fresh index back on the line; a function name keeps its digits', async() => {
        await freshAttempt(page, 'SME_SUBSCRIPTS_CMID');
        await typeInto(page, 'ans1', 'x1');
        expect(await indices(page, 'ans1')).toBe(1);
        await page.keyboard.press('Control+z');
        await page.waitForTimeout(300);
        expect(await indices(page, 'ans1')).toBe(0);
        await expect(page.locator(field('ans1'))).toHaveValue('x1');

        await typeInto(page, 'ans1', 'f1(x)');
        expect(await indices(page, 'ans1')).toBe(0);
        await expect(page.locator(field('ans1'))).not.toHaveValue(/f_1/);
    });

    // SIMULATION (labelled as such in the evidence): Chromium's DevTools protocol commits text the way
    // an input method or a soft keyboard does - Input.insertText sends no key event, only the text;
    // Input.imeSetComposition runs a composition before it. No real IME or touch keyboard is driven.
    test('SIMULATION input method / soft keyboard: committed digits follow the same rules', async({browserName}) => {
        test.skip(browserName !== 'chromium', 'the DevTools protocol is Chromium\'s');
        await freshAttempt(page, 'SME_SUBSCRIPTS_CMID');
        const cdp = await page.context().newCDPSession(page);
        const commit = async(text, compose) => {
            if (compose) {
                await cdp.send('Input.imeSetComposition', {text, selectionStart: text.length, selectionEnd: text.length});
            }
            await cdp.send('Input.insertText', {text});
            await page.waitForTimeout(150);
        };
        await typeInto(page, 'ans1', '');
        for (const text of ['x', '1', '+', 'y', '1', '2']) {
            await commit(text, false);
        }
        expect(await indices(page, 'ans1')).toBe(2);
        await expect(page.locator(field('ans1'))).toHaveValue('x_1+y_12');

        // A composition: a letter after the digit puts it back on the line - a1b, as typed with keys.
        await typeInto(page, 'ans1', '');
        await commit('a', true);
        await commit('1', true);
        await commit('b', true);
        await expect(page.locator(field('ans1'))).toHaveValue('a1b');
        expect(await indices(page, 'ans1')).toBe(0);

        // A function name keeps its digits; the input without the option never gets an index.
        await typeInto(page, 'ans1', '');
        for (const text of ['f', '1', '(', 'x']) {
            await commit(text, false);
        }
        await expect(page.locator(field('ans1'))).not.toHaveValue(/f_1/);
        await typeInto(page, 'ans2', '');
        await commit('x', false);
        await commit('1', false);
        expect(await indices(page, 'ans2')).toBe(0);
        await expect(page.locator(field('ans2'))).toHaveValue('x1');
        await cdp.detach();
    });

    test('read-only review stays STACK\'s own (#112) and changes nothing', async() => {
        await freshAttempt(page, 'SME_SUBSCRIPTS_CMID');
        await typeInto(page, 'ans1', 'x1+y12');
        await typeInto(page, 'ans2', 'x1');
        await check(page);
        const before = stored(STUDENT, 'SME_SUBSCRIPTS_CMID').vars;
        const id = new URL(page.url()).searchParams.get('attempt');
        await open(page, `/mod/quiz/summary.php?attempt=${id}&cmid=${env('SME_SUBSCRIPTS_CMID')}`);
        await submitAllAndFinish(page);
        await expect(page).toHaveURL(/review\.php/);
        // The editor's bootstrap runs on the review page as well; give it time to (not) act.
        await page.waitForTimeout(1500);
        // No editor in the review: STACK's read-only fields show the stored text as it is.
        await expect(page.locator('.que .mq-editable-field, .que .sme-input-wrap, .que .sme-equiv-wrap')).toHaveCount(0);
        await expect(page.locator(field('ans1'))).toHaveValue('x_1+y_12');
        await expect(page.locator(field('ans2'))).toHaveValue('x1');
        expect(stored(STUDENT, 'SME_SUBSCRIPTS_CMID').vars).toEqual(before);
    });
});

test.describe('#126 the index button (group variable decorations on)', () => {
    test('the button opens an index with the cursor in it, in an input with and without the option', async({browser}) => {
        requireFixture(test, Number(process.env.SME_SUBSCRIPTS_TOOLBAR_CMID || 0),
            'the subscripts quiz with the index button (SME_SUBSCRIPTS_TOOLBAR_CMID)');
        const page = await openPage(browser);
        await loginAs(page, TOOLBAR_STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page, 'SME_SUBSCRIPTS_TOOLBAR_CMID');

        const button = (input) => page.locator(editorOf(input)).getByRole('button', {name: /Subscript|Tiefgestellt/});
        await expect(button('ans1')).toHaveCount(1);
        await expect(button('ans2')).toHaveCount(1);

        // Option off: a letter index, typed into the index the button opened.
        await typeInto(page, 'ans2', 'U');
        await button('ans2').click();
        await page.keyboard.type('max');
        await page.waitForTimeout(300);
        await expect(page.locator(field('ans2'))).toHaveValue('U_max');

        // Option on: the button and the typed digit give the same index.
        await typeInto(page, 'ans1', 'x');
        await button('ans1').click();
        await page.keyboard.type('1');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.type('+y12');
        await page.waitForTimeout(300);
        await expect(page.locator(field('ans1'))).toHaveValue('x_1+y_12');
        await check(page);
        expect(stored(TOOLBAR_STUDENT, 'SME_SUBSCRIPTS_TOOLBAR_CMID').vars.ans1).toBe('x_1+y_12');
        await closePage(page);
    });
});
