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

// @copyright 2026 Ralf Erlebach
// @license https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
//
// Semgrep rule tests for dom-xss.yaml (#122 D01). Test data only.
/* eslint-disable */

function unsafeHtml(el, label) {
    // ruleid: sme-dom-xss-html-sink
    el.innerHTML = '<b>' + label + '</b>';
    // ruleid: sme-dom-xss-html-sink
    el.insertAdjacentHTML('beforeend', label);
    // ruleid: sme-dom-xss-html-sink
    $(el).html(label);
    // ruleid: sme-dom-xss-html-sink
    el.outerHTML = `<i>${label}</i>`;
}

function unsafeJquery($list, name) {
    // ruleid: sme-dom-xss-jquery-string-insert
    $list.append('<li>' + name + '</li>');
    // ruleid: sme-dom-xss-jquery-string-insert
    $list.before(`<span>${name}</span>`);
    // ruleid: sme-dom-xss-jquery-string-insert
    return $('<a href="' + name + '">');
}

function unsafeUrl($a, input) {
    var target = location.hash.substring(1);
    // ruleid: sme-dom-xss-url-taint
    $a.attr('href', target);
    var next = $(input).val();
    // ruleid: sme-dom-xss-url-taint
    window.location.href = next;
}

function safeText(el, label, $list, url) {
    // ok: sme-dom-xss-html-sink
    el.innerHTML = '<i class="fa fa-plus" aria-hidden="true"></i>';
    // ok: sme-dom-xss-html-sink
    $(el).html('<i class="fa fa-times"></i>');
    // ok: sme-dom-xss-html-sink
    el.textContent = label;
    // ok: sme-dom-xss-html-sink
    $(el).text(label);
    // ok: sme-dom-xss-jquery-string-insert
    $list.append($('<li>').text(label));
    // ok: sme-dom-xss-jquery-string-insert
    $list.append(document.createTextNode(' ' + String(label)));
    // ok: sme-dom-xss-url-taint
    $('<a>').attr('href', url);
    var page = encodeURIComponent(location.hash);
    // ok: sme-dom-xss-url-taint
    $('<a>').attr('href', '/local/x.php?from=' + page);
}

function safeSelectorAndConstantTemplate(el, slot) {
    // ok: sme-dom-xss-jquery-string-insert
    var $c = $('[id$="-' + slot + '"].que');
    // ok: sme-dom-xss-html-sink
    el.innerHTML = `<hr>`;
    return $c;
}

function messageSource() {
    window.addEventListener('message', function(e) {
        // ruleid: sme-dom-xss-url-taint
        window.location.href = e.data;
    });
}

function ownRedirect(data) {
    var fullUrl = data.quizConfigureUrl;
    // ok: sme-dom-xss-url-taint
    window.location.href = fullUrl;
}
