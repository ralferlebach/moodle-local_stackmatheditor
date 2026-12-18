# Session 013 - builds 2026121500 and 2026121501: re-audit follow-up of 15.12. (#127, #126 and the open issues)

**Branch:** `development` (working tree on 24994ab, nothing committed or pushed)
**Date:** 2026-12-15
**Plugin version:** 2026121501 (release 1.4.0); 2026121500 was delivered earlier the same day
**Predecessor:** build 2026121400 (commit 24994ab; the twelve executable file modes of the
freeze were lost in that commit and are restored here)
**Orders:** `SME_1.4_ReAudit_Nacharbeitsauftrag_2026121400_2026-12-15.md` and the attached
`plugin_patch_textarea_system_reload.patch` ("a starting point, not to be applied blindly")

## 1. Orders

1. #127 and #126 together; then #103, #104, #107, #108; then #102 and #106 in real
   environments; then #96 and #99; then #124 D02; #71 last. Target 12 issues, minimum 10.
2. No isolated mini or CI rounds; no redelivery of evidence the owner ordered off.
3. Full local gate (B1 explicitly BLOCKED), freeze with SHA, tree and the 12 executable modes,
   comment, evidence and trace archives named by the build, completion matrix with the open
   criteria first.

## 2. What changed, by issue

* **#127** `amd/src/textarea_fields.js`: a textarea writes one line per row and never joins rows
  (`serialise()`), a stored `(e1) nounand (e2)` line is drawn as one row `(e1) ∧ (e2)`
  (`displayForm()`, MathQuill cannot draw `cases`) and written back verbatim while untouched
  (`loadedLatex`/`loadedMaxima`); equivalence steps join a system without spaces; the row "+" of a
  textarea opens the next line ("Add line below"); the editor explains list vs. steps
  (`explainLines()`). The proposed patch was not applied for textarea: it would have kept the
  one-element line. Cause of the "forbidden spaces" message (AK04): STACK refuses
  `(e1) nounand (e2)` as "Illegal spaces" when a later part has an implied product, in insert-stars
  modes 0 - 2, exactly as it refuses that text typed natively (probe `N/127/join_probe_m45.json`,
  real LGS question `lgs_textarea_127_cas_test.php`).
* **#126** `amd/src/subscripts.js`: mode 6 safe, mode 7 single-character; letters, `_`, `\`,
  `.`, `'` after a fresh index put the digits back; the input-method commit path (once per
  commit, never for paste); the rule bound to the attempt the page was rendered for
  (`initialFields`, `subscriptsUsage`), unknown inputs get no automatic index and a hint;
  escaped strings. `classes/output/editor_injector.php` resolves the rendered usage for quiz and
  adaptive quiz; `classes/stack_inputs.php` safe set `[0,1,3,4,6]`.
* **#108** `amd/src/tiny_commands.js`: the caret goes behind a new formula object (found by the
  new extractor suite: TinyMCE left the object selected, typing was lost, the next button edited
  the old object).
* **#107/#108** new suite `freetext_extractors.spec.js` with fixture
  `stack_freetext_extract.xml` (four STACK extractors, interactive behaviour, Try again, Redo,
  forced detach, Markdown round trip, XSS marker, input-method simulation).
* **#103** `interop.spec.js`: frame lifecycle (frames removed after a drag) and keyboard plus
  touch (simulation) on JSXGraph boards; findings on STACK's defaults documented in
  `docs/INTEROP.md`.
* **#102** `plugins/geogebra-activity.spec.js`: a second mod_geogebra activity with an external
  material id; the requests to geogebra.org are recorded and required.
* **#96** `behat_semantic_96.test.js`: every reference of the migration table (PHPUnit method,
  Behat scenario, Playwright file and title, Jest file, contract id) must exist.
* **#106** `docs/MANUAL-ACCEPTANCE.md`: device rows for the input-method and soft-keyboard paths.
* Version 2026121500, `docs/CHANGES.md`, `SECURITY.md`, README, `docs/INTEROP.md`,
  `docs/FREETEXT-FORMULAS.md`, Playwright `manifest.json`.

## 3. Findings outside the plugin (owner decisions)

* F-127-A: one-line algebraic systems and `nounor` solution sets are still joined with spaces;
  STACK refuses them like native text when a later part has an implied product. Not changed in
  this round (the order kept algebraic unchanged).
* F-107-X: STACK's `[[ascii]]` frame renders raw HTML of the student's Markdown (sandboxed,
  opaque origin, no access to the page).
* F-103-K: JSXGraph as STACK ships it gives points `tabindex -1`; keyboard users reach a point
  only with the author's `tabindex: 0`.
* F-103-L: STACK-JS posts changes to removed frames ("reading 'postMessage'" of null).
* F-96-92: the removed derivative scenario wrote `d/dx x^2` without brackets, which the
  derivative contract refuses on purpose: restore or keep is the owner's call.
* F-107-Q (test observation): right after "Redo", simulated commits sent back to back within a
  millisecond lost characters in MathQuill (3 of 4 runs); at a person's pace (40 ms) 4 of 4
  stable. The simulation keeps that pace.

## 4. Runs of this round

* Jest 53 suites / 4361 tests; PHPUnit 4.5 and 5.3 300 tests each (one intended skip: adaptive
  quiz without the module); LGS CAS test 2/2 on both.
* Playwright 4.5 default profile 191 tests: 187 passed, 2 accepted skips (dark mode needs
  Moodle 5.3), the extractor test that failed on the commit pace passed with the paced
  simulation (3/3) - the run log keeps the failure.
* 5.3: interop, extractors, subscripts, LGS 30/30 (after the 2-hour stop of the local web
  server, the interrupted part again), the four freetext suites 20 passed (the extractor test
  failed there once on the commit pace, fixed, 4/4 repeated since), plugins
  4/4; 4.5 plugins 4/4; legacy STACK 4.12 10/10.

## 4a. Build 2026121501 (the full order text again, 10:27)

The order was handed over again in full; compared point by point with build 2026121500, these
parts were still missing and were done: the browser-bound scenarios of the removed Behat features
run from the frozen feature files with their own values (`behat_frozen_96.spec.js`, all 18
browser-only instances and all 14 of configure_toolbar, `frozen-config.php`); the text editor's
Markdown round trip with italics, a line break, a list and characters Markdown would read; a
formula region holding HTML with a script marker; a control with the editor off for the site; the
JSXGraph page on a 390 px touch screen (layout, accessible names, axe); the gradebook in the
mod_geogebra runs (finding F-102-G: mod_geogebra writes 0.75 into a grade item with maximum 100);
the device checklist with the raw value sent, validation and the reloaded state; the current
coverage measured locally (78.08 %, 2073/2655 lines, floor 40 %); the positive and negative
regression of the workflow's new seed keys. A Windows job with real OS key events would be the
authorised CI route for the AltGr row; it is new workflow work and waits for the owner's approval.

## 5. Not done here

Firefox could not run in this container (Playwright's Firefox build is not installed and is not
to be installed); real devices (Windows AltGr, Android, IME) need a person
(`docs/MANUAL-ACCEPTANCE.md`); the regular Dev-/Main-CI of the candidate runs after the owner
applies the archive.
