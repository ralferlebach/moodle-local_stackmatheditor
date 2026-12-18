# Session 015 - build 2026121503: closing round with the owner's decisions (#131, #129, #130, #126, #106, #103, #104, #96, #71, CI)

**Branch:** `development` (working tree on 9be5e77, nothing committed or pushed)
**Date:** 2026-12-15/16
**Plugin version:** 2026121503 (release 1.4.0)
**Predecessor:** build 2026121502 (committed by the owner as 9be5e77; content identical to its
freeze, the 12 executable modes missing on GitHub again)
**Order:** `SME_1.4_ReAudit_Abschlussauftrag_2026121502_2026-12-15_Ownerfreigabe.md` (9 issues,
target 9/9), the Playwright logs of run 49596411975 and the NVDA logs of run 49596540339, the
owner's answers to F-127-A, F-96-92 and #106, and his rule for the Playwright artefacts

## 1. CI of the candidate

* **Playwright 4.5 Chromium:** the whole default profile hit Playwright's global limit (55 min).
  The profile now runs in two parts per Moodle branch (`SME_SHARD`, `profiles.js`, part 2 =
  interop, behat_frozen_96, freetext_lifecycle, settings, freetext_unwritten); a union job checks
  both reports against the whole manifest (`run-summary.js --merge`).
* **XKB 4.5:** cause found and reproduced. The global limit ended the default run inside
  `nativeAnswer()` of `visible-value.spec.js`, which had switched the editor off for the site; its
  finally block never ran, and XKB then waited for an editor the site did not show. Now
  `editor-switch.php` records the mode it left, `global-setup.js` restores it before every run,
  XKB has its own account and runs first in part 2, and a missing editor is reported with a
  diagnosis.
* **NVDA:** the quick tunnel was up and published its URL, yet no request reached the server
  (30 x "HTTP 000"): the name was asked before it was in DNS and the negative answer cached.
  `.github/quick-tunnel.sh` waits for the name in public DNS, flushes the runner's cache, reports
  curl's own error, and opens a new tunnel only for 429 or a name that never resolves.
* **Artefacts:** video, trace and screenshot only for failed tests (`retain-on-failure`).

## 2. What changed, by issue

* **#131** `tex2max.js` `tightenJoins()` and `expandPlusMinus()`, `input_fields.js` (system
  rows), `max2tex.js` (keyword next to a bracket). Native probe on 4.5 and 5.3: both spellings
  parse alike and grade alike; the spaced one is refused with insertstars 1/2 next to an implied
  product.
* **#129** `toolbar.js`: a chooser whose place is gone inserts nothing and says so
  (`structure_target_gone`); `stillInField()` checks the parent's children (MathQuill keeps the
  parent of a removed node).
* **#130** `textarea_fields.js`: `cursorPath()`/`placeCursor()`/`copyFocus()` - the copy gets the
  focus at the same row and cell as the source.
* **#126** test only: a real change of question in the adaptive quiz (second pool question with
  consolidatesubscripts).
* **#103** test only: the combined JSXGraph/editor case under NVDA.
* **#96** row 92 and the four ± scenarios recorded as authorized changed contracts.

## 3. Results on the candidate

* Jest: 58 suites, 4507 tests. Local gate (19 steps, with cli-guard): see `FREEZE-2026121503.md`.
* SAST (4.5 and 5.3): 19 passed, 0 failed, 3 blocked (B1, no composer installation of the SAST
  toolchain; the CI SAST jobs run them).
* PHPUnit: 305 tests, 6356 assertions, 1 expected skip on 4.5 and 5.3 (5.3: 57 PHPUnit
  deprecations).
* Playwright, run as CI runs it (XKB first, then part 2 and part 1 of the default profile on one
  site, each gated alone, then the union):
  * 4.5: XKB 4/4; part 2 68/68 (24.7 min); part 1 181 passed + 2 allowed dark-mode skips (26.7
    min); union: 251 of 251 listed, verdict passed.
  * 5.3: XKB 4/4; part 2 68/68 (34.2 min); part 1 183/183 (44.4 min); union 251/251, no skip.
  * Legacy STACK 4.12 (4.5): 64/64.
  * The container was restarted twice during the runs; the interrupted parts (4.5 part 1 at
    63 passed, 5.3 part 2 at 30 passed, no failure) were run again in full, their logs kept.
* Native #131 probe on 4.5 and 5.3: identical verdicts (54 rows).
* Not local: Firefox profiles (CI only), NVDA (Windows, CI only), the union job and the sharded
  matrix in GitHub Actions.
