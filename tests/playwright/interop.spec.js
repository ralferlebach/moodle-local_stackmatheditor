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
 * #102 / #103 / #104: STACK's own widgets keep working next to the editor.
 *
 * Real STACK questions in a real quiz - STACK's documented sample questions for JSXGraph bindings,
 * GeoGebra, Parsons proofs and grids, reveal, adapt and STACK-JS, plus one question with an input
 * of every STACK type. Each scenario is played twice by a student: once with the editor switched
 * off for the whole site (no editor script on the page) and once with it on. Both runs do the same
 * things with the widgets themselves: drag JSXGraph points and sliders with the mouse, move GeoGebra
 * points through the applet, drag Parsons items, type into the native fields.
 *
 * For every answer field of the page, in both runs:
 * - foreign fields (string, json, numerical, geogebra, Parsons, matrix, ...) keep no editor and stay
 *   native; algebraic and units fields get one when the editor is on;
 * - what the field held before the Check is what the request sends, and what the question engine
 *   stores (attempt-state.php), and what the page shows again after the reload;
 * - the values a widget wrote are the same with the editor on as with it off.
 * Where a widget writes into an algebraic field (JSXGraph bind_point, GeoGebra watch, STACK-JS), the
 * editor shows the value; where the student types into such an editor, the widget follows
 * (JSXGraph two-way binding).
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const AxeBuilder = require('@axe-core/playwright').default;
const {env, loginAs, open, openPage, closePage, closeLeftovers, requireFixture, submitAllAndFinish,
    moodleJsReady, checkReady} = require('./helpers');

test.describe.configure({mode: 'serial', timeout: 300000});

const MODES = {off: '0', on: '1'};

/**
 * Switch the editor for the whole site; returns the previous mode.
 *
 * @param {string} mode '0' - '3'.
 * @returns {string} Previous mode.
 */
function siteMode(mode) {
    return execFileSync('php', [__dirname + '/editor-switch.php', mode]).toString().trim();
}

/**
 * What the question engine stored for a user's latest attempt, keyed "slot:name".
 *
 * @param {string} user Username.
 * @param {string} cmid Quiz.
 * @returns {Object} Stored values.
 */
function stored(user, cmid) {
    const state = JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', user, cmid]).toString());
    const out = {};
    Object.entries(state.slots || {}).forEach(([slot, s]) => Object.entries(s.vars).forEach(([name, value]) => {
        out[`${slot}:${name}`] = value;
    }));
    return out;
}

/**
 * What the question engine graded per slot for a user's latest attempt.
 *
 * @param {string} user Username.
 * @param {string} cmid Quiz.
 * @returns {Object} By slot: {state, fraction}.
 */
function grades(user, cmid) {
    const state = JSON.parse(execFileSync('php', [__dirname + '/attempt-state.php', user, cmid]).toString());
    const out = {};
    Object.entries(state.slots || {}).forEach(([slot, s]) => {
        out[slot] = {state: s.state, fraction: s.fraction};
    });
    return out;
}

/**
 * Finish the open attempt: "Submit all and finish", so that STACK grades every question.
 *
 * @param {import('@playwright/test').Page} page Page on the attempt.
 * @param {string} cmid Quiz.
 * @returns {Promise<void>}
 */
async function finishAttempt(page, cmid) {
    const id = new URL(page.url()).searchParams.get('attempt');
    await open(page, `/mod/quiz/summary.php?attempt=${id}&cmid=${cmid}`);
    await submitAllAndFinish(page);
}

/**
 * Whether a form field name is an answer field: q<usage>:<slot>_<name>, not a validation echo,
 * a sequence check, a button or Moodle's language marker.
 *
 * @param {string} name Field name.
 * @returns {?string} Key "slot:name", or null.
 */
function answerKey(name) {
    const m = /^q\d+:(\d+)_(.+)$/.exec(name || '');
    if (!m || /^-|_val$|^:|^step_lang$/.test(m[2])) {
        return null;
    }
    return `${m[1]}:${m[2]}`;
}

const lines = (value) => String(value).replace(/\r\n?/g, '\n');

/**
 * Every answer field on the page: value, type, element and whether the editor took it.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<Object>} By key.
 */
async function pageFields(page) {
    const list = await page.evaluate(() => Array.from(document.querySelectorAll(
        '#responseform input[name], #responseform textarea[name], #responseform select[name]'))
        .filter((el) => !['hidden', 'submit', 'button', 'checkbox', 'radio'].includes(el.type)
            || el.getAttribute('data-stack-input-type'))
        .map((el) => ({
            name: el.name,
            value: el.value,
            type: el.getAttribute('data-stack-input-type'),
            editor: el.getAttribute('data-sme-init') === '1',
            wrapped: !!el.closest('.sme-input-wrap'),
        })));
    const out = {};
    list.forEach((f) => {
        const key = answerKey(f.name);
        if (key) {
            out[key] = {...f, value: lines(f.value)};
        }
    });
    return out;
}

/**
 * The answer fields of a request body, keyed "slot:name".
 *
 * @param {import('@playwright/test').Request} request Request.
 * @returns {Object} Values.
 */
function postedFields(request) {
    const body = request.postData() || '';
    const type = request.headers()['content-type'] || '';
    const boundary = (type.match(/boundary=(.+)$/) || [])[1];
    const out = {};
    const add = (name, value) => {
        const key = answerKey(name);
        if (key) {
            out[key] = lines(value);
        }
    };
    if (boundary) {
        body.split('--' + boundary).forEach((part) => {
            const m = part.match(/name="([^"]+)"\r\n\r\n([\s\S]*)\r\n$/);
            if (m) {
                add(m[1], m[2]);
            }
        });
    } else {
        for (const [name, value] of new URLSearchParams(body)) {
            add(name, value);
        }
    }
    return out;
}

/**
 * Open a fresh attempt of a quiz: finish a running one first.
 *
 * @param {import('@playwright/test').Page} page Student page.
 * @param {string} cmid Quiz.
 * @returns {Promise<void>}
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
    // Moodle 5.3 loads modules of its own after the load event. A click before they are there cuts them
    // off, and Firefox reports that as script errors before the navigation begins (run of 29.12.2026).
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', {name: /Attempt quiz|Re-attempt quiz/}).click();
    const start = page.getByRole('button', {name: /Start attempt/});
    if (await start.count()) {
        await start.click();
    }
    await page.waitForURL(/attempt\.php/);
    await moodleJsReady(page);
}

/**
 * Wait until the page is built: the editors when they are on, STACK's widgets always.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} mode 'on' | 'off'.
 * @param {number} frames Number of widget iframes the page has.
 * @returns {Promise<void>}
 */
async function settled(page, mode, frames) {
    if (mode === 'on') {
        await page.locator('.sme-toggle-input').first().waitFor({state: 'attached', timeout: 60000});
    }
    await expect(page.locator('#responseform iframe')).toHaveCount(frames, {timeout: 60000});
    await page.waitForTimeout(1500);
}

/**
 * Hold STACK's validation requests from now on, as on a CAS that takes longer than the student: an
 * answer that arrives between the press and the release of the mouse button moves the Check button
 * away from the pointer, and there is no click (#170). For the scenarios that check at once.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<Function>} Lets the held requests go.
 */
async function holdValidations(page) {
    let release;
    const released = new Promise((resolve) => {
        release = resolve;
    });
    await page.route('**/lib/ajax/service.php*', async(route) => {
        if (/qtype_stack_validate_input/.test(route.request().postData() || '')) {
            await released;
        }
        // A request held while the page was left is gone.
        await route.continue().catch(() => null);
    });
    return release;
}

/**
 * Submit the page and return the request: the Check button of a slot, or - slot 0 - the quiz
 * navigation's "Finish attempt ..." button, which posts the same form. Afterwards the attempt page
 * is open again. The click waits until STACK's validations are in (checkReady). Where a test checks at
 * once on purpose, holdValidations() keeps the page still during the click.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} slot Slot, or 0.
 * @param {boolean} [immediate=false] Click without waiting for STACK's validations.
 * @returns {Promise<import('@playwright/test').Request>} POST request.
 */
async function check(page, slot, immediate = false) {
    const attemptUrl = page.url();
    const button = slot
        ? page.locator(`.que:has([name$=":${slot}_-submit"]) [type="submit"][name$="-submit"]`)
        : page.locator('#mod_quiz-next-nav');
    if (!immediate) {
        await checkReady(page, button);
    }
    const requested = page.waitForRequest((r) => r.method() === 'POST' && /processattempt\.php/.test(r.url()),
        {timeout: 60000});
    const navigated = page.waitForNavigation({waitUntil: 'domcontentloaded', timeout: 90000});
    await button.click();
    const request = await requested;
    await navigated;
    if (!slot) {
        await open(page, attemptUrl);
    }
    return request;
}

/**
 * Type into the editor of an algebraic field (editor on) or into the field itself (editor off).
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} mode 'on' | 'off'.
 * @param {string} key "slot:name".
 * @param {string} text Keys.
 * @returns {Promise<void>}
 */
async function typeAlgebraic(page, mode, key, text) {
    const [slot, name] = key.split(':');
    const sel = `[name$=":${slot}_${name}"]`;
    if (mode === 'on') {
        await page.evaluate((selector) => {
            document.querySelectorAll('[data-sme-test-target]').forEach((e) => e.removeAttribute('data-sme-test-target'));
            window.wrapOf(document.querySelector(selector)).setAttribute('data-sme-test-target', '1');
        }, sel);
        // A Parsons block on the page takes the focus on the first click into the page - with
        // the editor off as well (a native field loses it the same way). Click until the editor
        // has it, as a student would.
        for (let i = 0; i < 3; i += 1) {
            await page.locator('[data-sme-test-target] .sme-mq-container').click();
            await page.waitForTimeout(300);
            if (await page.evaluate(() => !!document.activeElement.closest('[data-sme-test-target]'))) {
                break;
            }
        }
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Backspace');
        await page.keyboard.type(text);
    } else {
        await page.locator(sel).fill(text);
        await page.locator(sel).dispatchEvent('change');
    }
    await page.waitForTimeout(600);
}

/**
 * The LaTeX the editor of an algebraic field shows.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {string} key "slot:name".
 * @returns {Promise<string>} LaTeX, or '' without an editor.
 */
function editorLatex(page, key) {
    const [slot, name] = key.split(':');
    return page.evaluate(([s, n]) => {
        const wrap = window.wrapOf(document.querySelector(`[name$=":${s}_${n}"]`));
        const field = wrap && wrap.querySelector('.mq-editable-field');
        return field ? window.MathQuill.getInterface(2)(field).latex() : '';
    }, [slot, name]);
}

/**
 * The common contract of one run: fields, request, store, reload.
 *
 * @param {Object} r Run record {before, posted, stored, reloaded}.
 * @param {string} mode 'on' | 'off'.
 * @param {string[]} supported Keys that get an editor when it is on.
 * @param {Function} [same] Normalises a value for the reload comparison (a widget that writes its
 *     field again on load, as JSXGraph's bindings do, may round differently).
 * @param {string[]} [flushed] Keys whose editor was typed into right before the submit: the editor
 *     writes them in the submit itself, so the field held the older value a moment before.
 */
function expectContract(r, mode, supported, same = (v) => v, flushed = []) {
    Object.entries(r.before).forEach(([key, f]) => {
        const should = mode === 'on' && supported.includes(key);
        expect(f.editor, `${key} (${f.type}) editor in mode ${mode}`).toBe(should);
        expect(f.wrapped, `${key} wrapped`).toBe(false);
    });
    Object.entries(r.before).filter(([key]) => !flushed.includes(key)).forEach(([key, f]) => {
        // The submit sends what the field held.
        expect(r.posted[key], `${key} (${f.type}) sent`).toBe(f.value);
        // The question engine stored it (an empty field is not stored).
        if (f.value !== '') {
            expect(lines(r.stored[key]), `${key} (${f.type}) stored`).toBe(f.value);
        }
        // The reloaded page shows it again.
        expect(same(r.reloaded[key] ? r.reloaded[key].value : null), `${key} (${f.type}) after reload`)
            .toBe(same(f.value));
    });
}

/**
 * Compare the foreign fields of both runs: the editor changes none of them.
 *
 * @param {Object} runs {off, on}.
 * @param {string[]} supported Keys the editor takes.
 * @param {string[]} [exclude] Keys whose values legitimately differ.
 */
function expectSameForeign(runs, supported, exclude = []) {
    Object.keys(runs.off.before).filter((k) => !supported.includes(k) && !exclude.includes(k)).forEach((key) => {
        expect(runs.on.posted[key], `${key} with the editor on and off`).toBe(runs.off.posted[key]);
    });
}

/**
 * Play one scenario in one mode: fresh attempt, act, Check, reload.
 *
 * @param {import('@playwright/test').Browser} browser Browser.
 * @param {Object} s Scenario {user, cmid, frames, act(page, mode), slot, afterReload?}.
 * @param {string} mode 'on' | 'off'.
 * @returns {Promise<Object>} Run record.
 */
async function play(browser, s, mode) {
    const previous = siteMode(MODES[mode]);
    const page = await openPage(browser);
    await page.addInitScript(() => {
        // The editor of an input is the .sme-input-wrap the editor inserted right before it.
        window.wrapOf = (input) => {
            let el = input ? input.previousElementSibling : null;
            while (el && !el.classList.contains('sme-input-wrap')) {
                el = el.previousElementSibling;
            }
            return el;
        };
    });
    const collected = collectErrors(page);
    const errors = collected.errors;
    for (const pattern of s.block || []) {
        // A widget whose script or content cannot load, as behind a blocking CSP or proxy.
        await page.route(pattern, (route) => route.abort('blockedbyclient'));
    }
    try {
        await loginAs(page, s.user, env('SME_USER_PASS'));
        await freshAttempt(page, s.cmid);
        await settled(page, mode, s.frames);
        if (mode === 'off') {
            await expect(page.locator('.sme-toggle-input, .sme-mq-container')).toHaveCount(0);
        }
        const release = s.immediate ? await holdValidations(page) : () => null;
        const notes = (await s.act(page, mode)) || {};
        if (!s.immediate) {
            await page.waitForTimeout(800);
        }
        const before = await pageFields(page);
        const request = await check(page, s.slot, s.immediate);
        release();
        const posted = postedFields(request);
        const storedvalues = stored(s.user, s.cmid);
        await settled(page, mode, s.frames);
        const reloaded = await pageFields(page);
        const after = s.afterReload ? await s.afterReload(page, mode) : null;
        // The editor raises no script error; errors of a widget deliberately blocked are STACK's.
        const pageErrors = errors.filter((e) => !(s.blockedErrors && s.blockedErrors.test(e)));
        if (pageErrors.length) {
            await test.info().attach(`page-errors-${mode}.json`,
                {body: JSON.stringify(collected.log, null, 1), contentType: 'application/json'});
        }
        expect(pageErrors, 'no script error on the page: ' + JSON.stringify(pageErrors)).toEqual([]);
        // STACK grades every question: the result is compared between the runs, not only the fields.
        await finishAttempt(page, s.cmid);
        const graded = grades(s.user, s.cmid);
        return {before, posted, stored: storedvalues, reloaded, notes, after, graded};
    } finally {
        siteMode(previous);
        await page.context().close();
    }
}

/**
 * Collect the page's script errors, apart from those raised while the page is being left.
 *
 * Firefox reports a script or module load that a navigation (a Check, a reload) aborts as an
 * error of the page that is unloading ("Script error for ...", "error loading dynamically imported
 * module"); Chromium does not. Such errors are kept apart (unloading), not counted as errors of
 * the page the test checks.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Object} {errors: Array<string>, unloading: Array<string>}.
 */
function collectErrors(page) {
    const out = {errors: [], unloading: [], log: []};
    let leaving = false;
    const t0 = Date.now();
    // What happened when, for the diagnosis of an error (attached when one is counted): page
    // loads, failed requests with their frame, console errors and the errors themselves.
    const note = (what, data) => out.log.push(Object.assign({t: Date.now() - t0, what, leaving}, data));
    page.on('request', (r) => {
        if (r.isNavigationRequest() && r.frame() === page.mainFrame()) {
            leaving = true;
            note('navigation', {url: r.url(), method: r.method()});
        }
    });
    page.on('domcontentloaded', () => {
        leaving = false;
        note('domcontentloaded', {url: page.url()});
    });
    page.on('load', () => note('load', {url: page.url()}));
    page.on('requestfailed', (r) => note('requestfailed', {url: r.url(), type: r.resourceType(),
        failure: r.failure() ? r.failure().errorText : null, frame: r.frame() ? r.frame().url() : null}));
    page.on('console', (m) => {
        if (m.type() === 'error') {
            note('console', {text: m.text(), location: m.location()});
        }
    });
    page.on('pageerror', (e) => {
        note('pageerror', {message: e.message, stack: e.stack});
        (leaving ? out.unloading : out.errors).push(e.message);
    });
    return out;
}

/**
 * Round the decimals in a value to six places: JSXGraph's bindings serialise the restored board
 * again on load, with a different floating-point tail.
 *
 * @param {?string} value Value.
 * @returns {?string} Rounded.
 */
const rounded = (value) => (value === null ? null
    : value.replace(/-?\d+\.\d+(e-?\d+)?/g, (n) => String(Math.round(parseFloat(n) * 1e6) / 1e6)));

// ---------------------------------------------------------------------------------------------
// JSXGraph (STACK's binding demo): drag with the mouse, read the board.

/**
 * The n-th widget iframe of the form, scrolled into view.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} n Index.
 * @returns {Promise<Object>} {frame, box}.
 */
async function widgetFrame(page, n) {
    const handle = page.locator('#responseform iframe').nth(n);
    // To the middle of the viewport: at an edge, Moodle's sticky footer or header would take the
    // mouse events of a drag.
    await handle.evaluate((el) => el.scrollIntoView({block: 'center', behavior: 'instant'}));
    await page.waitForTimeout(200);
    const frame = await (await handle.elementHandle()).contentFrame();
    return {frame, box: await handle.boundingBox()};
}

/**
 * Drag a draggable JSXGraph object (point or slider handle) of a board by a pixel offset.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} n Board (iframe) index.
 * @param {number|string} pick Index among the board's draggable objects, or 'inner': the one
 *     with the most room to the board's edges (a board that places its points at random can put one under its
 *     own navigation bar or coordinate label, where no pointer reaches it).
 * @param {number} dx Pixels right.
 * @param {number} dy Pixels down.
 * @param {number} [pause] Milliseconds to wait after the drop (0: none, for fast changes).
 * @returns {Promise<void>}
 */
async function dragJsx(page, n, pick, dx, dy, pause = 500) {
    // A drag the object did not follow - the pointer came down next to it because the page or
    // the frame still moved after the measurement - is not a student's drag. It is measured and
    // done again (at most twice), and recorded as an annotation of the test: the scenario's
    // assertions then judge a board that was really dragged. (#103; in the 5.3 matrix of
    // 2026120801 all three fast drags of the custom board missed: its random point 0 lay under the
    // board's navigation bar. Such a board is now dragged at a point clear of the edges.)
    let moved = false;
    for (let attempt = 1; attempt <= 3; attempt++) {
        const first = await widgetFrame(page, n);
        await first.frame.waitForFunction(() => window.JXG && Object.keys(window.JXG.boards).length > 0, null,
            {timeout: 30000});
        // Measured again once the board exists (#103): while it is built, the page above it can
        // still move - the editor's toolbars are typeset late, other frames load - and a drag at
        // the position measured before lands next to the point.
        const {frame, box} = await widgetFrame(page, n);
        const draggable = (i) => {
            const board = Object.values(window.JXG.boards)[0];
            const objects = board.objectsList.filter((o) => ['point', 'glider', 'slider'].includes(o.elType)
                && o.isDraggable && o.visPropCalc && o.visPropCalc.visible);
            const rect = board.containerObj.getBoundingClientRect();
            // How far a point is from the edges and from the navigation bar at the bottom.
            const room = ({coords: {scrCoords: [, x, y]}}) => Math.min(x, rect.width - x, y, rect.height - 20 - y);
            const index = i === 'inner'
                ? objects.reduce((best, o, k) => (room(o) > room(objects[best]) ? k : best), 0) : i;
            const o = objects[index];
            return {x: rect.left + o.coords.scrCoords[1], y: rect.top + o.coords.scrCoords[2],
                wx: o.X(), wy: o.Y(), count: objects.length, index};
        };
        const at = await frame.evaluate(draggable, pick);
        await page.mouse.move(box.x + at.x, box.y + at.y);
        await page.mouse.down();
        await page.mouse.move(box.x + at.x + dx, box.y + at.y + dy, {steps: pause ? 10 : 3});
        await page.mouse.up();
        // The same object again: which one has the most room can be another one after the drag.
        const now = await frame.evaluate(draggable, at.index);
        if (now.wx !== at.wx || now.wy !== at.wy) {
            moved = true;
            break;
        }
        test.info().annotations.push({type: 'jsx-drag-missed',
            description: `board ${n}, object ${pick}, attempt ${attempt}: the object did not move`
                + ` (at ${Math.round(at.x)},${Math.round(at.y)} of the board, ${at.count} draggable objects)`});
        await page.waitForTimeout(500);
    }
    // Three drags the object never followed: no student's drag happened, and the scenario's
    // assertions would judge an untouched board. That is the failure, named as such (PW-4).
    expect(moved, `board ${n}, object ${pick}: the drag moved the object`).toBe(true);
    if (pause) {
        await page.waitForTimeout(pause);
    }
}

/**
 * Coordinates of a board's draggable objects.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} n Board index.
 * @returns {Promise<number[][]>} [[x, y], ...].
 */
async function jsxPoints(page, n) {
    const {frame} = await widgetFrame(page, n);
    await frame.waitForFunction(() => window.JXG && Object.keys(window.JXG.boards).length > 0, null, {timeout: 30000});
    return frame.evaluate(() => Object.values(window.JXG.boards)[0].objectsList
        .filter((o) => ['point', 'glider', 'slider'].includes(o.elType) && o.isDraggable)
        .map((o) => [Math.round(o.X() * 1000) / 1000, Math.round(o.Y() * 1000) / 1000]));
}

/**
 * The value of a board's first slider.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} n Board index.
 * @returns {Promise<number>} Value.
 */
async function jsxSlider(page, n) {
    const {frame} = await widgetFrame(page, n);
    await frame.waitForFunction(() => window.JXG && Object.keys(window.JXG.boards).length > 0, null, {timeout: 30000});
    return frame.evaluate(() => Object.values(window.JXG.boards)[0].objectsList
        .filter((o) => o.elType === 'slider')[0].Value());
}

// ---------------------------------------------------------------------------------------------
// GeoGebra: the applet's own API inside STACK's iframe.

/**
 * Run a function with the GeoGebra API of the n-th widget iframe.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {number} n Iframe index.
 * @param {Function} fn (api, arg) => value, evaluated in the iframe.
 * @param {*} arg Argument.
 * @returns {Promise<*>} Result.
 */
async function ggb(page, n, fn, arg) {
    const {frame} = await widgetFrame(page, n);
    // STACK names the applet "applet": GeoGebra registers its API as window.applet.
    await frame.waitForFunction(() => window.applet && typeof window.applet.exists === 'function'
        && window.applet.exists('A'), null, {timeout: 90000});
    return frame.evaluate(`(${fn.toString()})(window.applet, ${JSON.stringify(arg)})`);
}

// ---------------------------------------------------------------------------------------------

test.describe('STACK widgets next to the editor (#102, #103, #104)', () => {
    test.afterAll(async() => {
        await closeLeftovers();
    });

    test('every STACK input type: only algebraic and units get an editor; nothing foreign changes', async({browser}) => {
        requireFixture(test, Number(env('SME_INTEROP_TYPES_CMID', '0')) > 0, 'SME Interop Types Quiz');
        const supported = ['1:ans1', '1:ans9'];
        const scenario = {
            user: 'sme_student14',
            cmid: env('SME_INTEROP_TYPES_CMID'),
            frames: 0,
            // STACK shows no Check button on this question; the navigation submits the form.
            slot: 0,
            act: async(page, mode) => {
                const q = (n) => page.locator(`[name$=":1_${n}"]`);
                await q('ans2').fill('hello world');
                await expect(q('ans2')).toBeFocused();
                await q('ans3').fill('2.5');
                await q('ans4').fill('c');
                await q('ans5').fill('{"a":[1,2],"b":"x^2"}');
                await q('ans6').fill('my notes: x^2');
                await q('ans7_sub_0_0').fill('1');
                await q('ans7_sub_0_1').fill('2');
                await q('ans7_sub_1_0').fill('3');
                await q('ans7_sub_1_1').fill('4');
                await q('ans8').fill('1 2\n3 4');
                await q('ans10').selectOption('true');
                await q('ans11').fill('Ünïcödé £ ∫ <b>x</b> & "q" \\ 2*x\nsecond line');
                await q('ans12').fill('[1,2]');
                await q('ans12').press('Tab');
                await typeAlgebraic(page, mode, '1:ans1', 'x^2');
                if (mode === 'on') {
                    // Focus moved into the editor and back: the foreign field keeps what was typed.
                    await expect(q('ans2')).toHaveValue('hello world');
                }
            },
        };
        const runs = {off: await play(browser, scenario, 'off'), on: await play(browser, scenario, 'on')};
        expectContract(runs.off, 'off', supported);
        expectContract(runs.on, 'on', supported);
        expectSameForeign(runs, supported);
        expect(runs.on.posted['1:ans1']).toBe(runs.off.posted['1:ans1']);
        expect(runs.on.posted['1:ans11']).toBe('Ünïcödé £ ∫ <b>x</b> & "q" \\ 2*x\nsecond line');
        expect(Object.keys(runs.on.before).length).toBeGreaterThanOrEqual(14);
        // STACK grades the same answers the same way.
        expect(runs.on.graded).toEqual(runs.off.graded);
    });

    test('JSXGraph bindings: points, sliders, pairs, lists, groups and a custom binding', async({browser}) => {
        requireFixture(test, Number(env('SME_INTEROP_JSX_CMID', '0')) > 0, 'SME Interop JSXGraph Quiz');
        const supported = ['bp', 'bs', 'dp', 'dpr', 'dpd', 'p1', 'p2', 'poly', 'p1b', 'p2b', 'polyb'].map((n) => `1:${n}`);
        const scenario = {
            user: 'sme_student15',
            cmid: env('SME_INTEROP_JSX_CMID'),
            frames: 6,
            slot: 1,
            act: async(page, mode) => {
                const value = (n) => page.locator(`[name$=":1_${n}"]`).inputValue();
                const notes = {};
                // bind_point: a drag writes the point into the algebraic field ...
                await dragJsx(page, 0, 0, 40, -30);
                notes.dragged = await value('bp');
                expect(notes.dragged).toMatch(/^\[-?[\d.]+,-?[\d.]+\]$/);
                if (mode === 'on') {
                    // ... and the editor shows it.
                    expect(await editorLatex(page, '1:bp')).toMatch(/\d/);
                }
                // ... and typing into the field (the editor, when on) moves the point: two-way.
                await typeAlgebraic(page, mode, '1:bp', '[2,-1]');
                await page.waitForTimeout(800);
                notes.typed = (await jsxPoints(page, 0))[0];
                // bind_slider. Nothing has the focus before the drag (the editor of bp had it
                // from the typing above; a pointer on the board does not take it away).
                await page.evaluate(() => document.activeElement && document.activeElement.blur());
                await dragJsx(page, 1, 0, 30, 0);
                // #103 AK13: a drag on the board does not hand the focus to an editor.
                notes.focusInEditor = await page.evaluate(() => !!(document.activeElement
                    && document.activeElement.closest('.sme-input-wrap')));
                // #103 AK02: a negative value with a decimal point, typed: the slider follows.
                await typeAlgebraic(page, mode, '1:bs', '-1.35');
                await page.waitForTimeout(800);
                notes.slider = await jsxSlider(page, 1);
                // bind_point_dual, bind_point_relative, bind_point_direction on one pair.
                await dragJsx(page, 2, 0, 25, 25);
                // bind_point twice and bind_list_of on a triangle: move the third, unbound corner.
                await dragJsx(page, 3, 2, -20, 20);
                // The same with define_group: moving one corner fills every bound field.
                await dragJsx(page, 4, 2, -20, 20);
                // custom_bind with its own serializer, into a string field. Its ten points are
                // random: a point clear of the board's edges and navigation bar is dragged (PW-4;
                // point 0 could lie under the navigation bar, as in the fast-drag case). The
                // binding writes in the board's frame; STACK-JS carries the value to the page's
                // field by message - that arrival is what is waited for, not a fixed time.
                await dragJsx(page, 5, 'inner', 30, 30);
                await expect.poll(() => value('custom'), {message: 'the custom binding wrote its value', timeout: 10000})
                    .not.toBe('');
                notes.custom = await value('custom');
                return notes;
            },
            afterReload: async(page) => ({bp: (await jsxPoints(page, 0))[0], dual: await jsxPoints(page, 2),
                slider: await jsxSlider(page, 1)}),
        };
        const runs = {off: await play(browser, scenario, 'off'), on: await play(browser, scenario, 'on')};
        for (const mode of ['off', 'on']) {
            const r = runs[mode];
            expectContract(r, mode, supported, rounded);
            expect(r.notes.focusInEditor, `no editor took the focus during the drag (${mode})`).toBe(false);
            expect(r.notes.slider, `typed -1.35 moves the slider (${mode})`).toBeCloseTo(-1.35, 6);
            expect(r.posted['1:bs'], `the slider value is sent with its decimal point (${mode})`).toBe('-1.35');
            expect(r.after.slider, `the reload restores the slider (${mode})`).toBeCloseTo(-1.35, 6);
            expect(r.notes.typed, `typing [2,-1] moves the point (${mode})`).toEqual([2, -1]);
            expect(r.before['1:bp'].value).toBe('[2,-1]');
            ['bs', 'dp', 'dpr', 'dpd', 'poly', 'p1b', 'p2b', 'polyb', 'custom'].forEach((n) => {
                expect(r.before[`1:${n}`].value, `${n} filled by its binding (${mode})`).not.toBe('');
            });
            // define_group: the untouched corners' fields were filled too; without a group they stay empty.
            expect(r.before['1:p1'].value).toBe('');
            expect(r.before['1:p2'].value).toBe('');
            // The reload restores the board from the stored fields.
            expect(r.after.bp).toEqual([2, -1]);
        }
        // A mouse drag lands on a slightly different sub-pixel in each layout, so the numbers of a
        // dragged object differ in their decimals; their format - what the binding wrote and STACK
        // receives - is the same with the editor on and off, the custom string included. What was
        // typed is exactly the same.
        const shape = (v) => (v === undefined ? v : v.replace(/-?\d+(\.\d+)?(e-?\d+)?/g, 'N'));
        Object.keys(runs.off.before).forEach((key) => {
            expect(shape(runs.on.posted[key]), `${key} on = off (format)`).toBe(shape(runs.off.posted[key]));
        });
        expect(runs.on.posted['1:bp']).toBe(runs.off.posted['1:bp']);
        expect(runs.on.graded).toEqual(runs.off.graded);
    });

    test('GeoGebra: set, watch and remember on two boards; the answer built from set is graded right', async({browser}) => {
        requireFixture(test, Number(env('SME_INTEROP_GGB_CMID', '0')) > 0, 'SME Interop GeoGebra Quiz');
        const supported = ['1:ans1', '2:ans1', '2:A', '3:ans1'];
        const scenario = {
            user: 'sme_student16',
            cmid: env('SME_INTEROP_GGB_CMID'),
            frames: 2,
            slot: 3,
            act: async(page, mode) => {
                // set: STACK's random gradient m and intercept c are in the applet.
                const set1 = await ggb(page, 0, (api) => [api.getValue('m'), api.getValue('c')]);
                const set2 = await ggb(page, 1, (api) => [api.getValue('m'), api.getValue('c')]);
                // A line perpendicular to y = m x + c, with negative coordinates: gradient -1/m.
                await ggb(page, 0, (api, m) => {
                    api.setCoords('A', -2, 4);
                    api.setCoords('B', -2 + m, 3);
                }, set1[0]);
                await ggb(page, 1, (api, m) => {
                    api.setCoords('A', 1, 3);
                    api.setCoords('B', 1 + m, 2);
                }, set2[0]);
                await page.waitForTimeout(1500);
                const value = (k) => page.locator(`[name$=":${k.replace(':', '_')}"]`).inputValue();
                const notes = {set1, set2, q1: await value('1:ans1'), q2: await value('2:ans1'), q2a: await value('2:A'),
                    r1: await value('1:remember'), r2: await value('2:remember')};
                if (mode === 'on') {
                    notes.latex = await editorLatex(page, '2:A');
                    notes.latex1 = await editorLatex(page, '1:ans1');
                }
                await typeAlgebraic(page, mode, '3:ans1', 'a+b');
                return notes;
            },
            afterReload: async(page) => ({
                q1: await ggb(page, 0, (api) => [api.getXcoord('A'), api.getYcoord('A'), api.getXcoord('B'), api.getValue('m')]),
                q2: await ggb(page, 1, (api) => [api.getXcoord('B'), api.getYcoord('B')]),
            }),
        };
        const runs = {off: await play(browser, scenario, 'off'), on: await play(browser, scenario, 'on')};
        for (const mode of ['off', 'on']) {
            const r = runs[mode];
            expectContract(r, mode, supported);
            const [m1, c1] = r.notes.set1;
            const [m2] = r.notes.set2;
            // set: the question variables of the attempt (rand_with_step(1,3,1)) arrived in the applet.
            [m1, c1, m2].forEach((v) => expect([1, 2, 3], `set value ${v} (${mode})`).toContain(v));
            // watch: the gradient (a number) and a point (a list) arrived in the fields.
            expect(parseFloat(r.notes.q1), `watched number (${mode})`).toBeCloseTo(-1 / m1, 4);
            expect(parseFloat(r.notes.q2), `watched number, board 2 (${mode})`).toBeCloseTo(-1 / m2, 4);
            expect(r.notes.q2a, `watched point (${mode})`).toMatch(/^\[\s*1(\.0+)?\s*,\s*3(\.0+)?\s*\]$/);
            // remember: JSON kept by GeoGebra in a string and in a geogebra input.
            expect(r.notes.r1).toMatch(/^\{.*"A".*\}$/);
            expect(r.notes.r2).toMatch(/^\{.*"B".*\}$/);
            // The reload restores the remembered points; set gives the same variant again.
            expect(r.after.q1).toEqual([-2, 4, -2 + m1, m1]);
            expect(r.after.q2).toEqual([1 + m2, 2]);
            // STACK grades the line built from the set values as right, in both questions.
            expect(r.graded['1'].fraction, `board 1 graded (${mode})`).toBe(1);
            expect(r.graded['2'].fraction, `board 2 graded (${mode})`).toBe(1);
            expect(r.graded['3'].fraction).toBe(0);
        }
        expect(runs.on.notes.latex).toMatch(/1.*3/);
        expect(runs.on.notes.latex1).toMatch(/\d/);
        expect(runs.on.posted['3:ans1']).toBe(runs.off.posted['3:ans1']);
        // The random variant differs between the two attempts; what is compared is the grading.
        ['1', '2', '3'].forEach((slot) => expect(runs.on.graded[slot]).toEqual(runs.off.graded[slot]));
    });

    // #102 AK04/AK05: values that must arrive unchanged - floats, negative coordinates, the empty
    // state, a remember string with several objects - through Check, reload and continuing the
    // attempt later; and the applet's own late write (watch polls about every 300 ms) wins over a
    // value typed into the same field just before: the editor shows it and no old flush of the
    // editor puts the typed value back.
    test('GeoGebra values: floats, negatives, empty, several remembered objects; late polling wins; continue',
        async({browser}) => {
            requireFixture(test, Number(env('SME_INTEROP_GGB_CMID', '0')) > 0, 'SME Interop GeoGebra Quiz');
            const user = 'sme_student28';
            const cmid = env('SME_INTEROP_GGB_CMID');
            const value = (page, k) => page.locator(`[name$=":${k.replace(':', '_')}"]`).inputValue();
            const runs = {};
            for (const mode of ['off', 'on']) {
                const previous = siteMode(MODES[mode]);
                const page = await openPage(browser);
                await page.addInitScript(() => {
                    window.wrapOf = (input) => {
                        let el = input ? input.previousElementSibling : null;
                        while (el && !el.classList.contains('sme-input-wrap')) {
                            el = el.previousElementSibling;
                        }
                        return el;
                    };
                });
                const errors = collectErrors(page).errors;
                try {
                    await loginAs(page, user, env('SME_USER_PASS'));
                    await freshAttempt(page, cmid);
                    await settled(page, mode, 2);
                    await ggb(page, 0, () => true);
                    await ggb(page, 1, () => true);
                    const r = {mode};
                    // Empty state: nothing moved yet - what the fields hold is what a Check sends.
                    r.empty = {r1: await value(page, '1:remember'), r2: await value(page, '2:remember')};

                    const [m1] = await ggb(page, 0, (api) => [api.getValue('m')]);
                    const [m2] = await ggb(page, 1, (api) => [api.getValue('m')]);
                    // A value typed into the watched field first ...
                    await typeAlgebraic(page, mode, '1:ans1', '7');
                    // ... then the applet moves (floats, negative coordinates): its watch writes later.
                    await ggb(page, 0, (api, m) => {
                        api.setCoords('A', -1.25, 3.5);
                        api.setCoords('B', -1.25 + 0.5 * m, 3);
                    }, m1);
                    await ggb(page, 1, (api, m) => {
                        api.setCoords('A', 0.75, -2.25);
                        api.setCoords('B', 0.75 + m, -3.25);
                    }, m2);
                    await page.waitForTimeout(1500);
                    r.fields = {q1: await value(page, '1:ans1'), q2a: await value(page, '2:A'),
                        r1: await value(page, '1:remember'), r2: await value(page, '2:remember')};
                    if (mode === 'on') {
                        r.latex1 = await editorLatex(page, '1:ans1');
                    }
                    // What the field holds now is what is sent.
                    const request = await check(page, 1);
                    r.posted = postedFields(request);
                    r.stored = stored(user, cmid);
                    await settled(page, mode, 2);
                    r.reloaded = {q1: await value(page, '1:ans1'), r1: await value(page, '1:remember'),
                        r2: await value(page, '2:remember')};
                    // Continue later: away to the quiz page, "Continue your attempt".
                    await open(page, `/mod/quiz/view.php?id=${cmid}`);
                    await page.getByRole('button', {name: /Continue your attempt|Continue the last attempt/}).click();
                    await page.waitForURL(/attempt\.php/);
                    await moodleJsReady(page);
                    await settled(page, mode, 2);
                    r.continued = {
                        q1: await value(page, '1:ans1'), r1: await value(page, '1:remember'),
                        board1: await ggb(page, 0, (api) => [api.getXcoord('A'), api.getYcoord('A'), api.getYcoord('B')]),
                        board2: await ggb(page, 1, (api) => [api.getXcoord('A'), api.getYcoord('A'), api.getYcoord('B')]),
                    };
                    r.m = [m1, m2];
                    expect(errors, 'no script error').toEqual([]);
                    await finishAttempt(page, cmid);
                    r.graded = grades(user, cmid);
                    runs[mode] = r;
                } finally {
                    siteMode(previous);
                    await page.context().close();
                }
            }
            await test.info().attach('ggb-values', {body: JSON.stringify(runs, null, 2), contentType: 'application/json'});
            for (const mode of ['off', 'on']) {
                const r = runs[mode];
                const [m1] = r.m;
                // The applet's late write won over the typed 7, in the field and in the editor.
                expect(parseFloat(r.fields.q1), `watched gradient after the typed value (${mode})`).toBeCloseTo(-1 / m1, 4);
                expect(r.fields.q1).not.toBe('7');
                if (mode === 'on') {
                    expect(r.latex1).not.toBe('7');
                    expect(r.latex1).toMatch(/\d/);
                }
                // Floats and negative coordinates of a watched point, unchanged.
                expect(r.fields.q2a).toMatch(/^\[\s*0\.75\s*,\s*-2\.25\s*\]$/);
                // remember with several objects: A and B, with their float coordinates.
                const rem1 = JSON.parse(r.fields.r1);
                expect(Object.keys(rem1).sort()).toEqual(['A', 'B']);
                expect(JSON.stringify(rem1.A)).toMatch(/-1\.25/);
                expect(JSON.stringify(rem1.A)).toMatch(/3\.5/);
                // Sent, stored, reloaded and continued exactly as the fields held them.
                expect(r.posted['1:ans1']).toBe(r.fields.q1);
                expect(r.posted['1:remember']).toBe(r.fields.r1);
                expect(r.posted['2:remember']).toBe(r.fields.r2);
                expect(r.stored['1:ans1']).toBe(r.fields.q1);
                expect(r.stored['1:remember']).toBe(r.fields.r1);
                expect(r.reloaded).toEqual({q1: r.fields.q1, r1: r.fields.r1, r2: r.fields.r2});
                expect(r.continued.q1).toBe(r.fields.q1);
                expect(r.continued.r1).toBe(r.fields.r1);
                expect(r.continued.board1).toEqual([-1.25, 3.5, 3]);
                expect(r.continued.board2).toEqual([0.75, -2.25, -3.25]);
                // The empty state was empty (nothing remembered before the first move).
                expect(r.empty.r1).toBe('');
                // Both boards graded right: the perpendicular line was built from the set values.
                expect(r.graded['1'].fraction).toBe(1);
                expect(r.graded['2'].fraction).toBe(1);
            }
        });

    test('GeoGebra angles in radians on two local boards; a question part removed and put back', async({browser}) => {
        // #102 AK04: an angle object of the applet (radians), moved through the applet's own API,
        // reaches STACK's field as GeoGebra writes it and is sent, stored, reloaded and graded so.
        // AK06: two boards and an editor on one page; the algebraic question's part leaves the
        // page and comes back (as a re-rendered fragment does) - one editor, one registration,
        // one value sent. The applet is a local file in the question (no geogebra.org material).
        requireFixture(test, Number(env('SME_INTEROP_GGB_ANGLE_CMID', '0')) > 0, 'SME Interop GeoGebra Angle Quiz');
        const user = 'sme_student28';
        const cmid = env('SME_INTEROP_GGB_ANGLE_CMID');
        const value = (page, k) => page.locator(`[name$=":${k.replace(':', '_')}"]`).inputValue();
        const registrations = (page) => page.evaluate(() => new Promise((resolve) => {
            window.require(['local_stackmatheditor/stack_bridge'], (bridge) => resolve(bridge.registeredCount()));
        }));
        const runs = {};
        for (const mode of ['off', 'on']) {
            const previous = siteMode(MODES[mode]);
            const page = await openPage(browser);
            await page.addInitScript(() => {
                window.wrapOf = (input) => {
                    let el = input ? input.previousElementSibling : null;
                    while (el && !el.classList.contains('sme-input-wrap')) {
                        el = el.previousElementSibling;
                    }
                    return el;
                };
            });
            const errors = collectErrors(page).errors;
            try {
                await loginAs(page, user, env('SME_USER_PASS'));
                await freshAttempt(page, cmid);
                await settled(page, mode, 2);
                await ggb(page, 0, () => true);
                await ggb(page, 1, () => true);
                const r = {mode};
                r.initial = await ggb(page, 0, (api) => [api.getValue('phi')]);
                // Board 1: B to (1, 1) - pi/4. Board 2: B to (-1, 1) - 3pi/4.
                await ggb(page, 0, (api) => api.setCoords('B', 1, 1));
                await ggb(page, 1, (api) => api.setCoords('B', -1, 1));
                await page.waitForTimeout(1500);
                r.applet = [(await ggb(page, 0, (api) => [api.getValue('phi')]))[0],
                    (await ggb(page, 1, (api) => [api.getValue('phi')]))[0]];
                r.fields = {p1: await value(page, '1:phi'), p2: await value(page, '2:phi'),
                    r1: await value(page, '1:remember')};

                // The algebraic question's part leaves the page and comes back.
                if (mode === 'on') {
                    r.regBefore = await registrations(page);
                }
                await page.evaluate(() => {
                    const que = document.querySelector('.que:has([name$=":3_ans1"])');
                    const parent = que.parentNode;
                    const next = que.nextSibling;
                    que.remove();
                    return new Promise((resolve) => setTimeout(() => {
                        parent.insertBefore(que, next);
                        resolve();
                    }, 300));
                });
                await page.waitForTimeout(800);
                if (mode === 'on') {
                    r.editors3 = await page.locator('.que:has([name$=":3_ans1"]) .sme-mq-container').count();
                    r.regAfter = await registrations(page);
                }
                await typeAlgebraic(page, mode, '3:ans1', 'a*b');
                r.fields.a3 = await value(page, '3:ans1');

                const request = await check(page, 1);
                r.posted = postedFields(request);
                r.postedNames = (request.postData() || '').split(/name="([^"]+)"/).filter((x, i) => i % 2 === 1)
                    .filter((n) => /:3_ans1$/.test(n)).length;
                r.stored = stored(user, cmid);
                await settled(page, mode, 2);
                r.reloaded = {p1: await value(page, '1:phi'), p2: await value(page, '2:phi')};
                r.reloadedApplet = (await ggb(page, 0, (api) => [api.getValue('phi')]))[0];
                expect(errors, 'no script error').toEqual([]);
                await finishAttempt(page, cmid);
                r.graded = grades(user, cmid);
                runs[mode] = r;
            } finally {
                siteMode(previous);
                await page.context().close();
            }
        }
        await test.info().attach('ggb-angle', {body: JSON.stringify(runs, null, 2), contentType: 'application/json'});
        for (const mode of ['off', 'on']) {
            const r = runs[mode];
            // GeoGebra's angle value is radians: pi/4 and 3pi/4.
            expect(r.applet[0]).toBeCloseTo(Math.PI / 4, 6);
            expect(r.applet[1]).toBeCloseTo(3 * Math.PI / 4, 6);
            // What the watch wrote is a number in radians (not degrees), unchanged by the editor.
            expect(parseFloat(r.fields.p1), `phi 1 (${mode})`).toBeCloseTo(Math.PI / 4, 4);
            expect(parseFloat(r.fields.p2), `phi 2 (${mode})`).toBeCloseTo(3 * Math.PI / 4, 4);
            expect(JSON.parse(r.fields.r1)).toHaveProperty('B');
            // Sent, stored and reloaded exactly as the fields held them; the applet restores it.
            expect(r.posted['1:phi']).toBe(r.fields.p1);
            expect(r.posted['2:phi']).toBe(r.fields.p2);
            expect(r.stored['1:phi']).toBe(r.fields.p1);
            expect(r.stored['2:phi']).toBe(r.fields.p2);
            expect(r.reloaded).toEqual({p1: r.fields.p1, p2: r.fields.p2});
            expect(r.reloadedApplet).toBeCloseTo(Math.PI / 4, 6);
            // The part that left and came back: one field sent, with what was typed afterwards.
            expect(r.postedNames).toBe(1);
            expect(r.posted['3:ans1'].replace(/\s/g, '')).toBe(r.fields.a3.replace(/\s/g, ''));
            expect(r.fields.a3.replace(/\s/g, '')).toMatch(/^a\*?b$/);
            if (mode === 'on') {
                expect(r.editors3, 'one editor after the part came back').toBe(1);
                expect(r.regAfter, 'no second flush registration').toBe(r.regBefore);
            }
            // Board 1 right (pi/4), board 2 not (3pi/4): STACK graded the radians it received.
            expect(r.graded['1'].fraction).toBe(1);
            expect(r.graded['2'].fraction).toBe(0);
        }
        // Editor on and off: the same values, the same grades.
        expect(runs.on.posted['1:phi']).toBe(runs.off.posted['1:phi']);
        expect(runs.on.graded).toEqual(runs.off.graded);
    });

    // Only GeoGebra: when JSXGraph's script cannot load, STACK's own Check does not submit the
    // page (STACK 4.13.1, with the editor off as well), so there is nothing of the editor to test.
    test('GeoGebra that cannot load (blocked geogebra.org): the editor still works and sends', async({browser}) => {
        requireFixture(test, Number(env('SME_INTEROP_GGB_CMID', '0')) > 0, 'SME Interop GeoGebra Quiz');
        const blocked = [
            {
                user: 'sme_student16',
                cmid: env('SME_INTEROP_GGB_CMID'),
                frames: 2,
                slot: 3,
                block: ['**/*geogebra.org/**'],
                supported: ['1:ans1', '2:ans1', '2:A', '3:ans1'],
                // Slots 1 and 2 have a random gradient per attempt; slot 3 is fixed.
                gradedSlots: ['3'],
                act: async(page, mode) => {
                    await typeAlgebraic(page, mode, '1:ans1', '-0.5');
                    await typeAlgebraic(page, mode, '3:ans1', 'a+b');
                },
            },
        ];
        for (const scenario of blocked) {
            scenario.blockedErrors = /GGBApplet|JXG|stack_jxg|geogebra|Failed to load|net::/i;
            const runs = {off: await play(browser, scenario, 'off'), on: await play(browser, scenario, 'on')};
            for (const mode of ['off', 'on']) {
                expectContract(runs[mode], mode, scenario.supported);
            }
            Object.keys(runs.off.before).forEach((key) => {
                expect(runs.on.posted[key], `${key} on = off with the widget blocked`).toBe(runs.off.posted[key]);
            });
            (scenario.gradedSlots || Object.keys(runs.off.graded)).forEach((slot) => {
                expect(runs.on.graded[slot], `slot ${slot} graded the same`).toEqual(runs.off.graded[slot]);
            });
        }
    });

    test('JSXGraph that cannot load (blocked library): the editor still works and sends (#103 AK12)', async({browser}) => {
        // STACK serves JSXGraph and its binding code itself (corsscripts); a site whose CSP or
        // proxy refuses them leaves the boards empty. The editor does not reach into the sandboxed
        // frames, needs nothing from them, and the rest of the page works and is graded as
        // without the editor.
        requireFixture(test, Number(env('SME_INTEROP_JSX_LIST_CMID', '0')) > 0, 'SME Interop JSXGraph List Quiz');
        const scenario = {
            user: 'sme_student29',
            cmid: env('SME_INTEROP_JSX_LIST_CMID'),
            frames: 2,
            slot: 2,
            block: [/jsxgraphcore|stackjsxgraph/],
            // Every input of the page is algebraic and gets an editor, the bound ones too.
            supported: ['1:mix', '2:ans1', '3:pm', '3:pq', '3:pl'],
            gradedSlots: ['2'],
            blockedErrors: /JXG|stack_jxg|jsxgraph|Failed to load|net::/i,
            act: async(page, mode) => {
                await typeAlgebraic(page, mode, '2:ans1', 'a+b');
            },
        };
        const runs = {off: await play(browser, scenario, 'off'), on: await play(browser, scenario, 'on')};
        for (const mode of ['off', 'on']) {
            expectContract(runs[mode], mode, scenario.supported);
            // The bound inputs stay empty: nothing is invented for a board that never ran.
            ['1:mix', '3:pm', '3:pq', '3:pl'].forEach((key) => {
                expect(runs[mode].posted[key] || '', `${key} empty with the board blocked (${mode})`).toBe('');
            });
        }
        Object.keys(runs.off.before).forEach((key) => {
            expect(runs.on.posted[key], `${key} on = off with the widget blocked`).toBe(runs.off.posted[key]);
        });
        expect(runs.on.graded['2'], 'slot 2 graded the same').toEqual(runs.off.graded['2']);
    });

    test('JSXGraph frames that go away after a drag: the editor keeps the value, works and sends (#103 AK12)',
        async({browser}) => {
            // The frame lifecycle: STACK's board frames are removed from the page after the student
            // dragged a point (a script of the author, a policy or an extension that kills frames).
            // The editor holds no reference into the frames, raises no error, keeps what the board
            // wrote and goes on working; nothing is invented for the boards that never wrote. The
            // blocked-library case above is the board that never starts.
            requireFixture(test, Number(env('SME_INTEROP_JSX_CMID', '0')) > 0, 'SME Interop JSXGraph Quiz');
            const supported = ['bp', 'bs', 'dp', 'dpr', 'dpd', 'p1', 'p2', 'poly', 'p1b', 'p2b', 'polyb'].map((n) => `1:${n}`);
            const scenario = {
                user: 'sme_jsx_csp',
                cmid: env('SME_INTEROP_JSX_CMID'),
                frames: 6,
                slot: 1,
                immediate: true,
                // STACK-JS (stackjsvle.js) keeps the removed frames in its table and posts every
                // later change of a bound input to them: "Cannot read properties of null (reading
                // 'postMessage')" in Chromium, "can't access property "postMessage",
                // IFRAMES[tgt].contentWindow is null" in Firefox - with the editor off as well.
                // STACK's error, not the editor's (finding in the completion matrix); these two
                // wordings of that one error and nothing else are accepted.
                blockedErrors: new RegExp('^(?:Cannot read properties of null \\(reading \'postMessage\'\\)'
                    + '|can\'t access property "postMessage", IFRAMES\\[tgt\\]\\.contentWindow is null)$'),
                act: async(page, mode) => {
                    const value = (n) => page.locator(`[name$=":1_${n}"]`).inputValue();
                    await dragJsx(page, 0, 0, 40, -30);
                    const dragged = await value('bp');
                    expect(dragged).toMatch(/^\[-?[\d.]+,-?[\d.]+\]$/);
                    await page.locator('#responseform iframe').evaluateAll((frames) => frames.forEach((f) => f.remove()));
                    await expect(page.locator('#responseform iframe')).toHaveCount(0);
                    await page.waitForTimeout(500);
                    expect(await value('bp'), `the dragged value stays (${mode})`).toBe(dragged);
                    if (mode === 'on') {
                        expect(await editorLatex(page, '1:bp')).toMatch(/\d/);
                    }
                    await typeAlgebraic(page, mode, '1:bs', '-1.35');
                    await page.waitForTimeout(800);
                    return {dragged};
                },
            };
            const runs = {off: await play(browser, scenario, 'off'), on: await play(browser, scenario, 'on')};
            for (const mode of ['off', 'on']) {
                const r = runs[mode];
                expectContract(r, mode, supported);
                expect(r.posted['1:bp'], `what the board wrote is sent (${mode})`).toBe(r.notes.dragged);
                expect(r.posted['1:bs']).toBe('-1.35');
                ['dp', 'dpr', 'dpd', 'poly', 'p1b', 'p2b', 'polyb'].forEach((n) => {
                    expect(r.posted[`1:${n}`] || '', `${n} empty: its board never wrote (${mode})`).toBe('');
                });
            }
            expect(runs.on.graded).toEqual(runs.off.graded);
        });

    test('JSXGraph with the keyboard and by touch (SIMULATION); the editor never takes the focus (#103 AK13)',
        async({browser, browserName}) => {
            // Keyboard: a keyboard user tabs into STACK's board frame to a point (JSXGraph's keyboard
            // support is on in STACK 4.15; the point is made focusable as its author would) and
            // moves it with the arrow keys; the bound field and the editor follow, the focus stays
            // on the board.
            // Touch: a drag by touch through Chromium's DevTools protocol (Input.dispatchTouchEvent) -
            // a SIMULATION of a finger, no real touch screen; Firefox skips that step.
            requireFixture(test, Number(env('SME_INTEROP_JSX_CMID', '0')) > 0, 'SME Interop JSXGraph Quiz');
            const supported = ['bp', 'bs', 'dp', 'dpr', 'dpd', 'p1', 'p2', 'poly', 'p1b', 'p2b', 'polyb'].map((n) => `1:${n}`);
            const scenario = {
                user: 'sme_jsx_keys',
                cmid: env('SME_INTEROP_JSX_CMID'),
                frames: 6,
                slot: 1,
                act: async(page, mode) => {
                    const notes = {};
                    const value = (n) => page.locator(`[name$=":1_${n}"]`).inputValue();
                    const {frame} = await widgetFrame(page, 0);
                    await frame.waitForFunction(() => window.JXG && Object.keys(window.JXG.boards).length > 0, null,
                        {timeout: 30000});
                    notes.start = (await jsxPoints(page, 0))[0];
                    const pointFocused = () => frame.evaluate(() => {
                        const board = Object.values(window.JXG.boards)[0];
                        const point = board.objectsList.find((o) => o.elType === 'point' && o.isDraggable);
                        return !!point && document.activeElement === point.rendNode;
                    });
                    // JSXGraph (as STACK 4.15 ships it) gives a point tabindex -1: a keyboard user
                    // reaches it only when the question's author makes it focusable - JSXGraph's
                    // attribute tabindex: 0, which is what is set here, as the author's board code
                    // would. (Finding: with STACK's defaults no point is reachable by Tab, with and
                    // without the editor - STACK's and the author's, not the editor's.)
                    notes.defaultTabindex = await frame.evaluate(() => {
                        const board = Object.values(window.JXG.boards)[0];
                        const point = board.objectsList.find((o) => o.elType === 'point' && o.isDraggable);
                        const before = point.rendNode.getAttribute('tabindex');
                        point.setAttribute({tabindex: 0});
                        return before;
                    });
                    // Into the frame from the page, then Tab within the board up to its point.
                    await page.locator('#responseform iframe').nth(0).focus();
                    for (let i = 0; i < 20 && !(await pointFocused()); i++) {
                        await page.keyboard.press('Tab');
                    }
                    notes.reached = await pointFocused();
                    notes.focusInfo = await frame.evaluate(() => {
                        const board = Object.values(window.JXG.boards)[0];
                        const point = board.objectsList.find((o) => o.elType === 'point' && o.isDraggable);
                        const a = document.activeElement;
                        return {active: a ? a.tagName + '#' + a.id + '.' + a.getAttribute('class') : null,
                            tabindex: point.rendNode.getAttribute('tabindex'), keyboard: JSON.stringify(board.attr.keyboard),
                            focusables: document.querySelectorAll('[tabindex]').length};
                    });
                    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowUp']) {
                        await page.keyboard.press(key);
                        await page.waitForTimeout(150);
                    }
                    await page.waitForTimeout(600);
                    notes.moved = (await jsxPoints(page, 0))[0];
                    notes.keyed = await value('bp');
                    notes.keyLatex = mode === 'on' ? await editorLatex(page, '1:bp') : null;
                    notes.focusOnBoard = await pointFocused();
                    notes.focusInEditor = await page.evaluate(() => !!(document.activeElement
                        && document.activeElement.closest('.sme-input-wrap')));
                    // Touch (Chromium only): drag the slider of board 1 with a finger.
                    if (browserName === 'chromium') {
                        const cdp = await page.context().newCDPSession(page);
                        const {frame: f1, box} = await widgetFrame(page, 1);
                        await f1.waitForFunction(() => window.JXG && Object.keys(window.JXG.boards).length > 0, null,
                            {timeout: 30000});
                        const at = await f1.evaluate(() => {
                            const board = Object.values(window.JXG.boards)[0];
                            const o = board.objectsList.find((x) => ['slider', 'glider', 'point'].includes(x.elType) && x.isDraggable
                                && x.visPropCalc && x.visPropCalc.visible);
                            const rect = board.containerObj.getBoundingClientRect();
                            return {x: rect.left + o.coords.scrCoords[1], y: rect.top + o.coords.scrCoords[2]};
                        });
                        const before = await jsxSlider(page, 1);
                        const x = box.x + at.x;
                        const y = box.y + at.y;
                        await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
                        for (let i = 1; i <= 8; i++) {
                            await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: x + i * 5, y}]});
                        }
                        await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
                        await page.waitForTimeout(800);
                        notes.touchBefore = before;
                        notes.touchAfter = await jsxSlider(page, 1);
                        notes.touched = await value('bs');
                        notes.touchFocusInEditor = await page.evaluate(() => !!(document.activeElement
                            && document.activeElement.closest('.sme-input-wrap')));
                        await cdp.detach();
                    }
                    return notes;
                },
            };
            const runs = {off: await play(browser, scenario, 'off'), on: await play(browser, scenario, 'on')};
            for (const mode of ['off', 'on']) {
                const n = runs[mode].notes;
                expectContract(runs[mode], mode, supported, rounded);
                expect(n.defaultTabindex, `JSXGraph's default for a point (${mode})`).toBe('-1');
                expect(n.reached, `Tab reaches the board's point (${mode}): ${JSON.stringify(n.focusInfo)}`).toBe(true);
                expect(n.moved, `the arrow keys move the point (${mode})`).not.toEqual(n.start);
                expect(n.keyed, `the bound field follows the keys (${mode})`).toMatch(/^\[-?[\d.]+,-?[\d.]+\]$/);
                expect(n.focusOnBoard, `the focus stays on the board's point (${mode})`).toBe(true);
                expect(n.focusInEditor, `no editor took the focus (${mode})`).toBe(false);
                if (mode === 'on') {
                    expect(n.keyLatex, 'the editor shows what the keys wrote').toMatch(/\d/);
                }
                if (browserName === 'chromium') {
                    expect(n.touchAfter, `a touch drag moves the slider (${mode})`).not.toBe(n.touchBefore);
                    expect(n.touched, `the slider's field follows the touch drag (${mode})`).not.toBe('');
                    expect(n.touchFocusInEditor, `no editor took the focus on touch (${mode})`).toBe(false);
                }
            }
            // The arrow keys move by fixed steps: the same point, the same field, on and off.
            expect(runs.on.notes.keyed).toBe(runs.off.notes.keyed);
            expect(runs.on.posted['1:bp']).toBe(runs.off.posted['1:bp']);
        });

    test('JSXGraph on a narrow touch screen: layout and accessibility of the editors next to the boards (#103 AK13)',
        async({browser}, info) => {
            // 390 px, touch: the editors next to STACK's boards stay inside their place in the question
            // and add no horizontal scrolling (compared with the editor off), and axe (WCAG 2.1 AA) finds
            // nothing on the editors of the bound inputs. The boards themselves are STACK's and
            // JSXGraph's (F-103-K); the frames are not scanned.
            requireFixture(test, Number(env('SME_INTEROP_JSX_CMID', '0')) > 0, 'SME Interop JSXGraph Quiz');
            const widths = {};
            for (const mode of ['off', 'on']) {
                const previous = siteMode(MODES[mode]);
                const page = await openPage(browser, {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
                try {
                    await loginAs(page, 'sme_jsx_keys', env('SME_USER_PASS'));
                    await freshAttempt(page, env('SME_INTEROP_JSX_CMID'));
                    await settled(page, mode, 6);
                    widths[mode] = await page.evaluate(() => document.documentElement.scrollWidth);
                    if (mode === 'on') {
                        // The question's own layout (a table with 360 px boards) is wider than 390 px
                        // with the editor off as well; what the editor answers for is its own box:
                        // it stays inside the cell or block STACK put the input in.
                        const overflow = await page.locator('.sme-input-wrap').evaluateAll((wraps) => wraps
                            .filter((w) => {
                                const box = w.parentElement.closest('td, p, div.formulation, .que .content');
                                return box && w.getBoundingClientRect().right > box.getBoundingClientRect().right + 1;
                            })
                            .map((w) => w.nextElementSibling && w.nextElementSibling.name));
                        expect(overflow, 'editors wider than their place in the question').toEqual([]);
                        const scan = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
                            .include('.sme-input-wrap').analyze();
                        await info.attach('axe-jsx-editors', {body: JSON.stringify(scan.violations, null, 2),
                            contentType: 'application/json'});
                        expect(scan.violations.map((v) => v.id)).toEqual([]);
                        // Every editor has an accessible name a screen reader announces.
                        const unnamed = await page.locator('.sme-input-wrap [role="textbox"], .sme-input-wrap textarea')
                            .evaluateAll((els) => els.filter((e) => !(e.getAttribute('aria-label')
                                || e.getAttribute('aria-labelledby') || e.closest('[aria-label]'))).length);
                        expect(unnamed, 'editors without an accessible name').toBe(0);
                    }
                } finally {
                    siteMode(previous);
                    await closePage(page);
                }
            }
            // The editor adds no horizontal scrolling to the page (the page is as wide as without it).
            info.annotations.push({type: 'scrollWidth', description: JSON.stringify(widths)});
            expect(widths.on).toBeLessThanOrEqual(widths.off + 1);
        });

    test('JSXGraph: one input bound to a point, a slider and a point (bind_list_of, mixed)', async({browser}) => {
        // #103 AK05: STACK's own bind_list_of with a mixed, flat list. Real drags of the two points
        // and of the slider; the input holds [[x,y],v,[x,y]] as STACK serialises it, and that is
        // what is sent, stored, reloaded (the board restores it) and graded - with and without
        // the editor next to it.
        requireFixture(test, Number(env('SME_INTEROP_JSX_LIST_CMID', '0')) > 0, 'SME Interop JSXGraph List Quiz');
        const user = 'sme_student19';
        const cmid = env('SME_INTEROP_JSX_LIST_CMID');
        const runs = {};
        for (const mode of ['off', 'on']) {
            const previous = siteMode(MODES[mode]);
            const page = await openPage(browser);
            const errors = collectErrors(page).errors;
            try {
                await loginAs(page, user, env('SME_USER_PASS'));
                await freshAttempt(page, cmid);
                await settled(page, mode, 2);
                const r = {mode};
                r.before = await page.locator('[name$=":1_mix"]').inputValue();
                // The board's objects by name: A, B and the slider s.
                const named = async() => {
                    const {frame} = await widgetFrame(page, 0);
                    await frame.waitForFunction(() => window.JXG && Object.keys(window.JXG.boards).length > 0, null,
                        {timeout: 30000});
                    return frame.evaluate(() => {
                        const board = Object.values(window.JXG.boards)[0];
                        const at = (name) => {
                            const o = board.objectsList.find((x) => x.name === name && x.elType === 'point');
                            return [Math.round(o.X() * 1000) / 1000, Math.round(o.Y() * 1000) / 1000];
                        };
                        const slider = board.objectsList.find((x) => x.elType === 'slider');
                        return {A: at('A'), B: at('B'), s: slider.Value()};
                    });
                };
                r.start = await named();
                // Draggable and visible, in board order: A, the slider's handle, B.
                await dragJsx(page, 0, 0, 40, -40);
                await dragJsx(page, 0, 1, 30, 0);
                await dragJsx(page, 0, 2, -20, 20);
                await page.waitForTimeout(800);
                r.moved = await named();
                r.field = await page.locator('[name$=":1_mix"]').inputValue();
                const request = await check(page, 1);
                r.posted = postedFields(request);
                r.stored = stored(user, cmid);
                await settled(page, mode, 2);
                r.reloaded = await page.locator('[name$=":1_mix"]').inputValue();
                r.reloadedBoard = await named();
                expect(errors, 'no script error').toEqual([]);
                await finishAttempt(page, cmid);
                r.graded = grades(user, cmid);
                runs[mode] = r;
            } finally {
                siteMode(previous);
                await page.context().close();
            }
        }
        await test.info().attach('jsx-mixed-list', {body: JSON.stringify(runs, null, 2), contentType: 'application/json'});
        for (const mode of ['off', 'on']) {
            const r = runs[mode];
            // Nothing is written before an object moved (no invented answer).
            expect(r.before, `untouched board (${mode})`).toBe('');
            const list = JSON.parse(r.field);
            expect(list, `flat list of three (${mode})`).toHaveLength(3);
            expect(list[0]).toHaveLength(2);
            expect(typeof list[1]).toBe('number');
            expect(list[2]).toHaveLength(2);
            // Every object moved, and the values are the board's own: A, the slider, B.
            expect(r.moved.A).not.toEqual(r.start.A);
            expect(r.moved.B).not.toEqual(r.start.B);
            expect(r.moved.s).not.toBeCloseTo(r.start.s, 4);
            expect(list[0][0]).toBeCloseTo(r.moved.A[0], 2);
            expect(list[0][1]).toBeCloseTo(r.moved.A[1], 2);
            expect(list[1]).toBeCloseTo(r.moved.s, 4);
            expect(list[2][0]).toBeCloseTo(r.moved.B[0], 2);
            expect(list[2][1]).toBeCloseTo(r.moved.B[1], 2);
            // Sent, stored and reloaded as the field held it; the board shows it again.
            expect(r.posted['1:mix']).toBe(r.field);
            expect(r.stored['1:mix']).toBe(r.field);
            expect(r.reloaded).toBe(r.field);
            expect(r.reloadedBoard.A).toEqual(r.moved.A);
            expect(r.reloadedBoard.s).toBeCloseTo(r.moved.s, 4);
            expect(r.graded['1'].fraction).toBe(1);
        }
    });

    test('JSXGraph: starts_moved fills its input, an untouched point stays empty (#103 AK06)', async({browser}) => {
        // Slot 3 of the list quiz: P bound with starts_moved, Q bound and never moved, R and the
        // slider s in one bind_list_of with define_group and starts_moved(s). STACK fills pm and pl
        // when the board is built and leaves pq empty; the editor shows what STACK wrote, invents
        // nothing for Q, and sends, stores and grades the same as without it.
        requireFixture(test, Number(env('SME_INTEROP_JSX_LIST_CMID', '0')) > 0, 'SME Interop JSXGraph List Quiz');
        const user = 'sme_student28';
        const cmid = env('SME_INTEROP_JSX_LIST_CMID');
        const field = (page, name) => page.locator(`[name$=":3_${name}"]`).inputValue();
        const runs = {};
        for (const mode of ['off', 'on']) {
            const previous = siteMode(MODES[mode]);
            const page = await openPage(browser);
            await page.addInitScript(() => {
                // As in play(): the editor of an input is the .sme-input-wrap right before it.
                window.wrapOf = (input) => {
                    let el = input ? input.previousElementSibling : null;
                    while (el && !el.classList.contains('sme-input-wrap')) {
                        el = el.previousElementSibling;
                    }
                    return el;
                };
            });
            const errors = collectErrors(page).errors;
            try {
                await loginAs(page, user, env('SME_USER_PASS'));
                await freshAttempt(page, cmid);
                await settled(page, mode, 2);
                const r = {mode};
                // STACK-JS hands the board's writes to the page by message: wait for them.
                await expect.poll(() => field(page, 'pm'), {message: `starts_moved wrote P (${mode})`, timeout: 15000})
                    .not.toBe('');
                await expect.poll(() => field(page, 'pl'), {message: `starts_moved wrote the group (${mode})`, timeout: 15000})
                    .not.toBe('');
                await page.waitForTimeout(1000);
                r.initial = {pm: await field(page, 'pm'), pq: await field(page, 'pq'), pl: await field(page, 'pl')};
                if (mode === 'on') {
                    // The editors of the three fields exist and show what STACK wrote; none was
                    // filled for the untouched point.
                    r.editors = [];
                    for (const n of ['pm', 'pq', 'pl']) {
                        const has = await page.evaluate((name) => !!(window.wrapOf(document.querySelector(`[name$=":3_${name}"]`))
                            || {querySelector: () => null}).querySelector('.mq-editable-field'), n);
                        r.editors.push({name: n, editor: has, text: has ? await editorLatex(page, `3:${n}`) : null});
                    }
                }
                const request = await check(page, 3);
                r.posted = postedFields(request);
                r.stored = stored(user, cmid);
                await settled(page, mode, 2);
                r.reloaded = {pm: await field(page, 'pm'), pq: await field(page, 'pq'), pl: await field(page, 'pl')};
                expect(errors, 'no script error').toEqual([]);
                await finishAttempt(page, cmid);
                r.graded = grades(user, cmid);
                runs[mode] = r;
            } finally {
                siteMode(previous);
                await page.context().close();
            }
        }
        await test.info().attach('jsx-starts-moved', {body: JSON.stringify(runs, null, 2), contentType: 'application/json'});
        for (const mode of ['off', 'on']) {
            const r = runs[mode];
            expect(JSON.parse(r.initial.pm), `P's start position, written without a move (${mode})`).toEqual([2, 1]);
            expect(JSON.parse(r.initial.pl), `R and s, written as a group (${mode})`).toEqual([[1, -3], 2]);
            expect(r.initial.pq, `nothing invented for the untouched Q (${mode})`).toBe('');
            expect(r.posted['3:pm']).toBe(r.initial.pm);
            expect(r.posted['3:pl']).toBe(r.initial.pl);
            expect(r.posted['3:pq'] || '', `Q sent empty (${mode})`).toBe('');
            expect(r.stored['3:pm']).toBe(r.initial.pm);
            expect(r.stored['3:pl']).toBe(r.initial.pl);
            expect(r.stored['3:pq'] || '').toBe('');
            expect(r.reloaded).toEqual(r.initial);
            expect(r.graded['3'].fraction, `P and the group graded right (${mode})`).toBe(1);
        }
        const editors = Object.fromEntries(runs.on.editors.map((e) => [e.name, e]));
        expect(editors.pm.editor && editors.pl.editor && editors.pq.editor, 'all three fields have an editor').toBe(true);
        expect(editors.pq.text, 'the untouched field\'s editor stays empty').toBe('');
        expect(editors.pm.text.replace(/\\left|\\right|\s/g, ''), 'the editor shows what starts_moved wrote').toContain('2,1');
        // Editor on = editor off: the same request, the same stored step, the same grade.
        ['3:pm', '3:pq', '3:pl'].forEach((key) => expect(runs.on.posted[key], key).toBe(runs.off.posted[key]));
        expect(runs.on.graded['3'].fraction).toBe(runs.off.graded['3'].fraction);
    });

    test('JSXGraph: fast drags and typing right before the Check, and a replaced question', async({browser}) => {
        requireFixture(test, Number(env('SME_INTEROP_JSX_CMID', '0')) > 0, 'SME Interop JSXGraph Quiz');
        const supported = ['bp', 'bs', 'dp', 'dpr', 'dpd', 'p1', 'p2', 'poly', 'p1b', 'p2b', 'polyb'].map((n) => `1:${n}`);
        const scenario = {
            user: 'sme_student15',
            cmid: env('SME_INTEROP_JSX_CMID'),
            frames: 6,
            slot: 1,
            immediate: true,
            act: async(page, mode) => {
                // Fast changes without a pause: the custom binding's serializer stays in charge.
                // The custom board places its ten points at random: one clear of the board's edges.
                for (const [dx, dy] of [[20, 0], [0, 20], [-15, -5]]) {
                    await dragJsx(page, 5, 'inner', dx, dy, 0);
                }
                for (const [dx, dy] of [[30, 0], [0, -25], [10, 10]]) {
                    await dragJsx(page, 0, 0, dx, dy, 0);
                }
                // Typed into the editor (or the field) and checked at once, without waiting.
                await page.waitForTimeout(300);
                if (mode === 'on') {
                    await page.evaluate(() => {
                        const el = document.querySelector('[name$=":1_bp"]');
                        window.wrapOf(el).setAttribute('data-sme-test-target', '1');
                    });
                    await page.locator('[data-sme-test-target] .sme-mq-container').click();
                    await page.keyboard.press('Control+a');
                    await page.keyboard.press('Backspace');
                    await page.keyboard.type('[1,1]');
                } else {
                    await page.locator('[name$=":1_bp"]').fill('[1,1]');
                    await page.locator('[name$=":1_bp"]').dispatchEvent('change');
                }
                return {custom: await page.locator('[name$=":1_custom"]').inputValue()};
            },
            afterReload: async(page) => {
                const point = (await jsxPoints(page, 0))[0];
                // Replace the question in the page, as a consumer that swaps fragments does.
                await page.evaluate(async() => {
                    const html = await (await fetch(window.location.href, {credentials: 'same-origin'})).text();
                    const doc = new DOMParser().parseFromString(html, 'text/html');
                    const selector = '.que:has([name$=":1_bp"])';
                    document.querySelector(selector).replaceWith(document.importNode(doc.querySelector(selector), true));
                });
                await page.waitForTimeout(3000);
                const flushes = await page.evaluate(() => new Promise((resolve) => {
                    window.require(['local_stackmatheditor/stack_bridge'], (bridge) => resolve(bridge.registeredCount()));
                }));
                const editors = await page.locator('.que.stack [data-sme-init="1"]').count();
                return {point, flushes, editors, latex: await editorLatex(page, '1:bp')};
            },
        };
        const runs = {off: await play(browser, scenario, 'off'), on: await play(browser, scenario, 'on')};
        for (const mode of ['off', 'on']) {
            const r = runs[mode];
            expectContract(r, mode, supported, rounded, ['1:bp']);
            // The editor's last state went out with the Check itself.
            expect(r.posted['1:bp'], `typed right before the Check (${mode})`).toBe('[1,1]');
            expect(r.stored['1:bp']).toBe('[1,1]');
            expect(r.after.point, `board restored (${mode})`).toEqual([1, 1]);
            // The custom field holds what the serializer wrote last, unchanged.
            expect(r.posted['1:custom'], `custom field sent unchanged (${mode})`).toBe(r.notes.custom);
            expect(r.notes.custom, `the board's serializer wrote the custom field (${mode})`).not.toBe('');
            // A replaced question: one flush per editor field, the editor shows the stored value.
            expect(r.after.flushes).toBe(r.after.editors);
            if (mode === 'on') {
                expect(r.after.editors).toBe(supported.length);
                expect(r.after.latex).toMatch(/1.*1/);
            }
        }
        const shape = (v) => (v === undefined ? v : v.replace(/-?\d+(\.\d+)?(e-?\d+)?/g, 'N'));
        expect(shape(runs.on.posted['1:custom'])).toBe(shape(runs.off.posted['1:custom']));
    });

    test('Parsons proof and grid, reveal, adapt, STACK-JS, free text with ASCII extractor and hint', async({browser}) => {
        requireFixture(test, Number(env('SME_INTEROP_GOODIES_CMID', '0')) > 0, 'SME Interop Goodies Quiz');
        const supported = ['3:ans3', '4:ans1', '5:ans1', '6:ans1', '7:ans2'];
        const scenario = {
            user: 'sme_student17',
            cmid: env('SME_INTEROP_GOODIES_CMID'),
            frames: 8,
            slot: 6,
            act: async(page, mode) => {
                const notes = {};
                // Parsons proof (#104 AK05): real drags in the question's frame - pointer down on
                // the step, moves, pointer up over the proof - as a student does. The steps are
                // picked by their key, not by their place in the shuffled list, so both runs build
                // the same proof. The second step is dropped onto the top edge of the first: the
                // order in the proof is then "assume", "contra".
                await widgetFrame(page, 0);
                const proofFrame = page.frameLocator('#responseform iframe').nth(0);
                await proofFrame.locator('#availableList li[data-id="Y29udHJh"]')
                    .dragTo(proofFrame.locator('#usedList_0'));
                await page.waitForTimeout(500);
                await proofFrame.locator('#availableList li[data-id="YXNzdW1l"]')
                    .dragTo(proofFrame.locator('#usedList_0 li[data-id="Y29udHJh"]'), {targetPosition: {x: 20, y: 2}});
                await page.waitForTimeout(500);
                notes.proofOrder = await proofFrame.locator('#usedList_0 li').evaluateAll(
                    (items) => items.map((li) => li.getAttribute('data-id')));
                // Parsons grid: a real drag of the first available item into the first cell.
                await widgetFrame(page, 1);
                const gridFrame = page.frameLocator('#responseform iframe').nth(1);
                await gridFrame.locator('#availableList li[data-id="Zw=="]').dragTo(gridFrame.locator('#usedList_00'));
                await page.waitForTimeout(800);
                notes.proof = await page.locator('[name$=":1_ans1"]').inputValue();
                notes.grid = await page.locator('[name$=":2_ans1"]').inputValue();
                // Reveal: answering "true" shows the part with an algebraic field.
                await page.locator('[name$=":3_ans1"]').selectOption('true');
                await page.waitForTimeout(1000);
                const revealed = page.locator('[name$=":3_ans3"]');
                if (mode === 'on') {
                    const editor = page.locator('.que:has([name$=":3_ans3"]) .sme-mq-container').first();
                    await expect(editor).toBeVisible();
                    expect((await editor.boundingBox()).width).toBeGreaterThan(50);
                } else {
                    await expect(revealed).toBeVisible();
                }
                await typeAlgebraic(page, mode, '3:ans3', '[1,2]');
                // Adapt: the button changes what is shown; the editor in it still works.
                await page.locator('.que:has([name$=":4_ans1"]) button:not([type="submit"])').first().click();
                await page.waitForTimeout(800);
                await typeAlgebraic(page, mode, '4:ans1', 'x+1');
                // STACK-JS: a script reads the string field and writes the hidden algebraic field.
                await page.locator('[name$=":5_ans2"]').fill('a£b');
                await page.locator('[name$=":5_ans2"]').press('Tab');
                await page.waitForTimeout(1500);
                notes.stackjs = await page.locator('[name$=":5_ans1"]').inputValue();
                // #104 AK08: STACK-JS writes from its iframe, later, with events that do not
                // bubble - the editor takes the value over and shows it.
                if (mode === 'on') {
                    notes.stackjsLatex = await editorLatex(page, '5:ans1');
                }
                await typeAlgebraic(page, mode, '6:ans1', 'a+b');
                // Free text: STACK's [[ascii]] extractor writes the last line into a hidden algebraic
                // field, which the editor shows and must not rewrite. The hint opens and closes.
                await page.locator('.que:has([name$=":7_ans1"]) details.stack-hint summary').click();
                await expect(page.locator('.que:has([name$=":7_ans1"]) .stack-hint-content')).toBeVisible();
                await page.locator('[name$=":7_ans1"]').fill('lg(x+17,3)-2 = lg(2*x,3)\nx = 1');
                await page.locator('[name$=":7_ans1"]').press('Tab');
                await page.waitForTimeout(1500);
                notes.extracted = await page.locator('[name$=":7_ans2"]').inputValue();
                // Adapt with a delay: the block with the numerical field appears by itself.
                await expect(page.locator('[name$=":8_ans1"]')).toBeVisible({timeout: 15000});
                await page.locator('[name$=":8_ans1"]').fill('3');
                return notes;
            },
        };
        const runs = {off: await play(browser, scenario, 'off'), on: await play(browser, scenario, 'on')};
        for (const mode of ['off', 'on']) {
            const r = runs[mode];
            expectContract(r, mode, supported);
            // Parsons keeps its state as JSON: the used steps or cells, the rest, a timestamp.
            const proof = JSON.parse(r.notes.proof)[0][0];
            const grid = JSON.parse(r.notes.grid)[0][0];
            expect(proof.used[0][0].length, `two proof steps used (${mode})`).toBe(2);
            // The order the drags made is the order STACK received and stored.
            expect(r.notes.proofOrder, `proof order on the page (${mode})`).toEqual(['YXNzdW1l', 'Y29udHJh']);
            expect(proof.used[0][0], `proof order sent (${mode})`).toEqual(r.notes.proofOrder);
            expect(JSON.parse(r.stored['1:ans1'])[0][0].used[0][0], `proof order stored (${mode})`).toEqual(r.notes.proofOrder);
            expect(grid.used[0][0].length, `one grid cell filled (${mode})`).toBe(1);
            expect(r.notes.stackjs, `STACK-JS wrote the algebraic field (${mode})`).toBe('pound(a,b)');
            if (mode === 'on') {
                expect(r.notes.stackjsLatex, 'the editor shows what STACK-JS wrote').toMatch(/pound/);
            }
            expect(r.posted['5:ans1']).toBe('pound(a,b)');
            expect(r.notes.extracted, `the extractor wrote the hidden field (${mode})`).toBe('x = 1');
            expect(r.posted['7:ans2']).toBe('x = 1');
        }
        // The Parsons fields differ only in their timestamp: the used steps and cells are the same
        // with the editor on and off.
        const used = (v) => JSON.stringify(JSON.parse(v)[0][0].used);
        ['1:ans1', '2:ans1'].forEach((k) => {
            expect(used(runs.on.posted[k]), `${k} on = off`).toBe(used(runs.off.posted[k]));
        });
        expectSameForeign(runs, supported, ['1:ans1', '2:ans1']);
        // STACK grades every question - Parsons, reveal, adapt, STACK-JS, free text - the same way.
        expect(runs.on.graded).toEqual(runs.off.graded);
        supported.forEach((k) => expect(runs.on.posted[k], `${k} on = off`).toBe(runs.off.posted[k]));
    });
});
