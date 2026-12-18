# Session 014 - build 2026121502: closing order of 15.12. (#128, #129, #130, #126 AK10, F-107-Q, CI)

**Branch:** `development` (working tree on 24994ab, nothing committed or pushed)
**Date:** 2026-12-15
**Plugin version:** 2026121502 (release 1.4.0)
**Predecessor:** build 2026121501 (delivered the same day; candidate 7b1df00 at the owner)
**Order:** `SME_1.4_ReAudit_Abschlussauftrag_2026121501_2026-12-15.md` (13 issues, target 13/13),
with the Playwright Firefox log of the candidate and the Dev-CI logs (run 133878319012)

## 1. CI of the candidate

* Quality, "CLI scripts refuse web requests (#110)": `tests/playwright/frozen-config.php` starts
  on its own but was not in the inventory. Now in `docs/CLI-SCRIPTS.md` and the smoke test's list
  (Moodle's own guard: a fixed `require` of the site's config.php); the local gate runs the smoke
  test as step `cli-guard` (96 checks, 0 failed).
* Playwright Firefox: the JSXGraph frame-removal case met STACK-JS's postMessage error in
  Firefox's wording; the six later cases of the serial group did not run. The case accepts both
  wordings of that one error and nothing else.
* PHPUnit 5.0/MariaDB was cancelled by its 20-minute limit with all 300 tests passed: about 600
  CAS calls of the #126/#127 CAS tests load stackmaxima.mac each time (1.3 - 1.9 s). The PHPUnit
  job now uses STACK's own optimised setup (`linux-optimised`, the image STACK's install saves in
  the PHPUnit data root, copied out before the first reset, checked to answer). Local: the full
  run takes about one minute instead of 16 - 20.

## 2. What changed, by issue

* **#128** `structured_popup.js`: a dimension confirms itself (also the highlighted one), the
  orientation repaints the preview without inserting, Enter on a button is its click, a tap takes
  the tapped cell, a drag uses the pad's measured step and starts at its cell, a cancelled
  gesture restores the start, at least two components, one confirmation per chooser. The click
  that follows a release is swallowed once outside the closing popup (on touch it typed the
  toolbar symbol under the pad: "kappa1" - found by the new touch test).
* **#129** `toolbar.js`: `structureNode()` finds the structure of the cursor (innermost) or a
  whole selected one; `editStructure()` is a no-op for the same size, turns a vector by rewriting
  its cells (`transposeVector()`), resizes with the fork's `resizeMatrix()` otherwise, and does
  nothing when the target is gone or the field was replaced; an ambiguous selection gets a new
  structure after it; an over-limit structure a new one to its right with `structure_too_large`.
  The matrix grid highlights on hover only when the pointer really moves (it undid the starting
  size and keyboard choices when the grid opened under the pointer).
* **#130** `textarea_fields.js`: `copyOfField()`/`copyOfStep()` copy the live LaTeX (and the stored
  spelling of an untouched line); Enter, "Add line" and the row "+" use them for textarea and
  equiv.
* **#126 AK10** `classes/external/get_subscripts.php`, `db/services.php`, `subscripts.js`
  (`rebind()`), `mathquill_init.js` (`fetchSubscripts()`), `input_fields.js`, `textarea_fields.js`.
* **F-107-Q** `amd/src/text_commit.js` in all five places that create a formula field.

## 3. Results on the candidate

Local, on the frozen tree (raw logs in the evidence ZIP of this build):

* Gate (`gate.sh m45`, 19 steps incl. `cli-guard`): PASS; Jest 57 suites / 4430 tests;
  cli-guard 96 checks, 0 failed; phpcpd advisory as in CI.
* SAST harness on 4.5 and 5.3: 19 passed, 0 failed, 3 BLOCKED (B1: no Composer install of
  `.github/sast` here). The first run found 5 phpstan and 6 psalm type findings in the new
  `get_subscripts.php`; fixed, rerun green.
* PHPUnit 4.5 and 5.3: 305 tests, 1 skipped (`test_adaptive_quiz_without_the_module`, the module
  is installed), about 50 s each with STACK's optimised Maxima image.
* Playwright 4.5, full default profile: 240 passed, 0 failed, 2 skipped (dark mode, accepted);
  run summary: verdict passed. The first full run had one failure (GeoGebra case of
  `interop.spec.js`: the confirmation click in Moodle's "Submit all and finish" dialog was lost,
  no request, the dialog stayed open; 10 serial followers did not run). Fixed in the helper
  (wait for Moodle's pending JavaScript as Behat does), then the whole profile was run again.
* Playwright 5.3, the changed and affected specs (16 files): 143 passed. After the
  `get_subscripts` fix, `subscripts.spec.js` and `adaptivequiz.spec.js` again on 4.5 and 5.3:
  10/10 each.
* Not here: Firefox (no build locally; CI profile includes `structures.spec.js`), real devices
  (#106), live sites.

## 4. Owner decisions still open

F-96-92 (derivative without brackets: keep the bracket contract as a changed contract?),
F-127-A (unspaced SME joins of algebraic nounand/nounor structures?), #106 (Windows CI device
smoke?).
