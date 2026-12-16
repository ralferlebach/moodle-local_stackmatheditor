# Input modes: equation systems in lines and the start of a calculation (#135, #136)

Two kinds of STACK questions need the editor to treat an input differently from its type's normal
behaviour. The editor never guesses this from what a student types: **the author chooses it per
input** on the plugin's configuration page of the question (section "STACK input settings",
"How the editor treats this input"). Without a choice the input behaves as before. Without
JavaScript, or with the editor switched off by the student, every input is STACK's own field and
STACK validates what is in it.

The page offers a mode only where the question allows it (`stack_inputs::get_input_contracts()`),
and the page runtime gets it only where the question version shown in the attempt still allows it
(`editor_injector::build_slot_input_modes()`). A stored mode of an input the question no longer has
is dropped with the next save of the question's configuration. The quiz level has no input modes.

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

**What stays one row as written:** every other line, among them `x>0 and x<3` and `(x>0) and (x<3)`
(not equations), `x= and y=2` and `(x=) and (y=2)` (incomplete, with `and`), `(x==1) and (y=2)`,
`x=1 or y=2`, `(x=1) and y=2` (a part without its own brackets), `(x=1) and (y=2) or (z=3)`, an `and`
inside brackets or a string. A state joined with `nounand` alone (the editor's or the author's
spelling) may hold any relation, since `nounand` says system explicitly.

**Not for:** equiv inputs (they have their own systems per step), algebraic inputs.

## Start of a calculation (`chain`, algebraic inputs, #136)

**For:** an algebraic input whose **syntax hint is shown as the value** (STACK's syntax hint
attribute "value", not "placeholder") and is the start of a calculation the student completes:

```
s = 3*4 - 2 =
w = matrix([4],[2]) - matrix([2],[1]) =
```

Allowed: a chain of plain equalities whose last member is empty. Not allowed (the mode is not
offered, or not applied when the hint changed): no `=` at the end, an empty member before the last,
`==`, `<=`, `>=`, `:=`, `#`, `<`, `>` outside brackets, `and`/`or`/`not`, a string, unbalanced
brackets, more than one line. The same rules in PHP (`stack_inputs::chain_first_member()`) and in
the browser (`amd/src/chain_template.js`).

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
  start, a further `=` (`s = 3*4 - 2 = 10 =`), `==`, another relation, an unbalanced result.
  Nothing a student wrote is dropped, and an unfinished edit is never turned into "no answer".
  Without the mode, `x=2=3`, `x=1==2`, `x==` and `x= =3` are sent as typed in every case.

**Off / no JavaScript:** the input holds the syntax hint as STACK rendered it. Submitted unchanged,
STACK refuses the open chain (`s = 3*4 - 2 =` is invalid) - the plain STACK input, unchanged (#100).

## Evidence

- `tests/jest/input_modes_135_136.test.js` - the rules, every counter-example of the re-audit, the
  lifecycle with the real modules (no write at load, submit, reload, Off, another usage).
- `tests/unit/input_modes_135_136_test.php` - contracts, stored modes, the configuration page, the
  runtime map.
- `tests/unit/input_modes_135_136_cas_test.php` - STACK and Maxima with the fixtures
  `tests/fixtures/stack_systems_135.xml` and `tests/fixtures/stack_chain_136.xml`: validation and the
  fixtures' own PRTs, editor on and off.
- `tests/playwright/input-modes.spec.js` - real typing, Check, request, stored step, reload, grade,
  and the editor-off controls.
