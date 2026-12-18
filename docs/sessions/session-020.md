# Session 020 - build 2026121800: #137, #135 AK03, #136 AK04, #132 line metric

**Branch:** `development` (working tree on 9647e08, nothing committed or pushed)
**Date:** 2026-12-17/18
**Plugin version:** 2026121800 (release 1.4.0)
**Predecessor:** build 2026121701 (committed by the owner as 9647e08, GitHub tree 521715d6, the 13
executable modes missing on GitHub)
**Order:** `SME_1.4_ReAudit_2026121700_Abschlussauftrag_2026-12-17.md` and
`SME_1.4_ReAudit_2026121701_Abschlussauftrag_2026-12-17.md` (NO-GO, N=8: #71, #96, #103, #106,
#132, #135, #136, #137); the owner: "Jetzt Nacharbeit erledigen", back to the four packages.

## 1. Read before changing (scope per issue)

The original issues #137, #135, #136, #132 and #103 were read on GitHub (public API) before any
change. Scope taken:

- #137 (owner, 17.12.: "Ja, innerhalb von 1.4 fixen!"): AK01-04, D01-03 - the normal algebraic,
  textarea and equiv paths incl. sub-rows; units only if affected (they share the single-line sync,
  so they are covered by it; no units-specific change).
- #135 AK03 (Copy, Check, Reload, Draft, Undo/Redo, Delete, unfinished editing without collapse)
  and D01-D03; AK04 stays as accepted (external conjunctions are not systems).
- #136 AK04 (Draft, Undo/Redo) and D03.
- #132 AK04/06, D01-D04: the line metric of the re-audit (Istanbul-like lines), inventory
  validation, a scope that cannot shrink silently; no own fork minimum.
- #103: the NVDA run 50162416951 on 9647e08 was green (6 passed, AK13 on the first try) - read
  from the public job log; nothing changed for it.
- #71/#96/#106: owner.

Not done (scope): the single-line relation system keeps writing a complete row that is no relation
(`(x+y=3)nounand(y)`), read back as one row; the strict rule of the mode "systems" is not applied
there (#137 is about content the converter cannot write).

## 2. Changes

- `amd/src/held_latex.js` (new): the value of an edit the editor cannot write as CAS text, its
  display, and the masked scan of held LaTeX.
- `input_fields.js`: `syncToInput` holds on every converter problem (with and without a template),
  `latexFieldToMaxima` (relation system rows) too; held values are shown as typed on load, in the
  rows of the relation system as well; `splitTopLevelAnd`, `hasTopLevelRelation`,
  `unwrapOuterParens` read masked text.
- `textarea_fields.js`: every textarea type holds (not only "systems"); in "systems" a multi-row
  state holds every edited row that is no row of a state (`holdNonRows`); a held row is a row
  whatever it holds; equiv steps split on masked text; held rows shown as typed.
- `chain_template.js` uses `held_latex`.
- Language: `system_row_not_equation` (en, de).
- #132: `mathquill_fork_coverage.js` (lines, inventory validation, `--scope`, pinned
  `mathquill_fork_scope.json`), 16 new gate tests.
- Tests: `integrity_135_137.test.js` (41), two replaced characterisation cases in
  `input_modes_135_136.test.js`, `test_held_latex_in_normal_paths_137` (CAS),
  `integrity-137.spec.js` (3 native flows), two new flows in `input-modes.spec.js`; seed: quiz
  "SME Integrity Quiz" (`SME_INTEGRITY_CMID`), user `sme_integrity_student`, fixture
  `stack_textarea_137.xml`.

## 3. Found on the way

- The single-line characterisation test of 2026121700 asserted before the editor wrote anything
  (debounced edit): it passed for the wrong reason; replaced.
- The single-line editor always passes `chainValue` as `finish`; the hold had to sit in
  `syncToInput` itself.
- An interactive quiz keeps the grade of a correct try: the native #137 flow starts with a valid but
  wrong answer.

## 4. Results

See `SME_1.4_Abschlussmatrix-2026121800` in the comments package.
