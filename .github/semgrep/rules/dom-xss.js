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
