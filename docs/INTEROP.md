# STACK widgets next to the editor (#102, #103, #104)

The editor converts four kinds of STACK input and leaves everything else exactly as STACK and
its widgets render, fill and submit it. This page says which inputs those are, how the decision
is made, what is tested, and where the limits are.

## Which inputs get an editor

| `data-stack-input-type` | Editor |
|---|---|
| `algebraic`, `units` | one-line editor (`input_fields.js`) |
| `equiv`, `textarea` | multi-line editor (`textarea_fields.js`) |
| `string` (also Parsons blocks and JSXGraph custom bindings), `json`, `geogebra`, `freetext`, `notes`, `numerical`, `singlechar`, `matrix`, `varmatrix`, `boolean`, `dropdown`, `checkbox`, `radio`, any other value | none - the field stays native |
| no type metadata (STACK before 4.4) | only when the field is positively an algebraic STACK input: `<input type="text">` with STACK's class `algebraic` or `algebraic-right`, inside a `.que.stack`, whose name or id ends in `_ansN` |

The explicit type is authoritative. The name convention `_ansN` alone is no proof of the type:
before build 2026110201 a typed GeoGebra, string, JSON, numerical, single-character or matrix
field named `..._ans1` got a MathQuill editor (24 of the 71 cases of
`tests/jest/foreign_input_types_102_104.test.js` fail against build 2026110200; in the browser,
the string field of the mixed-types question got an editor). A field the editor does not take
gets no wrapper, is not hidden, has no flush on submit, gets no event dispatched by the editor,
and keeps its focus.

Where a widget writes into an algebraic field - a JSXGraph `bind_point`, a GeoGebra `watch`, a
STACK-JS script - that field does get an editor: the editor shows the value the widget wrote
(external values, #77), and sends it unchanged unless the student edits it in the editor (#100).
Typing into such an editor moves the JSXGraph object: the binding is two-way.

## An editor that cannot be started (#154)

An editor takes the place of a STACK input completely, or not at all. Building it is a transaction
(`amd/src/safe_mount.js`): while it is built, the input is shown and usable, marked
`data-sme-init="building"`, and the editor is laid out but invisible (`.sme-mounting`). The value
may change in that time, with or without an event; the editor reads it again before it takes the
input's place. When the editor has shown the answer the input holds then, it stands: in one step the
input is hidden and marked `data-sme-init="1"`, and the editor appears. If any step throws -
MathQuill, the toolbar, the switch, drawing the stored answer a tick later, or later showing a value
a script wrote -, everything done is undone: the wrapper, the listeners, the flush callback and
every pending timer. The input is what STACK rendered, visible and usable with its value, marked
`data-sme-init="failed"`, and a sentence above it says that the answer is typed as text here
(`.sme-mount-notice`, part of the input's accessible description). STACK validates, stores and
grades that answer as without the plugin. Nothing is written and no event is raised by the failure;
the other inputs of the page get their editors.

MathQuill does not throw for LaTeX it cannot parse; the field stays empty. An answer such as `x^` or
`a\b`, stored without JavaScript for example, would be hidden behind an empty editor. So what an
editor takes over has to be visible in it: a one-line input after a second try, each row of a
relation system and each line of a multi-line input. If not, the editor steps back as above. This
holds at the start and when the student switches the editor on, whether or not the answer was
changed while it was off; an editor that starts switched off hides nothing and keeps its switch. An
editor whose rows were read from the value the input holds is checked, not rebuilt; any other value
is read into new rows first. An input that is locked while its editor is being built keeps its
field, without a notice. A value a script writes later into the input of a running editor is a
different case: the editor stays, the value is kept and never overwritten by the empty editor.

The input is not tried again: the reason would be the same, on every change of the page. A question
rendered anew - the next page, a replaced fragment - has a new input and gets a new try.

| Editor | Before | A failure leaves |
|---|---|---|
| one-line input, relation system, multi-line input | input hidden after the editor stands | the input |
| free-text bar (#107) | the textarea is always shown | the textarea without a bar; a formula field that fails later is said in the bar and tried again on the next click |
| formatted free-text editor (#108) | textarea hidden after TinyMCE is ready | the textarea with its bar (`freetext_kept_failed`) |

Tests: `tests/jest/safe_mount_154.test.js` makes each step throw in turn and stores answers
MathQuill silently refuses; `tests/playwright/safe-mount-154.spec.js` breaks MathQuill on a real
attempt and follows the typed answers through STACK's validation, the Check request, the stored step
and the grade, then the same attempt with working editors. A second attempt has answers with a
missing exponent, stored without JavaScript, one of them where the switch is not allowed: they are
seen, corrected, checked and graded in the STACK input. In a third attempt the editor is switched
off: a relation system and a multi-line answer of that kind are switched on without a change, and
never hidden. In a fourth attempt the inputs change while their editors are being built, switched on
and off: the editors show the new answers, an edit of one row keeps the others in what Check sends
and the question engine stores, and a new answer that cannot be shown stays in the STACK input.

## What is tested

`tests/playwright/interop.spec.js` plays each scenario twice in a real quiz: with the editor
switched off for the whole site (no editor script on the page, `editor-switch.php 0`) and with it
on. Both runs do the same things with the widgets. For every answer field of the page it checks
that the value before the Check is what the request sends, what the question engine stores
(`attempt-state.php`) and what the page shows after the reload, and that the widgets' values are
the same with the editor on and off. Then the attempt is finished ("Submit all and finish") and
STACK's grading of every question - state and mark - is compared between the two runs, not only
the fields. Green on Moodle 4.5 and 5.3 (Chromium).

| Scenario | Fixture | Interaction | Checked in addition |
|---|---|---|---|
| Every STACK input type | `interop/stack_mixed_types.xml` (one input of each type) | native typing and selection in every foreign field (free text with umlauts, `£`, `∫`, markup, quotes, backslash and a line break), the algebraic field in the editor | only algebraic and units get an editor; focus stays in the foreign field; same grading |
| JSXGraph bindings | `interop/stack_jsxgraph_bindings.xml` (STACK's binding demo) | mouse drags of points and the slider in six boards: `bind_point`, `bind_slider`, `bind_point_dual`, `bind_point_relative`, `bind_point_direction`, `bind_list_of`, `define_group`, `custom_bind` | typing `[2,-1]` into the bound editor moves the point; the reload restores the board; the group fills all its fields; the custom binding's string stays native; same grading |
| JSXGraph, fast changes | the same | three drags without a pause on the custom board and on the `bind_point` board, then `[1,1]` typed into the editor and checked at once; afterwards the question is replaced in the page | the typed value goes out with the Check itself (`[1,1]` sent, stored, board restored); the custom field holds exactly what its serializer wrote last; after the replacement one flush per editor field and the editor shows the stored value |
| GeoGebra `set`, `watch`, `remember`, two boards | STACK's minimal GeoGebra question; a second one watching a point into an algebraic input and remembering in a `geogebra` input | the applet's own API: `getValue` reads what `set` put in, `setCoords` moves the points (negative coordinates) | `set` brought the attempt's random gradient and intercept into the applet; the watched gradient is `-1/m`, the watched point a list; `remember` JSON in the string and the geogebra input; the reload restores the remembered points and the same variant; the line built from the `set` values is graded right on both boards, with the editor off and on |
| GeoGebra that cannot load | the same, with every request to geogebra.org blocked | typing into the editor fields | the page, the editor and the submit work; request, stored step, reload and grading are the same with the editor off and on |
| GeoGebra values (#102 AK04/AK05) | the same two boards | `7` typed into the watched field first, then the applet moves the points to float and negative coordinates (`A(-1.25,3.5)`, `A(0.75,-2.25)`); Check at once; reload; away to the quiz page and "Continue your attempt" | the applet's later write wins over the typed value - in the field and in the editor, no old flush puts `7` back; the watched point keeps `[0.75,-2.25]`; `remember` holds both objects A and B with their floats; sent, stored, reloaded and continued unchanged; the boards come back at the floats; nothing remembered before the first move (empty state); both boards graded right, editor off and on |
| JSXGraph slider and focus (#103 AK02/AK13) | the binding demo | `-1.35` typed into the slider's field; a drag on the board with nothing focused | the slider follows the negative decimal value, `-1.35` is sent, the reload restores it; no editor takes the focus during a drag |
| Parsons, reveal, adapt, STACK-JS, free text | STACK's samples (`interop/README.md`) | proof steps by real pointer drags in STACK's frame (`frameLocator().dragTo()`), chosen by their key, the second dropped onto the top edge of the first (#104 AK05); a grid cell by a real drag; reveal by answering true; the adapt button; the delayed adapt block; `a£b` into the string field that the STACK-JS script turns into `pound(a,b)` in a hidden algebraic field (its `change` event does not bubble); free text whose `[[ascii]]` extractor writes `x = 1` into a hidden algebraic field; the `[[hint]]` opened | the revealed editor is visible and usable; the editor shows the value STACK-JS wrote (asynchronously, from its iframe, with events that do not bubble - #104 AK08); the STACK-JS and the extractor values are sent unchanged; the proof order the drags made (`assume`, `contra`) is the order on the page, in the request and in the stored step; the Parsons state is identical apart from its timestamp; same grading of all eight questions |
| GeoGebra angle in radians, a part of the page removed and put back (#102 AK04/AK06) | `interop/stack_geogebra_angle.xml` twice (a local applet `geogebra/angle.ggb`: points A, B, the angle `phi` of AB in radians, watched into `phi`; A and B remembered; no geogebra.org material) and an algebraic question | the applet's API moves B to (1,1) and (-1,1); the algebraic question's part leaves the page and comes back; then `a*b` typed into it; Check | the applet says pi/4 and 3pi/4, the fields hold those radians; sent, stored, reloaded and restored by the applet unchanged; board 1 graded right, board 2 wrong, with the editor off and on; after the part came back: one editor, no second flush registration, one value sent |
| JSXGraph, one input for a point, a slider and a point (#103 AK05) | `interop/stack_jsxgraph_mixed_list.xml` (STACK's `bind_list_of(input, [A, s, B])`, a flat list) | real mouse drags of A, the slider handle and B | nothing written before the first move; the field holds `[[x,y],v,[x,y]]` with the board's own values; sent, stored, reloaded and restored by the board; graded; editor off and on. Lists of lists of objects are not something STACK binds (`bind_list_of` iterates a flat list) |
| JSXGraph `starts_moved`, `define_group`, an untouched point (#103 AK06) | `interop/stack_jsxgraph_starts_moved.xml` (slot 3 of the list quiz: P bound with `starts_moved`, Q bound and never moved, R and a slider in one `bind_list_of` with `define_group` and `starts_moved(s)`) | none: the board is only built | STACK writes P's start position `[2,1]` and the group `[[1,-3],2]` when the board is built; Q's field stays empty and its editor shows nothing (no invented answer); request, stored step, reload and grade (both PRTs right) the same with the editor off and on; the editor shows what `starts_moved` wrote |
| JSXGraph that cannot load (#103 AK12) | the list quiz, with STACK's `jsxgraphcore` and `stackjsxgraph` scripts refused (as by a CSP or proxy) | typing into the algebraic question of slot 2 | every bound field stays empty (not even `starts_moved` runs, which proves the boards are dead); the page, the editors and the submit work; request and grade of slot 2 the same with the editor off and on. The editor never reaches into STACK's sandboxed frames: it talks to the page's inputs only (no `contentWindow`/`parent` access in `amd/src`). |

The Jest matrix (`tests/jest/foreign_input_types_102_104.test.js`, 71 tests) covers the same
decision for 13 explicit types x 4 name variants, the legacy markers, and a mixed page with
submit, focus, events and the switch.

PHPUnit (`tests/unit/stack_input_types_test.php`, #104 AK13): every input type the installed STACK
offers is built and rendered by STACK's own factory; each carries its type in
`data-stack-input-type` (json and parsons as `string`, as STACK marks them), the editor's type lists
(`input_fields.js`, `textarea_fields.js`, free text) name only STACK types, every other type stays
native, and what the question engine stores is the input's own name only. Drag, canvas and applet
behaviour is not claimed by PHPUnit.

`mod_geogebra` 3.7.6 (#102 AK07): `tests/playwright/plugins/geogebra-activity.spec.js` on a real
activity, Moodle 4.5 and 5.3, editor on and off - save without submitting, come back, submit,
stored attempt and grade the same. Since build 2026121500 twice: an activity with its own `.ggb`
file and one with an external GeoGebra material by its id (`RHYH3UQ8`, GeoGebra's public example
material), both with GeoGebra's runtime from geogebra.org; every request to geogebra.org and its
status is recorded with the test, and the test fails unless the runtime came from there. The
gradebook holds the grade the attempt stored. Finding (mod_geogebra, editor on and off alike):
the activity's grade item has the maximum 100, mod_geogebra writes the applet's number as it is
(0.75 for 75 %) - its own scale, not the editor's.

Write authority (#102 AK05): a field belongs to whoever wrote it last. A widget (GeoGebra `watch`,
JSXGraph binding, STACK-JS) writes the field and fires its event; the editor adopts that value and
shows it, and from then on sends it unchanged unless the student edits it in the editor. The editor
writes the field only for an edit made in it (and on submit, its own latest edit); a flush whose
value is older than the field's is dropped (#100). This holds for the one-line editor, the relation
system and the multi-line editor alike (#77): in a relation system only the rows whose part changed
are drawn again, the student keeps the place in the others, and an edit of one row keeps what the
widget wrote into the rest. A value the rows cannot show ends the editor, and the student has the
STACK input (#154). The event need not bubble. Without any event the editor cannot know of the new
value and goes on showing the old one, but neither Check nor the switch writes over it. The
free-text editors of #107/#108 follow the same rule (docs/FREETEXT-FORMULAS.md).

## Fixtures

The files in `tests/fixtures/interop/` other than `stack_mixed_types.xml` are STACK's own sample
questions from `qtype_stack/samplequestions` (GPL v3 or later, the licence of this plugin),
reduced to their single question. Changes, so that a test can see and use them:

* JSXGraph binding demo: boards `width="360px"` instead of `100%`. In the narrow layout of a quiz
  without the editor the demo's boards collapse to zero width - a property of the demo's
  layout, not of the editor, but nothing can be dragged then.
* GeoGebra: the inputs are shown (STACK's documentation recommends that while testing); the
  second question watches `ans1,A`, remembers `B`, and keeps its state in a `geogebra` input.

## Third-party content, CSP and data flows

* The editor bundles no GeoGebra, JSXGraph, Sortable or other widget library and loads none.
  STACK loads them: JSXGraph and Sortable from STACK's own `corsscripts`, GeoGebra from
  geogebra.org (`deployggb.js` and the material), each inside STACK's sandboxed `srcdoc` iframe.
  GeoGebra's terms apply to that content; a site that blocks geogebra.org by its Content
  Security Policy blocks STACK's GeoGebra block with or without the editor.
* Data flow: the widget in the iframe -> STACK-JS (`postMessage`) -> STACK's VLE script sets the
  original field and dispatches `change`/`input` -> the editor, for an algebraic field only,
  shows the value. Nothing flows the other way except through the original field, which STACK-JS
  watches.
* `mod_geogebra` is no dependency. Its pages (`mod-geogebra-view`, `-attempt`, `-report`, `-index`)
  are not editor pages, so no editor script is loaded there in any activation mode
  (`context_resolver_test::test_geogebra_activity_pages`).

## JSXGraph in 1.4 and later (#103)

1.4 supports STACK's native JSXGraph bindings: `bind_point`, `bind_slider`, `bind_point_dual`,
`bind_point_relative`, `bind_point_direction`, `bind_list_of`, `define_group`, `starts_moved`
and `custom_bind`, written by the question author in STACK's `[[jsxgraph]]` block. The board
writes the input; the editor next to it adopts, shows and sends that value (rows above). The
editor offers no board of its own and does not draw into STACK's.

A visual construction mode of the editor itself (a JSXGraph board that the student uses to build
a point, a line or a function, and that writes Maxima into the input without a `[[jsxgraph]]`
block of the author) is not part of 1.4. It is a candidate for 2.x and would need its own
specification: what the board writes, how it is graded and how it stays accessible.

## Limits

* Textarea inputs (#127): STACK makes every line one list element, and question code such as
  `lgs_tomat` reads that list. The editor writes one line per row and never joins rows; a line an
  earlier version stored as `(e1) nounand (e2)` is shown as one row and saved back as stored while
  it is not edited (one list element, so `lgs_tomat` still says false for it - the stored answer
  is the student's, the editor does not rewrite it). Tested with a copy of the LGS question
  (`tests/fixtures/stack_lgs_127.xml`): `lgs_textarea_127_cas_test.php` (STACK validation and PRT
  with the editor on and off), `lgs.spec.js` (keyboard, legacy line, equivalence steps, review).
* Algebraic inputs (#131, F-127-A, owner decision of 15.12.2026): the editor's own joins - an
  equation system (`cases`, or the rows of the system editor) and the two alternatives of ± and
  ∓ - are written without spaces: `(x+y=3)nounand(x-y=1)`, `(x=2)nounor(x=-2)`; nested groups
  keep their brackets, `((x=1)nounand(y=2))nounor((x=-1)nounand(y=-2))`. A student's own `and`
  and `or` (the ∧ and ∨ buttons) keep their spaces; an answer stored with the spaces of earlier
  builds is read the same way and not rewritten until it is edited (#112).
  Native probe (`join_probe_131.php` in the evidence of build 2026121503, STACK 4.15 on Moodle 4.5 and 5.3, algebraic input, both operators,
  insertstars 0, 1 and 2; STACK 4.15 parses student answers strictly, there is no strictsyntax
  option any more): both spellings parse to the same expression and AlgEquiv grades them 1 against
  a teacher answer of the same structure. With insertstars 1 and 2 STACK refuses the spaced
  spelling as "Illegal spaces" as soon as a part after the first holds an implied product
  (`(2x=4) nounor (2x=-4)`, `(x=1) nounand (2y=3) nounand (z=1)`) and accepts the unspaced one;
  with insertstars 0 an implied product is refused in either spelling ("missing * characters"),
  as typed without the editor. Browser: `lgs.spec.js` (slot 3, editor on and off, Check, store,
  reload, grade) on both Moodle versions.

* `bind_list_of` takes a flat list of points and sliders (STACK 4.15,
  `corsscripts/stackjsxgraph.js`: every element that is not a slider is serialised as a point). A
  nested list (`[A, [B, C]]`) is not a STACK binding; an author who needs one writes a
  `custom_bind`, which the editor treats like every other value a widget writes (adopted, shown,
  sent unchanged). This is STACK's boundary, not the editor's (#103 AK05).
* JSXGraph keyboard and touch (#103 AK13): the boards live in STACK's sandboxed frames, which own
  their keyboard and pointer events; the editor neither listens there nor takes the focus during a
  drag (tested: "JSXGraph slider and focus"). Since build 2026121500 `interop.spec.js` runs a
  keyboard user who tabs into the board and moves a point with the arrow keys, and a touch drag of
  a slider (Chromium's DevTools protocol, a SIMULATION of a finger), with the editor on and off:
  the bound field and the editor follow, no editor takes the focus, the stored and graded values
  are the same. Finding: JSXGraph as STACK 4.15 ships it gives points `tabindex -1`; a keyboard
  user reaches a point only when the author sets JSXGraph's `tabindex: 0` (the test does that, as
  an author would). That is STACK's and the author's default, with and without the editor.
* Screen reader (#103 AK13, builds 2026121503 and 2026121504): `a11y-nvda.spec.js` runs the
  combined case under NVDA on Windows (a11y-nvda.yml) - the board's point, NVDA's words on the
  point and in the editor of a field of the same question, the arrow keys moving the point (focus
  mode where NVDA's browse mode keeps the arrows), the bound field following, the editor never
  taking the focus, and the native value unchanged by the focus moves; the transcript is kept
  (`jsxgraph-board-and-editor`). STACK 4.15's boards give a point no accessible name (`aria-label`
  is empty, checked in Chromium on 15.12.2026), so without the author a screen-reader user hears
  the element role at most. The author's part, which the test question now has (build 2026121504):
  the point gets JSXGraph's own attributes `tabindex: 0` and `aria: {enabled: true, label: 'Punkt
  P'}` (JSXGraph writes them as `tabindex` and `aria-label` on the point's SVG element) - in a real
  question in the board code, for example `board.create('point', [1, 2], {name: 'P', tabindex: 0,
  aria: {enabled: true, label: 'Punkt P'}})`. The test then requires that NVDA says "Punkt P" on
  the point and again when the focus comes back from the editor, and that the bound field holds
  exactly the moved point (`JSON.stringify([X(), Y()])`, STACK's `bind_point`, no rounding) and
  differs from before. The editor adds no board accessibility of its own (no core, STACK or
  JSXGraph patch) and does not interfere. Run 49712738369 (build 2026121503, attempts 1 and 3)
  never reached this step on Windows: the board's frame imported STACK's scripts from
  `http://127.0.0.1:8000`, the address under which the seed had compiled the questions (STACK
  keeps compiled CASText with absolute `stack_cors_link()` addresses in `compiledcache`); the
  Windows browser was refused (F-103-LOOPBACK). Since build 2026121504 the NVDA site job clears
  that cache with STACK's `clearcascache.php --ccc` after moving the site to the tunnel, and the
  case first requires both imports from the site's own address with HTTP 200. The same applies to
  any real site whose address changes: STACK's compiled cache has to be cleared (an upstream
  property, not the editor's).
* Narrow touch screens (#103 AK13): on 390 px with touch, the editors next to the boards stay
  inside their place in the question (the question's own table with 360 px boards is wider than
  the screen with the editor off as well), add no horizontal scrolling, have accessible names,
  and axe (WCAG 2.1 AA) finds nothing on them (`interop.spec.js`, build 2026121501).
* Frame lifecycle (#103 AK12): board frames removed after a drag - the editor keeps what the
  board wrote, works and sends, on = off. STACK-JS (`stackjsvle.js`) then posts later changes of
  the bound input to the removed frames and logs "Cannot read properties of null (reading
  'postMessage')" (Firefox: "can't access property "postMessage", IFRAMES[tgt].contentWindow is
  null") with the editor off as well - STACK's error; the test accepts exactly these two wordings
  and no other script error. A board whose scripts never load
  (blocked library) is the other end of the lifecycle. A page Content-Security-Policy with
  `frame-src 'none'` does not stop STACK's boards: they are `srcdoc` frames, which `frame-src`
  does not govern (tried in build 2026121500).

* Firefox: the GeoGebra scenarios of `interop.spec.js` and the mod_geogebra activity (`plugins/geogebra-activity.spec.js`) ran locally in Firefox 155 (Playwright's build) on Moodle 4.5 and 5.3 (build 2026120801, `SME_BROWSER=firefox`); CI runs Chromium. Firefox reports a script load aborted by leaving the page as an error of that page; `collectErrors()` keeps those apart.
* `mod_geogebra` runs locally on both versions (above); it is not part of the CI matrix (an
  optional third-party plugin, R5).
* GeoGebra angles in radians are covered by the local applet `geogebra/angle.ggb` (table above,
  #102 AK04); the earlier applet of STACK's documentation has no angle object. Polling: STACK reads the watched objects
  every 300 ms (`stackgeogebra.js`, "time based listening"); the test moves both points within one
  interval and checks that the fields hold the last state. A change made less than one interval
  before the Check can reach the field only after it - with the editor off as well; that is STACK's
  design.
* Parsons proof and grid are dragged with real pointer drags in STACK's frame
  (`frameLocator().dragTo()`, since build 2026120801); earlier builds dispatched the HTML5 drag
  events and used STACK's double-click. A Parsons block dragged by touch is not covered (STACK's
  Sortable on a touch screen); the browser suites run with a mouse.
* A Parsons block takes the focus on the first click into the page - with the editor off as well;
  the test clicks again, as a student would.
* Mouse drags land on slightly different sub-pixels in the two layouts, so dragged coordinates are
  compared by their format between the runs, and exactly within each run.
* When JSXGraph's script cannot load (blocked by a proxy or a CSP), STACK's own Check does not
  submit the page - with the editor off as well (STACK 4.13.1). There is nothing of the editor to
  test in that state; the blocked case is tested with GeoGebra, which STACK loads differently.
* The random variant of the GeoGebra questions differs between the two attempts; for them the
  grading, not the field values, is compared.
