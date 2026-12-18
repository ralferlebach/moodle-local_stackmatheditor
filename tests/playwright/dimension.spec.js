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
 * #113: matrices and vectors up to 20 in a real quiz.
 *
 * The quiz (seed.php, SME_DIMENSION_CMID): quiz default 11, question 1 allows 15, question 2
 * allows 20. Cases:
 * - the teacher stores 15 and 20 for the quiz, sees each after a reload, and 21 is refused, not cut
 *   down;
 * - question 1 offers a 15 x 15 grid; the keyboard builds a 15 x 2 matrix, Check sends a Maxima
 *   matrix with 15 rows, and the stored answer has them;
 * - question 2 offers a 20 x 20 grid; a pointer drag builds 20 x 3, the vector chooser a
 *   20-dimensional column vector; each is sent with Check and stored with exactly its values;
 * - on a 380 pixel touch screen the 20 grid fits without scrolling the page sideways, and a tap
 *   chooses a size.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closePage, closeLeftovers, requireFixture} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const STUDENT = 'sme_student22';
// The touch case needs a context of its own (hasTouch is fixed per context) and its own login.
const TOUCH_STUDENT = 'sme_student23';
const ADMIN = () => [env('SME_ADMIN_USER'), env('SME_ADMIN_PASS')];

const field = (slot) => `[name$=":${slot}_ans1"]`;
const que = (slot) => `.que:has(${field(slot)})`;

/**
 * Count the rows of a Maxima matrix([..],[..]).
 *
 * @param {string} maxima Value.
 * @returns {number[]} [rows, columns of the first row].
 */
function matrixSize(maxima) {
    const m = String(maxima).match(/^matrix\((.*)\)$/);
    if (!m) {
        return [0, 0];
    }
    const rows = m[1].match(/\[[^\]]*\]/g) || [];
    return [rows.length, rows.length ? rows[0].split(',').length : 0];
}

/**
 * The size of the matrix in the editor of a slot, read from its LaTeX. An empty matrix is
 * incomplete for STACK, so the input stays empty until the cells are filled; the editor holds the
 * structure the chooser built.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @returns {Promise<number[]>} [rows, columns], [0, 0] without a matrix.
 */
function editorMatrixSize(page, slot) {
    return page.evaluate((sel) => {
        const editable = document.querySelector(sel).previousElementSibling.querySelector('.mq-editable-field');
        const latex = window.MathQuill.getInterface(2)(editable).latex();
        const m = latex.match(/\\begin\{[bp]matrix\}([\s\S]*?)\\end\{[bp]matrix\}/);
        if (!m) {
            return [0, 0];
        }
        const rows = m[1].split('\\\\');
        return [rows.length, rows[0].split('&').length];
    }, `[name$=":${slot}_ans1"]`);
}

/**
 * What the question engine stored for the student's latest attempt.
 *
 * @returns {Object} attempt-state.php output.
 */
function stored() {
    return JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', STUDENT, env('SME_DIMENSION_CMID')])
        .toString());
}

/**
 * Start or continue the student's attempt.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function attempt(page) {
    await open(page, `/mod/quiz/view.php?id=${env('SME_DIMENSION_CMID')}`);
    await page.getByRole('button',
        {name: /Attempt quiz|Re-attempt quiz|Continue your attempt|Continue the last attempt/}).click();
    const start = page.getByRole('button', {name: /Start attempt/});
    if (await start.count()) {
        await start.click();
    }
    await page.waitForURL(/attempt\.php/);
    await page.locator(`${que(2)} .mq-editable-field`).first().waitFor({timeout: 60000});
    await page.waitForTimeout(800);
}

/**
 * The bounding box of an element once the page has stopped moving.
 *
 * Two readings 150 ms apart, of the box and of the document scroll, must agree: a smooth scroll
 * or a late reflow above the element would otherwise move the target between measuring it and
 * using the coordinates.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {import('@playwright/test').Locator} locator Element.
 * @returns {Promise<Object>} The settled bounding box.
 */
async function settledBox(page, locator) {
    const read = async() => JSON.stringify([await locator.boundingBox(), await page.evaluate(() => window.scrollY)]);
    let before = await read();
    for (let i = 0; i < 40; i++) {
        await page.waitForTimeout(150);
        const now = await read();
        if (now === before) {
            return JSON.parse(now)[0];
        }
        before = now;
    }
    throw new Error('The page did not stop moving: ' + before);
}

/**
 * Empty the editor of a slot and open one of its choosers.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {string} kind 'matrix' or 'vector'.
 * @returns {Promise<void>}
 */
async function openChooser(page, slot, kind) {
    await page.locator(`${que(slot)} .sme-mq-container`).click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.locator(`${que(slot)} .sme-tb-btn[data-command="${kind}"]`).click();
    await page.locator(kind === 'matrix' ? '.sme-matrix-grid' : '.sme-vector-popup').waitFor();
}

/**
 * Fill the structure the chooser built in a slot's editor, press Check, and return what was sent
 * and what the question engine stored.
 *
 * The cells are written through MathQuill's latex() - 60 or 20 cells by keyboard would only test
 * the keyboard - in the environment the chooser built, so the structure under test is the
 * chooser's. A value of this run keeps the answer new: STACK disables Check for an answer it has
 * already checked.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {number} rows Rows.
 * @param {number} columns Columns.
 * @returns {Promise<Object>} {expected, sent, stored} as compact Maxima strings.
 */
async function fillAndCheck(page, slot, rows, columns) {
    const salt = Date.now() % 997;
    await page.evaluate(([sel, rowcount, colcount, base]) => {
        const editable = document.querySelector(sel).previousElementSibling.querySelector('.mq-editable-field');
        const mq = window.MathQuill.getInterface(2)(editable);
        const env = (mq.latex().match(/\\begin\{([bp]matrix)\}/) || [])[1];
        if (!env) {
            throw new Error('no matrix in the editor: ' + mq.latex());
        }
        const lines = [];
        for (let r = 1; r <= rowcount; r++) {
            const cells = [];
            for (let c = 1; c <= colcount; c++) {
                cells.push(String(base + r * 10 + c));
            }
            lines.push(cells.join('&'));
        }
        mq.latex('\\begin{' + env + '}' + lines.join('\\\\') + '\\end{' + env + '}');
    }, [field(slot), rows, columns, salt]);
    const expected = [];
    for (let r = 1; r <= rows; r++) {
        const cells = [];
        for (let c = 1; c <= columns; c++) {
            cells.push(String(salt + r * 10 + c));
        }
        expected.push('[' + cells.join(',') + ']');
    }
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()),
        {timeout: 90000});
    const button = page.locator(`${que(slot)} [type="submit"][name$="-submit"]`);
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeEnabled({timeout: 30000});
    await Promise.all([
        page.waitForURL(/attempt\.php/, {waitUntil: 'domcontentloaded', timeout: 90000}),
        button.click(),
    ]);
    const request = await requested;
    const body = decodeURIComponent((request.postData() || '').replace(/\+/g, ' '));
    const re = new RegExp(`:${slot}_ans1(?:"\\r\\n\\r\\n|=)(matrix\\([^\\r&]*\\))`);
    const compactValue = (v) => String(v || '').replace(/\s+/g, '');
    const sent = compactValue((body.match(re) || [])[1]);
    // The stored step, once the processed attempt is saved.
    await expect.poll(() => compactValue(stored().slots[String(slot)].vars.ans1), {timeout: 15000}).toBe(sent);
    return {
        expected: 'matrix(' + expected.join(',') + ')',
        sent,
        stored: compactValue(stored().slots[String(slot)].vars.ans1),
    };
}

test.describe('#113: matrices and vectors up to 20', () => {
    /** @type {import('@playwright/test').Page} */
    let student;

    test.beforeAll(() => {
        requireFixture(test, Number(process.env.SME_DIMENSION_CMID || 0), 'the dimension quiz (SME_DIMENSION_CMID)');
    });

    test.afterAll(async() => {
        await closeLeftovers();
    });

    test('the teacher stores 15 and 20 for the quiz; 21 is refused and nothing is cut down', async({browser}) => {
        const page = await openPage(browser);
        const [user, pass] = ADMIN();
        await loginAs(page, user, pass);
        const url = `/local/stackmatheditor/configure.php?cmid=${env('SME_DIMENSION_CMID')}`;
        await open(page, url);
        const input = page.locator('#id_sme_maxdimension');
        await expect(input).toHaveValue('11');

        await input.fill('15');
        await page.getByRole('button', {name: /Save configuration/}).click();
        await page.waitForLoadState('domcontentloaded');
        await open(page, url);
        await expect(input).toHaveValue('15');

        // The largest allowed value is stored as it is (re-audit 08.12., #113 D02).
        await input.fill('20');
        await page.getByRole('button', {name: /Save configuration/}).click();
        await page.waitForLoadState('domcontentloaded');
        await open(page, url);
        await expect(input).toHaveValue('20');

        await input.fill('21');
        await page.getByRole('button', {name: /Save configuration/}).click();
        await page.waitForLoadState('domcontentloaded');
        await expect(page.locator('#id_error_maxdimension, .invalid-feedback, .error')
            .filter({hasText: /between 2 and 20/})).toBeVisible();
        await open(page, url);
        await expect(input).toHaveValue('20');

        // Back to the seeded value for the other cases.
        await input.fill('11');
        await page.getByRole('button', {name: /Save configuration/}).click();
        await page.waitForLoadState('domcontentloaded');
        await closePage(page);
    });

    test('question 1 (15): a 15-square grid, keyboard to 15 x 2, Check sends and stores 15 rows', async({browser}) => {
        student = await openPage(browser, {viewport: {width: 1280, height: 1000}});
        const page = student;
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await attempt(page);
        await openChooser(page, 1, 'matrix');
        await expect(page.locator('.sme-matrix-grid-cell')).toHaveCount(225);

        const grid = page.locator('.sme-matrix-grid');
        const label = page.locator('.sme-structured-popup-label');
        // The 5.3 CI run 48604713801 once showed "15 x 1" after the ArrowRight (the retry passed;
        // its trace was lost to the XKB run, and 18 local repetitions, also under CPU load, did
        // not repeat it). Record what reaches the grid, so that a repetition names its cause.
        await page.evaluate(() => {
            const start = performance.now();
            const where = (el) => (el && el.dataset && el.dataset.row ? `r${el.dataset.row}c${el.dataset.column}`
                : (el ? (el.tagName + '.' + String(el.className).split(' ')[0]) : 'none'));
            const log = window.smeGridLog = [];
            const add = (what, extra) => log.push(Object.assign({t: Math.round(performance.now() - start), what}, extra));
            document.addEventListener('keydown', (e) => add('keydown', {key: e.key, target: where(e.target)}), true);
            document.addEventListener('focusin', (e) => add('focusin', {target: where(e.target)}), true);
            document.addEventListener('focusout', (e) => add('focusout', {target: where(e.target),
                to: where(e.relatedTarget)}), true);
            document.addEventListener('mouseover', (e) => {
                if (e.target.closest && e.target.closest('.sme-matrix-grid')) {
                    add('mouseover', {target: where(e.target), x: e.clientX, y: e.clientY});
                }
            }, true);
            window.addEventListener('scroll', () => add('scroll', {y: Math.round(window.scrollY)}), true);
            const labelEl = document.querySelector('.sme-structured-popup-label');
            new MutationObserver(() => add('label', {text: labelEl.textContent})).observe(labelEl,
                {childList: true, characterData: true, subtree: true});
        });
        try {
            await page.locator('.sme-matrix-grid-cell[data-row="1"][data-column="1"]').focus();
            for (let i = 0; i < 20; i++) {
                await grid.press('ArrowDown');
            }
            await expect(label).toHaveText(/15 .* 1/);
            await grid.press('ArrowRight');
            await expect(label).toHaveText(/15 .* 2/);
        } catch (e) {
            await test.info().attach('grid-events.json', {contentType: 'application/json',
                body: JSON.stringify(await page.evaluate(() => window.smeGridLog), null, 1)});
            throw e;
        }
        await grid.press('Enter');

        // Fill the first column so that STACK gets a complete matrix: 15 rows of [k, 0].
        // A value of this run: STACK keeps Check disabled for an answer it has already checked.
        const salt = Date.now() % 997;
        const value = await page.evaluate(([sel, base]) => {
            const editable = document.querySelector(sel).previousElementSibling.querySelector('.mq-editable-field');
            const mq = window.MathQuill.getInterface(2)(editable);
            const rows = [];
            for (let r = 1; r <= 15; r++) {
                rows.push((base + r) + '&0');
            }
            mq.latex('\\begin{bmatrix}' + rows.join('\\\\') + '\\end{bmatrix}');
            return mq.latex();
        }, [field(1), salt]);
        expect(value.match(/\\\\/g)).toHaveLength(14);

        // Only the attempt's own POST: the quiz autosaves in the background with another URL.
        const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()),
            {timeout: 90000});
        const button = page.locator(`${que(1)} [type="submit"][name$="-submit"]`);
        await button.scrollIntoViewIfNeeded();
        await expect(button).toBeEnabled({timeout: 30000});
        await Promise.all([
            page.waitForURL(/attempt\.php/, {waitUntil: 'domcontentloaded', timeout: 90000}),
            button.click(),
        ]);
        const request = await requested;
        const body = decodeURIComponent((request.postData() || '').replace(/\+/g, ' '));
        const sent = (body.match(/_ans1(?:"\r\n\r\n|=)(matrix\([^\r&]*\))/) || [])[1];
        expect(matrixSize(sent)).toEqual([15, 2]);
        expect(matrixSize(stored().slots['1'].vars.ans1)).toEqual([15, 2]);
    });

    test('question 2 (20): a pointer drag builds 20 x 3, the vector chooser a 20-vector', async() => {
        const page = student;
        await page.locator(`${que(2)} .mq-editable-field`).first().waitFor({timeout: 60000});
        await openChooser(page, 2, 'matrix');
        await expect(page.locator('.sme-matrix-grid-cell')).toHaveCount(400);

        // The whole grid on screen: a pointer cannot reach a cell below the window.
        const first = page.locator('.sme-matrix-grid-cell[data-row="1"][data-column="1"]');
        const last = page.locator('.sme-matrix-grid-cell[data-row="20"][data-column="3"]');
        await last.scrollIntoViewIfNeeded();
        await first.scrollIntoViewIfNeeded();
        // Measure only once the page has stopped moving. On 5.3 (Bootstrap 5 smooth scrolling,
        // late MathJax output above) the document scrolled 113 px between the measurement and
        // the release once, and the release then really was over row 15 (trace of 09.12.).
        const from = await settledBox(page, first);
        await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
        await page.mouse.down();
        let to = await settledBox(page, last);
        await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {steps: 8});
        // Still the pointer that decides: if the grid moved under it, follow the cell, then
        // release only with 20 x 3 on the label.
        to = await settledBox(page, last);
        await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {steps: 2});
        await expect(page.locator('.sme-structured-popup-label')).toHaveText(/20 .* 3/);
        await page.mouse.up();
        await expect.poll(() => editorMatrixSize(page, 2), {timeout: 5000}).toEqual([20, 3]);
        // Re-audit 08.12.: the 20-row matrix is sent and stored with exactly these values.
        const matrix = await fillAndCheck(page, 2, 20, 3);
        expect(matrix.sent).toBe(matrix.expected);
        expect(matrix.stored).toBe(matrix.expected);
        await page.locator(`${que(2)} .mq-editable-field`).first().waitFor({timeout: 60000});

        await openChooser(page, 2, 'vector');
        await expect(page.locator('.sme-vector-dimension')).toHaveCount(19);
        // The orientation first (it previews), then the dimension, which confirms (#128).
        await page.locator('.sme-vector-orientation[data-orientation="column"]').click();
        await page.locator('.sme-vector-dimension[data-dimension="20"]').click();
        await expect(page.locator('.sme-vector-popup')).toHaveCount(0);
        await expect.poll(() => editorMatrixSize(page, 2), {timeout: 5000}).toEqual([20, 1]);
        // ... and the 20-dimensional column vector likewise.
        const vector = await fillAndCheck(page, 2, 20, 1);
        expect(vector.sent).toBe(vector.expected);
        expect(vector.stored).toBe(vector.expected);
    });

    test('380 px touch screen: the 20 grid fits, a tap chooses a size', async({browser}) => {
        // isMobile exists in Chromium only; touch input is what matters here, and both have it.
        const mobile = (process.env.SME_BROWSER || 'chromium') === 'chromium' ? {isMobile: true} : {};
        const page = await openPage(browser, Object.assign({viewport: {width: 380, height: 800}, hasTouch: true}, mobile));
        await loginAs(page, TOUCH_STUDENT, env('SME_USER_PASS'));
        await attempt(page);
        // The page's own width before the chooser opens: Moodle 5.3's attempt page is a few pixels
        // wider than 380 by itself. The chooser must not add to it.
        const before = await page.evaluate(() => document.documentElement.scrollWidth);
        await openChooser(page, 2, 'matrix');
        await expect(page.locator('.sme-matrix-grid-cell')).toHaveCount(400);

        const layout = await page.evaluate(() => {
            const popup = document.querySelector('.sme-matrix-popup').getBoundingClientRect();
            const cell = document.querySelector('.sme-matrix-grid-cell').getBoundingClientRect();
            return {
                left: popup.left, right: popup.right, viewport: document.documentElement.clientWidth,
                scroll: document.documentElement.scrollWidth, cell: cell.width,
            };
        });
        expect(layout.left).toBeGreaterThanOrEqual(0);
        expect(layout.right).toBeLessThanOrEqual(layout.viewport);
        expect(layout.scroll).toBeLessThanOrEqual(Math.max(before, layout.viewport));
        expect(layout.cell).toBeGreaterThan(8);

        await page.locator('.sme-matrix-grid-cell[data-row="4"][data-column="20"]').tap();
        await expect.poll(() => editorMatrixSize(page, 2), {timeout: 5000}).toEqual([4, 20]);
    });
});
