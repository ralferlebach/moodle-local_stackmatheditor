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
 * #128, #129, #130 in a real quiz (seed.php, SME_STRUCT_CMID; tests/fixtures/structures_128_130/).
 *
 * Slots: 1 column vector (1,2,3), 2 row vector (1,2,3), 3 sum of two column vectors, 4 the 2 x 2
 * matrix [1,2;4,5], 5 a vector with the site setting "vectors as lists", 6 a textarea with two
 * 3 x 3 matrices. Each is graded by STACK (AlgEquiv against the teacher answer).
 *
 * Everything the student does goes through the real toolbar, the choosers and the keyboard (no
 * mq.latex()): the hidden STACK input is read after each relevant step, Check sends the form
 * (the request is read), the question engine's stored step and grade are read with
 * attempt-state.php, and the page is reloaded. With the editor switched off (mode 0) the same
 * answers typed into STACK's own inputs get the same grades.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const path = require('path');
const {execFileSync} = require('child_process');
const {env, loginAs, open, openPage, closePage, closeLeftovers, requireFixture, submitAllAndFinish, moodleJsReady,
    checkReady, pageStands} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const STUDENT = 'sme_struct_student';
const TOUCH_STUDENT = 'sme_struct_touch';
const OFF_STUDENT = 'sme_struct_off';
const COPY_STUDENT = 'sme_copy_student';

const field = (slot) => `[name$=":${slot}_ans1"]`;
const que = (slot) => `.que:has(${field(slot)})`;
const compact = (v) => String(v || '').replace(/\s+/g, '');

/**
 * What the question engine stored for a user's latest attempt.
 *
 * @param {string} user Username.
 * @returns {Object} attempt-state.php output.
 */
function stored(user) {
    return JSON.parse(execFileSync('php', [path.join(__dirname, 'attempt-state.php'), user, env('SME_STRUCT_CMID')]).toString());
}

/**
 * Read or set a plugin setting of the site (vectorformat).
 *
 * @param {string} name Setting.
 * @param {?string} value New value, or null to read.
 * @returns {string} Previous value.
 */
function pluginSetting(name, value) {
    const code = `define('CLI_SCRIPT', true); require('${path.join(__dirname, '..', '..', '..', '..', 'config.php')}');`
        + `echo (string) get_config('local_stackmatheditor', '${name}');`
        + (value === null ? '' : `set_config('${name}', '${value}', 'local_stackmatheditor'); purge_caches(['muc' => true]);`);
    return execFileSync('php', ['-r', code]).toString().trim();
}

/**
 * Start a new attempt (the previous one finished first, so every run starts from empty inputs).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} user Username.
 * @param {boolean} [editor] Wait for the editors (false: editor off).
 * @returns {Promise<void>}
 */
async function freshAttempt(page, user, editor = true) {
    const state = stored(user);
    if (state.attempt && state.state === 'inprogress') {
        await open(page, `/mod/quiz/summary.php?attempt=${state.attempt}&cmid=${env('SME_STRUCT_CMID')}`);
        await submitAllAndFinish(page);
    }
    await open(page, `/mod/quiz/view.php?id=${env('SME_STRUCT_CMID')}`);
    await page.getByRole('button', {name: /Attempt quiz|Re-attempt quiz|Continue your attempt|Continue the last attempt/}).click();
    const start = page.getByRole('button', {name: /Start attempt/});
    if (await start.count()) {
        await start.click();
    }
    await page.waitForURL(/attempt\.php/);
    await moodleJsReady(page);
    if (editor) {
        await page.locator(`${que(6)} .mq-editable-field`).first().waitFor({timeout: 60000});
    } else {
        await page.locator(field(1)).waitFor({timeout: 60000});
        await moodleJsReady(page);
    }
    await page.waitForTimeout(800);
}

/**
 * The hidden STACK input of a slot (polled: the editor writes debounced).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {string} want Expected value, compacted.
 * @param {string} step What was done.
 * @returns {Promise<void>}
 */
async function expectHidden(page, slot, want, step) {
    await expect.poll(async() => compact(await page.locator(field(slot)).inputValue()),
        {message: `${step}: hidden input of slot ${slot}`, timeout: 5000}).toBe(compact(want));
}

/**
 * An unfinished structure (empty cells) is held (#137): the hidden input holds the editor's LaTeX,
 * which STACK refuses as invalid - never empty (an empty answer), never the first vector alone,
 * never zeros. Replaces the expectation of an empty value of builds up to 2026121701.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {string} step What the step is.
 * @param {number} [row] Row of a multi-line editor.
 * @returns {Promise<void>}
 */
async function expectHeld(page, slot, step, row = 0) {
    await expect.poll(async() => {
        const value = await page.locator(field(slot)).inputValue();
        const latex = await latexOf(page, slot, row);
        return value !== '' && value.includes('\\') && value.includes(latex) ? 'held' : `value ${value}, LaTeX ${latex}`;
    }, {message: `${step}: hidden input of slot ${slot}`, timeout: 5000}).toBe('held');
}

/**
 * The LaTeX of the (first) editor of a slot, read through MathQuill - reading only.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {number} [row] Row of a multi-line editor.
 * @returns {Promise<string>} LaTeX.
 */
function latexOf(page, slot, row = 0) {
    return page.evaluate(([sel, r]) => {
        const editables = document.querySelector(sel).closest('.que').querySelectorAll('.mq-editable-field');
        return window.MathQuill.getInterface(2)(editables[r]).latex();
    }, [field(slot), row]);
}

/**
 * The structures in a slot's editor: [rows, columns] of each.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @returns {Promise<number[][]>} Sizes.
 */
async function structuresOf(page, slot) {
    const latex = await latexOf(page, slot);
    return [...latex.matchAll(/\\begin\{([bpvV]?matrix)\}([\s\S]*?)\\end\{\1\}/g)].map((m) => {
        const rows = m[2].split('\\\\');
        return [rows.length, rows[0].split('&').length];
    });
}

/**
 * Open a chooser of a slot from its toolbar, with the cursor where it is.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {string} kind 'vector' or 'matrix'.
 * @returns {Promise<void>}
 */
async function openChooser(page, slot, kind) {
    await page.locator(`${que(slot)} .sme-tb-btn[data-command="${kind}"]`).click();
    await page.locator(kind === 'matrix' ? '.sme-matrix-grid' : '.sme-vector-popup').waitFor();
}

/**
 * Click into a slot's editor and put the cursor at its end (after the last structure).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @returns {Promise<void>}
 */
async function focusEnd(page, slot) {
    // Clicked at its right edge, not in the middle: a click on a matrix puts the cursor into a
    // cell, where End stays.
    const editable = page.locator(`${que(slot)} .mq-editable-field`).first();
    const box = await editable.boundingBox();
    await editable.click({position: {x: box.width - 4, y: box.height / 2}});
    // What is typed next belongs here and nowhere else.
    await expect(editable).toHaveClass(/mq-focused/);
    await page.keyboard.press('End');
}

/**
 * Type the components of a vector, cell by cell (Down moves to the next row, Right to the next
 * column - MathQuill's own matrix navigation).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string[]} values Components.
 * @param {string} move 'ArrowDown' or 'ArrowRight'.
 * @returns {Promise<void>}
 */
async function typeCells(page, values, move) {
    for (let i = 0; i < values.length; i++) {
        if (i > 0) {
            await page.keyboard.press(move);
        }
        await page.keyboard.type(values[i]);
    }
}

/**
 * After a page load: the editors of the page are built (MathQuill loaded, the slot's editor shown);
 * with the editor off, STACK listens to its inputs - what is filled in before that is never validated.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot to wait for.
 * @param {boolean} [on] The editor is on.
 * @returns {Promise<void>}
 */
async function editorsReady(page, slot, on = true) {
    await page.locator(que(slot)).first().waitFor({timeout: 60000});
    if (on) {
        await page.locator(`${que(slot)} .mq-editable-field`).first().waitFor({timeout: 60000});
        await page.waitForFunction(() => window.MathQuill && window.MathQuill.getInterface, null, {timeout: 60000});
        await pageStands(page);
    } else {
        await moodleJsReady(page);
    }
}

/**
 * Press a question's Check and return what the form sent for it.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot.
 * @param {boolean} [on] The editor is on.
 * @returns {Promise<string>} The posted value of ans1, compacted.
 */
async function check(page, slot, on = true) {
    // STACK checks an answer it has validated (its instant validation fills the hidden "_val"
    // field); a Check that overtakes the validation only validates. Wait for it, as a student
    // waits for the validation to show.
    await expect.poll(() => page.evaluate((sel) => {
        const input = document.querySelector(sel);
        const val = input && input.form && input.form.querySelector(`[name="${input.name}_val"]`);
        if (!val) {
            return false;
        }
        const strip = (v) => v.replace(/\s+/g, '');
        // A textarea is validated as the list of its lines.
        const lines = input.value.split(/\r?\n/).map(strip).filter((l) => l !== '');
        return [strip(input.value), '[' + lines.join(',') + ']'].includes(strip(val.value));
    }, field(slot)), {message: `slot ${slot}: STACK validated the current answer`, timeout: 20000}).toBe(true);
    // No request is under way on the page, and this question waits for none. Another question may keep
    // STACK's "waiting" mark: when its student went back to the validated answer and a slow reply to
    // the answer in between comes afterwards, STACK sets the mark and starts nothing.
    await expect(page.locator(`.que .loading, ${que(slot)} .waiting`)).toHaveCount(0, {timeout: 30000});
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()), {timeout: 90000});
    const button = page.locator(`${que(slot)} [type="submit"][name$="-submit"]`);
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeEnabled({timeout: 30000});
    await checkReady(page, button);
    await Promise.all([page.waitForURL(/attempt\.php/, {waitUntil: 'domcontentloaded', timeout: 90000}), button.click()]);
    const body = (await requested).postData() || '';
    const params = new URLSearchParams(body.includes('Content-Disposition') ? '' : body);
    let value = null;
    for (const [k, v] of params) {
        if (new RegExp(`:${slot}_ans1$`).test(k)) {
            value = v;
        }
    }
    if (value === null) {
        const m = body.match(new RegExp(`:${slot}_ans1"\\r\\n\\r\\n([\\s\\S]*?)\\r\\n--`));
        value = m ? m[1] : '';
    }
    await editorsReady(page, slot, on);
    return compact(value);
}

/**
 * The stored answer and grade of a slot, once the processed attempt is saved.
 *
 * @param {string} user Username.
 * @param {number} slot Slot.
 * @param {string} sent What was posted.
 * @returns {Promise<Object>} {value, fraction, state}.
 */
async function storedSlot(user, slot, sent) {
    await expect.poll(() => compact(stored(user).slots[String(slot)].vars.ans1), {timeout: 15000}).toBe(sent);
    const s = stored(user).slots[String(slot)];
    return {value: compact(s.vars.ans1), fraction: s.fraction, state: s.state};
}

test.describe('#128/#129/#130: vectors, matrices and copied lines in a real quiz', () => {
    /** @type {import('@playwright/test').Page} */
    let page;
    const runs = {};

    test.beforeAll(async({browser}) => {
        requireFixture(test, Number(process.env.SME_STRUCT_CMID || 0), 'the structures quiz (SME_STRUCT_CMID)');
        page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page, STUDENT);
    });

    test.afterAll(async() => {
        await test.info().attach('structures-runs', {body: JSON.stringify(runs, null, 2), contentType: 'application/json'});
        if (page) {
            await closePage(page);
        }
        await closeLeftovers();
    });

    test('#128: a 3 x 1 column vector with the mouse, typed by keyboard, checked and graded', async() => {
        await focusEnd(page, 1);
        await openChooser(page, 1, 'vector');
        // n = 3 is preselected; one click on it confirms (it was a selection only before).
        await expect(page.locator('.sme-vector-dimension[data-dimension="3"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.sme-vector-orientation[data-orientation="column"]')).toHaveAttribute('aria-pressed', 'true');
        await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
        await expect(page.locator('.sme-vector-popup')).toHaveCount(0);
        expect(await structuresOf(page, 1)).toEqual([[3, 1]]);
        // Unfinished: held as LaTeX for STACK (invalid, #137), the local message, no zeros.
        await expectHeld(page, 1, 'empty vector inserted');
        await expect(page.locator(`${que(1)} .sme-local-validation`)).toBeVisible();
        // The cursor is in the first cell.
        await typeCells(page, ['1', '2', '3'], 'ArrowDown');
        await expectHidden(page, 1, 'matrix([1],[2],[3])', 'three components typed');
        await expect(page.locator(`${que(1)} .sme-local-validation`)).toBeHidden();
        const sent = await check(page, 1);
        expect(sent).toBe('matrix([1],[2],[3])');
        const s = await storedSlot(STUDENT, 1, sent);
        expect(Number(s.fraction)).toBe(1);
        runs.column = {sent, stored: s};
    });

    test('#128: the orientation turns the chooser and inserts nothing; a 1 x 3 row vector', async() => {
        await focusEnd(page, 2);
        const before = await page.locator(field(2)).inputValue();
        await openChooser(page, 2, 'vector');
        const pad = page.locator('.sme-vector-pad');
        await expect(pad).toHaveClass(/sme-vector-pad-column/);
        await page.locator('.sme-vector-orientation[data-orientation="row"]').click();
        await expect(pad).toHaveClass(/sme-vector-pad-row/);
        await expect(page.locator('.sme-vector-orientation[data-orientation="row"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.sme-vector-pad-cell.sme-selected')).toHaveCount(3);
        expect(await latexOf(page, 2)).toBe('');
        expect(await page.locator(field(2)).inputValue()).toBe(before);
        // The keyboard: Enter on a dimension button is a click on it.
        await page.locator('.sme-vector-dimension[data-dimension="3"]').focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('.sme-vector-popup')).toHaveCount(0);
        expect(await structuresOf(page, 2)).toEqual([[1, 3]]);
        await typeCells(page, ['1', '2', '3'], 'ArrowRight');
        await expectHidden(page, 2, 'matrix([1,2,3])', 'row vector typed');
        const sent = await check(page, 2);
        expect(sent).toBe('matrix([1,2,3])');
        expect(Number((await storedSlot(STUDENT, 2, sent)).fraction)).toBe(1);
    });

    test('#128: two vectors of the same size in one expression - each request inserts', async() => {
        await focusEnd(page, 3);
        await openChooser(page, 3, 'vector');
        await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
        await typeCells(page, ['1', '2', '3'], 'ArrowDown');
        // Out of the vector, an operator, the same chooser again: n = 3 preselected, one click.
        await page.keyboard.press('ArrowRight');
        await page.keyboard.type('+');
        await openChooser(page, 3, 'vector');
        await expect(page.locator('.sme-vector-dimension[data-dimension="3"]')).toHaveAttribute('aria-pressed', 'true');
        await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
        expect(await structuresOf(page, 3)).toEqual([[3, 1], [3, 1]]);
        // The second vector is empty: held as LaTeX (invalid, #137), the first one is not sent alone.
        await expectHeld(page, 3, 'second vector still empty');
        await typeCells(page, ['4', '5', '6'], 'ArrowDown');
        await expectHidden(page, 3, 'matrix([1],[2],[3])+matrix([4],[5],[6])', 'both vectors filled');
        const sent = await check(page, 3);
        expect(sent).toBe('matrix([1],[2],[3])+matrix([4],[5],[6])');
        expect(Number((await storedSlot(STUDENT, 3, sent)).fraction)).toBe(1);
    });

    test('#129: the column vector of slot 1 is recognised, transposed both ways, grown and shrunk', async() => {
        // After the Check the page was reloaded: the stored vector is in the editor again.
        expect(await structuresOf(page, 1)).toEqual([[3, 1]]);
        // The cursor into its middle cell.
        await focusEnd(page, 1);
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowUp');
        await openChooser(page, 1, 'vector');
        await expect(page.locator('.sme-vector-dimension[data-dimension="3"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.sme-vector-orientation[data-orientation="column"]')).toHaveAttribute('aria-pressed', 'true');
        // Unchanged confirmation: nothing happens, no second vector, no write.
        await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
        expect(await structuresOf(page, 1)).toEqual([[3, 1]]);
        await expectHidden(page, 1, 'matrix([1],[2],[3])', 'unchanged confirmation');

        let dialogs = 0;
        page.on('dialog', (d) => {
            dialogs++;
            d.accept();
        });
        await openChooser(page, 1, 'vector');
        await page.locator('.sme-vector-orientation[data-orientation="row"]').click();
        await expectHidden(page, 1, 'matrix([1],[2],[3])', 'orientation previewed only');
        await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
        expect(await structuresOf(page, 1)).toEqual([[1, 3]]);
        await expectHidden(page, 1, 'matrix([1,2,3])', 'transposed to a row');
        await openChooser(page, 1, 'vector');
        await page.locator('.sme-vector-orientation[data-orientation="column"]').click();
        await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
        await expectHidden(page, 1, 'matrix([1],[2],[3])', 'transposed back');
        expect(dialogs).toBe(0);

        // 3 -> 5: two empty components at the end; the answer is unfinished until they are filled.
        await openChooser(page, 1, 'vector');
        await page.locator('.sme-vector-dimension[data-dimension="5"]').click();
        expect(await structuresOf(page, 1)).toEqual([[5, 1]]);
        await expectHeld(page, 1, 'grown, two empty cells');
        await focusEnd(page, 1);
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowUp');
        await page.keyboard.type('4');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.type('5');
        await expectHidden(page, 1, 'matrix([1],[2],[3],[4],[5])', 'new cells filled');
        expect(dialogs).toBe(0);

        // 5 -> 2: filled cells would go - cancel keeps everything, confirm removes only the end.
        page.removeAllListeners('dialog');
        page.once('dialog', (d) => d.dismiss());
        await openChooser(page, 1, 'vector');
        await page.locator('.sme-vector-dimension[data-dimension="2"]').click();
        await expectHidden(page, 1, 'matrix([1],[2],[3],[4],[5])', 'shrink cancelled');
        page.once('dialog', (d) => {
            expect(d.message()).toMatch(/3/);
            d.accept();
        });
        await openChooser(page, 1, 'vector');
        await page.locator('.sme-vector-dimension[data-dimension="2"]').click();
        await expectHidden(page, 1, 'matrix([1],[2])', 'shrunk to 2');
        // Back to 3 and filled: the answer STACK graded before (its Check stays as it was - STACK
        // does not check an unchanged answer twice).
        await openChooser(page, 1, 'vector');
        await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
        await focusEnd(page, 1);
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.type('3');
        await expectHidden(page, 1, 'matrix([1],[2],[3])', 'back to the graded answer');
    });

    test('#129: a vector with a negative number, a fraction and an index, selected as a whole', async() => {
        await focusEnd(page, 2);
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Backspace');
        await openChooser(page, 2, 'vector');
        await page.locator('.sme-vector-orientation[data-orientation="column"]').click();
        await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
        // A fraction or an index takes the arrow keys into itself, so each cell is clicked.
        const cells = page.locator(`${que(2)} .mq-matrix-cell`);
        for (const [i, text] of [[0, '-1'], [1, '1/2'], [2, 'x_1']]) {
            await cells.nth(i).click();
            await page.keyboard.press('End');
            await page.keyboard.type(text);
        }
        const column = compact(await page.locator(field(2)).inputValue());
        expect(column).toMatch(/^matrix\(\[-1\],\[.*1.*2.*\],\[x_1\]\)$/);
        // The whole object selected: after it, Shift+Left.
        await focusEnd(page, 2);
        await page.keyboard.press('Shift+ArrowLeft');
        await openChooser(page, 2, 'vector');
        await expect(page.locator('.sme-vector-orientation[data-orientation="column"]')).toHaveAttribute('aria-pressed', 'true');
        await page.locator('.sme-vector-orientation[data-orientation="row"]').click();
        await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
        const row = compact(await page.locator(field(2)).inputValue());
        expect(row).toBe(column.replace(/^matrix\(\[(.*)\],\[(.*)\],\[(.*)\]\)$/, 'matrix([$1,$2,$3])'));
        await focusEnd(page, 2);
        await page.keyboard.press('Shift+ArrowLeft');
        await openChooser(page, 2, 'vector');
        await page.locator('.sme-vector-orientation[data-orientation="column"]').click();
        await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
        await expectHidden(page, 2, column, 'twice transposed: the original');
        runs.complex = {column, row};
    });

    test('#129: only the target of two vectors changes', async() => {
        // Slot 3 holds two column vectors after its Check; the cursor into the first one.
        expect(await structuresOf(page, 3)).toEqual([[3, 1], [3, 1]]);
        await page.locator(`${que(3)} .mq-editable-field`).first().click();
        await page.keyboard.press('Home');
        await page.keyboard.press('ArrowRight');
        await openChooser(page, 3, 'vector');
        await page.locator('.sme-vector-orientation[data-orientation="row"]').click();
        await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
        await expectHidden(page, 3, 'matrix([1,2,3])+matrix([4],[5],[6])', 'first vector transposed');
    });

    test('#129: a 2 x 3 matrix -> 3 x 4 -> 2 x 2, with the loss asked; checked and graded', async() => {
        await focusEnd(page, 4);
        await openChooser(page, 4, 'matrix');
        const grid = page.locator('.sme-matrix-grid');
        await page.locator('.sme-matrix-grid-cell[data-row="1"][data-column="1"]').focus();
        await grid.press('ArrowDown');
        await grid.press('ArrowRight');
        await grid.press('ArrowRight');
        await expect(page.locator('.sme-structured-popup-label')).toHaveText(/2\D+3/);
        await grid.press('Enter');
        expect(await structuresOf(page, 4)).toEqual([[2, 3]]);
        await typeCells(page, ['1', '2', '3'], 'ArrowRight');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowLeft');
        await typeCells(page, ['4', '5', '6'], 'ArrowRight');
        await expectHidden(page, 4, 'matrix([1,2,3],[4,5,6])', 'six entries');
        // The chooser on the matrix shows its size.
        await openChooser(page, 4, 'matrix');
        await expect(page.locator('.sme-structured-popup-label')).toHaveText(/2\D+3/);
        await page.locator('.sme-matrix-grid-cell[data-row="3"][data-column="4"]').click();
        expect(await structuresOf(page, 4)).toEqual([[3, 4]]);
        await expectHeld(page, 4, 'grown: empty cells');
        expect(await latexOf(page, 4)).toMatch(/^\\begin\{bmatrix\}1&2&3&\\\\4&5&6&\\\\&&&\\end\{bmatrix\}$/);
        // D03: the six new cells filled with 7..12 before the matrix is cut down (cells in row
        // order: the 4th of row 1, the 4th of row 2, then row 3).
        const cells = page.locator(`${que(4)} .mq-matrix-cell`);
        for (const [index, text] of [[3, '7'], [7, '8'], [8, '9'], [9, '10'], [10, '11'], [11, '12']]) {
            await cells.nth(index).click();
            await page.keyboard.press('End');
            await page.keyboard.type(text);
        }
        const full = 'matrix([1,2,3,7],[4,5,6,8],[9,10,11,12])';
        await expectHidden(page, 4, full, 'all twelve cells filled');
        expect(await latexOf(page, 4)).toBe('\\begin{bmatrix}1&2&3&7\\\\4&5&6&8\\\\9&10&11&12\\end{bmatrix}');
        // 2 x 2: eight filled cells would go (3, 7, 6, 8 and the whole third row) - asked with
        // that number; cancelled, the whole 3 x 4 stays.
        let asked = null;
        page.once('dialog', (d) => {
            asked = d.message();
            d.dismiss();
        });
        await openChooser(page, 4, 'matrix');
        await page.locator('.sme-matrix-grid-cell[data-row="2"][data-column="2"]').click();
        expect(asked).toMatch(/\b8\b/);
        expect(await structuresOf(page, 4)).toEqual([[3, 4]]);
        await expectHidden(page, 4, full, 'shrink cancelled: all twelve stay');
        page.once('dialog', (d) => d.accept());
        await openChooser(page, 4, 'matrix');
        await page.locator('.sme-matrix-grid-cell[data-row="2"][data-column="2"]').click();
        expect(await structuresOf(page, 4)).toEqual([[2, 2]]);
        await expectHidden(page, 4, 'matrix([1,2],[4,5])', 'the top left 2 x 2');
        const sent = await check(page, 4);
        expect(sent).toBe('matrix([1,2],[4,5])');
        expect(Number((await storedSlot(STUDENT, 4, sent)).fraction)).toBe(1);
    });

    test('#129 D03: a matrix with a negative number, a fraction and an index inside a formula, resized in place', async() => {
        // Slot 4 holds the graded 2 x 2 matrix; this test builds 2*M-y there instead (not graded:
        // what counts here is that the matrix changes inside its formula and nothing around it).
        await focusEnd(page, 4);
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Backspace');
        await page.keyboard.type('2*');
        await openChooser(page, 4, 'matrix');
        const grid = page.locator('.sme-matrix-grid');
        await page.locator('.sme-matrix-grid-cell[data-row="1"][data-column="1"]').focus();
        await grid.press('ArrowDown');
        await grid.press('ArrowRight');
        await grid.press('Enter');
        const cells = page.locator(`${que(4)} .mq-matrix-cell`);
        for (const [index, text] of [[0, '-1'], [1, '1/2'], [2, 'x_1'], [3, '3']]) {
            await cells.nth(index).click();
            await page.keyboard.press('End');
            await page.keyboard.type(text);
        }
        await focusEnd(page, 4);
        await page.keyboard.type('-y');
        const two = compact(await page.locator(field(4)).inputValue());
        expect(two).toMatch(/^2\*matrix\(\[-1,.*1.*2.*\],\[x_1,3\]\)-y$/);
        const half = two.match(/^2\*matrix\(\[-1,(.*)\],\[x_1,3\]\)-y$/)[1];
        // The cursor into the index cell; the chooser shows 2 x 2; 2 x 3 adds an empty column.
        await cells.nth(2).click();
        await openChooser(page, 4, 'matrix');
        await expect(page.locator('.sme-structured-popup-label')).toHaveText(/2\D+2/);
        await page.locator('.sme-matrix-grid-cell[data-row="2"][data-column="3"]').click();
        expect(await structuresOf(page, 4)).toEqual([[2, 3]]);
        await expectHeld(page, 4, 'grown inside the formula: two empty cells');
        await cells.nth(2).click();
        await page.keyboard.press('End');
        await page.keyboard.type('7');
        await cells.nth(5).click();
        await page.keyboard.press('End');
        await page.keyboard.type('8');
        await expectHidden(page, 4, `2*matrix([-1,${half},7],[x_1,3,8])-y`, 'new column filled, surroundings kept');
        // Back to 2 x 2: two filled cells go, asked; the fraction, the index and the formula stay.
        page.once('dialog', (d) => {
            expect(d.message()).toMatch(/\b2\b/);
            d.accept();
        });
        await openChooser(page, 4, 'matrix');
        await page.locator('.sme-matrix-grid-cell[data-row="2"][data-column="2"]').click();
        await expectHidden(page, 4, `2*matrix([-1,${half}],[x_1,3])-y`, 'shrunk inside the formula');
        expect(await latexOf(page, 4)).toBe('2\\cdot\\begin{bmatrix}-1&\\frac{1}{2}\\\\x_{1}&3\\end{bmatrix}-y');
        runs.formulaMatrix = {two, half};
    });

    test('#129 D02: editing a vector with the keyboard only - focus and ARIA of the chooser on its target', async() => {
        // Slot 1 holds the column vector (1,2,3). The cursor into it by keyboard, the toolbar
        // button by keyboard, the chooser operated by Tab and Enter only.
        await focusEnd(page, 1);
        await page.keyboard.press('ArrowLeft');
        await page.keyboard.press('ArrowUp');
        const button = page.locator(`${que(1)} .sme-tb-btn[data-command="vector"]`);
        await button.focus();
        await page.keyboard.press('Enter');
        const popup = page.locator('.sme-vector-popup');
        await popup.waitFor();
        await expect(popup).toHaveAttribute('role', 'dialog');
        await expect(button).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('.sme-vector-dimension[data-dimension="3"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.sme-vector-orientation[data-orientation="column"]')).toHaveAttribute('aria-pressed', 'true');
        expect(await page.evaluate(() => !!document.activeElement.closest('.sme-vector-popup')),
            'the focus is in the chooser').toBe(true);
        const focusedIs = (sel) => page.evaluate((s) => document.activeElement.matches(s), sel);
        for (let i = 0; i < 25 && !(await focusedIs('.sme-vector-orientation[data-orientation="row"]')); i++) {
            await page.keyboard.press('Tab');
        }
        expect(await focusedIs('.sme-vector-orientation[data-orientation="row"]')).toBe(true);
        await page.keyboard.press('Enter');
        await expect(page.locator('.sme-vector-orientation[data-orientation="row"]')).toHaveAttribute('aria-pressed', 'true');
        await expectHidden(page, 1, 'matrix([1],[2],[3])', 'orientation by keyboard: a preview');
        for (let i = 0; i < 25 && !(await focusedIs('.sme-vector-dimension[data-dimension="3"]')); i++) {
            await page.keyboard.press('Shift+Tab');
        }
        await page.keyboard.press('Enter');
        await expect(popup).toHaveCount(0);
        await expect(button).toHaveAttribute('aria-expanded', 'false');
        await expectHidden(page, 1, 'matrix([1,2,3])', 'transposed by keyboard');
        // The focus is back in the editor, in the transposed vector.
        expect(await page.evaluate((sel) => !!document.activeElement.closest(sel), `${que(1)} .mq-editable-field`),
            'the focus is back in the editor').toBe(true);
        await page.keyboard.type('0');
        expect(compact(await page.locator(field(1)).inputValue())).toMatch(/^matrix\(\[/);
        await page.keyboard.press('Backspace');
        await expectHidden(page, 1, 'matrix([1,2,3])', 'the typed key went into the vector');
        // And back to the column the graded answer had.
        await openChooser(page, 1, 'vector');
        await page.locator('.sme-vector-orientation[data-orientation="column"]').click();
        await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
        await expectHidden(page, 1, 'matrix([1],[2],[3])', 'transposed back');
    });

    test('#129 AK06: vectors as lists carry no orientation; checked, graded, reloaded', async() => {
        const previous = pluginSetting('vectorformat', 'list');
        try {
            await page.reload();
            await editorsReady(page, 5);
            await focusEnd(page, 5);
            await openChooser(page, 5, 'vector');
            await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
            await typeCells(page, ['1', '2', '3'], 'ArrowDown');
            await expectHidden(page, 5, '[1,2,3]', 'column vector as a list');
            await openChooser(page, 5, 'vector');
            await page.locator('.sme-vector-orientation[data-orientation="row"]').click();
            await page.locator('.sme-vector-dimension[data-dimension="3"]').click();
            // The list is the same for both orientations: the editor shows the row, STACK gets [1,2,3].
            expect(await structuresOf(page, 5)).toEqual([[1, 3]]);
            await expectHidden(page, 5, '[1,2,3]', 'row vector as a list');
            const sent = await check(page, 5);
            expect(sent).toBe('[1,2,3]');
            expect(Number((await storedSlot(STUDENT, 5, sent)).fraction)).toBe(1);
            // After the reload, the stored list: the editor's documented reading of a list.
            runs.listReload = await latexOf(page, 5);
            await expectHidden(page, 5, '[1,2,3]', 'after the reload');
        } finally {
            pluginSetting('vectorformat', previous || 'matrix');
        }
    });

    test('#130: a 3 x 3 matrix line, Enter copies it whole; only the copy changes; checked, reloaded', async() => {
        await page.reload();
        await editorsReady(page, 6);
        const rows = page.locator(`${que(6)} .sme-equiv-row`);
        await rows.first().locator('.mq-editable-field').click();
        await openChooser(page, 6, 'matrix');
        await page.locator('.sme-matrix-grid-cell[data-row="3"][data-column="3"]').click();
        expect(await structuresOf(page, 6)).toEqual([[3, 3]]);
        for (let r = 0; r < 3; r++) {
            if (r > 0) {
                await page.keyboard.press('ArrowDown');
                await page.keyboard.press('ArrowLeft');
                await page.keyboard.press('ArrowLeft');
            }
            await typeCells(page, [String(3 * r + 1), String(3 * r + 2), String(3 * r + 3)], 'ArrowRight');
        }
        const m33 = 'matrix([1,2,3],[4,5,6],[7,8,9])';
        await expectHidden(page, 6, m33, 'the 3 x 3 matrix');
        // Enter: a copy of the line, every cell, right below it.
        await page.keyboard.press('Enter');
        await expect(rows).toHaveCount(2);
        await expectHidden(page, 6, `${m33}\n${m33}`.replace(/\n/g, ''), 'Enter copied the line');
        expect(await page.locator(field(6)).inputValue()).toBe(`${m33}\n${m33}`);
        // Only the copy changes: its last cell becomes 0.
        await rows.nth(1).locator('.mq-matrix-cell').last().click();
        await page.keyboard.press('End');
        await page.keyboard.press('Backspace');
        await page.keyboard.type('0');
        const two = `${m33}\nmatrix([1,2,3],[4,5,6],[7,8,0])`;
        await expect.poll(() => page.locator(field(6)).inputValue(), {timeout: 5000}).toBe(two);
        expect(await latexOf(page, 6, 0)).toMatch(/9\\end\{bmatrix\}$/);
        const sent = await check(page, 6);
        expect(sent).toBe(compact(two));
        const s = await storedSlot(STUDENT, 6, compact(two));
        expect(Number(s.fraction)).toBe(1);
        // Reloaded: two rows, the copy not merged into the source.
        await expect(rows).toHaveCount(2);
        runs.copy = {sent, stored: s};
    });

    test('#130: the row "+" copies the row as a new list line; the "Add line" button the active row', async() => {
        const rows = page.locator(`${que(6)} .sme-equiv-row`);
        await expect(rows).toHaveCount(2);
        const lines = async() => (await page.locator(field(6)).inputValue()).split('\n');
        const before = await lines();
        await rows.first().locator('.mq-editable-field').click();
        await rows.first().locator('.sme-equiv-subadd').click();
        await expect(rows).toHaveCount(3);
        await expect.poll(lines, {timeout: 5000}).toEqual([before[0], before[0], before[1]]);
        await expect(page.locator(`${que(6)} .sme-equiv-system-brace`)).toHaveCount(0);
        // Emptying the copy gives an empty line; Backspace in it removes it (#41).
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Backspace');
        await expect.poll(lines, {timeout: 5000}).toEqual([before[0], '', before[1]]);
        await page.keyboard.press('Backspace');
        await expect(rows).toHaveCount(2);
        await expect.poll(lines, {timeout: 5000}).toEqual(before);
        // The "Add line" button copies the active row (here the second one) to the end.
        await rows.nth(1).locator('.mq-editable-field').click();
        await page.locator(`${que(6)}`).getByRole('button', {name: 'Add line', exact: true}).click();
        await expect(rows).toHaveCount(3);
        await expect.poll(lines, {timeout: 5000}).toEqual([before[0], before[1], before[1]]);
    });

    test('#130 AK01: Enter, "Add line" and the row "+" from a cell other than the first - the same cell of the copy has the focus',
        async() => {
            const rows = page.locator(`${que(6)} .sme-equiv-row`);
            await expect(rows).toHaveCount(3);
            const lines = async() => (await page.locator(field(6)).inputValue()).split('\n');
            const before = await lines();
            // Which row of the editor and which matrix cell of it has the cursor (read only).
            const cursorAt = () => page.evaluate((sel) => {
                const row = document.activeElement && document.activeElement.closest('.sme-equiv-row');
                if (!row) {
                    return null;
                }
                const mq = window.MathQuill.getInterface(2)(row.querySelector('.mq-editable-field'));
                const block = mq.__controller.cursor.parent;
                const cells = block.parent && block.parent.cells;
                let cell = null;
                (cells || []).forEach((r, i) => {
                    if (r.indexOf(block) >= 0) {
                        cell = [i, r.indexOf(block)];
                    }
                });
                return {row: Array.from(row.parentNode.querySelectorAll('.sme-equiv-row')).indexOf(row), cell};
            }, field(6));
            const cellOf = (row, index) => rows.nth(row).locator('.mq-matrix-cell').nth(index);
            // Enter in the cell holding 6 (row 2, column 3) of the first line.
            await cellOf(0, 5).click();
            await page.keyboard.press('End');
            await page.keyboard.press('Enter');
            await expect(rows).toHaveCount(4);
            expect(await cursorAt()).toEqual({row: 1, cell: [1, 2]});
            await page.keyboard.type('1');
            await expect.poll(lines, {timeout: 5000})
                .toEqual([before[0], before[0].replace('[4,5,6]', '[4,5,61]'), before[1], before[2]]);
            // "Add line" from the cell holding 7 (row 3, column 1) of the first line: the copy at the
            // end, the cursor in its row 3, column 1.
            await cellOf(0, 6).click();
            await page.keyboard.press('End');
            await page.locator(`${que(6)}`).getByRole('button', {name: 'Add line', exact: true}).click();
            await expect(rows).toHaveCount(5);
            expect(await cursorAt()).toEqual({row: 4, cell: [2, 0]});
            // The row "+" from the cell holding 2 (row 1, column 2) of the first line: right below it.
            await cellOf(0, 1).click();
            await page.keyboard.press('End');
            await rows.first().locator('.sme-equiv-subadd').click();
            await expect(rows).toHaveCount(6);
            expect(await cursorAt()).toEqual({row: 1, cell: [0, 1]});
            await page.keyboard.type('0');
            await expect.poll(lines, {timeout: 5000}).toContain(before[0].replace('[1,2,3]', '[1,20,3]'));
        });
});

test.describe('#128: touch on a 380 px screen', () => {
    test('a tap on the pad chooses the tapped size; a touch drag picks the orientation', async({browser, browserName}) => {
        requireFixture(test, Number(process.env.SME_STRUCT_CMID || 0), 'the structures quiz (SME_STRUCT_CMID)');
        const mobile = browserName === 'chromium' ? {isMobile: true} : {};
        const page = await openPage(browser, Object.assign({viewport: {width: 380, height: 800}, hasTouch: true}, mobile));
        try {
            await loginAs(page, TOUCH_STUDENT, env('SME_USER_PASS'));
            await freshAttempt(page, TOUCH_STUDENT);
            await page.locator(`${que(1)} .mq-editable-field`).first().tap();
            await page.locator(`${que(1)} .sme-tb-btn[data-command="vector"]`).tap();
            const popup = page.locator('.sme-vector-popup');
            await popup.waitFor();
            const box = await popup.boundingBox();
            expect(box.x).toBeGreaterThanOrEqual(0);
            expect(box.x + box.width).toBeLessThanOrEqual(380);
            // A tap on the third cell: a 3-dimensional vector, not one cell for "no distance".
            await page.locator('.sme-vector-pad-cell[data-index="3"]').tap();
            await expect(popup).toHaveCount(0);
            expect(await structuresOf(page, 1)).toEqual([[3, 1]]);
            await typeCells(page, ['1', '2', '3'], 'ArrowDown');
            await expectHidden(page, 1, 'matrix([1],[2],[3])', 'tapped and typed');

            // #129 D02 by touch: a tap into a cell of that vector, a tap on the vector button - the
            // chooser shows 3 and column; taps on row and 3 transpose it, a tap on 5 grows it.
            await page.locator(`${que(1)} .mq-matrix-cell`).nth(1).tap();
            await page.locator(`${que(1)} .sme-tb-btn[data-command="vector"]`).tap();
            await popup.waitFor();
            await expect(page.locator('.sme-vector-dimension[data-dimension="3"]')).toHaveAttribute('aria-pressed', 'true');
            await expect(page.locator('.sme-vector-orientation[data-orientation="column"]')).toHaveAttribute('aria-pressed', 'true');
            await page.locator('.sme-vector-orientation[data-orientation="row"]').tap();
            await expectHidden(page, 1, 'matrix([1],[2],[3])', 'touch: orientation previewed only');
            await page.locator('.sme-vector-dimension[data-dimension="3"]').tap();
            await expect(popup).toHaveCount(0);
            await expectHidden(page, 1, 'matrix([1,2,3])', 'touch: transposed');
            await page.locator(`${que(1)} .mq-matrix-cell`).nth(0).tap();
            await page.locator(`${que(1)} .sme-tb-btn[data-command="vector"]`).tap();
            await popup.waitFor();
            await expect(page.locator('.sme-vector-orientation[data-orientation="row"]')).toHaveAttribute('aria-pressed', 'true');
            await page.locator('.sme-vector-dimension[data-dimension="5"]').tap();
            expect(await structuresOf(page, 1)).toEqual([[1, 5]]);
            await expectHeld(page, 1, 'touch: grown, two empty components');
            expect(await latexOf(page, 1)).toMatch(/^\\begin\{pmatrix\}1&2&3&&\\end\{pmatrix\}$/);

            if (browserName === 'chromium') {
                // A horizontal touch drag on the pad of slot 2: a row vector of the dragged length.
                await page.locator(`${que(2)} .mq-editable-field`).first().tap();
                await page.locator(`${que(2)} .sme-tb-btn[data-command="vector"]`).tap();
                await popup.waitFor();
                const first = await page.locator('.sme-vector-pad-cell[data-index="1"]').boundingBox();
                const fourth = await page.locator('.sme-vector-pad-cell[data-index="4"]').boundingBox();
                // One cell and its gap, measured along the column the pad shows before the drag.
                const step = (fourth.y - first.y) / 3;
                const cdp = await page.context().newCDPSession(page);
                const x = first.x + first.width / 2;
                const y = first.y + first.height / 2;
                await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
                // Three cells to the right (plus a little): four components.
                for (let i = 1; i <= 6; i++) {
                    await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: x + i * step / 2 + 2, y}]});
                }
                await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
                await expect(popup).toHaveCount(0);
                expect(await structuresOf(page, 2)).toEqual([[1, 4]]);
            }
            // The width the editor needs. STACK quotes an unfinished vector in its feedback on one line
            // that cannot wrap, wider than this screen, about a second later.
            await page.addStyleTag({content: '.stackinputfeedback { display: none !important; }'});
            const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
            expect(scroll).toBeLessThanOrEqual(400);
        } finally {
            await closePage(page);
        }
    });

    test('#130 D02: copying lines by touch (textarea): the row "+" and "Add line"', async({browser, browserName}) => {
        // A page of its own: in Chromium's touch emulation a tap within a moment of the CDP drag
        // of the test above is not turned into a tap at all (no mouse events, no click).
        requireFixture(test, Number(process.env.SME_STRUCT_CMID || 0), 'the structures quiz (SME_STRUCT_CMID)');
        const mobile = browserName === 'chromium' ? {isMobile: true} : {};
        const page = await openPage(browser, Object.assign({viewport: {width: 380, height: 800}, hasTouch: true}, mobile));
        try {
            await loginAs(page, TOUCH_STUDENT, env('SME_USER_PASS'));
            await freshAttempt(page, TOUCH_STUDENT);
            // Slot 6: a tap on the row "+" copies the line as a new list
            // line right below; a tap on "Add line" copies the active line to the end.
            const rows = page.locator(`${que(6)} .sme-equiv-row`);
            const lines = async() => (await page.locator(field(6)).inputValue()).split('\n');
            await rows.first().locator('.mq-editable-field').tap();
            await expect.poll(() => page.evaluate((sel) => !!(document.activeElement
                && document.activeElement.closest(sel)), `${que(6)} .sme-equiv-row`), {timeout: 5000}).toBe(true);
            await page.keyboard.type('x=1');
            await expect.poll(lines, {timeout: 5000}).toEqual(['x=1']);
            await rows.first().locator('.sme-equiv-subadd').tap();
            await expect(rows).toHaveCount(2);
            await expect.poll(lines, {timeout: 5000}).toEqual(['x=1', 'x=1']);
            await expect(page.locator(`${que(6)} .sme-equiv-system-brace`)).toHaveCount(0);
            await page.keyboard.press('Control+a');
            await page.keyboard.type('y=2');
            await expect.poll(lines, {timeout: 5000}).toEqual(['x=1', 'y=2']);
            await page.locator(`${que(6)}`).getByRole('button', {name: 'Add line', exact: true}).tap();
            await expect(rows).toHaveCount(3);
            await expect.poll(lines, {timeout: 5000}).toEqual(['x=1', 'y=2', 'y=2']);
            const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
            expect(scroll).toBeLessThanOrEqual(400);
        } finally {
            await closePage(page);
        }
    });
});

test.describe('#128/#129/#130: the editor off (mode 0) - STACK grades the same answers alike', () => {
    test('typed into STACK\'s own inputs: the same posts, the same grades', async({browser}) => {
        requireFixture(test, Number(process.env.SME_STRUCT_CMID || 0), 'the structures quiz (SME_STRUCT_CMID)');
        const previous = execFileSync('php', [path.join(__dirname, 'editor-switch.php'), '0']).toString().trim();
        const page = await openPage(browser);
        try {
            await loginAs(page, OFF_STUDENT, env('SME_USER_PASS'));
            await freshAttempt(page, OFF_STUDENT, false);
            await expect(page.locator('.sme-mq-container, .sme-equiv-wrap')).toHaveCount(0);
            const answers = {
                1: 'matrix([1],[2],[3])',
                2: 'matrix([1,2,3])',
                3: 'matrix([1],[2],[3])+matrix([4],[5],[6])',
                4: 'matrix([1,2],[4,5])',
                6: 'matrix([1,2,3],[4,5,6],[7,8,9])\nmatrix([1,2,3],[4,5,6],[7,8,0])',
            };
            for (const [slot, value] of Object.entries(answers)) {
                await page.locator(field(slot)).fill(value);
                const sent = await check(page, Number(slot), false);
                expect(sent).toBe(compact(value));
                expect((await storedSlot(OFF_STUDENT, Number(slot), compact(value))).fraction).toBe(1);
            }
        } finally {
            execFileSync('php', [path.join(__dirname, 'editor-switch.php'), previous]);
            await closePage(page);
        }
    });
});

test.describe('#130: Enter in the textarea of an unfinished matrix', () => {
    test('the copy is unfinished as well, nothing is filled in or sent', async({browser}) => {
        requireFixture(test, Number(process.env.SME_STRUCT_CMID || 0), 'the structures quiz (SME_STRUCT_CMID)');
        const page = await openPage(browser);
        try {
            await loginAs(page, COPY_STUDENT, env('SME_USER_PASS'));
            await freshAttempt(page, COPY_STUDENT);
            const rows = page.locator(`${que(6)} .sme-equiv-row`);
            await rows.first().locator('.mq-editable-field').click();
            await openChooser(page, 6, 'matrix');
            const grid = page.locator('.sme-matrix-grid');
            await page.locator('.sme-matrix-grid-cell[data-row="1"][data-column="1"]').focus();
            await grid.press('ArrowDown');
            await grid.press('ArrowRight');
            await grid.press('Enter');
            await page.keyboard.type('1');
            await page.keyboard.press('Enter');
            await expect(rows).toHaveCount(2);
            const first = await latexOf(page, 6, 0);
            expect(await latexOf(page, 6, 1)).toBe(first);
            // Two unfinished lines: no Maxima matrix value, no zeros, each line held as the editor's
            // LaTeX (#137; STACK refuses it as invalid); the local message is shown. Polled: the
            // editor writes after its debounce (re-audit 2026121800: this check read the value
            // before or after that write, by timing).
            await expect.poll(() => page.locator(field(6)).inputValue(), {timeout: 5000}).toBe(first + '\n' + first);
            const value = await page.locator(field(6)).inputValue();
            expect(value).not.toMatch(/(^|[^a-z\\])matrix\(/);
            expect(value).not.toMatch(/\b0\b/);
            await expect(page.locator(`${que(6)} .sme-local-validation`)).toBeVisible();
        } finally {
            await closePage(page);
        }
    });
});
