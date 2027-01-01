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
 * Play a recording of tests/device/record.js and compare what comes out.
 *
 * The recorder runs in the replay as well: both logs are made by the same code. A value counts when it
 * has been at rest, so the replay keeps the pauses of the recording (long ones are cut) and may be
 * slower, never faster. Every value the device came to must be reached, in the same order, and the last
 * one of every page must be the same.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const path = require('path');
const {moodleJsReady} = require('./helpers');

/** Longest pause kept, in milliseconds: longer than a held key needs and than a value needs to come to rest. */
const PAUSE = 1500;

/** The entries that were done to the page; the others say what came out. */
const ACTIONS = ['down', 'move', 'up', 'cancel', 'key', 'text', 'pad', 'method', 'page'];

const RECORDER = path.join(__dirname, '..', 'device', 'record.js');

/**
 * Put the recorder and stand-ins for the controllers into every page of a test.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {boolean} [pads] False when the browser has controllers of its own (controller.spec.js).
 */
async function prepare(page, pads = true) {
    if (pads) {
        await page.addInitScript(() => {
            window.smePads = [];
            navigator.getGamepads = () => window.smePads;
        });
    }
    page.on('domcontentloaded', () => page.addScriptTag({path: RECORDER}).catch(() => null));
}

/**
 * The recording of a page so far.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @returns {Promise<Object>} Recording.
 */
const recording = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.smeDeviceRecording.log)));

/**
 * The element a recording speaks of.
 *
 * @param {Object} target Target of a "down" entry.
 * @returns {string} Selector.
 */
function selector(target) {
    if (target.key) {
        return `.sme-flick-key[data-key="${target.key}"]`;
    }
    if (target.place) {
        return `.sme-flick-petal[data-place="${target.place}"]`;
    }
    if (target.tab) {
        return `.sme-flick [data-tab="${target.tab}"]`;
    }
    if (target.submit) {
        return `[type="submit"][name$="${target.submit}"]`;
    }
    const question = `.que:has([name$=":${target.field}"])`;
    return target.opener ? `${question} .sme-flick-open` : `:nth-match(${question} .mq-editable-field, ${target.row + 1})`;
}

/**
 * Let the controllers do what they did, frame by frame, with the pauses between.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {Object[]} entries "pad" entries.
 */
async function playPads(page, entries) {
    await page.evaluate(async([list, longest]) => {
        const frame = () => new Promise((resolve) => window.requestAnimationFrame(resolve));
        for (let i = 0; i < list.length; i++) {
            const pad = list[i];
            window.smePads[pad.index] = pad.gone ? null : {index: pad.index, id: pad.id, mapping: pad.mapping, connected: true,
                axes: pad.axes, buttons: Array.from({length: pad.count}, (unused, number) => {
                    const state = pad.buttons[number] || [0, 0];
                    return {pressed: !!state[0], value: state[1]};
                })};
            const until = performance.now() + (list[i + 1] ? Math.min(longest, list[i + 1].at - pad.at) : 0);
            // Two frames: the keys have looked at the controller in between, whoever looks first.
            await frame();
            await frame();
            while (performance.now() < until) {
                await frame();
            }
        }
    }, [entries, PAUSE]);
}

/**
 * A finger or the mouse, by the DevTools protocol.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {import('@playwright/test').CDPSession} cdp Session.
 * @param {Object} state {point, type} of the pointer that is down.
 * @param {Object} entry Entry.
 */
async function playPointer(page, cdp, state, entry) {
    if (entry.kind === 'down') {
        const element = page.locator(selector(entry.target)).first();
        await element.waitFor();
        if (entry.target.key) {
            const says = (await element.textContent()).trim().slice(0, 40);
            if (says !== entry.target.says) {
                throw new Error(`The recording was made with another question: "${entry.target.key}" is "${entry.target.says}"`
                    + ` there and "${says}" here.`);
            }
        } else {
            await element.scrollIntoViewIfNeeded();
        }
        const moves = entry.target.key === undefined;
        if (moves) {
            // STACK shows its feedback when its answer comes, and the page below it moves down.
            await page.waitForFunction(() => !document.querySelector('.stackinputfeedback.waiting, .stackinputfeedback.loading'));
        }
        let box = await element.boundingBox();
        for (let last = null; moves && (!last || last.y !== box.y);) {
            // Moodle scrolls smoothly: what moves is not hit.
            last = box;
            await page.waitForTimeout(120);
            box = await element.boundingBox();
        }
        state.point = {x: box.x + entry.x * box.width, y: box.y + entry.y * box.height};
        state.mouse = entry.type === 'mouse';
    }
    if (!state.point) {
        return;
    }
    const at = entry.kind === 'down' ? state.point : {x: state.point.x + entry.x, y: state.point.y + entry.y};
    if (state.mouse) {
        await page.mouse.move(at.x, at.y);
        await (entry.kind === 'down' ? page.mouse.down() : (entry.kind === 'move' ? null : page.mouse.up()));
    } else {
        const type = {down: 'touchStart', move: 'touchMove', up: 'touchEnd', cancel: 'touchCancel'}[entry.kind];
        await cdp.send('Input.dispatchTouchEvent', {type, touchPoints: /End|Cancel/.test(type) ? [] : [at]});
    }
    if (entry.kind === 'up' || entry.kind === 'cancel') {
        state.point = null;
    }
}

/**
 * A key of a keyboard, or what the keyboard of a phone wrote.
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {Object} entry Entry.
 */
async function playKey(page, entry) {
    if (entry.kind === 'text') {
        if (/^delete/.test(entry.type)) {
            await page.keyboard.press('Backspace');
        } else if (entry.text && !entry.composing) {
            await page.keyboard.insertText(entry.text);
        }
        return;
    }
    const held = [['control', 'Control'], ['alt', 'Alt'], ['meta', 'Meta']].filter(([name]) => entry[name]).map(([, name]) => name);
    // A sign that needs Shift or AltGr is already the sign; only the named keys take Shift along.
    if (entry.key.length === 1 && !(held.length === 1 && held[0] !== 'Alt')) {
        await page.keyboard.type(entry.key);
        return;
    }
    await page.keyboard.press(held.concat(entry.shift ? ['Shift'] : [], entry.key).join('+'));
}

/**
 * Play a recording on the page of an attempt. The page was opened after prepare().
 *
 * @param {import('@playwright/test').Page} page Page.
 * @param {Object} wanted Recording.
 */
async function play(page, wanted) {
    if (wanted.format !== 1) {
        throw new Error(`Unknown form of a recording: ${wanted.format}`);
    }
    const cdp = await page.context().newCDPSession(page);
    const list = wanted.entries.filter((entry) => ACTIONS.includes(entry.kind));
    const state = {point: null, mouse: false};
    let pages = 0;
    let clock = 0;
    let last = list.length ? list[0].at : 0;
    for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        // The pause since the entry before, less what playing that one has taken.
        await page.waitForTimeout(Math.max(0, Math.min(PAUSE, entry.at - last) - (clock ? Date.now() - clock : 0)));
        clock = Date.now();
        last = entry.at;
        if (entry.kind === 'page') {
            if (pages++) {
                await page.waitForFunction((count) => window.smeDeviceRecording
                    && window.smeDeviceRecording.log.entries.filter((each) => each.kind === 'page').length === count, pages);
                await moodleJsReady(page);
            }
        } else if (entry.kind === 'pad') {
            const batch = [entry];
            while (list[i + 1] && list[i + 1].kind === 'pad') {
                batch.push(list[++i]);
            }
            await playPads(page, batch);
            clock = Date.now();
            last = list[i].at;
        } else if (entry.kind === 'method') {
            await page.locator(`.que:has([name$=":${entry.field}"]) .sme-method-select`).selectOption(entry.value);
        } else if (entry.kind === 'key' || entry.kind === 'text') {
            await playKey(page, entry);
        } else {
            await playPointer(page, cdp, state, entry);
        }
    }
    await page.waitForTimeout(800);
}

/**
 * The values each page came to, per field.
 *
 * @param {Object} log Recording.
 * @returns {Object[]} One {field: values[]} per page, spaces left out.
 */
function values(log) {
    const pages = [];
    log.entries.forEach((entry) => {
        if (entry.kind === 'page') {
            pages.push({});
        } else if (entry.kind === 'value') {
            const page = pages[pages.length - 1];
            (page[entry.field] = page[entry.field] || []).push(entry.value.replace(/ /g, ''));
        }
    });
    return pages;
}

/**
 * Where a replay differs from its recording.
 *
 * @param {Object} wanted Recording.
 * @param {Object} got Recording of the replay.
 * @returns {string[]} One line per difference, none when they agree.
 */
function differences(wanted, got) {
    const theirs = values(got);
    const lines = [];
    values(wanted).forEach((page, number) => {
        Object.keys(page).forEach((field) => {
            const have = (theirs[number] || {})[field] || [];
            const where = `page ${number + 1}, ${field}`;
            let from = 0;
            page[field].forEach((value) => {
                const at = have.indexOf(value, from);
                if (at === -1) {
                    lines.push(`${where}: "${value}" was not reached, the replay has ${JSON.stringify(have)}`);
                } else {
                    from = at + 1;
                }
            });
            const last = [page[field], have].map((each) => each[each.length - 1]);
            if (last[0] !== last[1]) {
                lines.push(`${where}: ends with "${last[1]}" instead of "${last[0]}"`);
            }
        });
    });
    got.entries.filter((entry) => entry.kind === 'error').forEach((entry) => lines.push(`error: ${entry.message}`));
    return lines;
}

module.exports = {prepare, recording, play, values, differences};
