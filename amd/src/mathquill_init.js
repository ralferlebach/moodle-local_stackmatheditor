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
 * Main initialization for STACK MathEditor.
 *
 * Loads MathQuill, reads config/definitions, delegates to
 * input_fields.js and textarea_fields.js.
 *
 * @module     local_stackmatheditor/mathquill_init
 * @package
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([
    'jquery',
    'core/ajax',
    'local_stackmatheditor/mathjax_compat',
    'local_stackmatheditor/subscripts',
    'local_stackmatheditor/input_methods'
], function($, Ajax, mjCompat, Subscripts, InputMethods) {
    'use strict';

    /**
     * Set the data-sme-init attribute on document.body for Behat diagnostics.
     *
     * @param {string} state Current initialisation state.
     */
    function setState(state) {
        if (document.body) {
            document.body.setAttribute('data-sme-init', state);
        }
    }

    /**
     * STACK's index semantics of some slots of a question usage, as the server reads them now
     * (#126; Subscripts.rebind()).
     *
     * @param {number} usage Question usage id.
     * @param {number[]} slots Slots.
     * @returns {Promise<Object>} Slot => input name => {c, s}; only the slots the usage has.
     */
    function fetchSubscripts(usage, slots) {
        return Ajax.call([{
            methodname: 'local_stackmatheditor_get_subscripts',
            args: {usageid: usage, slots: slots}
        }])[0].then(function(answer) {
            var bySlot = {};
            (answer || []).forEach(function(entry) {
                var inputs = {};
                (entry.inputs || []).forEach(function(input) {
                    if (input.consolidate) {
                        inputs[input.name] = {c: 1, s: input.insertstars};
                    }
                });
                bySlot[String(entry.slot)] = inputs;
            });
            return bySlot;
        });
    }

    /**
     * Log a debug message to the browser console when developer debug is active.
     *
     * @param {string} msg Message to log.
     */
    function dbg(msg) {
        if (window.M && window.M.cfg && window.M.cfg.developerdebug) {
            window.console.log('[SME] ' + msg);
        }
    }

    /**
     * Read JSON from a script element in the DOM.
     * Handles both direct and double-encoded JSON.
     *
     * @param {string} id Element ID.
     * @returns {Object|null} Parsed data.
     */
    function readJson(id) {
        var el = document.getElementById(id);
        if (!el) {
            dbg('readJson: #' + id + ' not found');
            return null;
        }
        try {
            var raw = el.textContent;
            // Handle double-encoded JSON
            // (from js_amd_inline wrapping).
            if (typeof raw === 'string'
                && raw.charAt(0) === '"') {
                raw = JSON.parse(raw);
            }
            return JSON.parse(raw);
        } catch (e) {
            dbg('readJson: parse error for #' + id
                + ': ' + e.message);
            return null;
        }
    }

    /**
     * Extract slot number from field name.
     * Format: q{usageid}:{slot}_ans{num}
     *
     * @param {string} name Name attribute.
     * @returns {number} Slot number or 0.
     */
    function extractSlot(name) {
        var m = (name || '').match(/:(\d+)_/);
        return m ? parseInt(m[1], 10) : 0;
    }

    /**
     * Read size hints from a field element.
     *
     * @param {jQuery} $el Input or textarea.
     * @returns {Object} {width, minHeight} CSS values.
     */
    function readSize($el) {
        var result = {width: null, minHeight: null};

        var sw = $el[0].style.width;
        if (sw) {
            result.width = sw;
        }

        var size = parseFloat($el.attr('size'));
        if (size && !result.width) {
            result.width = (size * 0.82) + 'em';
        }

        var cols = parseInt($el.attr('cols'), 10);
        if (cols && !result.width) {
            result.width = (cols * 0.82) + 'em';
        }

        var rows = parseInt($el.attr('rows'), 10);
        if (rows) {
            result.minHeight = (rows * 35) + 'px';
        }

        return result;
    }

    /**
     * Detect comma decimal from field element.
     *
     * @param {jQuery} $el Field element.
     * @param {boolean} localeFallback Locale default.
     * @returns {boolean} True if comma decimal.
     */
    function isCommaDecimal($el, localeFallback) {
        var sep = $el.attr(
            'data-stack-input-decimal-separator');
        if (sep === ',') {
            return true;
        }
        if (sep === '.') {
            return false;
        }
        return localeFallback;
    }

    /**
     * Load CSS if not already loaded.
     *
     * @param {string} url CSS URL.
     */
    function loadCss(url) {
        var loaded = $('link').filter(function() {
            return this.getAttribute('href') === url;
        });
        if (loaded.length) {
            return;
        }
        var l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = url;
        document.head.appendChild(l);
        dbg('CSS loaded.');
    }

    /** Loads in progress or done, by URL: a second init() does not add a second script (#116). */
    var loads = {};

    /**
     * Load the vendored MathQuill build, once.
     *
     * Only the URL the server hands over (editor_injector, the plugin's own thirdparty directory)
     * is loaded; there is no other loader and no other host. A page that already has MathQuill
     * does not load it again.
     *
     * The one global this sets is window.jQuery, and only where the page has none: MathQuill's
     * interface 2, which the editor uses, reads window.jQuery whenever getInterface(2) is called
     * ("MathQuill interface version 2 requires jQuery 1.5.2+ to be loaded first"), and Moodle's
     * AMD jQuery is not global. An existing window.jQuery is never replaced. window.$ is not set:
     * nothing in the vendored build reads it.
     *
     * @param {string} url Script URL.
     * @returns {jQuery.Promise} Resolves on load.
     */
    function loadScript(url) {
        if (typeof window.jQuery === 'undefined') {
            window.jQuery = $;
        }
        if (window.MathQuill && typeof window.MathQuill.getInterface === 'function') {
            return $.Deferred().resolve().promise();
        }
        if (loads[url]) {
            return loads[url];
        }

        loads[url] = $.Deferred(function(d) {
            var s = document.createElement('script');
            s.src = url;
            s.onload = function() {
                d.resolve();
            };
            s.onerror = function() {
                // A later init() may try again; this one leaves the plain inputs in place.
                delete loads[url];
                s.remove();
                d.reject(
                    new Error('Script load failed: ' + url)
                );
            };
            document.head.appendChild(s);
        }).promise();
        return loads[url];
    }

    /**
     * Initialize MathJax compatibility.
     * Calls mathjax_compat's init() when it exposes one; a module
     * that installs itself on import needs no further call.
     */
    function initMjCompat() {
        if (mjCompat && typeof mjCompat.init === 'function') {
            mjCompat.init();
        }
        // Without init(), mjCompat has installed itself
        // on import — nothing else needed.
    }

    /**
     * Boot the editor after MathQuill is loaded.
     *
     * @param {Object} params Init params.
     * @param {Object} defs Definitions.
     * @param {boolean} localeComma Locale comma mode.
     */
    function boot(params, defs, localeComma) {
        var instanceVarMode =
            params.variableMode || 'single';

        setState('boot');
        if (!window.MathQuill) {
            setState('no-mathquill');
            dbg('ERROR: window.MathQuill is undefined.');
            return;
        }

        var MQ = window.MathQuill.getInterface(2);
        dbg('MathQuill interface ready.');

        // MathJax compatibility.
        initMjCompat();

        // Runtime config from PHP.
        var runtime = readJson('sme-runtime') || {};
        var slotConfigs = runtime.slotConfigs || {};
        var slotVarModes = runtime.slotVarModes || {};
        var instanceDefaults =
            runtime.instanceDefaults || {};

        var slotCount =
            Object.keys(slotConfigs).length;
        dbg('Slot configs: ' + slotCount + ' slots');

        Object.keys(slotConfigs).forEach(function(sk) {
            dbg('  Slot ' + sk + ' : '
                + JSON.stringify(slotConfigs[sk]));
        });

        // Per-slot enabled map: true = activate MathQuill, false = skip.
        var slotEnabled = runtime.slotEnabled || {};
        var slotEnabledCount = Object.keys(slotEnabled).length;
        dbg('Slot enabled map: ' + slotEnabledCount + ' entries');

        // Shared context for sub-modules.
        var ctx = {
            MQ: MQ,
            defs: defs,
            slotConfigs: slotConfigs,
            slotVarModes: slotVarModes,
            slotEnabled: slotEnabled,
            defaultEnabled: runtime.defaultEnabled !== false,
            slotMaxDimension: runtime.slotMaxDimension || {},
            maxDimension: runtime.maxDimension || 0,
            // Free-text editor per slot and site default, and the optional adapter's options (#108).
            slotFreetextEditor: runtime.slotFreetextEditor || {},
            freetextEditor: runtime.freetextEditor || 'text',
            freetextTiny: runtime.freetextTiny || null,
            // STACK's consolidatesubscripts per slot and input (#126); missing = off.
            slotSubscripts: runtime.slotSubscripts || {},
            subscriptsUsage: runtime.subscriptsUsage || null,
            // STACK's insertstars per slot and input, every input the editor converts (#131).
            slotInsertStars: runtime.slotInsertStars || {},
            // The author's input modes per slot and input (#135, #136); missing = normal. They belong to
            // the same question usage as slotSubscripts.
            slotInputModes: runtime.slotInputModes || {},
            initialFields: Subscripts.initialFields(document),
            // For a field swapped in later: the rule of the question its slot holds now (#126).
            fetchSubscripts: fetchSubscripts,
            instanceDefaults: instanceDefaults,
            instanceVarMode: instanceVarMode,
            localeComma: localeComma,
            extractSlot: extractSlot,
            readSize: readSize,
            isCommaDecimal: isCommaDecimal,
            dbg: dbg
        };

        InputMethods.configure(ctx, runtime);
        // The input methods first (1.5): a field is built with the keys it starts with. One that cannot
        // be loaded does not keep the editors; each field then has another method or its STACK input.
        InputMethods.load(InputMethods.first(ctx), function() {
            loadFields(ctx);
        });
    }

    /**
     * Load the modules that build the editors.
     *
     * @param {Object} ctx Shared context.
     */
    function loadFields(ctx) {
        // Lazy-load field modules.
        require(
            ['local_stackmatheditor/input_fields'],
            function(inputFields) {
                dbg('input_fields module loaded.');
                inputFields.init(ctx);
            },
            function(err) {
                dbg('input_fields load error: ' + err);
            }
        );

        // Formula regions in STACK free-text answers (#107): a bar above the free-text
        // textarea, which stays the answer.
        require(
            ['local_stackmatheditor/freetext_fields'],
            function(freetextFields) {
                dbg('freetext_fields module loaded.');
                freetextFields.init(ctx);
            },
            function(err) {
                dbg('freetext_fields load error: ' + err);
            }
        );

        require(
            ['local_stackmatheditor/textarea_fields'],
            function(textareaFields) {
                dbg('textarea_fields module loaded.');
                textareaFields.init(ctx);
            },
            function(err) {
                dbg('textarea_fields load error: '
                    + err);
            }
        );
    }

    return /** @alias module:local_stackmatheditor/mathquill_init */ {

        /**
         * Initialize STACK MathEditor.
         *
         * @param {Object} params From PHP js_call_amd.
         */
        init: function(params) {
            setState('init-called');
            dbg('init() called.');

            var mqJsUrl = params.mathquillJsUrl;
            var mqCssUrl = params.mathquillCssUrl;

            // Locale comma detection.
            var lang = $('html').attr('lang') || 'en';
            var localeComma =
                /^(de|fr|es|it|nl|pt|ru|pl|cs|da|fi|nb|nn|sv|tr)/i
                    .test(lang);
            dbg('Comma decimal: ' + localeComma);
            dbg('Variable mode: '
                + (params.variableMode || 'single'));

            // Read definitions from DOM.
            var defs = readJson('sme-definitions') || {};
            var groupCount =
                Object.keys(
                    defs.groups || defs.elementGroups || {}
                ).length;
            var funcCount =
                (defs.functions || []).length;
            var unitCount =
                (defs.unitSymbols || []).length;
            dbg('Definitions: ' + groupCount
                + ' groups, ' + funcCount
                + ' functions, ' + unitCount + ' units');
            dbg('cmid: ' + (params.cmid || 0));

            // Load MathQuill.
            dbg('Loading MathQuill from: ' + mqJsUrl);
            loadCss(mqCssUrl);

            loadScript(mqJsUrl).then(function() {
                setState('mathquill-loaded');
                dbg('MathQuill loaded successfully.');
                boot(params, defs, localeComma);
                return null;
            }).fail(function(err) {
                // The plain STACK inputs stay as they are: nothing was hidden or replaced yet.
                setState('mathquill-failed');
                dbg('Failed to load MathQuill: '
                    + (err && err.message
                        ? err.message : err));
            });
        }
    };
});
