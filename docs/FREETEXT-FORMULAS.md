# Formulas in STACK free text (#107) and in Moodle's text editor (#108) - concept for 1.4

Status on 7 December 2026: **concept, not implemented in build 2026120700.** The maintainer
assigned both to 1.4 (answer of 30 November 2026). This file fixes the contract before code is
written, so the implementation can be reviewed against it. Nothing here changes what the editor
does today: STACK's `freetext` input and its `[[ascii]]` preview are left alone (#104, AK02/AK06).

## #107 - explicit formula regions in a STACK free-text answer

### Contract

1. **Byte-faithful prose.** Every character outside a formula region reaches STACK exactly as
   typed: line breaks, backslashes, Markdown, `*`, `_`, `$`, AsciiMath. The adapter never
   rewrites the answer as a whole; it replaces only the text of a region the student edited.
2. **Explicit regions only.** A region is created by the student (formula button or a keyboard
   shortcut) or already exists as a delimited region in the stored answer. There is no heuristic
   detection of "something that looks like a formula" - `x^2` typed into prose stays prose.
3. **Delimiters are the question's**, not the editor's: the free-text input's syntax decides
   (`\( … \)` for LaTeX text, `` ` … ` `` for AsciiMath as STACK's `[[ascii]]` renders it). The
   codec is chosen per input from STACK's own settings, never guessed from content.
4. **Codec round trip.** For every region: stored text → editor (MathQuill LaTeX) → stored text
   gives the same characters for everything the editor can show; a region the codec cannot show
   exactly stays read-only text with an explanation, it is not "normalised".
5. **Preview and grading stay STACK's.** STACK's native preview renders the answer; extractors
   (`[[ascii]]`, the PRT) and the grade are computed from the stored text. Tests compare the grade
   and PRT notes with the editor off and on for the same typed answer.
6. **One component.** The region editor is a small AMD module that takes a text field and a codec
   and is reused by #108.

### Planned evidence

Jest: codec round trips (LaTeX and AsciiMath), prose bytes untouched (including `\\`, `$`, CRLF),
no region without a delimiter. Playwright 4.5/5.3: STACK free-text question with `[[ascii]]`,
regions inserted with the button, Check, Reload, grade and PRT equal with the editor off.

## #108 - Moodle's TinyMCE and SME formula objects

### Shape

An optional subplugin `tiny_stackmatheditor` (a TinyMCE plugin for Moodle's editor), shipped as
its own archive; local_stackmatheditor does not depend on it. A formula is an inline object
holding its **source** (LaTeX) as data; what the page stores is the text format the field
already uses (`\( … \)` in HTML, rendered by the MathJax filter). No new storage format.

### Limited codec

Only what the formula editor can represent without loss: the LaTeX subset the toolbar writes and
`tex2max`/`max2tex` already handle. Anything else is left as text and opened read-only.

### Upstream proposal (draft for the STACK team)

> **Subject: an explicit hook for formula editors in STACK's free-text and essay-like inputs**
>
> Third-party editors (MathQuill-based ones among them) want to help students write formulas
> inside free text without changing what STACK stores or how it grades. Today they can only
> guess at the DOM. We propose three small, opt-in things in qtype_stack:
>
> 1. a data attribute on free-text inputs naming the formula syntax of the input
>    (`data-stack-formula-syntax="latex|asciimath"`), derived from the question's settings;
> 2. a documented event STACK listens to after a script changed the field
>    (`stack:inputchanged`, bubbling), so validation and `[[ascii]]` previews refresh;
> 3. a statement in the documentation that delimited regions are the only formula regions
>    STACK expects, so editors do not invent heuristics.
>
> Nothing changes for questions or sites without such an editor. We would contribute the patch
> and tests.

## What 1.4 delivers for these issues

The concept above, and the guarantees already tested: free text and `[[ascii]]` are never
touched by the editor (`interop.spec.js`, Jest foreign input types). The implementation is open.
