# Session 018 - build 2026121506: CI findings (#132), input modes (#135, #136), fork coverage

**Branch:** `development` (working tree on 2c02238, nothing committed or pushed)
**Date:** 2026-12-16
**Plugin version:** 2026121506 (release 1.4.0)
**Predecessor:** build 2026121505 (committed by the owner as 2c02238; content identical to its
freeze bab1867f, the 13 executable modes missing on GitHub)
**Order:** `SME_Nacharbeitsauftrag.md` (re-audit of 2026121505, N=7: #71, #96, #103, #106, #132,
#135, #136), the patch proposals of `plugin_patch_2026121504.zip` (not taken over as they were), the
logs of Dev CI 49796200257 and of NVDA run 49796468128

## 1. Dev CI 49796200257

* PHP coverage cell: PHPUnit green, the report 30/30 files "not run", 0 %. Reproduced locally:
  `moodle-plugin-ci phpunit` with the collector in PHP's configuration (as the workflow writes it)
  gives the same 0 % - the wrapper process loads the collector too, ends after its PHPUnit child and
  wrote its own data (45 files of moodle-plugin-ci's vendor tree, none of the plugin) over the
  child's. Fix in `tools/coverage_collect.php`: only the PHPUnit process measures (script
  `vendor/bin/phpunit`), only the plugin's files are kept, the process is recorded, an existing
  file is never replaced (exit 1). `coverage_report.php` refuses data of another process and a run
  of none of the plugin's files (exit 2). Regression: the collector under a wrapper with a PHPUnit
  child, a second PHPUnit process, a process that is not PHPUnit (`coverage_report_test.sh`, 46
  cases; the collector of 2c02238 fails five). The whole suite through moodle-plugin-ci locally:
  2700/2907 lines, 1200/1471 branches - the same as the direct run.
* 2788 (CI, PHP 8.2) and 2785 (local, PHP 8.3) lines: the CI run measured every file as "not run"
  (compiled on its own); the same unrun measurement locally on PHP 8.3 gives 2788, file by file the
  CI figures. The difference is unrun versus run, not the PHP version.
* JS/CSS: `freetext_tiny_108.test.js` "SME switched off for the slot" expected no TinyMCE editor
  and found one. Reproduced deterministically: the test before ("a lossy answer") calls `FT.init()`,
  which starts the page observer with that test's context (slot 1 formatted); the observer is one
  per page and keeps the context; 50 ms after every later page change it attaches the formatted
  editor - on the slow CI runner before the switched-off test's check. Not a production defect (one
  context per page). Fix in the test only: the message test does not start the observer, and the
  switched-off test waits past the observer's 50 ms (a left-over observer now fails every run, three
  of three with the old test). The Off contract and its assertions are unchanged.

## 2. NVDA run 49796468128

No test ran: the job "Test site behind a tunnel" got four quick tunnels whose names Cloudflare's
resolver 1.1.1.1 did not know after 90 s each (12:33-12:46 UTC); the tunnels themselves had
registered (cloudflared log). The JSXGraph change of 2026121505 is therefore still unproven by NVDA.
`.github/quick-tunnel.sh` now also asks 8.8.8.8 and prints both resolvers' answers for a name that
never resolved; the test itself is unchanged. A new NVDA run on the final SHA is needed.

## 3. #135 (F8) and #136 (F9)

The proposals were not taken over: F8 split `x>0 and x<3` and incomplete or `==` relations into
rows; F9 collapsed every chain globally (`x=1==2` -> `x = 2`, `x==` -> empty). Instead an explicit
author contract per input, chosen on the configuration page (`_inputModes`), offered only where the
input allows it and applied only where the shown question version still allows it; see
`docs/INPUT-MODES.md`.

* #135 `systems` (textarea): a state is a line of equations, each in its own brackets, joined by
  `and`/`nounand`; written back as one line `(e1)nounand(e2)`. Everything else stays one row.
* #136 `chain` (algebraic, syntax hint as value ending in "="): "first = result"; the unchanged
  start is no answer; the whole calculation is shown again after reload; anything else as typed.
* Measured with STACK 4.15.0 and Maxima: the syntax hint of a nounand state appears as
  `(x+y+z = 6) and (x-y = 0) and (2*z = 6)` (the supplier's observation holds); the editor's line
  and the native `and` line grade alike; one equation per line is another list; `s = 10` and
  `s = 5*2` get the marks, `s = 11` does not; the unchanged start sent as typed is invalid; sent
  empty it is blank (required) or STACK's `EMPTYANSWER` (allowempty).

## 4. Coverage (#132)

* Critical paths of the 2026121505 report: tested where reachable (`critical_paths_132_test.php`),
  the rest listed with the reason they are not reachable (docs/TEST-ARCHITECTURE.md).
* MathQuill fork changes measured on the shipped bundle: 946 lines (`tools/mathquill_fork_lines.py`
  against the upstream base built with the fork's build), the bundle instrumented in the same Jest
  run (`SME_MQ_COVERAGE=1`), `tests/jest/mathquill_fork_coverage.js`; in CI as a step of both
  JavaScript jobs, checked with the plugin's JavaScript as one scope.
* Figures: PHP 92.87 % lines (2700/2907), 81.57 % branches (1200/1471); JavaScript 90.27 / 90.31 /
  82.66 % (statements/lines/branches); fork changes alone 82.80 / 83.10 / 53.78 %; JavaScript with the
  fork changes 89.69 / 89.79 / 81.36 %.

## 5. Results (local, this tree)

See the round's matrix (`SME_1.4_Abschlussmatrix-2026121506.md`): gate, PHPUnit 4.5 and 5.3,
Playwright (the input modes and the affected specs on 4.5 and 5.3), harnesses, SAST.

## 6. Open after this round (owner)

* Commit with the 13 executable modes; Dev CI on the new SHA (coverage cell, JS with the fork
  step, Coveralls build with both flags); Main CI on development; Playwright all/all; one NVDA run.
* #106 device rows a, d, h, k.
* Decisions: the fork's changes on their own (branches 53.78 %); the unreachable legacy paths.
