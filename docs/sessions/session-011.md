# Session 011 - build 2026120700: re-audit 30.11. and MDL Shield follow-up 07.12.

**Branch:** `development` (working tree on 4a6b085, nothing committed or pushed)
**Date:** 2026-12-07
**Plugin version:** 2026120700 (release 1.4.0)
**Predecessor:** the review of build 2026110300 (`docs/REVIEW-1.4.0-FINAL.md`)
**Review of this build:** `docs/REVIEW-2026-12-07.md`

## 1. Orders

1. Re-audit follow-up of 30 November 2026: #106, R7, R5, #103, #104, #96/#99, #71, #107/#108.
   Maintainer decisions: #107/#108 belong to 1.4; foreign plugins are installed on the local test
   sites only (never changed); a Firefox CI job is added.
2. MDL Shield follow-up of 7 December 2026: #109 - #116 in 1.4. Each issue read first, a read and
   scope confirmation written before any change, AK/DoD mapping per issue. #112 AK03 not reworked.
   #117 - #120 (flick, controller, handwriting, OCR) not touched.

Delivery: plugin archive only, no push, no commit; issue texts as a separate file.

## 2. What changed, by issue

* **#106** MathQuill fork 0.10.1-sme.7 (`chToCmd` folds full-width forms; typed Unicode becomes
  the command the key or button would insert). Fork commit, bundle and patch recorded in
  `thirdparty/readme_moodle.txt` and `docs/mathquill/`. Editor side: `amd/src/unicode_map.js`.
  Contract and inventory: `docs/UNICODE.md`.
* **#109** `classes/output/configure_page.php`; `configure.php` and the form format names with
  their context; the navbar keeps the raw name because core formats it.
* **#110** early `PHP_SAPI` guard in nine scripts; `docs/CLI-SCRIPTS.md`;
  `tests/security/cli_guard_smoke.sh`; dev-CI step.
* **#111** `quiz_helper::get_cmid()` reads `$PAGE->cm` only; `question_belongs_to_cm()`;
  `editor_injector::context_cmid()`; preview page type `question-bank-previewquestion-preview`.
* **#112** `textarea_fields.js` skips and watches locked textareas; `input_fields.js` no longer
  rewrites the raw value on init.
* **#113** `definitions::get_structured_dimension_contract()`, `admin_setting_max_dimension`,
  limits from the server, no truncation, responsive grid.
* **#114** `data_maintenance::legacy_diagnosis()` and the CLI that prints it.
* **#115** text nodes and `aria-label` in `configure_links.js`.
* **#116** one Hub/Queue contract in `mathjax_shim.js`; idempotent MathQuill loader.
* **R5** `tests/playwright/plugins/` (real `mod_geogebra` activity, `SME_PLUGINS=1`).
* **#103** harness fix in `interop.spec.js` (`dragJsx` measures after the board exists).
* **CI** Playwright browser matrix input; main pipeline startable by `workflow_dispatch`.
* **#107/#108** concept only: `docs/FREETEXT-FORMULAS.md`.

## 3. Lessons for the next session

* Moodle's AMD build is reproducible only with the shrinkwrapped toolchain: `npm ci` from
  `npm-shrinkwrap.json` (terser 5.11.0). A newer terser produces different minified files.
* `format_string()` caches by text; tests need distinct strings per case. Multilang needs
  `filter_set_applies_to_strings()`.
* PHPUnit offsets sequences per table; to make a question id equal a course-module id, move the
  course module's id instead of looping inserts.
* Browser runs are load-sensitive: no `sync.sh`, PHPUnit or second browser suite while a full
  Playwright run is in progress. One student per spec that writes attempts.
* The MathQuill cursor blink makes the idle-performance test fail under load on any build; that
  is environmental, not a regression.

## 4. Open

See `docs/REVIEW-2026-12-07.md`, section "Not done, and why".
