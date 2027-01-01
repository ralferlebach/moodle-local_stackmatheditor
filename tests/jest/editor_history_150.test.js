/**
 * @jest-environment ./jsdom_environment.js
 */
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
 * Undo and redo of an answer (1.5): what is one step, and what undo and redo do to it.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {loadAmd} = require('./amd_loader');

const History = loadAmd('editor_history');

/**
 * A history over a text.
 *
 * @returns {Object} {history, set(text, ms), text()}.
 */
function make() {
    let now = 0;
    const it = {text: 'a', path: 0, restored: []};
    it.history = History.create(() => ({rows: [[it.text]], path: it.path}), (state) => {
        it.text = state.rows[0][0];
        it.path = state.path;
        it.restored.push(it.text);
        // A restored field reports its change like any other one.
        it.history.changed();
    }, () => now);
    it.set = (text, ms = 0) => {
        now += ms;
        it.text = text;
        return it.history.changed();
    };
    return it;
}

test('typing without a pause is one step, a pause starts the next', () => {
    const it = make();
    expect(it.set('x')).toBe(false);
    it.text = 'a';
    it.history.reset();
    expect(it.history.canUndo()).toBe(false);
    expect(it.set('ab', 2000)).toBe(true);
    it.set('abc', 100);
    it.set('abcd', 100);
    it.set('abcde', 1500);
    it.history.undo();
    expect(it.text).toBe('abcd');
    it.history.undo();
    expect(it.text).toBe('a');
    expect(it.history.undo()).toBe(false);
    it.history.redo();
    it.history.redo();
    expect(it.text).toBe('abcde');
    expect(it.history.redo()).toBe(false);
    expect(it.history.canRedo()).toBe(false);
});

test('a new change forgets what could be redone', () => {
    const it = make();
    it.history.reset();
    it.set('ab', 2000);
    it.history.undo();
    expect(it.history.canRedo()).toBe(true);
    it.set('ax', 10);
    expect(it.history.canRedo()).toBe(false);
    it.history.undo();
    expect(it.text).toBe('a');
});

test('a moved cursor is no step; undo comes back to it', () => {
    const it = make();
    it.history.reset();
    it.path = 5;
    expect(it.history.changed()).toBe(false);
    it.set('ab', 2000);
    it.path = 9;
    it.history.undo();
    expect(it.path).toBe(5);
});

test('boundary() makes the next change a step of its own', () => {
    const it = make();
    it.history.reset();
    it.set('ab');
    it.history.boundary();
    it.set('abc');
    it.history.undo();
    expect(it.text).toBe('ab');
});

test('a part taken back can be redone', () => {
    const it = make();
    it.history.takeBack(() => {
        it.text = 'before anything';
    });
    it.text = 'x';
    it.history.reset();
    it.set('x_1');
    it.history.takeBack(() => {
        it.text = 'x1';
    });
    it.history.redo();
    expect(it.text).toBe('x_1');
    it.history.undo();
    it.history.undo();
    expect(it.text).toBe('x');
});

test('a hundred steps are kept', () => {
    const it = make();
    let steps = 0;
    it.history.reset();
    for (let i = 0; i < 150; i++) {
        it.set(String(i), 2000);
    }
    while (it.history.undo()) {
        steps++;
    }
    expect(steps).toBe(100);
    expect(it.text).toBe('49');
});
