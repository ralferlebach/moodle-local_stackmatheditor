# Input modes: equation systems in lines and the start of a calculation (#135, #136)

Two kinds of STACK questions need the editor to treat an input differently from its type's normal
behaviour. The editor never guesses this from what a student types: **the author chooses it** - for
the site, for a quiz, or per input on the plugin's configuration page of the question (section
"STACK input settings", "How the editor treats this input"). Without a choice the input behaves as
before. Without JavaScript, or with the editor switched off by the student, every input is STACK's
own field and STACK validates what is in it.

The page offers a mode only where the question allows it (`stack_inputs::get_input_contracts()`),
and the page runtime gets it only where the question version shown in the attempt still allows it
(`editor_injector::build_slot_input_modes()`). A stored mode of an input the question no longer has
is dropped with the next save of the question's configuration.

## Where the mode comes from (#148)

A mode can be set once for many questions instead of question by question:

| Level | Where | What can be chosen |
|---|---|---|
| Site | Site administration > Plugins > Local plugins > STACK MathQuill Editor: "Default for textarea inputs", "Default for algebraic inputs with a start of a calculation" | the mode, or "Normal" (the default on installation and upgrade) |
| Quiz (and adaptive quiz) | the plugin's configuration page of the activity, section "Input modes (default for the questions of this activity)" | "Inherit from the site", the mode, or "Normal" |
| Input | the configuration page of the question, per input | "Inherit", "Normal" (also where a default switches the mode on), or the mode |

**The most specific level that says something wins:** the input's own setting, then the quiz
default for its kind of input, then the site default (`definitions::resolve_input_mode()`). "Normal"
is something to say: on the quiz level it switches the site default off for the activity, on the
input level any default off for that input. "Inherit" stores nothing. A level that says nothing
about a mode passes the question up; with nothing anywhere the input is normal - every page behaves
as before #148.

**The contract decides where a mode can apply at all.** A default is never a reason to treat an input
differently from what its question allows: "Equation systems in lines" reaches textarea inputs only,
"Start of a calculation" only algebraic inputs whose syntax hint is shown as the value and is the
start of a calculation - never an algebraic input without one, and never units, equiv (which has
its own systems per step) or free-text inputs. A start with CAS text needs the attempt's rendering
as for an own setting (#150). An own mode the shown version no longer allows says nothing, and the
input inherits.

**The configuration page of a question shows, per input, what applies and where it comes from**:
"Applies: Equation systems in lines (default of the quiz)", "Applies: Normal (own setting of this
input)"; the "Inherit" option names what would be inherited. The quiz page shows the quiz default
and what the site would give.

**Stored:** the site defaults as plugin settings `inputmode_systems` and `inputmode_chain`
(`normal` or the mode); the quiz default in the quiz's configuration row (`questionbankentryid = 0`)
as `_inputModeDefaults` (`{"systems": "systems"}`, `{"chain": "normal"}`); the input's setting as
before in `_inputModes` (`{"ans1": "normal"}`). No new table. Backup and restore carry both levels
as stored; the privacy export contains them with the configuration; `cli/diagnose_legacy_config.php`
counts quiz defaults and input settings and the values a read ignores (`data_maintenance::
input_mode_diagnosis()`). The upgrade to 2026122200 sets both site defaults to "normal" where the
site has not chosen, and changes nothing in the table: the inputs' stored modes keep their meaning,
and no quiz has a default yet. Nothing is written when a page loads (#101).

**At runtime** the page gets the same `slotInputModes` map as before. An adaptive quiz has no
per-slot configuration; its quiz default applies to every slot. Without an own mode and without a
default that is on, the page reads no contract (no query); with one, the one contract query of the
page, as for an own mode (`tests/unit/query_count_102_test.php`).

**Tested:** `tests/unit/input_modes_148_test.php` (all 24 combinations of the three levels,
contracts, the configuration pages, the adaptive quiz, the data maintenance),
`backup_restore_test`, `privacy_provider_test`, `query_count_102_test`, `settings_test`,
`upgrade_step_test`; in the browser `joins-131.spec.js` on "SME Inherit Quiz" (the #131 matrix with
"systems" from the quiz default and one input explicitly "normal") and `input-modes-148.spec.js`
(the site default in a quiz nobody configured, on and off; the origin on the configuration pages).

## Equation systems in lines (`systems`, textarea inputs, #135)

**For:** a textarea input whose answer is a list of states of an equation system - a Gauss
elimination written state by state, LGS-01 and similar. The model answer and the syntax hint hold
the states with `nounand`, one list element per state:

```
[(x+y+z=6) nounand (x-y=0) nounand (2*z=6), (x+y+z=6) nounand (x-y=0) nounand (z=3)]
```

STACK 4.15 shows such a syntax hint in the textarea with `and`, one state per line:
`(x+y+z = 6) and (x-y = 0) and (2*z = 6)` (measured in `tests/unit/input_modes_135_136_cas_test.php`).

**What the editor does:**

- A line whose parts, joined by `and` or `nounand` outside any bracket, are each **one equation in
  its own brackets** - `(x+y=3) and (x-y=1)` - is one state: one numbered row with a brace and one
  sub-row per equation.
- When the student changes a state, it is written back as **one line** `(e1)nounand(e2)nounand(e3)`
  (no spaces at the join: with insertstars 1 STACK refuses a spaced join once a part has an implied
  product, see #127). Two states are two lines, two list elements; a state never splits into
  separate entries, and two states never merge.
- Nothing is written when the page loads (#101): an untouched answer is sent as STACK rendered it.
  STACK reads the student's `and` as `nounand` as well, so the untouched `and` line and the edited
  `nounand` line grade the same.
- "+" and Enter in a state copy the whole state as the next line (#130). An emptied sub-row is left
  out (as in an equiv step); a state with one equation left is a plain line. A state the editor
  wrote with `nounand` keeps its rows after Check and reload even when a row is unfinished
  (`(x+y=3)nounand(z=)` - STACK then reports the unfinished row as invalid; nothing is invented).
- **A row the editor cannot write yet is never left out** (re-audit 2026121506, F8-1): an empty
  matrix cell, an integral without its variable, a derivative without its operand. The editor names
  what is missing under the row and sends the row as its LaTeX in the line -
  `(x=1)nounand(y=\begin{pmatrix}1&\\2&3\end{pmatrix})nounand(z=2)`. STACK refuses a backslash in
  any answer, so the whole line is invalid: Check, submit and finish never grade a shortened system
  (`(x=1)nounand(z=2)`) or an earlier answer. After a reload the row is shown as it was typed; once
  it is complete, the line is written as usual. Only a row the student emptied is left out.
- **The editor writes only states it reads back as the same rows** (re-audit 2026121701, #135
  AK03). In a state of two or more rows, a row the student edited into something that is not one
  equation yet - `y` (the equality deleted), `y=2=3`, `y<2`, `y=1 or y=2` - is sent as its LaTeX as
  well (`(x=1)nounand(y\,)nounand(z=2)`; the thin space `\,` is added where the LaTeX alone would not
  come back as typed - no backslash of its own, white space at its end such as MathQuill's LaTeX
  space `\ `, or a thin space of its own at its end; re-audit 2026121800, R2) and named under the row ("each row of the state needs exactly one equation"). STACK
  refuses the state as invalid; after Check, a saved draft or a reload the state has its three rows,
  the row shows `y` as typed, and a copy (#130) copies all three. Lines nobody edited are read as
  before, and an author's or older line like `(x)nounand(y)` still stays one row (see below). The
  joins of a state are the words at its top level only: letters typed into a held row
  (`(y=\int and)`) are the row's content, not an `and` between rows (re-audit 2026121800, R1).

**What stays one row as written:** every other line, among them `x>0 and x<3` and `(x>0) and (x<3)`
(not equations), `x= and y=2` and `(x=) and (y=2)` (incomplete, with `and`), `(x==1) and (y=2)`,
`x=1 or y=2`, `(x=1) and y=2` (a part without its own brackets), `(x=1) and (y=2) or (z=3)`, an `and`
inside brackets or a string, brackets that do not pair by type (`(x=[1}) and (y=2)`). A state
joined with `nounand` alone (the editor's or the author's spelling) also keeps a row that is not
finished yet, but each row is one plain `=` with either side possibly still empty (`(x=)nounand(y=2)`,
`(x=1)nounand(=2)`), or a row the editor holds as LaTeX: `(x)nounand(y)`, `(x=1)nounand(y==2)`,
`(x=1)nounand(y=2=3)` and `(x=1)nounand(y<2)` stay one row as written (F8-2).

**Not for:** equiv inputs (they have their own systems per step), algebraic inputs.

**Without the mode** a textarea line like the hint above stays one row (the owner's question of 18
December 2026 had no mode set). A quiz or site default (#148) sets it once for every textarea input
of the questions; an input can still say "Normal".

**Products in a state** (#131, 18 December 2026): where STACK inserts no star for an implied product
(insertstars 0 or 3), `2*x_2` is shown as `2\cdot x_{2}` and written with its star, so an edit of a
row never turns a product of the hint into `2x_2`, which STACK would refuse. Checked in the browser
with the joins quiz (`tests/playwright/joins-131.spec.js`): and / nounand with and without spaces,
a hint built in castext, or / nounor, untouched and edited, Check, page change, reload.

## Start of a calculation (`chain`, algebraic inputs, #136)

**For:** an algebraic input whose **syntax hint is shown as the value** (STACK's syntax hint
attribute "value", not "placeholder") and is the start of a calculation the student completes:

```
s = 3*4 - 2 =
w = matrix([4],[2]) - matrix([2],[1]) =
```

Allowed: a chain of plain equalities whose last member is empty. Not allowed (the mode is not
offered, or not applied when the hint changed): no `=` at the end, an empty member before the last,
`==`, `<=`, `>=`, `:=`, `#`, `<`, `>` outside brackets, `and`/`or`/`not`, a string, brackets that do
not close or do not pair by type (`w = [1} =`, `w = (a] =`), more than one line (LF or CR). The same
rules in PHP (`stack_inputs::chain_first_member()`) and in the browser (`amd/src/chain_template.js`);
the cases both are tested with are in `tests/fixtures/input_modes_contracts.json`. Spellings of the
start are compared without spaces, except a space between two names or numbers: `w = a b =` (a
product) is not `w = ab =`.

**What the editor does:**

- The editor shows the start; nothing is written at load.
- The student writes the result after the last `=`. STACK gets **the first member and the
  result**: `s = 10`, `w = matrix([2],[1])`. The given middle members are the author's, not the
  student's, and are not sent. Your PRT grades `s = 10` as usual (AlgEquiv in the fixture: an
  equivalent term such as `s = 5*2` gets the marks, a wrong result does not).
- **The unchanged start is no answer:** submitted as it is, the input is sent empty. With STACK's
  input option `allowempty` STACK grades the empty answer with your PRT (`EMPTYANSWER`); without it
  the input is blank and STACK asks for an answer, as for any empty input.
- After Check or a reload the editor shows the whole calculation again - the author's start
  followed by the stored result. It is rebuilt from the template, never from steps the student did
  not write.
- **Everything else goes to STACK as typed** and is validated there: a changed or partly deleted
  start, a further `=` (`s = 3*4 - 2 = 10 =`), `==`, another relation, an unbalanced result or one
  whose brackets do not pair (`w=a-b=(1]`). Nothing a student wrote is dropped, and an unfinished
  edit is never turned into "no answer".
- **A result the editor cannot write yet is invalid, never empty** (re-audit 2026121506, F9-1): an
  empty matrix cell, an integral without its variable, a derivative without its operand. The editor
  names what is missing and sends the calculation as its LaTeX (`w=a-b=\int x`), which STACK refuses
  as invalid - so with `allowempty` your PRT never grades it as `EMPTYANSWER`, and no earlier result
  stays in the input. A reload shows it as it was typed; corrected, `first = result` is sent as
  usual. Only the unchanged start and an editor the student emptied are no answer.
  Without the mode, `x=2=3`, `x=1==2`, `x==` and `x= =3` are sent as typed in every case.

**A start with CAS text (#150):** a syntax hint may hold CAS text that STACK fills in for each
variant - `w = {#p2#} - {#p1#} =`, `D = determinant(matrix([{#u1[1][1]#}, w_1],[{#u1[2][1]#}, w_2])) =`,
`z = {@kz_s(kf*vv, ww)@} =`. The field shows STACK's rendering for the attempt
(`w = matrix([4],[2]) - matrix([2],[1]) =`), not the stored text. The mode can be chosen as for any
other start (the stored hint is checked); on the attempt page the template the editor compares with
is the hint STACK rendered for that slot of the page's own question usage
(`output\rendered_hints`, the usage `resolve_rendered_questions()` already finds for #126), and that
rendering has to be a start of a calculation itself. Everything above then holds as for a fixed
start. The mode is **not applied** where the rendering cannot be read: the question preview (no
attempt), a slot that shows another question than the one the mode was checked against, a hint that
still holds CAS text. The input then behaves as without the mode. A start without CAS text is
unchanged and needs no usage: the question usage is loaded only when a template holds CAS text.

**Off / no JavaScript:** the input holds the syntax hint as STACK rendered it. Submitted unchanged,
STACK refuses the open chain (`s = 3*4 - 2 =` is invalid) - the plain STACK input, unchanged (#100).

## Unfinished edits in every input (#137)

The rule of F8-1 and F9-1 holds without any mode as well (owner, 17 December 2026: "Ja, innerhalb von
1.4 fixen!"). Whatever the converter cannot write as CAS text yet - an empty matrix cell
(`matrix_cell_empty`), an integral without its variable (`integral_variable_missing`), a derivative
without its operand (`derivative_operand_missing`) and the other structures `tex2max` reports - goes to
STACK as the editor's LaTeX (`amd/src/held_latex.js`):

| Input | What the editor sends for `w=\int x` | Before (build 2026121701) |
|---|---|---|
| algebraic, single line | `w=\int x` (STACK: invalid) | empty - with `allowempty` STACK's `EMPTYANSWER` |
| algebraic with a relation system (rows) | `(x+y=3)nounand(x-y=\int x)` | the row left out: `(x+y=3)` |
| textarea | the line as LaTeX in the list | an empty line |
| equiv, sub-row of a step | `(2x=4)nounand(x-y=\int x)` | the sub-row left out |
| any of them, a vector or matrix just inserted (empty cells, #128) | `\begin{pmatrix}\\\\\end{pmatrix}` | empty |

STACK refuses a backslash in every answer, so the answer is invalid - required or optional: never
STACK's empty answer, never a shortened answer, never the earlier valid value, no PRT and no CAS
evaluation of it. The editor shows what is missing (as before); Check, a saved draft and a reload show
the edit as typed, rows and sub-rows included; once complete it is written as usual. An editor the
student emptied is still no answer (`allowempty`: `EMPTYANSWER`), an emptied row or sub-row is left out
as before; valid input, untouched syntax hints, the editor switched off (the native input then shows
the held value as it is) and the modes are unchanged. Undo/redo: MathQuill keeps no history; the
editor's only undo is the index rule's Ctrl+Z right after an index (#126), which changes the field
and is written like any edit. Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z on a held edit change nothing - checked
in the browser (#136 AK04, #137 AK02); there is no undo/redo beyond that to keep.

The value is reversible (re-audit 2026121800, R2): `held()` adds the thin space `\,` where the LaTeX
alone would not come back as typed - without a backslash of its own, ending in white space (STACK,
the rows of a state and the lines of a textarea are trimmed, and MathQuill's LaTeX space `\ ` would
lose its space), or ending in a thin space of its own - and `shown()` takes exactly that one away:
`shown(held(latex))` is the LaTeX. `y=\int x\ ` is sent as `y=\int x\ \,` and shown again as
`y=\int x\ `; `w=\int x` is sent as typed.

Not changed (outside #137): a row of the single-line relation system that is complete but no
relation (`y`) is written as before, `(x+y=3)nounand(y)`; it is read back as one row holding the
whole line (no data lost). The strict rule of the mode "systems" above is not applied there.

## Evidence

- `tests/jest/input_modes_135_136.test.js` - the rules, every counter-example of the re-audits, the
  lifecycle with the real modules (no write at load, submit, reload, Off, another usage), the
  structures the editor cannot write yet (F8-1, F9-1) and the shared cases of
  `tests/fixtures/input_modes_contracts.json` (F8-2, F9-2).
- `tests/unit/input_modes_135_136_test.php` - contracts, stored modes, the configuration page, the
  runtime map.
- `tests/unit/input_modes_135_136_cas_test.php` - STACK and Maxima with the fixtures
  `tests/fixtures/stack_systems_135.xml` and `tests/fixtures/stack_chain_136.xml`: validation and the
  fixtures' own PRTs, editor on and off; what the editor sends for a structure it cannot write yet is
  invalid for a required and an optional (`allowempty`) input, never `EMPTYANSWER`, never graded.
- #150: `tests/unit/input_modes_135_136_cas_test.php` (`test_chain_template_with_castext_150`,
  fixture `tests/fixtures/stack_chain_150.xml`: the field's value is STACK's rendering, the template
  is that rendering read from a saved usage; no usage, another slot, a usage whose slot shows another
  question: not applied; without CAS text no usage is read; graded as #136) and
  `tests/playwright/chain-150.spec.js` (quiz "SME Chain CAS Quiz": the rendered start in the field,
  untouched no answer, completed `s = 10` / `w = matrix([2],[1])` with full marks, the whole
  calculation after Check and after a reload; editor off: STACK refuses the chain).
- `tests/playwright/input-modes.spec.js` - real typing, Check, request, stored step, reload, grade,
  and the editor-off controls; the round trip of a row typed into `y` (Check, draft, reload,
  correction, #135 AK03) and the keyboard's undo/redo with a draft (#136 AK04).
- #137: `tests/jest/integrity_135_137.test.js` (every normal input, valid -> unfinished -> corrected /
  emptied, reload; the #135 AK03 round trip; `held_latex`), `tests/unit/input_modes_135_136_cas_test.php`
  (`test_held_latex_in_normal_paths_137`: textarea line and equiv sub-row invalid, the old shortened
  values valid), `tests/playwright/integrity-137.spec.js` (algebraic required and allowempty, plain
  textarea, equiv sub-rows: Check, request, STACK's refusal, stored step, draft, reload, undo/redo,
  correction, grade; the emptied optional input as `EMPTYANSWER`; an answer ending in a LaTeX space survives
  STACK's trim, R2). Re-audit 2026121800: the R1/R2 block of `integrity_135_137.test.js` (real keys,
  every normal input incl. units, reload after the trim) and the native state-row case of
  `input-modes.spec.js`.
