moodle-local_stackmatheditor
============================

[![Moodle Plugin CI](https://github.com/ralferlebach/moodle-local_stackmatheditor/actions/workflows/moodle-plugin-ci-main.yml/badge.svg?branch=main)](https://github.com/ralferlebach/moodle-local_stackmatheditor/actions/workflows/moodle-plugin-ci-main.yml?query=branch%3Amain)
[![MDL Shield](https://img.shields.io/endpoint?url=https%3A%2F%2Fmdlshield.com%2Fapi%2Fbadge%2Flocal_stackmatheditor)](https://mdlshield.com/plugins/local_stackmatheditor)
[![Coverage Status](https://coveralls.io/repos/github/ralferlebach/moodle-local_stackmatheditor/badge.svg?branch=main)](https://coveralls.io/github/ralferlebach/moodle-local_stackmatheditor?branch=main)
[![OpenSSF Baseline](https://www.bestpractices.dev/projects/17699/baseline)](https://www.bestpractices.dev/projects/17699)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/17699/badge)](https://www.bestpractices.dev/projects/17699)

STACK Math Editor replaces the plain text answer inputs of **STACK** questions with a visual
**MathQuill** formula editor. Its symbols are on a configurable toolbar or, on a phone, on Flick keys. Students write mathematics as they would
on paper; the plugin converts it into the Maxima syntax STACK expects - and back again, so saved
answers reappear as formulas.


Requirements
------------

This plugin requires Moodle 4.5+ and PHP 8.2+. The CI covers Moodle 4.5 to 5.3 with PHP 8.2 to 8.4.

It also requires **qtype_stack** together with the plugins STACK depends on:
qbehaviour_adaptivemultipart, qbehaviour_dfexplicitvaildate, qbehaviour_dfcbmexplicitvaildate and
qbank_importasversion. STACK needs a working Maxima installation (Maxima 5.46 or later).

Which STACK version:

* `version.php` declares STACK build 2026111800 (**STACK 4.15.0**) as the minimum (#176). Moodle refuses
  to install or update this plugin on a site with an older STACK: update STACK first, together with the
  plugins it depends on, then this plugin. Until 1.4.0 build 2026122501 the declared minimum was
  2024010400, a version this plugin had never been tested with.
* Tested: STACK 4.15.0 on Moodle 4.5 and 5.3. The browser CI has a cell of its own for exactly the
  declared minimum; the others run the current STACK. Every CI log names the build a site has.

No activity module is required. The editor attaches itself wherever Moodle's question engine
renders an editable STACK input - see *Where the editor runs* below.


Motivation for this plugin
--------------------------

STACK assesses mathematical answers with a computer algebra system, but students have to type them
in a linear syntax such as `(x^2+1)/sqrt(2*x)`. For many learners, especially at school level and at
the start of their studies, this syntax is a barrier of its own: answers are marked wrong or invalid
because of brackets and stars, not because of mathematics.

This plugin lets students enter fractions, roots, powers, sets, logic and Greek letters visually,
while STACK keeps receiving exactly the syntax it needs. Teachers decide per site, per quiz and per
question which symbols and which input methods are offered.

### Key features

* A visual formula editor for every editable STACK input - quiz, adaptive quiz, question preview,
  CAPQuiz, StudentQuiz and embedded questions - with conversion to Maxima and back.
* A toolbar configurable per site, per quiz and per question: arithmetic, roots and powers,
  functions, sets, logic, calculus, Greek letters, and structured matrices, vectors and geometry.
* Students choose how they type (1.5): with the **toolbar**, with **Flick keys** - a tap writes the
  symbol in the middle of a key, a flick one of the eight around it, holding a key shows them all -
  or in the plain STACK input. Site, quiz and question say what may be chosen.
* Undo and redo (Ctrl+Z, Ctrl+Y) for formulas, lines, equation systems and matrices.
* A part of a formula can be selected - also by a double tap - and put into brackets, a fraction, a
  root or an integral.
* The question's own variables on the Flick keys, `F_res` or `Kosten` included. The Flick keys can be
  worked with a game controller.
* Toolbar groups that need a CAS package are offered only where the question loads it.
* The answer travels with the student's choice of the input method.
* Works with touch, pen and soft keyboards; toolbar and keys follow the room there is.
* Stays in step with scripts that write into the STACK input, such as JSXGraph sliders.
* Formulas in STACK free-text answers: a formula bar writes AsciiMath regions into the text, and,
  where Moodle's TinyMCE is the student's editor, the answer can be written in Moodle's own text
  editor with bold, italic, lists and formula objects (the TinyMCE part is built into this
  plugin). STACK still stores, previews and grades the same Markdown text
  (docs/FREETEXT-FORMULAS.md). An official STACK editor hook is planned for 2.0.


Installation
------------

Install the plugin like any other plugin to folder
/local/stackmatheditor

See https://docs.moodle.org/en/Installing_plugins for details on installing Moodle plugins.

This is the only component to install: the formatted free-text editor (#108) uses Moodle's own
TinyMCE and this plugin's built-in TinyMCE modules - there is no separate TinyMCE plugin. A site that
installed the experimental tiny_stackmatheditor of build 2026120800 can uninstall it (Site
administration > Plugins > Plugins overview); nothing depends on it.


Usage & Settings
----------------

After installing the plugin, it is active with its default settings: STACK questions in quizzes show
the visual editor.

To configure the plugin and its behaviour, please visit:
Site administration -> Plugins -> Local plugins -> STACK MathQuill Editor

There, you find these settings:

* **Plugin activation (instance-wide)** – completely disabled, completely enabled, or off / on by
  default with an override per quiz or question.
  With the two override modes, the most specific statement wins: a question can have the editor
  in a quiz that does not, and the other way round. A level that was never configured follows the
  one above it, and saving its form for another reason - the toolbar groups, say - does not turn
  the inherited value into an override of its own. A question preview has no quiz, so it follows
  the instance mode alone: shown in modes 1 and 3, not in 0 and 2.
* **Default toolbar groups** – the groups of symbols offered unless a quiz or question says otherwise.
  They apply to every input method. "Numbers" and "Letters" only show where a method has keys of its
  own; the toolbar leaves them to the keyboard.
* **Use percent-pi notation for π** – send π as `%pi` instead of `pi`.
* **Vectors in Maxima** – whether a one-row or one-column matrix is written as `matrix([a,b,c])`
  or as the list `[a,b,c]`. Choose what your STACK questions compare against.
* **Maxima function for a norm** – the function `‖v‖` is written to. Empty, the default, follows the
  vector format: `Length` where vectors are lists (STACK's own function, any dimension), `norm`
  where they are matrices - there the question has to define it, conventionally
  `norm(v) := sqrt(v . v)`. A name entered here is used as it is. Builds before 2026122700 stored
  `norm` as the default; an update leaves that value alone. To follow the vector format on such a
  site, empty the field.
* **Maxima function for the gradient / divergence / curl / Laplace operator** – one name each.
  Empty means the button is not offered on this site.
* **Coordinate separator** – how the coordinates of a point are separated on screen. Notation
  only; STACK always receives a list.
* **Maximum matrix / vector dimension** – the largest size the choosers offer. Default 5, and a
  quiz or a question can set its own; an empty field there inherits. Without the matrix or the
  vector group the setting has no effect.
* **Input methods for students** – what students may choose from at the field: "Without the editor"
  (the plain STACK input), "Buttons" (the toolbar), "Flick keys". A quiz or a question can take one
  away; none of them can give one back. With one method allowed there is no choice; with "Without the
  editor" and one other, the choice is the switch of earlier versions. Their choice works at once at
  that field, and is remembered in the browser as the start of every field from the next page on.
* **Input method to start with** – for students who have chosen nothing in this browser yet.
* **Variables that come first**, **Further variables** – up to five and up to four names for the
  variable key of the Flick keys, for example `x, F_res, Kosten`. A quiz or a question can name its
  own; the configuration page of a question lists the names the question works with.
* **Draw lists as points** – whether a stored list such as `[2,3]` is shown as `P(2|3)` again.
* **Additional page types** – further activities that render STACK questions through the question
  engine.

"Editor for free-text answers" (site, quiz and question; empty inherits) chooses how students edit
STACK free-text answers: "Formatted" (Moodle's text editor with formula objects, where TinyMCE is
enabled and the student's editor, and the answer can be shown without a change) or
"Plain text with formula buttons".

The input modes (#135, #136) can be set once instead of question by question (#148).
"Default for textarea inputs" ("Equation systems in lines" or "Normal") and
"Default for algebraic inputs with a start of a calculation" ("Start of a calculation" or "Normal")
are site defaults, both
"Normal" on installation and upgrade. A quiz or adaptive quiz can inherit them, switch the mode on
or say "Normal" for its questions; an input can inherit, say "Normal" or choose its mode on the
configuration page of its question, which shows the mode that applies and where it comes from. The
most specific level wins, and a mode only ever applies to an input that allows it
([docs/INPUT-MODES.md](docs/INPUT-MODES.md), "Where the mode comes from").

There is no setting for implicit multiplication. STACK decides that per input, and the
configuration page shows its current value read-only with a link into the question.

An update from 1.4 or earlier changes nothing for students: "Allow students to switch the editor on
and off" becomes "Without the editor" among the input methods, and the Flick keys are not allowed until
the site allows them. Both methods are plugins of this package (type `smeinput`); they are listed in
Moodle's plugin overview. How to write another one: [docs/INPUT-METHODS.md](docs/INPUT-METHODS.md).

Teachers who may manage a quiz can override the input methods, the variables, the toolbar groups and – depending on the activation
setting – the activation itself:

* for the whole quiz, via the quiz's "More" menu -> "Set up STACK MathQuill Editor";
* for a single STACK question, via the configuration icon next to the question on the quiz edit
  page or in the question info box of an attempt.

The configuration page shows quiz and question name (with version) and a collapsible preview of the
question. "Back" returns to exactly the page the configuration was opened from.

If you want to learn more about using local plugins in Moodle, please see
https://docs.moodle.org/en/Local_plugins.


Capabilities
------------

This plugin does not add any additional capabilities.

Configuring a quiz or question is a write action and requires a write capability of the activity:
`mod/quiz:manage` for a quiz, `moodle/course:manageactivities` for an adaptive quiz (that module
has no manage capability of its own; a role that may only view its reports cannot change the
configuration). The settings menu link, the links on the quiz edit page and the configuration page
itself check the same capability.


Backup, restore and duplication
-------------------------------

The editor configuration of a quiz or adaptive quiz is part of the activity backup. Restore,
import and "Duplicate" put it onto the new activity: the quiz-level setting as it was, each
question setting on the question as the restored quiz uses it. A setting for a question the
restored quiz does not contain is not restored. Who last changed a setting travels only with user
data; without it the restored setting has no "last modified by".


Scheduled Tasks
---------------

This plugin does not add any additional scheduled tasks.


How this plugin works / Pitfalls
--------------------------------

### The chain

The original STACK input stays in the page (moved off-screen, never removed), so STACK, Moodle and
other scripts keep working with it. The editor converts every change and writes the result into
that input:

    MathQuill (LaTeX) -> tex2max -> original STACK input -> STACK / Maxima
    saved answer -> max2tex -> MathQuill

Supported STACK input types: algebraic, units, textarea and equivalence reasoning.
### Which buttons a question offers

A button is shown when two things hold: its mapping to STACK is verified, and the CAS packages
it needs are available in that particular question.

| Group | Needs | Where it comes from |
|---|---|---|
| Geometry (points, distance, angle) | `geometry.mac` | STACK core, always there |
| Vector differential (grad, div, rot, Δ) | Maxima package `vect` | `load("vect");` in the question variables |

Every button in the toolbar is covered by an automated contract test: its template is converted
and has to produce a CAS-safe expression, and the structural ones are checked against their
documented mapping. A button whose mapping is not verified is not shipped.

A group whose packages are missing can still be selected and saved on the configuration page -
it is marked there, with the line to add - but it is not rendered for students. No second
"available" flag is stored anywhere: the question variables are the only source. Add the line
and the group appears on the next reload; remove it and the group disappears again.

The editor never writes `load(...)` or `stack_include_contrib(...)` into a question. That is the
author's decision.

### Where the editor runs

The editor extends STACK questions, not a quiz module. Wherever the Moodle question engine
renders an editable `qtype_stack` input, the editor attaches itself to it.

| Context | Editor | Per-question configuration |
|---|---|---|
| Quiz attempt | yes | yes |
| Quiz review, where the answer is still editable | yes | yes |
| Question preview | yes | yes |
| Adaptive Quiz (`mod_adaptivequiz`; tested: its master branch (3.0.0dev) on Moodle 4.5, release 2.6.0 on Moodle 5.3) | yes | per activity - one setting for all its questions |
| CAPQuiz (`mod_capquiz`) | yes | site defaults |
| Embedded questions (`filter_embedquestion`), including Page, Book and Lesson content | yes | site defaults |
| StudentQuiz (`mod_studentquiz`) | yes, where STACK is an allowed question type | site defaults |
| Another question-engine consumer | add its page type under *Additional page types* | site defaults |

Not supported, and not for want of trying: native Lesson question types and Offline Quiz do not
use `qtype_stack`, and a mobile app that renders its own question UI has no Moodle question DOM
to attach to.

A read-only input never gets an editor: on a review page or next to a teacher-rendered answer
the value stays as it is shown.

Questions that arrive after page load — CAPQuiz and StudentQuiz replace them over AJAX — are
picked up as well, and never twice: an input that already carries an editor is skipped.

Only algebraic and units inputs (one line) and equiv and textarea inputs (several lines) get an
editor; the explicit STACK input type decides, not the field name. GeoGebra, JSXGraph, Parsons,
reveal, adapt, STACK-JS and every other STACK input type keep their own widgets and data - see
[docs/INTEROP.md](docs/INTEROP.md) for the rule, the tests and their limits.


### Implicit multiplication

STACK decides this, not the editor. Its "Insert stars" setting lives per input in the STACK
question; the editor hands STACK what was typed and shows the current setting on its
configuration page, with a link into the question.

Function names (sqrt, sin, log, …), constants and Greek letter names are never split.

### Conversion rules worth knowing

* **Roots** always become `sqrt(...)` and never touch neighbouring symbols.
* **Plus/minus** becomes a solution set: `x = ±2` → `(x=2)nounor(x=-2)` (no spaces around the join since 1.4.0 build 2026121503, #131: STACK refuses them with insertstars 1 or 2 next to an implied product); `∓` is the mirror image;
  several signs are coupled (exactly two alternatives).
* **Equation systems** join their rows with `nounand`. STACK assesses each part of a `nounor` /
  `nounand` structure separately.
* **Lines of a textarea input are a list** (#127). STACK makes every line of a textarea input one
  element of a list, and a question such as an LGS question reads that list (one equation or one
  matrix per element). The editor therefore writes one line per row and never joins rows: two
  equations are two lines, made with Enter or the row "+" ("Add line below"). A line stored as
  `(e1) nounand (e2)` (written by earlier versions) is shown as one row `(e1) ∧ (e2)` and, while
  that row is not edited, saved back exactly as stored. A new line starts as a copy of the line
  it comes from (#130): Enter copies the line it was pressed in (right below it), the row "+" of a
  textarea copies its row as the next line, the "Add line" button at the bottom copies the active
  line to the end. Matrices and vectors are copied with every cell, also empty ones; an
  unfinished copy stays unfinished. For an empty line, empty the copy (Ctrl+A, Backspace); a
  further Backspace in an empty line removes it. In an equivalence-reasoning input a row
  is one step, and a system in a step is joined without spaces, `(e1)nounand(e2)`: with spaces
  STACK refuses the step as "Illegal spaces" as soon as a later part has an implied product
  (`3x_2`), the same verdict it gives to that text typed without the editor. The editor says which
  of the two rules (list or steps) applies to the input.
* **Logic buttons** write `and` / `or` / `not` / `implies` – STACK judges the statement as a whole.
  `⇐` becomes a swapped implication, `⇔` the conjunction of both implications.
* **Set theory** uses STACK's functions: `x ∈ A ∪ B` → `elementp(x,union(A,B))`; ⊆ → `subsetp`,
  ⊂/⊃ are proper subsets/supersets; a chain `A ⊃ B ⊂ C` means `A ⊃ B and B ⊂ C`.
* **Integrals** become `integrate(expr,x)` or `integrate(expr,x,a,b)`; `integrate`, `int` and their
  noun forms are read back. Only simple integration variables (dx, dt, dθ, …) are supported. An
  incomplete integral stays in the editor with a hint below it; nothing is sent for it.
* **Derivatives** become `diff(expr,x)`, `diff(expr,x,n)` or `diff(expr,x,n,y,m,…)`; the
  expression to differentiate is always written in the template's brackets. `diff` cannot tell
  whether d or ∂ was meant, so saved derivatives are always shown with ∂.
* **Matrices** become `matrix([a,b],[c,d])`; a vector is a one-row or one-column matrix, or a
  list when the vector format setting says so. Delimiters are notation: square brackets for a
  matrix, round ones for a vector, `|A|` for a determinant and `‖A‖` for a norm.
* **Determinants** become `determinant(...)`, whether written as `det(A)`, `\det` in front of a
  matrix or with vertical bars around one.
* **Points** become a list of coordinates: `P(2|3)` → `[2,3]`. The point name is a label and does
  not reach the CAS. `d(A,B)` and `|AB|` become `Distance(A,B)`, `∠ABC` becomes `Angle(A,B,C)`
  with B as the vertex.
* **Differential operators** become the function the site has configured, so `rot` can be `curl`
  in Maxima while the button still says `rot`. Δ is the Laplace operator only when a bracket
  follows it; a bare Δ stays the Greek letter.
* **A typed space** stays a space. `\,` and similar typographic spacing still carry no meaning.
* **Greek letters** use STACK's own convention, the letter's name (`\alpha` ↔ `alpha`); variant
  glyphs map to their letter; the uppercase buttons that look like Latin letters write the Latin
  letter (STACK does not distinguish them either).
* **Typed mathematical characters** mean what their key or button means: `1+3·x` is `1+3*x`,
  `x²` is `x^2`, `x¹²` one exponent, `x₁₂` one index, `½` a fraction, `−` a minus, fullwidth IME
  forms are their ASCII characters. A character without such a meaning (`≈`, `°`, primes, `ℯ`,
  arrows, …) is not guessed: it reaches STACK unchanged and the editor says why. `×` is the
  cross product only where the question offers the vector group. Inventory:
  [docs/UNICODE.md](docs/UNICODE.md).
* **Matrices and vectors** can be chosen up to 20 × 20 (site, quiz and question setting, default
  5); a structure larger than the setting allows is not cut down by the chooser.
* **The vector chooser** (#128): choose the orientation first (column or row; the pad and the
  label turn at once, nothing is inserted yet), then the dimension - one click or tap on a
  dimension inserts the vector, also on the dimension that is already highlighted, so the same
  vector can be inserted several times in one expression. Enter on a dimension does the same, a
  tap on the pad takes the tapped cell, a drag on the pad chooses orientation and length at once.
  A vector has at least two components.
* **Insert or change** (#129): with the cursor in a cell of a matrix or vector - or the whole
  structure selected (Shift+arrow) - its chooser opens on its size and orientation and changes
  that structure: confirming the same size changes nothing, growing adds empty cells at the end,
  shrinking removes only what no longer fits (after asking when filled cells would go), and
  switching a vector between row and column turns it with all its components. Outside a
  structure, or with a selection of several things, the chooser inserts a new structure (after a
  selection, not over it). A structure larger than the chooser offers gets a new one to its
  right, with a note. With the vector format "lists" a row and a column vector are the same list
  `[a,b,c]`: STACK receives no orientation, and a stored list is shown in the editor's way of
  showing lists.
* **Indices follow STACK's `consolidatesubscripts`** (#126). STACK decides per input whether
  `x1` and `x_1` are the same variable (input option `consolidatesubscripts`); the editor reads
  that option from the question version on the page and never sets it. With the option on, a
  digit typed right after a variable becomes its index (`x` `1` → x₁, sent as `x_1`), and a
  stored `x1` is drawn as x₁ without being rewritten; Ctrl+Z puts the digit back on the line,
  and function names (`f1(x)`), units and known words keep their digits. With the option off
  or missing, `x1` stays on the line and `x_1` is an index, as STACK reads them. The
  configuration page shows the option per input (read-only), and the editor tells screen-reader
  users which rule applies. Where the input also uses single-character variables (insert stars
  2, 5 or 7), STACK reads a typed `x1` as `x*1`; there the editor leaves typed digits on the line
  and says so. A letter, `(`, `_`, `.` or `'` right after a fresh index puts its digits back on the
  line (`x1y`, `a1b2`, `f1(x)` stay as typed - STACK's own reading); an operator continues after
  the index. Text an input method or a soft keyboard commits follows the same rules (once per
  commit; pasted text is left as it is). The rule is bound to the attempt the page was rendered
  for. An input the page did not render (a question fragment replaced later) first has no
  automatic index; the editor then asks the attempt's question usage what that slot holds now
  (web service `local_stackmatheditor_get_subscripts`, for the questions the activity lets the
  user open now: the owner of the attempt, or someone who may review it, group modes included) and
  applies that rule. Where it gets no answer (another user's attempt, a page without a quiz attempt)
  the input stays without automatic index, with a hint that the rule is unknown there.
  The optional toolbar group
  *Variable decorations* (off by default) has an index button xₙ.

### Pitfalls

* **A button that is not there** is usually a group that is switched off, a Maxima function that
  has not been named in the settings, or a package the question does not load. The configuration
  page says which of the three it is.
* **Empty lines** can be edited in the multi-line editor (empty a copied line to get one), but
  STACK itself drops them when an answer is saved; after a reload they are gone.
* A plain logical `or` is never turned back into `±` – only STACK's `nounor` is.
* Answers saved by versions before 1.2 with `and` between system rows or `or` between ±
  alternatives are displayed as logical `∧` / `∨` and keep that meaning when edited.

### Greek letters

* `\alpha` becomes `alpha`, `\Lambda` becomes `Lambda`, and back again. STACK accepts every Greek
  name as a student variable and typesets it as the Greek glyph, so teacher answers written as
  `alpha` match.
* Variant glyphs have no identity of their own in STACK and map to their letter: `\varepsilon` →
  `epsilon`, `\vartheta` → `theta`, `\varphi` → `phi` (they come back as the standard glyph).
* `\pi` becomes `pi` (or `%pi`, depending on the setting).
* `lambda` in front of a bracket is always written as a product (`lambda*(x)`), because
  `lambda(...)` is Maxima's anonymous-function constructor.
* Latin letters typed as a Greek name (a-l-p-h-a) form that name, which STACK – like the editor on
  the way back – shows as α.

### Integration events

The editor is an input surface, not an event gateway: it never cancels, replaces or isolates
Moodle's or STACK's own events. External scripts (learning or mentoring tools) should listen to
the **original STACK input** and to the documented `stackmatheditor:*` events below. They must
not depend on the internal `.sme-*` DOM structure, which may change without notice.

All events are `CustomEvent`s that bubble; `event.detail.source` is `'local_stackmatheditor'`.

| Event | Dispatched on | When | `detail` |
|---|---|---|---|
| `stackmatheditor:input` | original STACK input | after the editor wrote a changed value (the native `input` and `change` events fire right before it, once each) | `name`, `value` |
| `stackmatheditor:enter` | original STACK input | Enter in the visible editor, and the "+" buttons that add a line or row | `name`, `trigger` (`'key'` or `'button'`), `inputType`, `slot` (textarea/equiv) |
| `stackmatheditor:beforecheck` | STACK's Check button | click on Check, after every editor wrote its visible state | `name` (button name) |
| `stackmatheditor:beforesubmit` | the form | form submission, after every editor wrote its visible state | `submitter` (name of the submitting button, if any) |
| `stackmatheditor:method` | original STACK input | another input method is used at this field (1.5) | `name`, `method`, `previous`, `reason` (`'choice'`, or `'fallback'` when a method failed); `'none'` is the plain input after a failure |

Additionally, every Enter signal is mirrored as a non-bubbling `keydown`/`keyup` with
`key: 'Enter'` (`keyCode`/`which` 13) on the original input, for scripts that listen directly on
that field. The mirror does not bubble, so document-level delegation still sees exactly one Enter:
the real key event of the visible editor. Synthetic key events are untrusted and never submit a
form.

A Check click raises `beforecheck` followed by `beforesubmit`, then the native submission runs
unchanged, exactly once.

```javascript
const input = document.querySelector('textarea[name$="_ans1"]');
input.addEventListener('stackmatheditor:enter', (e) => {
    // e.detail.trigger is 'key' or 'button'.
});
document.addEventListener('stackmatheditor:beforecheck', () => {
    // The original STACK inputs already hold the visible editor state here.
});
```


Theme support
-------------

This plugin is developed and tested on Moodle Core's Boost theme.
It should also work with Boost child themes, including Moodle Core's Classic theme. However, we can't support any other theme than Boost.

On Moodle 5.3 and later the editor follows Boost's dark colour mode: toolbar, Flick keys, editor
fields, the input method switch and the matrix and vector choosers take their colours from the theme. A browser test
switches to dark mode and checks their contrast.


Plugin repositories
-------------------

This plugin is published and regularly updated in the Moodle plugins repository:
https://marketplace.moodle.com/plugins/3697

It is checked by MDL Shield (see the badge above).

The latest development version can be found on Github:
https://github.com/ralferlebach/moodle-local_stackmatheditor


Bug and problem reports / Support requests
------------------------------------------

This plugin is carefully developed and thoroughly tested, but bugs and problems can always appear.

Please report bugs and problems on Github:
https://github.com/ralferlebach/moodle-local_stackmatheditor/issues

We will do our best to solve your problems, but please note that due to limited resources we can't always provide per-case support.


Feature proposals
-----------------

Due to limited resources, the functionality of this plugin is primarily implemented for our own local needs and published as-is to the community. We are aware that members of the community will have other needs and would love to see them solved by this plugin.

Please issue feature proposals on Github:
https://github.com/ralferlebach/moodle-local_stackmatheditor/issues

Please create pull requests on Github:
https://github.com/ralferlebach/moodle-local_stackmatheditor/pulls

We are always interested to read about your feature proposals or even get a pull request from you, but please accept that we can handle your issues only as feature _proposals_ and not as feature _requests_.


Moodle release support
----------------------

Due to limited resources, this plugin is only maintained for the most recent major release of Moodle as well as the most recent LTS release of Moodle. Bugfixes are backported to the LTS release. However, new features and improvements are not necessarily backported to the LTS release.

Apart from these maintained releases, previous versions of this plugin which work in legacy major releases of Moodle are still available as-is without any further updates in the Moodle Plugins repository.

There may be several weeks after a new major release of Moodle has been published until we can do a compatibility check and fix problems if necessary. If you encounter problems with a new major release of Moodle - or can confirm that this plugin still works with a new major release - please let us know on Github.

This plugin is designed to be compatible with all currently supported versions of Moodle, leveraging its latest APIs. However, if you are using a legacy version of Moodle, we kindly advise against installing or using this plugin. Instead, we strongly recommend updating your Moodle instance to a supported version to ensure security and compliance with current technological standards. Thank you for your understanding.


Translating this plugin
-----------------------

This Moodle plugin is provided with English and German language packs only. Translations into other languages must be managed through AMOS (https://lang.moodle.org), where they will become part of Moodle's official language pack.

As the plugin creator, we continue to maintain the German translation. For all other languages, we kindly ask you to contribute your translations directly in AMOS. These contributions will be reviewed by Moodle's official language pack maintainers before being included in the official repository.

Thank you for supporting the global Moodle community!


Right-to-left support
---------------------

Every release candidate is checked automatically on a right-to-left (RTL) page: the toolbar follows the page, formulas stay left to right, the choosers and the switch work, and the configuration page opens.
The check uses a minimal language pack. The plugin has not been tried with a complete RTL translation or by people who use one, so RTL languages are not a supported promise.
If something doesn't work as-is, you are free to send us a pull request on Github with modifications.


Privacy
-------

The plugin stores toolbar configurations per quiz and question, together with the user who last
modified them (see the privacy metadata). On the server it stores no data about students or their
answers – answers remain in STACK. What the plugin tells the browser about an attempt is limited to the
questions the quiz shows on that page, by the quiz's own navigation and review rules.

Two things are kept in the student's own browser, by the plugin's scripts; neither is sent to the
server or to anyone else:

* **A copy of an edit that could not be saved.** Only in the formatted free-text editor, and only when
  what the student wrote cannot be written into the answer (it is too long, or holds content the
  answer format has no form for). The copy holds that text, the last saved answer it was based on and
  the reason. It is in the browser tab's session storage under
  `local_stackmatheditor/freetext-unwritten/`, with the site, the login's session key and the
  attempt's field in its name, so that another attempt or login does not get it. It is deleted once
  the edit is saved, given up or shown for copying, when a review page is opened and when a page with
  the editor finds a copy of another login. It ends at the latest with the tab: until then the text
  stays readable in that tab for whoever uses it, after the logout as well. On shared computers the
  tab or the browser has to be closed, as after any exam. The plugin keeps no copy of ordinary answers.
* **The input method the student chose last** (local storage, key `local_stackmatheditor_input_method`):
  the name of the method, for example `softkeyboard` or `flick`, or `none` for the STACK input without
  the editor. Up to 1.4 the browser kept `1` or `0` under `local_stackmatheditor_editor_off`; where
  only that is found, `1` counts as `none`, and the next choice removes the old entry. It holds no
  answer, is not sent to the server and stays until the browser's data is cleared.

A copy that only exists in a browser is outside Moodle's privacy requests: the server does not know it.

The Moodle privacy API is fully supported: a data request reports and exports that "last modified
by" reference and anonymises it on deletion. The configurations themselves are course data and
are kept as long as the activity exists.

Deleting a quiz or a whole course deletes its configurations as well. Rows left over from an
installation that did not do this yet are reported in the user context of the person who last
changed them, so a data request still finds them; deleting that user's data removes them.
`cli/repair_config.php` reports such rows and, with `--execute`, deletes them; it also reduces any
duplicate configuration of one quiz or question to the one in use.


Third-party libraries
---------------------

MathQuill 0.10.1-sme.9 (https://mathquill.com), Mozilla Public License 2.0 – see
`thirdpartylibs.xml`. This is a build of the fork
https://github.com/ralferlebach/mathquill, which adds editable matrix and vector
environments and keeps soft-keyboard input on Android; `thirdparty/readme_moodle.txt` records the
published base commit, the patches on top of it (`thirdparty/mathquill/patches/`), the build steps
and the checksums, so that the shipped files can be rebuilt byte for byte.


Development
-----------

The development environment, the quality gates and the CI pipelines are described in
`docs/ENTWICKLUNGSUMGEBUNG.md` (German); the test suites (PHPUnit, Behat, Jest, Playwright,
k6, JMeter) in `tests/README.md`. Neither is part of the release package.


Maintainers
-----------

The plugin is maintained by\
Ralf Erlebach


Copyright
---------

The copyright of this plugin is held by\
Ralf Erlebach

Individual copyrights of individual developers are tracked in PHPDoc comments and Git commits.

This program is free software: you can redistribute it and/or modify it under the terms of the
GNU General Public License as published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.
