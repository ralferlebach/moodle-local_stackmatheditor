# Session 029 - build 2026122303: third stable re-audit of 23.12.2026 (last case of #154)

**Branch:** `development` (working tree on aa23628, nothing committed or pushed)
**Date:** 2026-12-23
**Plugin version:** 2026122303 (release 1.4.0)
**Predecessor:** build 2026122302, committed by the owner as aa23628; tree e68ff21 equals the freeze.
**Order:** `SME_1.4_ReAudit_2026122302_CI_Nachpruefung_Abschlussauftrag_2026-12-23.md`: only the
handover from the STACK input to the editor (AK01/AK02 of #154). D03 was accepted on 2026122302.

## 1. Finding

The input is usable while its editor is being built. A relation system took its rows from the value at
the beginning and never looked again: with `(x=3)nounand(y=4)` written meanwhile, it stood with the
rows x=1 and y=2, and editing the first row wrote `(x=5)nounand(y=2)`. Reproduced in Jest and in a
real attempt on Moodle 4.5.

The neighbours had the same gap where no event was raised: the multi-line input, and the one-line
input that was empty at the start. Where the editor started switched off, switching it on compared
the input with the value at the switch-off, not with the value the rows came from.

## 2. Decisions

- **One rule:** rows stand for a known value of the input (`source`). At the handover and at each
  switch-on a different value is read into new rows, then the check for visible content follows, then
  the input is hidden. This happens in one tick, so nothing can come between.
- **Nothing is written and no event is raised** by reading the value again; an unchanged value builds
  nothing anew.
- **The one-line input** ends every mount in one place now (`takePlace()`), with or without a stored
  answer.
- **Not changed (outside the order):** a value a script writes into the input of a relation system whose
  editor is already running is not shown until the editor is switched off and on.

## 3. Counter-checks against build 2026122302

- `safe_mount_154.test.js`: 30 of 126 fail, all of them new: the relation system in every variant, the
  multi-line input and the empty one-line input without an event.
- `safe-mount-154.spec.js`, the input changes while its editor is being built: fails, the editor shows
  `x+y=3` while the input holds `x+y=5`.

In the browser test the first answer of slot 4 is stored but not graded. That is STACK: the same steps
without any editor script on the page give the same states and marks.

All full runs of the build: completion matrix.
