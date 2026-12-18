# Formulas in STACK free text (#107) and in Moodle's text editor (#108)

Versioned contract for release 1.4 (build 2026120801). Two contracts, each with a version string
the code carries, and one shared formula contract for both editor modes (`amd/src/formula_contract.js`):

| Contract | Version | Code | Proof |
|---|---|---|---|
| AsciiMath subset of formula regions | `freetext-asciimath-1` | `amd/src/asciimath_codec.js` | `tests/fixtures/freetext_contracts.json`, `tests/jest/freetext_codec_107.test.js`, `tests/unit/freetext_contract_test.php` (STACK parser + Maxima) |
| Markdown of the formatted editor | `freetext-markdown-1` | `amd/src/markdown_codec.js` | `tests/jest/markdown_codec_108.test.js`, `tests/jest/freetext_tiny_108.test.js`, `tests/playwright/freetext_tiny.spec.js` (STACK's own preview), `tests/playwright/freetext_lifecycle.spec.js` |

What STACK stores, previews, extracts and grades does not change: in both modes the answer is the
text of STACK's free-text textarea - Markdown with formula regions, as STACK's free-text input
documents it. There is no second answer store and no HTML in the answer.

## STACK's side: what exists, what does not

Checked in STACK 4.15.0 (`stack/input/freetext/freetext.class.php`, `amd/src/stackjsvle.js`,
`stack/cas/castext2/blocks/ascii.block.php`):

- The free-text input renders a plain `<textarea class="freetextinput">` with
  `data-stack-input-type="freetext"` ("metadata for JS users") and a `maxlength`. It has no
  editor option and does not call Moodle's editor API (`editors_get_preferred_editor()` is used
  only in STACK's authoring form).
- `[[ascii]]` renders the answer client-side in a STACK-JS iframe (Markdown via markdown-it, then
  the math filter) and runs the extractors there. STACK-JS reads the textarea on `change`, and on
  `input` for the first input of the block.
- Regions STACK's markdown-math filter treats as mathematics: `` `...` `` (inline AsciiMath), a
  block between two lines holding a single backtick (one formula per line), `\(...\)` and
  `\[...\]`.

There is no documented hook for a text editor on a free-text input. So SME does not change
STACK's input; it works on the textarea STACK renders and talks to STACK only through that
textarea's value and the two events STACK-JS listens to.

## #107 - formula regions in the plain textarea

1. **Positive activation.** Only a textarea with `data-stack-input-type="freetext"`, named
   `q<usage>:<slot>_<input>`, editable, in a slot where SME is on. Never a field by its name alone,
   never a read-only field (review).
2. **Byte-faithful prose.** The bar above the textarea inserts or edits one delimited region at a
   time through the browser's text editing (`insertText`), so the textarea's own Undo/Redo include
   it; exactly one `input` and one `change` event per change. No other byte changes.
3. **Explicit regions only.** Nothing that merely looks like a formula is touched. Code spans of
   two or more backticks, fenced code and escaped characters are text (`freetext_regions.js`).
4. **The subset (`freetext-asciimath-1`).** The formula editor writes AsciiMath only where STACK's
   `[[ascii]]` renders it as intended and an extractor can hand it to an algebraic input with the
   same value (insert stars for implied multiplication and spaces, as STACK's free-text
   documentation recommends). 39 contract cases, each proven with STACK's parser and Maxima.
   Everything else is refused with a reason; the student can insert it as LaTeX (`\(...\)`), which
   STACK shows but does not read as an answer.
5. **Unchanged is unchanged.** Opening and applying a formula without a change keeps its
   spelling; a region the codec cannot open stays as written.
6. **Another script wins.** If the answer changed while the editor was open, nothing is written.
7. **The x sign (#106).** A typed times sign (MathQuill `\timessign`) is written as `*` only with
   a number on one side (`2*3`, `2*a`, `(a+b)*3`); between two other operands it is not decided,
   and the cross product (`\times`, the button) has no AsciiMath of the subset: both are refused
   with the reason (LaTeX on request), never written as a scalar product.
8. **The answer's own limit.** A formula that would make the answer longer than its `maxlength`
   is not written; the panel says so.
9. **Lifecycle.** One editor per textarea (a registry), one dispose path. MathQuill exists only
   once a formula is opened, so prose never reaches it. The formula editor never sets the answer
   read-only: a lock is STACK's alone and is never undone by SME. A textarea that leaves the
   document or becomes read-only/disabled loses its bar at once (a MutationObserver on removals
   and on `readonly`/`disabled`); an open formula is then cancelled without a write. Every write
   checks, right before it happens, connection, lock, generation and the snapshot of the answer.
   A replaced textarea (question fragment) gets exactly one new bar.

### The formula contract both modes share (`formula_contract.js`)

- `load(field, kind, source)`: the formula editor opens a formula only when it shows exactly that
  formula (AsciiMath: the subset and its round trip; LaTeX: MathQuill gives it back unchanged).
- `result(spec, latex, asLatex, latexAllowed)`: unchanged keeps its bytes; AsciiMath that cannot
  hold the formula is refused with the reason and LaTeX of the same display kind is offered
  where the place allows it (not inside an AsciiMath block line).
- `maxDimension(ctx, slot)`, `slotConfig(ctx, slot)`: the slot's own toolbar and chooser limit,
  the same in the plain bar and in the dialog of the formatted editor.

## #108 - the answer in Moodle's text editor

### Shape: one component

- **local_stackmatheditor** is the only Moodle component. It decides per slot which editor a
  free-text answer gets (`freetexteditor`: site setting, quiz and question level in the
  configuration page; values `formatted` and `text`, empty inherits), hosts the editor
  (`amd/src/freetext_tiny.js`), owns the codec (`amd/src/markdown_codec.js`) and offers the
  formula editor as a dialog (`amd/src/formula_dialog.js`).
- **Its TinyMCE part** is internal: the AMD modules `tiny_plugin` (registration), `tiny_commands`
  (formula objects), `tiny_configuration` (what the editor admits), `tiny_options`, `tiny_common`
  and the class `output\freetext_tiny` (availability and the options of the one instance).
- **Integration path.** Moodle's `editor_tiny/editor::setupForTarget(target, options)` takes the
  plugin list from `options.plugins`; `importPluginList()` imports every key with a slash as an
  AMD module and expects `[name, configuration]` from it; `configure()` of that configuration
  adapts the instance (checked in the core of 4.5.17 and 5.3.2, identical `importPluginList`; the
  5.0/5.2 sources read the same; 5.1 is not installed here and not checked). So the free-text
  editor passes `local_stackmatheditor/tiny_plugin` for its own instance; the module registers
  its TinyMCE plugin with TinyMCE's PluginManager once per loaded TinyMCE, and acts only in an
  editor whose options mark it as a free-text editor. Moodle's plugin discovery
  (`editor_tiny\manager`, plugininfo) never sees it: no other editor of the site loads it, and
  no global default is changed. This uses a core behaviour Moodle documents in its code, not a
  documented third-party API; a Moodle version that changes it is caught by the Playwright suites
  (`freetext_tiny.spec.js` checks the registration and that the profile editor is untouched).
- **Not available:** TinyMCE disabled on the site, the user's preferred editor is not TinyMCE, the
  component fails to load, or the slot says `text`: the #107 textarea, unchanged, with a message
  where the student asked for the formatted editor. SME switched off for the slot: STACK's own
  textarea and nothing else.
- **A failed import and Moodle's pending JS.** When the import of the component fails, Moodle's
  `setupForTarget()` rejects without resolving its own pending marker
  (`editor_tiny/editor:setupForTarget`, in `M.util.pending_js`). SME catches the failure, falls
  back to the textarea and leaves nothing of its own pending; it does not touch core's marker
  (that would be a change to core behaviour). A host that waits for all pending JS - Behat's
  "wait until the page is ready" - therefore waits until its own timeout on such a page; the
  answer itself still works and is sent (the load-failure case of `freetext_tiny.spec.js`
  records the markers and sends Check). This only happens when the component cannot be loaded at
  all.

### Lifecycle and ownership (one writer)

1. STACK's textarea stays in the form with its name and value. It is hidden only after the
   formatted editor has been set up completely; until then the projection waits off the screen,
   so there are never two visible inputs, and a failed setup leaves no dead one.
2. A second textarea **without a name** (never submitted) receives `toHtml(answer)` and becomes the
   TinyMCE instance with the options of `output\freetext_tiny`.
3. The editor is used only if the projection is lossless for this answer
   (`toMarkdown(toHtml(md)) === md`, no spacing the editor drops) **and** TinyMCE loaded it without
   a change. Otherwise nothing is written; the answer stays in the textarea with a message.
   Opening an answer never rewrites it.
4. **Generation.** Every start has a generation; after each asynchronous step the editor checks
   that it is still the current one and that the answer is still connected and editable. A start
   that was overtaken (mode switch, removal, lock) removes its TinyMCE instance and never shows up.
5. **Ownership.** `lastSynced` is the answer as the editor last read or wrote it. A write happens
   only for an edit of the student (TinyMCE's input, keyup, paste, cut, undo/redo, commands,
   change, or TinyMCE's own dirty state) and only while the answer is still `lastSynced`.
   NodeChange and SetContent are no edits. Every write is checked first: the Markdown must project
   back to what the editor shows (`markdown_codec.storable`) and fit the answer's `maxlength`;
   otherwise nothing is written and the student is told (item 13).
6. **Changes by others.** A value set by another script - with or without an event - is never
   overwritten. Without an edit of the student the editor shows it (on the event, or when the
   editor is next used). With one, the answer wins: the editor hands over to the textarea and shows
   the student's unsaved edit below the answer, in a read-only field without a name (conflict).
7. **Events.** One `input` event per write, none without a change; one `change` event after a run
   of edits (leaving the editor, submitting).
8. **Capture.** The editor registers with `stack_bridge`, whose capture-phase listeners run on the
   pointer, keyboard and click of every submit control and on submit, before STACK's Check,
   Moodle's navigation and autosave read the form; a jQuery-triggered submit is covered by a
   handler in a namespace of this editor only. Writes are synchronous, so there is nothing late.
9. **Locks and removal.** A locked (read-only, disabled) or removed answer is never written: the
   editor hands back without a write, STACK's own field is visible again. An edit that could not
   be written (item 13) is shown next to the locked answer, read-only, for copying.
10. **Teardown.** Each editor removes exactly its own listeners, its bridge registration, its
    TinyMCE instance, projection and label. Other slots and Moodle's other editors keep theirs.
11. "Edit as plain text" switches to the #107 textarea and back; the answer is the same text.
12. Review pages (read-only) get no editor; Check, reload, question change and autosave all read
    STACK's textarea. The quiz's autosave calls `tinyMCE.triggerSave()` first; that writes into
    the editor's own projection, which has no name and is never sent
    (`freetext_lifecycle.spec.js`, autosave case).
13. **An edit that cannot be written is never dropped** (re-audit 09.12.2026; decision contract
    of 10.12.2026, V1 - V7). Content the format cannot hold, or more than the answer's
    `maxlength` (STACK: 4096 + 1000 characters), is not written; nothing pretends it was:
    - `commit()` reports `unstorable` or `toolong`. The edit stays in the editor and the notice
      says why. The tab's session storage keeps a copy (`local_stackmatheditor/freetext-unwritten/`
      + site + `|` + session key + `|` + the answer's field name, which carries the attempt's
      usage and the slot): the answer it was based on, the Markdown, the reason, and - only for
      content Markdown cannot hold - its plain text. It is forgotten once something is written.
      Copies of another site or login in the tab are dropped when the page starts; another
      attempt never sees a copy (other field name). When the browser keeps no copy (storage
      full or blocked) the notice and the dialog say so.
    - **A decision, not a second press (V1, V2).** A user's cancellable submit - Check, Next,
      "Finish attempt ...", the quiz's navigation buttons, Enter in the form - is cancelled
      through `stack_bridge` while an edit is held. A dialog (`hold_dialog`, Moodle's
      save/cancel modal; `window.confirm` when no modal can be loaded) lists each answer
      concerned with its question, the reason, the last saved answer that would be sent and
      whether a copy is kept. "Back to editing" is focused and cancels; so do Escape and closing
      the dialog; the editor gets the focus. "Continue with the last saved answers" approves
      exactly this action, these answers and this state of the edits once and starts it again
      through its native path (`click()` of the same control, or `requestSubmit()`); the
      approval is gone after that turn. Pressing the control again is no decision: the dialog
      asks again. Another control, or another edit, asks again. No editor that writes normally
      ever holds anything, so this is no general submit block.
    - **What is not asked about (V3, V4).** Events that cannot be cancelled, locks, removal of
      the field, a replaced question fragment, a timeout: they go on, with the last written
      answer; a lock or removal shows the edit next to the answer for copying (item 9). The
      quiz's autosave and a navigation that submits by script send the last saved answer; the
      notice stays, nothing says the edit was saved.
    - **Coming back (V5, V6).** When the formatted editor starts on an answer that is still the
      one the kept edit was based on (Continue was chosen, the page was reloaded, the student
      returned from the summary page), the edit goes back into the editor only through the
      Markdown codec, never as kept HTML, with the reason; when it fits now, it is written and
      the student is told. Content Markdown cannot hold comes back as inert plain text below the
      answer, for copying, not as a lossy projection. On an answer that changed since, the
      answer wins and the kept edit is shown below it for copying. Review pages (read-only)
      drop the copy and show nothing.
    - **Switching to plain text** asks the same way ("Switch to plain text and show my change for
      copying"); chosen, the editor goes, the answer keeps its last saved text and the edit is
      shown below it for copying (the kept copy is then forgotten: the student chose it).
    - **The limit of what the browser can do:** an edit that is in no editor any more and was
      never written (the tab is closed) is gone with the tab's session storage; there is no
      promise to restore it. Moodle's own session and the attempt are not touched.

### Format (`freetext-markdown-1`)

| Editor | Markdown |
|---|---|
| paragraph | block, separated by one blank line |
| line break | `\n` inside a block |
| bold / italic | `**...**` / `*...*` |
| bulleted / numbered list | `- item` / `1. item` (numbers in sequence) |
| inline formula object | `` `source` `` (AsciiMath) or `\(source\)` (LaTeX) |
| display formula object | a backtick line, the source, a backtick line (AsciiMath) or `\[source\]` |
| any other character | itself; `\ ` `` ` `` `*` `_` `<` escaped with a backslash, `&` before an entity escaped, `](` written `]&#40;`, `#` `>` `+` `- ` `1. ` escaped at the start of a line |

The escaping is checked against STACK's own renderer: the Playwright suite types prose with
`2*3 # x_1 <b> [x](y) \ 1.` into the editor and requires STACK's `[[ascii]]` preview to show exactly
that text, and bold as bold.

Not part of the format, and not offered: headings, links, images and media, files, tables,
quotes, code, colours, alignment, HTML source, menu bar, quick toolbars, TinyMCE's autosave. The
editor's content filter admits only the elements above (`valid_elements`), pasted content is
text. An answer that already contains any of these stays in the textarea, untouched.

### Formula objects

- A formula object is a `span` (inline) or `div` (display) with `contenteditable="false"`,
  `data-sme-id` (its own identity), `data-sme-kind` (`am-inline`, `am-block`, `tex-inline`,
  `tex-display`) and `data-sme-source`. Its visible text is the source: no rendered formula is the
  only copy of anything, and neither MathJax nor MathQuill ever own a node in the document.
- "Formula" / "Formula block" insert one at the cursor; the same buttons while an object is
  selected, a double click, or Enter on a selected object open it. Typing or clicking prose never
  opens anything.
- The formula editor is SME's MathQuill field in a Moodle modal (`formula_dialog.open()`), with
  the shared formula contract; it returns the new source or nothing, and `tiny_commands` replaces
  the object in one undo step, keeping its identity. The AsciiMath subset is the #107 contract;
  outside it the dialog stays open and offers LaTeX.
- **The result goes to the document it was opened for.** When the dialog closes, the result is
  applied only if the editor still exists, its content is unchanged since the dialog opened, and -
  for an existing object - that object is found again by its identity. Otherwise the result is
  dropped with a notice; a removed object is never inserted anew. One dialog per page at a time.
- Only objects of the own schema open: an unknown `data-sme-kind` is refused; an object of an
  unknown kind is not storable (the write is refused).

### Security

- The projection HTML is built by the codec from text with every character escaped; formula
  sources are attribute values, escaped.
- The editor admits only the format's elements; scripts, event handlers, links, images, frames,
  forms, SVG and MathML are removed on input and paste (`invalid_elements`, `paste_as_text`).
- The answer is Markdown text; STACK renders it in its sandboxed STACK-JS iframe as before.
- No file area, no draft item, no upload, no file picker, no external link (TinyMCE branding off),
  no new request type. The TinyMCE component is loaded only by SME's own instance: Moodle's other
  editors (forums, question text, essays, profile) never see it, as it is no tiny plugin.
- Formula objects are built from the DOM API (text stays text), never from pasted HTML attributes:
  pasting is plain text, and the formatted editor admits only the format's elements and
  attributes (`valid_elements`, `invalid_elements`).

### Tests

- Jest: `markdown_codec_108.test.js` (format, escaping, losslessness, TinyMCE's own helper nodes,
  storability before every write, one edit changing only its place), `freetext_tiny_108.test.js`
  (lifecycle: one writer, events, lossy and changed answers, external changes with and without an
  event, conflict, locks, removal, overtaken starts, maxlength, two answers in one form, Check
  through stack_bridge, dispose; mode switch; formula dialog), `freetext_unwritten_108.test.js`
  (item 13: report, keep, the decision - back, pressing again, continue once and only for that
  action, a submit without a control, two answers, no copy kept, another login or attempt, not
  cancellable, a lock while the dialog is open -, put back only through the codec, inert aid,
  changed answer, release, lock, dispose, the switch, review), `hold_dialog_108.test.js` (the
  dialog: text only, focus, one at a time, the confirm fallback), `tiny_commands_108.test.js` (on the
  built module: the dialog result only for the same editor, content and object),
  `freetext_regions_107.test.js` (regions, lazy MathQuill, locks and replaced fields, two answers,
  maxlength, the x sign), `freetext_codec_107.test.js` (subset, the x sign).
- PHPUnit: `tests/unit/freetext_editor_test.php` (setting and inheritance per slot, the runtime
  with and without TinyMCE for the user, no second plugin), `tests/unit/freetext_tiny_test.php`
  (options, Moodle's editors never get it, unavailable cases, one component),
  `tests/unit/freetext_contract_test.php` (STACK parser + Maxima).
- Playwright 4.5 and 5.3 with TinyMCE, production AMD build and cachejs (`freetext_tiny.spec.js`):
  the registration as this plugin's module and no tiny_stackmatheditor, formatting, formula
  objects, undo/redo, Check with the Markdown sent, STACK's extractor and PRT, reload, question
  change, plain text and back, review; STACK's preview against the escaping; pasted HTML; the
  student whose editor is plain text; a quiz asking for plain text; SME off; TinyMCE off on the
  site; the component failing to load; Moodle's profile editor untouched; keyboard only, axe WCAG
  2.1 AA, 390 px touch screen. `freetext_lifecycle.spec.js`: two free-text answers and an
  algebraic input on one page in both modes - one bar or editor each, each writes its own, Check
  right after typing, locks, a replaced field, values set without an event, conflict, a formula
  object replaced while its dialog is open. `freetext_unwritten.spec.js` (item 13, with a real
  overlong answer): Check and "Finish attempt ..." open the dialog, back sends nothing and focuses
  the editor, pressing again asks again, continue sends and stores the last saved answer once,
  the edit comes back after the reload and from the summary page, fixed it is written without a
  dialog; two held answers in one dialog; autosave sends the last saved answer and claims
  nothing; the plain-text switch asks, then shows the edit for copying. The
  load-failure case records Moodle's pending markers: after the failed import only core's
  `editor_tiny/editor:setupForTarget` is left (core behaviour, see below), nothing of SME, and
  Check still sends the answer. The #107 suite (`freetext.spec.js`) runs on its own quiz set to
  `text`.
- #107/#108 together with STACK's own extractors (`freetext_extractors.spec.js`, fixture
  `stack_freetext_extract.xml`, build 2026121500): four extractor types of STACK 4.15 -
  `lastexpr`, `lastregexremainder`, `lastregexmatch`, `laststringremainderwhitespace` - read
  answers written with the bar and with Moodle's text editor into four hidden algebraic inputs,
  four PRTs grade them. Two such questions on one page (slot 2 typed without the editor's buttons:
  the same extraction, the same grade), interactive behaviour: Check, Try again (the bar once
  again, an edited formula, one `input` and one `change` event per write, STACK's penalty only on
  the PRT that was wrong), Redo question (a new question in the same slot: one new bar, an empty
  answer, nothing of the old question written into it), a forced detach (answer locked while a
  formula is open: closed without a write; unlocked: one bar again), the Markdown round trip
  (formatted, plain text, formatted: no byte changed), Check, stored step, reload, review. The
  formula editor is fed through Chromium's DevTools protocol the way an input method or a soft
  keyboard commits text (`Input.insertText`, `Input.imeSetComposition`) - a SIMULATION, no real
  IME or touch keyboard; Firefox types instead. An `<img onerror>` in the prose never runs in
  Moodle's origin (page, Check, reload, review). Build 2026121501 adds: italics, a line break
  inside a paragraph, a list and characters Markdown would read (`2\*3`, `a\_b`, `a\\b`) in the
  text editor's Markdown, checked in the Markdown and in the editor's structure; a formula region
  whose source is HTML with a script marker becomes a formula object whose source stays text
  (attribute and content escaped, nothing runs); and a control with the editor off for the site,
  where the same text in STACK's own textarea gives the same extraction, request, stored step and
  grade. Build 2026121502 (F-107-Q): the commits are sent back to back, with no pause between
  them. Right after "Redo question" they used to overtake MathQuill, which reads its hidden
  textarea on its next tick and inserts only a single character ("x", "^", "2" became "2");
  `text_commit.js` now inserts such input character by character in every formula field (also a
  word a soft keyboard commits at once and characters outside the Basic Multilingual Plane).
  Readiness is checked before the first commit (the formula editor's MathQuill marks itself
  focused and holds the focus); `text_commit_107.test.js` shows the loss without the guard and
  its absence with it.

Findings of build 2026121500:

- **Caret after a new formula object (fixed).** TinyMCE left an inserted formula object
  selected: typing went nowhere and the next formula button opened that object instead of a new
  one (`y=2x+1` and `b=1` became one block `y=2x+1b=1`). The caret now goes right after an inline
  object, and to the start of the next paragraph after a display formula (an empty one if there is
  none; an empty paragraph adds nothing to the Markdown). `tiny_commands_108.test.js` and the
  Playwright suite above.
- **STACK renders raw HTML of the student's Markdown in its `[[ascii]]` frame** (STACK 4.15, with
  and without SME: the plain textarea sends `<img ... onerror=...>` as typed and STACK's
  markdown-it runs it there; the formatted editor escapes it as `\<`). The frame is sandboxed
  (`allow-scripts allow-downloads`, no `allow-same-origin`, opaque origin): a script there cannot
  reach the page, its cookies or the answer - the suite asserts that for every frame. SME neither
  adds nor removes this; it is STACK's to decide (owner decision whether to report it upstream).

## Roadmap 2.0: an official STACK editor hook

For SME 2.0, not 1.4: the injection above stays behind the same codec and formula contract, so a
hook agreed with the STACK team could replace only the integration. Draft of the proposal:

> **Subject: an explicit hook for formula and text editors on STACK's free-text input**
>
> Free-text answers are Markdown with delimited formula regions. Editors that help students
> write them (SME's formula regions and its TinyMCE projection) currently have to work on the
> textarea STACK renders. We propose three small, opt-in things in qtype_stack:
>
> 1. a data attribute naming the answer format of the input
>    (`data-stack-freetext-format="markdown-math"`), so an editor never has to infer it;
> 2. a documented event STACK listens to after a script changed the field
>    (`stack:inputchanged`, bubbling) - today editors must fire `input` and `change`;
> 3. optionally, an input option "editor: plain | moodle", where STACK itself initialises Moodle's
>    editor on a projection and keeps the Markdown as the stored value - the contract above,
>    owned by STACK.
>
> Nothing changes for questions or sites without such an editor. We would contribute the patch
> and tests.

Until STACK offers this, the integration relies only on what STACK documents for JavaScript
users: the textarea, its `data-stack-input-type`, and the `input`/`change` events STACK-JS
listens to. A STACK release that changes them is caught by the Playwright suites, which run
against STACK's current master in CI.
