# Session 017 - build 2026121505: coverage 85/80 (#132), NVDA by keyboard (#103), #96/#106/#71

**Branch:** `development` (working tree on e414891, nothing committed or pushed)
**Date:** 2026-12-16
**Plugin version:** 2026121505 (release 1.4.0)
**Predecessor:** build 2026121504 (committed by the owner as e414891; content identical to its
freeze, the 12 executable modes missing on GitHub again)
**Order:** `SME_1.4_ReAudit_2026121504_Abschlussauftrag_2026-12-16.md` (open: #96, #103, #106,
#132, #71; target 5/5) and the logs of NVDA run 49729286782

## 1. NVDA run 49729286782 (build 2026121504)

* Site job: both frame scripts through the tunnel `200 text/javascript` - F-103-LOOPBACK fixed.
* Windows job: five cases passed, the JSXGraph case failed twice at `expect(pointSaid).toMatch(/Punkt P/)`
  with `Received string: ""` - after the point had the focus (`atPoint.focused`) and its name
  (`aria-label="Punkt P"`).
* Cause: Guidepup 0.33.0 (`NVDAClient.enqueueAndTap`) collects NVDA's speech only while one of
  its own commands runs; the test moved the focus with `rendNode.focus()` by script, so whatever
  NVDA said was never logged. Chromium's accessibility tree has the point as
  `graphics-symbol "Punkt P"`, focusable and focused (checked locally over the DevTools protocol).
* Fix: the point is reached with Tab from the board's frame, the editor with Tab from the last
  toolbar button (as in the first case), the way back with Shift+Tab from the first stop after
  the frame - all through `nvda.press`, as a keyboard user does. The assertions are the same.

## 2. Coverage (#132)

* Scope (`tests/coverage.php`): every executable runtime file; declarations, strings, tests,
  tools and the vendored MathQuill build left out with their reason (docs/TEST-ARCHITECTURE.md).
* PHP measurement: Xdebug 3.5.3 with branch check through `tools/coverage_collect.php`
  (auto_prepend_file) and `tools/coverage_report.php`. PHPUnit's `--path-coverage` held 4 GB and had
  run 27 of 305 tests after 15 minutes; the collector's run takes 77-116 s. Xdebug records no
  branch hits for the top level of an included file (settings.php: all lines run, no arm), so a
  top level counts with its lines only.
* JavaScript measurement: Istanbul in the AMD loader; the ES-module sources through Babel's AMD
  transform (pinned `@babel/plugin-transform-modules-amd` 7.29.7, the helpers' version already in
  the lock file); `coverage_scope.test.js` registers every source at zero.
* Code moved to where it is measured: `configure.php` -> `configure_controller` (the page, the
  same order of checks), `cli/repair_config.php` -> `data_maintenance::repair_report()`.
* Defect found by a new test: `stack_inputs::consolidates_subscripts()` failed when called on its
  own (STACK's input factory not loaded).
* Clover gate vs Coveralls (build 2026121503): 2728 vs 2909 relevant lines - Coveralls counts
  PHPUnit's `<line type="method">`; `classes/` had 181 methods with a body. The new plugin
  Clover report has statement lines only, so Coveralls counts the same lines as the check.
* Upload: `coverage_report.php check-upload` before each Coveralls upload (flag and format,
  plugin paths, commit of the report = `GITHUB_SHA`); the Jest jobs record their commit in
  `coverage/commit.txt`. Negative cases in `coverage_report_test.sh` (35 cases), and
  `workflow_checks_test.sh` requires the check before both uploads.

## 3. Results on the candidate

See `FREEZE-2026121505.md` and the matrix of the delivery for the figures and logs.
