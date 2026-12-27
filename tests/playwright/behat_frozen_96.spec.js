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
 * #96: the browser-bound scenarios of the removed Behat features, executed from the frozen feature
 * files themselves, step by step, with their own values.
 *
 * tests/jest/behat_semantic_96.test.js re-executes every scenario instance whose steps need no
 * browser (tex2max, CAS contract). The instances it cannot run - keys pressed into MathQuill, rows
 * of the multi-line editor, the editor on the attempt page - are run here: the feature text
 * (tests/jest/fixtures/removed_behat_96/*.feature.txt, frozen from 5251061^) is parsed, outlines
 * are expanded with their examples, and every step is executed by the step implementation below
 * in a real attempt. No value is copied into this file; a changed feature file changes the test.
 * An instance whose step has no implementation fails, it is not skipped. The configuration
 * feature (configure_toolbar.feature, 14 instances) is run here as a whole, as teacher, guest and
 * student; its server-side steps go through frozen-config.php as the Behat steps went through the
 * plugin's API. The names of the feature's fixture ("Test Quiz", "My STACK Q", "Q1") stand for the
 * seeded quiz and its question; texts that contain them are compared with the seeded names.
 *
 * Differences of the setting, not of the assertions: the Behat background built its own course,
 * quiz and student; here the seeded "SME Frozen Behat Quiz" (one algebraic question, like the
 * feature's "Math Quiz"), the load quiz's textarea question for the multi-line feature and the
 * student sme_frozen_student. "I navigate to the next question and back" leaves the one-page
 * attempt for its summary page and comes back, which is what the step did with one question.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const fs = require('fs');
const path = require('path');
const {execFileSync} = require('child_process');
const {test, expect} = require('@playwright/test');
const {env, loginAs, open, openPage, closePage, closeLeftovers, submitAllAndFinish, requireFixture,
    moodleJsReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 240000});

const FROZEN = path.join(__dirname, '..', 'jest', 'fixtures', 'removed_behat_96');
const STUDENT = 'sme_frozen_student';

/**
 * The scenario instances of a frozen feature: outlines expanded, background left out.
 *
 * @param {string} feature File name without .txt.
 * @returns {Object[]} [{feature, line, title, example, steps: string[]}].
 */
function instances(feature) {
    const lines = fs.readFileSync(path.join(FROZEN, feature + '.txt'), 'utf8').split('\n');
    const out = [];
    let current = null;
    let header = null;
    let inExamples = false;
    const finish = () => {
        if (current && !current.outline) {
            out.push(current);
        }
        current = null;
    };
    lines.forEach((raw, i) => {
        const line = raw.trim();
        let m;
        if ((m = line.match(/^Scenario( Outline)?:\s*(.*)$/))) {
            finish();
            current = {feature, line: i + 1, title: m[2], example: '', steps: [], outline: !!m[1]};
            header = null;
            inExamples = false;
        } else if (/^Background:/.test(line)) {
            finish();
        } else if (current && /^Examples:/.test(line)) {
            inExamples = true;
        } else if (current && inExamples && line.startsWith('|')) {
            const cells = line.slice(1, -1).split('|').map((c) => c.trim());
            if (!header) {
                header = cells;
            } else {
                const values = {};
                header.forEach((h, k) => {
                    values[h] = cells[k];
                });
                out.push({feature, line: i + 1, title: current.title,
                    example: header.map((h) => `${h}=${values[h]}`).join('; '),
                    steps: current.steps.map((s) => s.replace(/<([^>]+)>/g, (all, h) => values[h]))});
            }
        } else if (current && !inExamples && (m = line.match(/^(Given|When|Then|And|But)\s+(.*)$/))) {
            current.steps.push(m[2]);
        }
    });
    finish();
    return out;
}

/** Steps the Jest re-execution handles without a browser (behat_semantic_96.test.js, execute()). */
const WITHOUT_BROWSER = [
    /^the plugin usePercentPi setting is "([01])"$/,
    /^I enter latex "(.*)" into the MathQuill field for "ans1"$/,
    /^the tex2max output for latex "(.*)" in variableMode "([^"]+)" is evaluated$/,
    /^the STACK input for "ans1" is set to "(.*)" by an external script$/,
    /^the (underlying STACK input for "ans1"|tex2max result) should (be|contain|not contain) "(.*)"$/,
    /^the MathQuill field for "ans1" should contain LaTeX containing "(.*)"$/,
];

/**
 * The instances that need a browser: a step the Jest re-execution cannot run.
 *
 * @returns {Object[]} Instances.
 */
function browserInstances() {
    const all = ['tex2max_conversion.feature', 'editor_rendering.feature', 'multiline_editor.feature']
        .flatMap((f) => instances(f));
    return all.filter((inst) => inst.steps.some((s) => !WITHOUT_BROWSER.some((re) => re.test(s))));
}

const INSTANCES = browserInstances();

/**
 * Set the site's activation mode; returns the previous one.
 *
 * @param {string} mode 0..3.
 * @returns {string} Previous mode.
 */
function siteMode(mode) {
    return execFileSync('php', [path.join(__dirname, 'editor-switch.php'), mode]).toString().trim();
}

/** The STACK input of the algebraic question, and of the load quiz's first textarea. */
const ANS1 = 'input[name$=":1_ans1"]';
const TEXTAREA = 'textarea[data-stack-input-type="textarea"]';

/**
 * A fresh attempt of a quiz (one in progress is finished first).
 *
 * @param {import('@playwright/test').Page} page Student page.
 * @param {string} cmid Course module id.
 * @returns {Promise<string>} Attempt id.
 */
async function freshAttempt(page, cmid) {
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
    await page.locator('.que.stack').first().waitFor({timeout: 60000});
    await page.waitForLoadState('load');
    await page.waitForTimeout(1500);
    return new URL(page.url()).searchParams.get('attempt');
}

/**
 * The editor's LaTeX of the input and the input's value.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} selector STACK input.
 * @returns {Promise<Object>} {latex, empty, value}.
 */
function state(page, selector) {
    return page.evaluate((sel) => {
        const input = document.querySelector(sel);
        let wrap = input ? input.previousElementSibling : null;
        while (wrap && !wrap.classList.contains('sme-input-wrap')) {
            wrap = wrap.previousElementSibling;
        }
        const editable = wrap && wrap.querySelector('.mq-editable-field');
        const root = wrap && wrap.querySelector('.mq-root-block');
        return {
            latex: editable ? window.MathQuill.getInterface(2)(editable).latex() : null,
            empty: root ? root.classList.contains('mq-empty') : null,
            value: input ? input.value : null,
        };
    }, selector);
}

/**
 * The editor of the algebraic input, emptied and focused.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<void>}
 */
async function focusEmptyField(page) {
    const field = page.locator(`.sme-input-wrap:has(+ ${ANS1}) .mq-editable-field, .que:has(${ANS1}) .mq-editable-field`).first();
    await field.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
}

/**
 * Execute one instance, step by step. Every step must be implemented.
 *
 * @param {import('@playwright/test').Browser} browser Browser.
 * @param {Object} inst Instance.
 * @returns {Promise<number>} Number of assertions executed.
 */
async function run(browser, inst) {
    const ctx = {page: null, multiline: inst.feature === 'multiline_editor.feature', attempt: null, checks: 0,
        mode: null};
    const cmid = () => env(ctx.multiline ? 'SME_LOAD_CMID' : 'SME_FROZEN_CMID');
    const ensurePage = async() => {
        if (!ctx.page) {
            ctx.page = await openPage(browser);
            await loginAs(ctx.page, STUDENT, env('SME_USER_PASS'));
        }
        return ctx.page;
    };
    const start = async() => {
        const page = await ensurePage();
        ctx.attempt = await freshAttempt(page, cmid());
        return page;
    };
    const question = () => ctx.page.locator(`.que:has(${TEXTAREA})`).first();
    const rows = () => question().locator('.sme-equiv-row');
    const lines = async() => (await ctx.page.locator(TEXTAREA).first().inputValue()).replace(/\r\n?/g, '\n')
        .split('\n').join('|');
    // The feature backgrounds (tex2max, multi-line) log in and start an attempt before every scenario.
    if (inst.feature !== 'editor_rendering.feature') {
        await start();
        if (ctx.multiline) {
            // One empty line to start from, written the way an external script writes (#77).
            await ctx.page.evaluate((sel) => {
                const area = document.querySelector(sel);
                area.value = '';
                area.dispatchEvent(new Event('change'));
            }, TEXTAREA);
            await expect(rows()).toHaveCount(1, {timeout: 10000});
        }
    }
    try {
        for (const step of inst.steps) {
            let m;
            const page = ctx.page;
            if ((m = step.match(/^the plugin enabled mode is set to "([0-3])"$/))) {
                const previous = siteMode(m[1]);
                ctx.mode = ctx.mode === null ? previous : ctx.mode;
            } else if ((m = step.match(/^the STACK question "ans1" in "[^"]+" has editor disabled$/))) {
                // The author's way: the question's configuration page, "enabled" unchecked.
                const admin = await openPage(browser);
                await loginAs(admin, env('SME_ADMIN_USER'), env('SME_ADMIN_PASS'));
                await open(admin, `/local/stackmatheditor/configure.php?cmid=${env('SME_FROZEN_CMID')}&qbeid=${env('SME_FROZEN_QBE')}`);
                await admin.locator('input[type="checkbox"][name="enabled"]').uncheck();
                await admin.getByRole('button', {name: 'Save configuration'}).click();
                await admin.waitForLoadState('domcontentloaded');
                await closePage(admin);
                ctx.disabled = true;
            } else if (/^I log in as "student1"$/.test(step)) {
                await ensurePage();
            } else if (/^I (start the STACK MathQuill quiz attempt|am on the STACK MathQuill quiz attempt for) "[^"]+"$/.test(step)) {
                await start();
            } else if ((m = step.match(/^I have previously answered "(.*)" in the quiz "[^"]+"$/))) {
                // An answer the attempt stored: typed into STACK's input, the page saved by leaving it.
                const p = await start();
                await p.evaluate(([sel, v]) => {
                    const input = document.querySelector(sel);
                    input.value = v;
                    input.dispatchEvent(new Event('change'));
                }, [ANS1, m[1]]);
                await p.waitForTimeout(500);
                // The page's own "Finish attempt ..." submits the form: the answer is stored.
                await Promise.all([p.waitForURL(/summary\.php/, {timeout: 60000}), p.locator('#mod_quiz-next-nav').click()]);
            } else if (/^I return to the quiz attempt page$/.test(step)) {
                await open(page, `/mod/quiz/attempt.php?attempt=${ctx.attempt}&cmid=${cmid()}`);
                await page.locator('.que.stack').first().waitFor({timeout: 60000});
                await page.waitForTimeout(1500);
            } else if (/^I navigate to the next question and back$/.test(step)) {
                // One question on one page: "next" is the summary page, "back" the attempt page.
                await open(page, `/mod/quiz/attempt.php?attempt=${ctx.attempt}&cmid=${cmid()}`);
                await page.locator('.que.stack').first().waitFor({timeout: 60000});
                await Promise.all([page.waitForURL(/summary\.php/, {timeout: 60000}), page.locator('#mod_quiz-next-nav').click()]);
                await open(page, `/mod/quiz/attempt.php?attempt=${ctx.attempt}&cmid=${cmid()}`);
                await page.locator('.que.stack').first().waitFor({timeout: 60000});
                await page.waitForTimeout(1500);
            } else if ((m = step.match(/^I should (not )?see the class "([a-z-]+)"$/))) {
                if (m[1]) {
                    await page.waitForTimeout(2500);
                    await expect(page.locator('.' + m[2]), step).toHaveCount(0);
                } else {
                    await expect(page.locator('.' + m[2]).first(), step).toBeVisible({timeout: 60000});
                }
                ctx.checks++;
            } else if (/^I should not see the original STACK input field$/.test(step)) {
                // The Behat step's own rule (behat_local_stackmatheditor.php at 5251061^): an input
                // counts as hidden when it is not displayed, invisible, off-screen or clipped to 1 px.
                await page.locator('.sme-mq-container').first().waitFor({timeout: 60000});
                const shown = await page.evaluate(() => Array.from(document.querySelectorAll('.que.stack input[type="text"]'))
                    .filter((el) => {
                        const style = window.getComputedStyle(el);
                        if (style.display === 'none' || style.visibility === 'hidden') {
                            return false;
                        }
                        const rect = el.getBoundingClientRect();
                        return !(rect.left + rect.width < 1 || (rect.width <= 1 && rect.height <= 1));
                    }).map((el) => el.name));
                expect(shown, step).toEqual([]);
                ctx.checks++;
            } else if (/^the MathQuill editor is visible for "ans1"$/.test(step)) {
                await expect(page.locator('.sme-mq-container').first(), step).toBeVisible({timeout: 60000});
                ctx.checks++;
            } else if ((m = step.match(/^I (?:type|press the keys) "(.*)" into the MathQuill field for "ans1"$/))) {
                await focusEmptyField(page);
                await page.keyboard.type(m[1]);
                await page.waitForTimeout(400);
            } else if ((m = step.match(/^I click the toolbar button with title "(.*)"$/))) {
                await page.locator('.mq-editable-field').first().click();
                await page.locator(`.sme-toolbar [title="${m[1]}"], .sme-toolbar [aria-label="${m[1]}"]`).first().click();
                await page.waitForTimeout(400);
            } else if ((m = step.match(/^I enter latex "(.*)" into the MathQuill field for "ans1"$/))) {
                // MathQuill's write() API, as the Behat step did.
                await page.evaluate(([sel, latex]) => {
                    const input = document.querySelector(sel);
                    let wrap = input.previousElementSibling;
                    while (wrap && !wrap.classList.contains('sme-input-wrap')) {
                        wrap = wrap.previousElementSibling;
                    }
                    const mq = window.MathQuill.getInterface(2)(wrap.querySelector('.mq-editable-field'));
                    mq.latex('');
                    mq.write(latex);
                    mq.blur();
                }, [ANS1, m[1]]);
                await page.waitForTimeout(400);
            } else if ((m = step.match(/^the STACK input for "ans1" is set to "(.*)" by an external script$/))) {
                await page.evaluate(([sel, v]) => {
                    const input = document.querySelector(sel);
                    input.value = v;
                    input.dispatchEvent(new Event('change'));
                }, [ANS1, m[1]]);
                await page.waitForTimeout(400);
            } else if ((m = step.match(/^the underlying STACK input for "ans1" should (be|contain|not contain) "(.*)"$/))) {
                const want = m[2];
                const how = m[1];
                await expect.poll(async() => {
                    const v = (await state(page, ANS1)).value;
                    if (how === 'be') {
                        return v === want;
                    }
                    return v.includes(want) === (how === 'contain');
                }, {message: step, timeout: 5000}).toBe(true);
                ctx.checks++;
            } else if ((m = step.match(/^the hidden input "ans1" should contain "(.*)"$/))) {
                await expect.poll(async() => (await state(page, ANS1)).value, {message: step, timeout: 5000}).toContain(m[1]);
                ctx.checks++;
            } else if (/^the hidden input "ans1" should contain a non-empty Maxima value$/.test(step)) {
                await expect.poll(async() => (await state(page, ANS1)).value, {message: step, timeout: 5000}).not.toBe('');
                ctx.checks++;
            } else if ((m = step.match(/^the MathQuill field for "ans1" should contain LaTeX containing "(.*)"$/))) {
                await expect.poll(async() => (await state(page, ANS1)).latex, {message: step, timeout: 5000}).toContain(m[1]);
                ctx.checks++;
            } else if (/^the MathQuill field for "ans1" should not be empty$/.test(step)) {
                await expect.poll(async() => (await state(page, ANS1)).empty, {message: step, timeout: 10000}).toBe(false);
                ctx.checks++;
            } else if ((m = step.match(/^I focus row (\d+) of the multiline MathQuill editor for "ans1"$/))) {
                await rows().nth(Number(m[1]) - 1).locator('.mq-editable-field').first().click();
                await page.keyboard.press('End');
            } else if ((m = step.match(/^I type "(.*)"$/))) {
                await page.keyboard.type(m[1]);
                await page.waitForTimeout(200);
            } else if ((m = step.match(/^I press the (enter|backspace|delete|up) key$/))) {
                const copied = ctx.multiline && m[1] === 'enter' ? (await lines()).split('|') : null;
                await page.keyboard.press({enter: 'Enter', backspace: 'Backspace', delete: 'Delete', up: 'ArrowUp'}[m[1]]);
                await page.waitForTimeout(250);
                if (copied) {
                    // #130 revises the frozen contract of #23 for the textarea: Enter opens a copy
                    // of the line it was pressed in, right below it. Checked here; then the copy
                    // is emptied (Ctrl+A, Backspace - the documented way to an empty line), which
                    // is the empty new line the frozen scenario goes on from.
                    const at = await rows().evaluateAll((all) => all.findIndex((r) => r.classList.contains('sme-equiv-row-active')));
                    const expected = [...copied.slice(0, at), copied[at - 1], ...copied.slice(at)].join('|');
                    await expect.poll(lines, {message: `${step} (#130: a copy of row ${at})`, timeout: 5000}).toBe(expected);
                    await page.keyboard.press('Control+a');
                    await page.keyboard.press('Backspace');
                    await expect.poll(lines, {message: `${step} (#130: the copy emptied)`, timeout: 5000})
                        .toBe([...copied.slice(0, at), '', ...copied.slice(at)].join('|'));
                    ctx.revised = (ctx.revised || 0) + 1;
                    ctx.checks++;
                }
            } else if ((m = step.match(/^the multiline MathQuill editor for "ans1" should have (\d+) rows$/))) {
                await expect(rows(), step).toHaveCount(Number(m[1]), {timeout: 5000});
                ctx.checks++;
            } else if ((m = step.match(/^the lines of the underlying STACK input for "ans1" should be "(.*)"$/))) {
                await expect.poll(lines, {message: step, timeout: 5000}).toBe(m[1]);
                ctx.checks++;
            } else {
                throw new Error(`Step without an implementation (${inst.feature}:${inst.line}): ${step}`);
            }
        }
    } finally {
        if (ctx.mode !== null) {
            siteMode(ctx.mode);
        }
        if (ctx.disabled) {
            execFileSync('php', ['-r', `define('CLI_SCRIPT', true); require('${path.join(__dirname, '..', '..', '..', '..',
                'config.php')}'); $DB->delete_records('local_stackmatheditor', ['cmid' => ${Number(env('SME_FROZEN_CMID'))}]);`]);
        }
        if (ctx.page) {
            await closePage(ctx.page);
        }
    }
    return ctx.checks;
}

/**
 * The server-side helper of the configuration scenarios.
 *
 * @param {...string} args Command and arguments.
 * @returns {string} Output.
 */
function frozenConfig(...args) {
    return execFileSync('php', [path.join(__dirname, 'frozen-config.php'), ...args]).toString().trim();
}

/**
 * The names the feature used for its own fixture, and the seeded ones they stand for.
 *
 * @returns {Object} {from: to}.
 */
const NAMES = () => ({'Test Quiz': 'SME Frozen Behat Quiz', 'My STACK Q': 'SME Frozen Behat Quiz Q1',
    'Q1': 'SME Frozen Behat Quiz Q1'});
const named = (text) => text.replace(/Test Quiz|My STACK Q|\bQ1\b/g, (name) => NAMES()[name]);

/**
 * Execute one instance of configure_toolbar.feature, step by step (teacher, then whoever the
 * scenario logs in as). Every step must be implemented.
 *
 * @param {import('@playwright/test').Browser} browser Browser.
 * @param {Object} inst Instance.
 * @returns {Promise<number>} Number of assertions executed.
 */
async function runConfigure(browser, inst) {
    const cmid = env('SME_FROZEN_CMID');
    const qbe = env('SME_FROZEN_QBE');
    const ctx = {checks: 0, mode: null, pages: []};
    const login = async(user, pass) => {
        const page = await openPage(browser);
        ctx.pages.push(page);
        if (user) {
            await loginAs(page, user, pass);
        }
        return page;
    };
    // Background: "I log in as teacher1".
    let page = await login('sme_teacher', env('SME_USER_PASS'));
    const configure = (extra) => `/local/stackmatheditor/configure.php?cmid=${cmid}${extra || ''}`;
    const groupState = (label, deselect) => page.evaluate(([g, d]) => {
        const select = document.querySelector('#id_groups, select[name="groups[]"], select[name="groups"]');
        if (!select) {
            return 'no-select';
        }
        for (const option of select.options) {
            if (option.text.indexOf(g) !== -1) {
                if (d) {
                    option.selected = false;
                    return 'ok';
                }
                return option.selected ? 'selected' : 'deselected';
            }
        }
        return 'not-found';
    }, [label, deselect]);
    try {
        for (const raw of inst.steps) {
            const step = raw;
            let m;
            if (/^a STACK question( "[^"]+")? exists in quiz "Test Quiz"$/.test(step)) {
                // The seeded quiz holds one STACK question (the feature's fixture).
                continue;
            } else if ((m = step.match(/^the plugin enabled mode is set to "([0-3])"$/))) {
                const previous = siteMode(m[1]);
                ctx.mode = ctx.mode === null ? previous : ctx.mode;
            } else if ((m = step.match(/^I am on the "Test Quiz" "mod_quiz > (Edit|View)" page$/))) {
                await open(page, m[1] === 'Edit' ? `/mod/quiz/edit.php?cmid=${cmid}` : `/mod/quiz/view.php?id=${cmid}`);
            } else if (/^I should see "[^"]+" in the quiz navigation select$/.test(step)) {
                // The Behat step's rule: an option of the navigation jump select, or a link, to configure.php.
                const found = await page.locator('form[action*="jumpto.php"] select[name="jump"] option[value*="/local/stackmatheditor/configure.php"], '
                    + 'a[href*="/local/stackmatheditor/configure.php"]').count();
                expect(found, step).toBeGreaterThan(0);
                ctx.checks++;
            } else if (/^I navigate to the STACK MathQuill quiz configuration$/.test(step)) {
                const option = page.locator('form[action*="jumpto.php"] select[name="jump"] option[value*="/local/stackmatheditor/configure.php"]');
                const link = page.locator('a[href*="/local/stackmatheditor/configure.php"]');
                const target = (await option.count()) ? await option.first().getAttribute('value')
                    : await link.first().getAttribute('href');
                await page.goto(new URL(target, page.url()).toString());
                await page.waitForLoadState('load');
            } else if ((m = step.match(/^I should (not )?see "(.*)"$/))) {
                const text = named(m[2]);
                if (m[1]) {
                    await expect(page.locator('body'), step).not.toContainText(text);
                } else {
                    await expect(page.locator('body'), step).toContainText(text);
                }
                ctx.checks++;
            } else if ((m = step.match(/^I click the MathQuill configure icon next to "([^"]+)"$/))) {
                const name = named(m[1]);
                // The Behat step's XPath: the icon inside an element that names the question.
                await page.locator(`xpath=//a[contains(@class,"sme-configure-edit-link")][ancestor::*[contains(., "${name}")]]`)
                    .first().click();
                await page.waitForLoadState('load');
            } else if ((m = step.match(/^I am on the STACK MathQuill quiz configuration page for "Test Quiz"( with return URL "(.*)"| with question "(.*)")?$/))) {
                let extra = '';
                if (m[2] !== undefined) {
                    extra = '&returnurl=' + encodeURIComponent(m[2]);
                } else if (m[3] !== undefined) {
                    extra = '&qbeid=' + (m[3] === 'stack' ? qbe : '999999999');
                }
                await page.goto(new URL(configure(extra), env('SME_BASE_URL')).toString());
                await page.waitForLoadState('load');
            } else if ((m = step.match(/^I am on the MathQuill configuration page for question "([^"]+)" in "Test Quiz"$/))) {
                await open(page, configure(`&qbeid=${qbe}`));
            } else if ((m = step.match(/^I deselect the "([^"]+)" toolbar group$/))) {
                expect(await groupState(m[1], true), step).toBe('ok');
            } else if ((m = step.match(/^the "([^"]+)" toolbar group should be deselected$/))) {
                expect(await groupState(m[1], false), step).toBe('deselected');
                ctx.checks++;
            } else if ((m = step.match(/^the quiz-level config has "([^"]+)" enabled$/))) {
                expect(frozenConfig('enable-group', cmid, m[1])).toBe('ok');
            } else if ((m = step.match(/^the question-level config for "([^"]+)" should override the quiz default$/))) {
                expect(frozenConfig('has-override', qbe), step).toBe('1');
                ctx.checks++;
            } else if ((m = step.match(/^I press "([^"]+)"$/))) {
                await Promise.all([page.waitForLoadState('load'),
                    page.getByRole('button', {name: m[1], exact: true}).or(page.getByRole('link', {name: m[1], exact: true})).first().click()]);
                await page.waitForLoadState('load');
            } else if (/^I reload the page$/.test(step)) {
                await page.reload();
            } else if ((m = step.match(/^I should (not )?see a checkbox with id "([^"]+)"$/))) {
                await expect(page.locator(`#${m[2]}[type="checkbox"]`), step).toHaveCount(m[1] ? 0 : 1);
                ctx.checks++;
            } else if ((m = step.match(/^the checkbox "([^"]+)" should be (checked|unchecked)$/))) {
                await expect(page.locator(`#${m[1]}`), step).toBeChecked({checked: m[2] === 'checked'});
                ctx.checks++;
            } else if ((m = step.match(/^I should be on the quiz (view|edit) page of "Test Quiz"$/))) {
                await page.waitForLoadState('load');
                const url = new URL(page.url());
                const want = m[1] === 'edit' ? ['/mod/quiz/edit.php', 'cmid'] : ['/mod/quiz/view.php', 'id'];
                expect([url.pathname.endsWith(want[0]), url.searchParams.get(want[1])], step).toEqual([true, String(cmid)]);
                ctx.checks++;
            } else if (/^I log out$/.test(step)) {
                page = await login(null);
            } else if (/^I log in as "student1"$/.test(step)) {
                page = await login(STUDENT, env('SME_USER_PASS'));
            } else if ((m = step.match(/^the STACK MathQuill quiz configuration page for "Test Quiz" with question "(.*)" is denied to me$/))) {
                await page.goto(new URL(configure('&qbeid=' + (m[1] === 'stack' ? qbe : '999999999')), env('SME_BASE_URL')).toString());
                const text = await page.locator('body').innerText();
                expect(text.includes('do not currently have permissions'), step).toBe(true);
                expect(text.includes('Cannot resolve the question'), step).toBe(false);
                ctx.checks++;
            } else {
                throw new Error(`Step without an implementation (${inst.feature}:${inst.line}): ${step}`);
            }
        }
    } finally {
        if (ctx.mode !== null) {
            siteMode(ctx.mode);
        }
        frozenConfig('reset', cmid);
        for (const p of ctx.pages) {
            await closePage(p);
        }
    }
    return ctx.checks;
}

const CONFIGURE = instances('configure_toolbar.feature');

test.describe('#96: the removed Behat scenarios that need a browser, run from the frozen feature files', () => {
    test.beforeAll(() => {
        requireFixture(test, Number(process.env.SME_FROZEN_CMID || 0), 'the frozen Behat quiz (SME_FROZEN_CMID)');
        requireFixture(test, Number(process.env.SME_LOAD_CMID || 0), 'the load quiz (SME_LOAD_CMID)');
    });

    test.afterAll(async() => {
        await closeLeftovers();
    });

    test('the split agrees with the Jest re-execution: 18 instances need a browser', () => {
        // tex2max 7 (keys typed), editor_rendering 7, multiline 4 - the numbers behat_semantic_96
        // prints for its browser-only part.
        const count = (f) => INSTANCES.filter((i) => i.feature === f).length;
        expect([count('tex2max_conversion.feature'), count('editor_rendering.feature'), count('multiline_editor.feature')])
            .toEqual([7, 7, 4]);
    });

    test('configure_toolbar.feature: all 14 instances are run here', () => {
        expect(CONFIGURE.length).toBe(14);
    });

    for (const inst of CONFIGURE) {
        test(`${inst.feature}:${inst.line} ${inst.title}${inst.example ? ' [' + inst.example + ']' : ''}`, async({browser}) => {
            const checks = await runConfigure(browser, inst);
            expect(checks).toBeGreaterThan(0);
            test.info().annotations.push({type: 'behat-steps', description: inst.steps.join(' | ')});
        });
    }

    for (const inst of INSTANCES) {
        test(`${inst.feature}:${inst.line} ${inst.title}${inst.example ? ' [' + inst.example + ']' : ''}`, async({browser}) => {
            const checks = await run(browser, inst);
            // Every instance asserts something of its own.
            expect(checks).toBeGreaterThan(0);
            test.info().annotations.push({type: 'behat-steps', description: inst.steps.join(' | ')});
        });
    }
});
