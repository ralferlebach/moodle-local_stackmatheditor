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
 * Markdown <-> editor HTML for STACK free-text answers in Moodle's text editor (#108).
 *
 * The answer STACK stores stays Markdown with formula regions (docs/FREETEXT-FORMULAS.md). The
 * text editor works on an HTML projection of it, made by this codec, and the codec writes the
 * Markdown back. The projection covers a deliberately small format - paragraphs, line breaks,
 * bold, italic, bulleted and numbered lists, and the formula regions as formula objects - and
 * is used only when it is lossless for the answer at hand: toMarkdown(toHtml(md)) === md.
 * Everything else (headings, links, quotes, tables, HTML, unusual spacing) keeps the plain
 * textarea, so no answer is ever rewritten by merely opening it.
 *
 * Formula objects carry their source and kind as data attributes; the visible text is the
 * source as well, so no rendered formula is ever the only copy.
 *
 * @module     local_stackmatheditor/markdown_codec
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {
    'use strict';

    /** @var {string} Version of the format contract. */
    var CONTRACT = 'freetext-markdown-1';

    /** @var {string} Class of formula objects. */
    var FORMULA = 'sme-formula';

    /**
     * HTML-escape text.
     *
     * @param {string} s Text.
     * @returns {string} Escaped.
     */
    function esc(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    /** @var {number} Counter for the identities of formula objects. */
    var seq = 0;

    /**
     * A new identity for a formula object, unique on the page.
     *
     * @returns {string} Identity.
     */
    function newId() {
        seq += 1;
        return 'sme-f' + Date.now().toString(36) + '-' + seq;
    }

    /**
     * A formula object.
     *
     * The object is not editable as text (one unit for the editor, opened by the formula editor
     * only); it carries its kind, its source and its own identity. Its visible text is the source,
     * so it is never the only copy of anything.
     *
     * @param {string} kind am-inline, am-block, tex-inline or tex-display.
     * @param {string} source Source between the delimiters.
     * @param {string} [id] Identity; a new one when omitted.
     * @returns {string} HTML.
     */
    function formulaHtml(kind, source, id) {
        var tag = kind === 'am-block' || kind === 'tex-display' ? 'div' : 'span';
        return '<' + tag + ' class="' + FORMULA + '" contenteditable="false" data-sme-id="' + esc(id || newId())
            + '" data-sme-kind="' + kind + '" data-sme-source="' + esc(source) + '">' + esc(source) + '</' + tag + '>';
    }

    /**
     * Inline Markdown to HTML: escapes, formulas, bold, italic, line breaks.
     *
     * @param {string} s Inline Markdown (may contain "\n").
     * @returns {string} HTML.
     */
    function inlineHtml(s) {
        var out = '';
        var i = 0;
        var stack = [];
        while (i < s.length) {
            var ch = s.charAt(i);
            var rest = s.slice(i);
            var m;
            if (ch === '\\' && i + 1 < s.length && /[\\`*_#>+\-.<&]/.test(s.charAt(i + 1))) {
                out += esc(s.charAt(i + 1));
                i += 2;
            } else if (ch === '&' && rest.indexOf('&#40;') === 0) {
                // The one entity toMarkdown writes ("](" would start a link).
                out += '(';
                i += 5;
            } else if (ch === '\\' && s.charAt(i + 1) === '(' && (m = /^\\\(([\s\S]*?)\\\)/.exec(rest))) {
                out += formulaHtml('tex-inline', m[1]);
                i += m[0].length;
            } else if (ch === '`' && (m = /^`([^`\n]*)`/.exec(rest))) {
                out += formulaHtml('am-inline', m[1]);
                i += m[0].length;
            } else if (ch === '*') {
                // A run of stars opens or closes emphasis: ** strong, * em, *** both.
                var n = /^\*+/.exec(rest)[0].length;
                i += n;
                while (n > 0) {
                    var top = stack[stack.length - 1];
                    if (n >= 2 && top === 'strong') {
                        stack.pop();
                        out += '</strong>';
                        n -= 2;
                    } else if (top === 'em') {
                        stack.pop();
                        out += '</em>';
                        n -= 1;
                    } else if (n >= 2) {
                        stack.push('strong');
                        out += '<strong>';
                        n -= 2;
                    } else {
                        stack.push('em');
                        out += '<em>';
                        n -= 1;
                    }
                }
            } else if (ch === '\n') {
                out += '<br>';
                i += 1;
            } else {
                out += esc(ch);
                i += 1;
            }
        }
        // An unclosed emphasis: not lossless (the round trip fails and the textarea stays).
        while (stack.length) {
            out += '</' + stack.pop() + '>';
        }
        return out;
    }

    /**
     * Markdown answer to the editor's HTML.
     *
     * @param {string} md Markdown (line breaks LF, as a textarea's value has them).
     * @returns {string} HTML.
     */
    function toHtml(md) {
        var text = String(md || '').replace(/\r\n?/g, '\n');
        if (text === '') {
            return '';
        }
        var blocks = text.split('\n\n');
        return blocks.map(function(block) {
            var lines = block.split('\n');
            if (lines.length >= 3 && lines[0] === '`' && lines[lines.length - 1] === '`') {
                return formulaHtml('am-block', lines.slice(1, -1).join('\n'));
            }
            var tex = /^\\\[([\s\S]*)\\\]$/.exec(block);
            if (tex) {
                return formulaHtml('tex-display', tex[1]);
            }
            if (lines.every(function(l) {
                return /^- /.test(l);
            })) {
                return '<ul>' + lines.map(function(l) {
                    return '<li>' + inlineHtml(l.slice(2)) + '</li>';
                }).join('') + '</ul>';
            }
            if (lines.every(function(l, k) {
                return l.indexOf((k + 1) + '. ') === 0;
            })) {
                return '<ol>' + lines.map(function(l, k) {
                    return '<li>' + inlineHtml(l.slice(String(k + 1).length + 2)) + '</li>';
                }).join('') + '</ol>';
            }
            return '<p>' + inlineHtml(block) + '</p>';
        }).join('');
    }

    /**
     * Escape prose for Markdown, so that it reads back as the same text.
     *
     * @param {string} s Text of a text node.
     * @param {boolean} lineStart The text begins a line.
     * @returns {string} Markdown.
     */
    function escText(s, lineStart) {
        // Markdown would read these as formatting, an HTML tag, an entity or a link: escaped, so
        // STACK shows exactly the typed text. "](" cannot take a backslash ("\\(" starts LaTeX):
        // its "(" becomes the entity &#40;, which Markdown reads as "(".
        // U+FEFF is the editor's caret placeholder next to a formula object, never text.
        var out = s.replace(/\ufeff/g, '').replace(/\u00a0/g, ' ').replace(/([\\`*_<])/g, '\\$1')
            .replace(/&(?=#?[A-Za-z0-9]+;)/g, '\\&').replace(/\]\(/g, ']&#40;');
        if (lineStart) {
            out = out.replace(/^(\s*)([#>+])/, '$1\\$2').replace(/^(\s*)- /, '$1\\- ').replace(/^(\s*)(\d+)\. /, '$1$2\\. ');
        }
        return out;
    }

    /**
     * Is this one of the editor's own helper elements (caret containers, selection markers)?
     *
     * @param {Element} el Element.
     * @returns {boolean} True when it is no content.
     */
    function isBogus(el) {
        return el.getAttribute('data-mce-bogus') === 'all' || el.hasAttribute('data-mce-caret')
            || el.hasAttribute('data-mce-type') && el.getAttribute('data-mce-type') === 'bookmark';
    }

    /**
     * Inline content of an element to Markdown.
     *
     * @param {Node} node Element.
     * @param {Object} state {lineStart}.
     * @returns {string} Markdown.
     */
    function inlineMd(node, state) {
        var out = '';
        for (var c = node.firstChild; c; c = c.nextSibling) {
            if (c.nodeType === 3) {
                var t = escText(c.nodeValue, state.lineStart);
                if (t !== '') {
                    state.lineStart = false;
                }
                out += t;
            } else if (c.nodeType === 1) {
                var tag = c.tagName.toLowerCase();
                if (isBogus(c)) {
                    continue;
                }
                if (c.classList && c.classList.contains(FORMULA)) {
                    out += formulaMd(c);
                    state.lineStart = false;
                } else if (tag === 'br') {
                    // Tiny's trailing <br data-mce-bogus> in an empty paragraph is no line break.
                    if (c.getAttribute('data-mce-bogus') === null || c.nextSibling) {
                        out += '\n';
                        state.lineStart = true;
                    }
                } else if (tag === 'strong' || tag === 'b') {
                    out += '**' + inlineMd(c, state) + '**';
                } else if (tag === 'em' || tag === 'i') {
                    out += '*' + inlineMd(c, state) + '*';
                } else {
                    // Anything else contributes its text only (Tiny's own markers, spans).
                    out += inlineMd(c, state);
                }
            }
        }
        return out;
    }

    /**
     * A formula object back to its delimited source.
     *
     * @param {Element} el Formula element.
     * @returns {string} Markdown.
     */
    function formulaMd(el) {
        var kind = el.getAttribute('data-sme-kind');
        var src = el.getAttribute('data-sme-source') || '';
        if (kind === 'am-block') {
            return '`\n' + src + '\n`';
        }
        if (kind === 'tex-display') {
            return '\\[' + src + '\\]';
        }
        if (kind === 'tex-inline') {
            return '\\(' + src + '\\)';
        }
        return '`' + src + '`';
    }

    /**
     * A list element to Markdown.
     *
     * @param {Element} list ul or ol.
     * @param {string} tag 'ul' or 'ol'.
     * @returns {string} Markdown ('' for a list without items).
     */
    function listMd(list, tag) {
        var n = 0;
        var items = [];
        for (var li = list.firstChild; li; li = li.nextSibling) {
            if (li.nodeType === 1 && li.tagName.toLowerCase() === 'li') {
                n++;
                items.push((tag === 'ul' ? '- ' : n + '. ') + inlineMd(li, {lineStart: false}));
            }
        }
        return items.join('\n');
    }

    /**
     * The editor's content back to Markdown.
     *
     * @param {Node} root Container of the editor's blocks (Tiny's body, or a parsed fragment).
     * @returns {string} Markdown.
     */
    function toMarkdown(root) {
        var blocks = [];
        var loose = null;
        for (var c = root.firstChild; c; c = c.nextSibling) {
            var element = c.nodeType === 1;
            var tag = element ? c.tagName.toLowerCase() : '';
            if (element && isBogus(c)) {
                continue;
            }
            if (element && c.classList.contains(FORMULA) && tag === 'div') {
                loose = null;
                blocks.push(formulaMd(c));
            } else if (tag === 'ul' || tag === 'ol') {
                loose = null;
                blocks.push(listMd(c, tag));
            } else if (tag === 'p' || tag === 'div') {
                loose = null;
                blocks.push(inlineMd(c, {lineStart: true}));
            } else if (c.nodeType === 3 || element) {
                // Inline content directly in the body: one paragraph with its neighbours.
                var wrap = c.ownerDocument.createElement('p');
                wrap.appendChild(c.cloneNode(true));
                var piece = inlineMd(wrap, {lineStart: loose === null});
                if (loose === null) {
                    loose = blocks.length;
                    blocks.push(piece);
                } else {
                    blocks[loose] += piece;
                }
            }
        }
        return blocks.filter(function(b) {
            return b !== '';
        }).join('\n\n');
    }

    /**
     * Parse HTML into a detached container (for toMarkdown).
     *
     * @param {string} html HTML.
     * @param {Document} [doc] Document to use.
     * @returns {Element} Container.
     */
    function fragment(html, doc) {
        // An inert document of its own: nothing in it loads or runs (#122). The codec's HTML is
        // escaped anyway; this is what the round-trip check parses.
        var parsed = new ((doc && doc.defaultView && doc.defaultView.DOMParser) || window.DOMParser)()
            .parseFromString('<div>' + html + '</div>', 'text/html');
        return parsed.body.firstChild;
    }

    /**
     * Add a run of text to an inline structure, merged with a run of the same emphasis.
     *
     * @param {Array<string>} out Items.
     * @param {string} marks Emphasis.
     * @param {string} text Text of a text node.
     */
    function addText(out, marks, text) {
        var t = text.replace(/\ufeff/g, '').replace(/\u00a0/g, ' ');
        if (t === '') {
            return;
        }
        var last = out[out.length - 1];
        if (last && last.indexOf('T' + marks + ':') === 0) {
            out[out.length - 1] = last + t;
        } else {
            out.push('T' + marks + ':' + t);
        }
    }

    /**
     * The emphasis inside an element.
     *
     * @param {string} tag Tag name.
     * @param {string} marks Emphasis outside.
     * @returns {string} Emphasis inside ('', 'b', 'i', 'bi').
     */
    function marksIn(tag, marks) {
        var add = '';
        if ((tag === 'strong' || tag === 'b') && marks.indexOf('b') < 0) {
            add = 'b';
        } else if ((tag === 'em' || tag === 'i') && marks.indexOf('i') < 0) {
            add = 'i';
        }
        return (marks + add).split('').sort().join('');
    }

    /** @var {RegExp} Elements that are blocks: none of them can be inside a paragraph or a list item. */
    var BLOCK = /^(p|div|ul|ol|li|h\d|blockquote|pre|table)$/;

    /**
     * Inline structure of an element: runs of text with their emphasis, line breaks, formulas.
     *
     * @param {Node} node Element.
     * @param {string} marks Emphasis in effect ('', 'b', 'i', 'bi').
     * @param {Array<string>} out Items, appended to.
     * @returns {boolean} False when the element holds something the format cannot (a block).
     */
    function inlineStructure(node, marks, out) {
        for (var c = node.firstChild; c; c = c.nextSibling) {
            if (c.nodeType === 3) {
                addText(out, marks, c.nodeValue);
                continue;
            }
            if (c.nodeType !== 1 || isBogus(c)) {
                continue;
            }
            var tag = c.tagName.toLowerCase();
            if (c.classList && c.classList.contains(FORMULA)) {
                out.push(formulaKey(c));
            } else if (tag === 'br') {
                if (c.getAttribute('data-mce-bogus') === null || c.nextSibling) {
                    out.push('BR');
                }
            } else if (BLOCK.test(tag) || !inlineStructure(c, marksIn(tag, marks), out)) {
                return false;
            }
        }
        return true;
    }

    /**
     * The structure item of a formula object.
     *
     * @param {Element} el Formula element.
     * @returns {string}
     */
    function formulaKey(el) {
        return 'F:' + el.getAttribute('data-sme-kind') + ':' + (el.getAttribute('data-sme-source') || '');
    }

    /**
     * Structure of a list, or null when it holds what the format cannot (a nested list).
     *
     * @param {Element} list ul or ol.
     * @param {string} tag 'ul' or 'ol'.
     * @returns {string|null} Structure ('' for a list without items).
     */
    function listStructure(list, tag) {
        var items = [];
        for (var li = list.firstChild; li; li = li.nextSibling) {
            if (li.nodeType === 1 && li.tagName.toLowerCase() === 'li') {
                var inner = [];
                if (!inlineStructure(li, '', inner)) {
                    return null;
                }
                items.push(inner.join('|'));
            } else if ((li.nodeType === 1 && !isBogus(li)) || (li.nodeType === 3 && li.nodeValue.trim() !== '')) {
                return null;
            }
        }
        return items.length ? tag + '[' + items.join('][') + ']' : '';
    }

    /**
     * Block structure of the editor's content, as the answer's reader would see it.
     *
     * Two contents with the same structure are the same answer: same blocks, same text, same
     * emphasis on every character, same formulas (kind and source). Empty blocks carry nothing.
     * A content the format cannot hold (a nested list, a block inside a list item) has none.
     *
     * @param {Node} root Container of the blocks.
     * @returns {string|null} Structure, or null when the format cannot hold the content.
     */
    function structure(root) {
        var blocks = [];
        var loose = null;
        for (var c = root.firstChild; c; c = c.nextSibling) {
            var element = c.nodeType === 1;
            var tag = element ? c.tagName.toLowerCase() : '';
            var items = [];
            var block;
            if (element && isBogus(c)) {
                continue;
            }
            if (element && c.classList.contains(FORMULA) && tag === 'div') {
                block = formulaKey(c);
            } else if (tag === 'ul' || tag === 'ol') {
                block = listStructure(c, tag);
            } else if (tag === 'p' || tag === 'div') {
                block = inlineStructure(c, '', items) ? 'P:' + items.join('|') : null;
            } else {
                // Inline content directly in the container: one paragraph with its neighbours.
                var wrap = c.ownerDocument.createElement('p');
                wrap.appendChild(c.cloneNode(true));
                if (!inlineStructure(wrap, '', items)) {
                    return null;
                }
                if (loose !== null) {
                    blocks[loose] += (items.length ? '|' : '') + items.join('|');
                    continue;
                }
                loose = blocks.length;
                blocks.push('P:' + items.join('|'));
                continue;
            }
            if (block === null) {
                return null;
            }
            loose = null;
            blocks.push(block);
        }
        return blocks.filter(function(b) {
            return b !== 'P:' && b !== '';
        }).join('\n');
    }

    /**
     * Can the editor's content be stored as this Markdown without losing anything?
     *
     * True when the Markdown, projected again, has the same structure as the content: reopening
     * the answer shows what the student saw. Checked before every write.
     *
     * @param {Node} root The editor's content.
     * @param {string} md The Markdown toMarkdown() made of it.
     * @param {Document} [doc] Document to parse in.
     * @returns {boolean}
     */
    function storable(root, md, doc) {
        var mine = structure(root);
        return mine !== null && structure(fragment(toHtml(md), doc)) === mine;
    }

    /**
     * Can this answer be edited in the text editor without changing a character?
     *
     * @param {string} md Markdown.
     * @param {Document} [doc] Document to parse in.
     * @returns {boolean} True when the projection is lossless.
     */
    function lossless(md, doc) {
        var text = String(md || '').replace(/\r\n?/g, '\n');
        // Spacing the editor does not keep: blank-line runs, a break at the start or end, blanks
        // at the start or end of a line, tabs.
        if (/\n\n\n|^\n|\n$|\t|^ | $|\n | \n/.test(text)) {
            return false;
        }
        return toMarkdown(fragment(toHtml(text), doc)) === text;
    }

    return {
        CONTRACT: CONTRACT,
        FORMULA: FORMULA,
        toHtml: toHtml,
        toMarkdown: toMarkdown,
        fragment: fragment,
        lossless: lossless,
        structure: structure,
        storable: storable,
        formulaHtml: formulaHtml,
        formulaMd: formulaMd
    };
});
