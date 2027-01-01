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
 * Record on a device what goes in (fingers, controller, keyboard) and what comes out (STACK's input).
 *
 * A tool for tests, not a part of the plugin: it is not in the release, the plugin does not know it, and
 * nothing is sent anywhere. It is loaded by one line in the site's "Additional HTML" and works only on the
 * pages of a quiz attempt and of the question preview. tests/device/README.md says how; the recording is
 * played by tests/playwright/recording.spec.js.
 *
 * It only looks: it stops no event, changes no answer and never takes the focus.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
(function() {
    'use strict';

    /** Form of the recording; replay.js refuses another one. */
    var FORMAT = 1;

    /** Where the recording waits for the next page of the attempt. */
    var STORE = 'sme-device-recording';

    /** A value counts when it has not changed for this many milliseconds. */
    var REST = 300;

    /** No recording is longer than this. */
    var LIMIT = 20000;

    var TEXTS = {
        en: {title: 'Recording', save: 'Save', clear: 'Start again', full: 'full', none: 'no controller seen',
            confirm: 'Throw this recording away?'},
        de: {title: 'Aufzeichnung', save: 'Speichern', clear: 'Neu beginnen', full: 'voll', none: 'kein Controller erkannt',
            confirm: 'Diese Aufzeichnung verwerfen?'}
    };
    var text = TEXTS[document.documentElement.lang.slice(0, 2)] || TEXTS.en;
    var log;
    var panel;
    var details;
    var button;
    var pads = {};
    var values = {};
    var methods = {};
    var pointers = {};
    var lastKey = '';

    if (!/\/mod\/quiz\/(attempt|summary|review)\.php|\/question\/bank\/previewquestion\//.test(location.pathname)
            || window.smeDeviceRecording) {
        return;
    }

    /**
     * A number with three places.
     *
     * @param {number} value Number.
     * @returns {number}
     */
    function round(value) {
        return Math.round(value * 1000) / 1000;
    }

    /**
     * A recording that has just begun.
     *
     * @returns {Object}
     */
    function begin() {
        return {
            format: FORMAT,
            device: {
                agent: navigator.userAgent, platform: navigator.platform, touch: navigator.maxTouchPoints,
                screen: [screen.width, screen.height, window.devicePixelRatio]
            },
            started: Date.now(),
            entries: []
        };
    }

    /**
     * Keep the recording for the next page.
     */
    function keep() {
        try {
            sessionStorage.setItem(STORE, JSON.stringify(log));
        } catch (ex) {
            // Without a store the recording ends with this page.
            window.smeDeviceRecording.lost = true;
        }
    }

    /**
     * What the panel says.
     */
    function show() {
        var last = log.entries.filter(function(entry) {
            return entry.kind !== 'pad' && entry.kind !== 'move';
        }).slice(-6).map(function(entry) {
            return JSON.stringify(entry);
        });
        button.textContent = '\u25CF ' + text.title + ' ' + (log.entries.length < LIMIT ? log.entries.length : text.full);
        details.textContent = (Object.keys(pads).map(function(index) {
            return pads[index];
        }).join('\n') || text.none) + '\n' + last.join('\n');
    }

    /**
     * Write an entry.
     *
     * @param {string} kind What happened.
     * @param {Object} data More about it.
     */
    function note(kind, data) {
        if (log.entries.length < LIMIT) {
            log.entries.push(Object.assign({at: Date.now() - log.started, kind: kind}, data));
        }
        show();
    }

    /**
     * STACK's inputs that have an editor.
     *
     * @returns {HTMLElement[]}
     */
    function inputs() {
        return Array.prototype.filter.call(document.querySelectorAll('.que [name*="_ans"]'), function(input) {
            return /:\d+_ans[^_]*$/.test(input.name);
        });
    }

    /**
     * The name of a form field without the number of the attempt.
     *
     * @param {string} name Name, "q17:1_ans1".
     * @returns {string} "1_ans1".
     */
    function local(name) {
        return name.replace(/^q\d+:/, '');
    }

    /**
     * What lies under a finger, so that a test finds it again; null for everything the test does not need.
     *
     * @param {Element} element Element.
     * @returns {?Object}
     */
    function describe(element) {
        var found = element.closest('.sme-flick-key, .sme-flick-petal, .sme-flick [data-tab], .sme-flick-open, '
            + '.mq-editable-field, .que [type="submit"], #responseform [type="submit"]');
        var question = element.closest('.que');
        var input;
        if (!found) {
            return null;
        }
        if (found.dataset.key) {
            return {key: found.dataset.key, says: found.textContent.trim().slice(0, 40)};
        }
        if (found.dataset.place) {
            return {place: found.dataset.place};
        }
        if (found.dataset.tab) {
            return {tab: found.dataset.tab};
        }
        if (found.type === 'submit') {
            return {submit: local(found.name)};
        }
        input = question && question.querySelector('[name*="_ans"]');
        if (!input) {
            return null;
        }
        return {
            field: local(input.name),
            row: Array.prototype.indexOf.call(question.querySelectorAll('.mq-editable-field'), found),
            opener: found.classList.contains('sme-flick-open') || undefined
        };
    }

    /**
     * A finger, a pen or the mouse goes down.
     *
     * @param {PointerEvent} event Event.
     */
    function down(event) {
        var target = event.target.closest ? describe(event.target) : null;
        var box;
        if (target) {
            box = event.target.closest('.sme-flick-key, .sme-flick-petal, [data-tab], .sme-flick-open, .mq-editable-field, '
                + '[type="submit"]').getBoundingClientRect();
            pointers[event.pointerId] = {x: event.clientX, y: event.clientY};
            note('down', {pointer: event.pointerId, type: event.pointerType, target: target,
                x: round((event.clientX - box.left) / box.width), y: round((event.clientY - box.top) / box.height)});
        }
    }

    /**
     * It moves, leaves or is taken away.
     *
     * @param {PointerEvent} event Event.
     */
    function follow(event) {
        var from = pointers[event.pointerId];
        if (from) {
            note(event.type.replace('pointer', ''), {pointer: event.pointerId,
                x: round(event.clientX - from.x), y: round(event.clientY - from.y)});
            if (event.type !== 'pointermove') {
                delete pointers[event.pointerId];
            }
        }
    }

    /**
     * Does an event belong to the formula?
     *
     * @param {Event} event Event.
     * @returns {boolean}
     */
    function ours(event) {
        return !!(event.target.closest && event.target.closest('.que, .sme-flick'));
    }

    /**
     * A key goes down. What the keyboard of a phone writes has no name; there the text counts. Keys the plugin
     * presses itself, for the controller's B say, are not from the device.
     *
     * @param {KeyboardEvent} event Event.
     */
    function key(event) {
        if (event.isTrusted && ours(event)) {
            lastKey = event.isComposing || event.keyCode === 229 ? '' : event.key;
            if (lastKey && ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'Dead'].indexOf(lastKey) === -1) {
                note('key', {key: lastKey, code: event.code, control: event.ctrlKey || undefined,
                    shift: event.shiftKey || undefined, alt: event.altKey || undefined, meta: event.metaKey || undefined});
            }
        }
    }

    /**
     * Text from the keyboard of a phone.
     *
     * @param {InputEvent} event Event.
     */
    function written(event) {
        if (event.isTrusted && ours(event) && !lastKey && event.inputType) {
            note('text', {text: event.data, type: event.inputType, composing: event.isComposing || undefined});
        }
    }

    /**
     * The controllers, noted when they change.
     */
    function lookAtPads() {
        var list = [];
        try {
            list = Array.prototype.filter.call(navigator.getGamepads ? navigator.getGamepads() : [], Boolean);
        } catch (ex) {
            // A page inside another site may not be allowed to ask.
        }
        list.forEach(function(pad) {
            var state = {
                index: pad.index, id: pad.id, mapping: pad.mapping, count: pad.buttons.length,
                axes: Array.prototype.map.call(pad.axes, round), buttons: {}
            };
            var now;
            pad.buttons.forEach(function(each, number) {
                if (each.pressed || each.value) {
                    state.buttons[number] = [each.pressed ? 1 : 0, round(each.value)];
                }
            });
            now = JSON.stringify(state);
            if (pads[pad.index] !== now) {
                pads[pad.index] = now;
                note('pad', state);
            }
        });
        Object.keys(pads).forEach(function(index) {
            if (!list.some(function(pad) {
                return String(pad.index) === index;
            })) {
                delete pads[index];
                note('pad', {index: Number(index), gone: true});
            }
        });
    }

    /**
     * STACK's inputs, noted when they have come to rest.
     *
     * @param {boolean} [now] The page is left: do not wait.
     */
    function lookAtValues(now) {
        inputs().forEach(function(input) {
            var name = local(input.name);
            var known = values[name] = values[name] || {};
            if (known.value !== input.value) {
                known.value = input.value;
                known.since = Date.now();
            }
            if (known.noted !== known.value && (now || Date.now() - known.since >= REST)) {
                known.noted = known.value;
                note('value', {field: name, value: known.value});
            }
        });
    }

    /**
     * Which input method each field uses, when it is there and when it changes.
     */
    function lookAtMethods() {
        document.querySelectorAll('.que .sme-method-select').forEach(function(select) {
            var name = local(select.closest('.que').querySelector('[name*="_ans"]').name);
            if (methods[name] !== select.value) {
                methods[name] = select.value;
                note('uses', {field: name, value: select.value});
            }
        });
    }

    /**
     * Once per frame.
     */
    function tick() {
        lookAtPads();
        lookAtMethods();
        lookAtValues();
        window.requestAnimationFrame(tick);
    }

    /**
     * How the window lies, with the keyboard of the device.
     */
    function view() {
        var visual = window.visualViewport;
        note('view', {window: [window.innerWidth, window.innerHeight],
            seen: visual ? [round(visual.width), round(visual.height), round(visual.scale)] : undefined});
    }

    /**
     * Hand the recording over as a file: the device's own sharing where it takes files, else a download.
     */
    function save() {
        var name = 'sme-recording-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
        var file = new File([JSON.stringify(log)], name, {type: 'application/json'});
        var link = document.createElement('a');
        if (navigator.maxTouchPoints && navigator.canShare && navigator.canShare({files: [file]})) {
            navigator.share({files: [file]}).catch(function() {
                // Put away by the user.
            });
            return;
        }
        link.href = URL.createObjectURL(file);
        link.download = name;
        document.body.appendChild(link);
        link.click();
        link.remove();
    }

    /**
     * The panel in the corner. Pressing it leaves the focus in the formula.
     */
    function build() {
        var add = function(tag, parent, style) {
            var element = document.createElement(tag);
            element.style.cssText = style;
            parent.appendChild(element);
            return element;
        };
        var action = function(label, parent, run) {
            var each = add('button', parent, 'font:12px sans-serif;margin:2px;padding:4px 6px;');
            each.type = 'button';
            each.textContent = label;
            each.addEventListener('click', run);
            return each;
        };
        panel = add('div', document.body, 'position:fixed;top:0;left:0;z-index:99999;background:#fff;color:#000;'
            + 'border:1px solid #a00;max-width:90vw;opacity:.9;');
        panel.className = 'sme-device-recorder';
        panel.addEventListener('mousedown', function(event) {
            event.preventDefault();
        });
        button = action('', panel, function() {
            details.parentNode.hidden = !details.parentNode.hidden;
        });
        details = add('pre', add('div', panel, ''), 'font:10px monospace;margin:2px;white-space:pre-wrap;word-break:break-all;');
        details.parentNode.hidden = true;
        action(text.save, details.parentNode, save);
        action(text.clear, details.parentNode, function() {
            if (window.confirm(text.confirm)) {
                log = begin();
                pads = {};
                values = {};
                methods = {};
                start();
            }
        });
    }

    /**
     * The first entries of a page.
     */
    function start() {
        window.smeDeviceRecording.log = log;
        note('page', {path: location.pathname.replace(/^.*\/(mod|question)\//, '$1/')});
        view();
    }

    try {
        log = JSON.parse(sessionStorage.getItem(STORE));
    } catch (ex) {
        log = null;
    }
    log = log && log.format === FORMAT ? log : begin();
    window.smeDeviceRecording = {log: log};
    build();
    start();
    window.addEventListener('pointerdown', down, true);
    ['pointermove', 'pointerup', 'pointercancel'].forEach(function(type) {
        window.addEventListener(type, follow, true);
    });
    window.addEventListener('keydown', key, true);
    window.addEventListener('input', written, true);
    window.addEventListener('change', function(event) {
        if (event.target.matches('.sme-method-select')) {
            note('method', {field: local(event.target.closest('.que').querySelector('[name*="_ans"]').name),
                value: event.target.value});
        }
    }, true);
    window.addEventListener('error', function(event) {
        note('error', {message: String(event.message)});
    });
    document.addEventListener('visibilitychange', function() {
        note('visible', {visible: !document.hidden});
    });
    (window.visualViewport || window).addEventListener('resize', view);
    window.addEventListener('pagehide', function() {
        lookAtValues(true);
        keep();
    });
    tick();
})();
