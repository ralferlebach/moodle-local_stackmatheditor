# Session 035 - build 2026122800: the re-audit of 28.12.2026 with #178 and #179

**Branch:** `development` (working tree on a323719, nothing committed or pushed)
**Date:** 2026-12-28
**Plugin version:** 2026122800 (release 1.4.0)
**Predecessor:** the delivery 2026122700 (session 034), committed by the owner as 83adf3a and a323719.
**Order:** everything the re-audit of build 2026122700 left open, in one delivery, with the coverage data as a
package of its own. PR #180 of the owner (a first `codeql.yml`) came in while the work was running.

## 1. Conversion: what binds what

Found while the converters were tested with a small evaluator of Maxima terms (`conversion_178.test.js`)
instead of texts only. MathQuill writes the power of a fraction as `\frac{2}{x}^{3}`; both converters treated
the fraction as two brackets with a slash, so the power bound the denominator alone.

- `tex2max`: a quotient gets brackets of its own when a power or factorial follows it, or when a division
  sign or a power stands in front of it; a root with an index when a power or factorial follows. `÷` becomes `/`
  before the fractions are read, so the mixed number after it is recognised.
- `max2tex`: a fraction is drawn only where the two brackets are the whole operands. A power after the second
  bracket belongs to the denominator. `sin(x)/(2)` stays a line; it became LaTeX MathQuill could not read.
- `asciimath_codec`: the power of a fraction in brackets.
- Stored answers are not touched. An answer that was stored wrongly is now shown as STACK reads it; when the
  student edits the field, what is sent is what is shown.
- Every existing contract passed unchanged: none had a power behind a fraction. Five new ones carry the value STACK
  and Maxima compute (`tests/fixtures/math_contracts.json`, `cas_contract_test`).

## 2. Relation systems in a one-line input

`input_fields.js` gave the toolbar a stand-in object with `focus()` and `latex()` for the rows of a system. The
buttons call `write()` and `cmd()`. The toolbar now asks for the row the cursor was in last. Jest
(`editor_interaction_178.test.js`) and the browser (`joins-131.spec.js`).

## 3. Issues

- **#168:** `get_config` answers a student from `attempt_view` alone; people who prepare or grade keep every
  version of the quiz's questions.
- **#171:** `seed_before.php` stores all settings and the name of the norm function, `verify_after.php` expects
  stored settings unchanged and new ones as on a new site. Three upgrade cells in the main pipeline: PostgreSQL
  from the published release, MariaDB with a name of the site's own, PostgreSQL from the tagged 1.4.0.
- **#178:** `docs/TEST-ARCHITECTURE.md`, "Functional domains". New tests: PHP `boundaries_178`, `nothing_there_178`,
  `older_table_178`, `unreadable_data_178`; Jest `conversion_178`, `editor_interaction_178`, `freetext_178`,
  `mathquill_fork_178`, `small_modules_178`, `toolbar_178`, `coverage_domains_178`. Removed: PHP code for Moodle before 4.0,
  conditions that could not differ, two converter functions nobody called, fallbacks for browsers without
  `WeakMap`. In `db/upgrade.php` Moodle finds an index by its columns, not by its kind, so the old and the
  unique index were always the same to it; the step now drops whatever is there and makes the unique one.
- **#179:** `codeql.yml` with the names of the owner's PR #180, plus the reading of the findings. Both files have the
  same path; the one of this build contains the other. `check_workflows.py` allows `security-events: write` for
  this one job; four cases in `workflow_checks_test.sh`. The five required names are pinned by rule R7.
- CodeQL on the plugin found four places worth changing (`docs/SAST.md`) and one false positive.

- **#170, one more place:** `capture-flush.spec.js` failed once in the local runs (Chromium, Moodle 4.5) with the
  cause the GeoGebra case had: STACK's validation answer came in between the press and the release of the mouse
  button (recording: press 06.34, answer 06.39, release 06.41), so there was no click. It waits with `checkReady()`
  now, as do `joins-131`, `safe-mount-154` and one case of `freetext_tiny`, which had a weaker wait or none.
- `checkReady()` itself had a gap, found when `safe-mount-154` used it: it asked for "loading" and "waiting" one
  after the other, and an input that changed from one to the other in between passed. The answer was stored without its
  validation, and STACK did not grade it. The conditions are read in one moment now. The button of the quiz
  navigation belongs to no question; the first version did not allow for that, and `interop` found it.
- **Third cause of a lost click:** `visible-value` failed on Moodle 5.3 in Firefox although the validation had
  arrived. The answer first stands there as TeX source; MathJax typeset it between the press and the release, the box
  grew and the button moved out of view (recording: release and typesetting within 0.1 s). `checkReady()` also waits
  until no TeX source is left in the feedback. The files with a wait of their own use it as well now: `chain-150`,
  `input-modes`, `input-modes-148`, `integrity-137`, `lgs`, `structures`, `subscripts`, `visible-value`.

## 4. Mistakes on the way

- The upgrade test of build 2026122700 had not been run after the default of the norm function had changed; the
  CI found it. It is now part of the local checks before a delivery.
- The first version of the PHP branch rule left out the exit of every loop's start. Seven of them had been taken
  by a run: loops over recordsets, a node list and the navigation. For an iterator the exit is a real
  decision. The rule and its tests were corrected before any figure was published.

## 5. Open

The runs on GitHub on the commit of this build (CI, CodeQL, Playwright, NVDA, k6, JMeter); the first CodeQL
result as the baseline of `main`; #163, #172 and #177 with the real release.
