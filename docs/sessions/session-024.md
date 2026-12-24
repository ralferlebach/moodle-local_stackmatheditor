# Session 024 - build 2026122201: #131 Playwright 4.5, #132 AK06, #71

**Branch:** `development` (working tree on 51cc8d0, nothing committed or pushed)
**Date:** 2026-12-22
**Plugin version:** 2026122201 (release 1.4.0)
**Predecessor:** build 2026122200, committed by the owner as 51cc8d0 (same 619 blobs as the freeze,
again 0 of the 13 executable modes on GitHub). Dev CI 50975066153 18/18; Playwright 50975117666
7/10 jobs green: Moodle 4.5 Chromium part 1 with one flaky case (below), its union and "Playwright
complete" red; Moodle 5.3 Chromium parts 1 and 2 green (the qbank tasks of session 023 work).
**Order (owner, 22.12.2026):** the re-audit of build 2026122200 (update of the same day: #106 closed,
no device tests) and "Bitte CI fixen, Nacharbeiten." with the logs of run 50975117666.

## 1. Read before changing

- The failure: `joins-131.spec.js:350` "edited", first attempt, in `check()`:
  `expect(locator('.que .waiting, .que .loading')).toHaveCount(0)` after 30 s; the count went from
  15 down to 2, one by one. The retry passed (29 s), as did every other job's run of the case.
- STACK (`question/type/stack/amd/src/input.js`): every question keeps its own
  `validationsInProgress` and disables only its own `<prefix>-submit` button. The validation is
  the web service `qtype_stack_validate_input` through `lib/ajax/service.php`: `READ_ONLY_SESSION`
  takes effect only with `$CFG->enable_read_only_sessions`, STACK does not release the session, so
  the validations of one session are answered one after another, each with its CAS run. The CI's
  8 PHP workers do not change that.
- The case types into 16 inputs of two questions and then checks question 1, then question 2. The
  helper waited for both questions' validations. Locally the browser types slower than the CAS
  validates: at Check nothing was validating (diagnostic count 0), which is why it never showed.

## 2. Changes

- `tests/playwright/joins-131.spec.js` `check()`: waits for the validations of the question whose
  Check it presses (`.que` that has the button) and for the button to be enabled - the condition
  STACK itself applies -, with the same 30 s. No retry, no timeout raised, no assertion changed.
- `docs/TEST-ARCHITECTURE.md` (#132 AK06): the 2026122200 column is the CI run 50975066153 (PHP
  2947/3131, 1331/1627; JavaScript and fork as before); the local 2945/3129 kept with its time; the
  public Coveralls build 83865277 (headline 88.92 % = lines and branches, lines alone 91.85 %,
  flags 94.12 % and 87.56 %); the earlier 91.6 % marked as the line rate alone.
- `version.php` 2026122201, `SECURITY.md`, `docs/CHANGES.md`, this file. The 13 executable modes in
  the freeze.

## 3. Checks

- Reproduction (diagnostic copies, not delivered, generator `mk-serial-diag.py` in the evidence):
  the spec with a route that answers `qtype_stack_validate_input` one at a time, 2.5 s each - the
  CI's pace. Old helper, Moodle 4.5: at Check 14 validations running, 6 of them in question 1;
  "Expected: 0, Received: 3", failed. New helper: 2/2 passed on 4.5, 2/2 on 5.3 (13 running, 5 in
  question 1).
- `joins-131.spec.js` regular: Moodle 4.5 with an emptied CAS cache 4/4, Moodle 5.3 4/4.
- Gate, PHPUnit, Jest and the remaining checks: see the completion matrix of the build.

## 4. Open

- Owner: the commit with the 13 modes, then the Dev workflow, Playwright all/all once and the main
  premerge matrix on development, no parallel full runs.
- The same page-wide wait is in `chain-150`, `input-modes`, `input-modes-148`, `lgs`, `structures`
  and `integrity-137`; none of them has failed (fewer inputs typed per page). Left as they are.
