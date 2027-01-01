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
 * Shared helpers for the local_stackmatheditor browser suites.
 *
 * Taken from moodle-plugintemplate; the awkward parts are deliberate and were each learned from a
 * failing run - see the comment on fillStable() in particular.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {expect} = require('@playwright/test');

/**
 * Read a required environment variable or fail with a clear message.
 *
 * A missing credential must not turn into a silently skipped test: a skipped test is not a
 * passing test.
 *
 * @param {string} name Variable name.
 * @param {string} [fallback] Value used when the variable is not set.
 * @returns {string} The value.
 */
function env(name, fallback) {
    const value = process.env[name] || fallback;
    if (!value) {
        throw new Error(`Environment variable ${name} is not set (see tests/playwright/README.md).`);
    }
    return value;
}

/**
 * Fill a field and make sure the value survives.
 *
 * Moodle's login password uses the `toggle_sensitive` component, whose JavaScript initialises after
 * the markup is in place and resets the field. Filling before that happens silently produced an
 * empty password: the value looked right, and the server then answered "Invalid login".
 *
 * @param {import('@playwright/test').Locator} field The input to fill.
 * @param {string} value The value to enter.
 * @returns {Promise<void>}
 */
async function fillStable(field, value) {
    let current = '';
    for (let attempt = 0; attempt < 3; attempt++) {
        await field.fill(value);
        // Give a late-initialising component the chance to reset the field before trusting it.
        await field.page().waitForTimeout(300);
        current = await field.inputValue();
        if (current === value) {
            return;
        }
    }
    throw new Error(`The field kept losing its value; it now holds "${current}".`);
}

/**
 * Log in through Moodle's login form and assert that the login succeeded.
 *
 * @param {import('@playwright/test').Page} page The page under test.
 * @param {string} username The username to use.
 * @param {string} password The password to use.
 * @returns {Promise<void>}
 */
async function loginAs(page, username, password) {
    await page.goto('/login/index.php');
    await page.waitForLoadState('domcontentloaded');
    // The login page's own AJAX (media_videojs_get_language with the guest sesskey) must be done
    // before the form is sent: if it reaches the server after the login has replaced the guest
    // session, Moodle starts a new session for it and the browser keeps that cookie - the next
    // page then reports "Your session has timed out". The login page does not poll, so this ends.
    await page.waitForLoadState('networkidle', {timeout: 15000}).catch(() => undefined);
    const form = page.locator('form[action*="login/index.php"]').first();
    await fillStable(form.locator('input[name="username"]'), username);
    await fillStable(form.locator('input[name="password"]'), password);
    await form.locator('#loginbtn, button[type="submit"], input[type="submit"]').first().click();
    await page.waitForLoadState('domcontentloaded');
    // Still on the login page means the credentials were rejected - say so instead of timing out later.
    await expect(page, 'Login failed - check SME_ADMIN_USER / SME_ADMIN_PASS').not.toHaveURL(/login\/index\.php/);
    // The page the login lands on (the dashboard) is left by the next step at once. Leaving it
    // while RequireJS still loads its modules makes Firefox abort those requests
    // (NS_BINDING_ABORTED) and report 'Script error for "core/first"' as a page error; Chromium
    // reports nothing. That was PW-3 (Firefox CI run 48604713801, editor off and on, on /my/,
    // before any quiz page): wait for Moodle's page JavaScript, as Behat does.
    await moodleJsReady(page);
}

/**
 * Open a page and assert it rendered rather than redirecting to login or erroring out.
 *
 * @param {import('@playwright/test').Page} page The page under test.
 * @param {string} url The URL to open.
 * @returns {Promise<void>}
 */
async function open(page, url) {
    const response = await page.goto(url);
    // Deliberately not 'networkidle': pages carrying an AJAX autocomplete keep polling and never
    // reach that state, which consumed the whole test timeout.
    await page.waitForLoadState('domcontentloaded');
    expect(response, `No response for ${url}`).not.toBeNull();
    expect(response.status(), `Unexpected HTTP status for ${url}`).toBe(200);
    await expect(page.locator('body')).not.toContainText(/Coding error|Exception|Debug info/i);
}

// Contexts opened through openPage() and not closed yet.
const opened = new Set();

/**
 * Open a page in a browser context of its own.
 *
 * Every spec that needs a second user - an administrator changing a setting, a student looking
 * at the result - used `(await browser.newContext()).newPage()` and later closed the page. That
 * leaves the context: Playwright closes only the one it created itself. With video and trace
 * switched on, every left-over context keeps a recorder running, and the browser is the same
 * one for the whole run. By the time the permissions spec asked for its next context there were
 * about ten of them, and the request was answered with "Failed to create browser context" or not
 * at all - on some runs, not on others. Contexts opened here are remembered, so they can be
 * closed whatever happens to the test.
 *
 * @param {import('@playwright/test').Browser} browser The browser.
 * @param {Object} [options] Options for browser.newContext().
 * @returns {Promise<import('@playwright/test').Page>} A page in a new context.
 */
async function openPage(browser, options) {
    // A local run behind a TLS-intercepting proxy whose CA the browser's own store does not hold
    // (Firefox keeps its own): SME_IGNORE_HTTPS_ERRORS=1. Never set in CI.
    const tls = process.env.SME_IGNORE_HTTPS_ERRORS === '1' ? {ignoreHTTPSErrors: true} : {};
    const context = await browser.newContext(Object.assign(tls, options || {}));

    opened.add(context);
    return context.newPage();
}

/**
 * Close a page together with its context.
 *
 * @param {import('@playwright/test').Page} page A page from openPage().
 * @returns {Promise<void>}
 */
async function closePage(page) {
    const context = page.context();

    opened.delete(context);
    await context.close();
}

/**
 * Close every context openPage() opened and nobody closed - a test that failed half way, say.
 * For `test.afterEach` or `test.afterAll`.
 *
 * @returns {Promise<void>}
 */
async function closeLeftovers() {
    const contexts = Array.from(opened);

    opened.clear();
    await Promise.all(contexts.map((context) => context.close().catch(() => undefined)));
}

/**
 * Whether a missing fixture fails the test instead of skipping it (#89).
 *
 * The CI workflows set SME_STRICT_FIXTURES=1: there the seed promises every quiz, input and
 * setting a spec needs, so a missing one is a broken seed or a broken plugin and must turn the run
 * red. Locally, against a site seeded by hand, the same spec skips with the reason.
 *
 * @returns {boolean} True in strict mode.
 */
function strictFixtures() {
    return process.env.SME_STRICT_FIXTURES === '1';
}

/**
 * Require a fixture: fail in strict mode, skip with the reason otherwise.
 *
 * Call it inside a test or a beforeEach hook.
 *
 * @param {Object} test The Playwright test object.
 * @param {*} present Truthy when the fixture is there.
 * @param {string} what What is missing, for the message.
 * @returns {void}
 */
function requireFixture(test, present, what) {
    if (present) {
        return;
    }
    if (strictFixtures()) {
        throw new Error(`Required fixture missing: ${what}. The seed promises it for this run, `
            + 'so the test fails instead of skipping.');
    }
    test.skip(true, `fixture missing: ${what}`);
}

/**
 * Skip a test for a reason that is legitimate on some sites, also in strict mode.
 *
 * The annotation is what run-summary.js accepts as an intended skip; every other skip, and every
 * fixme, fails the summary gate in strict mode. A run that has to prove what such a test checks -
 * the Moodle 5.3 row of the Playwright workflow for the dark colour mode - sets
 * SME_NO_OPTIONAL_SKIPS=1, and the skip becomes a failure.
 *
 * @param {Object} test The Playwright test object.
 * @param {boolean} condition Skip when true.
 * @param {string} reason Why skipping is legitimate here.
 * @returns {void}
 */
function optionalSkip(test, condition, reason) {
    if (!condition) {
        return;
    }
    if (process.env.SME_NO_OPTIONAL_SKIPS === '1') {
        throw new Error(`This run has to execute the test, but it would skip: ${reason}.`);
    }
    test.info().annotations.push({type: 'optional-skip', description: reason});
    test.skip(true, reason);
}

/**
 * On the quiz summary page: "Submit all and finish", confirmed in Moodle's dialog, then the review.
 *
 * With `cachejs` off the confirmation module loads after the page's load event. A click before it
 * is bound submits the form directly, without a dialog; both paths end on the review page.
 *
 * The dialog's button is visible while Moodle is still showing the modal ("core/modal:show",
 * "core/notification:confirm" pending). A click in that window was lost once in the run of
 * 15.12.2026 (the dialog stayed open, no request). As Behat does, the confirmation waits until
 * Moodle's pending JavaScript is empty.
 *
 * @param {import('@playwright/test').Page} page The summary page.
 * @returns {Promise<void>}
 */
async function submitAllAndFinish(page) {
    await page.getByRole('button', {name: 'Submit all and finish'}).click();
    const confirm = page.getByRole('dialog').getByRole('button', {name: 'Submit all and finish'});
    const review = page.waitForURL(/review\.php/, {timeout: 90000});
    const dialog = await Promise.race([
        confirm.waitFor({state: 'visible', timeout: 90000}).then(() => true),
        review.then(() => false),
    ]);
    if (dialog) {
        await moodleJsReady(page);
        await confirm.click();
    }
    await review;
}

/**
 * Wait until Moodle's page JavaScript has initialised (M.util.pending_js empty, as Behat does).
 *
 * With `cachejs` off, modules such as Boost's Bootstrap loader arrive after the load event; a
 * click on a collapse toggle before that does nothing.
 *
 * @param {import('@playwright/test').Page} page The page.
 * @returns {Promise<void>}
 */
async function moodleJsReady(page) {
    await page.waitForFunction(() => window.M && M.util && Array.isArray(M.util.pending_js)
        && M.util.pending_js.length === 0, null, {timeout: 30000});
}

/**
 * Wait until a click on a question's Check button lands: STACK holds the button of a question whose
 * input waits for its validation, and the answer of a running validation - of any question on the
 * page - is inserted into the page and moves what is below it. When that happens between the press
 * and the release of the mouse button there is no click and no request (Playwright run of 25.12.2026,
 * 4.5, Firefox, #170; earlier 48604713801). Tests that check at once on purpose do not use this.
 *
 * The answer first appears as TeX source; MathJax typesets it a moment later, and that moves the button
 * as well (recording of 28.12.2026, 5.3, Firefox: TeX at the press, typeset 0.1 s later, no request). So
 * no TeX source may be left in the feedback, on a page that has MathJax. A question that a test puts into the
 * page without telling MathJax keeps its source; unchanged for three seconds, nothing moves there any more.
 *
 * All conditions are read in one moment. Asked one after the other, an input that goes from "waiting"
 * to "loading" in between is seen as neither, and an answer sent before its validation came back is
 * stored but not graded. The quiz navigation's button belongs to no question, so only "loading" counts there.
 *
 * @param {import('@playwright/test').Page} page Attempt page.
 * @param {import('@playwright/test').Locator} button Check button.
 * @returns {Promise<void>}
 */
async function checkReady(page, button) {
    await expect.poll(() => button.evaluate((el) => {
        const mathjax = window.MathJax && (window.MathJax.typesetPromise || window.MathJax.Hub);
        const source = mathjax ? [...document.querySelectorAll('.que .stackinputfeedback')].map((f) => f.innerText)
            .filter((text) => /\\[([]/.test(text)).join() : '';
        if (!el.smeSource || el.smeSource.text !== source) {
            el.smeSource = {text: source, since: performance.now()};
        }
        return !el.disabled
            && !document.querySelector('.que .stackinputfeedback.loading')
            && !el.closest('.que')?.querySelector('.stackinputfeedback.waiting')
            && (!source || performance.now() - el.smeSource.since > 3000);
    }), {message: 'validated, typeset and Check enabled', timeout: 60000}).toBe(true);
}

/**
 * Wait until a page that has just been loaded stands still: Moodle's JavaScript has run and MathJax has typeset what
 * the questions show. Until then the formulas of an earlier question - the last answer it repeats - grow or shrink,
 * and what lies below them moves: in the recording of 01.01.2027 (4.5, WebKit) between the press and its place, so
 * that the click missed the editor, and Ctrl+A selected the page.
 *
 * As in checkReady(), TeX that MathJax was never told about stays; unchanged for three seconds, nothing moves.
 *
 * @param {import('@playwright/test').Page} page Attempt page.
 * @returns {Promise<void>}
 */
async function pageStands(page) {
    await moodleJsReady(page);
    await page.waitForFunction(() => {
        const mathjax = window.MathJax && (window.MathJax.typesetPromise || window.MathJax.Hub);
        const source = mathjax ? [...document.querySelectorAll('.que .content')].map((el) => el.innerText)
            .filter((text) => /\\[([]/.test(text)).join() : '';
        const seen = [source, document.querySelectorAll('.MathJax_Processing, .MathJax_Processed').length,
            document.documentElement.scrollHeight, (document.querySelector('#page') || document.body).scrollHeight].join('|');
        const last = window.smeStands || {};
        const now = performance.now();
        if (last.seen !== seen) {
            window.smeStands = {seen, since: now};
            return false;
        }
        return document.readyState === 'complete'
            && now - last.since > (source || document.querySelector('.MathJax_Processing, .MathJax_Processed') ? 3000 : 300);
    }, null, {timeout: 60000, polling: 50});
}

/**
 * Wait until the quiz's autosave watches the formatted (TinyMCE) editors of the attempt page.
 *
 * The quiz looks for TinyMCE when the page starts and then every 500 ms, and binds the editors only
 * once it has found it (mod/quiz/yui/src/autosave, init_tinymce); it reports none of that as pending
 * JavaScript. Text typed before that and nothing afterwards starts no autosave - in every
 * TinyMCE question, with or without this plugin. The Playwright run of 25.12.2026 (4.5, Chromium)
 * had typed everything 0.4 s after the page load, and waited for the request in vain.
 *
 * @param {import('@playwright/test').Page} page Attempt page with at least one TinyMCE editor.
 * @returns {Promise<void>}
 */
async function quizAutosaveWatchesTiny(page) {
    await page.waitForFunction(() => window.M && M.mod_quiz && M.mod_quiz.autosave
        && M.mod_quiz.autosave.editor_change_handler, null, {timeout: 30000});
}

/**
 * End a Moodle user tour the way a user does, if this page shows one (PW-2).
 *
 * Moodle's shipped tours are on after a fresh install (CI): the dashboard tour's backdrop covers
 * the page, and a click on the page underneath never arrives. The tour's own "End tour" button
 * ends it and Moodle stores that this user has seen it. Call after moodleJsReady(): fetching and
 * showing a tour is pending JavaScript in Moodle, so by then a tour is either shown or there is
 * none - nothing is hidden by CSS and no tour is switched off.
 *
 * @param {import('@playwright/test').Page} page The page.
 * @returns {Promise<boolean>} Whether a tour was shown and ended.
 */
async function endUserTourIfShown(page) {
    const step = page.locator('[data-flexitour="container"]');
    if (!await step.count() || !await step.first().isVisible()) {
        return false;
    }
    await step.first().locator('[data-role="end"]').click();
    await expect(page.locator('[data-flexitour="backdrop"]')).toHaveCount(0);
    await expect(step).toHaveCount(0);
    await moodleJsReady(page);
    return true;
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

module.exports = {
    endUserTourIfShown,
    env, fillStable, loginAs, open, openPage, closePage, closeLeftovers, submitAllAndFinish, moodleJsReady,
    quizAutosaveWatchesTiny, checkReady, pageStands,
    strictFixtures, requireFixture, optionalSkip, settledBox,
};
