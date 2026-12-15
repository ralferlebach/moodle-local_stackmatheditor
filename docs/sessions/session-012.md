# Session 012 - build 2026121400: completion round of 14.12. and #126

**Branch:** `development` (working tree on a8bbdf3, nothing committed or pushed)
**Date:** 2026-12-14
**Plugin version:** 2026121400 (release 1.4.0)
**Predecessor:** build 2026121000 and its three CI passes (10/11 December 2026)
**Orders:** `SME_1.4_CI_ReAudit_a8bbdf3_2026-12-11.md` (consolidated completion round for twelve
open issues) and issue #126 (indices and `consolidatesubscripts`, released by the owner on
14 December 2026)

## 1. Orders

1. Completion round for #71, #96, #99, #102, #103, #104, #106, #107, #108, #121, #124, #125:
   every remaining original criterion, target 12, minimum 10; no work on #117 - #120; complete
   applicable local gate; freeze with file modes; comment, evidence and trace archives; a
   completion matrix per issue. No live test. Redundant one-off evidence is not delivered again.
2. #126: a toolbar group `variable_decorations` (off by default, one index button) and STACK's
   `consolidatesubscripts` read per input of the question version on the page; with it, typed
   digits after a variable become its index and stored `x1`/`x_1` are drawn as indices without
   being rewritten; without it, `x1` and `x_1` stay different. STACK stays authoritative.
3. Back to the naming and delivery convention: version bump, repository archive, comment,
   evidence and trace archives named by the build.

## 2. What changed, by issue

* **#126** `classes/stack_inputs.php` (option per input through STACK's input factory, one query
  per page, label), `classes/output/editor_injector.php` (`slotSubscripts`),
  `classes/form/configure_form.php` (read-only line per input), `classes/definitions.php` (group
  and button), `amd/src/subscripts.js` (new: rule, display expansion, typing behaviour),
  `max2tex.js`, `input_fields.js`, `textarea_fields.js`, `mathquill_init.js`; strings en/de;
  tests Jest/PHPUnit (incl. real STACK + Maxima)/Playwright; README.
* **#102 AK10** `config_manager::resolve_qbeids()`, `dependency_resolver::prefetch_question_variables()`;
  `quiz_helper` caches as Moodle request caches; `tests/unit/query_count_102_test.php`.
* **#96** `.github/required-runs.sh` names every Playwright cell and the NVDA job (the old names
  no longer matched); `tests/security/required_runs_test.sh`; `tests/jest/behat_semantic_96.test.js`
  with the frozen removed features; `multiline.spec.js` checks the textarea after every step;
  `docs/TEST-MIGRATION.md` (semantic re-execution, row 92).
* **#103** `tests/fixtures/interop/stack_jsxgraph_starts_moved.xml` (slot 3 of the list quiz),
  two Playwright cases (starts_moved/define_group/untouched point; blocked JSXGraph), the mixed
  list case waits for two boards; `docs/INTEROP.md` (1.4 vs 2.x, limits).
* **#121** `.github/sast/analysis-record.sh`, PHPStan `--debug`, Psalm extraFiles for STACK's
  input classes.
* **#124** Scorecard candidate script and triage, cache keys, trust boundaries, inventory count.
* **#125** `tests/jest/docs_package_smoke_125.test.js`, `docs/OPENSSF-OWNER-ANSWERS.md` with
  `tools/openssf_owner_answers.py`, refreshed passing evidence, Baseline re-read; `.gitattributes`
  ships `docs/INTEROP.md` and `docs/UNICODE.md`.

## 3. Verification

Local gate on Moodle 4.5 (all 18 steps; phpmd/phpcpd advisory as in CI), Jest, PHPUnit on 4.5
and 5.3, Playwright on 4.5, 5.3 and the legacy STACK 4.12 site; the upgrade from 1.3.0 with the
concurrency test on 4.5 and 5.3. The numbers are in the delivery's `FREEZE-2026121400.md` and the
completion matrix. B1 (local Composer SAST) stays blocked by the local proxy; CI covers it.

## 4. Open

Real Windows-DE/Android devices (#106), `mod_geogebra` with an external material id (#102),
board keyboard/touch in STACK's frames (#103 AK13), parts of #107 AK5/6 and #108 AK3/5/6, and
everything that needs the candidate's own CI run (SAST record, main CI after the merge, JMeter
dispatch, a complete NVDA run).
