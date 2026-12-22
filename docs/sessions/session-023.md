# Session 023 - build 2026122200: #148 input mode defaults, #131 matrix, #149 entries, #132, #147

**Branch:** `development` (working tree on 24a1bfc, nothing committed or pushed)
**Date:** 2026-12-21 - 2026-12-22
**Plugin version:** 2026122200 (release 1.4.0)
**Predecessor:** build 2026122100, committed by the owner as 24a1bfc (again 0 of the 13 executable
modes on GitHub). Dev CI 50870820093 18/18, NVDA 50871060579 6/6, Playwright 50871248737: 5.3
Chromium part 1 with 2 failures (below), every other job green.
**Order (owner, 21.12.2026):** the re-audit of build 2026122100 as one consolidated completion order
(#148, #131, #149, #132, #147, #71, #96, #106); later "Bitte Playwright-Test mitfixen!" with the
failure report of Playwright 5.3 part 1.

## 1. Read before changing

- The re-audit's rest per issue: #148 not begun (the quiz level had no input modes); #131 stays open
  with #148 (the owner's matrix through inheritance, explicit "normal" stays one row); #149 AK02 the
  real entries (attempt, preview); #132 AK04/AK06/D02-D04 (tiny modules at 0 %, fork branches, the
  documentation's figures); #147 the advisory inventory and the transitive modules the harness uses.
- The configuration is layered JSON (`config_manager::get_configs()`: global question default, quiz
  default `questionbankentryid = 0`, question); the free-text editor is the model for a setting with
  a site value, "inherit" and own values.
- Playwright 5.3 part 1: `configure-access.spec.js` "Edit STACK input settings" and the save case
  could not open Moodle's question editor - the page showed "The adhoc tasks
  \mod_qbank\task\transfer_question_categories and \mod_qbank\task\transfer_questions are not yet
  complete ... Questions can't be managed or shared until these tasks are complete." Locally the
  tasks had been run by hand on m53 (session 022), which is why it was green there.

## 2. Changes

- #148: `definitions` (INPUT_MODE_NORMAL, origins, `input_modes()`, `clean_input_mode_defaults()`,
  `get_instance_input_mode_defaults()`, `resolve_input_mode()`, `input_mode_defaults_on()`;
  `clean_input_modes()` keeps "normal"); `editor_injector::build_slot_input_modes()` resolves per
  input over the three levels (fallback for the adaptive quiz); `configure_controller` and
  `configure_form` (quiz section, per input "inherit (...)", "normal", the line "Applies: ...");
  `settings.php` (two selects), `db/upgrade.php` (2026122200), `data_maintenance::
  input_mode_diagnosis()`, strings en/de (privacy metadata extended), README, `docs/INPUT-MODES.md`
  (shipped now: the admin help names it).
- #131/#148 browser: `joins-131.spec.js` as a suite for two quizzes; seed quizzes "SME Inherit Quiz"
  (quiz default "systems", t8 "normal") and "SME Site Default Quiz" (nothing configured);
  `input-modes-148.spec.js`; `inputmode-default.php` (switch with marker, restored by the global
  setup, in the CLI inventory).
- #149: two round trips in `configure-access.spec.js` (teacher preview attempt, quiz edit page).
- Playwright 5.3: `seed.php` runs the qbank transfer tasks through `admin/cli/adhoc_task.php` (path
  resolved for 5.x's `public/`), fails with `--strict` if one is left. Checked on m53 with the task
  queued again: run by the seed, 0 left, the affected specs green.
- #132: `tiny_configuration_plugin_132.test.js`, `mathquill_fork_input_132.test.js`; TEST-ARCHITECTURE.
- #147: DEPENDENCY-AUDIT (one inventory), SUPPLY-CHAIN (the NVDA run), `tests/jest/package.json`
  declares `babel-plugin-istanbul` 8.0.0 and `semver` 6.3.2 (GHSA-rfgr-cjwv-66j6 fixed in range).

## 3. Decisions to note

- "Inherit" stores nothing, "normal" is stored. A question's stored mode from before keeps its
  meaning; before #148 "normal" was "nothing stored", which is now "inherit" - identical as long as no
  default is on (the upgrade sets the site defaults to "normal").
- A stored own mode the contract no longer allows says nothing (inherits), as it applied nothing
  before.
- The quiz default reaches the slots through the existing quiz layer of `get_configs()`; the site
  default is a plugin setting (no query of its own). No new table.
- The two PHPUnit deprecations more on 5.3 are the docblock metadata of the new test class (PHPUnit
  11), as in the rest of the suite.

## 4. Open for the owner

- Commit with the 13 executable modes (`git update-index --chmod=+x`, FREEZE lists them).
- Dev CI, Playwright all/all and Main CI premerge on the new SHA (new seed keys SME_INHERIT_CMID,
  SME_INHERIT_QBE1, SME_SITEDEFAULT_CMID; the qbank tasks in the seed).
- #106 device smokes (docs/MANUAL-ACCEPTANCE.md §2a, rows a, d, h, k and g).
- Decisions: #136 AK04 (no general undo/redo: N/A, the #126 index undo stays); #147 the documented
  CI tooling residual risk (DEPENDENCY-AUDIT).
