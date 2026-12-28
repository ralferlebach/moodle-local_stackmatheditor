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
 * #108: a STACK free-text answer in Moodle's text editor (TinyMCE) with SME formula objects, in a
 * real attempt. One component: the TinyMCE part is this plugin's AMD module
 * local_stackmatheditor/tiny_plugin, loaded through Moodle's editor_tiny/editor::setupForTarget();
 * no tiny_stackmatheditor exists on the site. Needs Moodle's TinyMCE enabled (as it is by default):
 * without it the suite is skipped (and freetext.spec.js covers the plain textarea).
 *
 * Fixture: the #107 question (free-text ans1, [[ascii]] with a lastexpr extractor into the hidden
 * algebraic input ans2, a PRT on ans2) next to an algebraic question with the ordinary SME field.
 *
 * - One editor document; the toolbar offers exactly what the Markdown answer holds (no menu bar,
 *   links, media, source view); "Formula" opens the SME formula editor in a dialog and inserts a
 *   formula object; double click opens an existing one; prose never does.
 * - STACK's textarea stays the answer: Check sends the Markdown, the extractor and the PRT grade
 *   it as if it had been typed; reload, question change and review keep it.
 * - Switch to plain text and back; an answer the editor cannot hold keeps the textarea.
 * - Pasted HTML is text: no script, image or link reaches the answer.
 * - Fallbacks: a student whose editor is plain text, a quiz that asks for plain text, SME off,
 *   TinyMCE switched off on the site, the TinyMCE component failing to load.
 * - Moodle's own TinyMCE elsewhere (the profile description) is untouched: no formula buttons,
 *   its menu bar, its plugins.
 * - Keyboard only, axe (WCAG 2.1 AA) on the editor and the dialog, a narrow touch screen.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const {env, loginAs, open, openPage, closePage, closeLeftovers, submitAllAndFinish, moodleJsReady,
    requireFixture, checkReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 300000});

const STUDENT = 'sme_tiny_student';
const PLAIN_STUDENT = 'sme_tiny_plain';
const EXPECTED = 'The gradient is 2 and **the** line is `y=2x+1`';

/**
 * A fresh attempt of the quiz.
 *
 * @param {import('@playwright/test').Page} page Student page.
 * @param {boolean} [settled=true] Wait for Moodle's pending JS (not where a TinyMCE setup is meant
 *     to fail: Moodle's setupForTarget() then leaves its pending marker behind).
 * @returns {Promise<string>} Attempt id.
 */
async function freshAttempt(page, settled = true) {
    const cmid = env('SME_FREETEXT_TINY_CMID');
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
    if (settled) {
        await moodleJsReady(page);
    }
    return new URL(page.url()).searchParams.get('attempt');
}

const answer = (page) => page.locator('textarea[data-stack-input-type="freetext"]');
const extracted = (page) => page.locator('input[name$=":1_ans2"]');
const tox = (page) => page.locator('.tox-tinymce');
const editArea = (page) => page.locator('iframe.tox-edit-area__iframe');
const body = (page) => page.frameLocator('iframe.tox-edit-area__iframe').locator('body');
const dialog = (page) => page.locator('.modal.show .sme-formula-dialog');
// TinyMCE keeps an off-screen copy of a selected object; that copy is not the document.
const formulas = (page) => body(page).locator('.sme-formula:not(.mce-offscreen-selection .sme-formula)');
const toolbarButton = (page, name) => page.locator(`.tox-toolbar__group button[aria-label="${name}"]`);

/**
 * Wait until the formatted editor is up.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function formattedReady(page) {
    await expect(tox(page)).toHaveCount(1, {timeout: 60000});
    await expect(page.locator('.sme-ft-fbar')).toBeVisible();
    await expect(answer(page)).toBeHidden();
}

/**
 * Check the first question; return the request's values of slot 1.
 *
 * @param {import('@playwright/test').Page} page Student page.
 * @returns {Promise<Object>} {ans1, ans2} as sent.
 */
async function checkQuestion(page) {
    const button = page.locator('.que [type="submit"][name$="-submit"]').first();
    await checkReady(page, button);
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()), {timeout: 60000});
    const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
    await button.click();
    const request = await requested;
    await navigated;
    await moodleJsReady(page);
    const sent = {};
    const raw = request.postData() || '';
    const boundary = (request.headers()['content-type'] || '').split('boundary=')[1];
    const pairs = [];
    if (boundary) {
        for (const part of raw.split('--' + boundary)) {
            const m = part.match(/name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/);
            if (m) {
                pairs.push([m[1], m[2]]);
            }
        }
    } else {
        pairs.push(...new URLSearchParams(raw));
    }
    for (const [name, value] of pairs) {
        if (/:1_ans1$/.test(name)) {
            sent.ans1 = value;
        } else if (/:1_ans2$/.test(name)) {
            sent.ans2 = value;
        }
    }
    return sent;
}

/**
 * Set the quiz-level free-text editor as an administrator.
 *
 * @param {import('@playwright/test').Browser} browser Browser.
 * @param {string} value '' (inherit), 'formatted' or 'text'.
 * @returns {Promise<void>}
 */
async function configureQuiz(browser, value) {
    const admin = await openPage(browser);
    await loginAs(admin, env('SME_ADMIN_USER'), env('SME_ADMIN_PASS'));
    await open(admin, `/local/stackmatheditor/configure.php?cmid=${env('SME_FREETEXT_TINY_CMID')}`);
    await admin.locator('#id_sme_freetexteditor').selectOption(value);
    await admin.getByRole('button', {name: 'Save configuration'}).click();
    await admin.waitForLoadState('domcontentloaded');
    await open(admin, `/local/stackmatheditor/configure.php?cmid=${env('SME_FREETEXT_TINY_CMID')}`);
    await expect(admin.locator('#id_sme_freetexteditor')).toHaveValue(value);
    await closePage(admin);
}

/**
 * Set the site-wide activation of the editor; return the previous mode.
 *
 * @param {import('@playwright/test').Browser} browser Browser.
 * @param {string|null} mode '0' (off) ... '3', or null to only read it.
 * @returns {Promise<string>} Previous mode.
 */
async function siteActivation(browser, mode) {
    const admin = await openPage(browser);
    await loginAs(admin, env('SME_ADMIN_USER'), env('SME_ADMIN_PASS'));
    await open(admin, '/admin/settings.php?section=local_stackmatheditor');
    const select = admin.locator('select[name="s_local_stackmatheditor_enabled"]');
    const previous = await select.inputValue();
    if (mode !== null && mode !== previous) {
        await select.selectOption(mode);
        await admin.getByRole('button', {name: 'Save changes'}).click();
        await admin.waitForLoadState('domcontentloaded');
        await open(admin, '/admin/settings.php?section=local_stackmatheditor');
        await expect(select).toHaveValue(mode);
    }
    await closePage(admin);
    return previous;
}

/**
 * Switch Moodle's TinyMCE on or off for the whole site, as an administrator would; switched on,
 * it is moved back to the top of the list (the default editor).
 *
 * @param {import('@playwright/test').Browser} browser Browser.
 * @param {boolean} enabled On or off.
 * @returns {Promise<void>}
 */
async function siteTiny(browser, enabled) {
    const admin = await openPage(browser);
    await loginAs(admin, env('SME_ADMIN_USER'), env('SME_ADMIN_PASS'));
    await open(admin, '/admin/settings.php?section=manageeditors');
    const sesskey = await admin.evaluate(() => window.M.cfg.sesskey);
    await open(admin, `/admin/editors.php?action=${enabled ? 'enable' : 'disable'}&plugin=tiny&sesskey=${sesskey}`);
    if (enabled) {
        for (let i = 0; i < 4; i++) {
            await open(admin, `/admin/editors.php?action=up&plugin=tiny&sesskey=${sesskey}`);
        }
    }
    await closePage(admin);
}

test.describe('#108: a STACK free-text answer in the text editor', () => {
    test.beforeAll(() => {
        requireFixture(test, Number(process.env.SME_FREETEXT_TINY_CMID || 0),
            'the free-text quiz for the text editor (SME_FREETEXT_TINY_CMID)');
        requireFixture(test, Number(process.env.SME_TINY_ENABLED || 0), 'TinyMCE enabled on the site (SME_TINY_ENABLED)');
    });

    test.afterAll(async() => {
        await closeLeftovers();
    });

    test('one document: formatting, formula objects, check, reload, question change and review', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        const attempt = await freshAttempt(page);
        await formattedReady(page);

        // One component: the TinyMCE plugin is this plugin's AMD module, registered once; there is
        // no tiny_stackmatheditor. Exactly one editor, on the projection - STACK's textarea keeps
        // its name and is no editor.
        const wiring = await page.evaluate(() => {
            const editors = window.tinymce.get();
            const own = editors.filter((e) => /-sme-tiny$/.test(e.id));
            return {
                registered: !!window.tinymce.PluginManager.get('local_stackmatheditor/tiny_plugin'),
                foreign: !!window.tinymce.PluginManager.get('tiny_stackmatheditor/plugin'),
                editors: editors.length,
                own: own.length,
                plugins: own.length ? own[0].options.get('plugins') : null,
                projectionName: own.length ? own[0].getElement().getAttribute('name') : 'none',
                answerName: document.querySelector('textarea[data-stack-input-type="freetext"]').getAttribute('name'),
                cachejs: window.M.cfg.jsrev > 0,
            };
        });
        expect(wiring.registered).toBe(true);
        expect(wiring.foreign).toBe(false);
        expect(wiring.own).toBe(1);
        expect(wiring.editors).toBe(1);
        expect(String(wiring.plugins)).toMatch(/local_stackmatheditor\/tiny_plugin/);
        expect(String(wiring.plugins)).not.toMatch(/tiny_stackmatheditor/);
        expect(wiring.projectionName).toBeNull();
        expect(wiring.answerName).toMatch(/^q\d+:1_ans1$/);
        expect(wiring.cachejs).toBe(true);

        // The toolbar offers what the answer format holds, and nothing else.
        for (const name of ['Undo', 'Redo', 'Bold', 'Italic', 'Bullet list', 'Numbered list', 'Formula', 'Formula block']) {
            await expect(toolbarButton(page, name), name).toHaveCount(1);
        }
        await expect(page.locator('.tox-menubar')).toHaveCount(0);
        await expect(page.locator('.tox-toolbar__group button'))
            .toHaveCount(8);
        // The other question keeps its ordinary SME field: one page, both widgets.
        await expect(page.locator('.que').nth(1).locator('.mq-editable-field').first()).toBeVisible();
        // ... and the free-text question none on the answer (its hidden extractor target is not shown).
        await expect(page.locator('.que').nth(0).locator('.sme-mq-container:visible')).toHaveCount(0);

        // Prose and formatting in the editor.
        await editArea(page).click({position: {x: 30, y: 20}});
        await page.keyboard.type('The gradient is 2 and ');
        await page.keyboard.press('Control+b');
        await page.keyboard.type('the');
        await page.keyboard.press('Control+b');
        await page.keyboard.type(' line is ');
        // Prose never opens the formula editor.
        await body(page).locator('strong').click();
        await body(page).locator('strong').dblclick();
        await expect(page.locator('.modal.show')).toHaveCount(0);
        await page.keyboard.press('Control+End');

        // A formula object, typed in the SME formula editor.
        await toolbarButton(page, 'Formula').click();
        await expect(dialog(page)).toBeVisible();
        await expect(dialog(page).locator('.mq-editable-field')).toHaveCount(1);
        await page.keyboard.type('y=2x+1');
        await page.keyboard.press('Enter');
        await expect(page.locator('.modal.show')).toHaveCount(0);
        await expect.poll(() => answer(page).inputValue()).toBe(EXPECTED);
        await expect(formulas(page)).toHaveCount(1);
        await expect(formulas(page)).toHaveAttribute('data-sme-source', 'y=2x+1');
        await expect(formulas(page)).toHaveAttribute('contenteditable', 'false');

        // Undo and Redo of the editor include the formula.
        await page.keyboard.press('Control+z');
        await expect.poll(() => answer(page).inputValue()).not.toContain('`');
        await page.keyboard.press('Control+y');
        await expect.poll(() => answer(page).inputValue()).toBe(EXPECTED);

        // Activating the object opens it; Cancel changes nothing. STACK's preview next to the
        // editor grows while it typesets, so the page can still move under the pointer: the
        // double click is aimed again until it hits, as a student would. The editor is put in
        // the middle of the window without animation first: on 5.3 (Bootstrap 5 smooth
        // scrolling, fixed navigation bar) Playwright's own scrolling left it under the bar or
        // still moving, and in one run of 09.12. no double click was ever performed.
        await expect(async() => {
            await editArea(page).evaluate((el) => el.scrollIntoView({block: 'center', behavior: 'instant'}));
            await formulas(page).dblclick();
            await expect(dialog(page)).toBeVisible({timeout: 3000});
        }).toPass({timeout: 30000});
        await page.locator('.modal.show [data-action="cancel"]').click();
        await expect(page.locator('.modal.show')).toHaveCount(0);
        expect(await answer(page).inputValue()).toBe(EXPECTED);

        // STACK's extractor reads the formula into the hidden input.
        await expect.poll(async() => (await extracted(page).inputValue()).replace(/\s/g, ''), {timeout: 30000})
            .toBe('y=2x+1');

        // Check: the Markdown is sent; the PRT grades it.
        const sent = await checkQuestion(page);
        expect(sent.ans1.replace(/\r\n/g, '\n')).toBe(EXPECTED);
        expect((sent.ans2 || '').replace(/\s/g, '')).toBe('y=2x+1');
        await expect(page.locator('.que').first().locator('.stackprtfeedback, .specificfeedback').first())
            .toContainText(/Correct answer/);
        await formattedReady(page);
        expect(await answer(page).inputValue()).toBe(EXPECTED);
        await expect(body(page).locator('strong')).toHaveText('the');

        // Reload: the stored step, the editor once.
        await page.reload();
        await moodleJsReady(page);
        await formattedReady(page);
        expect(await answer(page).inputValue()).toBe(EXPECTED);

        // Question change: away to the summary and back.
        const cmid = env('SME_FREETEXT_TINY_CMID');
        await open(page, `/mod/quiz/summary.php?attempt=${attempt}&cmid=${cmid}`);
        await open(page, `/mod/quiz/attempt.php?attempt=${attempt}&cmid=${cmid}`);
        await moodleJsReady(page);
        await formattedReady(page);
        expect(await answer(page).inputValue()).toBe(EXPECTED);
        await expect(formulas(page)).toHaveCount(1);

        // Plain text and back: the same answer.
        await page.locator('.sme-ft-fbar .sme-ft-mode').click();
        await expect(tox(page)).toHaveCount(0);
        await expect(answer(page)).toBeVisible();
        expect(await answer(page).inputValue()).toBe(EXPECTED);
        await page.locator('.sme-ft-bar:not(.sme-ft-fbar) .sme-ft-mode').click();
        await formattedReady(page);
        expect(await answer(page).inputValue()).toBe(EXPECTED);

        // Finish; the review shows the answer read-only, without any editor.
        await open(page, `/mod/quiz/summary.php?attempt=${attempt}&cmid=${cmid}`);
        await submitAllAndFinish(page);
        await expect(page.locator('.que').first()).toBeVisible();
        await expect(tox(page)).toHaveCount(0);
        await expect(page.locator('.sme-ft-bar')).toHaveCount(0);
        await expect(page.locator('.que').first().locator('.grade')).toContainText(/1[.,]00 out of 1[.,]00|Mark 1[.,]00/);
        await closePage(page);
    });

    test('an answer the editor cannot hold keeps the textarea; pasted HTML is text', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page);
        await formattedReady(page);

        // STACK's own preview ([[ascii]], Markdown) shows the prose exactly as the editor shows it:
        // the escaping contract, checked against STACK's renderer instead of an assumption.
        await editArea(page).click({position: {x: 30, y: 20}});
        await page.keyboard.type('Cost 2*3 # x_1 <b> [x](y) \\ 1. and ');
        await page.keyboard.press('Control+b');
        await page.keyboard.type('bold');
        await page.keyboard.press('Control+b');
        const preview = page.frameLocator('iframe[id^="stack-iframe"]').first();
        await expect.poll(async() => (await preview.locator('body').innerText()).replace(/\s+/g, ' ').trim(), {timeout: 30000})
            .toBe('Cost 2*3 # x_1 <b> [x](y) \\ 1. and bold');
        await expect(preview.locator('strong')).toHaveText('bold');
        await expect(preview.locator('h1, a, em, ol, code')).toHaveCount(0);
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Delete');

        // Pasted HTML: no script, image or link reaches the document or the answer.
        await page.evaluate(() => {
            window.smeXss = 0;
            const editor = window.tinymce.get().find((e) => /-sme-tiny$/.test(e.id));
            editor.focus();
            editor.execCommand('mceInsertClipboardContent', false, {
                html: '<p>a<img src="x" onerror="window.smeXss=1"><a href="javascript:window.smeXss=2">link</a>'
                    + '<script>window.smeXss=3</script><h1>head</h1><table><tr><td>t</td></tr></table></p>'
            });
        });
        await expect(body(page).locator('img, a, script, h1, table')).toHaveCount(0);
        await expect.poll(() => answer(page).inputValue()).toMatch(/link/);
        const value = await answer(page).inputValue();
        expect(value).not.toMatch(/<img|<a |<script|onerror|javascript:/i);
        expect(await page.evaluate(() => window.smeXss)).toBe(0);

        // A heading typed in plain text: the formatted editor declines it and changes nothing.
        await page.locator('.sme-ft-fbar .sme-ft-mode').click();
        await expect(answer(page)).toBeVisible();
        await answer(page).fill('# Heading\n\nText with `x^2`');
        await page.locator('.sme-ft-bar:not(.sme-ft-fbar) .sme-ft-mode').click();
        await expect(page.locator('.sme-ft-bar:not(.sme-ft-fbar) .sme-ft-status')).toHaveText(/plain text|Klartext/);
        await expect(tox(page)).toHaveCount(0);
        expect(await answer(page).inputValue()).toBe('# Heading\n\nText with `x^2`');

        const sent = await checkQuestion(page);
        expect(sent.ans1.replace(/\r\n/g, '\n')).toBe('# Heading\n\nText with `x^2`');
        // After the check: still the textarea, with the reason.
        await expect(page.locator('.sme-ft-bar:not(.sme-ft-fbar)')).toBeVisible({timeout: 60000});
        await expect(page.locator('.sme-ft-bar:not(.sme-ft-fbar) .sme-ft-status')).toHaveText(/./);
        await expect(tox(page)).toHaveCount(0);
        expect(await answer(page).inputValue()).toBe('# Heading\n\nText with `x^2`');
        await closePage(page);
    });

    test('fallbacks: plain text as the student\'s editor, a quiz asking for plain text, SME off', async({browser}) => {
        // The student chose plain text as their editor: the textarea with formula regions.
        let page = await openPage(browser);
        await loginAs(page, PLAIN_STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page);
        await expect(page.locator('.sme-ft-bar')).toHaveCount(1, {timeout: 60000});
        await expect(answer(page)).toBeVisible();
        await expect(tox(page)).toHaveCount(0);
        await expect(page.locator('.sme-ft-mode')).toHaveCount(0);
        await closePage(page);

        // The quiz asks for plain text.
        try {
            await configureQuiz(browser, 'text');
            page = await openPage(browser);
            await loginAs(page, STUDENT, env('SME_USER_PASS'));
            await freshAttempt(page);
            await expect(page.locator('.sme-ft-bar')).toHaveCount(1, {timeout: 60000});
            await expect(tox(page)).toHaveCount(0);
            await expect(page.locator('.sme-ft-mode')).toHaveCount(0);
            await closePage(page);
        } finally {
            await configureQuiz(browser, '');
        }

        // SME switched off: STACK's own textarea, nothing else.
        const previous = await siteActivation(browser, '0');
        try {
            page = await openPage(browser);
            await loginAs(page, STUDENT, env('SME_USER_PASS'));
            await freshAttempt(page);
            await answer(page).waitFor({state: 'visible', timeout: 60000});
            await page.waitForTimeout(1500);
            await expect(page.locator('.sme-ft-bar')).toHaveCount(0);
            await expect(tox(page)).toHaveCount(0);
            await expect(page.locator('.mq-editable-field')).toHaveCount(0);
            await closePage(page);
        } finally {
            await siteActivation(browser, previous);
        }
    });

    test('fallbacks: TinyMCE off on the site, the TinyMCE component failing to load', async({browser}) => {
        // TinyMCE switched off on the site: the plain textarea with formula regions, no switch.
        await siteTiny(browser, false);
        try {
            const page = await openPage(browser);
            await loginAs(page, STUDENT, env('SME_USER_PASS'));
            await freshAttempt(page);
            await expect(page.locator('.sme-ft-bar')).toHaveCount(1, {timeout: 60000});
            await expect(answer(page)).toBeVisible();
            await expect(tox(page)).toHaveCount(0);
            await expect(page.locator('.sme-ft-mode')).toHaveCount(0);
            const runtime = await page.evaluate(() => JSON.parse(document.getElementById('sme-runtime').textContent));
            expect(runtime.freetextTiny).toBeNull();
            await closePage(page);
        } finally {
            await siteTiny(browser, true);
        }

        // The component cannot be loaded (here: its language strings do not arrive): the answer
        // stays the visible textarea, the student is told, and no second (dead) input appears.
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await page.route(/service-nologin\.php.*tiny_formula/, (route) => route.abort());
        await freshAttempt(page, false);
        await expect(page.locator('.sme-ft-bar:not(.sme-ft-fbar) .sme-ft-status'))
            .toHaveText(/could not be loaded|konnte nicht geladen/, {timeout: 60000});
        await expect(answer(page)).toBeVisible();
        await expect(page.locator('textarea.sme-ft-tiny')).toHaveCount(0);
        await expect(tox(page)).toHaveCount(0);
        await answer(page).fill('Still `x+1`');
        expect(await answer(page).inputValue()).toBe('Still `x+1`');
        // What a host that waits for Moodle's pending JS (Behat) sees: Moodle's own
        // setupForTarget() keeps its marker after the failed plugin import (core, not SME);
        // nothing of SME is left pending.
        // (STACK's validation request for the typed answer is pending for a moment: "jq".)
        const pendingNow = () => page.evaluate(() => (window.M && M.util && M.util.pending_js || []).map(String));
        await expect.poll(async() => (await pendingNow()).filter((key) => !/^editor_tiny\/editor:setupForTarget/.test(key)),
            {timeout: 30000}).toEqual([]);
        const pending = await pendingNow();
        test.info().annotations.push({type: 'pending-after-failed-import', description: JSON.stringify(pending)});
        // The answer still goes to STACK: Check sends what the student typed.
        const button = page.locator('.que').nth(0).locator('[type="submit"][name$="-submit"]');
        await checkReady(page, button);
        const sent = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()), {timeout: 60000});
        await button.click();
        const posted = (await sent).postData() || '';
        expect(posted.includes('Still `x+1`') || decodeURIComponent(posted.replace(/\+/g, ' ')).includes('Still `x+1`'))
            .toBe(true);
        await closePage(page);
    });

    test('Moodle\'s own text editor elsewhere is untouched', async({browser}) => {
        const page = await openPage(browser);
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        // The profile description: an ordinary Moodle editor on a page without STACK.
        await open(page, '/user/edit.php');
        await expect(page.locator('.tox-tinymce')).toHaveCount(1, {timeout: 60000});
        const plain = await page.evaluate(() => {
            const editor = window.tinymce.get()[0];
            return {
                plugins: String(editor.options.get('plugins')),
                ours: !!window.tinymce.PluginManager.get('local_stackmatheditor/tiny_plugin'),
            };
        });
        expect(plain.plugins).not.toMatch(/stackmatheditor/);
        expect(plain.ours).toBe(false);
        await expect(page.locator('.tox-menubar')).toHaveCount(1);
        await expect(page.locator('.tox-toolbar__group button[aria-label="Formula"]')).toHaveCount(0);
        await closePage(page);
    });

    test('keyboard only, accessibility and a narrow touch screen', async({browser}, info) => {
        const page = await openPage(browser, {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
        await loginAs(page, STUDENT, env('SME_USER_PASS'));
        await freshAttempt(page);
        await formattedReady(page);
        await editArea(page).tap({position: {x: 30, y: 20}});
        await page.keyboard.type('So ');
        // Alt+F10 is TinyMCE's way to the toolbar; Tab moves from group to group.
        await page.keyboard.press('Alt+F10');
        const formula = toolbarButton(page, 'Formula');
        for (let i = 0; i < 6 && !(await formula.evaluate((el) => el === document.activeElement)); i++) {
            await page.keyboard.press('Tab');
        }
        await expect(formula).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(dialog(page)).toBeVisible();
        const scan = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
            .include('.modal.show .modal-dialog').include('.sme-ft-fbar').analyze();
        await info.attach('axe-freetext-tiny', {body: JSON.stringify(scan.violations, null, 2), contentType: 'application/json'});
        expect(scan.violations.map((v) => v.id)).toEqual([]);
        await page.keyboard.type('x^2');
        await page.keyboard.press('Enter');
        await expect.poll(() => answer(page).inputValue()).toBe('So `x^2`');
        // Nothing wider than the screen.
        const overflow = await page.evaluate(() => {
            const el = document.querySelector('.tox-tinymce');
            return el.getBoundingClientRect().right > window.innerWidth + 1;
        });
        expect(overflow).toBe(false);
        // The width rule is for this editor alone (#174): an editor somebody else puts into the same
        // question - here a second TinyMCE behind a textarea of its own - keeps what it is given.
        const width = await page.evaluate(async() => {
            const own = document.querySelector('.sme-ft-tiny + .tox-tinymce');
            const area = document.createElement('textarea');
            area.id = 'sme-foreign-editor';
            own.closest('.que').querySelector('.formulation').appendChild(area);
            const [foreign] = await window.tinymce.init({target: area, menubar: false, toolbar: 'bold', plugins: ''});
            const box = foreign.getContainer();
            const result = {
                inQuestion: !!box.closest('.que'),
                tinymce: box.classList.contains('tox-tinymce'),
                own: getComputedStyle(own).maxWidth,
                foreign: getComputedStyle(box).maxWidth,
            };
            foreign.remove();
            area.remove();
            return result;
        });
        expect(width).toEqual({inQuestion: true, tinymce: true, own: '100%', foreign: 'none'});
        // Keyboard: the arrow key selects the formula object before the caret, Enter opens it.
        await page.keyboard.press('End');
        await page.keyboard.press('ArrowLeft');
        await expect(formulas(page)).toHaveAttribute('data-mce-selected', /.*/);
        await page.keyboard.press('Enter');
        await expect(dialog(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('.modal.show')).toHaveCount(0);
        expect(await answer(page).inputValue()).toBe('So `x^2`');
        await closePage(page);
    });
});
