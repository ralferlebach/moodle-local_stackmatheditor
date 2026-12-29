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
 * #108: the Markdown <-> HTML codec behind the text editor for STACK free text.
 *
 * - The supported format round-trips byte for byte: paragraphs, line breaks, bold, italic, lists,
 *   all four formula kinds, escaped characters.
 * - Anything outside it is detected as not lossless (the plain textarea stays): headings, links,
 *   quotes, HTML, blank-line runs, unclosed emphasis, Maxima's ** in prose.
 * - What the editor produces (Tiny's markup: <b>, <i>, nbsp, bogus <br>, bare text, unknown
 *   tags) becomes Markdown that STACK reads as the same text; prose characters that Markdown
 *   would read as formatting are escaped.
 * - Formula objects keep their source as data; no HTML of the editor reaches the answer.
 *
 * @copyright  2026 Ralf Erlebach
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const {loadAmd} = require('./amd_loader');

const codec = loadAmd('markdown_codec');
const back = (html) => codec.toMarkdown(codec.fragment(html));

describe('the supported format round-trips byte for byte', () => {
    test.each([
        [''],
        ['One line.'],
        ['First paragraph.\n\nSecond paragraph.'],
        ['Line one\nline two in the same paragraph.'],
        ['This is **bold**, *italic* and ***both***.'],
        ['- first\n- second with `x^2`\n- third'],
        ['1. one\n2. two\n3. three'],
        ['So `y=2x+1` and \\(x^{2}\\) hold.'],
        ['Working:\n\n`\nx^2-4=0\nx=2\n`\n\nDone.'],
        ['\\[\\int_0^1 x\\,dx\\]'],
        ['Price $5, 100 % sure, \u00fcnicode \u2192 \u2200.'],
        ['Literal \\*star\\*, \\_under\\_, \\`tick\\` and \\\\ backslash.'],
        ['\\- not a list\n1\\. not a list either\n\\# no heading'],
        ['{@a+b@} stays as typed.'],
        ['A formula at the end `x`'],
        ['**`x` in bold**']
    ])('%j', (md) => {
        expect(codec.lossless(md)).toBe(true);
        expect(back(codec.toHtml(md))).toBe(md);
    });
});

describe('outside the format: the textarea stays', () => {
    test.each([
        ['# Heading'],
        ['[link](https://example.org)'],
        ['> quote'],
        ['<b>html</b>'],
        ['a\n\n\nb'],
        ['*unclosed'],
        ['2**3 is Maxima'],
        ['- list\nnot list'],
        ['3. starts at three'],
        ['trailing newline\n'],
        ['a_b'],
        ['`\nunclosed block']
    ])('%j', (md) => {
        expect(codec.lossless(md)).toBe(false);
    });

    test('CRLF line breaks are the browser\'s and count as LF', () => {
        expect(codec.lossless('a\r\nb')).toBe(true);
    });
});

describe('what the editor produces becomes Markdown STACK reads the same way', () => {
    test.each([
        ['<p>Plain text.</p>', 'Plain text.'],
        ['<p><b>bold</b> and <i>italic</i></p>', '**bold** and *italic*'],
        ['<p>a&nbsp; b</p>', 'a  b'],
        ['<p>2*3 and a_b and `x`</p>', '2\\*3 and a\\_b and \\`x\\`'],
        ['<p>- no list</p>', '\\- no list'],
        ['<p>1. no list</p>', '1\\. no list'],
        ['<p># no heading</p>', '\\# no heading'],
        ['<p>a&lt;b, &amp;amp; and [x](y)</p>', 'a\\<b, \\&amp; and [x]&#40;y)'],
        ['<p>empty next<br data-mce-bogus="1"></p><p><br data-mce-bogus="1"></p>', 'empty next'],
        ['bare text in the body', 'bare text in the body'],
        ['<p><span style="color:red">styled</span> <a href="https://x.invalid">link</a> <script>alert(1)</script></p>',
            'styled link alert(1)'],
        ['<p>See <span class="sme-formula" data-sme-kind="am-inline" data-sme-source="x^2">anything</span>.</p>',
            'See `x^2`.'],
        ['<div class="sme-formula" data-sme-kind="am-block" data-sme-source="x=1\ny=2">x</div>', '`\nx=1\ny=2\n`'],
        ['<p><span class="sme-formula" data-sme-kind="tex-inline" data-sme-source="\\frac{1}{2}"></span></p>',
            '\\(\\frac{1}{2}\\)'],
        ['<ul><li>a</li><li><strong>b</strong></li></ul><ol><li>c</li></ol>', '- a\n- **b**\n\n1. c']
    ])('%s', (html, md) => {
        expect(back(html)).toBe(md);
    });

    test('formula objects carry their source; the visible text is never read', () => {
        const html = codec.toHtml('So `a<b & "c"` holds');
        expect(html).toContain('data-sme-source="a&lt;b &amp; &quot;c&quot;"');
        expect(html).toContain('contenteditable="false"');
        expect(back(html)).toBe('So `a<b & "c"` holds');
    });

    test('the contract is named', () => {
        expect(codec.CONTRACT).toBe('freetext-markdown-1');
    });
});

describe('the editor\'s own helper nodes are no content', () => {
    test('caret placeholders, caret containers and bookmarks are dropped', () => {
        const root = codec.fragment('<p>a﻿<span class="sme-formula" data-sme-kind="am-inline" data-sme-source="x">x</span>'
            + '﻿ b<span data-mce-type="bookmark" id="mce_1_start">﻿</span></p>'
            + '<p data-mce-caret="after" data-mce-bogus="all"><br data-mce-bogus="1"></p>');
        expect(codec.toMarkdown(root)).toBe('a`x` b');
    });
});

describe('every write is checked again: what the editor shows is what is stored (re-audit 08.12.2026)', () => {
    /**
     * Is this editor content storable as the Markdown the codec makes of it?
     *
     * @param {string} html Editor content.
     * @returns {boolean}
     */
    const storable = (html) => {
        const root = codec.fragment(html);
        return codec.storable(root, codec.toMarkdown(root));
    };

    test.each([
        '<p>a <strong>b</strong> <em>c</em> <strong><em>d</em></strong></p>',
        '<p>a<br>b</p><ul><li>x</li><li><em>y</em></li></ul><ol><li>1</li></ol>',
        '<p>So <span class="sme-formula" data-sme-kind="am-inline" data-sme-source="x^2">x^2</span> holds</p>',
        '<div class="sme-formula" data-sme-kind="am-block" data-sme-source="y=2x">y=2x</div><p>end</p>',
        '<p># not a heading, 2*3, a_b, `tick`, &lt;b&gt;, [x](y) \\ 1. </p>',
        '<p>&nbsp;two&nbsp; spaces</p>',
        '<p>a</p><p><br data-mce-bogus="1"></p><p>b</p>',
    ])('storable: %s', (html) => {
        expect(storable(html)).toBe(true);
    });

    test.each([
        ['a nested list', '<ul><li>a<ul><li>b</li></ul></li></ul>'],
        ['a block in a list item', '<ol><li><p>a</p></li></ol>'],
        ['a heading in a paragraph', '<p>a<h1>b</h1></p>'],
        ['a formula object of an unknown kind', '<p><span class="sme-formula" data-sme-kind="evil" data-sme-source="x">x</span></p>'],
    ])('not storable: %s', (what, html) => {
        expect(storable(html)).toBe(false);
    });

    test('one edit changes exactly that place: spacing, escapes, backticks and formulas elsewhere stay', () => {
        const md = 'Cost \\*not bold\\* and `x^2+1`, code-like \\`text\\`.\n'
            + 'Second line with \\\\ and [x]&#40;y).\n\n'
            + '- one `a`\n- **two**\n\n'
            + '`\ny=2*x\n`\n\n'
            + '\\(\\frac{1}{2}\\) end';
        expect(codec.lossless(md)).toBe(true);
        const root = codec.fragment(codec.toHtml(md));
        const ids = Array.from(root.querySelectorAll('.sme-formula')).map((el) => el.getAttribute('data-sme-id'));
        // The student types one word into the second list item.
        const strong = root.querySelectorAll('li')[1].querySelector('strong');
        strong.firstChild.nodeValue = 'two more';
        const written = codec.toMarkdown(root);
        expect(written).toBe(md.replace('**two**', '**two more**'));
        expect(codec.storable(root, written)).toBe(true);
        // The formula objects keep their identities within the session.
        expect(Array.from(root.querySelectorAll('.sme-formula')).map((el) => el.getAttribute('data-sme-id'))).toEqual(ids);
    });

    test('the projection never normalises what it cannot keep: FEFF and NBSP in an answer keep the textarea', () => {
        expect(codec.lossless('a b')).toBe(false);
        expect(codec.lossless('a﻿b')).toBe(false);
        expect(codec.lossless('1. a\n3. b')).toBe(false);
        expect(codec.lossless('a\n\n\n\nb')).toBe(false);
    });
});
