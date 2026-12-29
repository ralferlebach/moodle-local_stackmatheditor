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
 * Injects configure links for STACK questions on quiz pages.
 *
 * Data is read from a JSON script element (#sme-configure-data)
 * to avoid the 1024-char limit of js_call_amd().
 *
 * On mod-quiz-edit, also inserts a quiz-level configure option
 * into the quiz navigation <select>.
 * The STACK check already happened in PHP — if quizConfigureUrl is
 * present in the data object, STACK questions exist in this quiz.
 *
 * @module     local_stackmatheditor/configure_links
 * @package
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['jquery'], function($) {
    'use strict';

    /**
     * Write a developer-level debug message to the browser console.
     *
     * Only active when Moodle developer debug mode is enabled
     * (M.cfg.developerdebug is truthy). Silent on production sites.
     *
     * @param {string} msg Message to log.
     */
    function dbg(msg) {
        if (window.M && window.M.cfg && window.M.cfg.developerdebug) {
            window.console.log('[SME-links] ' + msg);
        }
    }

    /**
     * Read the JSON configuration element injected by the server.
     *
     * @returns {Object|null} Parsed configuration object or null.
     */
    function loadData() {
        var el = document.getElementById('sme-configure-data');
        if (!el) {
            return null;
        }
        try {
            return JSON.parse(el.textContent);
        } catch (e) {
            dbg('parse error: ' + e.message);
            return null;
        }
    }

    /**
     * Build the configure URL for a specific question or quiz: always a page of this site, whatever
     * the data element of the page holds (#179).
     *
     * @param {number} cmid   Course module ID.
     * @param {number} qbeid  Question bank entry ID.
     * @param {number} qid    Question ID.
     * @param {string} ret    Return URL.
     * @returns {string} Complete URL string.
     */
    function buildUrl(cmid, qbeid, qid, ret) {
        var root = (window.M && window.M.cfg && window.M.cfg.wwwroot) || '';
        var url = root + '/local/stackmatheditor/configure.php?cmid=' + encodeURIComponent(cmid);
        if (qbeid) {
            url += '&qbeid=' + encodeURIComponent(qbeid);
        }
        if (qid) {
            url += '&questionid=' + encodeURIComponent(qid);
        }
        if (ret) {
            url += '&returnurl=' + encodeURIComponent(ret);
        }
        return url;
    }

    /**
     * Create a plain text anchor element.
     *
     * The text is a language string and goes in as a text node (#115): jQuery's append() parses
     * a string that looks like markup as HTML, and a translation is not a template. The icon is a
     * separate, hidden element; the accessible name is the text.
     *
     * @param {string} href  Link target URL.
     * @param {string} text  Link text.
     * @returns {jQuery} Anchor element.
     */
    function createTextLink(href, text) {
        return $('<a>')
            .attr('href', href)
            .attr('title', text)
            .addClass('sme-configure-link')
            .append($('<i>').addClass('fa fa-calculator').attr('aria-hidden', 'true'))
            .append(document.createTextNode(' ' + String(text)));
    }

    /**
     * Create an icon-only anchor element with a settings gear icon.
     *
     * @param {string} href   Link target URL.
     * @param {string} title  Tooltip/aria-label text.
     * @returns {jQuery} Anchor element.
     */
    function createIconLink(href, title) {
        return $('<a>')
            .attr('href', href)
            .attr('title', title)
            // Spacing for Bootstrap 4 (ml/mr, Moodle 4.5) and 5 (ms/me, Moodle 5.x); the colour is
            // the theme's link colour, so it follows the dark colour mode.
            .addClass('sme-configure-edit-link ml-1 mr-1 ms-1 me-1')
            .css({'font-size': '1em', 'text-decoration': 'none'})
            // Only an icon: the accessible name comes from aria-label, set as an attribute (#115).
            .attr('aria-label', title)
            .append($('<i>').addClass('fa fa-calculator fa-fw').attr('aria-hidden', 'true'));
    }

    /**
     * A positive integer id from the server, or 0.
     *
     * Ids and slot numbers are put into selectors; anything but digits would change the selector.
     *
     * @param {*} value Value from the JSON data.
     * @returns {number} The id, or 0.
     */
    function intId(value) {
        var text = String(value === undefined || value === null ? '' : value);
        return /^[1-9][0-9]*$/.test(text) ? parseInt(text, 10) : 0;
    }

    // ── Attempt page ─────────────────────────────────────────────────────────

    /**
     * Find the question container element for a given slot number.
     *
     * @param {number} slot Slot number.
     * @returns {jQuery} Container element or empty jQuery object.
     */
    function findContainer(slot) {
        slot = intId(slot);
        if (!slot) {
            return $();
        }
        // Compared, not built into a selector or a pattern (#122): the id ends in "-<slot>".
        var suffix = '-' + slot;
        var $c = $('.que').filter(function() {
            return this.id.slice(-suffix.length) === suffix;
        });
        if ($c.length) {
            return $c.first();
        }
        var $m = $('[id^="question-"]').filter(function() {
            var m = /^question-\d+-(\d+)$/.exec(this.id);
            return m !== null && m[1] === String(slot);
        });
        return $m.length ? $m.first() : $();
    }

    /**
     * Inject configure links into all STACK question slots on attempt/review pages.
     *
     * @param {Object} data Configuration data from the server.
     * @returns {void}
     */
    function injectAttemptLinks(data) {
        var slots = data.slots || {};
        var count = 0;
        Object.keys(slots).forEach(function(slot) {
            if (doAttemptSlot(data, slot, slots[slot])) {
                count++;
            }
        });
        dbg('attempt: ' + count + ' injected');
    }

    /**
     * Inject a configure link for a single attempt slot.
     *
     * @param {Object} data Configuration data from the server.
     * @param {string} slot Slot number as string key.
     * @param {Object} sd   Slot-specific data (url, qbeid, qid, name).
     * @returns {void}
     */
    function doAttemptSlot(data, slot, sd) {
        var url = buildUrl(data.cmid, sd.qbeid, sd.questionid, data.returnUrl);
        var $w = $('<div>').addClass('sme-configure-wrapper mt-1')
            .append(createTextLink(url, data.linkText));

        var $c = findContainer(slot);
        if (!$c.length) {
            dbg('slot ' + slot + ': not found');
            return false;
        }
        var $info = $c.find('.info');
        if ($info.length) {
            var $edit = $info.find('a[href*="editquestion"]');
            if ($edit.length) {
                $edit.first().closest('div, span, p').after($w);
                return true;
            }
            $info.append($w);
            return true;
        }
        var $f = $c.find('.formulation');
        if ($f.length) {
            $f.before($w);
            return true;
        }
        $c.prepend($w);
        return true;
    }

    // ── Edit page ─────────────────────────────────────────────────────────────

    /**
     * Inject a "Set up STACK MathQuill Editor" option into the quiz edit nav selector.
     *
     * Moodle's YUI urlselect module redirects to window.location.href = value,
     * so a full URL as option value works. We also bind our own handler with
     * stopImmediatePropagation to ensure reliable navigation regardless of
     * which Moodle version's handler fires first.
     *
     * @param {Object} data Configuration data from the server.
     * @returns {void}
     */
    function injectQuizNavOption(data) {
        /**
         * Whether a URL belongs to this Moodle site (#122): the redirect never leaves it.
         *
         * @param {string} url Absolute URL.
         * @returns {boolean} True for this site's wwwroot.
         */
        function sameSite(url) {
            var root = (window.M && window.M.cfg && window.M.cfg.wwwroot) ? window.M.cfg.wwwroot + '/' : '';
            return root !== '' && String(url).indexOf(root) === 0;
        }

        if (!data.quizConfigureUrl || !data.quizLinkText) {
            dbg('quiz nav: no quizConfigureUrl, skipping');
            return;
        }

        // Stable selector — the YUI-generated id is not reliable.
        var $select = $('form[action*="jumpto.php"] select[name="jump"]');
        if (!$select.length) {
            dbg('quiz nav select not found');
            return;
        }

        // Avoid double-injection.
        if ($select.find('option[data-sme="quiz"]').length) {
            dbg('quiz nav option already present');
            return;
        }

        var fullUrl = data.quizConfigureUrl;

        var $option = $('<option>')
            .val(fullUrl)
            .attr('data-sme', 'quiz')
            .text(data.quizLinkText);

        // A jQuery element, not a string (#122).
        // nosemgrep: jquery-insecure-method
        $select.append($option);

        // Intercept change on the select. We use stopImmediatePropagation so
        // Moodle's YUI handler cannot interfere when our option is chosen.
        // For other options we do nothing and let the existing handler work.
        $select.on('change.sme', function(e) {
            var $sel = $(this).find('option:selected');
            if ($sel.attr('data-sme') === 'quiz') {
                e.stopImmediatePropagation();
                if (sameSite(fullUrl)) {
                    // The server's moodle_url of configure.php, checked to be on this site (#122).
                    // nosemgrep: js-open-redirect-from-function
                    window.location.href = fullUrl;
                }
            }
        });

        dbg('quiz nav option injected: ' + fullUrl);
    }

    /**
     * Inject configure icon links next to each STACK question on the quiz edit page.
     *
     * @param {Object} data Configuration data from the server.
     * @returns {void}
     */
    function injectEditLinks(data) {
        // 1. Per-question icon links.
        var questions = data.questions || [];
        var count = 0;
        var i;
        for (i = 0; i < questions.length; i++) {
            if (doEditQuestion(data, questions[i])) {
                count++;
            }
        }
        dbg('edit: ' + count + '/' + questions.length + ' question links injected');

        // 2. Quiz-level option in navigation selector.
        injectQuizNavOption(data);
    }

    /**
     * Whether an anchor is the question bank's edit link of exactly this question (PW-1).
     *
     * The link's URL is parsed: its path is question/bank/editquestion/question.php and its "id"
     * parameter is the question id. A substring test ("id=2") also matched "cmid=2" and "id=12"
     * and put the link of one question into another question's row (CI run 48400280150). The
     * question bank entry id is a different number and is never compared with this parameter.
     *
     * @param {Element} a Anchor.
     * @param {number} qid Question id.
     * @returns {boolean} True for the edit link of this question.
     */
    function isEditLinkOf(a, qid) {
        var url;
        try {
            url = new URL(a.getAttribute('href') || '', window.location.href);
        } catch (e) {
            return false;
        }
        return /\/question\/bank\/editquestion\/question\.php$/.test(url.pathname)
            && url.searchParams.get('id') === String(qid);
    }

    /**
     * The quiz edit page's row of a slot: li#slot-<slot> in Moodle 4.5 to 5.3.
     *
     * @param {number} slot Slot number.
     * @returns {jQuery} The row, or nothing.
     */
    function slotRow(slot) {
        slot = intId(slot);
        var row = slot ? document.getElementById('slot-' + slot) : null;
        // A DOM element found by its id, not a selector string (#122).
        // nosemgrep: jquery-insecure-selector
        return row ? $(row) : $();
    }

    /**
     * Put the icon link into a question row: its actions, else after its edit link.
     *
     * @param {jQuery} $row The row.
     * @param {jQuery} $icon Icon link.
     * @param {number} qid Question id.
     * @returns {boolean} True when placed.
     */
    function placeInRow($row, $icon, qid) {
        var $actions = $row.find('.activity-actions, .actions').first();
        if ($actions.length) {
            $actions.prepend($icon.clone(true));
            return true;
        }
        var $edit = $row.find('a').filter(function() {
            return qid && isEditLinkOf(this, qid);
        });
        if ($edit.length) {
            $edit.first().after($icon.clone(true));
            return true;
        }
        return false;
    }

    /**
     * Executes the question edit configurator links.
     *
     * The link goes into the row of its own question only (PW-1). The row is the slot's row; when
     * the page has no slot row, it is the row of the one edit link of exactly this question id;
     * the last resort is the one link with exactly this question's name, used only when no other
     * question of the quiz has that name. Anything ambiguous gets no link rather than a link in
     * the wrong place.
     *
     * @param {Object} data Configuration data from the server.
     * @param {Object} q Question data from the server.
     * @returns {bool}
     */
    function doEditQuestion(data, q) {
        var url = buildUrl(data.cmid, q.qbeid, q.questionid, data.returnUrl);
        var $icon = createIconLink(url, data.linkText);
        var qid = intId(q.questionid);

        // 1. The slot's row.
        var $row = slotRow(q.slot);
        if ($row.length && placeInRow($row, $icon, qid)) {
            return true;
        }

        // 2. The edit link of exactly this question, when it belongs to one row only.
        if (qid) {
            var $edit = $('a').filter(function() {
                return isEditLinkOf(this, qid);
            });
            var rows = [];
            $edit.each(function() {
                var r = $(this).closest('li.activity, li.slot, .activity-wrapper, [data-for="cmitem"]').get(0);
                if (r && rows.indexOf(r) === -1) {
                    rows.push(r);
                }
            });
            if (rows.length === 1 && placeInRow($(rows[0]), $icon, qid)) {
                return true;
            }
            if ($edit.length === 1 && rows.length === 0) {
                $edit.first().after($icon.clone(true));
                return true;
            }
            if (rows.length > 1) {
                dbg('edit q=' + qid + ': edit links in ' + rows.length + ' rows, no link');
                return false;
            }
        }

        // 3. Fallback: exactly one link with exactly this name - compared as text, never parsed -
        // and no other question of this quiz with the same name.
        var name = String(q.name || '');
        var sameName = (data.questions || []).filter(function(other) {
            return String(other.name || '') === name;
        }).length;
        if (name !== '' && sameName === 1) {
            var $nameLink = $('a').filter(function() {
                return $(this).text().trim() === name;
            });
            if ($nameLink.length === 1) {
                $nameLink.after($icon.clone(true));
                return true;
            }
        }

        dbg('edit q=' + q.questionid + ': no unambiguous place, no link');
        return false;
    }

    // ── Run ───────────────────────────────────────────────────────────────────

    /**
     * Route to the correct injection function based on page mode.
     *
     * @param {Object} data Configuration data from the server.
     * @returns {void}
     */
    function run(data) {
        dbg('run: mode=' + data.mode);
        if (data.mode === 'attempt') {
            injectAttemptLinks(data);
        } else if (data.mode === 'edit') {
            injectEditLinks(data);
        }
    }

    return /** @alias module:local_stackmatheditor/configure_links */ {
        /** For tests: the elements this module creates. */
        _createTextLink: createTextLink,
        _createIconLink: createIconLink,
        _run: run,
        init: function() {
            dbg('init');
            $(document).ready(function() {
                var data = loadData();
                if (data) {
                    run(data);
                    return;
                }
                // Single retry for race condition with inline JS element creation.
                setTimeout(function() {
                    data = loadData();
                    if (data) {
                        run(data);
                    } else {
                        dbg('no data found');
                    }
                }, 50);
            });
        }
    };
});
