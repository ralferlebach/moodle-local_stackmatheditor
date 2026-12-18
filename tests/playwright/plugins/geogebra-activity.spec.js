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
 * R5 (#102): a real mod_geogebra activity, with the editor switched on and switched off.
 *
 * The editor does not load on a mod_geogebra page (context_resolver), and it writes nothing
 * there. This run proves it on a site with mod_geogebra 3.7.6: the same journey with the editor on
 * (activation mode 1) and off (mode 0), each with a student of its own - the applet loads, the
 * student works in it (the applet's own API sets the graded number and a point, as the student's
 * construction would), saves without submitting, comes back to the saved state, submits, and
 * mod_geogebra stores the attempt and the grade. Both runs must store the same.
 *
 * Needs SME_PLUGINS=1, mod_geogebra on the site and plugins/seed-plugins.php run after seed.php
 * (SME_GGB_ACTIVITY_CMID). GeoGebra's own scripts come from geogebra.org.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const path = require('path');
const {env, loginAs, open, openPage, closePage, closeLeftovers, requireFixture} = require('../helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

/**
 * What mod_geogebra stored.
 *
 * @param {string} username User.
 * @param {string} [cmidKey] Environment key of the activity.
 * @returns {Object} ggb-state.php output.
 */
function stored(username, cmidKey = 'SME_GGB_ACTIVITY_CMID') {
    return JSON.parse(execFileSync('php', [path.join(__dirname, 'ggb-state.php'), username,
        env(cmidKey)]).toString());
}

/**
 * Switch the editor for the whole site (0 off, 1 on), as editor-switch.php does.
 *
 * @param {number} mode Activation mode.
 */
function editorMode(mode) {
    execFileSync('php', [path.join(__dirname, '..', 'editor-switch.php'), String(mode)]);
}

/**
 * Open the activity and wait for the applet.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} [cmidKey] Environment key of the activity.
 * @returns {Promise<void>}
 */
async function openActivity(page, cmidKey = 'SME_GGB_ACTIVITY_CMID') {
    await open(page, `/mod/geogebra/view.php?id=${env(cmidKey)}`);
    await page.waitForFunction(() => window.ggbApplet && typeof window.ggbApplet.getValue === 'function'
        && typeof window.ggbApplet.exists === 'function', null, {timeout: 90000});
    // mod_geogebra binds Save and Submit once its own adapter has the applet (init_ggb() retries
    // every second until document.ggbApplet exists).
    await page.waitForFunction(() => window.adapter && document.ggbApplet
        && window.adapter.applet === document.ggbApplet, null, {timeout: 60000});
}

/**
 * Press Save or Submit and wait until mod_geogebra has stored the attempt and shown the page again.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} button Button id.
 * @returns {Promise<void>}
 */
async function store(page, button) {
    const posted = page.waitForResponse((r) => /mod\/geogebra\/attempt\.php/.test(r.url())
        && r.request().method() === 'POST', {timeout: 90000});
    await page.locator(`#${button}`).click();
    await posted;
    await page.waitForURL(/mod\/geogebra\/view\.php/, {timeout: 90000});
    await page.waitForLoadState('domcontentloaded');
}

/**
 * Did anything of the editor reach the page?
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<Object>} Traces of the editor.
 */
function editorTraces(page) {
    return page.evaluate(() => ({
        runtime: !!document.getElementById('sme-runtime'),
        mathquill: document.querySelectorAll('script[src*="thirdparty/mathquill/"]').length,
        modules: performance.getEntriesByType('resource')
            .filter((e) => /local_stackmatheditor/.test(e.name)).map((e) => e.name.split('/').pop()),
        state: document.body.getAttribute('data-sme-init'),
        fields: document.querySelectorAll('.mq-editable-field, .sme-toolbar').length,
    }));
}

/** The site's activation mode before this run, restored afterwards. */
let previousMode = null;

test.beforeAll(() => {
    requireFixture(test, Number(process.env.SME_GGB_ACTIVITY_CMID || 0), 'the mod_geogebra activity (SME_GGB_ACTIVITY_CMID)');
    previousMode = execFileSync('php', [path.join(__dirname, '..', 'editor-switch.php')]).toString().trim();
});

const RUNS = [
    ['editor on', 1, 'sme_student26', 'SME_GGB_ACTIVITY_CMID', 'its own .ggb file'],
    ['editor off', 0, 'sme_student27', 'SME_GGB_ACTIVITY_CMID', 'its own .ggb file'],
    ['editor on', 1, 'sme_ggb_material_on', 'SME_GGB_MATERIAL_CMID', 'an external material id'],
    ['editor off', 0, 'sme_ggb_material_off', 'SME_GGB_MATERIAL_CMID', 'an external material id'],
];
for (const [label, mode, username, cmidKey, source] of RUNS) {
    test(`${label}, ${source}: the activity saves, resumes, submits and grades as without the editor`, async({browser}) => {
        requireFixture(test, Number(process.env[cmidKey] || 0), `the mod_geogebra activity (${cmidKey})`);
        editorMode(mode);
        const page = await openPage(browser);
        // GeoGebra's own runtime comes from geogebra.org: every request there and its status is
        // recorded with the test (no offline stand-in; a blocked network fails the test, R5).
        const remote = [];
        page.on('requestfinished', async(request) => {
            if (/(^|\.)geogebra\.org$/.test(new URL(request.url()).hostname)) {
                const response = await request.response().catch(() => null);
                remote.push({url: request.url().split('?')[0], status: response ? response.status() : null});
            }
        });
        page.on('requestfailed', (request) => {
            if (/(^|\.)geogebra\.org$/.test(new URL(request.url()).hostname)) {
                remote.push({url: request.url().split('?')[0], status: 'failed: ' + (request.failure() || {}).errorText});
            }
        });
        try {
            await loginAs(page, username, env('SME_USER_PASS'));
            await openActivity(page, cmidKey);

            expect(await editorTraces(page)).toEqual({runtime: false, mathquill: 0, modules: [], state: null, fields: 0});

            // The construction is loaded (the file's number "grade", or the material's objects)
            // before the student works in it.
            await expect.poll(() => page.evaluate(() => {
                try {
                    return window.ggbApplet.getObjectNumber() > 0;
                } catch (e) {
                    return false;
                }
            }), {timeout: 60000, intervals: [500]}).toBe(true);
            // The student's work: the graded number and a point.
            // GeoGebra loads its scripting commands after the applet object exists: try until
            // the commands take effect.
            await expect.poll(() => page.evaluate(() => {
                try {
                    // The material of geogebra.org has no number "grade": it is created.
                    window.ggbApplet.evalCommand(window.ggbApplet.exists('grade') ? 'SetValue(grade, 0.75)' : 'grade=0.75');
                    window.ggbApplet.evalCommand('A=(1,2)');
                } catch (e) {
                    return false;
                }
                return window.ggbApplet.exists('A') && Math.abs(window.ggbApplet.getValue('grade') - 0.75) < 1e-9;
            }), {timeout: 60000, intervals: [500]}).toBe(true);

            // Save without submitting: one unfinished attempt with the applet's state.
            await store(page, 'geogebra_form_save');
            let state = stored(username, cmidKey);
            const unfinished = state.attempts.filter((a) => a.finished === 0);
            expect(unfinished).toHaveLength(1);
            expect(Number(unfinished[0].grade)).toBeCloseTo(0.75);
            expect(unfinished[0].hasstate).toBe(true);

            // Back on the page: the saved construction is there again.
            await openActivity(page, cmidKey);
            // The saved state is applied after the applet has loaded its construction (the external
            // material may already hold a point A of its own): wait for the saved number itself.
            await expect.poll(() => page.evaluate(() => window.ggbApplet.exists('A')), {timeout: 30000}).toBe(true);
            await expect.poll(() => page.evaluate(() => window.ggbApplet.getValue('grade')), {timeout: 30000})
                .toBeCloseTo(0.75);
            expect((await editorTraces(page)).fields).toBe(0);

            // Submit and finish: the attempt is finished and graded.
            await store(page, 'geogebra_form_submit');
            state = stored(username, cmidKey);
            const finished = state.attempts.filter((a) => a.finished === 1);
            expect(finished.length).toBeGreaterThanOrEqual(1);
            expect(Number(finished[finished.length - 1].grade)).toBeCloseTo(0.75);
            expect(state.attempts.filter((a) => a.finished === 0)).toHaveLength(0);
            // ... and Moodle's gradebook holds the grade mod_geogebra gave: the attempt's grade as
            // mod_geogebra stores it (0.75 here, although the grade item's maximum is 100 -
            // mod_geogebra's scale, editor on and off alike; docs/INTEROP.md).
            console.log(`GRADEBOOK ${label}, ${source}: ${JSON.stringify(state.gradebook)}`);
            expect(state.gradebook).not.toBeNull();
            expect(Number(state.gradebook)).toBeCloseTo(Number(finished[finished.length - 1].grade), 5);
            test.info().annotations.push({type: 'stored', description: JSON.stringify(state)});
            test.info().annotations.push({type: 'geogebra.org', description: JSON.stringify(remote.slice(0, 20))});
            console.log(`GEOGEBRA-ORG ${label}, ${source}: ${remote.length} requests, ` + JSON.stringify(remote.slice(0, 8)));
            expect(remote.some((r) => r.status === 200), 'GeoGebra\'s runtime was loaded from geogebra.org').toBe(true);
        } finally {
            await closePage(page);
        }
    });
}

test.afterAll(async() => {
    try {
        if (previousMode !== null && previousMode !== '') {
            editorMode(Number(previousMode));
        }
    } finally {
        await closeLeftovers();
    }
});
