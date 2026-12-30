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
 * One editor and the input method the student uses in it (1.5).
 *
 * The session stands between an editor of the plugin (one line, several lines, a formula in free text) and
 * a surface (input/NAME). The editor hands in an adapter: which MathQuill field has the cursor, how to read
 * and restore its content, what its rows can do. The surface gets a host, and nothing else:
 *
 * - name, config, strings            what the subplugin's PHP class exports
 * - groups, variables                 the symbols and variables of this answer
 * - comma                             true where the decimal mark is a comma
 * - place                             element in the editor the surface may draw into
 * - execute(command)                  see editor_commands.js; returns {ok, reason}
 * - state()                           what can be done now
 * - propose(latex, sure)              a whole formula for the student to confirm
 * - keyboard(on)                      ask for the keyboard of the device, or keep it away
 * - box()                             where the active field is in the window
 * - focus()                           put the focus into the field
 * - variableLabel(name)               a variable as the student reads it
 *
 * The surface's module exports create(host) and returns {attach, update, detach, destroy}: the field has the
 * focus; something changed; the focus is gone or the field cannot be changed; the student chose something
 * else. Each may be missing. One surface is attached at a time on a page.
 *
 * A surface that throws or cannot be loaded is taken down completely. The toolbar takes over where the
 * student may use it, else the plain STACK input; the answer is not touched.
 *
 * @module     local_stackmatheditor/editor_session
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'jquery',
    'local_stackmatheditor/input_methods',
    'local_stackmatheditor/symbol_catalogue',
    'local_stackmatheditor/editor_commands',
    'local_stackmatheditor/editor_history',
    'local_stackmatheditor/formula_tree',
    'local_stackmatheditor/touch_select',
    'local_stackmatheditor/proposal',
    'local_stackmatheditor/structured_input',
    'local_stackmatheditor/structured_popup'
], function(
    $,
    InputMethods,
    Catalogue,
    Commands,
    History,
    Tree,
    TouchSelect,
    Proposal,
    Model,
    Popup
) {
    'use strict';

    /** The session whose field has the focus. */
    var active = null;

    /** Greek letters as the student reads them. */
    var GREEK = {
        alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι',
        kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ',
        phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
        Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω'
    };

    /**
     * Write a developer-level debug message to the browser console.
     *
     * @param {string} msg Message to log.
     */
    function dbg(msg) {
        if (window.M && window.M.cfg && window.M.cfg.developerdebug) {
            window.console.log('[SME-method] ' + msg);
        }
    }

    /**
     * A variable as the student reads it: "phi" is φ; the index follows a "_".
     *
     * @param {string} name Name for STACK.
     * @returns {{base: string, index: string}} Base and index.
     */
    function variableLabel(name) {
        var parts = String(name).split('_');
        var base = parts[0];
        return {
            base: Object.prototype.hasOwnProperty.call(GREEK, base) ? GREEK[base] : base,
            index: parts.slice(1).join('_')
        };
    }

    /**
     * The definitions with the chooser limit of one editor.
     *
     * The limit is resolved per slot on the server. The definitions are shared by every editor on the
     * page; a view of them carries it, or the last editor built would decide for all the others.
     *
     * @param {Object} defs Definitions.
     * @param {number} maxdimension Limit, 0 for none.
     * @returns {Object} Definitions of the editor.
     */
    function limited(defs, maxdimension) {
        var own = defs || {};
        if (defs && maxdimension) {
            own = Object.create(defs);
            own._maxDimension = maxdimension;
        }
        // The dimension contract and the texts of the choosers come from the server (#113).
        if (own.structuredDimension) {
            Model.setLimits(own.structuredDimension);
        }
        if (own.popupStrings) {
            Popup.setStrings(own.popupStrings);
        }
        return own;
    }

    /**
     * Call a method of a surface, if it has it.
     *
     * @param {?Object} surface Surface.
     * @param {string} name 'attach', 'update', 'detach' or 'destroy'.
     * @param {*} [argument] Argument.
     */
    function call(surface, name, argument) {
        if (surface && typeof surface[name] === 'function') {
            // One of the four names of the contract, called from this file only.
            // nosemgrep: unsafe-dynamic-method
            surface[name](argument);
        }
    }

    /**
     * Open a session.
     *
     * @param {Object} spec Editor.
     * @param {Object} spec.adapter {field(), locked(), snapshot(), restore(state), rows, done()}; only field() is
     *     needed. rows is {state(), run(action), move(direction)}.
     * @param {Object} spec.config Symbol groups of the slot.
     * @param {Object} spec.defs Definitions.
     * @param {number} [spec.maxdimension] Chooser limit.
     * @param {string[]} [spec.methods] Methods of this field without "none"; the toolbar alone by default.
     * @param {string} [spec.start] The method to start with.
     * @param {Object} [spec.variables] {first, second}.
     * @param {boolean} [spec.comma] The decimal mark is a comma.
     * @param {Object} [spec.MQ] MathQuill interface, for proposals.
     * @param {Function} [spec.name] Gives a MathQuill field its accessible name, for proposals.
     * @param {HTMLElement} [spec.input] STACK input; gets the event stackmatheditor:method.
     * @param {Function} [spec.giveUp] No method works: show the STACK input.
     * @returns {Object} Session.
     */
    function create(spec) {
        var place = document.createElement('div');
        var given = spec.adapter;
        var adapter = {
            field: given.field,
            locked: given.locked || function() {
                return false;
            },
            defs: limited(spec.defs, spec.maxdimension),
            // The rows of an answer can come after its fields.
            get rows() {
                return given.rows || null;
            },
            done: given.done || function() {
                var field = given.field();
                if (field) {
                    field.blur();
                }
            }
        };
        var catalogue = Catalogue.create(spec.config, spec.defs);
        var strings = (spec.defs && spec.defs.strings) || {};
        var history = History.create(function() {
            var field;
            if (given.snapshot) {
                return given.snapshot();
            }
            field = given.field();
            return {rows: [[field ? field.latex() : '']], path: field ? Tree.cursorPath(field) : null};
        }, function(state) {
            var field;
            if (given.restore) {
                given.restore(state);
                return;
            }
            field = given.field();
            Tree.replace(field, state.rows[0][0]);
            Tree.placeCursor(field, state.path);
        });
        var commands = Commands.create(adapter, catalogue, history);
        var methods = spec.methods || [InputMethods.SOFTKEYBOARD];
        var surface = null;
        var current = '';
        var focused = false;
        // Watches, while the field has the focus, whether the editor is still on the page.
        var absence = null;
        var proposal = null;
        var retired = false;
        // A method that failed while there was no place to say so.
        var unsaid = '';
        var session;
        place.className = 'sme-method';

        /**
         * Tell the surface what can be done now.
         */
        function update() {
            var now;
            if (surface) {
                now = commands.state();
                guarded(function() {
                    call(surface, 'update', now);
                });
            }
        }

        /**
         * Take the surface down.
         */
        function dismantle() {
            var old = surface;
            surface = null;
            ['detach', 'destroy'].forEach(function(name) {
                try {
                    call(old, name);
                } catch (ex) {
                    dbg(current + ' ' + name + ': ' + ex.message);
                }
            });
            while (place.firstChild) {
                place.removeChild(place.firstChild);
            }
            keyboard(true);
        }

        /**
         * Do something with the surface; one that throws is replaced.
         *
         * @param {Function} action Action.
         * @returns {boolean} It worked.
         */
        function guarded(action) {
            try {
                action();
                return true;
            } catch (ex) {
                dbg(current + ' failed: ' + ex.message);
                replaceFailed();
                return false;
            }
        }

        /**
         * Say that a method does not work; the student did not ask for the change.
         *
         * @param {string} name Method.
         */
        function sayFailed(name) {
            var wrap = place.parentNode;
            var note = wrap && wrap.querySelector(':scope > .sme-method-note');
            if (!wrap) {
                // It failed before the editor is on the page: opened() says it.
                unsaid = name;
                return;
            }
            unsaid = '';
            if (!note) {
                note = document.createElement('div');
                note.className = 'sme-method-note';
                note.setAttribute('role', 'status');
                wrap.insertBefore(note, place);
            }
            note.textContent = (strings.inputmethod_failed || '[[inputmethod_failed]]')
                .replace('{a}', InputMethods.info(name).label || name);
        }

        /**
         * The current method does not work: the toolbar where it is allowed, else the STACK input.
         */
        function replaceFailed() {
            var failed = current;
            dismantle();
            InputMethods.register(failed, false);
            if (failed !== InputMethods.SOFTKEYBOARD && methods.indexOf(InputMethods.SOFTKEYBOARD) !== -1
                    && InputMethods.get(InputMethods.SOFTKEYBOARD)) {
                show(InputMethods.SOFTKEYBOARD, 'fallback');
            } else {
                current = '';
                if (spec.giveUp) {
                    spec.giveUp();
                }
                tellPage(InputMethods.NONE, failed, 'fallback');
            }
            sayFailed(failed);
            if (session && session.onchange) {
                session.onchange(current || InputMethods.NONE);
            }
        }

        /**
         * Tell the page about the change (docs/INTEROP.md).
         *
         * @param {string} method New method.
         * @param {string} previous Method before.
         * @param {string} reason 'choice' or 'fallback'.
         */
        function tellPage(method, previous, reason) {
            if (spec.input && previous) {
                spec.input.dispatchEvent(new CustomEvent('stackmatheditor:method', {
                    bubbles: true, detail: {
                        source: 'local_stackmatheditor', name: spec.input.name, method: method, previous: previous, reason: reason
                    }
                }));
            }
        }

        /**
         * Ask for the keyboard of the device, or keep it away while the surface has keys of its own. A
         * hardware keyboard writes in either case.
         *
         * @param {boolean} on True for the keyboard.
         */
        function keyboard(on) {
            session.fields.forEach(function(field) {
                var textarea = Commands.textareaOf(field);
                if (!textarea) {
                    return;
                }
                if (on) {
                    textarea.removeAttribute('inputmode');
                } else {
                    textarea.setAttribute('inputmode', 'none');
                }
            });
            session.quiet = !on;
        }

        /**
         * Ask for the keyboard, or keep it away, in the field that has the focus: browsers look at the
         * attribute when the focus comes.
         *
         * @param {boolean} on True for the keyboard.
         */
        function switchKeyboard(on) {
            var textarea = Commands.textareaOf(adapter.field());
            keyboard(on);
            if (textarea && document.activeElement === textarea) {
                session.moving = true;
                textarea.blur();
                textarea.focus();
                session.moving = false;
            }
        }

        /**
         * What a surface gets.
         *
         * @param {string} name Method.
         * @returns {Object} Host.
         */
        function hostFor(name) {
            var info = InputMethods.info(name);
            return {
                name: name,
                config: info.config || {},
                strings: info.strings || {},
                groups: catalogue.groups,
                variables: spec.variables || {first: [], second: []},
                comma: !!spec.comma,
                place: place,
                execute: function(command) {
                    var result = commands.execute(command);
                    update();
                    return result;
                },
                state: commands.state,
                propose: propose,
                keyboard: switchKeyboard,
                focus: function() {
                    var field = adapter.field();
                    if (field && !adapter.locked()) {
                        field.focus();
                    }
                },
                variableLabel: variableLabel,
                box: function() {
                    var field = adapter.field();
                    return field ? field.el().getBoundingClientRect() : null;
                }
            };
        }

        /**
         * Show a method whose module is loaded.
         *
         * @param {string} name Method.
         * @param {string} reason 'start', 'choice' or 'fallback'.
         */
        function show(name, reason) {
            var previous = current;
            var module = InputMethods.get(name);
            dismantle();
            current = name;
            guarded(function() {
                if (!module) {
                    throw new Error('not loaded');
                }
                surface = module.create(hostFor(name)) || {};
                if (focused) {
                    call(surface, 'attach');
                }
            });
            if (current === name) {
                // The surface asks for the state itself when it starts; from here on it is told.
                if (reason !== 'start') {
                    update();
                    tellPage(name, previous, reason);
                }
            }
        }

        /**
         * Show a proposed formula; it goes into the answer when the student confirms it.
         *
         * @param {string} latex Formula as LaTeX.
         * @param {boolean} sure The method is certain.
         * @returns {{ok: boolean, reason: string}}
         */
        function propose(latex, sure) {
            var field = adapter.locked() ? null : adapter.field();
            if (!field || !spec.MQ || !place.parentNode) {
                return {ok: false, reason: 'locked'};
            }
            if (proposal) {
                proposal.close();
            }
            proposal = Proposal.show({
                MQ: spec.MQ, place: place.parentNode, latex: latex, sure: !!sure, strings: strings,
                name: spec.name || function() {
                    return;
                },
                accept: function(confirmed) {
                    var target = adapter.locked() ? null : adapter.field();
                    if (!target) {
                        return;
                    }
                    history.changed();
                    history.boundary();
                    Tree.replace(target, confirmed);
                    target.moveToRightEnd();
                    history.changed();
                    history.boundary();
                    target.focus();
                    update();
                },
                close: function() {
                    proposal = null;
                }
            });
            return {ok: true, reason: ''};
        }

        /**
         * The focus came into the editor.
         */
        function enter() {
            if (typeof window.MutationObserver === 'function' && !absence) {
                // A page that exchanges the question takes the field away; not every browser says that the focus
                // is gone with it (Firefox does not).
                absence = new window.MutationObserver(function() {
                    if (!place.isConnected) {
                        leave();
                    }
                });
                absence.observe(document.body, {childList: true, subtree: true});
            }
            if (active && active !== session) {
                active.leave();
            }
            active = session;
            if (!focused && !retired) {
                focused = true;
                guarded(function() {
                    call(surface, 'attach');
                });
                update();
            }
        }

        /**
         * The focus is gone, or the editor is.
         */
        function leave() {
            if (absence) {
                absence.disconnect();
                absence = null;
            }
            if (active === session) {
                active = null;
            }
            if (focused) {
                focused = false;
                guarded(function() {
                    call(surface, 'detach');
                });
            }
        }

        /**
         * Undo and redo with the keyboard.
         *
         * @param {KeyboardEvent} event Key event.
         */
        function shortcuts(event) {
            var key = (event.key || '').toLowerCase();
            var action = '';
            if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.defaultPrevented) {
                return;
            }
            if (key === 'z') {
                action = event.shiftKey ? 'redo' : 'undo';
            } else if (key === 'y' && !event.shiftKey) {
                action = 'redo';
            }
            if (action && session.has(event.target)) {
                event.preventDefault();
                commands.execute({type: 'edit', action: action});
                update();
            }
        }

        /**
         * Watch the elements the fields are in.
         *
         * @param {HTMLElement} wrap Editor.
         */
        function watch(wrap) {
            var before = null;
            wrap.addEventListener('keydown', shortcuts);
            // The arrow keys go to the next row where the formula has nothing above or below.
            wrap.addEventListener('keydown', function(event) {
                before = /^Arrow(Up|Down)$/.test(event.key || '') && adapter.rows && !event.shiftKey && session.has(event.target)
                    ? JSON.stringify(Tree.cursorPath(adapter.field())) : null;
            }, true);
            wrap.addEventListener('keydown', function(event) {
                if (before !== null && JSON.stringify(Tree.cursorPath(adapter.field())) === before) {
                    adapter.rows.move(event.key === 'ArrowUp' ? -1 : 1);
                }
                before = null;
            });
            // Beside a short formula there is nothing that takes the focus; the field must not lose it there, or
            // the surface goes, the page moves, and the click that follows misses the field.
            wrap.addEventListener('mousedown', function(event) {
                if (focused && !event.target.closest('.mq-editable-field, button, select, input, textarea, a, [tabindex]')) {
                    event.preventDefault();
                }
            });
            wrap.addEventListener('focusin', function(event) {
                if (session.has(event.target)) {
                    enter();
                }
            });
            wrap.addEventListener('focusout', function(event) {
                if (session.moving || !session.has(event.target)) {
                    return;
                }
                // A new row takes the focus from the old one; the surface stays.
                setTimeout(function() {
                    var now = document.activeElement;
                    if (focused && !session.has(now) && !place.contains(now)
                            && !(now && now.closest('.sme-method-keep, .sme-structured-popup'))) {
                        leave();
                    }
                }, 0);
            });
            wrap.addEventListener('keyup', function() {
                // Not every editor reports each change of its field.
                history.changed();
                update();
            });
            wrap.addEventListener('mouseup', update);
        }

        session = {
            // Every MathQuill field of the editor.
            fields: [],
            quiet: false,
            moving: false,
            $el: $(place),
            history: history,
            execute: commands.execute,
            state: commands.state,
            onchange: null,
            leave: leave,
            watch: watch,
            method: function() {
                return current;
            },
            /**
             * Is an element the keyboard input of one of the fields?
             *
             * @param {?Element} element Element.
             * @returns {boolean}
             */
            has: function(element) {
                return !!element && session.fields.some(function(field) {
                    return field.el().contains(element);
                });
            },
            /**
             * A MathQuill field belongs to the editor from now on.
             *
             * @param {Object} field MathQuill field.
             */
            add: function(field) {
                var textarea = Commands.textareaOf(field);
                session.fields = session.fields.filter(function(other) {
                    return document.contains(other.el());
                });
                session.fields.push(field);
                TouchSelect.attach(field, update);
                bindTyped(field);
                if (session.quiet && textarea) {
                    textarea.setAttribute('inputmode', 'none');
                }
            },
            /**
             * The content is what the input holds: the history starts here.
             */
            opened: function() {
                if (unsaid) {
                    sayFailed(unsaid);
                }
                history.reset();
                update();
            },
            /**
             * The content of a field has changed.
             */
            changed: function() {
                if (history.changed()) {
                    update();
                }
            },
            /**
             * Somebody else changed the content: a step of its own.
             */
            adopted: function() {
                history.boundary();
                history.changed();
                history.boundary();
                update();
            },
            /**
             * Use another method at this field.
             *
             * @param {string} name Method.
             * @param {Function} [done] Called when it is shown, or its replacement.
             */
            choose: function(name, done) {
                InputMethods.load([name], function() {
                    if (!retired) {
                        show(name, 'choice');
                    }
                    if (done) {
                        done(current);
                    }
                });
            },
            /**
             * The editor is hidden, or it is gone for good.
             *
             * @param {boolean} forever True when the editor is taken down.
             */
            close: function(forever) {
                leave();
                if (proposal) {
                    proposal.close();
                }
                if (forever) {
                    retired = true;
                    dismantle();
                }
            }
        };

        /**
         * A typed character that is the symbol of a template starts that template (#106).
         *
         * The integral sign typed through a keyboard layout or the character viewer becomes the structure
         * the integral button builds, and only where the question offers that symbol. Elsewhere the
         * character goes to MathQuill as before. Only a plain text insert is taken over: an IME commit
         * cannot be cancelled and is left alone.
         *
         * @param {Object} field MathQuill field.
         */
        function bindTyped(field) {
            var textarea = Commands.textareaOf(field);
            if (!textarea) {
                return;
            }
            textarea.addEventListener('beforeinput', function(event) {
                var id = '';
                if (event.inputType !== 'insertText' || !event.data) {
                    return;
                }
                catalogue.groups.forEach(function(group) {
                    group.elements.forEach(function(symbol) {
                        if (!id && symbol.glyph && symbol.glyph === event.data) {
                            id = symbol.id;
                        }
                    });
                });
                if (id) {
                    event.preventDefault();
                    commands.execute({type: 'insert', id: id});
                    update();
                }
            }, true);
        }

        show(spec.start || methods[0], 'start');
        return session;
    }

    return /** @alias module:local_stackmatheditor/editor_session */ {
        create: create,
        variableLabel: variableLabel
    };
});
