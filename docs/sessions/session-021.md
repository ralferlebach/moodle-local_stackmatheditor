# Session 021 - build 2026121801: re-audit R1/R2, CLI and configure entry tests, Dependabot updates

**Branch:** `development` (working tree on c76f9ab, nothing committed or pushed)
**Date:** 2026-12-18
**Plugin version:** 2026121801 (release 1.4.0)
**Predecessor:** build 2026121800 (committed by the owner as c76f9ab, GitHub tree d26e70f5, the 13
executable modes still missing on GitHub; merged to `main` as #138 "version 1.4.0-RC1")
**Order:** `SME_1.4_ReAudit_2026121800_Abschlussauftrag_2026-12-18.md` (NO-GO, N=7: #71, #96, #106,
#132, #135, #136, #137); the owner: "Bitte repo von git neu einlesen, dependabot hat etliche
dependencies geupdatet!", and the OpenSSF Baseline badge in the README before the Best Practices
badge.

## 1. Read before changing

- The repository was fetched again: `development` = c76f9ab (content identical to the freeze of
  2026121800, only the 13 modes differ), eight open Dependabot pull requests #139-#146 on
  `development`, their CI read from the public check runs and job logs.
- The re-audit's open points: R1 and R2 (#135 D01, #137 AK02/D01), #136 AK04 (owner N/A pending),
  #132 (CLI and configure entry points in scope with real tests, local = CI consistency of the raw
  figures, Coveralls), #96/#71/#106 owner.
- `coverage-js-dev` of c76f9ab (uploaded by the owner) compared with the local data of 2026121800.

## 2. Changes

- R1: `textarea_fields.js` `systemParts()` reads the joins from the top level of the line only.
- R2: `held_latex.js` `held()` adds the mark also for LaTeX ending in white space or in a thin
  space of its own; `shown(held(x)) === x`.
- #132: `cli/diagnose_legacy_config.php` and `cli/repair_config.php` load `config.php` with
  `require_once` and have no trailing `exit(0)` (help is the `else` branch); new
  `tests/unit/cli_entries_test.php` (in-process), `tests/security/cli_entries_smoke.sh` (processes on
  a development site, run by the existing CI step "CLI scripts on a clean installation");
  `configure_controller_test.php` requests `configure.php` itself (5 cases).
- Dependencies: Jest 30 + jsdom 30 (two suites adjusted to jsdom 26's browser-like events),
  Semgrep 1.189.0, the actions group (#145). Not taken: #140 (Babel 8 needs `@babel/core` 8),
  #142/#144 (guidepup 0.41 needs Node 24; NVDA only with a planned run), #143 (axe-core 4.14, below).
- README: OpenSSF Baseline badge (served by bestpractices.dev, shows the entry's real state).
- Tests: the R1/R2 block of `integrity_135_137.test.js` (25 cases, real MathQuill keys), one native
  case each in `input-modes.spec.js` and `integrity-137.spec.js`; manifest written again.

- Owner, during the round: #131 reported as not working (textarea, syntax hint with nounand, one
  row). Cause: the input had no mode (#135 AK04). End-to-end matrix `joins-131.spec.js` (new quiz
  "SME Joins Quiz", user `sme_joins_student`, `SME_JOINS_CMID`); found and repaired: products of a
  hint lost their star after an edit where insertstars inserts none (`slotInsertStars`,
  `keepNumberStar`). The owner asked for quiz/site defaults of the modes (#148, planned for 1.4) and reported the link "Edit STACK input settings" (#149, fixed:
  `stack_inputs::local_return_url()`).
- `@axe-core/playwright` 4.14.1 not taken: it enables WCAG 2.5.3 (label-content-name-mismatch) and
  flags the toolbar buttons - owner decision, separate issue.

## 3. Found on the way

- MathQuill writes a typed `\,` as `,` and a typed `\` + space as `\ ` (LaTeX space); the trailing
  LaTeX space is what STACK's trim cut (R2). The collision of the thin-space mark is not reachable by
  typing, but `held()` now avoids it anyway.
- jsdom 26 raises `select` after `setSelectionRange()` as a task, and `form.submit()` raises no
  submit event - both like a browser; jsdom 20 did both synchronously.
- PHPUnit counts only its own process (`tools/coverage_collect.php`); the CLI scripts become
  measurable by running them in that process, which needs `require_once` and no `exit(0)`.
- CI and local figures of 2026121800 agree file by file: JS (38 files, `coverage-summary.json`),
  the fork's counters (`mathquill-fork-raw.json`; only the Istanbul hash differs, it contains the
  path), PHP (all 30 rows of the CI job log's table); Coveralls build 83787134: 8842/9690 lines =
  6142/6783 (Jest) + 2700/2907 (PHP).

## 4. Results

See `SME_1.4_Abschlussmatrix-2026121801` in the comments package.
