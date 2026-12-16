# Session 016 - build 2026121504: re-audit of build 2026121503 (#96, #103, #106, #71)

**Branch:** `development` (working tree on 064fb69, nothing committed or pushed)
**Date:** 2026-12-16
**Plugin version:** 2026121504 (release 1.4.0)
**Predecessor:** build 2026121503 (committed by the owner as 064fb69; content identical to its
freeze, the 12 executable modes missing on GitHub again)
**Order:** `SME_1.4_ReAudit_2026121503_Abschlussauftrag_2026-12-16.md` (updated after NVDA
attempt 3: closed #126, #130, #131, #104, #129; open #96, #103, #106, #71, target 4/4) and the
logs of NVDA run 49712738369

## 1. CI of build 2026121503

* Development CI 49712599440 (dev workflow, not Main CI) and Playwright 49712715922 (10 of 10
  jobs) green. Main CI had not run on 064fb69.
* `.github/required-runs.sh` failed the green Playwright run: it still asked for the Chromium jobs
  by their names before the split (`Playwright / MOODLE_405_STABLE / chromium`). Checked with the
  public API against the run: the old list FAIL, the new list `playwright.yml: success`.
* NVDA 49712738369, attempt 3 (all jobs): five cases passed (#129 D02 accepted with the matrix
  chooser's transcript), the JSXGraph case failed twice before its first NVDA step. The owner's
  review of the traces found the cause (F-103-LOOPBACK): the board's frame imported STACK's
  scripts from `http://127.0.0.1:8000`, refused on Windows.

## 2. What changed, by issue

* **#96** `.github/required-runs.sh`: the ten exact job names of run 49712715922.
  `tests/security/required_runs_test.sh`: the stub keeps every job's conclusion; positive case the
  whole matrix; negative cases per part and union job (missing, red), Firefox (missing, red),
  legacy (missing, cancelled), one branch, one browser, one variant, the names before the split,
  no run on the commit, no completion job, NVDA's Windows job missing and red, plus the earlier
  cases (32 in all). No new gate.
* **#103** F-103-LOOPBACK: STACK keeps compiled CASText with the absolute `stack_cors_link()`
  address of compile time (`qtype_stack_options.compiledcache`, `jsxgraph.block.php` lines
  188-189); the seed compiled 24 STACK questions under 127.0.0.1. `a11y-nvda.yml` runs STACK's
  `clearcascache.php --ccc` after moving `wwwroot` to the tunnel, then `purge_caches.php`, and
  checks both frame scripts through the tunnel (200, `text/javascript`) before the handoff.
  `a11y-nvda.spec.js`: before any NVDA step both imports from the site's address with 200 as
  scripts; the author's name for the point (JSXGraph `aria`, "Punkt P") and NVDA saying it on the
  point and on the way back; the bound field exactly `JSON.stringify([X(), Y()])` of the moved
  point and different from before; diagnostics when a board does not start for another reason.
  `docs/INTEROP.md`: the author's part with an example, the cause and the fix.
* **#129** (closed): the matrix chooser case kept as accepted, plus the size NVDA said on opening;
  the transcript is written also when it fails. The arrow and Enter steps tried earlier in this
  round were taken out again: not required, and not yet seen with NVDA.
* **#106** `docs/MANUAL-ACCEPTANCE.md` 2a: an evidence form per device row (a, d, h, k) with the
  fields of the audit. No Windows CI job.
* **#71** documentation kept consistent (CHANGES, INTEROP, RELEASE-CHECKLIST, SECURITY, this
  file); closed after the others.

## 3. Results on the candidate

* Gate, Jest and harnesses: see `FREEZE-2026121504.md` of the delivery.
* F-103-LOOPBACK reproduced and fixed on the local 4.5 site (`loopback-proof-103.log`): site moved
  from 127.0.0.1 to localhost and caches purged - 24 compiled questions still carry 127.0.0.1, the
  case fails at "stackjsiframe.min.js comes from the site's address" (received
  `http://127.0.0.1:8000`); after `clearcascache.php --ccc` the case passes (imports from
  localhost, 200); site moved back and recompiled, the case passes again.
* Dry runs in local Chromium (keyboard instead of NVDA, words from the focused element): the
  JSXGraph case passes; with the board's start made impossible the diagnostic report lists the
  frame's scripts, what it loaded and the browser's messages.
* Not local: NVDA (Windows, CI only), the Firefox profiles and the sharded matrix in GitHub
  Actions. The Playwright default profile was not run again locally: no change of the editor or of
  a spec of that profile.
