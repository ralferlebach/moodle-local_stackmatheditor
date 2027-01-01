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
 * Two people save the same settings at the same time (#178 AK04).
 *
 * The writer that does not get the lock writes nothing (config_scope_integrity_test.php). Here a
 * second process really holds that lock while the page is saved in the browser: the author has to
 * read that nothing was saved, keep what was entered, and be able to save again.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {spawn} = require('child_process');
const {once} = require('events');
const {env, loginAs, moodleJsReady} = require('./helpers');

/**
 * Hold the lock of one scope in a process of its own.
 *
 * @param {string} cmid Course module id.
 * @param {string} qbeid Question bank entry id, '0' for the settings of the activity.
 * @returns {Promise<Function>} Releases the lock.
 */
async function hold(cmid, qbeid) {
    const holder = spawn('php', [__dirname + '/hold-lock.php', cmid, qbeid], {stdio: ['pipe', 'pipe', 'inherit']});
    const ended = once(holder, 'close');
    const [first] = await Promise.race([once(holder.stdout, 'data'), ended]);
    expect(String(first)).toContain('held');
    return async() => {
        holder.stdin.end();
        expect((await ended)[0]).toBe(0);
    };
}

for (const level of ['quiz', 'question']) {
    test(`#178 AK04 ${level}: a conflict while saving is reported, keeps the entries and stores nothing`, async({page}) => {
        const cmid = env('SME_SETTINGS_CMID');
        const qbeid = level === 'quiz' ? '0' : env('SME_SETTINGS_QBE1');
        const url = `/local/stackmatheditor/configure.php?cmid=${cmid}` + (level === 'quiz' ? '' : `&qbeid=${qbeid}`);
        const variables = page.locator('input[name="variablesfirst"]');
        const save = page.locator('input[name="submitbutton"]');
        const open = async() => {
            await page.goto(url);
            await moodleJsReady(page);
        };

        await loginAs(page, env('SME_ADMIN_USER', 'admin'), env('SME_ADMIN_PASS'));
        await open();
        const stored = await variables.inputValue();
        const entered = stored === 'lockx' ? 'locky' : 'lockx';
        // Collapsed sections keep their fields; the value is what the form submits.
        await variables.evaluate((field, value) => {
            field.value = value;
        }, entered);

        const release = await hold(cmid, qbeid);
        try {
            await save.click();
            const alert = page.locator('.alert-danger');
            await expect(alert).toHaveCount(1, {timeout: 30000});
            await expect(alert).toBeVisible();
            await expect(alert).toContainText('Not saved');
            await expect(page.locator('.alert-success')).toHaveCount(0);
            await expect(variables).toHaveValue(entered);

            // Nothing of it is stored: a second look at the page shows the old value.
            const second = await page.context().newPage();
            await second.goto(url);
            await expect(second.locator('input[name="variablesfirst"]')).toHaveValue(stored);
            await second.close();
        } finally {
            await release();
        }

        await moodleJsReady(page);
        await save.click();
        await expect(page.locator('.alert-success')).toContainText('Toolbar configuration saved.');
        await expect(variables).toHaveValue(entered);

        // Put back what was there.
        await moodleJsReady(page);
        await variables.evaluate((field, value) => {
            field.value = value;
        }, stored);
        await save.click();
        await expect(page.locator('.alert-success')).toBeVisible();
        await open();
        await expect(variables).toHaveValue(stored);
    });
}
